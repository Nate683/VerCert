import type { Product } from "@/lib/types";

// Server-only. A purity figure reaches a customer only as the laboratory's figure on the published certificate for the
// exact lot they would receive (owner's rule, November 5 2026; certificate connectivity, November 27 2026).
//
// Certification is a fact about one lot of one strength, so a compound-level purity figure can never be supported:
// every list, card, search result and cart line therefore carries NO purity figure. The product page shows the
// certified figure per selected strength, read from the published certificate for that strength's next lot
// (lib/coa/public.ts strengthCertificates) — never this product field. The stored product value (typed in the
// executive portal) is left alone and the portal still shows it; it is removed here, before the product leaves the
// server, so it isn't in the page source either.
export async function withCertifiedPurity<T extends Pick<Product, "purityPercent">>(products: T[]): Promise<T[]> {
  return products.map((p) => (p.purityPercent === null ? p : { ...p, purityPercent: null }));
}
