# Isolated release verification

The existing local Auth/HTTP/RLS harness is reused on disposable hosted Linux
runners. No production project is linked, `.env` is refused, and no repository
secret is passed to a test. Each suite starts its own empty GoTrue/PostgreSQL,
PostgREST, Storage and captured-mail stack using pinned Supabase CLI 2.122.1.

Preparation reviews all 89 immutable migrations through the iOS push constraint.
Docker's bridge can differ from the published literal loopback endpoint. The
runner verifies the exact run-owned database container and published port, reads
its PostgreSQL system identifier directly, and binds preparation and subsequent
harness connections to that same identifier. Existing native loopback/Unix
fixtures continue to use their strict original checks. No arbitrary private or
remote database address becomes acceptable.

The suites cover native confirmed sign-in, cookie/session and role admission,
logout replay, direct cross-account PostgREST/Storage denials, support invitation
and ticket permissions, and schema grants/RLS/immutable migration hashes.
Support and schema checks share one isolated fixture; other suites are separate.
Only aggregate JSON results are retained; credentials, mail, diagnostic logs and
fixture records remain in private temporary files. This does not test a live
payment, Google OAuth, external AI response or production load capacity.

Dispatch the registered public-motion workflow on the audit branch with
`runtime_audit: true`; ordinary UI dispatches retain their existing behavior.
The runtime workflow is reusable and does not deploy or publish anything.

Upload moderation corrections follow this runtime baseline. Changing the safety
policy requires coordinated application, private evidence/cache and SQL guards,
plus an explicit existing-content audit before activation. No existing check is
silently relabelled as a new policy approval.
