import { storage } from "@/lib/media";
import { workspaceIdFrom } from "@/lib/workspace";
export async function POST(r: Request) {
  const w = await workspaceIdFrom(r);
  if ("error" in w) return Response.json(w, { status: 401 });
  const { ext, size } = await r.json();
  if (!Number.isSafeInteger(size) || size < 1 || size > 512 * 1024 * 1024)
    return Response.json({ error: "Use a file under 512 MB." }, { status: 400 });
  try {
    const name = crypto.randomUUID() + "." + ext;
    const store = storage(w.id);
    return Response.json(
      { name, url: await store.put(name, size), read: await store.get(name) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Check studio storage and media format." }, { status: 400 });
  }
}
