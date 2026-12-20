import { CREDIT_PACKS } from "@/lib/billing";
import { readAccount } from "@/lib/billing-store";
import { workspaceIdFrom } from "@/lib/workspace";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const workspace = await workspaceIdFrom(request);
  if ("error" in workspace) return NextResponse.json({ error: workspace.error }, { status: 401 });
  const account = await readAccount(workspace.id);
  return NextResponse.json({
    ...account,
    owner: workspace.owner === true,
    packs: CREDIT_PACKS,
    simulated:
      process.env.NODE_ENV !== "production" &&
      !process.env.STRIPE_SECRET_KEY &&
      !(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL) &&
      !process.env.DAYTONA_API_KEY,
    stripe: Boolean(process.env.STRIPE_SECRET_KEY && process.env.ENABLE_STUDIO_CHECKOUT === "true"),
  });
}
