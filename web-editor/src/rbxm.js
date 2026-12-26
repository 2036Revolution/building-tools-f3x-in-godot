// Reads Roblox's binary model format (.rbxm). It is what SerializationService:SerializeInstancesAsync makes,
// which is how the Buildverse Cloud Plugin stores builds; Studio's "Save to File" makes the same thing.
import { decompress as zstd } from "fzstd";
import { FACE, MAT, MESH, PART_SHAPE, SHAPE, SURF, hex, quaternion } from "./serialize.js";

const MAGIC = [0x3c, 0x72, 0x6f, 0x62, 0x6c, 0x6f, 0x78, 0x21, 0x89, 0xff]; // <roblox! and two marker bytes
export const isRbxm = (bytes) => MAGIC.every((b, i) => bytes[i] === b);
const LIMIT = 256 * 1024 * 1024, broken = () => new Error("the Roblox file is damaged.");

function lz4(src, size) {
  const out = new Uint8Array(size); let i = 0, o = 0;
  const more = (n) => { let b; do { b = src[i++]; if (b === undefined) throw broken(); n += b; } while (b === 255); return n; };
  while (i < src.length) {
    const token = src[i++]; let n = token >> 4; if (n === 15) n = more(n);
    if (i + n > src.length || o + n > size) throw broken();
    out.set(src.subarray(i, i + n), o); i += n; o += n;
    if (i >= src.length) break;
    const back = src[i] | (src[i + 1] << 8); i += 2; n = token & 15; if (n === 15) n = more(n); n += 4;
    if (!back || back > o || o + n > size) throw broken();
    for (; n--; o++) out[o] = out[o - back];
  }
  if (o !== size) throw broken();
  return out;
}

class Reader {
  constructor(b) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.p = 0; }
  raw(n) { if (n < 0 || this.p + n > this.b.length) throw broken(); const r = this.b.subarray(this.p, this.p + n); this.p += n; return r; }
  u8() { return this.raw(1)[0]; }
  u32() { this.raw(4); return this.v.getUint32(this.p - 4, true); }
  f32() { this.raw(4); return this.v.getFloat32(this.p - 4, true); }
  bytes() { return this.raw(this.u32()); }
  str() { return new TextDecoder().decode(this.bytes()); }
  // Numbers are stored with all their first bytes together, then all their second bytes, and so on.
  words(n) { const d = this.raw(n * 4), out = new Uint32Array(n); for (let i = 0; i < n; i++) out[i] = ((d[i] << 24) | (d[i + n] << 16) | (d[i + 2 * n] << 8) | d[i + 3 * n]) >>> 0; return out; }
  ints(n) { return Array.from(this.words(n), (v) => (v >>> 1) ^ -(v & 1)); }
  floats(n) { const w = this.words(n).map((v) => ((v >>> 1) | (v << 31)) >>> 0); return Array.from(new Float32Array(w.buffer)); }
  refs(n) { let a = 0; return this.ints(n).map((v) => (a += v)); }
}
const zip = (...lists) => lists[0].map((_, i) => lists.map((l) => l[i]));
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
function squareRotation(id) { // the 24 right-angle rotations have a number instead of a matrix
  const x = AXES[Math.floor((id - 1) / 6)], y = AXES[(id - 1) % 6]; if (!x || !y) throw broken();
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
function values(r, type, n) {
  const each = (f) => Array.from({ length: n }, f);
  switch (type) {
    case 0x01: return each(() => r.str());
    case 0x02: return Array.from(r.raw(n), Boolean);
    case 0x04: return r.floats(n);
    case 0x0c: case 0x0e: return zip(r.floats(n), r.floats(n), r.floats(n));
    case 0x10: { const rot = each(() => { const id = r.u8(); return id ? squareRotation(id) : Array.from({ length: 9 }, () => r.f32()); }); return zip(zip(r.floats(n), r.floats(n), r.floats(n)), rot); }
    case 0x12: return Array.from(r.words(n));
    case 0x13: return r.refs(n);
    case 0x1a: return zip(...[0, 1, 2].map(() => Array.from(r.raw(n), (v) => v / 255)));
    case 0x22: { const kinds = r.ints(n), links = Array.from({ length: r.u32() }, () => r.str()); return kinds.map((k) => (k === 1 ? links.shift() ?? "" : "")); }
    default: return null;
  }
}
// Only what the editor can show is read, so unknown properties and newer value types are skipped.
const WANT = new Set(["Name", "Anchored", "CanCollide", "Locked", "CFrame", "Color3uint8", "Material", "Reflectance", "Transparency", "TopSurface", "BottomSurface", "FrontSurface", "BackSurface", "LeftSurface", "RightSurface", "shape", "size", "MeshType", "MeshId", "MeshContent", "TextureId", "TextureContent", "Texture", "Offset", "Scale", "VertexColor", "Face", "StudsPerTileU", "StudsPerTileV", "Brightness", "Color", "Shadows", "Range", "Angle", "Enabled", "size_xml", "riseVelocity_xml", "opacity_xml", "heat_xml", "SecondaryColor", "SparkleColor", "Part0", "Part1", "Part0Internal", "Part1Internal"]);

function parse(bytes) {
  if (!isRbxm(bytes)) throw new Error("this isn't a Roblox model file.");
  const r = new Reader(bytes), types = new Map(), all = new Map(); let total = 0; r.p = 32;
  while (r.p < bytes.length) {
    const name = String.fromCharCode(...r.raw(4)), packed = r.u32(), size = r.u32(); r.u32();
    if (name === "END\0") break;
    if ((total += size) > LIMIT) throw new Error("the Roblox file is too large.");
    let d = r.raw(packed || size);
    if (!/^(INST|PROP|PRNT)$/.test(name)) continue;
    if (packed) d = d[0] === 0x28 && d[1] === 0xb5 && d[2] === 0x2f && d[3] === 0xfd ? zstd(d) : lz4(d, size);
    const c = new Reader(d);
    if (name === "INST") { const t = c.u32(), cls = c.str(); c.u8(); const ids = c.refs(c.u32()); types.set(t, ids); for (const id of ids) all.set(id, { id, cls, parent: -1, p: {} }); }
    else if (name === "PROP") { const ids = types.get(c.u32()), prop = c.str(); if (!ids) throw broken(); if (WANT.has(prop)) values(c, c.u8(), ids.length)?.forEach((v, i) => (all.get(ids[i]).p[prop] = v)); }
    else { c.u8(); const n = c.u32(), kids = c.refs(n), up = c.refs(n); kids.forEach((k, i) => { const o = all.get(k); if (o) o.parent = up[i]; }); }
  }
  return all;
}

const PARTS = { ...SHAPE, Part: "Normal", SpawnLocation: "Spawn" };
const STAND_IN = new Set(["MeshPart", "UnionOperation", "NegateOperation", "IntersectOperation", "PartOperation", "SkateboardPlatform", "FlagStand"]);
const WELDS = new Set(["Weld", "ManualWeld", "Snap", "WeldConstraint"]);

/** Returns the same shape as deserialize() in serialize.js, plus `blocks`: parts shown as plain blocks. */
export function readRbxm(bytes) {
  try { return build(parse(bytes)); } catch (e) { throw e.constructor === Error ? e : broken(); }
}
function build(all) {
  const out = { items: [], materials: 0, meshes: 0, blocks: 0 }, made = new Map();
  const id = (n) => "r" + n, isPart = (o) => PARTS[o.cls] || STAND_IN.has(o.cls), asset = (l) => l || "";
  // Parts can hold other parts in Roblox but not here, so those move up to the nearest model or folder.
  const isGroup = (o) => ["Model", "Folder", "Tool", "Accessory", "WorldModel", "Actor"].includes(o.cls);
  const home = (o) => { const seen = new Set(); for (let u = all.get(o.parent); u && !seen.has(u); u = all.get(u.parent)) { if (isGroup(u)) return id(u.id); seen.add(u); } return null; };
  for (const o of all.values()) {
    const p = o.p, base = { id: id(o.id), name: p.Name || o.cls, parent: home(o) };
    if (isGroup(o)) { out.items.push({ ...base, k: "group", type: o.cls === "Folder" ? "Folder" : "Model" }); continue; }
    if (!isPart(o)) continue;
    if (!p.CFrame || !p.size) throw broken();
    if (!MAT[p.Material]) out.materials++;
    if (STAND_IN.has(o.cls)) out.blocks++;
    const surfaces = {}; for (const f of ["Top", "Bottom", "Front", "Back", "Left", "Right"]) { const s = SURF[p[f + "Surface"]]; if (s && s !== "Smooth") surfaces[f] = s; }
    const part = { ...base, k: "part", shape: o.cls === "Part" ? PART_SHAPE[p.shape] || "Normal" : PARTS[o.cls] || "Normal", size: p.size, pos: p.CFrame[0], rot: quaternion(p.CFrame[1]), color: hex(...(p.Color3uint8 || [0.64, 0.64, 0.65])), material: MAT[p.Material] || "Plastic", anchored: !!p.Anchored, canCollide: p.CanCollide !== false, locked: !!p.Locked, reflectance: p.Reflectance, transparency: p.Transparency, surfaces, mesh: null, decals: [], lights: {}, fx: {} };
    made.set(o.id, part); out.items.push(part);
  }
  for (const o of all.values()) {
    const p = o.p;
    if (WELDS.has(o.cls)) { const a = made.get(p.Part0 ?? p.Part0Internal), b = made.get(p.Part1 ?? p.Part1Internal); if (a && b && a !== b) out.items.push({ k: "weld", a: a.id, b: b.id }); continue; }
    const part = made.get(o.parent); if (!part) continue;
    const color = hex(...(p.Color || [1, 1, 1]));
    if (/^(Special|Block|Cylinder)Mesh$/.test(o.cls)) {
      const link = asset(p.MeshContent || p.MeshId); if (link && !/^https?:/i.test(link)) out.meshes++;
      part.mesh = { type: o.cls === "SpecialMesh" ? MESH[p.MeshType] || "Block" : o.cls.slice(0, -4), meshLink: link, textureLink: asset(p.TextureContent || p.TextureId), offset: p.Offset, scale: p.Scale, tint: hex(...(p.VertexColor || [1, 1, 1])) };
    } else if (o.cls === "Decal" || o.cls === "Texture") part.decals.push({ kind: o.cls, link: asset(p.TextureContent || p.Texture), transparency: p.Transparency, face: FACE[p.Face], studs: [p.StudsPerTileU, p.StudsPerTileV] });
    else if (p.Enabled === false) continue; // the editor has no "switched off" lights or effects
    else if (/^(Point|Spot|Surface)Light$/.test(o.cls)) part.lights[o.cls] = { brightness: p.Brightness, color, shadows: !!p.Shadows, range: p.Range, angle: p.Angle, face: FACE[p.Face] };
    else if (o.cls === "Smoke") part.fx.Smoke = { color, size: p.size_xml, velocity: p.riseVelocity_xml, opacity: p.opacity_xml };
    else if (o.cls === "Fire") part.fx.Fire = { color, secondary: hex(...(p.SecondaryColor || [1, 1, 1])), heat: p.heat_xml, size: p.size_xml };
    else if (o.cls === "Sparkles") part.fx.Sparkles = { color: hex(...(p.SparkleColor || [1, 1, 1])) };
  }
  return out;
}
