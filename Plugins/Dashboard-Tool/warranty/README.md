# Warranty contact tracking

A warranty order can only be claimed from the side panel while its Pound list
lead is open and claimed on Dash (`dash.metapcs.com` or
`metapcs-platform.web.app`). Shopify badges still show every order, but they
can only change the status of an order that is already claimed; a **Not
contacted** order has no logging options there. The background worker enforces
this, so a Shopify page can never start a claim.

Once an order is claimed, click its Shopify badge to change its status,
including **Called** and **Emailed**. The warranty team log also offers these
statuses in each order's status menu. An archived tracker entry remains claimed:
changing its status on Shopify or Dash restores it to the active log without
changing its owner.

The order's owner can choose **Unclaim · Not contacted** in either menu. This
removes the order from the team log and shows **Not contacted** on Shopify;
another teammate can then claim it under their own name from its Dash lead.
Unclaiming is distinct from archiving with the × button. Archived orders remain
marked as contacted on Shopify and can be found under **Archived** in the team
log. Use **Restore** to return an entry to the active log and restart its status
timer.

## Regular poundlist tab

The Dashboard team trackers have separate **Regular poundlist** and **Warranty
log** tabs. Regular includes only financing and abandoned-cart leads; warranty,
Help Desk and other leads are excluded. Open the lead on Dash, then record a
call, text or email, or save its Regular status. The tracker offers All/Me/Archived,
status and lead-type filters, search, CSV export and a link back to Dash.

Only a lead's owner can change its Regular status, archive, restore or unclaim it.
Archiving keeps the claim and activity; Regular archives remain until restored
or unclaimed (the warranty retention policy below does not apply). Shared
records contain only lead ID/type, owner, status, archive flag and contact times.
Customer names, phone numbers, email, orders and Dash links are read from the
device-local lead history; another device may show only the shared fields.
Firestore rules must allow an optional `hidden` boolean on `dashboardLeads`
(it is only sent while a lead is archived). Refresh/save failures are shown in the tracker.

## Warranty no-answer attempts

Choose **First attempt**, **Second attempt** or **Last attempt** when the warranty
status is **No answer**, either above the messages or in the team log. Save the
status to persist the choice. The first attempt uses the order's tone; the second
uses the Investment follow-up (best revival rate, 3/4) and the last uses the Golden
pitch "last window" close (2/2). Copying a message does not automatically advance
the attempt. Older records start at First attempt.

Unclaimed orders remain as hidden shared records so incremental synchronization
can update other devices; they are not included in the archive.

## Warranty pricing

Choose either **Watercooled** or **Custom build**; leave both off for a normal
ready-to-ship (RTS) PC. Choosing one turns the other off. A manual selection is
kept when the Shopify order is read again. Custom build plans are $180 for two
years and $270 for three years per PC. Watercooled plans remain $499 and $799.

## Appearance and messages

Plugin Manager's **Appearance > Theme** menu applies to all plugin panels.
Graphite is a cool charcoal palette; Carbon is its near-black counterpart.
Mono uses true black and silver, Violet pairs charcoal with lavender, and
Forest uses dark green and sage. Oxide and Blueprint add red and blue accents
on deep backgrounds. Paper uses clean white and blue; Linen uses warm white
and charcoal. Saved theme choices migrate automatically to the replacements.

The Dashboard uses a single column in the side panel and puts customer details
beside messages in wider windows. **Sender details** holds the name and callback
number used in outreach. Message styles are **Standard**, **Casual** and **Short**;
existing saved style selections are unchanged.

Warranty pitches now include Friendly investment, Tech investment and Friendly
tech, combining the best pitch results: Friendly (90%), Investment (88%) and Tech
recommendation (86%). Existing tones and IDs are kept. Decline follow-ups for
Peace of mind (2/2 saves) and Tech recommendation (2/3) are unchanged; weaker
tones (Control, Golden pitch, Concise, Investment, Consultative) now use the same
"no surprises later" structure. These small samples guide wording, not a promised win rate,
and are not added to live A/B counts. New response types cover price concerns,
coverage terms, missing invoices, respecting a decline, budget fit, technical
comparisons, reconnecting and arranging callbacks. Prices and the before-pickup
or-delivery requirement are unchanged.

## Retention

- **Texted**, **Called**, and **Emailed** entries are archived after 30 days in
  their current status. Changing between these statuses restarts the timer;
  saving the same status does not. Other statuses are not automatically archived.
- An archived tracker entry is permanently deleted after 60 days unless it is
  restored or its status is updated. The archive shows its deletion date.
- The warranty tracker's **Paid** status is never archived or automatically
  deleted, and the archive button is unavailable for it. Previously hidden
  Paid entries are restored. This is separate from Shopify's payment status.
- The first updated extension to see an older archive without a reliable archive
  date starts a fresh 60-day grace period. Changes from older extension versions
  can also restart a timer conservatively, so all teammates should update.

Deletion removes the shared tracker entry and its cached, device-local customer
details as devices synchronize. It does **not** delete the Shopify order or
copies in drafts, exported files, or backups. Records with unsupported statuses
are excluded from automatic retention. Checks run while Chrome is open and a
user is signed in, including an hourly check while idle; anything due while
everyone is offline is processed at the next check. Firestore rules must allow
the signed-in user to update `statusSince`, `archivedAt`, and
`retentionUpdatedAt` and to delete tracker documents. Sync errors are reported
in the panel and background errors are logged.

Run the warranty tests from the repository root:

```powershell
node --test Plugins\Dashboard-Tool\warranty\warranty-status.test.cjs Plugins\Dashboard-Tool\warranty\shopify-status.test.cjs Plugins\Dashboard-Tool\warranty\team-log-status.test.cjs Plugins\Dashboard-Tool\warranty\scripts.test.cjs Plugins\Dashboard-Tool\outreach\tracker.test.cjs
```
