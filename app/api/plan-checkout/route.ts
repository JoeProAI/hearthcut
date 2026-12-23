import { workspaceIdFrom } from "@/lib/workspace";
import { canTestPlan, planId, priceId, planSandbox } from "@/lib/plan-payments";
import { offers } from "@/lib/offers";
export async function POST(r: Request) {
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  if (!planSandbox()) return fail("Plan checkout is closed.", 409);
  const origin = new URL(r.url).origin;
  if (r.headers.get("origin") !== origin) return fail("Invalid origin.", 403);
  const user = await workspaceIdFrom(r);
  if (!("id" in user) || !user.person || !user.id.startsWith("firebase:")) return fail("Sign in first.", 401);
  const id = (await r.json().catch(() => null))?.offer;
  if (!planId(id)) return fail("Choose a plan.");
  if (!canTestPlan(id)) return fail("Test checkout requires both generators, a configured test price and a measured 60% margin.", 409);
  try {
    const monthly = offers[id].monthly;
    const params = new URLSearchParams({
      mode: monthly ? "subscription" : "payment",
      client_reference_id: user.id,
      "line_items[0][quantity]": "1",
      "line_items[0][price]": priceId(id),
      success_url: origin + "/?plan=return#plans",
      cancel_url: origin + "/#plans",
    });
    const prefix = monthly ? "subscription_data[metadata]" : "metadata";
    params.set(prefix + "[studioOffer]", id);
    params.set(prefix + "[studioUser]", user.id);
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.STRIPE_PLAN_TEST_KEY },
      body: params,
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    const session = await res.json();
    if (res.ok && session.livemode === false && new URL(session.url).origin === "https://checkout.stripe.com")
      return Response.json({ url: session.url });
  } catch {}
  return fail("Check sandbox pricing configuration.", 502);
}
