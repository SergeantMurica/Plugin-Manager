(() => {
  if (globalThis.__dashboardRmaInstalled) return;
  globalThis.__dashboardRmaInstalled = true;
  const model = globalThis.dashboardRma;
  const key = `dashboard-rma-v1:${location.origin}`;
  const catalogKey = `dashboard-rma-catalog-v1:${location.origin}`;
  let workspace;
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  function open() {
    if (workspace) {
      workspace.showModal();
      return;
    }
    const host = el("div");
    host.id = "dashboard-rma-host";
    const shadow = host.attachShadow({ mode: "open" });
    const style = el("style");
    style.textContent = `
      :host { color-scheme: light dark; font: 14px system-ui, sans-serif; }
      dialog { background: var(--surface-1, #181c22); color: var(--text-1, #f1f5f9);
        border: 1px solid var(--border, #64748b); border-radius: 12px; width: min(1100px, 90vw); max-height: 88vh; padding: 24px; }
      dialog::backdrop { background: #0009; } h2 { margin: 0; } h3 { margin: 12px 0; }
      header, .actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; } header { justify-content: space-between; }
      .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
      label { display: flex; flex-direction: column; gap: 6px; } input, select, textarea, button {
        font: inherit; padding: 9px; border-radius: 6px; border: 1px solid var(--border, #64748b);
        background: var(--surface-2, #242a34); color: inherit; min-width: 0; }
      button { cursor: pointer; } button:disabled { cursor: wait; opacity: .6; }
      input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
      fieldset { margin: 16px 0; border: 1px solid var(--border, #64748b); border-radius: 8px; padding: 16px; }
      textarea { min-height: 90px; resize: vertical; } .wide { grid-column: 1 / -1; }
      [role=alert] { color: #fca5a5; } .actions { margin-top: 16px; } [hidden] { display: none !important; }
      .saved { margin: 16px 0; } p { line-height: 1.5; }`;
    const dialog = el("dialog");
    workspace = dialog;
    dialog.setAttribute("aria-labelledby", "rma-title");
    const header = el("header");
    const title = el("h2", "RMA requests");
    title.id = "rma-title";
    const close = el("button", "Close");
    close.type = "button";
    close.addEventListener("click", () => dialog.close());
    header.append(title, close);
    const hint = el("p", "Proof of concept: requests stay in this browser's extension storage. Nothing is submitted to Dash, Google Forms or a manufacturer. * Required.");
    const status = el("p");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const message = (text, error = false) => {
      status.textContent = text;
      status.setAttribute("role", error ? "alert" : "status");
    };
    const catalogStatus = el("p");
    const capture = el("button", "Capture full STOPS catalog");
    capture.type = "button";
    const stops = el("a", "Open STOPS");
    stops.href = "/tops";
    stops.target = "_blank";
    stops.rel = "noopener";
    const catalogActions = el("div");
    catalogActions.className = "actions";
    catalogActions.append(capture, stops);
    const savedLabel = el("label", "Saved local requests");
    savedLabel.className = "saved";
    const saved = el("select");
    saved.append(new Option("Choose a request", ""));
    savedLabel.append(saved);
    const form = el("form");
    const info = el("div");
    info.className = "grid";
    const controls = {};
    function field(parent, name, text, options = {}) {
      const label = el("label", `${text}${options.optional ? "" : " *"}`);
      const input = el(options.multiline ? "textarea" : options.choices ? "select" : "input");
      input.name = name;
      input.required = !options.optional;
      if (input.tagName === "INPUT") input.type = options.type || "text";
      if (options.choices) input.append(...["", ...options.choices].map((value) => new Option(value || "Select...", value)));
      if (options.list) input.setAttribute("list", options.list);
      if (options.multiline) label.className = "wide";
      label.append(input);
      parent.append(label);
      return input;
    }
    for (const [name, text] of model.fields) {
      controls[name] = field(info, name, text, { type: name === "email" ? "email" : name === "purchaseDate" ? "date" : "text",
        list: name === "location" ? "rma-locations" : undefined });
    }
    const help = el("p", "Service order: where the defect was found. Original sales order: the original device/component purchase. Copy SKU from the original order or STOPS. Confirm manufacturer from the hardware; notify your supervisor if missing.");
    const partList = el("div");
    const lists = el("div");
    const catalogs = {};
    for (const name of ["skus", "types", "manufacturers", "locations"]) {
      const list = el("datalist");
      list.id = `rma-${name}`;
      lists.append(list);
      catalogs[name] = list;
    }
    let data = { requests: [], draft: null };
    let catalog = { parts: [], types: [] };
    let activeId = null;
    let loading = true;
    const partControls = [];
    function addPart(part = {}) {
      const box = el("fieldset");
      const legend = el("legend");
      const grid = el("div");
      grid.className = "grid";
      const fields = {};
      for (const [name, text] of model.partFields) {
        fields[name] = field(grid, name, text, {
          multiline: name === "diagnostics",
          choices: name === "replaced" ? ["Yes", "No"] : undefined,
          list: { type: "rma-types", sku: "rma-skus", manufacturer: "rma-manufacturers" }[name],
        });
        fields[name].value = part[name] || "";
      }
      fields.replacementSku = field(grid, "replacementSku", "Replacement component SKU (if not 1:1)", { optional: true, list: "rma-skus" });
      fields.replacementSku.value = part.replacementSku || "";
      const replacement = () => {
        fields.replacementSku.required = fields.replaced.value === "No";
        fields.replacementSku.parentElement.hidden = fields.replaced.value !== "No";
      };
      fields.replaced.addEventListener("change", replacement);
      replacement();
      fields.sku.addEventListener("change", () => {
        const match = catalog.parts.find((item) => item.sku === fields.sku.value);
        if (match && !fields.model.value) fields.model.value = match.description;
      });
      const remove = el("button", "Remove component");
      remove.type = "button";
      const entry = { box, legend, fields, remove };
      remove.addEventListener("click", () => {
        partControls.splice(partControls.indexOf(entry), 1);
        box.remove();
        renumber();
      });
      box.append(legend, grid, remove);
      partList.append(box);
      partControls.push(entry);
      renumber();
    }
    function renumber() {
      partControls.forEach((entry, index) => {
        entry.legend.textContent = `Component ${index + 1}`;
        entry.remove.disabled = partControls.length === 1;
      });
    }
    function read() {
      return { id: activeId, ...Object.fromEntries(Object.entries(controls).map(([name, input]) => [name, input.value.trim()])),
        parts: partControls.map(({ fields }) => Object.fromEntries(Object.entries(fields).map(([name, input]) =>
          [name, name === "replacementSku" && fields.replaced.value !== "No" ? "" : input.value.trim()]))) };
    }
    function fill(request = {}) {
      activeId = request.id || null;
      for (const [name, input] of Object.entries(controls)) input.value = request[name] || "";
      partList.replaceChildren();
      partControls.length = 0;
      for (const part of request.parts?.length ? request.parts : [{}]) addPart(part);
    }
    function updateLists() {
      const optionList = (list, values) => list.replaceChildren(...[...new Set(values)].filter(Boolean).sort().map((value) => new Option(value, value)));
      catalogs.skus.replaceChildren(...catalog.parts.map((part) => new Option(part.description, part.sku)));
      optionList(catalogs.types, [...catalog.types, "Other"]);
      optionList(catalogs.manufacturers, model.manufacturers.concat(data.requests.flatMap((request) => request.parts.map((part) => part.manufacturer)))
        .concat(data.draft?.parts?.map((part) => part.manufacturer) || []));
      optionList(catalogs.locations, [...catalog.locations || [], ...data.requests.map((request) => request.location), data.draft?.location]);
      saved.replaceChildren(new Option("Choose a request", ""), ...data.requests.map((request) =>
        new Option(`${request.serviceOrder} - ${request.customer}`, request.id)));
      saved.value = activeId || "";
      catalogStatus.textContent = catalog.parts.length ?
        `${catalog.parts.length} STOPS parts, ${catalog.types.length} component categories captured ${new Date(catalog.capturedAt).toLocaleString()}.` :
        "No catalog captured. Open STOPS Parts with all filters cleared, then capture the full list.";
      catalogStatus.textContent += " Manufacturer suggestions are a common-PC starter list plus your local entries, not STOPS data or an approved vendor list. Confirm from the hardware; manual entry is allowed.";
    }
    const actions = el("div");
    actions.className = "actions";
    function action(text, handler) {
      const button = el("button", text);
      button.type = "button";
      button.disabled = true;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try { await handler(); } catch (error) { message(error.message, true); }
        finally { button.disabled = loading; }
      });
      actions.append(button);
      return button;
    }
    action("Add component", () => addPart());
    action("Save draft", async () => {
      const next = { ...data, draft: read() };
      await chrome.storage.local.set({ [key]: next });
      data = next;
      updateLists();
      message("Draft saved locally.");
    });
    action("Save request locally", async () => {
      if (!form.reportValidity()) return;
      const request = model.validate(read());
      request.id = activeId || crypto.randomUUID();
      request.savedAt = new Date().toISOString();
      const stored = await chrome.storage.local.get(key);
      const current = stored[key] || data;
      const next = { requests: [...current.requests.filter((item) => item.id !== request.id), request], draft: null };
      await chrome.storage.local.set({ [key]: next });
      data = next;
      activeId = request.id;
      updateLists();
      message("Request saved locally. It has not been submitted.");
    });
    action("New request", () => {
      if (!confirm("Start a new request? Unsaved edits will be discarded. Save a draft first to keep them.")) return;
      fill();
      saved.value = "";
      message("New local request.");
    });
    action("Copy request", async () => {
      if (!form.reportValidity()) return;
      await navigator.clipboard.writeText(model.report(read()));
      message("Request copied.");
    });
    action("Print request", () => {
      if (!form.reportValidity()) return;
      const text = model.report(read());
      const frame = el("iframe");
      frame.title = "Printable RMA request";
      frame.style.cssText = "position:fixed;width:0;height:0;border:0";
      document.body.append(frame);
      const doc = frame.contentDocument;
      doc.title = "RMA request";
      const printStyle = doc.createElement("style");
      printStyle.textContent = "@page { margin: 18mm; } body { font: 12pt system-ui; color: #000; } pre { white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.6; }";
      const report = doc.createElement("pre");
      report.textContent = text;
      doc.head.append(printStyle);
      doc.body.append(report);
      frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 60000);
      message("Print dialog opened. This does not submit the request.");
    });
    saved.addEventListener("change", () => {
      const request = data.requests.find((item) => item.id === saved.value);
      if (request && confirm("Load this request? Unsaved edits will be discarded.")) {
        fill(request);
        message("Loaded local request.");
      } else saved.value = activeId || "";
    });
    capture.addEventListener("click", async () => {
      capture.disabled = true;
      try {
        const next = model.readCatalog(document.querySelector("main"));
        await chrome.storage.local.set({ [catalogKey]: next });
        catalog = next;
        updateLists();
        message("Full STOPS catalog captured locally.");
      } catch (error) { message(error.message, true); }
      finally { capture.disabled = loading; }
    });
    form.addEventListener("submit", (event) => event.preventDefault());
    form.append(info, help, partList, actions, lists);
    dialog.append(header, hint, status, catalogStatus, catalogActions, savedLabel, form);
    shadow.append(style, dialog);
    document.body.append(host);
    dialog.showModal();
    capture.disabled = true;
    chrome.storage.local.get([key, catalogKey]).then((stored) => {
      data = stored[key] || data;
      catalog = stored[catalogKey] || catalog;
      fill(data.draft || {});
      updateLists();
      loading = false;
      actions.querySelectorAll("button").forEach((button) => { button.disabled = false; });
      capture.disabled = false;
      if (data.draft) message("Restored locally saved draft.");
    }).catch((error) => message(`RMA storage could not be loaded: ${error.message}. Close and reload Dash to retry.`, true));
  }
  function mount() {
    const lookup = document.querySelector('nav a[href="/fb-lookup"]');
    if (!lookup || lookup.parentElement.querySelector("[data-dashboard-rma]")) return;
    const button = el("button", "RMA requests");
    button.type = "button";
    button.dataset.dashboardRma = "";
    button.className = lookup.className;
    button.style.cssText = "display:block;width:100%;text-align:left;background:none;border:0;color:var(--text-1,inherit);padding:12px;cursor:pointer;font:inherit";
    button.addEventListener("click", open);
    lookup.after(button);
  }
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mount(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  mount();
})();
