# Installed web app entry and public item theme

Installed web apps launch `/#/login`. Previously only native Android/iOS builds
redirected a restored account from that route, so a valid saved web session could
still show the login form. Installed web apps now reuse the native welcome entry
and resume the server-verified account destination, including explicit login-form
entries. A temporary verification failure offers Retry connection; it does not
invent an identity or ask the user to replace an uncertain session.

Signed-out installed apps show the existing glass welcome card, portrait,
theme switch, Sign in and Create an account actions. Forms remain in the app.
Ordinary browser visits retain the website landing and login entry. Installed web
welcome chrome uses browser safe-area insets; native shells keep their own insets.

Authentication remains in the existing seven-day HttpOnly cookies, with Secure
in production and SameSite=Strict. Expiry/refresh, explicit sign-out, revocation,
account restrictions and server authorization are unchanged. No token or saved
profile in browser storage can authenticate a user.

Public item/service detail routes now receive the same public appearance
classification as the catalog and store pages, both before React paints and at
runtime. Their header therefore uses white fields and blue labels in light mode,
and navy fields with yellow labels in dark mode.

Verification covers installed welcome links and theme changes, fresh-document
role restoration, expired and temporarily unavailable sessions, normal-browser
entry and public detail header colors at phone, tablet and desktop widths.
Browser fixtures are synthetic and restricted to loopback; they do not establish
real provider authentication or physical home-screen installation. Relevant
session, route, theme and worker checks accompany the build. This is a frontend
update requiring no database migration or server dependency change.
