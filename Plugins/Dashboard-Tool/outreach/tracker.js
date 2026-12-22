import { LEAD_TYPES } from "./lib/scripts.js";

const STATUSES = {
  new: "New",
  attempted: "No answer / Attempted",
  contacted: "Contacted",
  callback: "Callback",
  sold: "Sold",
  declined: "Declined",
};
const STEPS = { called: "Called", lvm: "Voicemail", texted: "Texted", emailed: "Emailed" };
export const regularRecords = (records) =>
  Object.values(records).filter((lead) => ["financing", "abandoned"].includes(lead.type));

export async function createRegularTracker() {
  const section = document.createElement("section");
  section.id = "regularLog";
  section.className = "log";
  section.setAttribute("aria-label", "Regular poundlist tracker");
  const heading = document.createElement("h2");
  heading.className = "section-heading";
  heading.textContent = "Team Regular poundlist log";
  const filters = document.createElement("div");
  filters.className = "tabs";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search lead, order, customer or teammate";
  search.setAttribute("aria-label", "Search Regular poundlist");
  const error = document.createElement("p");
  error.className = "error";
  error.setAttribute("role", "alert");
  error.hidden = true;
  const scroll = document.createElement("div");
  scroll.className = "scroll";
  const list = document.createElement("div");
  const empty = document.createElement("p");
  empty.className = "empty";
  scroll.append(list, empty);
  const footer = document.createElement("footer");
  footer.className = "foot";
  const count = document.createElement("span");
  const actions = document.createElement("div");
  actions.className = "foot-actions";
  footer.append(count, actions);
  section.append(heading, filters, search, error, scroll, footer);
  let auth = null;
  let records = {};
  let details = {};
  let scope = "all";
  let status = "";
  let type = "";
  const fail = (message) => {
    error.textContent = message;
    error.hidden = !message;
  };
  const request = async (messageType, payload) => {
    const result = await chrome.runtime.sendMessage({ type: messageType, payload });
    if (!result?.ok) throw new Error(result?.error || "The Regular tracker did not respond.");
  };
  const button = (label, action, cls = "link") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { await action(); fail(""); }
      catch (error) { fail(error.message); }
      finally { b.disabled = false; }
    });
    return b;
  };
  const shownRecords = () => regularRecords(records)
    .filter((lead) => scope === "archived" ? lead.hidden : !lead.hidden)
    .filter((lead) => scope !== "mine" || lead.uid === auth?.uid)
    .filter((lead) => !status || lead.status === status)
    .filter((lead) => !type || lead.type === type)
    .filter((lead) => {
      const local = details[lead.id] || {};
      return [lead.id, lead.by, local.customer, local.phone, local.email, local.order]
        .some((value) => String(value || "").toLowerCase().includes(search.value.trim().toLowerCase()));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const save = async (lead, changes) => {
    await request("dashboardLeadSave", { ...lead, ...changes, expect: lead.updateTime || "" });
  };
  function render() {
    const all = regularRecords(records);
    filters.replaceChildren();
    for (const [value, label] of [["all", "All"], ["mine", "Me"], ["archived", "Archived"]]) {
      const n = all.filter((lead) => value === "archived" ? lead.hidden :
        !lead.hidden && (value !== "mine" || lead.uid === auth?.uid)).length;
      const b = button(`${label} (${n})`, () => { scope = value; render(); }, "tab");
      b.setAttribute("aria-pressed", String(scope === value));
      filters.append(b);
    }
    for (const [label, options, value, change] of [
      ["Filter Regular status", [["", "All statuses"], ...Object.entries(STATUSES)], status, (v) => { status = v; }],
      ["Filter Regular type", [["", "Both lead types"], ["financing", LEAD_TYPES.financing], ["abandoned", LEAD_TYPES.abandoned]], type, (v) => { type = v; }],
    ]) {
      const select = document.createElement("select");
      select.className = "chip";
      select.setAttribute("aria-label", label);
      for (const [id, text] of options) select.append(new Option(text, id));
      select.value = value;
      select.addEventListener("change", () => { change(select.value); render(); });
      filters.append(select);
    }
    const shown = shownRecords();
    count.textContent = `${shown.length} ${scope === "archived" ? "archived" : "logged"}`;
    empty.hidden = shown.length > 0;
    empty.textContent = all.length ? "No matching leads." : "Nothing logged yet. Open a financing or abandoned-cart lead on Dash and record contact activity above.";
    list.replaceChildren();
    for (const lead of shown) {
      const local = details[lead.id] || {};
      const row = document.createElement("div");
      row.className = "item";
      const title = document.createElement("div");
      title.className = "phone";
      title.textContent = `${lead.id}${local.order ? ` · ${local.order}` : ""}`;
      const meta = document.createElement("div");
      meta.className = "meta";
      for (const text of [LEAD_TYPES[lead.type], lead.by, local.customer, new Date(lead.ts).toLocaleString()]) {
        if (!text) continue;
        const span = document.createElement("span");
        span.textContent = text;
        meta.append(span);
      }
      for (const field of ["phone", "email"]) {
        if (local[field]) meta.append(button(local[field], () => navigator.clipboard.writeText(local[field]), "copy"));
      }
      for (const [step, label] of Object.entries(STEPS)) {
        if (!lead.steps?.[step]) continue;
        const span = document.createElement("span");
        span.textContent = `${label} ${new Date(lead.steps[step]).toLocaleString()}`;
        meta.append(span);
      }
      const side = document.createElement("div");
      side.className = "side";
      const select = document.createElement("select");
      select.className = "chip";
      select.dataset.status = lead.status;
      select.setAttribute("aria-label", `Status for ${lead.id}`);
      for (const [value, label] of Object.entries(STATUSES)) select.append(new Option(label, value));
      select.value = lead.status;
      select.disabled = lead.uid !== auth?.uid;
      select.addEventListener("change", async () => {
        select.disabled = true;
        try { await save(lead, { status: select.value, hidden: false }); fail(""); }
        catch (error) { select.value = lead.status; fail(error.message); }
        finally { select.disabled = lead.uid !== auth?.uid; }
      });
      side.append(select);
      const url = local.url;
      if (/^https:\/\/(?:dash\.metapcs\.com|metapcs-platform\.web\.app)\//.test(url || "")) {
        side.append(button("Open Dash", () => chrome.tabs.create({ url })));
      }
      if (lead.uid === auth?.uid) {
        side.append(button(lead.hidden ? "Restore" : "Archive", async () => {
          if (!lead.hidden && !confirm(`Archive ${lead.id}? Its claim is kept and you can restore it later.`)) return;
          await save(lead, { hidden: !lead.hidden });
        }));
        side.append(button("Unclaim", async () => {
          if (!confirm(`Unclaim ${lead.id} and return it to Not contacted?`)) return;
          await request("dashboardLeadRemove", { id: lead.id, expect: lead.updateTime || "" });
        }));
      }
      row.append(title, meta, side);
      list.append(row);
    }
  }
  const refresh = async () => {
    if (!auth) throw new Error("Sign in above to refresh the Regular poundlist log.");
    await request("dashboardLeadRefresh");
    await load();
  };
  actions.append(button("Refresh", refresh), button("Export CSV", () => {
    const rows = [["Lead", "Type", "Status", "Contacted by", "Customer", "Phone", "Email", "Order", "Date", ...Object.values(STEPS)]];
    for (const lead of shownRecords()) {
      const local = details[lead.id] || {};
      rows.push([lead.id, LEAD_TYPES[lead.type], STATUSES[lead.status], lead.by, local.customer, local.phone, local.email, local.order,
        new Date(lead.ts).toISOString(), ...Object.keys(STEPS).map((step) => lead.steps?.[step] ? new Date(lead.steps[step]).toISOString() : "")]);
    }
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "regular-poundlist.csv";
    a.click();
    URL.revokeObjectURL(url);
  }));
  async function load() {
    const stored = await chrome.storage.local.get(["wtAuth", "plLeadCloud", "plLeads"]);
    auth = stored.wtAuth || null;
    records = auth ? stored.plLeadCloud?.items || {} : {};
    details = stored.plLeads || {};
    render();
  }
  search.addEventListener("input", render);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.wtAuth || changes.plLeadCloud || changes.plLeads) {
      load().then(() => {
        if (changes.wtAuth?.newValue) return refresh();
      }).catch((error) => fail(error.message));
    }
  });
  await load();
  if (auth) refresh().catch((error) => fail(error.message));
  return section;
}
