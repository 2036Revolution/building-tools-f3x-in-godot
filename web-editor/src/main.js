import "@fontsource-variable/montserrat/wght.css";
import "./style.css";
import { closeMenus, h, img, manualWindow, notify, richText } from "./gui.js";
import { Q, V, camera, canvas, engine, orbit, pan, physicsReady, pick, placeCamera, project, scene, setOutlines, moveOutline, startPhysics, texturesReady, view, zoom } from "./world.js";
import { S, all, boxOf, childrenOf, clickSelect, cloneSelection, emit, fromFile, get, group, onChange, partsIn, readPhysics, redo, redoStack, removeSelection, select, selParts, sync, targetOf, toFile, undo, undoStack, ungroup } from "./core.js";
import { cancelDrag, dragging, updateHandles } from "./handles.js";
import { TOOLS, equip, manual, setRelayout, tool } from "./tools.js";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { downloadText, workspaceToLuau, workspaceFromLuau, workspaceFromJSON, importCloudBuild, exportCloudBuild } from "./io.js";
import { dolly, look } from "./world.js";

const $ = (id) => document.getElementById(id);
const coarse = matchMedia("(pointer: coarse)").matches;
document.documentElement.classList.toggle("touch", coarse);

/* ---------- the dock on the right ---------- */
const dock = $("dock"), toolButtons = new Map(), actions = {};
const tip = (a, b) => h("span", { className: "tip" }, h("b", { textContent: a }), b);
{
  const list = h("div", { className: "tools" }), pane = h("div", { className: "actions" });
  for (const t of TOOLS) { const b = h("button", { className: "tool", ariaLabel: `${t.name} tool`, style: { "--c": t.color }, onclick: () => equip(t) }, h("img", { src: img(t.icon), alt: "", draggable: false }), h("span", { textContent: t.key.toUpperCase() })); toolButtons.set(t, b); list.append(b); }
  const act = (id, icon, label, key, fn) => pane.append(actions[id] = h("button", { ariaLabel: label, onclick: fn }, h("img", { src: icon, alt: "", draggable: false }), tip(label.toUpperCase(), key)));
  act("undo", img("141741408"), "Undo", "Shift-Z", undo); act("redo", img("141741327"), "Redo", "Shift-Y", redo); act("delete", img("141896298"), "Delete", "Shift-X", removeSelection);
  act("import", img("141741337"), "Import", "Shift-I", () => importDialog()); act("export", img("141741337"), "Export", "Shift-P", () => exportDialog()); act("clone", img("142073926"), "Clone", "Shift-C", cloneSelection); act("explorer", img("2326621485"), "Explorer", "Shift-H", () => toggleExplorer());
  const about = h("button", { className: "about", ariaLabel: "Building Tools help" }, h("img", { className: "sig", src: img("2326685066"), alt: "F3X", draggable: false }), h("img", { className: "help", src: img("141911973"), alt: "", draggable: false }));
  // The bottom of the dock is also its drag grip, as in F3X.
  let from = null, off = [0, 0];
  about.addEventListener("pointerdown", (e) => { from = [e.clientX - off[0], e.clientY - off[1], e.clientX, e.clientY, false]; about.setPointerCapture(e.pointerId); });
  about.addEventListener("pointermove", (e) => { if (!from) return; if (Math.hypot(e.clientX - from[2], e.clientY - from[3]) > 5) from[4] = true; if (from[4]) { off = [e.clientX - from[0], e.clientY - from[1]]; dock.style.translate = `${off[0]}px ${off[1]}px`; } });
  about.addEventListener("pointerup", () => { const moved = from?.[4]; from = null; if (!moved) manualWindow(manual, "#ffb000", coarse ? "On a phone: tap a part to select it, drag one finger to look around, pinch to zoom, and drag two fingers to move. With the Move tool, drag a selected part to slide it. Multi-select at the top adds parts to your selection." : "On this page the camera works like Roblox Studio: right-drag to look around, scroll to zoom, middle-drag to pan, and WASD, Q and E to fly. Left-drag from the baseplate or empty space to select parts in a box."); });
  about.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") manualWindow(manual, "#ffb000"); });
  dock.append(list, pane, about);
}

/* ---------- top bar ---------- */
const save = (data, name) => { const u = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })); h("a", { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
$("save").onclick = () => { save(toFile(), "f3x-workspace.json"); notify("Workspace saved as a file."); };
$("open").onclick = () => { $("file").accept = ".json,.lua,.luau,.rbxm,application/json,text/plain,application/octet-stream"; $("file").click(); };
$("file").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const text = await f.text(), name = f.name.toLowerCase();
    let data;
    if (name.endsWith(".lua") || name.endsWith(".luau")) data = workspaceFromLuau(text);
    else if (name.endsWith(".json")) data = workspaceFromJSON(text);
    else if (name.endsWith(".rbxm")) throw new Error("Binary RBXM import is not enabled until a validated reader is integrated.");
    else throw new Error("Choose a .json, .lua, or .luau workspace file.");
    fromFile(data); notify("Workspace imported. Undo brings back the old one.");
  } catch (err) { notify("Couldn't import that file: " + err.message, "error"); }
};
$("multi").onclick = () => { S.multi = !S.multi; emit(); };
function transferDialog(kind) {
  if (kind === "export" && !S.sel.length) return;
  document.querySelector(".manual")?.remove();
  const selected = kind === "export" && S.sel.length > 0;
  const data = toFile(selected ? S.sel : undefined);
  const count = data.items.filter((item) => item.k === "part").length;
  const el = h("div", { className: "manual", role: "dialog", style: { "--c": "#ffb000" } });
  const close = h("button", { className: "manual-x", ariaLabel: "Close", textContent: "×", onclick: () => el.remove() });
  const body = h("div", {});
  const heading = h("div", { className: "io-heading", textContent: kind === "export" ? "Export" : "Import" });
  const detail = h("p", { textContent: kind === "export" ? count + " part" + (count === 1 ? "" : "s") + " in this export." : "Choose the format you want to import." });
  const note = h("p", { className: "manual-note", textContent: "JSON is the editor's native workspace format and can also import F3X v3 JSON. Luau creates Roblox Instance.new() code with safe metadata for re-import." });
  const choices = h("div", { className: "io-choices" });
    const showInfo = (title, message) => {
    body.querySelector(".io-detail")?.remove();
    body.append(h("p", { className: "io-detail manual-note", textContent: title + ": " + message }));
  };
  const chooseFile = (accept) => {
    $("file").accept = accept;
    $("file").click();
    el.remove();
  };
  const choice = (label, fn) => h("button", { className: "go", textContent: label, onclick: fn });
  if (kind === "export") {
    choices.append(
      choice("JSON file", () => { downloadText(JSON.stringify(data, null, 2), "f3x-export.json", "application/json;charset=utf-8"); notify("JSON export downloaded."); el.remove(); }),
      choice("Luau script", () => { downloadText(workspaceToLuau(data), "f3x-export.luau"); notify("Luau script downloaded."); el.remove(); }),
      choice("Cloud website", () => {
        body.querySelector(".io-cloud")?.remove();
        const panel = h("div", { className: "io-cloud" });
        const detail = h("p", { className: "manual-note", textContent: "Choose a cloud provider." });
        const providers = h("div", { className: "io-provider" },
          h("button", { className: "go", textContent: "Valencel", onclick: () => {
            panel.replaceChildren(h("p", { className: "manual-note", textContent: "Valencel · apis.valencel.com — the reference confirms GET /bt/export/{code}, but not a POST upload route. No upload request was sent." }));
          } }),
          h("button", { className: "go", textContent: "F3XTeam (legacy)", onclick: () => {
            const userId = h("input", { className: "io-code", type: "number", min: "1", step: "1", placeholder: "Your Roblox user ID", ariaLabel: "Roblox user ID" });
            const status = h("p", { className: "manual-note", textContent: "F3XTeam's original API uses POST /bt/export with F3X v3 JSON. Browser HTTPS/CORS support is not guaranteed." });
            const upload = h("button", { className: "go", textContent: "Upload build", onclick: async () => {
              upload.disabled = true; upload.textContent = "Uploading…";
              try {
                const code = await exportCloudBuild("f3xteam", data, userId.value);
                const result = h("input", { className: "io-code", value: code, readOnly: true, ariaLabel: "F3XTeam creation code" });
                const copy = h("button", { className: "go", textContent: "Copy creation code", onclick: () => {
                  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(() => notify("Creation code copied.")).catch(() => { result.select(); document.execCommand("copy"); notify("Select and copy the creation code."); });
                  else { result.select(); document.execCommand("copy"); notify("Creation code copied."); }
                }});
                panel.replaceChildren(h("p", { className: "manual-note", textContent: "F3XTeam returned this creation code:" }), result, copy);
              } catch (error) { status.textContent = error.message; upload.disabled = false; upload.textContent = "Try again"; }
            }});
            panel.replaceChildren(h("p", { className: "manual-note", textContent: "F3XTeam · legacy provider" }), userId, upload, status);
          } })
        );
        panel.append(providers, detail); body.append(panel);
      }),
      choice("RBXM model", () => {
        showInfo("RBXM", "A genuine binary .rbxm writer must be validated before enabling this. The editor will not rename JSON or XML files to .rbxm.");
      })
    );
  } else {
    choices.append(
      choice("JSON file", () => chooseFile(".json,application/json")),
      choice("Luau script", () => chooseFile(".lua,.luau,text/plain")),
      choice("Cloud website", () => {
        body.querySelector(".io-cloud")?.remove();
        const panel = h("div", { className: "io-cloud" });
        const code = h("input", { className: "io-code", placeholder: "Cloud creation code", ariaLabel: "Cloud creation code" });
        const status = h("p", { className: "manual-note", textContent: "Choose a provider, enter its creation code, then import." });
        const run = (provider) => {
          const go = h("button", { className: "go", textContent: "Import build", onclick: async () => {
            if (!code.value.trim()) { status.textContent = "Enter a creation code first."; return; }
            go.disabled = true; go.textContent = "Importing…"; status.textContent = "Contacting " + (provider === "valencel" ? "Valencel" : "F3XTeam") + "…";
            try { const workspace = await importCloudBuild(provider, code.value); fromFile(workspace); notify("Cloud build imported."); el.remove(); }
            catch (error) { status.textContent = error.message; go.disabled = false; go.textContent = "Try again"; }
          }});
          panel.replaceChildren(h("p", { className: "manual-note", textContent: provider === "valencel" ? "Valencel · apis.valencel.com" : "F3XTeam · legacy provider" }), code, go, status);
        };
        const providers = h("div", { className: "io-provider" },
          h("button", { className: "go", textContent: "Valencel", onclick: () => run("valencel") }),
          h("button", { className: "go", textContent: "F3XTeam (legacy)", onclick: () => run("f3xteam") })
        );
        panel.append(providers);
        body.append(panel);
      }),
      choice("RBXM model", () => {
        showInfo("RBXM", "Binary .rbxm import is not enabled until a reader and full property mapping are validated.");
      })
    );
  }
  body.append(heading, detail, note, choices);
  el.append(close, body);
  document.body.append(el);
}
function exportDialog() { transferDialog("export"); }
function importDialog() { transferDialog("import"); }

/* ---------- explorer ---------- */
const explorer = $("explorer"), opened = new Set(); let lastTree = "";
function toggleExplorer() { explorer.hidden = !explorer.hidden; lastTree = ""; refresh(); }
$("explorer-close").onclick = toggleExplorer; $("explorer-close").style.backgroundImage = `url(${img("2244452978")})`;
function drawExplorer() {
  if (explorer.hidden) return;
  const sig = JSON.stringify([[...S.items.values()].map((i) => [i.id, i.name, i.parent, i.locked]), S.sel, [...opened]]); if (sig === lastTree) return; lastTree = sig;
  for (const id of S.sel) for (let p = get(id)?.parent; p; p = get(p)?.parent) opened.add(p);
  const rows = [], walk = (parent, d) => { for (const i of childrenOf(parent)) { rows.push(row(i, d)); if (i.k === "group" && opened.has(i.id)) walk(i.id, d + 1); } };
  const row = (i, d) => {
    const locked = i.k === "part" ? i.locked : partsIn(i.id).length > 0 && partsIn(i.id).every((p) => p.locked), sprite = (n, cls) => h("i", { className: "sp " + cls, style: { backgroundImage: `url(${img("2244452978")})`, backgroundPosition: `${(n * 100) / 3}% 0` } });
    const name = h("span", { className: "nm", textContent: i.name, ondblclick: (e) => rename(e, i) });
    return h("div", { className: "er" + (S.sel.includes(i.id) ? " on" : ""), style: { paddingLeft: 5 + 10 * d + "px" }, onclick: (e) => clickSelect(i.id, e.shiftKey || S.multi) }, h("i", { className: "ico " + (i.k === "part" ? "part" : i.type) }), name,
      h("button", { ariaLabel: locked ? "Unlock" : "Lock", className: locked ? "lk" : "", onclick: (e) => { e.stopPropagation(); partsIn(i.id).forEach((p) => (p.locked = !locked)); emit(); } }, sprite(locked ? 2 : 1, "")),
      i.k === "group" ? h("button", { ariaLabel: "Expand", onclick: (e) => { e.stopPropagation(); opened.has(i.id) ? opened.delete(i.id) : opened.add(i.id); lastTree = ""; drawExplorer(); } }, sprite(3, opened.has(i.id) ? "down" : "side")) : null);
  };
  const rename = (e, i) => { const t = h("input", { value: i.name, ariaLabel: "Name", onkeydown: (k) => { k.stopPropagation(); if (k.key === "Enter") t.blur(); }, onclick: (k) => k.stopPropagation(), onblur: () => { i.name = t.value.slice(0, 100) || i.name; lastTree = ""; emit(); } }); e.target.replaceWith(t); t.focus(); t.select(); };
  walk(null, 0); $("explorer-list").replaceChildren(...rows); $("explorer-list").querySelector(".on")?.scrollIntoView({ block: "nearest" });
}

/* ---------- where-am-I bar (F3X's scope HUD) ---------- */
let hover = null;
function drawHud() {
  const mode = $("mode"); mode.classList.toggle("direct", S.direct); mode.title = `Selection mode (Shift-T): ${S.direct ? "Parts only" : "Groups and parts"}`; mode.setAttribute("aria-label", mode.title);
  const chain = []; for (let i = get(hover && !coarse ? hover : S.focus) || get(S.scope); i; i = get(i.parent)) chain.unshift(i);
  $("crumbs").replaceChildren(h("button", { textContent: "Workspace", className: S.scope ? "" : "scope", onclick: () => { S.scope = null; select([]); } }),
    ...chain.map((i) => h("button", { textContent: i.name, className: i.id === S.scope ? "scope" : "", disabled: i.k === "part", title: i.k === "group" ? "Work inside this group" : "", onclick: () => { S.scope = i.id; select([]); } })));
}
$("mode").onclick = () => { S.direct = !S.direct; emit(); notify(S.direct ? "Selecting single parts." : "Selecting whole groups."); };
$("mode").firstElementChild.style.backgroundImage = `url(${img("4463020853")})`;

/* ---------- layout: exact F3X positions on a computer, bottom-left on a phone ---------- */
function relayout() {
  const vv = window.visualViewport, W = innerWidth, H = innerHeight, vh = vv ? Math.min(H, vv.height) : H;
  const k = coarse || W < 640 ? Math.max(0.9, Math.min(1.25, (W - 22) / 330, H / 300)) : 1;
  document.documentElement.style.setProperty("--k", k); document.body.classList.toggle("short", H < 470 * k); document.body.classList.toggle("small", coarse || W < 640);
  const t = tool(); if (!t) return;
  const g = t.ui, el = g.el.style, small = document.body.classList.contains("small"); g.layout(W / k, H / k);
  const top = document.body.classList.contains("short") ? 48 : 66; // room for the buttons and the part count
  const p = small ? Math.min(k, (H - top - 38 - ($("hud").dataset.safe | 0)) / g.bottom()) : k, full = g.bottom() * p; // shrink a tall panel rather than cover the bars
  el.transformOrigin = "0 0";
  const kb = vh < H - 120 && !!vv; // the on-screen keyboard is open, so sit just above it
  let x = parseFloat(el.left) * k, y = parseFloat(el.top) * k;
  if (small) { x = 4; y = (kb ? vv.offsetTop + vh - 10 : H - 38 - ($("hud").dataset.safe | 0)) - full; }
  y = kb ? y : Math.max(top - 2, Math.min(y, H - full - 30)); Object.assign(el, { left: x + "px", top: y + "px", transform: `scale(${p})` });
}
setRelayout(() => relayout());
const resize = () => { engine.resize(); $("hud").dataset.safe = parseInt(getComputedStyle($("hud")).paddingBottom) || 0; relayout(); };
addEventListener("resize", resize); addEventListener("orientationchange", () => setTimeout(resize, 300)); visualViewport?.addEventListener("resize", relayout); visualViewport?.addEventListener("scroll", relayout);

/* ---------- keep everything in step ---------- */
let saveTimer = 0;
const fileSize = (n) => (n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1000).toFixed(1)} KB` : `${(n / 1e6).toFixed(2)} MB`);
let bytes = null;
$("top").append(h("div", { id: "stats", title: "Parts in this build, and the size of its saved file" })); // last in the bar, so it follows however many buttons there are
function drawStats() { const n = all("part").length; $("stats").textContent = `${n.toLocaleString()} part${n === 1 ? "" : "s"}${bytes === null ? "" : ` · ${fileSize(bytes)}`}`; }
const keep = () => { const text = JSON.stringify(toFile()); bytes = new Blob([text]).size; drawStats(); try { localStorage.setItem("f3x-workspace", text); } catch { /* storage is full or blocked */ } };
addEventListener("pagehide", keep); document.addEventListener("visibilitychange", () => document.hidden && keep());
function outlines() {
  const weld = tool()?.name === "Weld" && S.sel.length > 1, list = [];
  for (const id of S.sel) { const b = boxOf(id); if (b) list.push({ id, size: b.size, pos: b.pos, rot: b.rot, color: weld && id === S.focus ? "#ffb000" : "#04afec" }); }
  if (hover && !S.sel.includes(hover)) { const b = boxOf(hover); if (b) list.push({ id: "hover", size: b.size, pos: b.pos, rot: b.rot, color: "#04afec", alpha: 0.35 }); }
  setOutlines(list);
}
function refresh() {
  toolButtons.forEach((b, t) => { b.classList.toggle("on", t === tool()); b.setAttribute("aria-pressed", t === tool()); });
  for (const [k, v] of Object.entries({ undo: undoStack.length, redo: redoStack.length, delete: S.sel.length, import: 1, export: S.sel.length, clone: S.sel.length, explorer: !explorer.hidden })) actions[k].classList.toggle("off", !v);
  $("multi").classList.toggle("on", S.multi); $("multi").setAttribute("aria-pressed", S.multi);
  tool()?.update?.(); drawExplorer(); drawHud(); outlines();
  drawStats(); clearTimeout(saveTimer); saveTimer = setTimeout(keep, 800);
}
onChange(refresh);
const use = (t) => { equip(t); refresh(); };
toolButtons.forEach((b, t) => b.addEventListener("click", () => use(t)));

/* ---------- pointer: left-drag selects in a box or moves a part, right-drag looks; one finger looks on a phone ---------- */
const ptr = new Map(); let g = null; const rect = $("rect");
const multiKey = (e) => e.shiftKey || S.multi;
const tapPick = (x, y) => pick(x, y);
// Everything whose outline on screen touches the box, plus what was selected before if adding.
function boxSelect(a, x, y) {
  const x0 = Math.min(a.x, x), x1 = Math.max(a.x, x), y0 = Math.min(a.y, y), y1 = Math.max(a.y, y);
  Object.assign(rect.style, { left: x0 + "px", top: y0 + "px", width: x1 - x0 + "px", height: y1 - y0 + "px" }); rect.hidden = false;
  const inside = all("part").filter((p) => {
    if (p.locked) return false;
    const q = Q(p.rot), c = V(p.pos), lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (let i = 0; i < 8; i++) {
      const s = project(new Vector3(p.size[0] * (i & 1 ? 0.5 : -0.5), p.size[1] * (i & 2 ? 0.5 : -0.5), p.size[2] * (i & 4 ? 0.5 : -0.5)).applyRotationQuaternion(q).addInPlace(c));
      if (s.depth < 0.1) return false; // partly behind the camera
      lo[0] = Math.min(lo[0], s.x); hi[0] = Math.max(hi[0], s.x); lo[1] = Math.min(lo[1], s.y); hi[1] = Math.max(hi[1], s.y);
    }
    return lo[0] <= x1 && hi[0] >= x0 && lo[1] <= y1 && hi[1] >= y0;
  });
  const next = [...new Set([...a.keep, ...inside.map((p) => targetOf(p.id))])];
  if (next.join() !== S.sel.join()) select(next);
}
canvas.addEventListener("pointerdown", (e) => {
  document.activeElement?.blur?.(); closeMenus(); canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 2) { g?.drag?.end(); rect.hidden = true; cancelDrag(); g = { pinch: true }; return; }
  if (ptr.size > 2) return;
  const x = e.clientX, y = e.clientY; g = { x, y, lx: x, ly: y, button: e.button, moved: false };
  if (e.button === 0) {
    const hit = tapPick(x, y);
    if (tool().name === "New Part" && e.pointerType === "mouse") { const p = tool().create(hit); if (p) { use("Move"); g.drag = tool().grab({ id: p.id, point: hit.point, normal: hit.normal }, false); g.done = true; } }
    else if (tool().grab && hit) g.drag = tool().grab(hit, multiKey(e));
    g.box = e.pointerType === "mouse" && !g.drag && !g.done; g.keep = multiKey(e) ? [...S.sel] : []; g.before = [...S.sel];
  }
});
canvas.addEventListener("pointermove", (e) => {
  const p = ptr.get(e.pointerId); if (!p) { if (e.pointerType === "mouse") hoverAt = [e.clientX, e.clientY]; return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (g?.pinch) {
    const o = [...ptr].find(([id]) => id !== e.pointerId)?.[1]; if (!o) return;
    const a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (a > 5 && b > 5) zoom(a / b); pan(dx / 2, dy / 2);
  } else if (g) {
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < (e.pointerType === "mouse" ? 4 : 9)) return;
    if (!g.moved) { g.moved = true; p.x = e.clientX; p.y = e.clientY; if (!g.drag) return; }
    if (g.drag) g.drag.move(e.clientX, e.clientY);
    else if (g.button === 1) pan(dx, dy);
    else if (g.box) boxSelect(g, e.clientX, e.clientY);
    else if (e.pointerType === "mouse") look(dx, dy);
    else orbit(dx, dy);
  }
  p.x = e.clientX; p.y = e.clientY;
});
function finish(e, cancelled) {
  if (!ptr.delete(e.pointerId)) return; const a = g; if (ptr.size) return; g = null; if (!a || a.pinch) return;
  a.drag?.end();
  if (a.box && a.moved) { rect.hidden = true; if (cancelled) select(a.before); return; }
  if (a.moved || a.done || cancelled || a.button !== 0) return;
  const hit = tapPick(a.x, a.y);
  if (tool().name === "New Part") { if (tool().create(hit)) use("Move"); return; }
  if (e.altKey && hit?.id) { const t = targetOf(hit.id); if (get(t).k === "group") { S.scope = t; select([]); return; } }
  if (!hit?.id || get(hit.id).locked) { clickSelect(null, multiKey(e)); return; }
  clickSelect(targetOf(hit.id), multiKey(e)); if (S.sel.includes(targetOf(hit.id))) { tool().clicked?.(hit, multiKey(e)); refresh(); }
}
canvas.addEventListener("pointerup", (e) => finish(e, false)); canvas.addEventListener("pointercancel", (e) => finish(e, true));
canvas.addEventListener("pointerleave", () => { hoverAt = null; if (hover) { hover = null; refreshHover(); } });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); dolly(e.clientX, e.clientY, -Math.max(-100, Math.min(100, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.05); }, { passive: false });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("dblclick", (e) => { const p = pick(e.clientX, e.clientY); if (p) { view.target.copyFrom(p.point); placeCamera(); } });
for (const n of ["gesturestart", "gesturechange"]) document.addEventListener(n, (e) => e.preventDefault()); // Safari's page zoom
let hoverAt = null; const refreshHover = () => { outlines(); drawHud(); };

/* ---------- keyboard ---------- */
const down = new Set(), typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
const PAD = { Numpad8: "Top", Numpad2: "Bottom", Numpad1: "Back", Numpad9: "Front", Numpad4: "Left", Numpad6: "Right" };
function selectInside() { // Shift-K: parts sitting inside the selected ones
  const sel = selParts(), ids = sel.map((p) => p.id), axes = [Vector3.Right(), Vector3.Up(), new Vector3(0, 0, 1)];
  const inside = all("part").filter((p) => !ids.includes(p.id) && !p.locked && sel.some((o) => { const m = Matrix.Compose(Vector3.One(), Q(o.rot), V(o.pos)).invert(), c = Vector3.TransformCoordinates(V(p.pos), m).asArray(); return axes.every((_, i) => Math.abs(c[i]) <= o.size[i] / 2 + 0.01); }));
  select(inside.map((p) => p.id));
}
addEventListener("keydown", (e) => {
  if (e.key === "Escape") { document.querySelector(".manual")?.remove(); closeMenus(); return; }
  if (typing() || e.altKey) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const act = { z: undo, y: redo, x: removeSelection, c: cloneSelection, i: importDialog, p: exportDialog, h: toggleExplorer, g: () => group("Model"), f: () => group("Folder"), u: ungroup, r: () => select([]), k: selectInside, t: () => $("mode").click() };
  if (mod) { if (k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (k === "y") { e.preventDefault(); redo(); } return; }
  if (PAD[e.code] && tool().nudge) { e.preventDefault(); if (S.sel.length) tool().nudge(PAD[e.code], e.shiftKey ? -1 : 1); return; }
  if (e.shiftKey) { if (act[k] && !e.repeat) { e.preventDefault(); act[k](); } return; }
  if (k === "delete" || k === "backspace") { e.preventDefault(); removeSelection(); return; }
  if (k === "enter" && !/BUTTON|A/.test(document.activeElement?.tagName)) { if (S.sel.length || tool().nudge) tool().enter?.(); return; }
  if (k === "-") { const t = tool().ui; try { t.$("IncrementOption.Increment.TextBox").el.focus(); e.preventDefault(); } catch { /* this tool has no increment */ } return; }
  if (k === "r" && tool().copyFrom) { if (hoverAt) tool().copyFrom(pick(...hoverAt)?.id); return; }
  if ("wasdqe".includes(k)) { down.add(k); return; }
  const t = TOOLS.find((x) => x.key === k); if (t && !e.repeat) use(t);
});
addEventListener("keyup", (e) => down.delete(e.key.toLowerCase())); addEventListener("blur", () => down.clear());

/* ---------- every frame ---------- */
let tick = 0;
engine.runRenderLoop(() => {
  const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
  if (down.size) { const s = dt * Math.max(8, view.dist * 0.9), c = Math.cos(view.pitch), f = new Vector3(-c * Math.sin(view.yaw), -Math.sin(view.pitch), -c * Math.cos(view.yaw)), r = new Vector3(Math.cos(view.yaw), 0, -Math.sin(view.yaw)), ax = (a, b) => (down.has(a) - down.has(b)) * s; view.target.addInPlace(f.scale(ax("w", "s"))).addInPlace(r.scale(ax("d", "a"))).addInPlaceFromFloats(0, ax("e", "q"), 0); placeCamera(); }
  readPhysics(); updateHandles();
  for (const id of S.sel) { const b = boxOf(id); if (b) moveOutline(id, b); }
  if (++tick % 6 === 0) {
    if (selParts().some((p) => !p.anchored) || dragging() || g?.drag) { tool()?.update?.(); if (S.sel.some((id) => get(id)?.k === "group") || tool()?.name === "Resize") outlines(); }
    if (hoverAt && !ptr.size && !dragging()) { const hit = pick(...hoverAt), id = hit?.id && !get(hit.id)?.locked ? targetOf(hit.id) : null; if (id !== hover) { hover = id; refreshHover(); } }
  }
  scene.render();
});

/* ---------- start ---------- */
let restored = false;
try { const s = JSON.parse(localStorage.getItem("f3x-workspace")); if (s?.items?.length) { fromFile(s, { history: false }); restored = true; } } catch { /* nothing usable saved */ }
if (!restored) {
  const P = (name, shape, size, pos, color, material, more) => ({ k: "part", name, shape, size, pos, color, material, ...more });
  fromFile({ format: "f3x-browser-workspace", items: [P("Bricks", "Normal", [8, 4, 1], [0, 2, -3], "#a05f35", "Brick"), P("Planks", "Normal", [8, 0.5, 5], [0, 0.25, 0], "#b08a5b", "Wood Planks"), P("Ramp", "Wedge", [4, 2, 4], [6, 1, 0], "#7d8a93", "Diamond Plate", { rot: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }), P("Marble Ball", "Ball", [2, 2, 2], [-2, 1.5, 0], "#e6e3dc", "Marble")] }, { history: false });
}
use("Move"); resize(); $("loading").remove();
texturesReady.then(() => sync(all("part").map((p) => p.id)));
startPhysics().then(() => { sync(all("part").map((p) => p.id)); }).catch((e) => { console.error(e); notify("Physics isn't available in this browser. Building still works.", "error"); });
window.f3x = { S, get, equip: use, select, fromFile, toFile, selParts, project, V, physicsReady, camera };
