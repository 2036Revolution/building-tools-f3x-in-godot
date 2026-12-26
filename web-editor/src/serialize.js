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
