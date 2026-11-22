# Cloudflare protection — 7 November 2026

Cloudflare is active for `pinevela.app`. The production root and `www` records
are proxied, enabling Cloudflare's automatic DDoS mitigation on those hosts.
This is the Free plan; [automatic DDoS protection is available on all plans](https://developers.cloudflare.com/ddos-protection/).

## Configuration

- Nameservers: `karsyn.ns.cloudflare.com`, `mark.ns.cloudflare.com`.
- All 20 effective DNS records were copied and compared with Spaceship's full
  inventory. Mail routing, merged SPF, both DKIM records, mail-delivery aliases,
  Google ownership and provider verification records are preserved.
- FTP, WebDisk and mail remain DNS-only. Preview and its `www.preview` alias
  retain their existing direct HTTPS path. Universal SSL covers the production
  hosts; [it does not cover nested aliases such as www.preview](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/).
- Full (strict) HTTPS validates the origin certificate; HTTP redirects to HTTPS.
  Minimum TLS is 1.2. Browser cache lifetime respects existing origin headers.
- Under Attack Mode remains off. There is no blanket challenge in front of
  app API calls. Existing submission CAPTCHA requirements remain unchanged.
- DNSSEC signing is enabled at Cloudflare. Its replacement DS was matched
  cryptographically to the DNSKEY served by Cloudflare and saved at Spaceship:
  key tag 2371, algorithm 13, digest type 2. At 13:49 UTC both Google's and
  Cloudflare's public resolvers returned the production addresses with DNSSEC
  validation (`AD=true`). Cloudflare reports DNSSEC active.

## Verification

Cloudflare activated at 13:19 UTC. Its Universal SSL certificate was verified
active before enabling the production proxy. Requests forced through its actual
edge, with normal certificate validation, returned:

| Check | Result |
| --- | --- |
| Homepage | 200, Cloudflare response, no challenge |
| API health, public residences, marketplace | 200, dynamic/no-store |
| Signed-out account bootstrap | 401 JSON, no-store |
| `.env`, `.security/` | 403 |
| Public marketplace and residence card photographs | 200 WebP, public-photo marker and strong ETag preserved |

Photo responses retain `private, no-cache, max-age=0, must-revalidate`; account
responses are not placed in the shared CDN cache. This preserves authorization
checks and the app's existing conditional image delivery.

Android's actual HTTP client signature (`okhttp/5.4.0`) and Chrome's Android
signature both returned 200 from the health endpoint. A separate diagnostic
using Python's default user agent received Cloudflare error 1010 from Browser
Integrity Check. This was isolated to that client signature; protection was
retained after checking the clients the app uses.

These were ordinary availability/privacy checks. No attack or load test was
performed against production. Mail DNS was verified; this does not establish
that a new test message has been delivered.

## Operations

The PineVela-only API token is stored under `.security/cloudflare/` with owner-only
access. It permits DNS Edit, Zone Read and Zone Settings Edit and expires on
7 December 2026 at 23:59:59 UTC. It is an operations credential and is not needed
for ongoing protection. Do not upload it or include it in source/release ZIPs.
Original DNS/settings snapshots and individual write receipts are retained in
the same private directory.

Protection applies to proxied hosts. Shared-host origin firewall and visitor-IP
handling verification remain pending. Do not assume the underlying hosting IP
is restricted to Cloudflare merely because the website is proxied.
Ask the hosting provider to verify its trusted Cloudflare/Apache proxy chain and
original visitor-IP restoration before changing `PINEVELA_TRUST_PROXY`. The app
requires explicit trusted proxy IPs/CIDRs; trusting arbitrary forwarded headers
would permit spoofing, while treating every visitor as one proxy IP can group
unrelated users into the same request budget.

If a proxy problem occurs, investigate the Cloudflare response and origin health
first. A proxy-only rollback can restore direct web routing while keeping DNS
and its current DNSSEC delegation in Cloudflare. A nameserver rollback requires
its own DNSSEC transition; never restore old nameservers underneath the current
Cloudflare DS record.
