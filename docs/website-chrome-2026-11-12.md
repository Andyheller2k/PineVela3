# Website UI fixes — 12 November 2026

Published source `391755296f82e862b69db92d903dedc486f0e3db` to pinevela.app with
the owner's explicit approval and a verified rollback backup. Fixes cover opaque
dark Help/FAQ/customer-service headers, resident mobile scroll clearance and
animated detailed/compact desktop sidebars. Theme and destinations retain their behavior.

The frontend added 119 hashed assets, reused 36 and retained all 6,615 previous
assets. Every one of the 155 expected public asset hashes passed before the
entry switched. The raw entry SHA-256 is
`4ba29dc40c23c5ab0fa2a06e43367eb1bc9e99a635cfee46a1e518ef8f8db3d0`.
The previous frontend is in home-relative
`pinevela-frontend-before-20261112-3917552/dist-supabase`.

The public entry matches the compiled frontend, allowing only Cloudflare's
added analytics tag/newline. Safari passed compact menu, static hero, separate
mobile story images and catalog configuration. Anonymous health/settings GETs
returned 200 and the admin endpoint 401. Shared role-specific coverage passed
68 read-only browser scenarios; no account actions or settings changes were
performed. No backend deployment or restart was needed.

Local review, rollback instructions, exact ZIP/file hashes and verification
records are in `/Users/oniko/Downloads/PineVela-website-chrome-20261112/`.
The APK is a separate stored file in cPanel's home `pinevela-downloads` folder;
it was not installed or applied to the website.
