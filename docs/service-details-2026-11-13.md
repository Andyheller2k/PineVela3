# Service details and legal header corrections

The mobile details card placed an image, option name, redundant label and price
across each half-width button. The default selected price image also replaced
the service's main cover, and booking/chat actions appeared after every detail.

Shared compact price options now stack name and amount without the repeated
label or thumbnail. All photographs remain in the gallery. Details open with
the main cover; an explicit option selection can show its image, and reopening
restores the cover. The same component is used by public details, buyer details
and the booking form. Buyer Book/Chat and public booking actions are near the
top. Optional provider contacts expand from the store/rating summary; blank and
repeated contact lines are removed. Booking authorization and submission are
unchanged.

Peer lookup previously returned `Conversation not found` both for a missing
store and an attempt to message one's own store. The latter is an intentional
restriction, not permission to bypass encryption. The server now distinguishes
these cases. Frontend feedback also explains the old server response without
assuming which condition caused it, persists independently of message polling,
supports retry and explains when a contact has not enabled encryption. A buyer
may still start a first eligible public-store inquiry without a saved thread.
Private stores, unrelated seller lookups and plaintext sends remain denied.

Static Privacy, Terms and immutable versioned Terms share a sticky titlebar
with white .80 / navy .82 material, blur 10 and saturation 1.08. A resize-only
measurement keeps contents links and anchors below wrapped headers. Solid
accessibility fallbacks, system appearance, print behavior and skip navigation
remain. No contractual article, policy wording or accepted version changes.

Verification includes responsive browser geometry, explicit selections and
reopening, booking entry, persistent chat feedback and both legal themes, plus
unit admission branches and actual isolated GoTrue/HTTP/RLS own-store denials.
Synthetic visual fixtures are not evidence of a live account or AI/payment
provider result. Production backend publication is a separate review; the
frontend handles both old and updated server messages.
