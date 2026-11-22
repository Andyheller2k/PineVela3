# Public website deployment

The owner approved publication with a rollback backup. Source
`ea5245a6481d91f31edbe451438f9c51ff80ec18` was published to
https://pinevela.app on 10 November 2026 at 21:35 UTC.

This fixes compact Safari navigation and stacked About Us picture/copy overlap,
keeps the welcome artwork still, adds sharp scroll motion and slow opposing
catalog loops with hover pause, rounds the search field, and keeps map-opened
shops inside the user dashboard. Theme and workflows remain.

## Verification

[Browser run 42898986781](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42898986781)
passed 44 fixture browser checks with 32 screenshots, TypeScript and 18 theme
tests. The local private-data scan passed. All 155 expected public assets passed
anonymous HTTP and SHA-256 checks before replacing the entry page.

The raw server entry is 8,069 bytes, SHA-256
`389e4d641b4f0c6df388c30e07815371b03306be279444b1859bf8d6f036b8b2`.
Public HTML matches those bytes after excluding only the observed Cloudflare
analytics tag and its added newline; no other difference is allowed.

Live Safari confirmed the new script, seven separate navigation links above
account actions at 675 px, a still welcome, and stacked story geometry at 620 px.
The picture keeps its normal flow position and a 26 px gap above copy at two
scroll positions, without scroll blur. Each live catalog currently has one item
and remains static; catalog looping and hover pause passed fixture checks.

Anonymous GETs returned 200 for health and shared settings, and 401 for the
protected admin endpoint. Verification made no account, setting, report or
database mutation. Real-account map acceptance remains an owner test; five
fixture cases passed. Its [native checkpoint](ios-browser-preview.md) also
passed and is uploaded to Appetize.

## Backup and rollback

The complete previous frontend is retained in the hosting home directory as
`pinevela-frontend-before-20261110-ea5245a`. Its 8,069-byte entry matches SHA-256
`268330bd1adbf6a0388dafc6c48326bfb3d4436e025f9cda9894478f86408f62`;
its asset inventory matches 6,494 files totaling 149,196,879 bytes.

Publication added 121 hashed assets, reused 34 identical assets, retained all
6,494 older assets for open sessions, and replaced index.html last. Other
public files and the backend remained in place; no restart was required.

Restore the verified backup index.html over `pinevela-app/dist-supabase/index.html`
using cPanel File Manager, then verify delivery. Previous assets are retained;
keep them in place. Do not restore customer or backend data for this frontend
rollback. The package, evidence and detailed instructions are retained in
`PineVela-website-ready-20261110/` in the owner's Downloads folder.
