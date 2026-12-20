import { offers, type Offer } from "./offers";

export function planSandbox() {
  return (
    process.env.ENABLE_PLAN_SANDBOX === "true" &&
    process.env.VERCEL_ENV !== "production" &&
    !!process.env.STRIPE_PLAN_TEST_KEY?.startsWith("sk_test_") &&
    !!process.env.STRIPE_PLAN_TEST_WEBHOOK_SECRET
  );
}
export function planId(id: unknown): id is Exclude<Offer, "free"> {
  return id === "boost" || id === "creator" || id === "pro";
}
export function priceId(id: Exclude<Offer, "free">) {
  const price = process.env["STRIPE_TEST_PRICE_" + id.toUpperCase()];
  if (!price || !/^price_[a-zA-Z0-9]+$/.test(price)) throw Error("Missing test price");
  return price;
}
type Metadata = { studioOffer?: string; studioUser?: string };
type EventBody = {
  type: string;
  livemode: boolean;
  data: {
    object: {
      id: string;
      currency: string;
      metadata?: Metadata;
      payment_status?: string;
      mode?: string;
      amount_total?: number;
      client_reference_id?: string;
      created: number;
      status?: string;
      amount_paid?: number;
      billing_reason?: string;
      parent?: { subscription_details?: { metadata?: Metadata } };
      lines?: {
        has_more: boolean;
        data: {
          quantity: number;
          period: { start: number; end: number };
          pricing?: { price_details?: { price?: string } };
        }[];
      };
    };
  };
};
// Only call after authenticating the raw Stripe event. Subscription checkout
// never grants units. The paid invoice is authoritative for each period.
export function decodeGrant(event: EventBody) {
  if (event.livemode !== false) return null;
  const o = event.data.object;
  const invoice = event.type === "invoice.paid";
  if (
    !invoice &&
    !["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)
  )
    return null;
  const meta = invoice ? o.parent?.subscription_details?.metadata : o.metadata;
  const id = meta?.studioOffer,
    workspace = meta?.studioUser;
  if (!planId(id) || !workspace?.startsWith("firebase:") || o.currency !== "usd" || !o.id) return null;
  const amount = offers[id].dollars * 100;
  if (invoice) {
    const line = o.lines?.data[0];
    if (
      id === "boost" ||
      o.status !== "paid" ||
      o.amount_paid !== amount ||
      !["subscription_create", "subscription_cycle"].includes(o.billing_reason ?? "") ||
      !line ||
      o.lines?.has_more ||
      o.lines?.data.length !== 1 ||
      line.quantity !== 1 ||
      line.pricing?.price_details?.price !== priceId(id)
    )
      return null;
    return { workspace, id, payment: o.id, starts: line.period.start * 1000, ends: line.period.end * 1000 };
  }
  if (
    id !== "boost" ||
    o.mode !== "payment" ||
    o.payment_status !== "paid" ||
    o.amount_total !== amount ||
    o.client_reference_id !== workspace
  )
    return null;
  return { workspace, id, payment: o.id, starts: o.created * 1000, ends: null };
}
