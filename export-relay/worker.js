// Passes export uploads from the web editor to the F3X export sites, which don't let web pages call them directly.
// It only talks to the two addresses below, only for the editor's own site, and stores nothing.
const SITES = {
  "/f3xteam": "https://f3xteam.com/bt/export",
  "/valencel": "https://apis.valencel.com/bt/export",
};
const LIMIT = 1024 * 1024; // the same 1 MB limit Roblox puts on F3X's own uploads

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin"), allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
    if (!origin || !allowed.includes(origin)) return new Response("Not allowed", { status: 403 });
    const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
    const fail = (status, error) => Response.json({ success: false, error }, { status, headers: cors });
    const target = SITES[new URL(request.url).pathname];
    if (!target) return fail(404, "unknown site");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" } });
    if (request.method !== "POST") return fail(405, "POST only");
    if (+request.headers.get("Content-Length") > LIMIT) return fail(413, "too large");
    const text = await request.text();
    if (new TextEncoder().encode(text).length > LIMIT) return fail(413, "too large");
    let body; try { body = JSON.parse(text); } catch { return fail(400, "not JSON"); }
    if (body?.version !== 3 || typeof body.data !== "string") return fail(400, "not an F3X export");
    try {
      const r = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: body.data, version: 3 }), signal: AbortSignal.timeout(25000) });
      if (!r.ok) return fail(502, `site answered ${r.status}`);
      const reply = await r.json();
      return Response.json({ success: reply.success === true, id: reply.id }, { headers: cors });
    } catch { return fail(504, "site did not answer"); }
  },
};
