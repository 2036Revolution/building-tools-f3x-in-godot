// Pictures and meshes can come from direct links or Roblox asset IDs.
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";

const assetUrl = (id) => `https://assetdelivery.roblox.com/v1/asset/?id=${encodeURIComponent(id)}`;
const robloxId = (value) => /^rbxassetid:\/\/(\d+)$/i.exec(String(value).trim())?.[1];

// Turn pasted IDs and Roblox asset URLs into a resolvable Roblox asset reference.
export function toLink(text, kind) {
  let t = String(text).trim();
  if (!t) return "";
  const id = /^\d+$/.exec(t)?.[0] || /(?:rbxassetid:\/\/|[?&]id=|roblox\.com\/(?:library|catalog|asset|store\/asset)\/)(\d+)/i.exec(t)?.[1];
  if (id && (!/^https?:/i.test(t) || /roblox\.com|rbxcdn/i.test(t))) return `rbxassetid://${id}`;
  if (!/^https?:\/\//i.test(t)) { if (/^[\w-]+(\.[\w-]+)+\//.test(t)) t = "https://" + t; else return null; }
  try {
    const u = new URL(t);
    u.protocol = "https:";
    if (u.hostname === "github.com") {
      const m = /^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(u.pathname);
      if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}`;
    }
    if (/(^|\.)dropbox\.com$/.test(u.hostname)) { u.hostname = "dl.dropboxusercontent.com"; u.searchParams.delete("dl"); }
    return u.href;
  } catch { return null; }
}

const why = (e) => (e instanceof TypeError ? "that site is unreachable or doesn't let other sites load its files. Try a raw GitHub link." : e.message);

const images = new Map();
async function robloxThumbnail(id) {
  const response = await fetch(`https://thumbnails.roblox.com/v1/assets?assetIds=${encodeURIComponent(id)}&returnPolicy=PlaceHolder&size=420x420&format=Png&isCircular=false`, { mode: "cors", credentials: "omit" });
  if (!response.ok) throw new Error(`Roblox couldn't provide a thumbnail for asset ${id} (${response.status}).`);
  const data = await response.json(), url = data.data?.[0]?.imageUrl;
  if (!url) throw new Error(`Roblox has no available image for asset ${id}.`);
  return url;
}
async function resolveRobloxImage(id, seen = new Set()) {
  if (seen.has(id)) throw new Error("The Roblox decal contains a circular texture reference.");
  seen.add(id);
  let response;
  try { response = await fetch(assetUrl(id), { mode: "cors", credentials: "omit" }); }
  catch { return robloxThumbnail(id); }
  if (!response.ok) return robloxThumbnail(id);
  const blob = await response.blob(), type = blob.type || "application/octet-stream";
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const signature = (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71)
    || (bytes[0] === 255 && bytes[1] === 216)
    || (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70)
    || (bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80);
  if (type.startsWith("image/") || signature) return URL.createObjectURL(blob);
  const text = await blob.text();
  const textureId = /(?:rbxassetid:\/\/|[?&]id=|roblox\.com\/asset\/\?id=)(\d+)/i.exec(text)?.[1];
  if (textureId && textureId !== id) return resolveRobloxImage(textureId, seen);
  return robloxThumbnail(id);
}
export function loadImage(url) {
  if (!images.has(url)) {
    images.set(url, (async () => {
      const id = robloxId(url), src = id ? await resolveRobloxImage(id) : url;
      return new Promise((ok, bad) => {
        const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
        im.onload = () => ok(im);
        im.onerror = () => { if (src.startsWith("blob:")) URL.revokeObjectURL(src); bad(new Error("Couldn't load that image: the link isn't an image, or that site doesn't let other sites load its files.")); };
        im.src = src;
      });
    })().catch((e) => { images.delete(url); throw e; }));
  }
  return images.get(url);
}

const meshes = new Map();
export function loadMesh(url, scene) {
  if (!meshes.has(url)) meshes.set(url, fetchMesh(url, scene).catch((e) => { meshes.delete(url); throw new Error("Couldn't load that mesh: " + why(e)); }));
  return meshes.get(url);
}

async function fetchMesh(url, scene) {
  const id = robloxId(url), r = await fetch(id ? assetUrl(id) : url, { mode: "cors", credentials: "omit" });
  if (!r.ok) throw new Error(`the link answered with error ${r.status}.`);
  const buf = await r.arrayBuffer(), bytes = new Uint8Array(buf);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 600));
  if (/^version \d/.test(head)) return parseRobloxMesh(buf, head);
  if (/^\s*<(!doctype|html)/i.test(head)) throw new Error("the link opens a web page, not a file. Use the direct download link.");
  const named = /\.(glb|gltf|obj|stl)(?:$|[?#])/i.exec(url)?.[1].toLowerCase();
  const ext = head.startsWith("glTF") ? "glb" : /^\s*\{/.test(head) ? "gltf" : named
    || (/^solid\s/.test(head) || (buf.byteLength > 84 && 84 + 50 * new DataView(buf).getUint32(80, true) === buf.byteLength) ? "stl" : /^(#|v |o |g |mtllib|usemtl)/m.test(head) ? "obj" : null);
  if (!ext) throw new Error("the file type isn't supported. Use .glb, .gltf, .obj, .stl or a Roblox .mesh file.");
  if (ext === "obj") await import("@babylonjs/loaders/OBJ/objFileLoader.js");
  else if (ext === "stl") await import("@babylonjs/loaders/STL/stlFileLoader.js");
  else { await import("@babylonjs/loaders/glTF/2.0/index.js"); }
  // A .gltf can point at files beside it, so it loads by link; the others are complete in one file.
  const box = await LoadAssetContainerAsync(ext === "gltf" ? url : new File([buf], "mesh." + ext), scene, { pluginExtension: "." + ext });
  try {
    const parts = box.meshes.filter((m) => m.getTotalVertices?.() > 0 && m.getIndices()?.length);
    if (!parts.length) throw new Error("the file has no shapes in it.");
    let all = null, texture = null;
    for (const m of parts) {
      m.computeWorldMatrix(true);
      const d = VertexData.ExtractFromMesh(m, true, true), n = d.positions.length / 3;
      d.transform(m.getWorldMatrix());
      const out = new VertexData();
      out.positions = Float32Array.from(d.positions); out.indices = Array.from(d.indices);
      out.normals = d.normals ? Float32Array.from(d.normals) : new Float32Array(n * 3);
      if (!d.normals) VertexData.ComputeNormals(out.positions, out.indices, out.normals, { useRightHandedSystem: true });
      out.uvs = d.uvs ? Float32Array.from(d.uvs) : new Float32Array(n * 2);
      if (all) all.merge(out); else all = out;
      const t = m.material?.albedoTexture || m.material?.diffuseTexture;
      if (!texture && t) { texture = t; box.textures.splice(box.textures.indexOf(t), 1); scene.addTexture?.(t); }
    }
    return finish(all, texture);
  } finally { box.dispose(); }
}

function finish(data, texture = null) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < data.positions.length; i++) { const v = data.positions[i], a = i % 3; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  return { data, texture, size: hi.map((v, i) => v - lo[i]) };
}

function parseRobloxMesh(buf, head) {
  const ver = parseFloat(head.slice(8, 12)), d = new VertexData(), v = new DataView(buf);
  if (ver < 2) {
    const text = new TextDecoder().decode(buf), n = text.match(/\[[^\]]*\]/g).map((s) => s.slice(1, -1).split(",").map(Number));
    const count = n.length / 3, k = ver < 1.01 ? 0.5 : 1;
    d.positions = new Float32Array(count * 3); d.normals = new Float32Array(count * 3); d.uvs = new Float32Array(count * 2); d.indices = [];
    for (let i = 0; i < count; i++) { d.positions.set(n[i * 3].map((x) => x * k), i * 3); d.normals.set(n[i * 3 + 1], i * 3); d.uvs.set(n[i * 3 + 2].slice(0, 2), i * 2); d.indices.push(i); }
    return finish(d);
  }
  if (ver >= 6) throw new Error(`this is a newer Roblox mesh (version ${head.slice(8, 12)}), which can't be read yet. Export it as .obj or .glb.`);
  const o = 13, hs = v.getUint16(o, true); let vs = 40, nv, nf, lods = 0, bones = 0;
  if (ver < 4) {
    vs = v.getUint8(o + 2);
    if (ver >= 3) { lods = v.getUint16(o + 6, true); nv = v.getUint32(o + 8, true); nf = v.getUint32(o + 12, true); }
    else { nv = v.getUint32(o + 4, true); nf = v.getUint32(o + 8, true); }
  } else { nv = v.getUint32(o + 4, true); nf = v.getUint32(o + 8, true); lods = v.getUint16(o + 12, true); bones = v.getUint16(o + 14, true); }
  d.positions = new Float32Array(nv * 3); d.normals = new Float32Array(nv * 3); d.uvs = new Float32Array(nv * 2);
  let at = o + hs;
  for (let i = 0; i < nv; i++, at += vs) {
    for (let a = 0; a < 3; a++) { d.positions[i * 3 + a] = v.getFloat32(at + a * 4, true); d.normals[i * 3 + a] = v.getFloat32(at + 12 + a * 4, true); }
    d.uvs[i * 2] = v.getFloat32(at + 24, true); d.uvs[i * 2 + 1] = 1 - v.getFloat32(at + 28, true);
  }
  if (bones) at += nv * 8;
  const faces = at; at += nf * 12;
  if (lods > 1) { const first = v.getUint32(at + 4, true); if (first > 0 && first < nf) nf = first; }
  d.indices = []; for (let i = 0; i < nf * 3; i++) d.indices.push(v.getUint32(faces + i * 4, true));
  return finish(d);
}
