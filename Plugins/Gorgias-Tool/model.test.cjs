const test = require("node:test");
const assert = require("node:assert/strict");
require("./model.js");
const { rank, collect, defaults } = globalThis.gorgiasQueue;
const now = Date.parse("2026-12-22T12:00:00Z");
const ticket = (id, hours, views = ["Tickets"], extra = {}) => ({
  id, subject: `Ticket ${id}`, status: "open", priority: "normal", views,
  created_datetime: new Date(now - hours * 3600000).toISOString(), snooze_datetime: null, ...extra,
});

test("age bonuses promote priority tickets while sufficiently old normal tickets still rise", () => {
  const rows = rank([ticket(1, 80), ticket(2, 12, ["ASAP", "VIP"]), ticket(3, 1, ["VIP"]),
    ticket(4, 10, ["Tickets"], { priority: "high" }), ticket(5, 100, ["Tickets"], { status: "closed" }),
    ticket(6, 150, ["Tickets"], { snooze_datetime: new Date(now + 1).toISOString() })], defaults, now);
  assert.deepEqual(rows.map((row) => row.id), [2, 1, 3, 4]);
  assert.equal(rows[0].score, 84);
  assert.equal(rows[0].viewBonus, 72);
  const zero = { views: {}, priorities: {} };
  assert.deepEqual(rank([ticket(4, 1), ticket(2, 10), ticket(1, 10)], zero, now).map((row) => row.id), [1, 2, 4]);
  assert.throws(() => rank([], { views: { ASAP: NaN }, priorities: {} }), /non-negative/);
  assert.throws(() => rank([ticket(1, 0, [], { created_datetime: "bad" })], defaults), /creation date/);
});

test("collection follows every cursor and merges membership without duplicate tickets", async () => {
  const urls = [];
  const rows = await collect([{ id: "1", name: "Tickets" }, { id: "2", name: "VIP" }], async (url) => {
    urls.push(url);
    const path = new URL(url);
    if (path.pathname.includes("/2/")) return { data: [ticket(1, 10)], meta: { next_items: null } };
    if (path.searchParams.has("cursor")) return { data: [ticket(2, 2)], meta: { next_items: null } };
    return { data: [ticket(1, 10)], meta: { next_items: "/api/views/1/items/?cursor=next" } };
  }, "https://metapcs.gorgias.com");
  assert.equal(urls.length, 3);
  assert.ok(urls.every((url) => new URL(url).searchParams.get("order_by") === "created_datetime:asc"));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].views, ["Tickets", "VIP"]);
});

test("bad or incomplete pagination fails instead of presenting a partial queue", async () => {
  const views = [{ id: "1", name: "Tickets" }];
  for (const next of ["https://other.example/api/views/1/items/", "/api/views/2/items/", 123]) {
    await assert.rejects(collect(views, async () => ({ data: [], meta: { next_items: next } }),
      "https://metapcs.gorgias.com"), /pagination/);
  }
  await assert.rejects(collect(views, async () => ({ data: [], meta: {} }), "https://metapcs.gorgias.com"), /Unexpected/);
  await assert.rejects(collect(views, async () => ({ data: [ticket(1, 0, [], { snooze_datetime: "bad" })], meta: { next_items: null } }),
    "https://metapcs.gorgias.com"), /Unreadable/);
  await assert.rejects(collect(views, async () => ({ data: [], meta: { next_items: "/api/views/1/items" } }),
    "https://metapcs.gorgias.com"), /did not complete/);
});
