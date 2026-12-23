(() => {
  if (globalThis.__gorgiasQueueInstalled) return;
  globalThis.__gorgiasQueueInstalled = true;
  let busy = false;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== "gorgiasSupportQueue") return false;
    if (sender.id !== chrome.runtime.id) {
      respond({ ok: false, error: "Queue requests must come from this extension." });
      return false;
    }
    if (busy) {
      respond({ ok: false, error: "A Support queue refresh is already running. Please wait." });
      return false;
    }
    busy = true;
    (async () => {
      const group = [...document.querySelectorAll('[role="group"]')].find((node) => {
        const label = node.getAttribute("aria-label") || (node.getAttribute("aria-labelledby") || "")
          .split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ");
        return /SUPPORT/i.test(label);
      });
      if (!group) throw new Error("Expand the Support group in Gorgias, then refresh the queue.");
      const views = [...group.querySelectorAll('a[href^="/app/views/"]')].map((link) => ({
        id: /^\/app\/views\/(\d+)$/.exec(link.getAttribute("href"))?.[1],
        name: link.querySelector('[data-name="text"]')?.textContent.trim() ||
          link.innerText.trim().replace(/\s+[\d.,]+k?$/i, ""),
      })).filter((view) => view.id && !/^Snoozed$/i.test(view.name));
      const tickets = await globalThis.gorgiasQueue.collect(views, async (url) => {
        const response = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`Gorgias returned HTTP ${response.status}. Queue not updated; check your login and retry.`);
        if (!response.headers.get("content-type")?.includes("application/json")) {
          throw new Error("Gorgias returned a login page or an unexpected response. Sign in and retry.");
        }
        return response.json();
      }, location.origin);
      return { ok: true, tickets, views, fetchedAt: new Date().toISOString() };
    })().then(respond).catch((error) => respond({ ok: false, error: error.message }))
      .finally(() => { busy = false; });
    return true;
  });
})();
