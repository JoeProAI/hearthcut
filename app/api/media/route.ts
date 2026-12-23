import { reserveUpload } from "@/lib/billing-store";
import { storage } from "@/lib/media";
import { workspaceIdFrom } from "@/lib/workspace";
export async function POST(r: Request) {
  if (r.headers.get("origin") !== new URL(r.url).origin || !r.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ error: "Invalid upload request." }, { status: 403 });
  const w = await workspaceIdFrom(r);
  if ("error" in w) return Response.json(w, { status: 401 });
  const { ext, size } = (await r.json().catch(() => null)) ?? {};
  if (!Number.isSafeInteger(size) || size < 1 || size > 512 * 1024 * 1024)
    return Response.json({ error: "Use a file under 512 MB." }, { status: 400 });
  try {
    const name = crypto.randomUUID() + "." + ext;
    const store = storage(w.id);
    const [url, read] = await Promise.all([store.put(name, size), store.get(name)]);
    if (!(await reserveUpload(w.id, size)))
      return Response.json({ error: "Studio upload quota reached." }, { status: 429 });
    return Response.json(
      { name, url, read },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Check studio storage and media format." }, { status: 400 });
  }
}
