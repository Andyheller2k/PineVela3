# Public and support glass

The public welcome, Why Us, company sections, Help, FAQ and service pages share
a tinted, blurred header. Public navigation remains fixed; support titlebars
remain sticky for both guests and signed-in accounts. The tint is 80% white in
light mode and 82% navy in dark mode, with a 10px backdrop blur. This replaces
the opaque support-header treatment described in the previous chrome update.
Reduced transparency, increased contrast, forced colors and browsers without
backdrop filtering use a solid background.

The welcome section retains its existing content, routes and scrolling behavior.
Its diagonal separates white/blue in light mode and navy/yellow in dark mode.
On narrow screens the diagonal begins below the copy. Two cached dust textures
move behind the portrait across the viewport, using blue or gold by theme.
The signup button shares the brand card's soft reflection and floats gently.
Ambient motion pauses offscreen and respects reduced motion.

iOS login and signup reuse the existing auth-card tint with lighter blur so the
portrait remains visible. Native accessibility preferences retain solid cards. Devices that reject the
responsive WebP portrait fall back to the matching bundled PNG.

Browser verification covers phone and desktop sizes, pinned public/support
headers, navigation reachability, contrast, dust texture budgets and motion
preferences. The iOS preview additionally checks auth-card paint and support
glass inside the actual WKWebView. Browser fixtures contain synthetic data and
do not certify production account, payment or moderation behavior.

Published 12 November 2026: the two hosted browser suites passed 44 and 84
checks, with 100 screenshots. Live Safari passed 20 checks, including scrolled
Help, FAQ, Why Us and About Us in both themes at narrow and desktop sizes.
The iOS Simulator preview passed 24 Swift core tests and 14 actual app tests;
Appetize confirmed its upload in the owner's Andy Heller account.
The public frontend has a verified rollback backup. The wider release audit
and physical-device signing remain separate work.
