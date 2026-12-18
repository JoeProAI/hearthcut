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
    return Response.json({ name, url: await storage(w.id).put(name, size) });
  } catch {
    return Response.json({ error: "Check studio storage and media format." }, { status: 400 });
  }
}
