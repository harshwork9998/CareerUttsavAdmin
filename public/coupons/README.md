# Food coupon artwork (approved, immutable)

Operator-approved **1600×1600** bases and layout spec (do not edit or regenerate):

- `lunch-lounge-base.png`
- `refreshment-pass-base.png`
- `coupon-layout.json` — authoritative boxes, typography, QR placement, and base SHA-256 checksums

The renderer composites **recipient name**, **designation | institution**, and a single **cu-food-coupon:** QR only. Bases must never be inpainted, rescaled, or overwritten in-repo.

If bases or `coupon-layout.json` are missing, or a base checksum fails, rendering fails (including production).

Regenerate operator review samples (synthetic tokens only):

`node scripts/generate-coupon-artwork-samples.mjs` → `public/coupons/samples/*.png`

**Retired:** Legacy artwork preparation and reference analyser scripts — copy fresh assets from the approved reference pack instead.