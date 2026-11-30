import type { Product } from "@/lib/types";
import { pricedSizes } from "./pricing";

// Client- and server-safe. Certificate connectivity (Phase 4): a product tile carries the certificate indicator only
// when it names ONE strength (the indicator is per strength, never a claim about the compound as a whole), in the
// signed-in shop (not on signed-out tiles), and that strength's next lot has a published certificate
// (`certified`, set server-side by lib/coa/public.ts withCertifiedStrengths).
export function isCertifiedTile(product: Product, pricingLocked = false): boolean {
  const onSale = pricedSizes(product);
  return !pricingLocked && onSale.length === 1 && onSale[0].certified === true;
}
