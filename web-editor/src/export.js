// F3X's export: the same window and messages as UI/ExportDialog and ExportSelection in the rbxm, plus a choice of site.
import { h } from "./gui.js";
import { serialize } from "./serialize.js";

const RELAY = (import.meta.env.VITE_EXPORT_RELAY || "").replace(/\/+$/, "");
const SITES = [{ name: "f3xteam.com", path: "/f3xteam" }, { name: "apis.valencel.com", path: "/valencel" }];
const LIMIT = 1024 * 1024;

// valencel wraps its code in Roblox rich text; f3xteam's format is a bare ID.
export const codeOf = (id) => /Buildverse Code:(\w+)/.exec(id)?.[1] || String(id).replace(/<[^>]*>/g, " ").replace(/[\0\s]+/g, " ").trim();

async function upload(site, json) {
  const body = JSON.stringify({ data: json, version: 3 });
  if (new TextEncoder().encode(body).length > LIMIT) return { text: "Try splitting up your build." };
  if (!RELAY) return { text: `Uploading to ${site.name} isn't set up on this site yet.` };
  try {
    const r = await fetch(RELAY + site.path, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(30000) });
    if (r.status === 413) return { text: "Try splitting up your build." };
    if (r.status === 502 || r.status === 504) return { text: `${site.name} isn't responding — please try again later.` };
    const reply = await r.json();
    if (reply.success && reply.id) return { id: codeOf(reply.id), buildverse: /Buildverse Code:/.test(reply.id) };
    return { text: "An error occurred — please try again." };
  } catch (e) { console.warn("[Building Tools by F3X] Failed to export selection", e); return { text: "An unknown error occurred — please try again." }; }
}

export function openExport({ items, download, copy }) {
  document.querySelector(".export")?.remove();
  const body = h("div", { className: "export-text", ariaLive: "polite" });
  const el = h("div", { className: "export", role: "dialog", ariaLabel: "Export" }, body, h("button", { className: "export-close", textContent: "Close", onclick: () => el.remove() }));
  const say = (...kids) => body.replaceChildren(...kids);
  const small = (t) => h("p", { textContent: t });
  const button = (t, fn) => h("button", { className: "export-go", textContent: t, onclick: fn });
  const send = async (site) => {
    const out = serialize(items), lost = [];
    if (!out.count) { say("F3X can't export spawn locations, and nothing else is selected."); return; }
    if (out.spawns) lost.push(`${out.spawns} spawn location${out.spawns > 1 ? "s" : ""} left out: F3X's format doesn't have them.`);
    if (out.links) lost.push(`${out.links} picture or mesh link${out.links > 1 ? "s" : ""} won't show in Roblox, which only loads its own assets.`);
    if (items.some((i) => i.k === "weld")) lost.push("Welds left out: F3X's format doesn't have them.");
    say("Uploading selection...");
    const r = await upload(site, out.json);
    if (!r.id) { say(r.text, button("Back", start)); return; }
    say("Your creation's ID:", h("strong", { textContent: r.id }), small(r.buildverse ? "Use the code above to import your creation using the Buildverse Cloud Plugin in Studio." : "Use the code above to import your creation using the plugin in Studio."), ...lost.map(small));
  };
  const start = () => say("Export to:", ...SITES.map((s) => button(s.name, () => send(s))), small("Anyone with the code can import your build."), button("Download file", () => { download(); el.remove(); }), button("Copy JSON", async () => { if (await copy()) el.remove(); }), small("The file and JSON open in this editor only."));
  start(); document.body.append(el);
}
