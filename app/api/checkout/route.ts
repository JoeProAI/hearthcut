import { checkoutOrigin } from "@/lib/checkout-origin";
import { randomBytes } from "node:crypto";
import { catalogLineItem, packById, type PackId } from "@/lib/billing";
import { confirmTestCheckout, openTestCheckout } from "@/lib/billing-store";
import { workspaceIdFrom } from "@/lib/workspace";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function letters(count: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  let value = "";
  for (const byte of randomBytes(count)) value += alphabet[byte % alphabet.length];
  return value;
}

function originOf(request: Request): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
  const proto = request.headers.get("x-forwarded-proto") || "http";
  return `${proto}://${host}`;
}

async function createStripeSession(input: {
  key: string;
  packId: PackId;
  workspaceId: string;
  successUrl: string;
  cancelUrl: string;
  integrationIdentifier?: string;
}) {
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("client_reference_id", input.workspaceId);
  params.set("metadata[packId]", input.packId);
  params.set("metadata[workspaceId]", input.workspaceId);
  params.set("cancel_url", input.cancelUrl);
  for (const [key, value] of Object.entries(catalogLineItem(input.packId))) params.set(key, value);
  if (input.integrationIdentifier) params.set("integration_identifier", input.integrationIdentifier);
  const body = `${params.toString()}&success_url=${encodeURI(input.successUrl)}`;
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2026-11-18.endive",
    },
    body,
  });
  const payload = (await response.json()) as {
    id?: string;
    url?: string;
    error?: { message?: string; param?: string };
  };
  return { ok: response.ok, payload };
}

export async function POST(request: Request) {
  const workspace = await workspaceIdFrom(request);
  if ("error" in workspace) return NextResponse.json({ error: workspace.error }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Checkout body must be JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object")
    return NextResponse.json({ error: "Checkout body must be an object." }, { status: 400 });
  const record = body as { packId?: unknown; confirm?: unknown; sessionId?: unknown };
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (stripeKey && process.env.ENABLE_STUDIO_CHECKOUT !== "true")
    return NextResponse.json({ error: "Studio checkout is awaiting approval." }, { status: 409 });
  if (!stripeKey && (process.env.NODE_ENV === "production" || (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL) || process.env.DAYTONA_API_KEY))
    return NextResponse.json({ error: "Simulated checkout is local only." }, { status: 409 });

  if (record.confirm === true) {
    if (stripeKey)
      return NextResponse.json({ error: "Test checkout is off while Stripe is configured." }, { status: 409 });
    if (typeof record.sessionId !== "string" || !record.sessionId.startsWith("cs_test_")) {
      return NextResponse.json({ error: "Test checkout session is missing." }, { status: 400 });
    }
    try {
      const result = await confirmTestCheckout(workspace.id, record.sessionId);
      return NextResponse.json({ mode: "test", replay: result.replay, account: result.account });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Test checkout failed.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const pack = typeof record.packId === "string" ? packById(record.packId) : undefined;
  if (!pack) return NextResponse.json({ error: "Unknown credit pack." }, { status: 400 });

  if (!stripeKey) {
    const session = await openTestCheckout(workspace.id, pack.id);
    return NextResponse.json({
      mode: "test",
      sessionId: session.sessionId,
      pack,
      message: "Stripe is not configured. Confirm this test checkout to add the credits. Nothing is charged.",
    });
  }

  const origin = checkoutOrigin(originOf(request), stripeKey);
  if (!origin) return NextResponse.json({ error: "Preview checkout is unavailable." }, { status: 409 });
  const base = {
    key: stripeKey,
    packId: pack.id,
    workspaceId: workspace.id,
    successUrl: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${origin}/?checkout=cancel`,
  };
  try {
    let result = await createStripeSession({ ...base, integrationIdentifier: `hearthcut_checkout_${letters(8)}` });
    if (!result.ok && result.payload.error?.param === "integration_identifier") {
      result = await createStripeSession(base);
    }
    if (!result.ok || !result.payload.url || !result.payload.id) {
      const message = result.payload.error?.message || "Stripe checkout failed.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
    return NextResponse.json({ mode: "live", sessionId: result.payload.id, url: result.payload.url, pack });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe checkout failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
