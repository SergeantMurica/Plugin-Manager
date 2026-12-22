const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this.className = "";
    this.textContent = "";
  }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  append(...children) { this.children.push(...children); }
  insertAdjacentElement(_where, element) { this.nextElementSibling = element; }
  getAttribute(name) { return name === "href" ? this.href : ""; }
  hasAttribute(name) { return name === "href" && !!this.href; }
  closest() { return null; }
  getBoundingClientRect() { return { left: 10, bottom: 20 }; }
  remove() { this.removed = true; }
  get classList() { return { contains: (name) => this.className.split(" ").includes(name) }; }
  click() {
    return this.listeners.click?.({
      currentTarget: this, preventDefault() {}, stopPropagation() {},
    });
  }
}

test("Shopify badge updates claimed orders but cannot start a claim", async () => {
  const link = new Element("a");
  link.textContent = "MPC12345";
  link.href = "/store/test/orders/123";
  const body = new Element("body");
  const state = {
    wtAuth: { uid: "u1" },
    wtContacts: { items: {
      MPC12345: { id: "MPC12345", order: "MPC12345", by: "Alex", uid: "u1", status: "texted", ts: 1, hidden: true, updateTime: "v0" },
    } },
  };
  const changes = [];
  const messages = [];
  const chrome = {
    runtime: {
      id: "test",
      sendMessage(message, callback) {
        messages.push(message);
        const id = "MPC12345";
        if (message.type === "upsert") {
          state.wtContacts.items[id] = {
            id, order: id, by: "Alex", uid: "u1", status: message.payload.status,
            ts: 1, updateTime: "v1",
          };
          for (const fn of changes) fn({ wtContacts: {} }, "local");
        } else if (message.type === "unclaim") {
          state.wtContacts.items[id] = { ...state.wtContacts.items[id], status: "not_contacted", hidden: true };
          for (const fn of changes) fn({ wtContacts: {} }, "local");
        }
        callback({ ok: true });
      },
    },
    storage: {
      local: {
        async get(keys) { return Object.fromEntries([].concat(keys).map((key) => [key, state[key]])); },
        async set(values) { Object.assign(state, values); },
      },
      onChanged: { addListener(fn) { changes.push(fn); } },
    },
  };
  const document = {
    body,
    visibilityState: "visible",
    querySelectorAll(selector) { return selector === '[href*="/orders/"]' ? [link] : []; },
    createElement(tag) { return new Element(tag); },
    addEventListener() {},
  };
  const context = vm.createContext({
    chrome, document, URL, location: { href: "https://admin.shopify.com/store/test/orders", pathname: "/store/test/orders" },
    innerWidth: 1000, innerHeight: 800, confirm: () => true,
    alert: (message) => { throw new Error(message); },
    MutationObserver: class { observe() {} },
    setTimeout, clearTimeout, console,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "content.js"), "utf8"), context);
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
  await flush();
  const badge = link.nextElementSibling;
  assert.equal(badge.textContent, "Texted: Alex");
  assert.match(badge.title, /archived.*changing status restores/i);
  badge.click();
  let menu = body.children.at(-1);
  assert.match(menu.children.find((child) => child.className === "wt-menu-note").textContent, /archived.*restores/i);
  const labels = menu.children.map((child) => child.textContent);
  assert.ok(labels.includes("Mark Called"));
  assert.ok(labels.includes("Mark Emailed"));
  menu.children.find((child) => child.textContent === "Mark Called").click();
  await flush();
  assert.equal(badge.textContent, "Called: Alex");
  const upsert = messages.find((message) => message.type === "upsert").payload;
  assert.equal(upsert.status, "called");
  assert.equal(upsert.expect, "v0");
  badge.click();
  menu = body.children.at(-1);
  assert.ok(menu.children.some((child) => child.textContent === "Mark Emailed"));
  menu.children.find((child) => child.textContent === "Unclaim · Not contacted").click();
  await flush();
  assert.equal(badge.textContent, "Not contacted");
  assert.equal(messages.find((message) => message.type === "unclaim").payload.expect, "v1");
  badge.click();
  menu = body.children.at(-1);
  assert.ok(!menu.children.some((child) => child.tagName === "BUTTON"));
  assert.match(menu.children.find((child) => child.className === "wt-menu-note").textContent, /Pound list lead on Dash/);
});

test("custom builds quote $180 and $270, including on mixed orders", async () => {
  const { pathToFileURL } = require("node:url");
  const { warrantyPrices } = await import(pathToFileURL(path.join(__dirname, "..", "outreach", "lib", "scripts.js")));
  assert.deepEqual(warrantyPrices("5000", false, "", true), { two: "$180", three: "$270", known: true });
  assert.deepEqual(warrantyPrices("", false, "", true), { two: "$180", three: "$270", known: true });
  assert.deepEqual(warrantyPrices("15000", false, "", true), { two: "$180", three: "$270", known: true });
  assert.deepEqual(warrantyPrices("5000", false, ""), { two: "$320", three: "$480", known: true });
  assert.deepEqual(warrantyPrices("", false, "c5000,3000"), { two: "$420 for both PCs", three: "$590 for both PCs", known: true });
  assert.deepEqual(warrantyPrices("2000", true, "", true), { two: "$499", three: "$799", known: true });

  const source = fs.readFileSync(path.join(__dirname, "popup.js"), "utf8");
  const pricing = source.slice(source.indexOf("const PRICES ="), source.indexOf("// Copies the script"));
  const context = vm.createContext({ auth: { name: "Rep" }, capitalizeName: (s) => s });
  vm.runInContext(pricing, context);
  for (const [expression, two, three] of [
    ['scriptContext("Customer", "5000", false, "", true)', "$180", "$270"],
    ['scriptContext("Customer", "", false, "", true)', "$180", "$270"],
    ['scriptContext("Customer", "15000", false, "", true)', "$180", "$270"],
    ['scriptContext("Customer", "", false, "c5000,3000")', "$420 for both PCs", "$590 for both PCs"],
    ['scriptContext("Customer", "2000", true, "", true)', "$499", "$799"],
  ]) {
    const result = vm.runInContext(expression, context);
    assert.equal(result.two, two, expression);
    assert.equal(result.three, three, expression);
  }
});

test("Shopify build detection distinguishes watercooled, custom, and RTS", () => {
  const source = fs.readFileSync(path.join(__dirname, "content.js"), "utf8");
  const scraper = source.slice(source.indexOf("const PC_LINE ="), source.indexOf("  async function enrichFromPage("));
  for (const [sku, watercooled, custom] of [
    ["CONFIG/WC", "yes", ""],
    ["CONFIG/AIR", "", "yes"],
    ["CUSTOM/PC", "", "yes"],
    ["RTS/SHADE", "", ""],
  ]) {
    const root = {
      innerText: `SKU\n${sku}\nUnit price\n$4,000.00\n×\n1\nSubtotal\n`,
      querySelectorAll: () => [],
      querySelector: () => null,
    };
    const context = vm.createContext({
      root: () => root, tidyName: (s) => s || "",
      PHONE: /unused/, UUID: /unused/g, EMAIL: /unused/,
    });
    const data = vm.runInContext(`${scraper}\nscrapeOrderPage()`, context);
    assert.equal(data.watercooled, watercooled, sku);
    assert.equal(data.custom, custom, sku);
    assert.equal(data.systemPrice, "4000", sku);
  }
});
