import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getProductBySlug, isOnSale, listProducts, pricedSizes } from "@/lib/products";
import { toStorefrontProduct } from "@/lib/products/storefront";
import { strengthCertificates, withCertifiedStrengths } from "@/lib/coa/public";
import { ProductCard } from "@/components/ProductCard";
import { isCertifiedTile } from "@/lib/products/certificate-tile";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { RecordProductView } from "@/components/RecordProductView";
import { AddToCartPanel } from "./AddToCartPanel";
import { StrengthGallery, StrengthProvider } from "./StrengthSelection";
import { CertifiedPurityBadge, CertifiedPuritySpec, StrengthCertificatePanel } from "./StrengthCertificate";
import { resolveStrength, strengthKey } from "@/lib/products/strengths";
import { buildMetadata } from "@/lib/seo";
import { productImageSources } from "@/lib/products/images";
import { formatPurity, specText } from "@/lib/products/specs";
import { getPublicCompositions } from "@/lib/products/blend-composition";
import { withStock } from "@/lib/inventory";
import { withCertifiedPurity } from "@/lib/products/certified-purity";
import { SCHEMA_AVAILABILITY } from "@/lib/products/stock";
import { availabilityStatus, defaultStrength } from "@/lib/products/availability";
import { strengthEstimatedLabel } from "@/lib/products/estimated-availability";
import { getCurrentCustomer, requireCustomerForPage } from "@/lib/users/current-user";
import { isOrderingEnabled, ORDERING_UNAVAILABLE } from "@/lib/ordering";
import { getContent } from "@/lib/site-content";
import { DEFAULT_SUBSCRIPTION_SETTINGS, isSubscribable, subscriptionsEnabled } from "@/lib/subscriptions/rules";

type Params = { slug: string };

// Products live in Postgres and can change anytime via the executive
// Products tab, so this page is rendered on demand rather than prebuilt.
//
// There's deliberately no loading.tsx on this route or above it (the /shop
// listing's skeleton lives in the (catalog) group): a Suspense fallback starts
// the response as a 200, and notFound() for a missing or inactive product
// could then only swap in the 404 UI, not the 404 status.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  // Signed-in only (the page itself redirects); nothing about the product without a valid session.
  if (!(await getCurrentCustomer())) return buildMetadata({ title: "VeriCert", noIndex: true });
  const product = await getProductBySlug(slug);
  if (!product || !isOnSale(product))
    return buildMetadata({ title: "Product Not Found | VeriCert", noIndex: true });
  return buildMetadata({
    title: `${product.name} | VeriCert`,
    description: product.summary,
    path: `/shop/${product.slug}`,
  });
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ strength?: string | string[] }>;
}) {
  const { slug } = await params;
  const strengthQuery = (await searchParams).strength;
  const strengthParamValue = Array.isArray(strengthQuery) ? strengthQuery[0] : strengthQuery;
  // Signed-in only, checked before anything is looked up (so a signed-out
  // session can't learn which products exist); goes to /register like the proxy.
  // The strength link is kept, so signing in returns to the same strength.
  await requireCustomerForPage(
    `/shop/${slug}${strengthParamValue ? `?strength=${encodeURIComponent(strengthParamValue)}` : ""}`
  );
  // The full catalog (inactive included) feeds certified purity; the related rail below uses only on-sale products.
  const [found, fullCatalog] = await Promise.all([getProductBySlug(slug), listProducts({ includeInactive: true })]);
  if (!found || !isOnSale(found)) notFound();
  // The product's typed purity never reaches the page (certified-purity.ts); the certified figure comes per strength below.
  const [certifiedFound, ...catalog] = await withCertifiedPurity([found, ...fullCatalog]);
  const [product, ...allProducts] = await withStock([certifiedFound, ...catalog.filter(isOnSale)]).then(withCertifiedStrengths);
  // A blend's composition, per strength, from its structured records (blend_compositions / blend_components). A
  // strength without one gets no composition section at all.
  const blendCompositions = await getPublicCompositions(product.sizes.map((s) => s.id).filter((id): id is string => Boolean(id)));
  // Certificate connectivity (Phase 2): per strength, the published certificate for the lot it would ship from next.
  const [subscriptionSettings, orderingEnabled, certificates] = await Promise.all([
    getContent("subscriptions", DEFAULT_SUBSCRIPTION_SETTINGS),
    isOrderingEnabled(),
    strengthCertificates(product),
  ]);

  // Related = same category first, then anything else, so the rail is never
  // short on a thin category.
  const related = [
    ...allProducts.filter((p) => p.slug !== product.slug && p.category === product.category),
    ...allProducts.filter((p) => p.slug !== product.slug && p.category !== product.category),
  ].slice(0, 4);

  // Unset values are left out entirely rather than shown as 0 or blank.
  // Purity is not a product property here: it is the laboratory's figure for the selected strength's shipping lot,
  // rendered client-side with the strength (CertifiedPuritySpec), in the same place in the list as before.
  const present = (spec: { label: string; value: string | null }): spec is { label: string; value: string } => spec.value !== null;
  const specsBefore = [
    { label: "CAS Number", value: specText(product.casNumber) },
    { label: "Molecular Formula", value: specText(product.molecularFormula) },
    { label: "Molecular Weight", value: specText(product.molecularWeight) },
  ].filter(present);
  const specsAfter = [
    { label: "Sequence / Form", value: specText(product.sequenceOrForm) },
    { label: "Storage", value: specText(product.storage) },
  ].filter(present);
  const anyCertifiedPurity = Object.values(certificates).some((c) => formatPurity(c.purityPercent));

  const prices = pricedSizes(product).map((s) => s.priceUsd);

  // Strengths (Stage 1). What the browser gets: active, priced strengths only, no cost, no raw dates.
  const storefront = toStorefrontProduct(product);
  const strengths = pricedSizes(storefront);
  // ?strength= names one (label form, id or SKU); anything invalid, outdated or deactivated opens the default:
  // the first In Stock strength, else the first strength.
  const initialStrength = resolveStrength(storefront, strengths, strengthParamValue)!;
  const purity = formatPurity(certificates[strengthKey(initialStrength)]?.purityPercent);
  // Each strength's estimated-availability line, decided here per request against US Central's date.
  const estimatedLabels = Object.fromEntries(
    pricedSizes(product).map((s) => [strengthKey(s), strengthEstimatedLabel(product, s)])
  );
  const defaultSize = defaultStrength(product, pricedSizes(product));
  const defaultStock = defaultSize ? product.sizeStock?.[defaultSize.label] ?? product.stock : undefined;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.summary,
    category: product.category ?? undefined,
    brand: { "@type": "Brand", name: "VeriCert" },
    additionalProperty: [
      { name: "CAS Number", value: specText(product.casNumber) },
      { name: "Molecular Formula", value: specText(product.molecularFormula) },
      { name: "Purity", value: purity },
    ]
      .filter((p) => p.value !== null)
      .map((p) => ({ "@type": "PropertyValue", ...p })),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
      // Only In Stock can be ordered; every other status is reported as out of stock. Reported for the default
      // strength (the first In Stock one, if any), with that strength's own stock.
      availability:
        availabilityStatus(product) === "in_stock"
          ? SCHEMA_AVAILABILITY[defaultStock?.status ?? "out"]
          : SCHEMA_AVAILABILITY.out,
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-12 lg:px-10 lg:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <RecordProductView slug={product.slug} />

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center text-xs uppercase tracking-[0.2em] text-muted">
        <Link href="/shop" className="inline-block py-2 transition-colors hover:text-gold-ink">
          Shop
        </Link>
        {product.category && (
          <>
            <span className="mx-2" aria-hidden="true">
              /
            </span>
            <Link
              href={`/shop?q=${encodeURIComponent(product.category)}`}
              className="inline-block py-2 transition-colors hover:text-gold-ink"
            >
              {product.category}
            </Link>
          </>
        )}
        {/* The heading below names the product, so on a phone the trail stops
            before it and stays on one line. */}
        <span className="hidden text-muted sm:inline">
          <span className="mx-2" aria-hidden="true">
            /
          </span>
          {product.name}
        </span>
      </nav>

      {/* The photo takes the wider column; the COA panel sits in the column
          beside it rather than further down the page. */}
      {/* The selected strength is shared by the photo and the purchase panel (StrengthSelection.tsx). Keyed on
          the initial strength, so following a link to another ?strength= starts from that one. */}
      <StrengthProvider key={strengthKey(initialStrength)} sizes={strengths} initialKey={strengthKey(initialStrength)}>
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:sticky lg:top-28 lg:col-span-7 lg:self-start">
          <StrengthGallery
            name={product.name}
            productSources={productImageSources(product)}
            galleryImageUrls={product.galleryImageUrls}
          />
        </div>

        <div className="lg:col-span-5">
          {product.category && (
            <p className="text-xs uppercase tracking-[0.25em] text-gold-ink">{product.category}</p>
          )}
          <h1 className="mt-3 font-serif text-4xl text-navy">{product.name}</h1>

          {/* The laboratory's purity for the selected strength's shipping lot — nothing when there is no published certificate. */}
          <div className="mt-4 flex flex-wrap items-center gap-3 empty:hidden">
            <CertifiedPurityBadge certificates={certificates} />
          </div>

          <p className="mt-5 text-sm leading-relaxed text-muted">{product.summary}</p>

          <div className="mt-8">
            <AddToCartPanel
              product={storefront}
              blendCompositions={blendCompositions}
              orderingEnabled={orderingEnabled}
              orderingUnavailableLabel={ORDERING_UNAVAILABLE.heading}
              // Decided here, per request (this page is force-dynamic), against
              // today's date in US Central, not the server clock's zone.
              estimatedLabels={estimatedLabels}
              subscription={
                subscriptionsEnabled(subscriptionSettings) && isSubscribable(product)
                  ? { discountPercent: subscriptionSettings.discountPercent, intervalDays: subscriptionSettings.intervalDays }
                  : null
              }
            />
          </div>

          <StrengthCertificatePanel productName={product.name} certificates={certificates} />

          {(specsBefore.length > 0 || specsAfter.length > 0 || anyCertifiedPurity) && (
            <dl className="mt-10 divide-y divide-hairline border-y border-hairline">
              {/* Label and value both in the COA headings' gold-ink (5.31:1 on this
                  white ground); the value in the body font like the rest of the page. */}
              {specsBefore.map((spec) => (
                <div key={spec.label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between">
                  <dt className="text-xs uppercase tracking-[0.15em] text-gold-ink">{spec.label}</dt>
                  <dd className="text-sm text-gold-ink sm:text-right">{spec.value}</dd>
                </div>
              ))}
              <CertifiedPuritySpec certificates={certificates} />
              {specsAfter.map((spec) => (
                <div key={spec.label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between">
                  <dt className="text-xs uppercase tracking-[0.15em] text-gold-ink">{spec.label}</dt>
                  <dd className="text-sm text-gold-ink sm:text-right">{spec.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      </StrengthProvider>

      <div className="mt-16 border-t border-hairline pt-12">
        <div className="max-w-3xl">
          <h2 className="font-serif text-2xl text-navy">Product Description</h2>
          <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted">
            {product.description.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20 border-t border-hairline pt-12">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-2xl text-navy">Related Compounds</h2>
            <Link
              href="/shop"
              className="underline-draw py-2 text-sm uppercase tracking-[0.15em] text-muted hover:text-gold-ink"
            >
              View All →
            </Link>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.slug} product={toStorefrontProduct(item)} reserveCertificateLine={related.some((r) => isCertifiedTile(r))} />
            ))}
          </div>
        </section>
      )}

      <RecentlyViewed excludeSlug={product.slug} className="mt-20 border-t border-hairline pt-12" />
    </div>
  );
}
