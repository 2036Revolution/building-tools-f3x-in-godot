// F3X's website export and import. The window and messages follow UI/ExportDialog and ExportSelection in the rbxm;
// choosing a site and importing by code are additions (in Roblox, importing is a Studio plugin's job).
import { h } from "./gui.js";
import { deserialize, serialize } from "./serialize.js";

const RELAY = (import.meta.env.VITE_EXPORT_RELAY || "").replace(/\/+$/, "");
const SITES = { F3XTeam: { name: "f3xteam.com", path: "/f3xteam" }, Valencel: { name: "apis.valencel.com", path: "/valencel" }, Custom: null };
const LIMIT = 1024 * 1024;
const chosen = { site: "Valencel", link: "" }; // kept until the page closes

const small = (t) => h("p", { textContent: t });
const special = () => h("p", { className: "export-note", textContent: NOTE });
const button = (t, fn) => h("button", { className: "export-go", textContent: t, onclick: fn });

const NOTE = "Note: builds are transferred as F3X serialization JSON (SerializationV3).";

// valencel wraps its code in Roblox rich text; a bare ID is shown as it is.
export const codeOf = (id) => /Buildverse Code:(\w+)/.exec(id)?.[1] || String(id).replace(/<[^>]*>/g, " ").replace(/[\0\s]+/g, " ").trim();

function dialog(label) {
  document.querySelector(".export")?.remove();
  const body = h("div", { className: "export-text", ariaLive: "polite" });
  const el = h("div", { className: "export", role: "dialog", ariaLabel: label }, body, h("button", { className: "export-close", textContent: "Close", onclick: () => el.remove() }));
  return { el, say: (...kids) => body.replaceChildren(...kids) };
}

function sitePicker() {
  const link = h("input", { type: "url", className: "export-link", placeholder: "https://example.com/bt/export", ariaLabel: "Custom link", autocomplete: "off", spellcheck: false, value: chosen.link, oninput: () => (chosen.link = link.value), onkeydown: (e) => e.stopPropagation() });
  const note = small("Your link must be a site that lets web pages use it. Import adds /CODE to the end.");
  const tabs = Object.keys(SITES).map((s) => h("button", { textContent: s, onclick: () => { chosen.site = s; draw(); if (s === "Custom") link.focus(); } }));
  const draw = () => { tabs.forEach((b) => { const on = b.textContent === chosen.site; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); link.hidden = note.hidden = chosen.site !== "Custom"; };
  draw();
  return h("div", {}, h("div", { className: "export-sites", role: "group", ariaLabel: "Website" }, ...tabs), link, note);
}
// The chosen site as { name, url }. Known sites go through the relay; a custom link is called directly.
function target() {
  const s = SITES[chosen.site];
  if (s) { if (!RELAY) throw new Error(`${s.name} isn't set up on this site yet.`); return { name: s.name, url: RELAY + s.path }; }
  let u; try { u = new URL(chosen.link.trim()); } catch { throw new Error("Type a full link, starting with https://"); }
  if (u.protocol !== "https:" && u.hostname !== "localhost") throw new Error("The link has to start with https://");
  return { name: u.hostname, url: u.origin + u.pathname.replace(/\/+$/, "") };
}
async function call({ name, url }, options) {
  try { return await fetch(url, { ...options, signal: AbortSignal.timeout(30000) }); }
  catch (e) { console.warn("[Building Tools by F3X]", e); throw new Error(chosen.site === "Custom" ? `Couldn't reach ${name}. It may be down, or it doesn't let web pages use it.` : `Couldn't reach ${name} — please try again.`); }
}

async function upload(site, json) {
  const body = JSON.stringify({ data: json, version: 3 });
  if (new TextEncoder().encode(body).length > LIMIT) throw new Error("Try splitting up your build.");
  const r = await call(site, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  if (r.status === 413) throw new Error("Try splitting up your build.");
  if (r.status >= 500) throw new Error(`${site.name} isn't responding — please try again later.`);
  const reply = await r.json().catch(() => null);
  if (!reply?.success || !reply.id) throw new Error("An error occurred — please try again.");
  return { id: codeOf(reply.id), buildverse: /Buildverse Code:/.test(reply.id) };
}
// A build is either F3X's JSON or a Roblox model file, which is what the Buildverse plugin's serializer makes.
export async function readBuild(bytes) {
  const { isRbxm, readRbxm } = await import("./rbxm.js");
  return isRbxm(bytes) ? readRbxm(bytes) : deserialize(JSON.parse(new TextDecoder().decode(bytes)));
}
export const lossNotes = (b) => [b.partialFrom && `${b.partialFrom} says this build is partial, so some things may be missing.`, b.materials && `${b.materials} part${b.materials > 1 ? "s use materials" : " uses a material"} this editor doesn't have, so Plastic was used.`, b.meshes && `${b.meshes} Roblox mesh${b.meshes > 1 ? "es" : ""} can't be downloaded here, so add a link with the Mesh tool.`, b.blocks && `${b.blocks} MeshPart${b.blocks > 1 ? "s" : ""} or union${b.blocks > 1 ? "s" : ""} can't be shown here, so plain blocks were used.`].filter(Boolean);
async function download(site, code) {
  const r = await call({ name: site.name, url: `${site.url}/${code}` });
  if (r.status === 404) throw new Error(`${site.name} has no build with the code ${code}.`);
  if (!r.ok) throw new Error(`${site.name} isn't responding — please try again later.`);
  try { return { ...(await readBuild(new Uint8Array(await r.arrayBuffer()))), partialFrom: r.headers.get("X-Valencel-Partial") === "1" ? site.name : "" }; } catch (e) { console.warn(e); throw new Error(`${site.name} sent something this editor can't read.`); }
}

export function openExport({ items, download: saveFile, copy }) {
  const { el, say } = dialog("Export");
  const start = (error) => say("Export to:", sitePicker(), button("Export", send), small(typeof error === "string" ? error : "Anyone with the code can import your build."),
    button("Download file", () => { saveFile(); el.remove(); }), button("Copy JSON", async () => { if (await copy()) el.remove(); }), small("The file and copied JSON are this editor's own format and open only here."), special());
  async function send() {
    const out = serialize(items), lost = [];
    if (!out.count) { start("F3X can't export spawn locations, and nothing else is selected."); return; }
    if (out.spawns) lost.push(`${out.spawns} spawn location${out.spawns > 1 ? "s" : ""} left out: F3X's format doesn't have them.`);
    if (out.links) lost.push(`${out.links} picture or mesh link${out.links > 1 ? "s" : ""} won't show in Roblox, which only loads its own assets.`);
    if (items.some((i) => i.k === "weld")) lost.push("Welds left out: F3X's format doesn't have them.");
    try {
      const site = target(); say("Uploading selection...");
      const r = await upload(site, out.json);
      say("Your creation's ID:", h("strong", { textContent: r.id }), small(r.buildverse ? "Use the code above to import your creation using the Buildverse Cloud Plugin in Studio." : "Use the code above to import your creation using the plugin in Studio."), ...lost.map(small));
    } catch (e) { start(e.message); }
  }
  start(); document.body.append(el);
}

// add(items) puts the build into the workspace.
export function openImport({ add }) {
  const { el, say } = dialog("Import");
  const code = h("input", { type: "text", className: "export-code", maxLength: 16, placeholder: "Code", ariaLabel: "Import code", autocomplete: "off", spellcheck: false, onkeydown: (e) => { e.stopPropagation(); if (e.key === "Enter") go(); if (e.key === "Escape") el.remove(); } });
  const start = (error) => { say("Import from:", sitePicker(), code, button("Import", go), small(typeof error === "string" ? error : "Type the 4-character code from an export. The build is added to your workspace."), special()); if (!matchMedia("(pointer: coarse)").matches) code.focus(); };
  async function go() {
    const c = code.value.trim();
    if (!/^[A-Za-z0-9]+$/.test(c)) { start("Codes only have letters and numbers, like AABU."); return; }
    try {
      const site = target(); say("Importing...");
      const b = await download(site, c), parts = b.items.filter((i) => i.k === "part").length;
      if (!parts) throw new Error("That build has no parts in it.");
      if (!el.isConnected) return; // closed while loading
      add(b.items);
      const lost = lossNotes(b);
      if (lost.length) say(`Imported ${parts} part${parts > 1 ? "s" : ""}.`, ...lost.map(small)); else el.remove();
    } catch (e) { start(e.message); }
  }
  document.body.append(el); start();
}
