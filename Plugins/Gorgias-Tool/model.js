(() => {
  const defaults = {
    views: { ASAP: 72, VIP: 48, CSAT: 24, Scheduled: 0, Tickets: 0, SteamOS: 0,
      "UPS Claim": 0, "Paid Service": 0, Watercooling: 0, "Alexander-Support": 0 },
    priorities: { urgent: 72, high: 24, normal: 0, low: 0 },
  };
  function bonus(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("Priority bonuses must be non-negative numbers of hours.");
    return value;
  }
  function rank(tickets, weights, now = Date.now()) {
    Object.values(weights.views).forEach(bonus);
    Object.values(weights.priorities).forEach(bonus);
    return tickets.filter((ticket) => ticket.status === "open" &&
      (!ticket.snooze_datetime || Date.parse(ticket.snooze_datetime) <= now)).map((ticket) => {
      const created = Date.parse(ticket.created_datetime);
      if (!Number.isFinite(created)) throw new Error(`Ticket ${ticket.id} has no valid creation date. Refresh after checking Gorgias.`);
      const age = Math.max(0, (now - created) / 3600000);
      const viewBonus = Math.max(0, ...ticket.views.map((view) => bonus(weights.views[view] ?? 0)));
      const priorityBonus = bonus(weights.priorities[ticket.priority] ?? 0);
      return { ...ticket, age, viewBonus, priorityBonus, score: age + viewBonus + priorityBonus };
    }).sort((a, b) => b.score - a.score || Date.parse(a.created_datetime) - Date.parse(b.created_datetime) || a.id - b.id);
  }
  async function collect(views, fetchPage, origin) {
    if (!views.length) throw new Error("No Support views found. Expand the Support group in Gorgias and refresh.");
    const merged = new Map();
    for (const view of views) {
      if (!/^\d+$/.test(String(view.id))) throw new Error("Invalid Support view ID.");
      let path = `/api/views/${view.id}/items?order_by=created_datetime:asc&limit=25`;
      const seen = new Set();
      while (path) {
        const url = new URL(path, origin);
        if (url.origin !== origin || !new RegExp(`^/api/views/${view.id}/items/?$`).test(url.pathname)) {
          throw new Error(`Invalid pagination URL for ${view.name}. Queue not updated.`);
        }
        url.searchParams.set("order_by", "created_datetime:asc");
        url.searchParams.set("limit", "25");
        if (seen.has(url.href) || seen.size >= 1000) throw new Error(`Pagination did not complete for ${view.name}. Queue not updated.`);
        seen.add(url.href);
        const page = await fetchPage(url.href);
        if (!page || !Array.isArray(page.data) || !page.meta || !Object.hasOwn(page.meta, "next_items")) {
          throw new Error(`Unexpected Gorgias response for ${view.name}. Queue not updated.`);
        }
        for (const item of page.data) {
          if (!Number.isSafeInteger(item.id) || typeof item.status !== "string" ||
              typeof item.created_datetime !== "string" || typeof item.subject !== "string" ||
              (item.snooze_datetime != null && !Number.isFinite(Date.parse(item.snooze_datetime)))) {
            throw new Error(`Unreadable ticket in ${view.name}. Queue not updated.`);
          }
          let ticket = merged.get(item.id);
          if (!ticket) {
            ticket = { id: item.id, subject: item.subject, status: item.status, priority: item.priority,
              created_datetime: item.created_datetime, snooze_datetime: item.snooze_datetime, views: [] };
            merged.set(item.id, ticket);
          }
          if (!ticket.views.includes(view.name)) ticket.views.push(view.name);
        }
        const next = page.meta.next_items;
        if (next !== null && typeof next !== "string") throw new Error(`Unreadable pagination for ${view.name}.`);
        path = next;
      }
    }
    return [...merged.values()];
  }
  globalThis.gorgiasQueue = { defaults, rank, collect };
})();
