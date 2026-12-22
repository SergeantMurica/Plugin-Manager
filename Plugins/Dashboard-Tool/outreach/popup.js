import { sendDashMessage } from "./lib/dash.js";
import { makeBuildOptionsExclusive } from "../customer.js";
import {
  EMAILS,
  LEAD_TYPES,
  TEXTS,
  WORDINGS,
  warrantyPrices,
} from "./lib/scripts.js";

const unified = !!document.getElementById("dashboardWorkspace");
const customer = unified ? await import("../customer.js") : null;
const dashboard = unified || new URLSearchParams(location.search).has("dashboard")
  ? await import("../actions.js")
  : null;

const PAGE_KEY = "plPage"; // written by content.js on Dash
const LEADS_KEY = "plLeads";
const CURRENT_KEY = "plCurrent";
const SETTINGS_KEY = "plSettings";
const REMOVED_KEY = "plLeadRemoved";
const LEAD_CACHE_KEY = "plLeadCloud";
// Shared with the Warranty Upsell Tracker when both run inside Plugin Manager (same extension storage).
const WT_AUTH_KEY = "wtAuth";
const WT_CACHE_KEY = "wtContacts";
const WT_DRAFT_KEY = "wtDraft";
const SHOPIFY_PAGE_KEY = "wtShopifyPage";
let shopifyPage = null;

const WT_STATUSES = [
  ["texted", "Texted"],
  ["called", "Called"],
  ["emailed", "Emailed"],
  ["agreed", "Agreed"],
  ["declined", "Declined"],
  ["paid", "Paid"],
  ["none", "No answer"],
  ["wrong_number_error", "Wrong number/error"],
  ["already_has", "Already Has"],
];
const FIELDS = [
  "customer",
  "phone",
  "email",
  "order",
  "lender",
  "amount",
  "systemPrice",
];

const $ = (id) => document.getElementById(
  unified ? customer.sharedFieldIds[id] || `pl-${id}` : id,
);
const els = Object.fromEntries(
  [
    "repLabel",
    "claim",
    "lead",
    "leadId",
    "leadActivity",
    "markCalled",
    "markEmailed",
    "markTexted",
    "regularStatus",
    "saveRegularStatus",
    "unclaimLead",
    "type",
    "readPage",
    "customer",
    "phone",
    "email",
    "order",
    "lender",
    "amount",
    "systemPrice",
    "watercooled",
    "custom",
    "wtBox",
    "wtHint",
    "wtStatus",
    "wtAttempt",
    "wtLog",
    "wtOpen",
    "error",
    "scriptTabs",
    "scriptTools",
    "script",
    "rep",
    "callback",
  ].map((id) => [id, $(id)]),
);
if (!unified) makeBuildOptionsExclusive(els.watercooled, els.custom);

let leads = {};
let removedLeads = new Set();
let current = null; // the lead shown in the form
let page = null; // last scrape from Dash
let settings = { rep: "", callback: "" };
let wtAuth = null;
let wtItems = {};
let cloudLeads = {};
let leadActionPending = false;
let warrantyStatusOrder = null;
let warrantySavedStatus = "texted";
let warrantySavedAttempt = "first";
let regularStatusLead = "";
let regularSavedStatus = "attempted";
let hasWarrantyTool = false;
let scriptTab = "text";
let textId = "";
let emailId = "";

// ---------- helpers ----------
const orderKey = (s) =>
  String(s || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const digits = (s) => {
  let d = String(s || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d;
};
const prettyPhone = (s) => {
  const d = digits(s);
  return d.length === 10
    ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
    : String(s || "").trim();
};
// Dash shows some names in caps ("AUSTIN TRENGO"); scripts read better in title case.
const titleCase = (name) => {
  const s = String(name || "").trim();
  const t = s === s.toUpperCase() ? s.toLowerCase() : s;
  return t.replace(
    /(^|[\s'-])(\p{L})/gu,
    (_, sep, l) => sep + l.toLocaleUpperCase(),
  );
};
function showError(msg) {
  els.error.textContent = msg || "";
  els.error.hidden = !msg;
}
const repName = () => titleCase(settings.rep || wtAuth?.name || "");
const send = (type, payload) =>
  new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type, payload }, (r) => {
        if (chrome.runtime.lastError)
          resolve({ ok: false, error: chrome.runtime.lastError.message });
        else resolve(r || { ok: false, error: "No response." });
      });
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });
async function flash(button, text, done = "Copied") {
  await navigator.clipboard.writeText(text);
  const label = button.textContent;
  button.textContent = done;
  button.classList.add("done");
  setTimeout(() => {
    button.textContent = label;
    button.classList.remove("done");
  }, 900);
}
function copyButton(text, label = "Copy", cls = "copy") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = label;
  b.title = "Click to copy";
  b.addEventListener("click", async () => {
    try {
      await flash(b, text);
      showError("");
    } catch (error) {
      showError(error.message);
    }
  });
  return b;
}

// ---------- Dash tab messaging ----------
async function dashTab(requireCurrent = false) {
  const tabs = await chrome.tabs
    .query({
      url: [
        "https://dash.metapcs.com/*",
        "https://metapcs-platform.web.app/*",
      ],
    })
    .catch(() => []);
  if (!tabs.length) return null;

  const id = current?.id;
  if (requireCurrent) {
    if (!current?.url) return null;
    return tabs.find((tab) => new URL(tab.url).pathname.split("/").includes(id)) || null;
  }
  return (
    tabs.find((t) => t.active && id && t.url?.includes(id)) ||
    tabs.find((t) => id && t.url?.includes(id)) ||
    tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0]
  );
}
async function toDash(msg) {
  const tab = await dashTab(unified && msg.type !== "plScrape");
  if (!tab)
    return {
      ok: false,
      error:
        "Open the lead on dash.metapcs.com or metapcs-platform.web.app first.",
    };
  try {
    return await sendDashMessage(tab.id, msg);
  } catch (error) {
    return {
      ok: false,
      error: `Couldn't connect to Dash. Check Plugin Manager's site access for Dash in chrome://extensions, then try again: ${error.message}`,
    };
  }
}

// ---------- context for scripts ----------
function ctx() {
  const l = current || {};
  const first = titleCase(l.customer).split(/\s+/)[0];
  const w = warrantyPrices(l.systemPrice, l.watercooled, l.systems, l.custom);
  return {
    first: first || "there",
    rep: repName() || "{your name}",
    callback: prettyPhone(settings.callback),
    lender: (l.lender || "").trim(),
    order: (l.order || "").trim().toUpperCase(),
    two: w.two,
    three: w.three,
    priceKnown: w.known,
    build: l.systemPrice ? `a $${Number(l.systemPrice).toLocaleString()} build` : "your build",
    attempt: els.wtAttempt?.value || "first",
    tone: wtItems[orderKey(l.order)]?.variant || "",
  };
}

// ---------- leads ----------
function blankLead(id) {
  return {
    id,
    type: "other",
    customer: "",
    phone: "",
    email: "",
    order: "",
    lender: "",
    amount: "",
    systemPrice: "",
    watercooled: false,
    custom: false,
    url: "",
    ts: Date.now(),
    updatedAt: Date.now(),
  };
}

const fromPage = (p, overwrite) =>
  mergeScrape(leads[p.leadId] || blankLead(p.leadId), p, overwrite);

function mergeScrape(lead, p, overwrite) {
  const l = { ...lead };
  const scraped = {
    customer: titleCase(p.customer),
    phone: prettyPhone(p.phone),
    email: p.email,
    order: p.order,
    lender: p.lender,
    amount: p.amount,
    systemPrice: p.systemPrice,
  };
  for (const [k, v] of Object.entries(scraped))
    if (v && (overwrite || !l[k])) l[k] = v;
  if (p.type) l.type = p.type;
  l.claimedBy = p.claimedBy || "";
  l.url = p.url || l.url;
  l.approvals = p.approvals || l.approvals || [];
  return l;
}

let saveTimer = 0;
function save(now = false) {
  if (!current) return;
  current.updatedAt = Date.now();
  leads[current.id] = current;
  clearTimeout(saveTimer);
  const currentId = current.id;
  const write = async () => {
    saveTimer = 0;
    try {
      await chrome.storage.local.set({ [LEADS_KEY]: leads, [CURRENT_KEY]: currentId });
    } catch (error) {
      showError(`Couldn't save the lead: ${error.message}`);
    }
  };
  if (now) write();
  else saveTimer = setTimeout(write, 300);
}

function show(lead, explicit = false, automatic = false) {
  if (unified && lead && removedLeads.has(lead.id)) return false;
  if (unified && lead && !automatic && customer.draftConflicts(customer.readCustomer(), lead)) {
    if (!explicit) {
      showError("A Dash lead is available. Your customer draft was kept; clear the fields and reopen the lead on Dash to load it.");
      return false;
    }
    if (!confirm("Replace the shared customer form with this Dash lead? Your saved Warranty records will not change.")) return false;
  }
  current = lead;
  textId = "";
  emailId = "";
  warrantyStatusOrder = null;
  if (unified) els.wtStatus.value = "texted";
  showError("");
  fillForm();
  renderAll();
  return true;
}

function fillForm() {
  const l = current;
  els.leadId.textContent = unified && l?.id.startsWith("WT-")
    ? "Manual customer"
    : l ? l.id : "No lead open";
  for (const f of FIELDS) {
    if (!unified || l || !customer.sharedFieldIds[f]) els[f].value = l?.[f] || "";
  }
  if (!unified || l) {
    els.watercooled.checked = !!l?.watercooled;
    els.custom.checked = !!l?.custom && !els.watercooled.checked;
    if (l && els.watercooled.checked) l.custom = false;
  }
  els.type.value = l?.type || "other";
  for (const el of els.lead.querySelectorAll("input, select, button")) {
    if (el !== els.readPage) el.disabled = !l;
  }
  if (unified) els.type.disabled = !l;
  applyTypeVisibility();
  if (unified && l) customer.customerChanged();
}

function applyTypeVisibility() {
  const type = current?.type || "other";
  for (const el of document.querySelectorAll("[data-for]")) {
    el.hidden = !el.dataset.for.split(" ").includes(type);
  }
  if (type === "warranty") els.wtBox.hidden = !hasWarrantyTool;
}

// ---------- rendering ----------
function renderAll() {
  renderHeader();
  renderWarranty();
  renderLeadActivity();
  renderScriptTabs();
  renderScript();
}

function renderHeader() {
  els.repLabel.textContent = repName() || "Sender name not set";
}

function currentCloudLeadId() {
  return current?.type !== "warranty" && /^WL-\d+$/.test(current?.id || "")
    ? current.id
    : "";
}

function renderLeadActivity() {
  const id = currentCloudLeadId();
  const record = cloudLeads[id];
  if (!id) {
    els.leadActivity.textContent = "Open a Dash lead to track contact activity.";
  } else if (!wtAuth) {
    els.leadActivity.textContent = "Sign in to track contact activity.";
  } else if (!record) {
    els.leadActivity.textContent = "Not contacted. Mark a call or email to claim this lead.";
  } else {
    const activity = [];
    for (const [step, label] of [["called", "Called"], ["emailed", "Emailed"]]) {
      if (record.steps?.[step]) {
        activity.push(`${label} ${new Date(record.steps[step]).toLocaleString()}`);
      }
    }
    if (record.steps?.texted) activity.push(`Texted ${new Date(record.steps.texted).toLocaleString()}`);
    const owner = record.by ? `Claimed by ${titleCase(record.by)}` : "Claimed";
    els.leadActivity.textContent = [owner, ...activity].join(" · ");
  }
  els.leadActivity.hidden = !current || current.type === "warranty";
  const eligible = !!id && !!wtAuth && !leadActionPending;
  const owned = !!record && record.uid === wtAuth?.uid;
  els.markCalled.disabled = !eligible || (!!record && !owned);
  els.markEmailed.disabled = !eligible || (!!record && !owned);
  els.unclaimLead.disabled = !eligible || !owned;
  if (els.markTexted) els.markTexted.disabled = !eligible || (!!record && !owned);
  if (els.regularStatus) {
    const savedStatus = record?.status === "new" ? "attempted" : record?.status || "attempted";
    if (regularStatusLead !== id || els.regularStatus.value === regularSavedStatus)
      els.regularStatus.value = savedStatus;
    regularStatusLead = id;
    regularSavedStatus = savedStatus;
    els.regularStatus.disabled = !eligible || (!!record && !owned);
    els.saveRegularStatus.disabled = els.regularStatus.disabled;
  }
}

async function refreshDashboardLeads() {
  const result = await send("dashboardLeadRefresh");
  if (!result.ok) throw new Error(result.error || "Couldn't refresh lead activity.");
  cloudLeads = (await chrome.storage.local.get(LEAD_CACHE_KEY))[LEAD_CACHE_KEY]?.items || {};
  renderLeadActivity();
}

async function markLeadStep(step, status) {
  const id = currentCloudLeadId();
  if (!id || !wtAuth) return;
  leadActionPending = true;
  renderLeadActivity();
  try {
    await refreshDashboardLeads();
    const previous = cloudLeads[id];
    if (previous && previous.uid !== wtAuth.uid) {
      throw new Error(`This lead is claimed by ${titleCase(previous.by)}. Ask them to unclaim it before recording activity.`);
    }
    const result = await send("dashboardLeadSave", {
      id,
      type: current.type,
      status: status || (previous?.status && previous.status !== "new" ? previous.status : "attempted"),
      ts: previous?.ts || Date.now(),
      steps: { ...previous?.steps, ...(step ? { [step]: Date.now() } : {}) },
      expect: previous?.updateTime || "",
    });
    if (!result.ok) throw new Error(result.error || "Couldn't save contact activity.");
    cloudLeads = (await chrome.storage.local.get(LEAD_CACHE_KEY))[LEAD_CACHE_KEY]?.items || {};
    showError("");
  } catch (error) {
    showError(error.message);
  } finally {
    leadActionPending = false;
    renderLeadActivity();
  }
}

async function unclaimLead() {
  const id = currentCloudLeadId();
  if (!id || !wtAuth) return;
  leadActionPending = true;
  renderLeadActivity();
  try {
    await refreshDashboardLeads();
    const record = cloudLeads[id];
    if (!record) {
      showError("");
      return;
    }
    if (record.uid !== wtAuth.uid) {
      throw new Error(`This lead is claimed by ${titleCase(record.by)}. Only its owner can unclaim it.`);
    }
    if (!confirm(`Unclaim ${id} and return it to Not contacted?`)) return;
    const result = await send("dashboardLeadRemove", { id, expect: record.updateTime || "" });
    if (!result.ok) throw new Error(result.error || "Couldn't unclaim this lead.");
    cloudLeads = (await chrome.storage.local.get(LEAD_CACHE_KEY))[LEAD_CACHE_KEY]?.items || {};
    showError("");
  } catch (error) {
    showError(error.message);
  } finally {
    leadActionPending = false;
    renderLeadActivity();
  }
}



// ---------- warranty tool link ----------
const UNCLAIMED_ON_DASH = /^(?:|-|\u2014|none|unclaimed|not claimed)$/i;
// Only a Pound list lead that is claimed on Dash can start a new Warranty claim.
const dashClaimedLead = (lead) =>
  /^WL-\d+$/.test(lead?.id || "") && !UNCLAIMED_ON_DASH.test(String(lead?.claimedBy || "").trim());
const warrantyClaimed = (e) => !!e && e.status !== "not_contacted";

function renderWarranty() {
  if (!hasWarrantyTool || current?.type !== "warranty") return;
  const key = orderKey(current.order);
  const e = key ? wtItems[key] : null;
  let msg = "";
  let tone = "idle";
  if (!wtAuth)
    msg =
      unified
        ? "Sign in above to log this order for the Warranty team."
        : "Sign in on the Warranty Upsell Tracker tab to log this order for the team.";
  else if (!key)
    msg = "Add the MPC order number to check and log it in the Warranty Tool.";
  else if (warrantyClaimed(e)) {
    const label = WT_STATUSES.find(([v]) => v === e.status)?.[1] || e.status;
    const when = new Date(e.ts).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
    if (e.uid === wtAuth.uid) {
      msg = `You logged this in the Warranty Tool on ${when}: ${label}.`;
      tone = "ok";
    } else {
      msg = `${titleCase(e.by)} already worked ${e.order} on ${when} (${label}). Check the log before contacting them.`;
      tone = "warn";
    }
    if (e.hidden) msg += " This entry is archived; saving a status restores it to the active log.";
  } else if (!dashClaimedLead(current)) {
    msg = `${key} isn't claimed yet. Open its Pound list lead on Dash and claim it there before logging it.`;
    tone = "warn";
  } else
    msg = `${key} isn't in the Warranty Tool yet. Log it after contacting the customer so nobody contacts them twice.`;
  els.wtHint.textContent = msg;
  els.wtHint.dataset.tone = tone;
  els.wtHint.hidden = !msg;
  const savedStatus = warrantyClaimed(e) ? e.status : "texted";
  const savedAttempt = e?.attempt || "first";
  if (els.wtAttempt) {
    if (key !== warrantyStatusOrder || els.wtAttempt.value === warrantySavedAttempt)
      els.wtAttempt.value = savedAttempt;
    warrantySavedAttempt = savedAttempt;
  }
  // Refresh saved statuses without replacing an unsaved dropdown choice.
  if (key !== warrantyStatusOrder || els.wtStatus.value === warrantySavedStatus)
    els.wtStatus.value = savedStatus;
  warrantyStatusOrder = key;
  warrantySavedStatus = savedStatus;
  els.wtLog.disabled = !wtAuth || !key || (!warrantyClaimed(e) && !dashClaimedLead(current));
  els.wtLog.textContent = unified
    ? "Save warranty status"
    : warrantyClaimed(e) ? "Update Warranty Tool" : "Log in Warranty Tool";
  if (els.wtAttempt) els.wtAttempt.hidden = els.wtStatus.value !== "none";
}

// Blank fields keep saved details unless the build type was explicitly changed.
function warrantyDetails() {
  const l = current || {};
  const d = {
    phone: l.phone ? prettyPhone(l.phone) : "",
    email: String(l.email || "").trim(),
    customer: titleCase(l.customer),
    systemPrice: String(l.systemPrice || "").replace(/[^0-9.]/g, ""),
    watercooled: l.watercooled ? "yes" : "",
    custom: l.custom && !l.watercooled ? "yes" : "",
    systems: l.systems || "",
  };
  const details = Object.fromEntries(Object.entries(d).filter(([, v]) => v));
  if (l.buildTypeEdited) {
    details.watercooled = d.watercooled;
    details.custom = d.custom;
    details.replaceBuildType = true;
  }
  return details;
}

async function logWarranty() {
  if (!current || current.type !== "warranty") {
    showError("Only warranty leads can be saved in the Warranty team log.");
    return false;
  }
  const key = orderKey(current?.order);
  if (!key) return false;
  const e = wtItems[key];
  if (!warrantyClaimed(e) && !dashClaimedLead(current)) {
    showError(`${key} isn't claimed yet. Open its Pound list lead on Dash (dash.metapcs.com or metapcs-platform.web.app) and claim it there first.`);
    return false;
  }
  if (
    warrantyClaimed(e) &&
    e.uid !== wtAuth?.uid &&
    !confirm(
      `${titleCase(e.by)} already contacted this order. Change its status? It stays under ${titleCase(e.by)}'s name.`,
    )
  )
    return false;
  const savedLead = current;
  const selectedMessage = scriptTab === "email" ? emailId : textId;
  els.wtLog.disabled = true;
  const r = await send("upsert", {
    ...warrantyDetails(),
    order: current.order.trim().toUpperCase(),
    status: els.wtStatus.value,
    attempt: els.wtAttempt?.value || e?.attempt || "first",
    variant: els.wtStatus.value === "texted"
      ? selectedMessage?.startsWith("tone-") ? selectedMessage.slice(5) : !selectedMessage ? e?.variant || "v3" : ""
      : "",
    lead: /^WL-\d+$/.test(current.id || "") ? current.id : "",
    expect: e ? e.updateTime || "" : null,
  });
  els.wtLog.disabled = false;
  showError(r.ok ? "" : r.error);
  if (r.ok && unified) {
    if (current === savedLead) {
      document.getElementById("form").reset();
      els.order.focus();
    }
  }
  return r.ok;
}

// Warranty and outreach now share the same form.
async function openWarranty() {
  els.order.scrollIntoView({ block: "center", behavior: "smooth" });
  els.order.focus();
}

// ---------- scripts ----------
const TABS = [
  ["text", "Text"],
  ["email", "Email"],
];
function renderScriptTabs() {
  els.scriptTabs.replaceChildren(
    ...TABS.map(([id, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tab";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(scriptTab === id));
      const s = document.createElement("span");
      s.className = "tab-name";
      s.textContent = label;
      b.append(s);
      b.addEventListener("click", () => {
        scriptTab = id;
        renderScriptTabs();
        renderScript();
      });
      return b;
    }),
  );
}

function select(options, value, onChange, label) {
  const s = document.createElement("select");
  s.className = "chip";
  s.setAttribute("aria-label", label);
  for (const [v, t] of options) s.append(new Option(t, v));
  s.value = value;
  s.addEventListener("change", () => onChange(s.value));
  return s;
}

function msgBlock(text, cls = "msg") {
  const p = document.createElement("pre");
  p.className = cls;
  p.textContent = text;
  return p;
}

function wordingKey(id = "") {
  return `${current?.type || "other"}:${scriptTab}:${id}`;
}

function scriptContext(key) {
  return { ...ctx(), variant: current?.wordings?.[key] ?? 0 };
}

function setWordings(keys, variant) {
  if (!current) return;
  current.wordings = { ...current.wordings };
  for (const key of keys) {
    const old = current.wordings[key] ?? 0;
    current.wordings[key] =
      variant ??
      (old + 1 + Math.floor(Math.random() * (WORDINGS.length - 1))) %
        WORDINGS.length;
  }
  save(true);
  renderScript();
}

function anotherWording(keys, label = "Try another") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost small";
  b.textContent = label;
  b.title = "Use different wording without changing the purpose";
  b.disabled = !current;
  b.addEventListener("click", () => setWordings(keys));
  return b;
}

function wordingControls(keys) {
  const variants = keys.map((key) => scriptContext(key).variant);
  const mixed = new Set(variants).size > 1;
  const options = WORDINGS.map((label, i) => [String(i), label]);
  if (mixed) options.unshift(["", "Mixed wording"]);
  const picker = select(
    options,
    mixed ? "" : String(variants[0]),
    (value) => {
      if (value !== "") setWordings(keys, Number(value));
    },
    "Message wording",
  );
  picker.disabled = !current;
  return [picker, anotherWording(keys)];
}

function renderScript() {
  const type = current?.type || "other";
  const c = ctx();
  const tools = [];
  const out = [];

  if (scriptTab === "text") {
    const list = TEXTS[type] || TEXTS.other;
    const warrantyMessage = { none: "nudge", declined: "decline", agreed: "invoice" }[els.wtStatus.value];
    const t = list.find((x) => x.id === textId) ||
      (type === "warranty" && list.find((x) => x.id === (warrantyMessage || `tone-${wtItems[orderKey(current?.order)]?.variant || "v3"}`))) || list[0];
    const key = wordingKey(t.id);
    const body = t.body(scriptContext(key));
    tools.push(
      select(
        list.map((x) => [x.id, x.name]),
        t.id,
        (v) => {
          textId = v;
          renderScript();
        },
        "Text message",
      ),
    );
    if (!t.fixedWording) tools.push(...wordingControls([key]));
    tools.push(copyButton(body, "Copy text", "ghost small"));
    out.push(msgBlock(body));
  } else if (scriptTab === "email") {
    const list = EMAILS[type] || EMAILS.other;
    const warrantyMessage = { none: "nudge", declined: "decline", agreed: "invoice" }[els.wtStatus.value];
    const m = list.find((x) => x.id === emailId) ||
      (type === "warranty" && list.find((x) => x.id === (warrantyMessage || `tone-${wtItems[orderKey(current?.order)]?.variant || "v3"}`))) || list[0];
    const key = wordingKey(m.id);
    const context = scriptContext(key);
    const subject = m.subject(context);
    const body = m.body(context);
    tools.push(
      select(
        list.map((x) => [x.id, x.name]),
        m.id,
        (v) => {
          emailId = v;
          renderScript();
        },
        "Email",
      ),
    );
    if (!m.fixedWording) tools.push(...wordingControls([key]));
    tools.push(
      copyButton(subject, "Copy subject", "ghost small"),
      copyButton(body, "Copy body", "ghost small"),
    );
    if (current?.email) {
      const a = document.createElement("a");
      a.className = "ghost small";
      a.style.cssText =
        "display:inline-flex;align-items:center;text-decoration:none";
      a.href = `mailto:${encodeURIComponent(current.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      a.target = "_blank";
      a.textContent = "Open in mail ↗";
      tools.push(a);
    }
    out.push(msgBlock(subject, "msg subject"), msgBlock(body));
  }
  const quotesWarranty = type === "warranty";
  if (!c.priceKnown && quotesWarranty) {
    const t = document.createElement("p");
    t.className = "tip";
    t.textContent =
      "Add the system price (or tick Watercooled) to fill in the warranty prices.";
    out.unshift(t);
  }
  if (!repName()) {
    const t = document.createElement("p");
    t.className = "tip";
    t.textContent = "Add your name under Sender details before copying a message.";
    out.unshift(t);
  }
  els.scriptTools.replaceChildren(...tools);
  els.script.replaceChildren(...out);
}

// ---------- events ----------
function ensureCustomerLead(allowEmpty = false) {
  if (!unified || current) return;
  const fields = customer.readCustomer();
  if (!allowEmpty && !Object.entries(fields).some(([, value]) => typeof value === "string" && value.trim())) return;
  const lead = { ...blankLead(`WT-${crypto.randomUUID()}`), ...fields, type: "warranty" };
  show(lead);
}

function showShopifyOrder(data) {
  if (!unified || !data?.order || !/^https:\/\/admin\.shopify\.com\/store\/[^/]+\/orders\/\d+(?:[?#]|$)/.test(data.url || "")) return;
  const sameOrder = current?.type === "warranty" && orderKey(current.order) === orderKey(data.order);
  const previous = shopifyPage;
  shopifyPage = data;
  const lead = sameOrder ? { ...current } : {
    ...blankLead(`WT-SHOPIFY-${orderKey(data.order)}`),
    type: "warranty",
    order: data.order,
    url: data.url,
  };
  for (const field of ["customer", "phone", "email", "systemPrice", "watercooled", "custom", "systems"]) {
    if (sameOrder && lead.buildTypeEdited && ["watercooled", "custom", "systems"].includes(field)) continue;
    const flag = field === "watercooled" || field === "custom";
    const value = flag ? data[field] === "yes" : data[field] || "";
    const old = flag ? previous?.[field] === "yes" : previous?.[field] || "";
    if (!sameOrder || !lead[field] || (previous?.order === data.order && lead[field] === old))
      lead[field] = value;
  }
  if (sameOrder) {
    current = lead;
    fillForm();
    renderAll();
    save(true);
  } else if (show(lead, false, true)) save(true);
}

for (const f of FIELDS) {
  els[f].addEventListener("input", () => {
    ensureCustomerLead();
    if (!current) return;
    current[f] = els[f].value;
    if (f === "systemPrice") current.systems = "manual";
    save();
    renderWarranty();
    renderScript();
  });
}
els.customer.addEventListener("blur", () => {
  if (!current) return;
  els.customer.value = current.customer = titleCase(els.customer.value);
  if (unified) customer.customerChanged();
  save();
});
els.phone.addEventListener("blur", () => {
  if (!current || !els.phone.value.trim()) return;
  els.phone.value = current.phone = prettyPhone(els.phone.value);
  if (unified) customer.customerChanged();
  save();
});
if (dashboard && !unified) dashboard.addPhoneCopy(els.phone, showError);
if (unified) {
  document.addEventListener("dashboard:save-warranty", logWarranty);
  document.getElementById("form").addEventListener("reset", () => {
    if (current) save(true);
    queueMicrotask(() => {
      show(null);
      customer.customerChanged();
      chrome.storage.local.remove(CURRENT_KEY).catch((error) => showError(error.message));
    });
  });
}
for (const flag of ["watercooled", "custom"]) {
  els[flag].addEventListener("change", () => {
    ensureCustomerLead(true);
    if (!current) return;
    current.watercooled = els.watercooled.checked;
    current.custom = els.custom.checked;
    current.buildTypeEdited = true;
    current.systems = "manual";
    save(true);
    renderScript();
  });
}
els.type.addEventListener("change", () => {
  if (!current) return;
  current.type = els.type.value;
  textId = emailId = "";
  save();
  applyTypeVisibility();
  renderAll();
});
els.readPage.addEventListener("click", async () => {
  const r = await toDash({ type: "plScrape" });
  if (!r?.ok) return showError(r?.error || "Couldn't read Dash.");
  page = r.data;
  if (!page?.leadId)
    return showError("Open a lead on the Dash Pound list first.");
  if (show(fromPage(page, true), true)) save(true);
});
els.markCalled.addEventListener("click", () => markLeadStep("called"));
els.markEmailed.addEventListener("click", () => markLeadStep("emailed"));
els.markTexted.addEventListener("click", () => markLeadStep("texted"));
els.saveRegularStatus.addEventListener("click", () => markLeadStep(null, els.regularStatus.value));
els.wtStatus.addEventListener("change", () => {
  els.wtAttempt.hidden = els.wtStatus.value !== "none";
  textId = "";
  emailId = "";
  renderScript();
});
els.wtAttempt.addEventListener("change", renderScript);
els.unclaimLead.addEventListener("click", unclaimLead);
els.wtLog.addEventListener("click", logWarranty);
els.wtOpen.addEventListener("click", openWarranty);
for (const k of ["rep", "callback"]) {
  els[k].addEventListener("input", () => {
    settings[k] = els[k].value.trim();
    chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    renderHeader();
    renderScript();
  });
}
els.repLabel.addEventListener("click", () => {
  const d = els.rep.closest(".settings");
  d.open = true;
  els.rep.focus();
});

// New scrapes from Dash switch the panel to that lead and fill blank fields.
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== "local") return;
  if (c[SHOPIFY_PAGE_KEY]) showShopifyOrder(c[SHOPIFY_PAGE_KEY].newValue);
  if (c[PAGE_KEY]) {
    page = c[PAGE_KEY].newValue || null;
    if (page?.leadId && page.leadId !== current?.id) {
      if (current) save(true);
      if (show(fromPage(page, false), false, unified)) save(true);
    } else if (page?.leadId && current) {
      const merged = mergeScrape(current, page, false);
      // Claiming on Dash doesn't change customer fields, so pick it up on its own.
      if (merged.claimedBy !== current.claimedBy) {
        current.claimedBy = merged.claimedBy;
        save();
        renderWarranty();
      }
      const changed =
        FIELDS.some((f) => merged[f] !== current[f]) ||
        merged.type !== current.type;
      if (changed) {
        if (!unified || !customer.draftConflicts(customer.readCustomer(), merged)) {
          current = merged;
          fillForm();
          save();
          renderAll();
        } else {
          showError(unified
            ? "Dash has updated customer details. Your edited fields were kept; review them against Dash before continuing."
            : "Dash has updated customer details. Your draft was kept; use Read page to load them.");
        }
      }
    }
  }
  if (c[WT_AUTH_KEY] || c[WT_CACHE_KEY]) {
    wtAuth = c[WT_AUTH_KEY] ? c[WT_AUTH_KEY].newValue || null : wtAuth;
    if (c[WT_CACHE_KEY]) wtItems = c[WT_CACHE_KEY].newValue?.items || {};
    renderHeader();
    renderWarranty();
    renderLeadActivity();
    if (c[WT_AUTH_KEY]?.newValue && currentCloudLeadId()) {
      refreshDashboardLeads().catch((error) => showError(error.message));
    }
  }
  if (c[LEAD_CACHE_KEY]) {
    cloudLeads = c[LEAD_CACHE_KEY].newValue?.items || {};
    renderLeadActivity();
  }
});

// ---------- init ----------
export const ready = (async () => {
  els.type.replaceChildren(
    ...Object.entries(LEAD_TYPES).map(([v, t]) => new Option(t, v)),
  );
  els.wtStatus.replaceChildren(
    ...WT_STATUSES.map(([v, t]) => new Option(t, v)),
  );

  const d = await chrome.storage.local.get([
    PAGE_KEY,
    LEADS_KEY,
    CURRENT_KEY,
    SETTINGS_KEY,
    WT_AUTH_KEY,
    WT_CACHE_KEY,
    LEAD_CACHE_KEY,
    REMOVED_KEY,
    SHOPIFY_PAGE_KEY,
  ]);
  settings = { ...settings, ...d[SETTINGS_KEY] };
  els.rep.value = settings.rep;
  els.callback.value = settings.callback;
  wtAuth = d[WT_AUTH_KEY] || null;
  wtItems = d[WT_CACHE_KEY]?.items || {};
  cloudLeads = d[LEAD_CACHE_KEY]?.items || {};
  page = d[PAGE_KEY] || null;
  removedLeads = new Set(d[REMOVED_KEY] || []);
  if (unified) {
    for (const lead of Object.values(d[LEADS_KEY] || {})) {
      if (lead.status === "dead") removedLeads.add(lead.id);
    }
    if (removedLeads.has(d[CURRENT_KEY])) {
      document.getElementById("form").reset();
      customer.customerChanged();
    }
  }
  // Keep existing local drafts and history intact; lead tracking is handled on Dash.
  leads = d[LEADS_KEY] || {};

  hasWarrantyTool = true;

  const id = page?.leadId || d[CURRENT_KEY];
  const saved = leads[d[CURRENT_KEY]];
  if (unified && saved && !customer.draftConflicts(customer.readCustomer(), saved)) show({ ...saved });
  else if (page?.leadId) show(fromPage(page, false));
  else if (id && leads[id]) show({ ...leads[id] });
  else show(null);
  if (unified && !current) ensureCustomerLead();
  if (unified && d[SHOPIFY_PAGE_KEY]) {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true, url: "https://admin.shopify.com/*" });
    if (tabs.some((tab) => tab.url === d[SHOPIFY_PAGE_KEY].url)) showShopifyOrder(d[SHOPIFY_PAGE_KEY]);
  }
  if (current) save(true);
  if (unified) {
    const tabs = await chrome.tabs.query({
      active: true, lastFocusedWindow: true,
      url: ["https://dash.metapcs.com/*", "https://metapcs-platform.web.app/*"],
    });
    if (tabs[0]) {
      try {
        const r = await sendDashMessage(tabs[0].id, { type: "plScrape" });
        if (!r?.ok) throw new Error(r?.error || "Dash did not respond.");
        if (r.data?.leadId && !removedLeads.has(r.data.leadId)) {
          if (current) save(true);
          page = r.data;
          if (show(fromPage(page, false), false, true)) save(true);
        }
      } catch (error) {
        showError(`Automatic Dash reading failed. Check Plugin Manager's site access for Dash in chrome://extensions: ${error.message}`);
      }
    }
  }
  if (wtAuth && currentCloudLeadId()) {
    refreshDashboardLeads().catch((error) => showError(error.message));
  }
})();
