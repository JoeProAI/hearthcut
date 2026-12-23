import { verifyStripeSignature } from "@/lib/stripe-signature";
import { grantAllowance } from "@/lib/billing-store";
import { planSandbox, decodeGrant } from "@/lib/plan-payments";
export async function POST(r: Request) {
  if (!planSandbox()) return new Response(null, { status: 503 });
  const body = await r.text();
  let event;
  try {
    verifyStripeSignature(
      body,
      r.headers.get("stripe-signature"),
      process.env.STRIPE_PLAN_TEST_WEBHOOK_SECRET!,
    );
    event = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }
  const grant = decodeGrant(event);
  if (!grant) return Response.json({ ignored: true });
  const saved = await grantAllowance(grant.workspace, grant.id, grant.payment, grant.starts, grant.ends);
  return Response.json({ saved });
}
