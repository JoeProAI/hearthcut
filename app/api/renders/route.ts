import { workspaceIdFrom } from "@/lib/workspace";
import { renderList } from "@/lib/renders";
export async function GET(r: Request) {
  const w = await workspaceIdFrom(r);
  if ("error" in w) return Response.json(w, { status: 401 });
  const id = new URL(r.url).searchParams.get("id");
  if (id !== null && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
    return Response.json({ error: "Invalid job." }, { status: 400 });
  return Response.json(
    { renders: await renderList(w.id, id) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
