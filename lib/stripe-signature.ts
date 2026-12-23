import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SEC = 300;

export function signStripePayload(secret: string, payload: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

export function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowSec = Date.now() / 1000,
): void {
  if (!header) throw new Error("Missing Stripe-Signature header.");
  const pieces = header.split(",").map((part) => part.trim());
  const timestamp = pieces.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = pieces.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || signatures.length === 0) throw new Error("Stripe-Signature header is malformed.");
  const age = Math.abs(nowSec - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SEC)
    throw new Error("Stripe signature is outside the tolerance window.");
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const match = signatures.some((signature) => {
    const got = Buffer.from(signature, "utf8");
    return got.length === expectedBuf.length && timingSafeEqual(got, expectedBuf);
  });
  if (!match) throw new Error("Stripe signature does not match.");
}

export interface CheckoutSessionEvent {
  type: string;
  sessionId: string;
  packId: string;
  workspaceId: string;
  paymentStatus: string;
  fulfill: boolean;
}

export function readCheckoutEvent(payload: string): CheckoutSessionEvent | null {
  const event = JSON.parse(payload) as {
    type?: string;
    data?: {
      object?: {
        id?: string;
        payment_status?: string;
        metadata?: Record<string, string>;
        client_reference_id?: string;
      };
    };
  };
  const type = event.type ?? "";
  if (!type.startsWith("checkout.session.")) return null;
  const session = event.data?.object;
  if (!session?.id) return null;
  const packId = session.metadata?.packId ?? "";
  const workspaceId = session.metadata?.workspaceId || session.client_reference_id || "";
  const paymentStatus = session.payment_status ?? "";
  const relevant = type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded";
  const fulfill = relevant && paymentStatus === "paid" && packId !== "" && workspaceId !== "";
  return { type, sessionId: session.id, packId, workspaceId, paymentStatus, fulfill };
}
