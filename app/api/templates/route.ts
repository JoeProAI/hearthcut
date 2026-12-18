import { TEMPLATES } from "@/lib/templates";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({ templates: TEMPLATES });
}
