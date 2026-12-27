// The fourteen F3X tools: each opens its original panel and works the way the Lua scripts do.
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import ui from "./f3x-ui.json";
import { Gui, colorPicker, closePicker, dropdown, hexOf, manualWindow, notify, rgbOf } from "./gui.js";
import { FACES, MATERIALS, Q, V, pick, syncPart } from "./world.js";
import { toLink } from "./links.js";
import { showHandles } from "./handles.js";
import {
  FX, LIGHT, MESHES, S, SURFACES, add, begin, bounds, breakWelds, change, commit, common, focusPart, get, halfAlong, hold, newPart, release, select, selParts, setPose, sync, targetOf, weldToLast,
} from "./core.js";

const touch = matchMedia("(pointer: coarse)").matches;
const DARK = "127774197", LIGHT_BG = "127772502";
const round = (v, d = 3) => +(+v).toFixed(d), snap = (v, i) => (i > 0 ? Math.round(v / i) * i : v), num = (t) => { const v = parseFloat(t); return Number.isFinite(v) ? v : null; };
const show = (v, d) => (v === undefined || v === null ? "*" : typeof v === "number" ? round(v, d) : v);
const XYZ = ["X", "Y", "Z"], AX = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
let relayout = () => {};
export const setRelayout = (f) => (relayout = f);

function panel(name, tool, color, note) {
  const g = new Gui(ui.interfaces[name]); g.set({ Visible: false }); g.el.classList.add("panel"); document.getElementById("panels").append(g.el);
  g.$("Title.Signature.HelpButton").el.addEventListener("click", (e) => { e.stopPropagation(); manualWindow(ui.manuals[tool], color, note); });
  g.$("Title.Signature").click(() => manualWindow(ui.manuals[tool], color, note));

  // Each F3X tool keeps its own offset. Dragging the title never steals clicks from its help controls.
  const title = g.$("Title").el;
  title.style.pointerEvents = "auto"; title.style.cursor = "grab"; title.style.touchAction = "none";
  let offsetX = 0, offsetY = 0, drag = null;
  title.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button,input,textarea,select,a")) return;
    e.preventDefault(); e.stopPropagation();
    const r = g.el.getBoundingClientRect();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, baseLeft: r.left - offsetX, baseTop: r.top - offsetY, width: r.width, height: r.height };
    title.setPointerCapture(e.pointerId); title.style.cursor = "grabbing";
  });
  title.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const left = Math.max(0, Math.min(innerWidth - drag.width, drag.left + e.clientX - drag.x));
    const top = Math.max(0, Math.min(innerHeight - drag.height, drag.top + e.clientY - drag.y));
    offsetX = left - drag.baseLeft; offsetY = top - drag.baseTop;
    g.el.style.translate = `${offsetX}px ${offsetY}px`;
  });
  const stopDrag = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null; title.style.cursor = "grab";
  };
  title.addEventListener("pointerup", stopDrag);
  title.addEventListener("pointercancel", stopDrag);
  return g;
}
const size = (g, w, h) => { if (g.p.Size[1] !== w || g.p.Size[3] !== h) { g.p.Size = [0, w, 0, h]; relayout(); } };
function toggle(sw, on) { for (const b of sw.children) if (b.el && b.name !== "Label") { const y = b.name === on; b.$("SelectedIndicator").set({ BackgroundTransparency: y ? 0 : 1 }); b.$("Background").set({ Image: y ? DARK : LIGHT_BG }); } }
const onSwitch = (sw, fn) => sw.children.forEach((b) => b.el && b.name !== "Label" && b.$("Button").click(() => fn(b.name)));
function stack(g, names, w = 200, tail = 30) { // F3X's "linear layout": show these rows, one under another
  const key = names.join();
  if (g.rows !== key) {
    g.rows = key; for (const c of g.children) if (c.el && !/^(Title|Bottom|BottomColorBar|Tip)$/.test(c.name)) c.show(names.includes(c.name));
    let sum = 0; for (const n of names) { const c = g.$(n); c.p.Position = [c.p.Position[0], c.p.Position[1], 0, 20 + sum + 10]; sum += 10 + (c.p.Size[3] || 25); }
    size(g, w, tail + sum); relayout();
  }
}
const field = (b, fn, mode) => { const t = b.$("TextBox"); if (mode && touch) t.el.inputMode = mode; t.input((v) => { fn(v); refreshTool(); }); return t; };
const swatch = (opt, c) => { opt.$("Indicator").set({ BackgroundColor3: c ? rgbOf(c) : [0.87, 0.87, 0.87] }); opt.$("Indicator.Varies").text(c ? "" : "*"); };
// Colour pickers preview on the parts themselves; nothing is recorded until it's confirmed.
function pickColor(initial, set) {
  let saved = null;
  colorPicker({ initial: initial && rgbOf(initial), onConfirm: (c) => change(selParts(), (p) => set(p, c)), onPreview: (c) => {
    if (!saved) saved = selParts().map((p) => [p.id, structuredClone(p)]);
    for (const [id, old] of saved) { const p = get(id); if (!p) continue; if (c) { const t = structuredClone(old); set(t, c); t.pos = p.pos; t.rot = p.rot; syncPart(t); } else syncPart(p); }
    if (!c) { sync(saved.map((s) => s[0])); saved = null; }
  } });
}
let current = null;
const refreshTool = () => current?.update?.();

/* ---------- Move ---------- */
const Move = {
  name: "Move", key: "z", icon: "141741366", color: "#ffb000", inc: 1, axes: "Global",
  init() {
    const g = this.ui = panel("BTMoveToolGUI", "MoveTool", this.color, "On this page: drag a part directly to slide it along other surfaces. Snap points (R) and alignment (T) aren't available here yet.");
    onSwitch(g.$("AxesOption"), (n) => this.setAxes(n));
    field(g.$("IncrementOption.Increment"), (v) => (this.inc = Math.abs(num(v) ?? this.inc)), "decimal");
    XYZ.forEach((a, i) => field(g.$("Info.Center." + a), (v) => { const n = num(v); if (n !== null) change(selParts(), (p) => (p.pos[i] = n)); }));
    toggle(g.$("AxesOption"), this.axes);
  },
  setAxes(n) { this.axes = n; toggle(this.ui.$("AxesOption"), n); },
  equip() {
    let from, parts, rec;
    showHandles({ color: this.color, target: () => (!S.sel.length ? null : this.axes === "Global" ? bounds(selParts()) : focusPart()),
      start: () => { parts = selParts(); rec = begin(parts.map((p) => p.id)); hold(parts.map((p) => p.id)); from = parts.map((p) => ({ p, pos: V(p.pos), rot: Q(p.rot) })); },
      move: (side, d) => { d = snap(d, this.inc); const f = V(FACES[side]), base = this.axes === "Last" ? Q(focusPart().rot) : null; for (const s of from) setPose(s.p, s.pos.add((this.axes === "Global" ? f : f.applyRotationQuaternion(base || s.rot)).scale(d))); this.moved(d); },
      end: () => { release(parts.map((p) => p.id)); commit(rec); } });
  },
  moved(d) { this.ui.$("Changes.Text").text(`moved ${round(Math.abs(d))} studs`); refreshTool(); },
  update() {
    const g = this.ui, ps = selParts(); g.$("Info").show(ps.length); size(g, 245, ps.length ? 150 : 90); g.$("IncrementOption.Increment.TextBox").text(round(this.inc, 4));
    XYZ.forEach((a, i) => g.$(`Info.Center.${a}.TextBox`).text(show(common(ps, (p) => round(p.pos[i])))));
  },
  enter() { this.setAxes({ Global: "Local", Local: "Last", Last: "Global" }[this.axes]); },
  nudge(side, sign) { const ps = selParts(), f = V(FACES[side]).scale(this.inc * sign), base = this.axes === "Last" && focusPart() ? Q(focusPart().rot) : null; change(ps, (p) => (p.pos = V(p.pos).add(this.axes === "Global" ? f : f.applyRotationQuaternion(base || Q(p.rot))).asArray())); this.moved(this.inc); },
  // Drag a part by its body and it slides over whatever is under the pointer.
  grab(hit, multi) {
    const id = hit.id && targetOf(hit.id); if (!id || get(hit.id).locked || multi) return null;
    if (touch && !S.sel.includes(id)) return null; // on a phone the first tap selects, so swipes still turn the camera
    let d = null;
    return { move: (x, y) => {
      if (!d) {
        if (!S.sel.includes(id)) select([id]); else select(S.sel, id);
        const parts = selParts(), base = get(hit.id), ids = parts.map((p) => p.id); if (!parts.includes(base)) return;
        d = { base, ids, rec: begin(ids), from: parts.map((p) => ({ p, pos: V(p.pos) })), at: V(base.pos), off: V(base.pos).subtract(hit.point), skip: new Set(ids) }; hold(ids);
      }
      const h = pick(x, y, d.skip); if (!h || h.distance > 700) return;
      const n = h.normal, low = Math.max(...d.from.map((s) => Vector3.Dot(d.at.subtract(s.pos), n) + halfAlong(s.p, n)));
      const flat = d.off.subtract(n.scale(Vector3.Dot(d.off, n))), delta = h.point.add(flat).add(n.scale(low)).subtract(d.at), nd = Vector3.Dot(delta, n), t = delta.subtract(n.scale(nd));
      const move = V([snap(t.x, this.inc), snap(t.y, this.inc), snap(t.z, this.inc)]); const back = Vector3.Dot(move, n); move.subtractInPlace(n.scale(back)).addInPlace(n.scale(nd));
      for (const s of d.from) setPose(s.p, s.pos.add(move)); this.moved(move.length());
    }, end: () => { if (d) { release(d.ids); commit(d.rec); } } };
  },
};

/* ---------- Resize ---------- */
const Resize = {
  name: "Resize", key: "x", icon: "141794324", color: "#04afec", inc: 1, dir: "Normal",
  init() {
    const g = this.ui = panel("BTResizeToolGUI", "ResizeTool", this.color, "On this page: snap points (R) aren't available yet.");
    onSwitch(g.$("DirectionsOption"), (n) => this.setDir(n)); field(g.$("IncrementOption.Increment"), (v) => (this.inc = Math.abs(num(v) ?? this.inc)), "decimal");
    XYZ.forEach((a, i) => field(g.$("Info.SizeInfo." + a), (v) => { const n = num(v); if (n > 0) change(selParts(), (p) => (p.size[i] = Math.max(0.05, Math.min(2048, n)))); }, "decimal"));
    toggle(g.$("DirectionsOption"), this.dir);
  },
  setDir(n) { this.dir = n; toggle(this.ui.$("DirectionsOption"), n); },
  resize(p, s, side, d) {
    const f = FACES[side], i = f.findIndex(Boolean), both = this.dir === "Both", next = Math.max(0.05, Math.min(2048, s.size[i] + (both ? 2 * d : d)));
    p.size = [...s.size]; p.size[i] = round(next, 4);
    p.pos = both ? [...s.pos] : V(s.pos).add(V(f).applyRotationQuaternion(Q(s.rot)).scale((next - s.size[i]) / 2)).asArray();
  },
  equip() {
    let from, rec, last;
    showHandles({ color: this.color, target: () => (S.sel.length ? focusPart() : null),
      start: () => { const ps = selParts(); rec = begin(ps.map((p) => p.id)); hold(ps.map((p) => p.id)); from = ps.map((p) => ({ p, size: [...p.size], pos: [...p.pos], rot: [...p.rot] })); last = 0; },
      move: (side, d) => { d = snap(d, this.inc); if (d === last) return; last = d; for (const s of from) { this.resize(s.p, s, side, d); syncPart(s.p); } this.ui.$("Changes.Text").text(`resized ${round(Math.abs(d))} studs`); refreshTool(); },
      end: () => { release(from.map((s) => s.p.id)); commit(rec); } });
  },
  update() {
    const g = this.ui, ps = selParts(); g.$("Info").show(ps.length); size(g, 245, ps.length ? 150 : 90); g.$("IncrementOption.Increment.TextBox").text(round(this.inc, 4));
    XYZ.forEach((a, i) => g.$(`Info.SizeInfo.${a}.TextBox`).text(show(common(ps, (p) => round(p.size[i])))));
  },
  enter() { this.setDir(this.dir === "Normal" ? "Both" : "Normal"); },
  nudge(side, sign) { change(selParts(), (p) => this.resize(p, structuredClone(p), side, this.inc * sign)); },
};

/* ---------- Rotate ---------- */
const deg = (r) => (r * 180) / Math.PI, rad = (d) => (d * Math.PI) / 180;
const angles = (p) => { const e = Q(p.rot).toEulerAngles(); return [e.x, e.y, e.z].map((v) => round(deg(v)) || 0); };
const Rotate = {
  name: "Rotate", key: "c", icon: "141807775", color: "#4b974b", inc: 15, pivot: "Center",
  init() {
    const g = this.ui = panel("BTRotateToolGUI", "RotateTool", this.color, "On this page: snap points (R) aren't available yet.");
    onSwitch(g.$("PivotOption"), (n) => this.setPivot(n)); field(g.$("IncrementOption.Increment"), (v) => (this.inc = Math.abs(num(v) ?? this.inc)), "decimal");
    XYZ.forEach((a, i) => field(g.$("Info.RotationInfo." + a), (v) => { const n = num(v); if (n !== null) change(selParts(), (p) => { const e = angles(p); e[i] = n; p.rot = Quaternion.RotationYawPitchRoll(rad(e[1]), rad(e[0]), rad(e[2])).asArray(); }); }));
    toggle(g.$("PivotOption"), this.pivot);
  },
  setPivot(n) { this.pivot = n; toggle(this.ui.$("PivotOption"), n); },
  target() { return !S.sel.length ? null : this.pivot === "Center" ? (selParts().length === 1 ? { ...selParts()[0], rot: [0, 0, 0, 1], size: bounds(selParts()).size } : bounds(selParts())) : focusPart(); },
  spin(list, t, axis, angle) {
    for (const s of list) {
      const own = this.pivot === "Local", q0 = own ? Q(s.rot) : Q(t.rot), c = own ? V(s.pos) : V(t.pos);
      const turn = Quaternion.RotationAxis(V(AX[axis]).applyRotationQuaternion(q0), angle);
      s.p.pos = V(s.pos).subtract(c).applyRotationQuaternion(turn).add(c).asArray(); s.p.rot = turn.multiply(Q(s.rot)).normalize().asArray(); setPose(s.p);
    }
  },
  equip() {
    let from, rec, t;
    showHandles({ arc: true, target: () => (from ? t : this.target()),
      start: () => { const ps = selParts(); t = structuredClone(this.target()); rec = begin(ps.map((p) => p.id)); hold(ps.map((p) => p.id)); from = ps.map((p) => ({ p, pos: [...p.pos], rot: [...p.rot] })); },
      move: (axis, a) => { const d = snap(deg(a), this.inc); this.spin(from, t, axis, rad(d)); const shown = ((d % 360) + 360) % 360; this.ui.$("Changes.Text").text(`rotated ${round(Math.min(shown, 360 - shown))} degrees`); refreshTool(); },
      end: () => { release(from.map((s) => s.p.id)); from = null; commit(rec); } });
  },
  update() {
    const g = this.ui, ps = selParts(); g.$("Info").show(ps.length); size(g, 245, ps.length ? 150 : 90); g.$("IncrementOption.Increment.TextBox").text(round(this.inc, 4));
    XYZ.forEach((a, i) => g.$(`Info.RotationInfo.${a}.TextBox`).text(show(common(ps, (p) => angles(p)[i]))));
  },
  enter() { this.setPivot({ Center: "Local", Local: "Last", Last: "Center" }[this.pivot]); },
  nudge(side, sign) { const axis = { Left: "Y", Right: "Y", Back: "Z", Front: "Z", Top: "X", Bottom: "X" }[side], s = sign * (/Left|Back|Bottom/.test(side) ? -1 : 1), t = this.target(); if (!t) return; const at = structuredClone(t); change(selParts(), (p) => this.spin([{ p, pos: [...p.pos], rot: [...p.rot] }], at, axis, rad(this.inc * s))); },
};

/* ---------- Paint ---------- */
const Paint = {
  name: "Paint", key: "v", icon: "141741444", color: "#ff0000", chosen: null, swatches: [],
  init() {
    const g = this.ui = panel("BTPaintToolGUI", "PaintTool", this.color);
    for (const c of g.$("Palette").children) for (const b of c.children || []) if (b.class === "TextButton") { b.el.title = b.name; b.el.setAttribute("aria-label", b.name); this.swatches.push([hexOf(b.p.BackgroundColor3), b]); b.click(() => this.setColor(hexOf(b.p.BackgroundColor3), b.name)); }
    g.$("Controls.LastColorButton").click(() => this.apply());
    g.$("Controls.ColorPickerButton").click(() => pickColor(common(selParts(), (p) => p.color), (p, c) => { p.color = c; if (this.chosen !== c) this.setColor(c, null, true); }));
  },
  setColor(c, name, quiet) {
    this.chosen = c; const l = this.ui.$("Controls.LastColorButton.ColorName"), rgb = rgbOf(c).map((v) => Math.round(v * 255)).join(", ");
    l.show(true); l.text(name || this.swatches.find((s) => s[0] === c)?.[1].name || `${rgb}`); l.$("ColorSquare").set({ BackgroundColor3: rgbOf(c) });
    this.ui.el.style.setProperty("--w", ""); l.el.classList.add("lastcolor"); if (!quiet) this.apply(); else this.update();
  },
  apply() { if (this.chosen) change(selParts().filter((p) => p.color !== this.chosen), (p) => (p.color = this.chosen)); this.update(); },
  clicked(hit, multi) { if (!multi) this.apply(); },
  update() { const cs = new Set(selParts().map((p) => p.color)); for (const [c, b] of this.swatches) b.text(cs.has(c) ? "+" : ""); this.ui.$("Controls.ColorPickerButton").set({ ImageColor3: rgbOf(common(selParts(), (p) => p.color) || this.chosen || "#ff0000") }); },
  enter() { this.apply(); },
  copyFrom(id) { if (id) this.setColor(get(id).color); },
};

/* ---------- Surface ---------- */
const FACE_NAMES = ["Top", "Bottom", "Front", "Back", "Left", "Right"];
const faceAt = (hit) => { const p = get(hit.id); if (!p) return null; const n = hit.normal.applyRotationQuaternion(Quaternion.Inverse(Q(p.rot))); return FACE_NAMES.reduce((a, b) => (Vector3.Dot(n, V(FACES[a])) >= Vector3.Dot(n, V(FACES[b])) ? a : b)); };
const Surface = {
  name: "Surface", key: "b", icon: "141803491", color: "#6b327c", side: "All",
  init() {
    const g = this.ui = panel("BTSurfaceToolGUI", "SurfaceTool", this.color);
    g.$("SideOption").el.append(this.dd = dropdown({ x: 30, w: 72, options: ["All", ...FACE_NAMES], rows: 4, onPick: (o) => { this.side = o; this.update(); } }));
    g.$("TypeOption").el.append(this.td = dropdown({ x: 30, w: 91, options: SURFACES, rows: 4, onPick: (o) => { change(selParts(), (p) => { for (const f of this.sides()) if (o === "Smooth") delete p.surfaces[f]; else p.surfaces[f] = o; }); this.update(); } }));
  },
  sides() { return this.side === "All" ? FACE_NAMES : [this.side]; },
  clicked(hit) { this.side = faceAt(hit) || this.side; },
  update() { this.dd.value(this.side); const s = new Set(selParts().flatMap((p) => this.sides().map((f) => p.surfaces[f] || "Smooth"))); this.td.value(s.size === 1 ? [...s][0] : null); },
};

/* ---------- Material ---------- */
const Material = {
  name: "Material", key: "n", icon: "141809090", color: "#6b327c",
  init() {
    const g = this.ui = panel("BTMaterialToolGUI", "MaterialTool", this.color);
    g.$("MaterialOption").el.append(this.dd = dropdown({ x: 50, w: 130, options: MATERIALS, rows: 6, onPick: (o) => { change(selParts(), (p) => (p.material = o)); this.update(); } }));
    for (const k of ["Transparency", "Reflectance"]) field(g.$(`${k}Option.Input`), (v) => { const n = num(v); if (n !== null) change(selParts(), (p) => (p[k.toLowerCase()] = Math.max(0, Math.min(1, n)))); }, "decimal");
  },
  update() {
    const g = this.ui, ps = selParts(); if (!ps.length) return stack(g, ["SelectNote"], 200, 40);
    stack(g, ["MaterialOption", "TransparencyOption", "ReflectanceOption"], 200, 40); this.dd.value(common(ps, (p) => p.material));
    for (const k of ["Transparency", "Reflectance"]) g.$(`${k}Option.Input.TextBox`).text(show(common(ps, (p) => p[k.toLowerCase()]), 2));
  },
};

/* ---------- Anchor and Collision ---------- */
const flag = (name, key, icon, tpl, prop, yes, no) => ({
  name, key, icon, color: "#111111",
  init() { this.ui = panel(tpl, name + "Tool", this.color); onSwitch(this.ui.$("Status"), (n) => change(selParts(), (p) => (p[prop] = n === yes))); },
  update() { const v = common(selParts(), (p) => p[prop]); toggle(this.ui.$("Status"), v === undefined ? null : v ? yes : no); },
  enter() { const v = !common(selParts(), (p) => p[prop]); change(selParts(), (p) => (p[prop] = v)); },
});
const Anchor = flag("Anchor", "m", "141741323", "BTAnchorToolGUI", "anchored", "Anchored", "Unanchored");
const Collision = flag("Collision", "k", "141809596", "BTCollisionToolGUI", "canCollide", "On", "Off");

/* ---------- New Part ---------- */
const NewPart = {
  name: "New Part", key: "j", icon: "141741393", color: "#111111", type: "Normal",
  init() { this.ui = panel("BTNewPartToolGUI", "NewPartTool", this.color); this.ui.$("TypeOption").el.append(this.dd = dropdown({ x: 70, w: 140, options: ["Normal", "Truss", "Wedge", "Corner", "Cylinder", "Ball", "Seat", "Vehicle Seat", "Spawn"], rows: 5, onPick: (o) => { this.type = o; this.update(); } })); },
  update() { this.dd.value(this.type); },
  create(hit) {
    if (!hit) return null;
    const p = newPart(this.type, [0, 0, 0]), n = hit.normal, at = hit.point.add(n.scale(halfAlong(p, n)));
    p.pos = at.asArray().map((v, i) => (Math.abs(n.asArray()[i]) > 0.9 ? round(v, 4) : snap(v, Move.inc))); add(p); return p;
  },
};

/* ---------- Mesh ---------- */
const Mesh = {
  name: "Mesh", key: "h", icon: "141806786", color: "#6b327c",
  init() {
    const g = this.ui = panel("BTMeshToolGUI", "MeshTool", this.color, "On this page: paste direct links instead of IDs. Meshes can be .glb, .gltf, .obj, .stl or Roblox .mesh files.");
    g.$("MeshIdOption.Label").text("Mesh link"); g.$("TextureIdOption.Label").text("Texture link");
    g.$("TypeOption").el.append(this.dd = dropdown({ x: 40, w: 150, options: MESHES, rows: 6, onPick: (o) => { this.edit((m) => (m.type = o)); this.update(); } }));
    XYZ.forEach((a, i) => { for (const k of ["scale", "offset"]) field(g.$(`${k === "scale" ? "ScaleOption" : "OffsetOption"}.${a}Input`), (v) => { const n = num(v); if (n !== null) this.edit((m) => (m[k][i] = n)); }); });
    for (const [o, k, kind] of [["MeshIdOption", "meshLink", "mesh"], ["TextureIdOption", "textureLink", "image"]]) linkField(g.$(o), kind, (l) => this.edit((m) => (m[k] = l)));
    g.$("TintOption.HSVPicker").click(() => pickColor(common(this.with(), (p) => p.mesh.tint), (p, c) => { if (p.mesh) p.mesh.tint = c; }));
    g.$("AddButton.Button").click(() => change(selParts().filter((p) => !p.mesh), (p) => (p.mesh = { type: "File", scale: [1, 1, 1], offset: [0, 0, 0], meshLink: "", textureLink: "", tint: "#ffffff" })));
    g.$("RemoveButton.Button").click(() => change(this.with(), (p) => (p.mesh = null)));
  },
  with() { return selParts().filter((p) => p.mesh); }, edit(fn) { change(this.with(), (p) => fn(p.mesh)); },
  update() {
    const g = this.ui, ps = selParts(), ms = this.with(); if (!ps.length) return stack(g, ["SelectNote"]); if (!ms.length) return stack(g, ["AddButton"]);
    const file = ms.some((p) => p.mesh.type === "File");
    stack(g, [...(ms.length < ps.length ? ["AddButton"] : []), "TypeOption", "ScaleOption", "OffsetOption", ...(file ? ["MeshIdOption", "TextureIdOption", "TintOption"] : []), "RemoveButton"]);
    this.dd.value(common(ms, (p) => p.mesh.type));
    XYZ.forEach((a, i) => { g.$(`ScaleOption.${a}Input.TextBox`).text(show(common(ms, (p) => p.mesh.scale[i]))); g.$(`OffsetOption.${a}Input.TextBox`).text(show(common(ms, (p) => p.mesh.offset[i]))); });
    g.$("MeshIdOption.TextBox").text(show(common(ms, (p) => p.mesh.meshLink))); g.$("TextureIdOption.TextBox").text(show(common(ms, (p) => p.mesh.textureLink))); swatch(g.$("TintOption"), common(ms, (p) => p.mesh.tint));
  },
};
function linkField(row, kind, set) {
  const t = row.$("TextBox"); Object.assign(t.el, { type: "url", placeholder: kind === "image" ? "https://…/picture.png" : "https://…/model.glb" });
  t.input((v) => { const l = toLink(v, kind); if (l === null) notify(kind === "mesh" && /\d{5,}/.test(v) ? "Roblox mesh IDs can't be downloaded from a website. Paste a direct link to a .glb, .obj, .stl or .mesh file." : "That isn't a link. Paste an address that starts with https://", "error"); else set(l); refreshTool(); });
}

/* ---------- Texture ---------- */
const TextureTool = {
  name: "Texture", key: "g", icon: "141805275", color: "#6b327c", kind: "Decal", face: "Front",
  init() {
    const g = this.ui = panel("BTTextureToolGUI", "TextureTool", this.color, "On this page: paste a direct image link instead of an ID.");
    g.$("ImageIDOption.Label").text("Image link"); onSwitch(g.$("ModeOption"), (n) => this.setKind(n));
    g.$("SideOption").el.append(this.dd = dropdown({ x: 30, w: 155, options: FACE_NAMES, rows: 6, onPick: (o) => { this.face = o; this.update(); } }));
    linkField(g.$("ImageIDOption"), "image", (l) => this.edit((d) => (d.link = l)));
    field(g.$("TransparencyOption.Input"), (v) => { const n = num(v); if (n !== null) this.edit((d) => (d.transparency = Math.max(0, Math.min(1, n)))); }, "decimal");
    ["XInput", "YInput"].forEach((k, i) => field(g.$("RepeatOption." + k), (v) => { const n = num(v); if (n > 0) this.edit((d) => (d.studs[i] = n)); }, "decimal"));
    g.$("AddButton.Button").click(() => change(selParts().filter((p) => !this.of(p)), (p) => p.decals.push({ kind: this.kind, face: this.face, link: "", transparency: 0, studs: [2, 2] })));
    g.$("RemoveButton.Button").click(() => change(selParts().filter((p) => this.of(p)), (p) => (p.decals = p.decals.filter((d) => d !== this.of(p)))));
    this.setKind(this.kind);
  },
  of(p) { return p.decals.find((d) => d.kind === this.kind && d.face === this.face); }, edit(fn) { change(selParts().filter((p) => this.of(p)), (p) => fn(this.of(p))); },
  setKind(k) { this.kind = k; toggle(this.ui.$("ModeOption"), k); this.ui.$("AddButton.Button").text("ADD " + k.toUpperCase()); this.ui.$("RemoveButton.Button").text("REMOVE " + k.toUpperCase()); this.update(); },
  clicked(hit) { this.face = faceAt(hit) || this.face; },
  update() {
    const g = this.ui, ps = selParts(), ds = ps.map((p) => this.of(p)).filter(Boolean); this.dd.value(this.face);
    if (!ps.length) return stack(g, ["SelectNote"]); if (!ds.length) return stack(g, ["ModeOption", "SideOption", "AddButton"]);
    stack(g, ["ModeOption", "SideOption", "ImageIDOption", "TransparencyOption", ...(this.kind === "Texture" ? ["RepeatOption"] : []), ...(ds.length < ps.length ? ["AddButton"] : []), "RemoveButton"]);
    g.$("ImageIDOption.TextBox").text(show(common(ds, (d) => d.link))); g.$("TransparencyOption.Input.TextBox").text(show(common(ds, (d) => d.transparency)));
    ["XInput", "YInput"].forEach((k, i) => g.$(`RepeatOption.${k}.TextBox`).text(show(common(ds, (d) => d.studs[i]))));
  },
};

/* ---------- Weld ---------- */
const Weld = {
  name: "Weld", key: "f", icon: "141741418", color: "#111111",
  init() {
    const g = this.ui = panel("BTWeldToolGUI", "WeldTool", this.color, touch ? "On a phone: turn on Multi-select at the top, tap your parts, then press Weld to last. The last part you tapped is outlined in orange." : "Shift-click two or more parts, then press Weld to last. The last part you clicked is outlined in orange.");
    const say = (w, n) => g.$("Changes.Text").text(`${w} ${n} weld${n === 1 ? "" : "s"}`);
    g.$("Interface.WeldButton").click(() => { if (selParts().length < 2) notify(touch ? "Turn on Multi-select, then tap two or more parts." : "Shift-click two or more parts first."); else say("created", weldToLast()); });
    g.$("Interface.BreakWeldsButton").click(() => say("removed", breakWelds()));
  },
};

/* ---------- Lighting and Decorate share the same folding rows ---------- */
function folds(tool, kinds, defs, prop, rows) {
  const g = tool.ui, base = g.p.Size[3], w = g.p.Size[1]; let open = null;
  const has = (k) => selParts().filter((p) => p[prop][k]), edit = (k, fn) => change(has(k), (p) => fn(p[prop][k]));
  const place = () => { let y = 30; for (const k of kinds) { const u = g.$(k), on = k === open; u.p.Position = [0, 10, 0, y]; u.set({ ClipsDescendants: !on }); y += 30 + (on ? u.$("Options").p.Size[3] : 0); } size(g, w, base + (open ? g.$(open).$("Options").p.Size[3] : 0)); relayout(); };
  const fold = (k) => { open = k; place(); };
  for (const k of kinds) {
    const u = g.$(k), o = u.$("Options"); u.dd = null;
    u.$("AddButton").click(() => { change(selParts().filter((p) => !p[prop][k]), (p) => (p[prop][k] = { ...defs[k] })); fold(k); });
    u.$("RemoveButton").click(() => change(has(k), (p) => delete p[prop][k])); u.$("ArrowButton").click(() => { if (has(k).length) fold(open === k ? null : k); });
    for (const [name, key] of rows[k]) {
      const r = o.$(name);
      if (/Color/.test(name)) r.$("HSVPicker").click(() => pickColor(common(has(k), (p) => p[prop][k][key]), (p, c) => { if (p[prop][k]) p[prop][k][key] = c; }));
      else if (name === "ShadowsOption") r.$("Checkbox").click(() => { const v = !common(has(k), (p) => p[prop][k].shadows); edit(k, (l) => (l.shadows = v)); });
      else if (name === "SideOption") r.el.append(u.dd = dropdown({ x: 30, w: 72, options: FACE_NAMES, rows: 3, onPick: (f) => edit(k, (l) => (l.face = f)) }));
      else field(r.$("Input"), (v) => { const n = num(v); if (n !== null) edit(k, (l) => (l[key] = Math.max(0, n))); }, "decimal");
    }
  }
  tool.fold = () => open; tool.edit = edit;
  tool.update = () => {
    const ps = selParts(); g.$("SelectNote").show(!ps.length); kinds.forEach((k) => g.$(k).show(ps.length));
    if (!ps.length || (open && !has(open).length)) open = null;
    place(); if (!ps.length) size(g, w, 52);
    for (const k of kinds) {
      const u = g.$(k), l = has(k), o = u.$("Options"), A = u.$("AddButton"), R = u.$("RemoveButton");
      A.show(l.length < ps.length); R.show(l.length); A.p.Position = [1, -40, 0, 3]; R.p.Position = [1, l.length < ps.length ? -100 : -63, 0, 3];
      for (const [name, key] of rows[k]) {
        const v = common(l, (p) => p[prop][k][key]), r = o.$(name);
        if (/Color/.test(name)) swatch(r, v); else if (name === "ShadowsOption") r.$("Checkbox").set({ Image: v === true ? "401518893" : v === false ? "401518903" : "404298168" }); else if (name === "SideOption") u.dd.value(v); else r.$("Input.TextBox").text(show(v, 2));
      }
    }
    relayout();
  };
  place();
}
const Lighting = {
  name: "Lighting", key: "u", icon: "141741341", color: "#111111",
  init() { this.ui = panel("BTLightingToolGUI", "LightingTool", this.color); const pt = [["RangeOption", "range"], ["BrightnessOption", "brightness"], ["ColorOption", "color"], ["ShadowsOption", "shadows"]], sp = [...pt, ["SideOption", "face"], ["AngleOption", "angle"]]; folds(this, ["SpotLight", "PointLight", "SurfaceLight"], LIGHT, "lights", { SpotLight: sp, PointLight: pt, SurfaceLight: sp }); },
  clicked(hit) { const k = this.fold(), f = faceAt(hit); if (f && k && k !== "PointLight") this.edit(k, (l) => (l.face = f)); },
};
const Decorate = {
  name: "Decorate", key: "p", icon: "141741412", color: "#111111",
  init() { this.ui = panel("BTDecorateToolGUI", "DecorateTool", this.color); folds(this, ["Smoke", "Fire", "Sparkles"], FX, "fx", { Smoke: [["SizeOption", "size"], ["VelocityOption", "velocity"], ["OpacityOption", "opacity"], ["ColorOption", "color"]], Fire: [["SizeOption", "size"], ["HeatOption", "heat"], ["ColorOption", "color"], ["SecondaryColorOption", "secondary"]], Sparkles: [["ColorOption", "color"]] }); },
};

export const TOOLS = [Move, Resize, Rotate, Paint, Surface, Material, Anchor, Collision, NewPart, Mesh, TextureTool, Weld, Lighting, Decorate];
export const manual = ui.manuals.MANUAL;
export const tool = () => current;
export function equip(t) {
  if (typeof t === "string") t = TOOLS.find((x) => x.name === t);
  if (current === t) return;
  closePicker(); showHandles(null); current?.ui.show(false); document.activeElement?.blur?.();
  if (!t.ui) t.init();
  current = t; t.ui.show(true); t.equip?.(); t.update?.(); relayout();
}
