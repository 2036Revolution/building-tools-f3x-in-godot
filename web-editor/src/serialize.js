// F3X's own export format: a port of SerializeModel in Libraries/SerializationV3 of "F3X Tool.rbxm".
// It has no field for welds and no type for SpawnLocation, so, as in F3X, those are left out.
const TYPES = { Part: 0, WedgePart: 1, CornerWedgePart: 2, VehicleSeat: 3, Seat: 4, TrussPart: 5, SpecialMesh: 6, Texture: 7, Decal: 8, PointLight: 9, SpotLight: 10, SurfaceLight: 11, Smoke: 12, Fire: 13, Sparkles: 14, Model: 15, Folder: 18 };
const NAMES = { Part: "Part", WedgePart: "Wedge", CornerWedgePart: "CornerWedge", VehicleSeat: "VehicleSeat", Seat: "Seat", TrussPart: "Truss", Model: "Model", Folder: "Folder" };
const CLASS = { Normal: "Part", Ball: "Part", Cylinder: "Part", Wedge: "WedgePart", Corner: "CornerWedgePart", Truss: "TrussPart", Seat: "Seat", "Vehicle Seat": "VehicleSeat" };
// Roblox enum values.
const PART_TYPE = { Ball: 0, Normal: 1, Cylinder: 2 };
const NORMAL_ID = { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 };
const SURFACE = { Smooth: 0, Glue: 1, Weld: 2, Studs: 3, Inlet: 4, Universal: 5, Hinge: 6, Motor: 7 };
const MESH_TYPE = { Head: 0, Wedge: 2, Sphere: 3, Cylinder: 4, File: 5, Block: 6 };
export const MATERIAL = { Plastic: 256, "Smooth Plastic": 272, Neon: 288, Wood: 512, "Wood Planks": 528, Marble: 784, Slate: 800, Concrete: 816, Granite: 832, Brick: 848, Pebble: 864, Cobblestone: 880, "Corroded Metal": 1040, "Diamond Plate": 1056, Foil: 1072, Metal: 1088, Grass: 1280, Sand: 1296, Fabric: 1312, Ice: 1536, Glass: 1568, Forcefield: 1584 };

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const bit = (v) => (v ? 1 : 0);
function rotation([x, y, z, w]) { // quaternion to the nine CFrame:components() rotation numbers
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}

/** `items`: groups and parts from the editor. Returns { json, count, spawns, links } — what was left out or won't load in Roblox. */
export function serialize(items) {
  const rows = [], index = new Map(), out = { spawns: 0, links: 0 };
  const push = (type, parent, name, ...rest) => rows.push([TYPES[type], parent, name === NAMES[type] ? "" : name, ...rest]);
  // Roblox only loads its own assets; the editor's decal store is named by Roblox asset ID.
  const asset = (link) => {
    if (!link) return "";
    const id = /\/roblox-asset-storage\/main\/decals\/(\d+)\.png$/.exec(link)?.[1];
    if (id) return "rbxassetid://" + id;
    out.links++; return link;
  };
  const kept = items.filter((i) => { if (i.k === "group") return true; if (i.k !== "part") return false; if (CLASS[i.shape]) return true; out.spawns++; return false; });
  kept.forEach((i, n) => index.set(i.id, n + 1)); // Lua counts from 1; 0 means "no parent"
  const up = (i) => index.get(i.parent) ?? 0;
  for (const i of kept) {
    if (i.k === "group") { i.type === "Folder" ? push("Folder", up(i), i.name) : push("Model", up(i), i.name, 0); continue; }
    const cls = CLASS[i.shape], faces = ["Top", "Bottom", "Front", "Back", "Left", "Right"].map((f) => SURFACE[i.surfaces[f] || "Smooth"]);
    const own = { Part: [PART_TYPE[i.shape]], VehicleSeat: [25, 10, 1], TrussPart: [0] }[cls] || [];
    push(cls, up(i), i.name, ...i.size, ...i.pos, ...rotation(i.rot), ...rgb(i.color), MATERIAL[i.material], bit(i.anchored), bit(i.canCollide), i.reflectance, i.transparency, ...faces, ...own);
  }
  for (const i of kept) {
    if (i.k !== "part") continue;
    const at = index.get(i.id), m = i.mesh;
    if (m) push("SpecialMesh", at, "", MESH_TYPE[m.type], asset(m.meshLink), asset(m.textureLink), ...m.offset, ...m.scale, ...rgb(m.tint));
    for (const d of i.decals) push(d.kind, at, "", asset(d.link), d.transparency, NORMAL_ID[d.face], ...(d.kind === "Texture" ? d.studs : []));
    for (const [t, l] of Object.entries(i.lights)) push(t, at, "", l.brightness, ...rgb(l.color), 1, bit(l.shadows), l.range, ...(t === "PointLight" ? [] : [l.angle, NORMAL_ID[l.face]]));
    const { Smoke: s, Fire: f, Sparkles: k } = i.fx;
    if (s) push("Smoke", at, "", 1, ...rgb(s.color), s.size, s.velocity, s.opacity);
    if (f) push("Fire", at, "", 1, ...rgb(f.color), ...rgb(f.secondary), f.heat, f.size);
    if (k) push("Sparkles", at, "", 1, ...rgb(k.color));
  }
  return { json: JSON.stringify({ Version: 3, Items: rows }), count: rows.length, ...out };
}

/* ---------- importing: InflateBuildData in the same module, giving the editor's own items ---------- */
const flip = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const TYPE = flip(TYPES);
export const FACE = flip(NORMAL_ID), SURF = flip(SURFACE), MESH = flip(MESH_TYPE), MAT = flip(MATERIAL);
export const SHAPE = { WedgePart: "Wedge", CornerWedgePart: "Corner", VehicleSeat: "Vehicle Seat", Seat: "Seat", TrussPart: "Truss" };
export const PART_SHAPE = { 0: "Ball", 1: "Normal", 2: "Cylinder", 3: "Wedge", 4: "Corner" };
export const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, +v || 0)) * 255).toString(16).padStart(2, "0")).join("");
export function quaternion([a, b, c, d, e, f, g, h, i]) { // rotation numbers back to x, y, z, w
  const t = a + e + i;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); return [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); return [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); return [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  const s = 2 * Math.sqrt(1 + i - a - e); return [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
}

/** Returns { items, materials, meshes }: the build, and how many materials and meshes couldn't be brought in. */
export function deserialize(data) {
  if (data?.Version !== 3 || !Array.isArray(data.Items)) throw new Error("this isn't an F3X build this editor can read.");
  const out = { items: [], materials: 0, meshes: 0 }, made = new Map();
  const id = (n) => (n ? "i" + n : null);
  data.Items.forEach((d, n) => {
    const cls = TYPE[d?.[0]], base = { id: id(n + 1), name: d?.[2] || NAMES[cls], parent: id(d?.[1]) };
    if (cls === "Model" || cls === "Folder") out.items.push({ ...base, k: "group", type: cls });
    else if (d?.[0] <= 5) {
      if (!MAT[d[21]]) out.materials++;
      const surfaces = {}; ["Top", "Bottom", "Front", "Back", "Left", "Right"].forEach((f, i) => { const s = SURF[d[26 + i]]; if (s && s !== "Smooth") surfaces[f] = s; });
      const p = { ...base, k: "part", shape: SHAPE[cls] || PART_SHAPE[d[32]] || "Normal", size: d.slice(3, 6), pos: d.slice(6, 9), rot: quaternion(d.slice(9, 18)), color: hex(...d.slice(18, 21)), material: MAT[d[21]] || "Plastic", anchored: d[22] === 1, canCollide: d[23] === 1, reflectance: d[24], transparency: d[25], surfaces, mesh: null, decals: [], lights: {}, fx: {} };
      made.set(n + 1, p); out.items.push(p);
    }
  });
  for (const d of data.Items) {
    const p = made.get(d?.[1]), cls = TYPE[d?.[0]]; if (!p) continue;
    if (cls === "SpecialMesh") {
      if (d[4] && !/^https?:/i.test(d[4])) out.meshes++; // the editor can't download Roblox meshes
      p.mesh = { type: MESH[d[3]] || "Block", meshLink: d[4], textureLink: d[5], offset: d.slice(6, 9), scale: d.slice(9, 12), tint: hex(...d.slice(12, 15)) };
    } else if (cls === "Decal" || cls === "Texture") p.decals.push({ kind: cls, link: d[3], transparency: d[4], face: FACE[d[5]], studs: d.slice(6, 8) });
    else if (/Light$/.test(cls)) p.lights[cls] = { brightness: d[3], color: hex(...d.slice(4, 7)), shadows: d[8] === 1, range: d[9], angle: d[10], face: FACE[d[11]] };
    else if (cls === "Smoke") p.fx.Smoke = { color: hex(...d.slice(4, 7)), size: d[7], velocity: d[8], opacity: d[9] };
    else if (cls === "Fire") p.fx.Fire = { color: hex(...d.slice(4, 7)), secondary: hex(...d.slice(7, 10)), heat: d[10], size: d[11] };
    else if (cls === "Sparkles") p.fx.Sparkles = { color: hex(...d.slice(4, 7)) };
  }
  return out;
}
