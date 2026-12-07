// What a bill was signed for on KRA eTIMS: every line (id, qty, unit price)
// plus the cart discount. Must build exactly the same string as the API's
// billFingerprint (biggie_api: services/posEtimsSigning.js), which stores it
// on the cart when the bill is signed — a mismatch means the bill changed.
export const etimsBillFingerprint = (
  items: Array<{ _id?: string; quantity?: number | string; price?: number | string }>,
  cart: { discount?: number | null; discount_type?: string | null } | null | undefined
): string =>
  items
    .map((i) => `${String(i._id)}:${Number(i.quantity) || 0}:${Number(i.price) || 0}`)
    .sort()
    .join("|") +
  `#${Number(cart?.discount) || 0}:${cart?.discount && cart?.discount_type === "percentage" ? "percentage" : "fixed"}`;
