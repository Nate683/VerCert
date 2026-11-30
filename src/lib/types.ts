export type BulkPriceTier = {
  minQuantity: number;
  priceUsd: number; // price per unit once minQuantity is reached
};

// One compound in a blend vial, e.g. { name: "BPC-157", amount: "10mg" }.
export type BlendComponent = {
  name: string;
  amount: string;
};

export type SizeOption = {
  label: string;
  // Null until an executive sets it. An unpriced size is never sold: it is
  // left off the storefront, and checkout rejects it.
  priceUsd: number | null;
  bulkTiers?: BulkPriceTier[];
  // Our cost per unit of this size, for margin reporting. Falls back to the
  // product's costUsd when unset. Never sent to the storefront.
  costUsd?: number;
  // What's in the vial, for blends. Per size, since sizes of one blend can
  // split differently.
  composition?: BlendComponent[];
  // Stage 1 (strength-specific SKUs), from the product_strengths table
  // (lib/products/strength-store.ts). Absent only on a size not saved yet.
  // id: the permanent identifier. Never regenerated or reused, kept through a
  // rename, a price/image/status change and deactivation.
  id?: string;
  // e.g. "BPC-157-10MG": made once when the strength is created and kept after,
  // so a rename doesn't change it. Same convention the certificate system uses.
  sku?: string;
  // false = deactivated: off every customer-facing list and refused at
  // checkout, but kept with its id, history and certificates. Absent = active.
  active?: boolean;
  // This strength's own status; absent only on legacy data, which falls back
  // to the product's (lib/products/strengths.ts).
  availabilityStatus?: import("./products/availability").AvailabilityStatus;
  // Optional, "YYYY-MM-DD". Informational only; never changes the status.
  estimatedAvailableOn?: string | null;
  // The strength's own vial image; the product photo is the fallback.
  imageUrl?: string | null;
  // Display only, set server-side for list views (lib/coa/public.ts withCertifiedStrengths): the lot this strength
  // would ship from next has a published certificate. Absent otherwise. Never stored.
  certified?: true;
};

export type PricedSize = SizeOption & { priceUsd: number };

export type Product = {
  slug: string;
  name: string;
  // Null for a product not yet classified. Chemical fields are null until
  // verified; nothing is shown for them until then.
  category: string | null;
  alternateNames?: string[];
  casNumber: string | null;
  molecularFormula: string | null;
  molecularWeight: string | null;
  purityPercent: number | null;
  sequenceOrForm: string;
  storage: string;
  sizes: SizeOption[];
  batchNumbers: string[];
  summary: string;
  description: string[];
  // The product photo, uploaded and processed from the Products tab. Set only
  // through setProductImage. primaryImageUrl is the older upload it replaces.
  imageUrl?: string;
  primaryImageUrl?: string;
  galleryImageUrls?: string[];
  sortOrder?: number;
  // Visibility: whether the product appears in the shop at all. Independent
  // of availabilityStatus.
  active?: boolean;
  // Coming Soon / Pending Independent Testing / In Stock / Out of Stock
  // (lib/products/availability.ts). Only In Stock can be bought.
  availabilityStatus?: import("./products/availability").AvailabilityStatus;
  // Optional estimated availability date, "YYYY-MM-DD" (a DATE column; no
  // time, no zone). Informational only: shown on the product page for Coming
  // Soon / In Independent Testing until it passes (US Central); never changes
  // status, visibility or purchasing. lib/products/estimated-availability.ts.
  estimatedAvailableOn?: string | null;
  costUsd?: number;
  createdAt?: string;
  updatedAt?: string;
  // Attached for the storefront by withStock (lib/inventory.ts); absent
  // elsewhere. Never stored on the product row.
  stock?: import("./products/stock").StockState;
  // The same, per size label.
  sizeStock?: Record<string, import("./products/stock").StockState>;
};

export type CartItem = {
  slug: string;
  name: string;
  sizeLabel: string;
  // The strength's permanent id and SKU code (Stage 1). Set on cart items and
  // order lines made from now on; absent on older ones, which match by label.
  strengthId?: string;
  sku?: string;
  priceUsd: number;
  quantity: number;
  // Set on order lines: the lot the item was sold from, so every vial on an
  // order traces to its certificate of analysis. Cart items don't carry one.
  lotNumber?: string;
  // Subscribe and save. On a cart item only intervalDays is set (the server
  // decides the price); on an order line all three are, and priceUsd is the
  // discounted price.
  subscription?: { intervalDays: number; discountPercent?: number; listPriceUsd?: number };
};

// "crypto" (Coinbase Commerce, shut down) and "bank_transfer" (manual, staff-verified) existed before Stage 3 and
// remain for existing orders. The eight Stage 3 methods are listed in lib/payments/methods.ts.
export type PaymentMethod =
  | "crypto"
  | "bank_transfer"
  | "bitcoin"
  | "ethereum"
  | "usdc"
  | "zelle"
  | "ach"
  | "card"
  | "apple_pay"
  | "google_pay";

// The single legacy status, derived in the database from paymentStatus + fulfillmentStatus (Stage 3) so every page
// and email that reads it keeps working.
export type OrderStatus =
  | "awaiting_payment"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "expired"
  | "cancelled"
  | "payment_failed"
  | "returned";

export type PaymentStatus = "pending" | "processing" | "confirmed" | "failed" | "expired" | "partially_refunded" | "refunded" | "reversed" | "cancelled";
export type FulfillmentStatus = "unfulfilled" | "reserved" | "allocated" | "processing" | "shipped" | "delivered" | "returned" | "cancelled";

// Statuses that can be manually advanced to from the executive terminals,
// in pipeline order (awaiting_payment is entered automatically, not chosen).
export const ORDER_STATUS_FLOW: OrderStatus[] = [
  "paid",
  "processing",
  "shipped",
  "delivered",
];

export type CryptoCurrencyCode = "bitcoin" | "ethereum" | "usdc";

export type CustomerInfo = {
  firstName: string;
  lastName: string;
  email: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

export type CryptoChargeInfo = {
  chargeId: string;
  chargeCode: string;
  hostedUrl: string;
  expiresAt: string;
  pricing: Partial<Record<CryptoCurrencyCode, { amount: string; currency: string }>>;
  addresses: Partial<Record<CryptoCurrencyCode, string>>;
};

export type Order = {
  id: string;
  reference: string;
  createdAt: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  customerId?: string;
  customer: CustomerInfo;
  items: CartItem[];
  subtotal: number;
  total: number;
  crypto?: CryptoChargeInfo;
  paidAt?: string;
  processingAt?: string;
  shippedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  carrier?: string;
  trackingNumber?: string;
  // Tracks whether stock has already been decremented for this order, so
  // paid/cancel transitions never double-decrement or double-restore.
  stockDecremented?: boolean;
  promoCode?: string;
  promoCodeId?: string;
  discountAmount?: number;
  freeShipping?: boolean;
  refundedAt?: string;
  refundReason?: RefundReasonCode;
  refundAmount?: number;
  // The research-use statement the buyer ticked at checkout: the exact words
  // shown, when, and the IP it came from. Absent on older orders.
  researchAttestation?: { text: string; at: string; ip?: string };
  // Set on orders created by a subscription run.
  subscriptionId?: string;
  // The affiliate credited with this order (see lib/affiliates/referral.ts).
  // Absent on orders placed before it was recorded; those are credited by
  // promo code.
  affiliateId?: string;
  // The credited affiliate is the buyer: the discount applies, but the order
  // earns no commission and isn't counted as driven by them.
  selfPurchase?: boolean;
  // Stage 3: payment and fulfillment tracked separately (status above is derived from them).
  paymentStatus?: PaymentStatus;
  fulfillmentStatus?: FulfillmentStatus;
  reservationExpiresAt?: string;
  // What the confirming administrator (or provider) recorded: the confirmation reference, amount and date
  // received, who confirmed and when, and whether it came from an administrator, a provider, a simulation, or
  // the pre-Stage-3 record.
  paymentReference?: string;
  paymentAmountReceived?: number;
  paymentReceivedOn?: string;
  paymentConfirmedBy?: string;
  paymentConfirmedAt?: string;
  paymentSource?: "admin" | "provider" | "simulated" | "legacy";
  needsReview?: boolean;
  reviewReason?: string;
  reviewOpenedAt?: string;
  returnedAt?: string;
};

export type RefundReasonCode =
  | "customer_request"
  | "quality_issue"
  | "duplicate_order"
  | "shipping_issue"
  | "other";

export type PromoType = "percent" | "fixed" | "free_shipping";

export type PromoCode = {
  id: string;
  code: string;
  type: PromoType;
  value: number; // percent (0-100) or fixed dollar amount; ignored for free_shipping
  minOrderAmount: number;
  usageLimit?: number;
  perCustomerLimit?: number;
  startsAt?: string;
  endsAt?: string;
  active: boolean;
  restrictedProductSlugs?: string[];
  restrictedCategories?: string[];
  affiliateId?: string;
  createdAt: string;
  updatedAt: string;
};

export type PromoCodeStats = PromoCode & {
  redemptions: number;
  revenueAttributed: number;
  discountGiven: number;
};

export type SavedAddress = {
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

export type Customer = {
  id: string;
  email: string;
  name?: string;
  passwordHash: string;
  // Marketing email only. Transactional email ignores it — see lib/email.ts.
  // Change it through setMarketingConsent so the timestamp and source move
  // with it; updateUser deliberately can't touch these.
  marketingConsent: boolean;
  marketingConsentAt?: string;
  marketingConsentSource?: MarketingConsentSource;
  // Optional notification emails, from account settings: stock and
  // availability updates, and certificate of analysis postings. Separate from
  // marketing consent. Check them with wantsEmail (lib/users/notifications.ts).
  notifyStock: boolean;
  notifyCoa: boolean;
  emailVerified: boolean;
  createdAt: string;
  savedAddress?: SavedAddress;
  verificationToken?: string;
  verificationTokenExpiresAt?: string;
  resetToken?: string;
  resetTokenExpiresAt?: string;
  // Self-service email change — set while the new address awaits verification.
  pendingEmail?: string;
  pendingEmailToken?: string;
  pendingEmailTokenExpiresAt?: string;
  // Grants access to the matching executive dashboard via the normal login.
  role?: "command" | "office";
  // Staff only: salted hash of the seed password last applied from
  // COMMAND_PASSWORD/OFFICE_PASSWORD, so a changed env var can be told apart
  // from a password the owner chose. See lib/executive/staff.ts.
  staffSeedHash?: string;
  // Executive-facing only — never shown to the customer.
  notes?: string;
  // Explicit opt-in, unchecked by default at signup — never text without it.
  phone?: string;
  smsOptIn: boolean;
  // Collected at registration. The shipping address waits for first checkout.
  firstName?: string;
  lastName?: string;
  company?: string;
  heardAbout?: string; // a HEARD_ABOUT_OPTIONS value
  // When the visitor accepted the 21+ age gate. No date of birth is collected.
  ageAttestedAt?: string;
  // Self-reported at registration (a RESEARCH_CATEGORIES value), and the
  // registration acknowledgment exactly as worded when it was ticked. Absent
  // on accounts created before these were asked.
  researchCategory?: string;
  registrationAckText?: string;
  registrationAckAt?: string;
  // When an older customer account answered or skipped the one-time prompt
  // for those details (components/ResearchProfilePrompt.tsx).
  researchPromptResolvedAt?: string;
  // The affiliate credited with the account (their referral link at signup,
  // or their promo code on a first order), and the first-visit source.
  affiliateId?: string;
  attribution?: Attribution;
  // Sessions that signed in before this instant (ISO) are no longer accepted
  // (lib/users/current-user.ts). Set by a password change; absent = no cut-off.
  sessionsValidAfter?: string;
};

// Where a marketing consent decision was last made.
export type MarketingConsentSource =
  | "registration"
  | "account_settings"
  | "newsletter_signup"
  | "unsubscribe_link"
  | "spam_complaint"
  // Staff removed the address from the newsletter at the person's request.
  | "staff_request";

// How a visitor first arrived — see lib/marketing/attribution.ts.
export type Attribution = {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  landingPath?: string;
  firstSeenAt?: string;
};

export type CommissionType = "percent" | "flat";

export type AffiliateTier = "standard" | "associate" | "principal" | "managing_principal" | "partner";

export type Affiliate = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  paymentMethod?: string;
  notes?: string;
  commissionType: CommissionType;
  commissionRate: number; // percent (0-100), used when commissionType === "percent"
  commissionFlatAmount: number; // used when commissionType === "flat"
  promoCodeId?: string;
  // Separate from the customer-facing promo code — an affiliate can enter
  // this instead of their password at /login to reach their /partner page.
  portalCode?: string;
  // Assigned on application approval — nullable since affiliates created via
  // the direct-invite path don't require one.
  tier?: AffiliateTier;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AffiliatePayout = {
  id: string;
  affiliateId: string;
  amount: number;
  paidAt: string;
  note?: string;
  createdAt: string;
};

export type AffiliateSummary = Affiliate & {
  code?: string;
  ordersDriven: number;
  grossRevenue: number;
  commissionEarned: number;
  commissionPaid: number;
  balanceOwed: number;
  ytdRevenue: number;
  ytdCommission: number;
};

export type AffiliateApplicationStatus = "pending" | "approved" | "rejected";

export type AffiliateApplication = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  promotionMethod?: string;
  paymentMethod?: string;
  passwordHash: string;
  status: AffiliateApplicationStatus;
  emailVerified: boolean;
  verificationToken?: string;
  verificationTokenExpiresAt?: string;
  rejectNote?: string;
  affiliateId?: string;
  createdAt: string;
  updatedAt: string;
};

export type PublicAffiliateApplication = Omit<
  AffiliateApplication,
  "passwordHash" | "verificationToken" | "verificationTokenExpiresAt"
>;

export type AffiliateInviteCode = {
  id: string;
  code: string;
  boundEmail?: string;
  tier: AffiliateTier;
  customerDiscountPercent: number;
  usedByAffiliateId?: string;
  usedAt?: string;
  createdBy?: string;
  createdAt: string;
};

// ===== /hq shared workspace (executives + active affiliates only) =====

export type HqMemberKind = "executive" | "affiliate";

export type HqMessage = {
  id: string;
  channel: string; // "general" or a deterministic "dm:<idA>:<idB>" thread id
  senderId: string;
  senderName: string;
  senderKind: HqMemberKind;
  body: string;
  createdAt: string;
};

export type HqAnnouncement = {
  id: string;
  authorName: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
};

export type HqResource = {
  id: string;
  title: string;
  description?: string;
  fileUrl: string;
  fileType?: string;
  uploadedBy?: string;
  createdAt: string;
};

export type ActivityLogEntry = {
  id: string;
  actorEmail: string;
  action: string;
  details?: string;
  createdAt: string;
};

export type AnalyticsEventType =
  | "page_view"
  | "product_view"
  | "add_to_cart"
  | "checkout_started"
  | "order_completed";

export type FunnelStats = {
  pageViews: number;
  addToCart: number;
  checkoutStarted: number;
  orderCompleted: number;
};

export type PublicCustomer = Omit<
  Customer,
  | "passwordHash"
  | "verificationToken"
  | "resetToken"
  | "resetTokenExpiresAt"
  | "pendingEmailToken"
  | "pendingEmailTokenExpiresAt"
>;

// --- Financial ledger (manual bookkeeping) ---

export type RecurringFrequency = "weekly" | "monthly" | "yearly";

export type Expense = {
  id: string;
  date: string;
  category: string;
  vendor?: string;
  amount: number;
  paymentMethod?: string;
  notes?: string;
  receiptUrl?: string;
  recurring: boolean;
  recurringFrequency?: RecurringFrequency;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
};

export type CogsEntry = {
  id: string;
  productSlug?: string;
  batchNumber?: string;
  purchasePriceUsd: number;
  supplier?: string;
  quantity: number;
  dateReceived: string;
  notes?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
};

export type LedgerAssetType = "cash" | "inventory" | "equipment" | "receivable" | "other";
export type LedgerLiabilityType = "loan" | "credit_card" | "payable" | "accrued_commission" | "other";

export type LedgerAsset = {
  id: string;
  type: LedgerAssetType;
  name: string;
  valueUsd: number;
  asOfDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type LedgerLiability = {
  id: string;
  type: LedgerLiabilityType;
  name: string;
  valueUsd: number;
  asOfDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type OwnerTransactionType = "contribution" | "draw";

export type OwnerTransaction = {
  id: string;
  type: OwnerTransactionType;
  amountUsd: number;
  date: string;
  notes?: string;
  createdAt: string;
};

// Revenue goals (Goals & Targets tab) — pace is always computed live
// against existing revenue figures, never stored.
export type GoalPeriodType = "monthly" | "quarterly";

export type RevenueGoal = {
  id: string;
  period: string; // "2026-08" for monthly, "2026-Q3" for quarterly
  periodType: GoalPeriodType;
  targetUsd: number;
  createdAt: string;
  updatedAt: string;
};

// Documents tab — contracts, COAs, licenses, formation docs.
export type CompanyDocument = {
  id: string;
  name: string;
  category: string;
  fileUrl: string;
  uploadedBy?: string;
  createdAt: string;
};

// Calendar tab — launches, restocks, payout dates.
export type CalendarEventType = "launch" | "restock" | "payout" | "other";

export type CalendarEvent = {
  id: string;
  title: string;
  type: CalendarEventType;
  date: string;
  notes?: string;
  createdAt: string;
};

// Saved/reusable email + SMS templates for the /command compose tool.
export type MessageChannel = "email" | "sms";

export type MessageTemplate = {
  id: string;
  name: string;
  channel: MessageChannel;
  subject?: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

// Alerts Center — computed live from existing data, never persisted.
export type AlertSeverity = "info" | "warning" | "critical";

export type Alert = {
  id: string;
  severity: AlertSeverity;
  category: "low_stock" | "failed_payment" | "pending_payout" | "unusual_activity";
  message: string;
  createdAt: string;
};

