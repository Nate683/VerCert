import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/users/current-user";
import { getOrdersByCustomer } from "@/lib/orders/store";
import { getAffiliateByEmail } from "@/lib/affiliates";
import { listProducts, pricedSizes, resolveUnitPrice } from "@/lib/products";
import type { CartItem, OrderStatus } from "@/lib/types";
import { AddressForm } from "./AddressForm";
import { MarketingToggle } from "./MarketingToggle";
import { NotificationPreferences } from "./NotificationPreferences";
import { ResendVerification } from "./ResendVerification";
import { AccountLogoutButton } from "./AccountLogoutButton";
import { EmailChangeForm } from "./EmailChangeForm";
import { PasswordChangeForm } from "./PasswordChangeForm";
import { ReorderButton } from "./ReorderButton";
import { AccountDataSection } from "./AccountDataSection";
import { SubscriptionsSection } from "./SubscriptionsSection";
import { listSubscriptionsForCustomer } from "@/lib/subscriptions/store";
import { getContent } from "@/lib/site-content";
import { isOrderingEnabled } from "@/lib/ordering";
import { strengthStatus } from "@/lib/products/availability";
import { findStrength } from "@/lib/products/strengths";
import { DEFAULT_SUBSCRIPTION_SETTINGS } from "@/lib/subscriptions/rules";
import { getFulfilledLotsForOrders } from "@/lib/orders/lots";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Account | VeriCert", robots: { index: false, follow: false } };

const STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting Payment",
  paid: "Paid",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  expired: "Payment Expired",
  cancelled: "Cancelled",
  payment_failed: "Payment Failed",
  returned: "Returned",
};

// Status colour carries meaning at a glance: gold = we're waiting on the
// customer, green = in motion, dim = closed.
const STATUS_TONE: Record<OrderStatus, string> = {
  awaiting_payment: "border-gold/50 bg-gold/10 text-gold-ink",
  expired: "border-red-400/40 bg-red-500/10 text-red-200",
  cancelled: "border-hairline bg-surface text-muted",
  paid: "border-emerald-400/30 bg-emerald-400/5 text-emerald-200",
  processing: "border-emerald-400/30 bg-emerald-400/5 text-emerald-200",
  shipped: "border-emerald-400/30 bg-emerald-400/5 text-emerald-200",
  delivered: "border-hairline bg-surface text-muted",
  payment_failed: "border-red-400/40 bg-red-500/10 text-red-200",
  returned: "border-hairline bg-surface text-muted",
};

export default async function AccountPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account");

  const [orders, affiliate, products, subscriptions, subscriptionSettings, orderingEnabled] = await Promise.all([
    getOrdersByCustomer(customer.id),
    getAffiliateByEmail(customer.email),
    listProducts({ includeInactive: true }),
    listSubscriptionsForCustomer(customer.id),
    getContent("subscriptions", DEFAULT_SUBSCRIPTION_SETTINGS),
    isOrderingEnabled(),
  ]);
  // Certificate connectivity (Phase 3): each line's fulfilling VeriCert lot(s), from committed allocations only.
  // Orders filled before lot tracking have none, and show nothing.
  const fulfilledLots = await getFulfilledLotsForOrders(orders.map((o) => o.id));
  const subscriptionViews = subscriptions.map((s) => ({
    id: s.id,
    productName: products.find((p) => p.slug === s.productSlug)?.name ?? s.productSlug,
    productSlug: s.productSlug,
    sizeLabel: s.sizeLabel,
    quantity: s.quantity,
    intervalDays: s.intervalDays,
    discountPercent: s.discountPercent,
    status: s.status,
    statusReason: s.statusReason,
    nextOrderAt: s.nextOrderAt,
    lastOrderReference: s.lastOrderReference,
  }));

  // Re-price each past order against the live catalog so "Reorder" never puts
  // a stale price in the cart.
  const reorderable = orders.map((order) => {
    const items: CartItem[] = [];
    const unavailable: string[] = [];
    for (const item of order.items) {
      const product = products.find((p) => p.slug === item.slug);
      // The same strength: by its permanent id on orders placed since Stage 1, else by label.
      const size = product && findStrength(pricedSizes(product), item);
      // Only what can be ordered right now: visible, the strength active and In Stock, and ordering on
      // (lib/ordering.ts). Units are checked at checkout, as before.
      if (!product || !size || product.active === false || strengthStatus(product, size) !== "in_stock" || !orderingEnabled) {
        unavailable.push(item.name);
        continue;
      }
      items.push({
        slug: product.slug,
        name: product.name,
        sizeLabel: size.label,
        ...(size.id ? { strengthId: size.id } : {}),
        ...(size.sku ? { sku: size.sku } : {}),
        priceUsd: resolveUnitPrice(size, item.quantity),
        quantity: item.quantity,
      });
    }
    return { id: order.id, items, unavailable };
  });

  const fullName = [customer.firstName, customer.lastName].map((s) => s?.trim()).filter(Boolean).join(" ");

  return (
    <div className="mx-auto max-w-4xl px-6 py-16 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-gold-ink">Account</p>
          {/* Account / name / email, from the signed-in customer's own profile. Accounts created before names were
              collected have none: then the email takes the heading line rather than leaving it blank. */}
          {fullName ? (
            <>
              <h1 className="mt-3 font-serif text-2xl text-navy [overflow-wrap:anywhere] sm:text-3xl">{fullName}</h1>
              {/* A long address breaks before the @ on a phone, not mid-word. */}
              <p className="mt-1 text-sm text-muted [hyphens:none] [overflow-wrap:anywhere]">
                {customer.email.split("@")[0]}
                <wbr />@{customer.email.split("@").slice(1).join("@")}
              </p>
            </>
          ) : (
            <h1 className="mt-3 font-serif text-2xl text-navy [hyphens:none] [overflow-wrap:anywhere] sm:text-3xl">
              {customer.email.split("@")[0]}
              <wbr />@{customer.email.split("@").slice(1).join("@")}
            </h1>
          )}
          {!customer.emailVerified && (
            <div className="mt-2 flex items-center gap-3">
              <span className="text-xs text-muted">Email not verified.</span>
              <ResendVerification />
            </div>
          )}
        </div>
        <AccountLogoutButton />
      </div>

      {affiliate?.active && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-gold/30 bg-gold/5 px-5 py-4">
          <p className="text-sm text-muted">You&apos;re a VeriCert affiliate.</p>
          <Link
            href="/partner"
            className="border border-gold px-4 py-2 text-xs uppercase tracking-[0.15em] text-gold-ink transition-colors hover:bg-gold hover:text-black"
          >
            Partner Portal →
          </Link>
        </div>
      )}

      {/* Orders first — it is the reason people sign in. The list has a top rule only and the last row no bottom
          padding: the next section's own border-t closes it, instead of a second hairline 48px further down.
          Every section below is mt-8 border-t pt-8, so all gaps match (≈65px, like header → Order History). */}
      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Order History</h2>
          {orders.length > 0 && (
            <span className="text-xs text-muted/70">
              {orders.length} order{orders.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="mt-4 border border-hairline p-8 text-center">
            <p className="text-sm text-muted">You haven&apos;t placed any orders yet.</p>
            <Link
              href="/shop"
              className="mt-5 inline-block border border-gold px-6 py-2.5 text-xs uppercase tracking-[0.18em] text-gold-ink transition-colors hover:bg-gold hover:text-black"
            >
              Browse the Catalog
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
            {orders.map((order) => {
              const reorder = reorderable.find((r) => r.id === order.id);
              return (
                <li key={order.id} className="flex flex-wrap items-center justify-between gap-4 py-5 last:pb-0">
                  <div className="min-w-0">
                    <Link
                      href={`/order/${order.reference}`}
                      className="inline-block py-1 font-mono text-sm text-navy transition-colors hover:text-gold-ink"
                    >
                      {order.reference}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {new Date(order.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      · {order.items.length} item{order.items.length === 1 ? "" : "s"} ·{" "}
                      <span className="font-mono">${order.total.toFixed(2)}</span>
                    </p>
                    <p className="mt-1 truncate text-xs text-muted/70">
                      {order.items.map((i) => `${i.name} (${i.sizeLabel})`).join(", ")}
                    </p>
                    {(() => {
                      // The VeriCert lot(s) each line was filled from; a lot with a published certificate for that
                      // strength links to its public certificate view, any other shows its number alone.
                      const byLine = fulfilledLots.get(order.id);
                      const lines = order.items
                        .map((item, index) => ({ item, lots: (byLine?.get(index) ?? []).filter((l) => l.vericertLot) }))
                        .filter((x) => x.lots.length > 0);
                      if (lines.length === 0) return null;
                      return (
                        <ul className="mt-1 space-y-0.5 text-xs text-muted" data-order-lots>
                          {lines.map(({ item, lots }, i) => (
                            <li key={i}>
                              {item.name} ({item.sizeLabel}) · {lots.length === 1 ? "Lot " : "Lots "}
                              {lots.map((l, j) => (
                                <span key={l.vericertLot} className="font-mono text-navy">
                                  {j > 0 && ", "}
                                  {l.certified ? (
                                    <Link href={`/lot/${encodeURIComponent(l.vericertLot!)}`} className="inline-block py-1 underline underline-offset-4 hover:text-gold-ink" data-lot-certificate-link>
                                      {l.vericertLot}
                                    </Link>
                                  ) : (
                                    <span className="inline-block py-1">{l.vericertLot}</span>
                                  )}
                                  {lots.length > 1 && ` (${l.quantity})`}
                                </span>
                              ))}
                            </li>
                          ))}
                        </ul>
                      );
                    })()}
                    {order.status === "shipped" && (order.carrier || order.trackingNumber) && (
                      <p className="mt-1.5 font-mono text-xs text-gold-ink">
                        {order.carrier ? `${order.carrier} · ` : ""}
                        {order.trackingNumber}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    <span
                      className={`border px-2.5 py-1 text-[11px] uppercase tracking-[0.1em] ${
                        STATUS_TONE[order.status]
                      }`}
                    >
                      {STATUS_LABELS[order.status]}
                    </span>
                    <ReorderButton
                      items={reorder?.items ?? []}
                      unavailable={reorder?.unavailable ?? []}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <SubscriptionsSection initial={subscriptionViews} intervalOptions={subscriptionSettings.intervalDays} />

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Saved Shipping Address</h2>
        <p className="mt-2 text-xs text-muted">
          Used to pre-fill checkout so returning orders take a few seconds.
        </p>
        <div className="mt-4">
          <AddressForm initialAddress={customer.savedAddress} />
        </div>
      </section>

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Email Address</h2>
        <div className="mt-4">
          <EmailChangeForm pendingEmail={customer.pendingEmail} />
        </div>
      </section>

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Change Password</h2>
        <div className="mt-4">
          <PasswordChangeForm email={customer.email} firstName={customer.firstName} lastName={customer.lastName} />
        </div>
      </section>

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Notifications</h2>
        <div className="mt-4">
          <NotificationPreferences initial={{ notifyStock: customer.notifyStock, notifyCoa: customer.notifyCoa }} />
        </div>
      </section>

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Email Preferences</h2>
        <div className="mt-4">
          <MarketingToggle
            initialConsent={customer.marketingConsent}
            initialConsentAt={customer.marketingConsentAt}
          />
        </div>
      </section>

      <section className="mt-8 border-t border-hairline pt-8">
        <h2 className="text-xs uppercase tracking-[0.25em] text-gold-ink">Your Data</h2>
        <div className="mt-4">
          <AccountDataSection />
        </div>
      </section>
    </div>
  );
}
