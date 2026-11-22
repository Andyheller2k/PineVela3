# Marketplace pages — 17 November 2026

Items and services open full pages, with a gallery, price options, description,
location/contact details, verified purchase reviews and related listings.
Selecting a price option shows its photo in the main gallery. Back and Forward
restore the listing's selected option. Thumbnails preview photos inline and the
large photo opens the full-screen viewer.
The fixed phone action bar opens the existing booking or purchase dialog over
the page. Chat remains buyer-to-seller only. Store profiles are full pages too.

Buyer routes:

- `/user/dashboard/items/:listingId`
- `/user/dashboard/stores/:storeId`
- `/user/dashboard/merchant`

Public listings use `/pinemarket/items/:listingId`; the existing public store
route remains `/pinemarket/stores/:storeId`. Previous `marketItem`, `marketStore`
and public `listing` links redirect to these pages. The buyer dashboard stays
mounted during marketplace navigation, retaining catalog filters, scroll
positions and decoded images. Related listings use the existing public catalog,
exclude the current listing and unavailable stock, and render in bounded batches.

The buyer home puts categories inside Filters. Merchant uses the same idle style
as the other tabs and gains a gold glow and blue icon when selected.
AI is a small translucent floating control on buyer screens. The duplicate
merchant entry in Options is removed. Merchant information is a full page; the
existing registration and verification dialogs remain unchanged.

Product actions use blue in light mode and yellow in dark mode. Reviews reuse
public, purchase-verified projections; submitting reviews still requires a
completed purchase. Existing server authorization, stock/price checks, PINs,
checkout and Android digital-subscription restrictions remain in force.
Analytics sends general listing/store route labels, with no raw IDs or queries.
No database migration or backend/dependency deployment is required for this UI.

The layout follows the supplied AliExpress phone references: photo-led details,
reviews, a reachable purchase action and continued discovery. PineVela's own
palette and components are retained. Its [official app listing](https://play.google.com/store/apps/details?id=com.alibaba.aliexpresshd&hl=en)
also describes direct seller communication and shopping discovery.

Verification uses synthetic, loopback-only accounts: 30 browser scenarios on the
web build and 30 on the actual Android web bundle with a synthetic native bridge,
at 320–1440 px in both themes. These cover real touch taps on images/titles,
booking dialogs, reviews, related navigation, store pages, registration dialogs
and retained catalog DOM. TypeScript, marketplace/analytics/UI tests, mobile
regressions and security checks accompany the change. These fixtures do not
claim live authentication, completed purchases or physical-device acceptance.

Android APK and AAB candidates are saved under `releases/android/`, signed with
the existing upload certificate. No store submission is made. Shared source is
ready for the Mac iOS build; Xcode/iOS binaries cannot be rebuilt on Ubuntu.
Publication results and artifact hashes are recorded separately with this
release's verification evidence.
