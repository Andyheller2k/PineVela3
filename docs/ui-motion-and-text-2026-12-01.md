# UI motion and text-size rules — 1 December 2026

These rules came from a review of the app's animations and type sizes.
`tests/uiRules.test.ts` enforces the first four.

## Rules

- **Animation classes must exist.** Use Tailwind's `animate-spin`, `animate-ping`,
  `animate-pulse` or a class defined in `src/index.css`. Entrances use
  `animate-fadeIn` or `animate-scaleIn`. Full-screen backdrops use
  `animate-overlayIn`, which fades without moving.
- **Attention cues stop.** Alerts use `animate-ping-attention`,
  `animate-pulse-attention` or `animate-bounce-attention`, which play a few times
  and rest. Plain `animate-pulse` is only for loading skeletons and work in
  progress. Spinners keep `animate-spin`.
- **Transitions name their properties.** Use `transition`, `transition-colors` or
  an explicit list such as `transition-[width,background-color]`. Do not use
  `transition-all`.
- **Text is at least 11px.** Anything a person taps is at least 12px. The only
  exception is bottom-navigation labels on screens 380px wide or narrower, which
  use 10px so words are not cut off.
- **Reduced motion is app-wide.** `MotionConfig reducedMotion="user"` in `App.tsx`
  covers motion components. A rule in `src/ux.css` finishes CSS animations at
  once and makes transitions instant, except loading spinners. Smooth scrolling
  uses `preferredScrollBehavior()` from `src/lib/motionPreference.ts`.
- **Blur is not stacked.** A card inside a blurred overlay does not add its own
  backdrop blur, because it can only blur the overlay's flat scrim. On touch
  devices and screens under 1024px, the larger blur utilities are capped at 8–10px.

## Dark-mode status dots

The dark-mode surface rule in `src/experience.css` repaints red, green and teal
fills as navy panels. Empty round status dots are exempt so they stay visible.
iOS 15.0–15.3 does not support `revert-layer`, so those versions keep the earlier
navy dots.
