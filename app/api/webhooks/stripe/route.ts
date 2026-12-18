import { packById } from "@/lib/billing";
import type { PackId } from "@/lib/billing";
import { grantPack } from "@/lib/billing-store";
import { readCheckoutEvent, verifyStripeSignature } from "@/lib/stripe-signature";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PACKS = new Set<PackId>(["starter", "studio", "batch"]);

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_STUDIO_CHECKOUT !== "true")
    return NextResponse.json({ error: "Studio grants disabled." }, { status: 503 });
  if (!secret) return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET is not configured." }, { status: 503 });
  const payload = await request.text();
  try {
    verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid Stripe signature.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  let event;
  try {
    event = readCheckoutEvent(payload);
  } catch {
    return NextResponse.json({ error: "Webhook body must be JSON." }, { status: 400 });
  }
  if (!event) return NextResponse.json({ received: true, ignored: true });
  if (!event.fulfill) return NextResponse.json({ received: true, fulfilled: false });
  if (!PACKS.has(event.packId as PackId))
    return NextResponse.json({ error: "Unknown pack on the checkout session." }, { status: 400 });
  if (process.env.NODE_ENV === "production") {
    const session = JSON.parse(payload).data.object;
    const pack = packById(event.packId);
    if (
      !pack ||
      session.mode !== "payment" ||
      session.currency !== "usd" ||
      session.amount_total !== pack.priceUsd * 100 ||
      session.client_reference_id !== event.workspaceId
    )
      return NextResponse.json({ error: "Checkout mismatch." }, { status: 400 });
  }
  const result = await grantPack(event.workspaceId, event.packId as PackId, event.sessionId);
  return NextResponse.json({ received: true, fulfilled: true, replay: result.replay, credits: result.account.credits });
}
