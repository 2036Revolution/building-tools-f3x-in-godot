// F3X's on-screen drag handles: dots for moving and resizing, arcs for rotating.
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { FACES, Q, V, makeArcs, pick, project, rayAt } from "./world.js";
import { img } from "./gui.js";

const layer = document.getElementById("handles"), touch = matchMedia("(pointer: coarse)").matches ? 1.6 : 1;
const arcs = makeArcs(), AXIS_COLOR = { X: "#ff0000", Y: "#00ff00", Z: "#0000ff" }, SIDE_AXIS = { Top: "Z", Bottom: "Z", Left: "Y", Right: "Y", Front: "X", Back: "X" };
let active = null, frame = 0, drag = null;

const nodes = Object.fromEntries(Object.keys(FACES).map((side) => {
  const el = document.createElement("div"); el.className = "handle"; el.hidden = true; el.setAttribute("aria-label", side + " handle");
  el.style.setProperty("--img", `url("${new URL(img("2347145012"), location.href).href}")`); el.append(document.createElement("i"), document.createElement("b")); layer.append(el);
  el.addEventListener("pointerdown", (e) => {
    if (e.button || drag || !active) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
    const a = active, st = el.state; drag = { el, side, id: e.pointerId, state: { ...st }, a }; el.classList.add("on");
    drag.read = a.arc ? angleReader(side, st) : distanceReader(st); drag.from = drag.read(e.clientX, e.clientY); a.start();
  });
  el.addEventListener("pointermove", (e) => { if (drag?.el !== el || e.pointerId !== drag.id) return; const v = drag.read(e.clientX, e.clientY); if (Number.isFinite(v)) drag.a.arc ? drag.a.move(SIDE_AXIS[side], (drag.sum = turn(drag, v))) : drag.a.move(side, v - drag.from); });
  const end = (e) => { if (drag?.el !== el || e.pointerId !== drag.id) return; const a = drag.a; drag = null; el.classList.remove("on"); a.end(); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end); el.addEventListener("lostpointercapture", end);
  return [side, el];
}));
// Keep counting past half a turn instead of jumping from 180 to -180.
function turn(d, v) { let step = v - (d.last ?? d.from); step -= Math.round(step / (2 * Math.PI)) * 2 * Math.PI; d.last = v; return (d.sum || 0) + step; }
function distanceReader(s) { // follow the pointer along the handle's own line on screen
  const lx = s.screen.x - s.origin.x, ly = s.screen.y - s.origin.y, len = Math.hypot(lx, ly) || 1, ux = lx / len, uy = ly / len;
  return (x, y) => {
    const k = ux * (x - s.origin.x) + uy * (y - s.origin.y), r = rayAt(s.origin.x + ux * k, s.origin.y + uy * k);
    // closest point on the handle's axis to that ray
    const w = s.point.subtract(r.origin), b = Vector3.Dot(s.normal, r.direction), den = 1 - b * b;
    return den < 1e-4 ? NaN : (b * Vector3.Dot(w, r.direction) - Vector3.Dot(w, s.normal)) / den;
  };
}
function angleReader(side, s) {
  const axis = SIDE_AXIS[side], inv = Quaternion.Inverse(s.quat), n = V({ X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }[axis]).applyRotationQuaternion(s.quat);
  return (x, y) => {
    const r = rayAt(x, y), den = Vector3.Dot(r.direction, n); if (Math.abs(den) < 1e-4) return NaN;
    const p = r.origin.add(r.direction.scale(Vector3.Dot(s.center.subtract(r.origin), n) / den)).subtract(s.center).applyRotationQuaternion(inv);
    return axis === "X" ? Math.atan2(p.z, p.y) : axis === "Y" ? Math.atan2(p.x, p.z) : Math.atan2(p.y, p.x);
  };
}
export const dragging = () => !!drag;
export function cancelDrag() { if (drag) { const { a, el } = drag; drag = null; el.classList.remove("on"); a.end(); } }
// spec: { target(): {pos,rot,size}|null, color, arc, start, move, end }
export function showHandles(spec) { cancelDrag(); active = spec; if (!spec) { Object.values(nodes).forEach((n) => (n.hidden = true)); arcs.forEach((a) => a.setEnabled(false)); } }
export function updateHandles() {
  const t = active?.target(); frame++;
  if (!t) { if (active) { Object.values(nodes).forEach((n) => (n.hidden = true)); arcs.forEach((a) => a.setEnabled(false)); } return; }
  const c = V(t.pos), q = Q(t.rot), mid = project(c), radius = Math.hypot(...t.size) / 2, i0 = frame % 6;
  const pad = (depthPoint) => Math.max(active.arc ? 0.4 : 0.6, 14 / project(depthPoint).ppu) * touch;
  if (active.arc) arcs.forEach((a) => { const r = radius + 2 * pad(c); a.setEnabled(true); a.position.copyFrom(c); a.rotationQuaternion.copyFrom(q); a.scaling.setAll(r); });
  else arcs.forEach((a) => a.setEnabled(false));
  Object.entries(FACES).forEach(([side, f], i) => {
    const el = nodes[side], n = V(f).applyRotationQuaternion(q), r = active.arc ? radius : Math.abs(f[0] * t.size[0] + f[1] * t.size[1] + f[2] * t.size[2]) / 2;
    const edge = c.add(n.scale(r)), point = c.add(n.scale(r + 2 * pad(active.arc ? c : edge))), s = project(point);
    if (s.depth < 0.1) { el.hidden = true; return; }
    const size = Math.max(12, Math.min(60, 0.5 * s.ppu)) * touch;
    el.hidden = false; el.style.width = el.style.height = size + "px"; el.style.transform = `translate(${s.x - size / 2}px,${s.y - size / 2}px)`;
    el.style.setProperty("--c", active.arc ? AXIS_COLOR[SIDE_AXIS[side]] : active.color);
    if (drag?.el !== el) el.state = { point, normal: n, screen: s, origin: active.arc ? mid : project(edge), center: c, quat: q };
    if (i === i0) { const h = pick(s.x, s.y); el.classList.toggle("behind", !!h && h.distance < Vector3.Distance(rayAt(s.x, s.y).origin, point) - 0.25); }
  });
}
