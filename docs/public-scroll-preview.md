# Public website motion and local preview

On its first visible visit in a browser tab, the welcome heading types out one
letter at a time and the description fades in word by word. The copy stays
steady as the header wordmark folds on scroll. The first time the carousel
enters view, its side cards glide in from the edges and the center rises from
below over 1.2 seconds. The cards stay assembled on later passes and float at
staggered intervals. A continuous heartbeat trace travels across the screen
behind the carousel. The line and selected card glow are blue in light
mode and yellow in dark mode. The welcome portrait floats gently and uses two
small crops of the original image to move the hair and shirt. These ambient
motions pause offscreen. The benefit cards fade individually as they enter and
leave the viewport.
About Us story images and complete text columns
slide from opposite sides, settle into their original positions when in view,
and retreat toward their original side on exit. In the two-column layout, a picture remains beside the
section while its text scrolls and leaves when the next story starts arriving.
At the stacked mobile breakpoint, pictures keep their normal space above the
copy. Only nearby pieces receive a compositor hint, and the scroll controller
reuses section positions between layout changes. The carousel entrance uses
a one-time viewport trigger and CSS transforms.

Login artwork follows the existing form scroll with short travel; fields and
form geometry stay steady. Native iOS retains its existing presentation. Reduced
motion and forced colors remove movement, and keyboard focus resets a target's
position immediately. PineMarket and PineResidence each have a slow, opposing
catalog loop with edge fading, a 48-second minimum cycle, and bounded travel
speed as the number of listings grows. The cards gently rise and fall, and
PineMarket preview cards fit their content. Cards keep at least 14 pixels of
space. Each real card renders once with its actions and keyboard order. Motion
pauses outside the viewport, on hover and while inspecting a card. The rails
provide static reduced-motion and keyboard navigation. Landing section links
scroll smoothly and focus the destination heading. The glass desktop sidebar
expands to show section names. Its progress line fills and drains with scroll
position, in blue for light mode and yellow for dark mode. The side-by-side
market and residence catalogs share a stop. The compact menu animates in.
Public residence details slide in from
the right on desktop and up from the bottom on phones. FAQ answers expand and
collapse with native disclosure transitions when supported. [Chrome disclosure guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/accordion)

References: [Appetize](https://appetize.io/), [Linear](https://linear.app/) and
[Motion's scroll examples](https://motion.dev/docs/react-scroll-animations).

## VS Code Mobile Preview

The installed extension is `lirobi.phone-preview` 3.7.1. It displays a web page
at phone dimensions; it does not run UIKit, Keychain or APNs. Continue native
acceptance in Appetize or on a signed iPhone build.

From the project directory:

```sh
npm run build:ui-preview
npm run preview:ui
```

Open **Mobile Preview: Show** from VS Code's command palette and enter
`http://127.0.0.1:5173/`. This loopback server uses synthetic API replies and
never proxies production. Login and report submissions are unavailable. Existing
local theme fixture changes remain local. Stop it with Ctrl+C.

Useful addresses in the same preview:

- Landing: `http://127.0.0.1:5173/#/`
- Login: `http://127.0.0.1:5173/#/login?mode=login`
- Signup layout: `http://127.0.0.1:5173/#/login?mode=register`
- Resident room: `http://127.0.0.1:5173/?visual_role=student&visual_setup=resident-active#/student/dashboard`

The manual `web-public-motion.yml` workflow builds this frontend with no local
environment values, runs themed desktop/phone scroll checks, and retains only
synthetic screenshots and verification results. Source preparation or a local
preview does not publish a website deployment.

## Verified checkpoint

[Browser run 42898986781](https://github.com/Andyheller2k/pinevela-ios/actions/runs/42898986781)
passed at `ea5245a6481d91f31edbe451438f9c51ff80ec18`: 44 browser checks and
32 synthetic screenshots. It covers the still welcome, sharp story handoff and
reverse scroll, catalog loops and hover pause, pill search, short login layouts,
keyboard/reduced motion, compact-menu geometry and stacked-story spacing across
widths and themes, plus all five [map cases](map-store-navigation.md).
TypeScript and 18 theme tests passed too.

The owner-approved source was [published to the website](public-website-deployment.md)
with a verified backup on 10 November 2026. Live Safari verified the compact menu
at 675 px and stacked pictures at 620 px, including a 26 px gap above copy.
