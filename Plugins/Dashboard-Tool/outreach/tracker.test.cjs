const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");

function harness() {
  const storage = {};
  const docs = new Map();
  let auth = { uid: "u1", name: "Test Rep", email: "test@example.test" };
  let version = 0;
  const context = vm.createContext({
    URLSearchParams,
    chrome: { storage: { local: {
      async get(keys) { return Object.fromEntries(keys.map((key) => [key, storage[key]])); },
      async set(values) { Object.assign(storage, structuredClone(values)); },
    } } },
  });
  context.self = context;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "warranty", "lib", "leads.js"), "utf8"), context);
  const store = context.createDashboardLeadStore({
    getAuth: async () => auth,
    documents: () => "https://example.test/documents/warrantyContacts",
    api: async (url, options = {}) => {
      const parsed = new URL(url);
      const id = parsed.pathname.split("/").pop();
      if (!options.method) return { documents: [...docs.values()] };
      const previous = docs.get(id);
      if ((parsed.searchParams.has("currentDocument.updateTime") &&
        parsed.searchParams.get("currentDocument.updateTime") !== previous?.updateTime) ||
        (parsed.searchParams.get("currentDocument.exists") === "false" && previous)) {
        throw Object.assign(new Error("stale"), { code: "FAILED_PRECONDITION" });
      }
      if (options.method === "DELETE") { docs.delete(id); return null; }
      const doc = { name: `${parsed.origin}${parsed.pathname}`, fields: JSON.parse(options.body).fields, updateTime: `v${++version}` };
      docs.set(id, doc);
      return doc;
    },
  });
  return { store, storage, docs, setAuth(value) { auth = value; } };
}

test("Regular tracker excludes warranty and support leads without losing financing or cart records", async () => {
  const { regularRecords } = await import(pathToFileURL(path.join(__dirname, "tracker.js")));
  const records = Object.fromEntries(["financing", "abandoned", "warranty", "helpdesk", "other"].map((type) => [type, { type }]));
  assert.deepEqual(regularRecords(records).map((record) => record.type), ["financing", "abandoned"]);
});

test("Regular archives persist across refresh, retain activity, and never upload customer details", async () => {
  const { store, storage, docs } = harness();
  const lead = {
    id: "WL-1", type: "financing", status: "attempted", ts: 100,
    steps: { called: 100 }, customer: "Local customer", phone: "5555550100",
  };
  await store.save(lead);
  // Unarchived saves must match the Firestore rules' field allowlist, which predates `hidden`.
  assert.equal("hidden" in docs.get("WL-1").fields, false);
  let record = storage.plLeadCloud.items["WL-1"];
  await store.save({ ...record, hidden: true, expect: record.updateTime });
  await store.refresh();
  record = storage.plLeadCloud.items["WL-1"];
  assert.equal(record.hidden, true);
  assert.equal(record.steps.called, 100);
  assert.equal(record.uid, "u1");
  const fields = docs.get("WL-1").fields;
  assert.equal("customer" in fields, false);
  assert.equal("phone" in fields, false);
  await store.save({ ...record, hidden: false, expect: record.updateTime });
  assert.equal(storage.plLeadCloud.items["WL-1"].hidden, false);
  assert.equal("hidden" in docs.get("WL-1").fields, false);
});

test("Regular saves reject another owner and stale versions instead of overwriting activity", async () => {
  const { store, storage, docs, setAuth } = harness();
  await store.save({ id: "WL-2", type: "abandoned", status: "attempted", steps: { texted: 100 } });
  const original = storage.plLeadCloud.items["WL-2"];
  setAuth({ uid: "u2", name: "Other Rep", email: "other@example.test" });
  await assert.rejects(store.save({ ...original, status: "sold" }), /Only its owner/);
  await assert.rejects(store.remove({ id: original.id }), /Only its owner/);
  setAuth({ uid: "u1", name: "Test Rep", email: "test@example.test" });
  await store.save({ ...original, status: "contacted", expect: original.updateTime });
  await assert.rejects(store.save({ ...original, status: "declined", expect: original.updateTime }), /teammate changed/i);
  assert.equal(docs.get(original.id).fields.status.stringValue, "contacted");
});
