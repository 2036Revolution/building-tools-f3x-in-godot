// The build itself: plain data for parts, groups and welds, plus selection, scope and undo.
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { FACES, MATERIALS, Q, V, meshOf, placePart, removePart, syncBody, syncPart, syncWelds } from "./world.js";

import { toLink } from "./links.js";
import { notify } from "./gui.js";

export const S = { items: new Map(), sel: [], focus: null, scope: null, direct: false, multi: false, playing: false };
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export const emit = () => listeners.forEach((f) => f());
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = (o) => (o ? structuredClone(o) : null);
export const get = (id) => S.items.get(id);
export const all = (k) => [...S.items.values()].filter((i) => i.k === k);
export const childrenOf = (id) => [...S.items.values()].filter((i) => i.k !== "weld" && (i.parent ?? null) === id);
export const partsIn = (id) => { const i = get(id); return !i ? [] : i.k === "part" ? [i] : childrenOf(id).flatMap((c) => partsIn(c.id)); };
export const selParts = () => [...new Set(S.sel.flatMap(partsIn))];
export const focusPart = () => (S.focus && partsIn(S.focus)[0]) || selParts()[0] || null;
export const common = (list, f) => { if (!list.length) return undefined; const v = f(list[0]), k = JSON.stringify(v); return list.every((i) => JSON.stringify(f(i)) === k) ? v : undefined; };

/* ---------- making and checking parts ---------- */
const SIZES = { Normal: [4, 1, 2], Truss: [2, 2, 2], Wedge: [4, 1, 2], Corner: [2, 2, 2], Cylinder: [2, 2, 2], Ball: [4, 4, 4], Seat: [2, 1, 2], "Vehicle Seat": [2, 1, 2], Spawn: [6, 1, 6] };
export const LIGHT = { PointLight: { range: 16, brightness: 1, color: "#ffffff", shadows: false }, SpotLight: { range: 16, brightness: 1, color: "#ffffff", shadows: false, angle: 90, face: "Front" }, SurfaceLight: { range: 16, brightness: 1, color: "#ffffff", shadows: false, angle: 90, face: "Front" } };
export const FX = { Smoke: { size: 1, velocity: 1, opacity: 0.5, color: "#ffffff" }, Fire: { size: 5, heat: 9, color: "#ec8b46", secondary: "#8b5037" }, Sparkles: { color: "#9019ff" } };
export function newPart(type, pos) {
  const size = SIZES[type];
  return { id: uid(), k: "part", name: { Ball: "Part", Cylinder: "Part", Normal: "Part", Spawn: "SpawnLocation", Corner: "CornerWedge" }[type] || type.replace(" ", ""), shape: type, size: [...size], pos, rot: [0, 0, 0, 1], color: { Seat: "#635f62", "Vehicle Seat": "#635f62" }[type] || "#a3a2a5", material: "Plastic", transparency: 0, reflectance: 0, anchored: true, canCollide: true, locked: false, parent: S.scope, surfaces: {}, mesh: null, decals: [], lights: {}, fx: {} };
}
const num = (v, d, lo = -1e5, hi = 1e5) => (Number.isFinite(+v) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, +v)) : d);
const vec = (a, d, lo, hi) => d.map((x, i) => num(a?.[i], x, lo, hi));
const color = (c, d) => (/^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : d);
const str = (s, d) => (typeof s === "string" ? s.slice(0, 100) : d);
const face = (f) => (FACES[f] ? f : "Front");
function checkPart(d) {
  const p = newPart(SIZES[d.shape] ? d.shape : "Normal", vec(d.pos, [0, 3, 0]));
  p.id = String(d.id || uid()); p.name = str(d.name, "Part"); p.size = vec(d.size, p.size, 0.05, 2048);
  const q = Q(vec(d.rot, [0, 0, 0, 1], -1, 1)); if (q.length() > 0.1) q.normalize(); else q.copyFromFloats(0, 0, 0, 1); p.rot = q.asArray();
  p.color = color(d.color, p.color); p.material = MATERIALS.includes(d.material) ? d.material : "Plastic"; p.transparency = num(d.transparency, 0, 0, 1); p.reflectance = num(d.reflectance, 0, 0, 1);
  p.anchored = d.anchored !== false; p.canCollide = d.canCollide !== false; p.locked = !!d.locked; p.parent = d.parent ? String(d.parent) : null;
  for (const [f, t] of Object.entries(d.surfaces || {})) if (FACES[f] && SURFACES.includes(t)) p.surfaces[f] = t;
  if (d.mesh) p.mesh = { type: MESHES.includes(d.mesh.type) ? d.mesh.type : "Block", scale: vec(d.mesh.scale, [1, 1, 1]), offset: vec(d.mesh.offset, [0, 0, 0]), meshLink: toLink(d.mesh.meshLink || "", "mesh") || "", textureLink: toLink(d.mesh.textureLink || "", "image") || "", tint: color(d.mesh.tint, "#ffffff") };
  p.decals = (Array.isArray(d.decals) ? d.decals : []).slice(0, 12).map((g) => ({ kind: g.kind === "Texture" ? "Texture" : "Decal", face: face(g.face), link: toLink(g.link || "", "image") || "", transparency: num(g.transparency, 0, 0, 1), studs: vec(g.studs, [2, 2], 0.05) }));
  const pickSet = (src, defs) => { const o = {}; for (const k in defs) if (src?.[k]) { o[k] = {}; for (const [f, v] of Object.entries(defs[k])) o[k][f] = f === "face" ? face(src[k][f]) : typeof v === "string" ? color(src[k][f], v) : typeof v === "boolean" ? !!src[k][f] : num(src[k][f], v, 0, 1000); } return o; };
  p.lights = pickSet(d.lights, LIGHT); p.fx = pickSet(d.fx, FX);
  return p;
}
export const SURFACES = ["Smooth", "Studs", "Inlet", "Weld", "Hinge", "Motor", "Universal", "Glue"];
export const MESHES = ["Block", "Cylinder", "File", "Head", "Sphere", "Wedge"];

/* ---------- drawing data into the world ---------- */
const held = new Set(), still = (id) => !S.playing || held.has(id); // physics only runs between Play and Stop
export function sync(ids) { for (const id of ids) { const i = get(id); if (!i) removePart(id); else if (i.k === "part") { syncPart(i); syncBody(i, still(id)); } } refreshWelds(); }
export const refreshWelds = () => syncWelds(all("weld"));
export function hold(ids) { ids.forEach((id) => { held.add(id); syncBody(get(id), true); }); }
export function release(ids) { ids.forEach((id) => { held.delete(id); if (get(id)) syncBody(get(id), still(id)); }); refreshWelds(); }
export function setPose(p, pos, rot) { if (pos) p.pos = pos.asArray(); if (rot) p.rot = rot.asArray(); placePart(p); }
export function readPhysics() { // parts that fall or get pushed report back where they are
  if (!S.playing) return;
  const gone = [];
  for (const p of S.items.values()) {
    if (p.k !== "part" || p.anchored || held.has(p.id)) continue;
    const m = meshOf(p.id); if (!m) continue;
    p.pos = m.position.asArray(); p.rot = m.rotationQuaternion.asArray();
    if (p.pos[1] < -300) gone.push(p.id); // as in Roblox, parts that fall into the void are removed; Stop brings them back
  }
  if (gone.length) { const ids = [...gone, ...weldsOn(gone)]; ids.forEach((id) => S.items.delete(id)); sync(ids); select(S.sel); }
}

/* ---------- play and stop ---------- */
let before = null; // everything as it was when Play was pressed
export function play() {
  if (S.playing) return;
  before = { items: new Map([...S.items].map(([id, i]) => [id, clone(i)])), sel: [...S.sel], focus: S.focus, scope: S.scope, undo: [...undoStack], redo: [...redoStack] };
  S.playing = true; sync([...S.items.keys()]); emit();
}
export function stop() { // like Studio, this also takes back anything built or changed while playing
  if (!S.playing) return;
  const b = before, ids = new Set([...S.items.keys(), ...b.items.keys()]);
  before = null; S.playing = false; held.clear();
  S.items.clear(); for (const [id, i] of b.items) S.items.set(id, i);
  undoStack.splice(0, Infinity, ...b.undo); redoStack.splice(0, Infinity, ...b.redo);
  sync(ids); S.scope = b.scope; select(b.sel, b.focus);
}

/* ---------- undo ---------- */
export const undoStack = [], redoStack = [];
export const begin = (ids) => ({ sel: [...S.sel], focus: S.focus, before: new Map(ids.map((id) => [id, clone(get(id))])) });
export function commit(r, extra = []) {
  for (const id of extra) if (!r.before.has(id)) r.before.set(id, null);
  r.after = new Map([...r.before.keys()].map((id) => [id, clone(get(id))])); r.sel2 = [...S.sel]; r.focus2 = S.focus;
  if ([...r.before].some(([id, b]) => JSON.stringify(b) !== JSON.stringify(r.after.get(id)))) { undoStack.push(r); if (undoStack.length > 100) undoStack.shift(); redoStack.length = 0; }
  emit();
}
function apply(map, sel, focus) {
  for (const [id, o] of map) if (o) S.items.set(id, clone(o)); else S.items.delete(id);
  sync(map.keys()); select(sel.filter(get), focus);
}
export const undo = () => { const r = undoStack.pop(); if (r) { redoStack.push(r); apply(r.before, r.sel, r.focus); } };
export const redo = () => { const r = redoStack.pop(); if (r) { undoStack.push(r); apply(r.after, r.sel2, r.focus2); } };
export function change(parts, fn) { const ids = parts.map((p) => p.id); if (!ids.length) return; const r = begin(ids); parts.forEach(fn); sync(ids); commit(r); }

/* ---------- selection ---------- */
export function select(ids, focus) { S.sel = [...new Set(ids)].filter(get); S.focus = focus && S.sel.includes(focus) ? focus : S.sel.at(-1) ?? null; if (S.scope && !get(S.scope)) S.scope = null; emit(); }
export function targetOf(partId) { // the whole group, unless we're working inside it or picking parts directly
  if (S.direct) return partId;
  let i = get(partId); while (i?.parent && i.parent !== S.scope && get(i.parent)) i = get(i.parent);
  return i && (i.parent ?? null) === S.scope ? i.id : partId;
}
export function clickSelect(id, multi) {
  if (!id) { if (!multi) select([]); return; }
  if (multi) S.sel.includes(id) ? select(S.sel.filter((s) => s !== id)) : select([...S.sel, id], id);
  else if (S.sel.includes(id)) select(S.sel, id); else select([id]);
}

/* ---------- whole-selection actions ---------- */
const tree = (ids) => ids.flatMap((id) => [id, ...(get(id)?.k === "group" ? tree(childrenOf(id).map((c) => c.id)) : [])]);
const weldsOn = (ids) => all("weld").filter((w) => ids.includes(w.a) || ids.includes(w.b)).map((w) => w.id);
export function removeSelection() {
  if (!S.sel.length) return;
  const t = tree(S.sel), ids = [...t, ...weldsOn(t)], r = begin(ids); ids.forEach((id) => S.items.delete(id)); sync(ids); select([]); commit(r);
}
export function cloneSelection() {
  if (!S.sel.length) return;
  const src = tree(S.sel), map = new Map(src.map((id) => [id, uid()])), r = begin([]);
  const made = src.map((id) => { const c = clone(get(id)); c.id = map.get(id); c.parent = map.get(c.parent) ?? c.parent; S.items.set(c.id, c); return c.id; });
  for (const w of all("weld")) if (map.has(w.a) && map.has(w.b)) { const id = uid(); S.items.set(id, { id, k: "weld", a: map.get(w.a), b: map.get(w.b) }); made.push(id); }
  sync(made); select(S.sel.map((id) => map.get(id)), map.get(S.focus)); commit(r, made);
  notify("Cloned. The copy is in the same place, so drag it out.");
}
export function group(type) {
  if (!S.sel.length) return;
  const r = begin([...S.sel]), g = { id: uid(), k: "group", type, name: type, parent: get(S.focus)?.parent ?? null };
  S.items.set(g.id, g); S.sel.forEach((id) => (get(id).parent = g.id)); select([g.id]); commit(r, [g.id]);
}
export function ungroup() {
  const gs = S.sel.filter((id) => get(id).k === "group"); if (!gs.length) return;
  const kids = gs.flatMap((g) => childrenOf(g).map((c) => c.id)), r = begin([...gs, ...kids]);
  for (const g of gs) { const up = get(g).parent; childrenOf(g).forEach((c) => (c.parent = up)); S.items.delete(g); }
  select([...S.sel.filter((id) => !gs.includes(id)), ...kids]); commit(r);
}
export function weldToLast() {
  const f = focusPart(), others = selParts().filter((p) => p !== f), r = begin([]), made = [];
  if (!f || !others.length) return 0;
  for (const p of others) if (!all("weld").some((w) => (w.a === p.id && w.b === f.id) || (w.b === p.id && w.a === f.id))) { const id = uid(); S.items.set(id, { id, k: "weld", a: f.id, b: p.id }); made.push(id); }
  refreshWelds(); commit(r, made); return made.length;
}
export function breakWelds() { const ids = weldsOn(selParts().map((p) => p.id)), r = begin(ids); ids.forEach((id) => S.items.delete(id)); refreshWelds(); commit(r); return ids.length; }
export function add(p) { const r = begin([]); S.items.set(p.id, p); sync([p.id]); select([p.id]); commit(r, [p.id]); }

/* ---------- boxes around things ---------- */
export const halfAlong = (p, n) => { const q = Q(p.rot), s = p.size; return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].reduce((t, a, i) => t + Math.abs(Vector3.Dot(V(a).applyRotationQuaternion(q), n)) * s[i] / 2, 0); };
export function bounds(parts) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of parts) for (let a = 0; a < 3; a++) { const h = halfAlong(p, V([+(a === 0), +(a === 1), +(a === 2)])); lo[a] = Math.min(lo[a], p.pos[a] - h); hi[a] = Math.max(hi[a], p.pos[a] + h); }
  return { pos: lo.map((v, i) => (v + hi[i]) / 2), rot: [0, 0, 0, 1], size: lo.map((v, i) => hi[i] - v) };
}
export const boxOf = (id) => { const i = get(id); if (!i) return null; if (i.k === "part") return i; const ps = partsIn(id); return ps.length ? bounds(ps) : null; };

/* ---------- files ---------- */
export function toFile(ids) {
  const all = !ids && before ? before.items : S.items; // saving mid-play saves the build, not where things fell
  const keep = ids ? new Set(tree(ids)) : null, items = [...all.values()].filter((i) => !keep || (i.k === "weld" ? keep.has(i.a) && keep.has(i.b) : keep.has(i.id))).map(clone);
  if (keep) items.forEach((i) => { if (i.parent && !keep.has(i.parent)) i.parent = null; });
  return { format: "f3x-browser-workspace", version: 2, items };
}
export function fromFile(f, { replace = true, history = true } = {}) {
  if (f?.format !== "f3x-browser-workspace" || !(Array.isArray(f.items) || Array.isArray(f.parts))) throw new Error("this isn't a workspace file saved from this editor.");
  stop();
  const MAT = { SmoothPlastic: "Smooth Plastic" };
  const src = f.items || f.parts.map((p) => ({ k: "part", name: p.name, shape: { Sphere: "Ball" }[p.kind] || (p.kind === "Cylinder" ? "Cylinder" : "Normal"), pos: p.position, rot: Quaternion.RotationYawPitchRoll(p.rotation?.[1] || 0, p.rotation?.[0] || 0, p.rotation?.[2] || 0).asArray(), size: (p.scaling || [1, 1, 1]).map((v) => v * 2), color: p.color, material: MAT[p.material] || p.material, anchored: p.anchored, canCollide: p.canCollide }));
  const map = new Map(), made = [];
  for (const d of src) if (d?.k === "part") made.push(checkPart(d)); else if (d?.k === "group") made.push({ id: String(d.id), k: "group", type: d.type === "Folder" ? "Folder" : "Model", name: str(d.name, "Model"), parent: d.parent ? String(d.parent) : null });
  for (const i of made) { const id = uid(); map.set(i.id, id); i.id = id; }
  for (const i of made) i.parent = map.get(i.parent) ?? null;
  for (const i of made) { const seen = new Set(); let u = i; while (u) { if (seen.has(u.id)) { i.parent = null; break; } seen.add(u.id); u = made.find((m) => m.id === u.parent); } }
  for (const w of src) if (w?.k === "weld" && map.has(String(w.a)) && map.has(String(w.b))) made.push({ id: uid(), k: "weld", a: map.get(String(w.a)), b: map.get(String(w.b)) });
  const old = replace ? [...S.items.keys()] : [], r = begin(old);
  S.scope = null; old.forEach((id) => S.items.delete(id)); made.forEach((i) => S.items.set(i.id, i)); sync([...old, ...made.map((i) => i.id)]);
  select(replace ? [] : made.filter((i) => i.k !== "weld" && !i.parent).map((i) => i.id));
  if (history) commit(r, made.map((i) => i.id)); else emit();
}
