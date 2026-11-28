# Claude Corps animation notes

Inspected in Chromium on 22 November 2026. I followed the page from the opening to the footer, checked 1440 px and 1180 px desktop views and a 390 px phone view, and compared live behavior with the published styles and script. The notes cover motion on this page and its in-page controls. [Claude Corps](https://www.anthropic.com/claude-corps)

## Opening and navigation

- The opening shows the first pair of statements in the middle of the viewport. The full-height scene stays pinned inside a section six viewport heights long, giving it about five screens of scroll travel. Text position and opacity follow scroll progress, including when scrolling back up.
- The fixed header stays visible. After about 15 px of scroll, the full Anthropic wordmark folds into the small mark. It expands again at the top. The logo uses an SVG Lottie animation. At 1440 px the wrapper also shifts horizontally over about 630 ms. The medium desktop breakpoint applies a separate 600 ms position transition. At phone width the compact mark is already visible.
- Header section links smoothly scroll to Fellows, Hosts, and FAQ. Link emphasis fades over 250 ms. The two application pills tint their backgrounds over 200 ms when hovered.

| Progress through the pinned scene | Motion |
| --- | --- |
| 0–8% | The first pair sits by itself. |
| 8–22% | The first pair shifts up. The second pair rises from lower in the viewport and fades in. |
| 22–32% | Both pairs hold their positions. |
| 32–46% | The existing pairs move up again. A third pair rises and fades in, including the Claude Corps wordmark. |
| 50–58% | The earlier statements fade away. The closing statement with the wordmark stays in place. |
| 58–95% | Organization photos and their labels appear one at a time around the closing text. Each fades in and grows from 96% to 100% size over 600 ms. The order is shuffled on load. Five pictures appear on wide desktop and three in the narrower layouts. |
| End | The scene unpins and scrolls away. Reversing the scroll reverses the text changes and hides the photos in reverse order. |

The phone version stacks the two halves of each statement vertically and repositions the three photos around the text. [Claude Corps opening](https://www.anthropic.com/claude-corps)

## Rotating calls to action

The large Host and Fellow links appear after the program overview and again near the bottom. Their arrows rotate at rest, taking about 22 seconds per turn. On hover or keyboard focus the active arrow eases toward an outward direction and the other link dims to 40%. The icon group shifts left in 320 ms, a second circle fades and grows into view in roughly 300 ms, and a pill outline draws itself around both circles over 800 ms. The Fellow link swaps photos inside the second circle every 850 ms while active. Leaving the link folds it back to one circle and resumes the rotation. The circle and outline effects are enabled on layouts with hover support. [Claude Corps calls to action](https://www.anthropic.com/claude-corps)

## Apply, Match, and Build diagram

The diagram starts advancing after the section first enters view. A thin line fills along the selected step. Each step takes about 7.1 seconds, including a 2.6-second entrance phase, before the loop moves on. Tapping or clicking a step selects it directly. On desktop, the active step brightens and the other steps dim over about 380 ms. On narrower layouts the steps form a horizontal strip that scrolls and snaps to the selected step. Swiping that strip pauses auto-advance and holds the step in view. [Fellowship diagram](https://www.anthropic.com/claude-corps#how-it-works)

- **Apply.** A central Fellow circle sits among Host circles that drift slowly in both axes and rotate a few degrees. The labels follow the moving circles.
- **Match.** The Fellow and selected Host glide toward each other. Other Host circles and labels fade. A rounded outline draws around the pair over 1.1 seconds, starting 800 ms into the step. The matched Host circle then switches through photos every 850 ms.
- **Build.** The paired circles shrink and move into a three-by-three grid. Further circles fade in and scale up in staggered 700 ms entrances. Several connecting outlines draw sequentially. Photos appear and disappear in selected circles at a changing cadence. At phone width the diagram grows wider during this step over 600 ms so the smaller circles stay legible.

## Host cards, FAQ, and footer

| Area | Animation |
| --- | --- |
| Organization grid | Hovering or focusing a card dims the other cards to about 40% over 250 ms. On cards with photos, the name fades out as the photo fades in over the same interval. |
| Organization details | Clicking a card opens its panel with a 400 ms slide from the right on desktop or up from the bottom on phones. Closing reverses the direction. The close control and website link have short opacity transitions. |
| Fellow and host information links | The smaller FAQ buttons change background tint over 200 ms. Inline links in the overview and FAQ soften in opacity over 250 ms on hover or focus. |
| FAQ list | Unfocused questions dim to about 40% when another is hovered or keyboard-focused. Opening an answer expands its height over 320 ms and fades it in over 280 ms. The chevron rotates 180° in 220 ms. Opening another answer collapses the first. |
| Partner logos | The other partner logo dims to 40% in 250 ms when one is hovered or keyboard-focused. |
| Footer | Category panels expand or collapse in height and opacity over 400 ms. Their chevrons turn 180° over 150 ms. Footer links change tint in roughly 100–150 ms. The footer logo fades over 150 ms when it passes under the pinned navigation. |

The overview copy, host introduction, and partner section come into view through ordinary scrolling. Their interactive elements account for the motion in those sections. [Claude Corps sections](https://www.anthropic.com/claude-corps)

## Reduced motion

Chrome’s reduced-motion setting skips the smooth desktop logo position shift and the animated footer accordion transitions. The opening scroll sequence and photo reveals, smooth anchor scrolling, rotating call-to-action arrows, moving fellowship diagram, host panel slide, and FAQ expansion still run in that setting. [Claude Corps](https://www.anthropic.com/claude-corps)
