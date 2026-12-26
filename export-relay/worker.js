// Passes exports and imports between the web editor and the F3X export sites, which don't let web pages call them directly.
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
    const [, path, code] = /^(\/[a-z0-9]+)(?:\/([A-Za-z0-9]{1,16}))?$/.exec(new URL(request.url).pathname) || [], target = SITES[path];
    if (!target) return fail(404, "unknown site");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" } });
    if (request.method === "GET" && code) {
      try {
        const r = await fetch(`${target}/${code}`, { signal: AbortSignal.timeout(25000) });
        if (r.status === 404) return fail(404, "no such code");
        if (!r.ok) return fail(502, `site answered ${r.status}`);
        if (!/json/.test(r.headers.get("Content-Type"))) return fail(502, "site did not send a build");
        const partial = r.headers.get("X-Valencel-Partial") === "1" ? { "X-Valencel-Partial": "1", "Access-Control-Expose-Headers": "X-Valencel-Partial" } : {}; // the site says the build isn't complete
        return new Response(r.body, { headers: { ...cors, ...partial, "Content-Type": "application/json" } });
      } catch { return fail(504, "site did not answer"); }
    }
    if (request.method !== "POST" || code) return fail(405, "method not allowed");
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
