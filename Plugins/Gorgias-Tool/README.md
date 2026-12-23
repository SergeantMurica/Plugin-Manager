# Gorgias Tool

Run `node build.js` at the manager root, reload the extension and Gorgias page,
then select **Gorgias Tool** in the manager. Sign in to Gorgias and expand the
**Support** group before clicking **Refresh all Support views**.

The tool reads the authenticated, same-origin `/api/views/{id}/items` endpoint,
follows every `meta.next_items` cursor, and combines all views currently in
Support. Tickets appearing in multiple views are shown once. The Snoozed view,
closed tickets, and tickets snoozed into the future are excluded. No ticket or
Gorgias view is modified. Failed fetches/pagination are reported, never shown as
a successful partial refresh.

Ranking: **age since creation in hours + highest matching view bonus + native
priority bonus**, descending. Ties use creation date (oldest first), then ID.
Bonuses do not accumulate across overlapping views. Defaults: ASAP +72h,
VIP +48h, CSAT +24h; native urgent +72h and high +24h; all others zero.
Edit and save nonnegative bonuses in the panel; zero all bonuses for strict
oldest-to-newest ordering. Unknown/new views default to zero and get editable
controls after refresh.

Settings persist locally; tickets remain an in-memory snapshot. Age-based
ranking recalculates each minute; use Refresh to retrieve actual ticket changes.
The endpoint/markup is an internal Gorgias integration, so changes may require
adapting the parser; login/format failures surface explicitly.

Tests: `node --test Plugins/Gorgias-Tool/model.test.cjs` from the root.
