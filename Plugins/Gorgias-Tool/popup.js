(() => {
  const model = globalThis.gorgiasQueue;
  const key = "gorgias-queue-weights-v1";
  const status = document.getElementById("status");
  const refresh = document.getElementById("refresh");
  const save = document.getElementById("save");
  const search = document.getElementById("search");
  const queue = document.getElementById("queue");
  let weights = structuredClone(model.defaults);
  let tickets = [];
  let loaded = false;
  let fetchedAt;
  let views = [];
  let refreshError = "";
  let timer;
  const inputs = { views: new Map(), priorities: new Map() };
  const message = (text, error = false) => {
    status.textContent = text;
    status.setAttribute("role", error ? "alert" : "status");
  };
  function addWeight(kind, name) {
    if (inputs[kind].has(name)) return;
    const label = document.createElement("label");
    label.textContent = name;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "any";
    input.required = true;
    input.value = String(weights[kind][name] ?? 0);
    label.append(input);
    document.getElementById(kind === "views" ? "viewWeights" : "priorityWeights").append(label);
    inputs[kind].set(name, input);
  }
  function render() {
    const rows = model.rank(tickets, weights);
    const query = search.value.trim().toLowerCase();
    const filtered = rows.filter((ticket) => `${ticket.id} ${ticket.subject} ${ticket.views.join(" ")}`.toLowerCase().includes(query));
    queue.replaceChildren(...filtered.map((ticket) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.textContent = `#${ticket.id} ${ticket.subject || "(No subject)"}`;
      const view = views.find((entry) => ticket.views.includes(entry.name));
      link.href = `https://metapcs.gorgias.com/app/views/${view.id}/${ticket.id}`;
      link.target = "_blank";
      link.rel = "noopener";
      const details = document.createElement("p");
      details.textContent = `Score ${ticket.score.toFixed(1)} = ${ticket.age.toFixed(1)}h old + ${ticket.viewBonus}h view + ${ticket.priorityBonus}h priority. Created ${new Date(ticket.created_datetime).toLocaleString()}. ${ticket.views.join(", ")}`;
      item.append(link, details);
      return item;
    }));
    if (loaded) message(`${refreshError ? `${refreshError} Previous snapshot displayed; it is not current. ` : ""}${filtered.length}/${rows.length} open, unsnoozed tickets. Snapshot fetched ${new Date(fetchedAt).toLocaleString()}. Refresh to fetch ticket changes.`, !!refreshError);
  }
  refresh.addEventListener("click", async () => {
    refresh.disabled = true;
    clearInterval(timer);
    message("Reading every Support view and page...");
    try {
      const tabs = await chrome.tabs.query({ url: "https://metapcs.gorgias.com/*" });
      const tab = tabs.sort((a, b) => Number(!!b.active) - Number(!!a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
      if (!tab) throw new Error("Open and sign in to Gorgias first.");
      const result = await chrome.tabs.sendMessage(tab.id, { type: "gorgiasSupportQueue" });
      if (!result?.ok) throw new Error(result?.error || "Gorgias did not respond. Reload its page after reloading the extension.");
      model.rank(result.tickets, weights);
      tickets = result.tickets;
      views = result.views;
      fetchedAt = result.fetchedAt;
      loaded = true;
      refreshError = "";
      for (const view of result.views) addWeight("views", view.name);
      render();
      timer = setInterval(() => {
        try { render(); } catch (error) { clearInterval(timer); message(error.message, true); }
      }, 60000);
    } catch (error) {
      refreshError = error.message;
      message(`${error.message}${loaded ? " Previous snapshot is still displayed; it is not current." : ""}`, true);
    } finally { refresh.disabled = false; }
  });
  document.getElementById("weights").addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      const next = Object.fromEntries(Object.entries(inputs).map(([kind, fields]) => [
        kind, Object.fromEntries([...fields].map(([name, input]) => [name, input.valueAsNumber])),
      ]));
      model.rank(tickets, next);
      await chrome.storage.local.set({ [key]: next });
      weights = next;
      render();
      if (!loaded) message("Bonuses saved. Refresh to fetch the Support queue.");
    } catch (error) { message(error.message, true); }
    finally { save.disabled = false; }
  });
  search.addEventListener("input", () => {
    try { render(); } catch (error) { message(error.message, true); }
  });
  chrome.storage.local.get(key).then((stored) => {
    if (stored[key]) weights = { views: { ...weights.views, ...stored[key].views }, priorities: { ...weights.priorities, ...stored[key].priorities } };
    model.rank([], weights);
    for (const kind of Object.keys(inputs)) for (const name of Object.keys(weights[kind])) addWeight(kind, name);
    refresh.disabled = save.disabled = false;
    message("Ready. Refresh to fetch all Support tickets.");
  }).catch((error) => message(`Could not load queue settings: ${error.message}. Reload the panel to retry.`, true));
  window.addEventListener("unload", () => clearInterval(timer));
})();
