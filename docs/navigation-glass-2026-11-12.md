# Product navigation glass and welcome continuity

Product headers, expanded and compact sidebars, customer-service tabs and the
curved bottom bar reuse the public titlebar's 10px glass material. Existing
navy desktop rails, light compact rails and gold/blue selection accents retain
their roles. Inverse wordmarks remain readable on the navy sidebars. Small
inactive captions use a stronger blue so the translucent light bar retains
contrast over dark content.

The mobile blur is clipped to the existing SVG silhouette and moves with its
notch using the same transform and duration. Its layer ignores pointer events;
the clear area around the raised icon stays clear. Geometry, destinations,
touch targets and content clearance retain their existing behavior. Native and
browser contrast/transparency preferences use solid, unblurred surfaces.

The welcome portrait uses one eagerly loaded original image. Redundant static
SVG cutouts were removed from the landing variant; login icon motion remains.
Background dust, button reflection and other scrolling sections are retained.
Browser checks verify image identity, completed decoding, visibility and resource
counts over repeated scroll-away/return cycles in both themes and layouts.

Verification covers product roles, matching glass/notch silhouettes, real tab
clicks, caption contrast, sidebar interpolation and accessibility fallbacks.
The iOS app test checks the actual WebKit bottom-bar material in both themes.
The requested delivery is a website update, Development APK in Downloads and
updated iOS Simulator preview. Release-audit work follows this UI delivery.
