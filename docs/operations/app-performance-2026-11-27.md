# PineVela performance check — November 27, 2026

The production site was measured with read-only public requests. The performance changes were checked in a restored local database and a browser fixture before going live. No production credentials, user records, or write operations were used for the browser checks. The live retest is recorded below.

## Production baseline

Three sequential HTTPS GETs per route, from the development machine. First byte includes connection, network, and server wait. Payload sizes are compressed response bodies. This is a short sample, not a production latency percentile across visitors.

| Route | Median first byte | Range | Payload |
| --- | ---: | ---: | ---: |
| Landing document | 0.541 s | 0.399–0.648 s | 3,090 B |
| Health | 0.534 s | 0.397–0.641 s | 40 B |
| Platform settings | 1.305 s | 0.889–1.521 s | 127 B |
| Partner list | 1.826 s | 1.787–1.935 s | 112 B |
| Market, first 12 listings | 2.439 s | 2.300–2.642 s | 785 B |
| Residences, first 12 properties | 1.205 s | 1.159–1.289 s | 481 B |

The median time to finish downloading the Market body was 2.439 s. These reads spent almost all of their time waiting for a response. Before deployment, the Market path selected a page, then started a second restricted transaction to get its ratings, images, and pricing options. The new query selects and decorates the bounded page in a single restricted transaction. It keeps the maintenance check, public database role, response projection, sort order, cursor, ETag, and existing cache behavior. A settings read now uses one statement without an explicit transaction. The public settings response still uses the same projection and `no-store` policy. No migration is needed.

A separate read-only test from the development machine to the cloud database measured five `SELECT 1` round trips of 408, 231, 194, 186, and 266 ms. This route is separate from the hosting server's route. The database's historical statement statistics showed mean SQL time of 74.17 ms for 95 Market selections and 118.53 ms for 89 Market decoration queries. These statistics include previous traffic and do not measure the new hosting response.

## Changes and measured file sizes

| Startup asset | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Landing and native welcome artwork | 1,963,047 B | 447,318 B | 77.2% |
| Phone login portrait | 689,228 B | 226,982 B | 67.1% |
| Desktop login portrait | 1,341,542 B | 408,598 B | 69.5% |
| Shared logo SVG | 524,071 B | 74,671 B | 85.8% |

The welcome artwork keeps its 1,448 × 1,086 dimensions and exact alpha channel. The login artwork keeps its transparent edges and PNG fallback. The SVG retains its view box and brand mark. The web build serves the same bundled Latin fonts as the native build, with font swapping and accompanying license files.

The signed-in dashboard now requests Market or Residences only while that tab is active. It keeps visited card nodes mounted for reuse and refreshes invalidated data on return. Merchant-registration polling is scoped to its screen. Manager-registration polling runs where the residence or manager registration entry is visible. The public previews keep their previous startup timing: an experiment that delayed both to viewport entry created longer frames while scrolling and was discarded.

The public carousel uses the already-computed width reported by the browser instead of measuring the entire rail during React's commit. The landing scroll tracker measures nearby scenes; theme and layout changes can still invalidate its geometry. The ambient canvas reuses rendered pixels and avoids redraws on repeated observations of the same size and theme. Existing colors, motion, and reduced-motion behavior are preserved.

## Local browser comparison

Cold Chromium loads with the HTTP cache and service worker disabled. The two builds served identical test catalog responses. External services were blocked and the assets were served uncompressed on loopback, so these timings describe a controlled comparison rather than production. The slow profile used a 390 × 844 viewport, 150 ms simulated request latency, 200,000 bytes/s down and up, and 4× CPU slowdown. Each slow result is the median of three runs per build. The normal profiles used two runs per build and viewport.

| Measurement | Before | After |
| --- | ---: | ---: |
| Slow profile: first visible content | 6.52 s | 5.31 s |
| Slow profile: welcome portrait loaded | 21.32 s | 12.03 s |
| Slow profile: largest visible content painted | 21.46 s | 12.04 s |
| Normal mobile viewport: 95th-percentile scroll frame gap | 41.7 ms | 33.4 ms |
| Normal desktop viewport: 95th-percentile scroll frame gap | 75.0 ms | 66.6 ms |
| Slow profile: median scroll frame gap | 50.0 ms | 33.4 ms |
| Slow profile: 95th-percentile scroll frame gap | 166.6 ms | 166.7 ms |

Scroll figures are the medians of each run's `requestAnimationFrame` interval statistics during a browser-generated 4,000 px scroll. They measure whether the browser delivered frames on time; they are not the display's refresh rate. The slowest individual gap on the throttled runs was 250 ms before and 383 ms after. The upper tail therefore remains uneven. The normal mobile runs were consistently 33.4 ms after, compared with 33.4 and 50.0 ms before. With so few runs, normal-profile load timings were noisy and do not establish a general device speedup.

In the signed-in navigation fixture, opening Residences for the first time fetched one list and three visible photos. Repeated switches back made no further list or photo requests while the data was fresh. The cache regression checks also covered purchases, changing a hidden cover photo, withdrawing a listing, retrying a failed image, and conditional validation after a full browser reload.

## Local verification

- Web, backend, and native bundles built; TypeScript passed.
- 31 targeted web and API regression tests, 47 native bundle and mobile regression tests, and 113 local HTTP/database assertions passed. The database checks used a disposable database with 100 listings and 48 residences. They compared response data, page boundaries, and access checks before and after the query change.
- Chromium passed 59 landing-scroll and responsive checks, 16 portrait and ambient-motion checks, and 18 catalog and purchase-cache checks. Light and dark themes, reduced motion, keyboard controls, and cover-image updates were exercised. Another 24 checks opened the User, Resident, Merchant, Manager, Staff and Admin dashboards at phone and desktop widths in both themes.

No physical Android device or emulator was connected, so device frame timing and actual native startup time are unmeasured. Capture Android WebView frame timing on a handset before making claims about installed app smoothness.

## Production deployment and retest

The update went live at approximately **21:59 GMT on November 27**. The previous server bundle, homepage, and logo matched the rollback copy before activation. All 182 staged assets matched the tested build, and the previous hashed files were retained for open sessions. The shared app restarted and served the new homepage and 74,671-byte logo. Health returned 200; the signed-out account and private market routes returned 401. Both catalogs returned valid pages and honored their ETags with 304 on unchanged requests. No migration, dependency installation or settings change was required.

A fresh signed-out Chromium session confirmed that the landing page renders the WebP and requests the self-hosted font, phone login uses the smaller portrait, and both public catalogs render actual cards. The [database query counters](https://supabase.com/docs/guides/database/extensions/pg_stat_statements) reported two executions of the combined Market statement during the first live check; it had zero before deployment.

These live timings are three HTTPS requests per route, taken immediately before and after the switch from the same workstation. Times are seconds to first byte, including network and server wait. They supersede the earlier baseline for the deployment comparison.

| Route | Before median | After median | After range |
| --- | ---: | ---: | ---: |
| Landing document | 1.528 s | 0.793 s | 0.616–1.558 s |
| Health | 0.668 s | 0.764 s | 0.636–1.387 s |
| Platform settings | 1.268 s | 1.221 s | 0.863–2.814 s |
| Partner list | 2.722 s | 2.205 s | 2.000–2.828 s |
| Market | 2.605 s | 2.516 s | 1.531–2.644 s |
| Residences | 1.452 s | 1.670 s | 1.421–2.302 s |

The Market median moved only slightly and the Residences median increased. The change reduces Market round trips, but these samples do not establish a sustained end-to-end API speedup. The file-size reduction was confirmed on production. The next network investigation should time requests inside the hosting server, separating queueing and database waits from the public connection.

Release artifact: [performance update ZIP](../../releases/web/pinevela-performance-20261127.zip). The matching rollback was verified and retained on the host before activation.
