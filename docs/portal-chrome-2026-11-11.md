# Support headers and resident scroll clearance

The owner reported transparent dark Help, FAQ and customer-service headers and
an empty strip above resident navigation. Both were reproduced using local,
read-only fixtures, without a customer account or backend write.

The support header's paint used `--pv-panel`, overridden by product navigation
to 18% opacity. It disabled backdrop filtering but retained the transparent
paint. The dark product support header now uses the existing opaque canvas
color. Public/light palettes and glass on other surfaces retain their rules.
At both 390 px and 1440 px the measured header changed from
`rgba(0,29,61,.18)` to opaque `rgb(0,29,61)` while scrolling.

The resident content pane reserved mobile navigation twice: a 180 px bottom
margin plus the shared measured navigation padding. At 390×844 the pane ended
at y664 and navigation began at y740, leaving a 76 px non-scrolling strip.
Removing that margin lets the pane fill its viewport; the shared padding keeps
its final controls above navigation. Desktop's existing zero margin is retained.
The after-preview has pane bottom y844 and the same navigation top y740, with
the last real card above navigation and no intervening dead strip.

The browser regression suite covers four widths and both themes, scrolled
Help/FAQ/service headers, public guest palettes, resident native wheel scrolling,
last-action pointer reachability, overflow and the existing five map-store cases.
An in-app iOS fixture adds actual WebKit header paint and resident clearance
checks. It does not submit reports or change settings/accounts. Hosted results
are recorded with the generated packages after completion.

Shared source changes apply to both bundled apps and the website frontend.
The requested APK upload does not deploy the website. Real-device acceptance
remains owner testing; iOS signing still awaits Apple enrollment.

## Desktop sidebar motion

The owner also reported an instantaneous compact/detailed sidebar switch.
Those layouts replace their aside elements, so an existing CSS transition on
the detailed aside never interpolated between them. The shared layout hook now
captures the displayed width and animates the replacement's width and flex basis
for 280 ms. The main pane follows the actual flex layout, without scaling text.
An interrupted toggle starts at the displayed intermediate width. Keyboard focus
and the saved layout preference remain intact. Reduced motion skips the effect;
changing that preference or leaving desktop size settles an active transition.

Browser coverage adds expansion/contraction across five roles, two desktop
widths and both themes, plus interruption, reduced-motion and mobile cases.
The combined suite now expects 68 checks, including the five existing map cases.

## Verified packages and publication — 12 November 2026

Application checkpoint `7e74320c2ec8d37fd65c039043bba72e5314f8de` passed 68 browser
scenarios with 46 screenshots. The iPhone preview run 43102433953 passed all
13 in-app checks, including opaque WebKit support-header paint and last resident
control clearance. Device run 43102468403 produced verified unsigned arm64
packages. Later source `391755296f82e862b69db92d903dedc486f0e3db` only corrects the
Android packaging parser; its app source is identical and Android run 43217928696
passed the same 68 browser checks plus native/mobile/theme verification.

The owner separately approved website publication. The frontend is live with
all 155 public asset hashes verified and the previous full frontend retained
in `pinevela-frontend-before-20261112-3917552/dist-supabase`. Safari verified
existing public menu, story spacing and catalog behavior; role-specific fixes
were tested with read-only fixtures. No production account was altered or
backend restarted. Real-account and physical-device acceptance remain owner tests.
