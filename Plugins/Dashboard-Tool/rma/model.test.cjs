const test = require("node:test");
const assert = require("node:assert/strict");
require("./model.js");
const { validate, report, readCatalog } = globalThis.dashboardRma;
function request() {
  return { email: "tech@example.com", location: "Test location", serviceOrder: "SO-123",
    customer: "Test customer", salesOrder: "MPC12345", purchaseDate: "2026-12-13",
    parts: [{ type: "Fan", sku: "FAN/TEST", manufacturer: "Test manufacturer", model: "Test fan",
      partNumber: "PN1", serial: "SN1", diagnostics: "RGB fails after power-on.", replaced: "Yes" }] };
}
test("RMA reports include every component and conditional replacement information", () => {
  const rma = request();
  rma.parts.push({ ...rma.parts[0], serial: "SN2", replaced: "No", replacementSku: "FAN/NEW" });
  const text = report(rma);
  assert.match(text, /COMPONENT 2/);
  assert.match(text, /Replacement SKU: FAN\/NEW/);
  assert.match(text, /not submitted/);
  rma.parts[1].replacementSku = "";
  assert.throws(() => validate(rma), /Component 2: replacement SKU/);
  rma.parts[1].replaced = "Yes";
  validate(rma);
});
test("missing required details and invalid dates are rejected", () => {
  const rma = request();
  rma.parts[0].diagnostics = " ";
  assert.throws(() => validate(rma), /diagnostics/);
  rma.parts[0].diagnostics = "Fault observed";
  rma.purchaseDate = "2026-02-30";
  assert.throws(() => validate(rma), /purchase date/);
  rma.purchaseDate = "2026-12-13";
  rma.email = "bad";
  assert.throws(() => validate(rma), /email/);
});
test("only a complete unfiltered STOPS catalog can replace the local catalog", () => {
  const category = { value: "", options: [{ value: "", textContent: "All categories" }, { value: "FAN", textContent: "Fan (2)" }] };
  const stock = { value: "all", selectedOptions: [{ textContent: "All parts (2)" }],
    options: [{ value: "all", textContent: "All parts (2)" }, { value: "site:peoria", textContent: "Peoria (1)" }] };
  const search = { value: "" };
  const parts = ["FAN/A", "FAN/B"].map((sku) => ({
    childNodes: [{ nodeType: 3, textContent: sku }, { nodeType: 1, textContent: "Copy SKU" }],
    nextElementSibling: { textContent: "Test fan" },
  }));
  const root = { querySelector: (selector) => selector.includes("Category") ? category : selector.includes("Stock") ? stock : search,
    querySelectorAll: () => parts };
  assert.equal(readCatalog(root).parts.length, 2);
  assert.deepEqual(readCatalog(root).types, ["Fan"]);
  assert.deepEqual(readCatalog(root).locations, ["Peoria"]);
  search.value = "fan";
  assert.throws(() => readCatalog(root), /Clear STOPS/);
  search.value = "";
  parts.pop();
  assert.throws(() => readCatalog(root), /incomplete/);
});
