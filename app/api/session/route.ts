import { generationAvailability } from "@/lib/generation";
import { hostedReady } from "@/lib/studio-access";
import { shotAvailability } from "@/lib/shot-config";
import { watermarkEnabled } from "@/lib/crew";
import { auth, workspaceIdFrom } from "@/lib/workspace";
import { cookies } from "next/headers";
export async function GET(r: Request) {
  const w = await workspaceIdFrom(r);
  const owner = "id" in w && w.owner === true;
  return Response.json(
    {
      owner,
      refill: process.env.ENABLE_CREW_REFILL === "true",
      watermark: watermarkEnabled(),
      progress:
        process.env.ENABLE_STUDIO_PROGRESS === "true" && auth()
          ? { url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY }
          : null,
      enabled: !!auth(),
      signedIn: "id" in w,
      hosted: hostedReady(owner),
      ...shotAvailability(),
      ...generationAvailability(),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(r: Request) {
  const service = auth();
  if (!service || r.headers.get("origin") !== new URL(r.url).origin) return new Response(null, { status: 403 });
  const jar = await cookies();
  const { email, code, logout } = await r.json();
  if (logout) {
    jar.delete("hc_session");
    return Response.json({ ok: true });
  }
  if (typeof email !== "string") return new Response(null, { status: 400 });
  if (!code) {
    const { error } = await service.signInWithOtp({ email });
    return Response.json({ ok: !error });
  }
  const { data, error } = await service.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.session) return Response.json({ ok: false });
  jar.set("hc_session", data.session.access_token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: data.session.expires_in,
    path: "/",
  });
  return Response.json({ ok: true });
}
