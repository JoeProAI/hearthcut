import { GPU_CLASSES, MODELS, STAGES } from "@/lib/models";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({
    models: MODELS,
    gpus: GPU_CLASSES,
    stages: STAGES,
  });
}
