# RMA proof of concept

Run `node build.js` at the manager root, reload the extension, then reload Dash.
**RMA requests** is injected below Fishbowl lookup in Inventory & Purchasing.
The workspace supports multiple components, local saved requests/drafts,
copying, and a clean print layout. All PDF fields are included; a replacement
SKU is required when a component is not replaced 1:1.

To populate the full part list, open `/tops`, select **Parts**, clear the search,
choose **All categories** and **All parts**, open RMA requests, and click
**Capture full STOPS catalog**. Capture refuses incomplete/filtered lists.
The catalog and site-location suggestions are shared with RMA requests on the same Dash origin. Selecting a
SKU fills an empty model field from its STOPS description; review it.

STOPS exposes SKU, description and component categories, **not a dedicated
manufacturer list or manufacturer part/serial numbers**. Enter these from the
hardware. Manufacturer suggestions use a clearly labeled common-PC starter
list plus local requests/drafts, not an approved list or STOPS manufacturer data.
Manual entry is allowed; no manufacturer is guessed from an ambiguous SKU.
Locations are suggested from STOPS sites and local requests/drafts.

**Save draft** allows incomplete information. **Save request locally** validates
all required fields. Loading a saved request and saving again updates it.
Save edits before starting a new request, switching requests, or reloading.
Data is local to this browser extension and Dash origin, not synchronized,
and not submitted to Google Forms, Dash, or a manufacturer. Clearing extension
storage/uninstalling loses it. Printing/copying does not save or submit it.

Tests: `node --test Plugins/Dashboard-Tool/rma/model.test.cjs` from the root.
