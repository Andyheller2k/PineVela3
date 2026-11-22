# Map store navigation

The shared map previously sent every View shop action to the public storefront
route. The user dashboard now supplies its existing storefront callback, so a
shop opened from the map appears in the Merchant storefront overlay while the
user route, account context and dashboard navigation remain in place. Closing
it returns to that dashboard. Public map entries retain the public store route.

Store IDs remain selectors, not authorization. No authentication, API ownership,
RLS or payment behavior changes. Owned browser fixtures cover primary-user map
search/open/close in two widths and themes, plus the public fallback. No customer
account, live settings or real report is modified by these checks.

The loopback preview includes searchable fixture shops. Open
`http://127.0.0.1:5173/?visual_role=user&visual_theme=light#/user/dashboard`
to inspect the user-page flow. This does not sign into a real account.

[Browser run 42858180841](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42858180841)
passed all five map cases at `8cc091e2226a1f617fde91a79fc82f0e32b498aa`: user
search/open/close in both themes and phone/desktop widths, plus public fallback.
The same source passed the [hosted iPhone build](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42858187655).

The latest [browser run 42898986781](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42898986781)
also passed all five map cases at `ea5245a6481d91f31edbe451438f9c51ff80ec18`.
That source is published on the website. The native checkpoint above is uploaded
to Appetize; owner acceptance with a real account remains pending.
