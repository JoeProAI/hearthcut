import { serverCreditCap } from "@/lib/cap";
import { AUTO_STOP_MINUTES, DEFAULT_GPU_IMAGE } from "@/lib/models";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return NextResponse.json({
    daytonaConfigured: Boolean(process.env.DAYTONA_API_KEY),
    creditCapUsd: serverCreditCap(),
    spotOnly: true,
    createFromSnapshot: false,
    autoStopMinutes: AUTO_STOP_MINUTES,
    defaultImage: process.env.HEARTHCUT_GPU_IMAGE || DEFAULT_GPU_IMAGE,
    comfyConfigured: Boolean(process.env.COMFY_URL),
  });
}
