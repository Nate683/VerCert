"use client";

import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/types";
import { ProductImage } from "./ProductImage";
import { useExecMode } from "@/lib/exec-mode-context";
import { productImageAlt, productImageSources } from "@/lib/products/images";
import { pricedSizes } from "@/lib/products/pricing";
import { availabilityLabel, availabilityStatus } from "@/lib/products/availability";
import { CertificateAvailable } from "./CertificateAvailable";
import { isCertifiedTile } from "@/lib/products/certificate-tile";

// The tile's unit price. One size (or the one a signed-out homepage tile
// carries, see withPublicPrice): "$64.99 / 10mg vial". Several: the range,
// since "from $40" hid the spread on products whose sizes differ by an order
// of magnitude. Null when nothing is priced: the tile then shows no price.
function unitPrice(product: Product): string | null {
  const sizes = pricedSizes(product);
  if (sizes.length === 0) return null;
  const prices = sizes.map((s) => s.priceUsd);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (sizes.length === 1 || min === max) return `$${sizes[0].priceUsd.toFixed(2)} / ${sizes[0].label} vial`;
  return `$${min.toFixed(2)} – $${max.toFixed(2)}`;
}

// pricingLocked is for signed-out visitors: the tile shows at most one unit
// price, and the whole tile leads to registration rather than the product page.
// Otherwise the button reads SELECT OPTIONS on every card, whatever the status:
// it only opens the product page, where the size is chosen and the purchase
// button reflects status, stock and the ordering switch. The card never adds
// to the cart.
// `reserveCertificateLine`: set by a grid when ANY of its tiles carries the indicator, so every tile in that grid keeps
// the same line (empty where there is nothing to say) and prices and buttons still line up across a row. A grid with
// no certified tile reserves nothing and is exactly as before.
export function ProductCard({ product, pricingLocked = false, reserveCertificateLine = false }: { product: Product; pricingLocked?: boolean; reserveCertificateLine?: boolean }) {
  const { execMode, beginSave, endSave } = useExecMode();
  const [active, setActive] = useState(product.active ?? true);
  const [priceDraft, setPriceDraft] = useState(String(product.sizes[0]?.priceUsd ?? ""));
  const certifiedTile = isCertifiedTile(product, pricingLocked);
  const certificateLine = reserveCertificateLine || certifiedTile;

  async function patchProduct(patch: Record<string, unknown>): Promise<boolean> {
    beginSave();
    try {
      const res = await fetch(`/api/executive/products/${product.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed to save.");
      endSave(true);
      return true;
    } catch {
      endSave(false);
      return false;
    }
  }

  async function handleToggleActive() {
    const next = !active;
    setActive(next);
    // The server refuses to activate a product with no priced size.
    if (!(await patchProduct({ active: next }))) setActive(!next);
  }

  // Prices one size by label. The tile only carries the sizes on sale, so it
  // must not send a whole size list back — that would drop unpriced sizes.
  async function handlePriceBlur() {
    const value = Number(priceDraft);
    const first = product.sizes[0];
    if (!first || !priceDraft.trim() || !Number.isFinite(value) || value < 0) return;
    // By the strength's permanent id (Stage 1), so it can't land on another strength.
    await patchProduct({ sizePrice: { ...(first.id ? { id: first.id } : {}), label: first.label, priceUsd: value } });
  }

  // The tile carries image, category, name, stock, unit price and one action;
  // CAS and purity are on the product page (and CAS is still searchable).
  const price = unitPrice(product);

  return (
    <div className={`card-elevate flex flex-col overflow-hidden border bg-navy transition-colors duration-300 ${active ? "border-gold/20 hover:border-gold/60" : "border-hairline opacity-50"}`}>
      <Link href={pricingLocked ? "/register" : `/shop/${product.slug}`} className="group flex flex-1 flex-col">
        {/* Nothing is drawn over the image: badges there covered the vial cap. */}
        <ProductImage
          sources={productImageSources(product)}
          name={product.name}
          alt={productImageAlt(product)}
          zoom
          sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"
        />

        {/* Info block. Deliberately dark against the light shell so the tile
            reads as one object and the image sits on a matching ground. */}
        <div className="flex flex-1 flex-col border-t border-gold/15 bg-navy p-5">
          {/* Category, then the availability status on its own line beneath it,
              on every card. Each line keeps its height even when empty, so the
              name below starts at the same height on every tile. */}
          <div className="mb-3 flex flex-col items-start gap-1 text-[10px] uppercase tracking-[0.16em]">
            <span className="min-h-[1lh] max-w-full truncate text-gold">{product.category ?? ""}</span>
            {/* The availability status (lib/products/availability.ts). In Stock
                defers to the inventory table (withStock): without stock data,
                say nothing rather than claim "In Stock". */}
            {!active ? (
              <span className="min-h-[1lh] text-white/50">Unavailable</span>
            ) : availabilityStatus(product) !== "in_stock" ? (
              // Product-wide: the status of the strength the product page opens on (the first In Stock one, if any).
              // Coming Soon in brand gold (B4, Stage 2): #c9a227 on this navy is 6.31:1.
              <span
                className={`min-h-[1lh] ${availabilityStatus(product) === "coming_soon" ? "text-gold" : "text-white/55"}`}
                data-card-status={availabilityStatus(product)}
              >
                {availabilityLabel(product, product.stock)}
              </span>
            ) : product.stock ? (
              <span
                className={`min-h-[1lh] ${
                  product.stock.status === "out"
                    ? "text-white/55"
                    : product.stock.status === "low"
                      ? "text-gold"
                      : "text-white/70"
                }`}
              >
                {availabilityLabel(product, product.stock)}
              </span>
            ) : (
              <span className="min-h-[1lh]" />
            )}
          </div>
          {/* The name holds two lines' height and wraps in full when longer.
              Price and button sit together at the foot of the card (mt-auto,
              at least 16px below the name), so across a row the prices and
              the buttons line up even when one name runs to a third line. */}
          <h3 className="min-h-[2lh] font-serif text-lg leading-snug text-white">{product.name}</h3>

          <div className="mt-auto pt-4">
            {price && <p className="mb-4 text-sm text-white">{price}</p>}
            {certificateLine && <p className="-mt-2 mb-4 h-4 leading-4" data-certificate-line>{certifiedTile && <CertificateAvailable tone="dark" className="leading-4" />}</p>}
            {/* A span, not a button: the whole tile is already one link, and a
                nested interactive element would be invalid and unreachable. */}
            <span className="block border border-gold/50 px-4 py-2.5 text-center text-[11px] uppercase tracking-[0.18em] text-gold transition-colors group-hover:bg-gold group-hover:text-black">
              {pricingLocked ? "Verify Account to Order" : "Select options"}
            </span>
          </div>
        </div>
      </Link>
      {execMode && (
        <div className="space-y-2 border-t border-gold/30 bg-black/80 p-3">
          <p className="text-[9px] uppercase tracking-[0.1em] text-gold/70">Quick Controls</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0"
              value={priceDraft}
              onChange={(e) => setPriceDraft(e.target.value)}
              onBlur={handlePriceBlur}
              placeholder="Price"
              className="border border-white/20 bg-black px-2 py-1 text-xs text-white focus:border-gold focus:outline-none"
            />
            {/* Stage 2: stock is set only by a recorded adjustment (Executive Office → Stock), not here. */}
            <p className="self-center text-[10px] leading-tight text-white/50">Stock: adjust in Executive Office → Stock</p>
          </div>
          <button
            type="button"
            onClick={handleToggleActive}
            className="w-full border border-white/20 px-2 py-1.5 text-[10px] uppercase tracking-[0.1em] text-white/70 hover:border-gold hover:text-gold"
          >
            {active ? "Hide from Shop" : "Show in Shop"}
          </button>
        </div>
      )}
    </div>
  );
}
