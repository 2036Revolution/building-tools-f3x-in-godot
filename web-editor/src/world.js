// The 3D side: turns plain part data into meshes, materials, lights, effects and physics bodies.
import HavokPhysics from "@babylonjs/havok";
import {
  Color3, Color4, CreateBox, CreateLineSystem, CreatePlane, CreateSphere, DirectionalLight, DynamicTexture, Engine, GlowLayer,
  HavokPlugin, HemisphericLight, Matrix, Mesh, ParticleSystem, PhysicsBody, PhysicsConstraint, PhysicsConstraintType,
  PhysicsMotionType, PhysicsShapeBox, PhysicsShapeConvexHull, PhysicsShapeCylinder, PhysicsShapeSphere, PointLight, Quaternion,
  Scene, ShadowGenerator, SpotLight, StandardMaterial, TargetCamera, Texture, Vector3, VertexData,
} from "@babylonjs/core";
import { loadImage, loadMesh } from "./links.js";
import { notify } from "./gui.js";

export const V = (a) => new Vector3(a[0], a[1], a[2]);
export const Q = (a) => new Quaternion(a[0], a[1], a[2], a[3]);
export const FACES = { Right: [1, 0, 0], Left: [-1, 0, 0], Top: [0, 1, 0], Bottom: [0, -1, 0], Back: [0, 0, 1], Front: [0, 0, -1] };
const col = (h) => Color3.FromHexString(h);
const coarse = matchMedia("(pointer: coarse)").matches;

export const canvas = document.getElementById("renderCanvas");
export const engine = new Engine(canvas, true, { stencil: true, antialias: true, powerPreference: "high-performance" }, false);
engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio || 1, 2)); // 3x phone screens would draw over twice the pixels for no visible gain
export const scene = new Scene(engine);
scene.useRightHandedSystem = true; // Roblox and glTF both use this
scene.clearColor = new Color4(0.62, 0.76, 0.93, 1);
scene.skipPointerMovePicking = true;
scene.detachControl();

/* ---------- camera ---------- */
export const camera = new TargetCamera("camera", new Vector3(12, 10, 18), scene);
camera.fov = (70 * Math.PI) / 180; camera.minZ = 0.1; camera.maxZ = 4000;
export const view = { target: new Vector3(0, 1.5, 0), yaw: 0.62, pitch: 0.42, dist: 20 };
export function placeCamera() {
  view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch)); view.dist = Math.max(1, Math.min(900, view.dist));
  const c = Math.cos(view.pitch);
  camera.position.copyFrom(view.target).addInPlaceFromFloats(view.dist * c * Math.sin(view.yaw), view.dist * Math.sin(view.pitch), view.dist * c * Math.cos(view.yaw));
  camera.setTarget(view.target); camera.computeWorldMatrix(true);
}
export const orbit = (dx, dy) => { view.yaw -= dx * 0.006; view.pitch += dy * 0.006; placeCamera(); };
// Roblox Studio's right-drag: turn on the spot, keeping the camera where it is.
export function look(dx, dy) {
  const at = camera.position.clone();
  view.yaw -= dx * 0.005; view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch + dy * 0.005));
  const c = Math.cos(view.pitch);
  view.target.copyFrom(at).subtractInPlace(new Vector3(c * Math.sin(view.yaw), Math.sin(view.pitch), c * Math.cos(view.yaw)).scale(view.dist)); placeCamera();
updateDaylight();
}
// Roblox Studio's scroll: fly toward whatever is under the pointer.
export function dolly(x, y, studs) { view.target.addInPlace(rayAt(x, y).direction.scale(studs)); placeCamera(); }
export function pan(dx, dy) {
  const k = (2 * Math.tan(camera.fov / 2) * view.dist) / canvas.clientHeight, m = camera.getWorldMatrix();
  view.target.addInPlace(Vector3.TransformNormal(new Vector3(1, 0, 0), m).scale(-dx * k)).addInPlace(Vector3.TransformNormal(new Vector3(0, 1, 0), m).scale(dy * k));
  placeCamera();
}
export const zoom = (f) => { view.dist *= f; placeCamera(); };
export function project(p) {
  const vm = camera.getViewMatrix(), s = Vector3.TransformCoordinates(p, vm), H = canvas.clientHeight, W = canvas.clientWidth;
  const depth = -s.z, f = H / 2 / Math.tan(camera.fov / 2), d = Math.abs(depth) < 1e-3 ? 1e-3 : depth;
  return { x: W / 2 + (s.x * f) / d, y: H / 2 - (s.y * f) / d, depth, ppu: f / Math.abs(d) };
}
export const rayAt = (x, y) => scene.createPickingRay(x, y, Matrix.IdentityReadOnly, camera);
export function pick(x, y, skip) {
  const r = scene.pick(x, y, (m) => m.isPickable && m.isEnabled() && !(skip && skip.has(m.metadata?.id)), false, camera);
  if (!r?.hit) return null;
  const n = r.getNormal(true, false) || Vector3.Up();
  if (Vector3.Dot(n, rayAt(x, y).direction) > 0) n.scaleInPlace(-1);
  return { id: r.pickedMesh.metadata?.id ?? null, point: r.pickedPoint, normal: n, distance: r.distance };
}

/* ---------- sky, sun, ground ---------- */
const paint = (name, w, h, fn, opts = true) => { const t = new DynamicTexture(name, { width: w, height: h }, scene, opts); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; fn(t.getContext(), w, h); t.update(); return t; };
const sky = (mode, flip) => {
  const t = paint("sky", 64, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3f7fd0"); g.addColorStop(0.42, "#a9cdf0"); g.addColorStop(0.5, "#dcebf8"); g.addColorStop(0.54, "#8f9aa5"); g.addColorStop(1, "#5a636c");
    if (flip) { c.translate(0, h); c.scale(1, -1); } c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  t.coordinatesMode = mode; return t;
};
const mirrors = new Map();
const mirror = (level) => { const k = Math.round(level * 20) / 20; if (!mirrors.has(k)) mirrors.set(k, Object.assign(sky(Texture.EQUIRECTANGULAR_MODE), { level: k * 0.8 })); return mirrors.get(k); };
const dome = CreateSphere("sky", { diameter: 3000, segments: 16, sideOrientation: Mesh.DOUBLESIDE }, scene);
const skyMaterial = new StandardMaterial("sky", scene), defaultSkyTexture = sky(Texture.EXPLICIT_MODE, true);
skyMaterial.disableLighting = true; skyMaterial.emissiveTexture = defaultSkyTexture; skyMaterial.diffuseColor = skyMaterial.specularColor = Color3.Black(); skyMaterial.fogEnabled = false;
dome.material = skyMaterial; dome.isPickable = false; dome.infiniteDistance = true;
const skyFaces = {
  Right: [[1,0,0],[0,Math.PI/2,0]], Left: [[-1,0,0],[0,-Math.PI/2,0]],
  Top: [[0,1,0],[-Math.PI/2,0,0]], Bottom: [[0,-1,0],[Math.PI/2,0,0]],
  Front: [[0,0,-1],[0,Math.PI,0]], Back: [[0,0,1],[0,0,0]],
};
const skyPlanes = new Map();
for (const [face,[direction,rotation]] of Object.entries(skyFaces)) {
  const plane=CreatePlane("sky "+face,{size:3000,sideOrientation:Mesh.DOUBLESIDE},scene), material=new StandardMaterial("sky material "+face,scene);
  plane.rotation.set(...rotation); plane.isPickable=false; plane.setEnabled(false);
  material.disableLighting=true; material.backFaceCulling=false; material.diffuseColor=Color3.Black(); material.specularColor=Color3.Black(); plane.material=material;
  skyPlanes.set(face,{plane,material,texture:null,direction:V(direction)});
}
scene.onBeforeRenderObservable.add(()=>{for(const entry of skyPlanes.values())entry.plane.position.copyFrom(camera.position).addInPlace(entry.direction.scale(1450));});
let daytime=14,cycleEnabled=false,cycleSpeed=0.08;
function updateDaylight(){
  const h=((daytime%24)+24)%24, altitude=Math.sin((h-6)*Math.PI/12), daylight=Math.max(0,altitude), az=(h-6)*Math.PI/12;
  sun.direction=new Vector3(-Math.cos(az)*0.65,-Math.max(0.08,daylight),-Math.sin(az)*0.65).normalize();
  sun.position.copyFrom(sun.direction).scaleInPlace(-180); sun.intensity=0.04+daylight*0.78; hemi.intensity=0.12+daylight*0.62;
  const c=Color3.Lerp(new Color3(0.035,0.055,0.11),new Color3(0.62,0.76,0.93),Math.max(0.12,daylight)); scene.clearColor=new Color4(c.r,c.g,c.b,1);
  const ctx=defaultSkyTexture.getContext(),g=ctx.createLinearGradient(0,0,0,256),night=h<5.5||h>19.5,twilight=Math.abs(h-6)<2||Math.abs(h-18)<2;
  g.addColorStop(0,night?"#071326":twilight?"#b87865":"#3f7fd0");g.addColorStop(.42,night?"#182b48":twilight?"#e5a27e":"#a9cdf0");g.addColorStop(.5,night?"#34465b":"#dcebf8");g.addColorStop(.54,"#8f9aa5");g.addColorStop(1,"#5a636c");
  ctx.clearRect(0,0,64,256);ctx.fillStyle=g;ctx.fillRect(0,0,64,256);defaultSkyTexture.update();
}
export function setDaytime(hour){daytime=Math.max(0,Math.min(24,Number(hour)||0));updateDaylight();}
export function setDayCycle(enabled,speed=cycleSpeed){cycleEnabled=!!enabled;cycleSpeed=Math.max(.001,Math.min(1,Number(speed)||.08));}
export function advanceEnvironment(dt){if(cycleEnabled){daytime=(daytime+dt*cycleSpeed)%24;updateDaylight();}}
export function setSkyboxFace(face,url){
  const e=skyPlanes.get(face);if(!e)return Promise.reject(new Error("Unknown skybox face."));
  if(!url){e.texture?.dispose();e.texture=null;e.material.emissiveTexture=null;e.plane.setEnabled(false);return Promise.resolve();}
  return new Promise((resolve,reject)=>{const texture=new Texture(url,scene,true,false,Texture.TRILINEAR_SAMPLINGMODE,()=>{e.texture?.dispose();e.texture=texture;e.material.emissiveTexture=texture;e.plane.setEnabled(true);resolve();},(message,error)=>{texture.dispose();reject(new Error(error?.message||message||"Image could not be loaded. Use a direct PNG, JPG or WebP image URL."));});texture.wrapU=Texture.CLAMP_ADDRESSMODE;texture.wrapV=Texture.CLAMP_ADDRESSMODE;});
}
export function resetSkybox(){for(const face of Object.keys(skyFaces))setSkyboxFace(face,"");}
const hemi = new HemisphericLight("ambient", new Vector3(0.2, 1, 0.3), scene);
hemi.intensity = 0.72; hemi.groundColor = new Color3(0.42, 0.43, 0.46); hemi.specular = Color3.Black();
const sun = new DirectionalLight("sun", new Vector3(-0.45, -1, -0.55), scene);
sun.intensity = 0.62; sun.position = new Vector3(67, 150, 82);
sun.shadowMinZ = 1; sun.shadowMaxZ = 420;
const shadows = new ShadowGenerator(coarse ? 1024 : 2048, sun);
shadows.usePercentageCloserFiltering = true; shadows.darkness = 0.35; shadows.bias = 0.0006; shadows.normalBias = 0.02;
export const ground = CreateBox("Baseplate", { width: 256, height: 2, depth: 256 }, scene);
{
  ground.position.y = -1; ground.receiveShadows = true; ground.isVisible = false; ground.isPickable = false;
  const m = new StandardMaterial("ground", scene);
  const t = paint("grid", 256, 256, (c, w) => {
    c.fillStyle = "#8a9096"; c.fillRect(0, 0, w, w);
    c.strokeStyle = "#7f858a"; c.lineWidth = 2; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, w); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); }
    c.strokeStyle = "#5d6266"; c.lineWidth = 5; c.strokeRect(0, 0, w, w);
  });
  t.uScale = t.vScale = 1; t.anisotropicFilteringLevel = 8;
  m.diffuseTexture = t; m.specularColor = Color3.Black(); ground.material = m;
}

/* ---------- geometry ---------- */
// Every shape is built at its real size in studs, so textures, handles and physics never deal with scaling.
const windingRef = (() => { const b = VertexData.CreateBox({ size: 1 }); return triSign(b, 0); })();
function triSign(d, t) {
  const [a, b, c] = [0, 1, 2].map((k) => { const i = d.indices[t * 3 + k] * 3; return new Vector3(d.positions[i], d.positions[i + 1], d.positions[i + 2]); });
  const n = Vector3.Cross(b.subtract(a), c.subtract(a)), i = d.indices[t * 3] * 3;
  return Math.sign(n.x * d.normals[i] + n.y * d.normals[i + 1] + n.z * d.normals[i + 2]) || 1;
}
const orient = (d) => { for (let t = 0; t < d.indices.length / 3; t++) if (triSign(d, t) !== windingRef) { const i = t * 3; [d.indices[i + 1], d.indices[i + 2]] = [d.indices[i + 2], d.indices[i + 1]]; } return d; };
function convex(faces) {
  const d = new VertexData(); d.positions = []; d.normals = []; d.indices = []; d.uvs = [];
  const mid = faces.flat().reduce((a, p) => a.add(V(p)), Vector3.Zero()).scale(1 / faces.flat().length);
  for (const f of faces) {
    const n = Vector3.Cross(V(f[1]).subtract(V(f[0])), V(f[2]).subtract(V(f[0]))).normalize();
    if (Vector3.Dot(n, V(f[0]).subtract(mid)) < 0) n.scaleInPlace(-1);
    const o = d.positions.length / 3;
    for (const p of f) { d.positions.push(...p); d.normals.push(n.x, n.y, n.z); d.uvs.push(0, 0); }
    for (let i = 2; i < f.length; i++) d.indices.push(o, o + i - 1, o + i);
  }
  return orient(d);
}
const box = (sx, sy, sz, at = [0, 0, 0]) => { const d = VertexData.CreateBox({ width: sx, height: sy, depth: sz }); d.transform(Matrix.Translation(...at)); return d; };
function shapeData(shape, [x, y, z]) {
  const [a, b, c] = [x / 2, y / 2, z / 2];
  switch (shape) {
    case "Ball": { const r = Math.min(x, y, z); return VertexData.CreateSphere({ diameter: r, segments: 20 }); }
    case "Sphere": return VertexData.CreateSphere({ diameterX: x, diameterY: y, diameterZ: z, segments: 20 });
    case "Cylinder": { const d = VertexData.CreateCylinder({ height: x, diameter: Math.min(y, z), tessellation: 32 }); d.transform(Matrix.RotationZ(-Math.PI / 2)); return d; }
    case "Head": { const d = VertexData.CreateCapsule({ height: y, radius: Math.min(y, Math.min(x, z)) * 0.499, tessellation: 24, capSubdivisions: 6 }); return d; }
    case "Wedge": return convex([[[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c]], [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]], [[-a, -b, -c], [a, -b, -c], [a, b, c], [-a, b, c]], [[-a, -b, -c], [-a, -b, c], [-a, b, c]], [[a, -b, -c], [a, -b, c], [a, b, c]]]);
    case "Corner": return convex([[[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c]], [[a, -b, -c], [a, -b, c], [a, b, -c]], [[-a, -b, -c], [a, -b, -c], [a, b, -c]], [[-a, -b, c], [a, -b, c], [a, b, -c]], [[-a, -b, -c], [-a, -b, c], [a, b, -c]]]);
    case "Truss": {
      const t = 0.3, all = [];
      for (const px of [-a + t / 2, a - t / 2]) for (const pz of [-c + t / 2, c - t / 2]) all.push(box(t, y, t, [px, 0, pz]));
      const n = Math.max(1, Math.min(60, Math.round(y / 2))), s = y / n;
      for (let i = 0; i < n; i++) {
        const cy = -b + s * (i + 0.5);
        for (const [w, turn, off] of [[x, 0, c], [x, 0, -c], [z, Math.PI / 2, a], [z, Math.PI / 2, -a]]) {
          const len = Math.hypot(w - t, s), d = box(len, 0.18, 0.18);
          d.transform(Matrix.RotationZ((i % 2 ? 1 : -1) * Math.atan2(s, w - t)).multiply(Matrix.RotationY(turn)).multiply(turn ? Matrix.Translation(off - Math.sign(off) * t / 2, cy, 0) : Matrix.Translation(0, cy, off - Math.sign(off) * t / 2)));
          all.push(d);
        }
      }
      const d = all[0]; d.merge(all.slice(1)); return d;
    }
    default: return box(x, y, z);
  }
}
// Lay textures out in studs along whichever axis each triangle faces, the way Roblox does.
function studUV(d, tile) {
  const o = new VertexData(); o.positions = []; o.normals = []; o.uvs = []; o.indices = [];
  for (let t = 0; t < d.indices.length; t += 3) {
    const n = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) n[a] += d.normals[d.indices[t + k] * 3 + a];
    const m = n.map(Math.abs), ax = m[1] >= m[0] && m[1] >= m[2] ? 1 : m[0] >= m[2] ? 0 : 2, s = Math.sign(n[ax]) || 1;
    for (let k = 0; k < 3; k++) {
      const i = d.indices[t + k] * 3, p = d.positions;
      o.positions.push(p[i], p[i + 1], p[i + 2]); o.normals.push(d.normals[i], d.normals[i + 1], d.normals[i + 2]);
      o.uvs.push((ax === 0 ? -s * p[i + 2] : ax === 1 ? p[i] : s * p[i]) / tile, (ax === 1 ? -p[i + 2] : p[i + 1]) / tile); o.indices.push(t + k);
    }
  }
  return o;
}
function faceQuad(face, size, uv = [1, 1], push = 0.01) {
  const n = V(FACES[face]), u = face === "Top" || face === "Bottom" ? new Vector3(0, 0, -1) : Vector3.Up(), r = Vector3.Cross(n.scale(-1), u);
  const s = V(size), dim = (v) => Math.abs(v.x * s.x + v.y * s.y + v.z * s.z), w = dim(r) / 2, hh = dim(u) / 2, c = n.scale(dim(n) / 2 + push);
  const d = new VertexData(); d.positions = []; d.normals = []; d.uvs = []; d.indices = [0, 1, 2, 0, 2, 3];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = c.add(r.scale(x * w)).add(u.scale(y * hh)); d.positions.push(p.x, p.y, p.z); d.normals.push(n.x, n.y, n.z);
    d.uvs.push(((x + 1) / 2) * uv[0], 1 - ((1 - y) / 2) * uv[1]);
  }
  return orient(d);
}

/* ---------- materials ---------- */
// tile: studs one texture covers. shine/power: highlight. env: how much sky it mirrors.
const LOOK = {
  "Smooth Plastic": { shine: 0.12, power: 40 }, Plastic: { tex: "Plastic", tile: 3, shine: 0.14, power: 36 }, Brick: { tex: "Brick", tile: 8 }, Cobblestone: { tex: "Cobblestone", tile: 8 },
  Concrete: { tex: "Concrete", tile: 8 }, "Corroded Metal": { tex: "CorrodedMetal", tile: 8, shine: 0.2, power: 20 }, "Diamond Plate": { tex: "DiamondPlate", tile: 5, shine: 0.6, power: 60, env: 0.12 },
  Fabric: { tex: "Fabric", tile: 5 }, Foil: { tex: "Foil", tile: 6, shine: 0.9, power: 90, env: 0.22 }, Forcefield: { alpha: 0.35, glow: 0.45, shine: 0.6, power: 80 },
  Granite: { tex: "Granite", tile: 8, shine: 0.25, power: 50 }, Grass: { tex: "Grass", tile: 8 }, Ice: { tex: "Ice", tile: 8, shine: 0.7, power: 90, env: 0.12 }, Marble: { tex: "Marble", tile: 8, shine: 0.45, power: 80, env: 0.06 },
  Metal: { tex: "Metal", tile: 6, shine: 0.6, power: 50, env: 0.14 }, Neon: { glow: 1 }, Pebble: { tex: "Pebble", tile: 8 }, Sand: { tex: "Sand", tile: 8 }, Slate: { tex: "Slate", tile: 8 }, Wood: { tex: "Wood", tile: 8 },
  "Wood Planks": { tex: "WoodPlanks", tile: 8 }, Glass: { tex: "Glass", tile: 8, alpha: 0.45, shine: 0.9, power: 120, env: 0.18 },
};
export const MATERIALS = Object.keys(LOOK).sort();
let texIndex = {};
export const texturesReady = fetch("./materials/index.json").then((r) => (r.ok ? r.json() : {})).then((j) => (texIndex = j)).catch(() => {});
const texCache = new Map();
function fileTex(file) {
  if (!texCache.has(file)) { const t = new Texture(`./materials/${file}.webp`, scene); t.anisotropicFilteringLevel = 4; texCache.set(file, t); }
  return texCache.get(file);
}
// Brick mortar, rust and the like keep their own color when a part is painted, so those are mixed once per color.
function mixedTex(name, color) {
  const key = name + color;
  if (!texCache.has(key)) {
    const t = new DynamicTexture(key, { width: 512, height: 512 }, scene, true); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; texCache.set(key, t);
    const c = t.getContext(); c.fillStyle = color; c.fillRect(0, 0, 512, 512); t.update();
    Promise.all([loadImage(`./materials/${name}_color.webp`), loadImage(`./materials/${name}_keep.webp`)]).then(([a, b]) => {
      c.globalCompositeOperation = "source-over"; c.drawImage(a, 0, 0); c.globalCompositeOperation = "multiply"; c.fillRect(0, 0, 512, 512);
      c.globalCompositeOperation = "source-over"; c.drawImage(b, 0, 0); t.update();
    }).catch(() => {});
  }
  return texCache.get(key);
}
const mats = new Map();
let glow = null;
function useMaterial(p, override) {
  const o = { material: p.material, color: p.color, t: p.transparency, r: p.reflectance, ...override }, key = JSON.stringify(o) + (texIndex.Brick ? 1 : 0);
  let e = mats.get(key);
  if (!e) {
    const k = LOOK[o.material] || LOOK["Smooth Plastic"], info = texIndex[k.tex] || {}, m = new StandardMaterial(key, scene), c = col(o.color);
    m.diffuseColor = c; m.specularColor = Color3.White().scale(k.shine ?? 0.05); m.specularPower = k.power ?? 24; m.maxSimultaneousLights = 6;
    if (info.keep) { m.diffuseTexture = mixedTex(k.tex, o.color); m.diffuseColor = Color3.White(); }
    else if (info.color && k.tex !== "Glass") m.diffuseTexture = fileTex(k.tex + "_color");
    if (info.normal) { m.bumpTexture = fileTex(k.tex + "_normal"); }
    if (k.glow) { m.emissiveColor = c.scale(k.glow); if (k.glow === 1) { m.disableLighting = true; m.diffuseColor = Color3.Black(); if (!glow && !coarse) { glow = new GlowLayer("glow", scene, { mainTextureRatio: 0.25, blurKernelSize: 32 }); glow.intensity = 0.28; } } }
    const env = Math.min(1, (k.env || 0) + o.r);
    if (env > 0) { m.reflectionTexture = mirror(env); m.diffuseColor = m.diffuseColor.scale(1 - o.r * 0.6); }
    m.alpha = (1 - o.t) * (k.alpha ?? 1); if (m.alpha < 1) m.backFaceCulling = true;
    e = { m, n: 0 }; mats.set(key, e);
  }
  e.n++; return { m: e.m, tile: LOOK[o.material]?.tile || 4, free: () => { if (--e.n === 0) { mats.delete(key); e.m.dispose(false, false); } } };
}
function copyCanvas(from, to) { to.getContext().drawImage(from.getContext().canvas, 0, 0); to.update(); }

const surfaceCache = new Map();
function surfaceTex(type) {
  if (!surfaceCache.has(type)) surfaceCache.set(type, paint("surface" + type, 128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    const ring = (x, y, r, hi, lo) => { const g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, hi); g.addColorStop(1, lo); c.strokeStyle = g; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
    const L = "rgba(255,255,255,.55)", D = "rgba(0,0,0,.5)";
    if (type === "Studs") ring(64, 64, 36, L, D);
    else if (type === "Inlet") { c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.arc(64, 64, 36, 0, 7); c.fill(); ring(64, 64, 36, D, L); }
    else if (type === "Universal") { ring(64, 64, 36, L, D); ring(64, 64, 18, D, L); }
    else if (type === "Weld") { c.strokeStyle = D; c.lineWidth = 6; c.beginPath(); c.moveTo(24, 24); c.lineTo(104, 104); c.moveTo(104, 24); c.lineTo(24, 104); c.stroke(); }
    else if (type === "Glue") { c.fillStyle = D; for (const [x, y] of [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]]) { c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); } }
    else { c.fillStyle = type === "Motor" ? "rgba(60,60,60,.95)" : "rgba(240,200,40,.95)"; c.beginPath(); c.arc(64, 64, 40, 0, 7); c.fill(); ring(64, 64, 40, L, D); }
  }));
  const t = surfaceCache.get(type); t.hasAlpha = true; return t;
}

/* ---------- parts ---------- */
const live = new Map(); // id -> { mesh, free[], body, shape }
export const meshOf = (id) => live.get(id)?.mesh;
const child = (e, name, data, parent) => { const m = new Mesh(name, scene); data.applyToMesh(m); m.parent = parent; m.isPickable = false; e.free.push(() => m.dispose()); return m; };

export function removePart(id) {
  const e = live.get(id); if (!e) return;
  dropBody(e); live.delete(id); e.dead = true; shadows.removeShadowCaster(e.mesh); lampCasters();
  e.free.forEach((f) => f()); e.mesh.dispose();
}
export function syncPart(p) {
  removePart(p.id);
  const keepBaseplateGrid = p.baseplate && p.material === "Smooth Plastic" && p.color === "#8a9096";
  const e = { free: [], id: p.id }, mat = keepBaseplateGrid ? null : useMaterial(p), special = p.mesh && p.mesh.type !== "File";
  let d = special ? shapeData({ Block: "Block" }[p.mesh.type] || p.mesh.type, p.size.map((v, i) => Math.max(0.01, v * p.mesh.scale[i]))) : shapeData(p.shape, p.size);
  if (special) d.transform(Matrix.Translation(...p.mesh.offset));
  if (mat) e.free.push(mat.free);
  const m = e.mesh = new Mesh(p.name, scene);
  studUV(d, mat?.tile || 4).applyToMesh(m); m.material = keepBaseplateGrid ? ground.material : mat.m; m.metadata = { id: p.id }; m.receiveShadows = true;
  m.rotationQuaternion = Quaternion.Identity(); live.set(p.id, e); placePart(p);
  if (p.transparency >= 1) m.visibility = 0;
  const cast = p.transparency < 0.6 && !["Glass", "Forcefield", "Neon"].includes(p.material);
  if (cast) shadows.addShadowCaster(m, false);
  if (p.mesh?.type === "File") {
    if (p.mesh.meshLink) {
      m.visibility = 0; shadows.removeShadowCaster(m);
      loadMesh(p.mesh.meshLink, scene).then((r) => {
        if (e.dead) return;
        const data = r.data.clone(); data.transform(Matrix.Scaling(...p.mesh.scale).multiply(Matrix.Translation(...p.mesh.offset)));
        const c = child(e, "file", orient(data), m), painted = p.mesh.textureLink || r.texture, f = painted ? useMaterial({ ...p, material: "Smooth Plastic" }, { color: p.mesh.tint, file: p.id + Math.random() }) : null;
        c.receiveShadows = true; c.isPickable = true; c.metadata = m.metadata; m.isPickable = false; if (cast) shadows.addShadowCaster(c, false);
        e.free.push(() => { shadows.removeShadowCaster(c); });
        if (!f) { c.material = mat.m; return; }
        e.free.push(f.free); c.material = f.m; f.m.backFaceCulling = false;
        if (p.mesh.textureLink) image(p.mesh.textureLink, (t) => { if (!e.dead) f.m.diffuseTexture = t; }); else f.m.diffuseTexture = r.texture;
      }).catch((err) => { if (!e.dead) { m.visibility = p.transparency >= 1 ? 0 : 1; warnOnce(p.mesh.meshLink, err); } });
    }
  }
  for (const g of p.decals) {
    if (!g.link) continue;
    const tiles = g.kind === "Texture" ? faceSize(g.face, p.size).map((v, i) => v / Math.max(0.05, g.studs[i])) : [1, 1];
    const c = child(e, g.kind, faceQuad(g.face, p.size, tiles, g.kind === "Decal" ? 0.014 : 0.01), m), k = new StandardMaterial("decal", scene);
    k.diffuseColor = Color3.White(); k.specularColor = Color3.Black(); k.alpha = 1 - g.transparency; k.zOffset = -1; c.material = k; c.setEnabled(false); e.free.push(() => k.dispose());
    image(g.link, (t) => { if (e.dead) return; k.diffuseTexture = t; k.useAlphaFromDiffuseTexture = true; c.setEnabled(true); });
  }
  if (p.shape === "Spawn" && !p.decals.length) { const c = child(e, "spawn", faceQuad("Top", p.size, [1, 1], 0.012), m), k = new StandardMaterial("spawn", scene); k.diffuseTexture = spawnTex(); k.diffuseTexture.hasAlpha = true; k.useAlphaFromDiffuseTexture = true; k.specularColor = Color3.Black(); k.zOffset = -1; c.material = k; e.free.push(() => k.dispose()); }
  for (const [face, type] of Object.entries(p.surfaces)) {
    if (type === "Smooth") continue;
    const single = type === "Hinge" || type === "Motor", c = child(e, "surface", faceQuad(face, p.size, single ? [1, 1] : faceSize(face, p.size), 0.006), m), k = new StandardMaterial("surface", scene);
    k.diffuseTexture = surfaceTex(type); k.useAlphaFromDiffuseTexture = true; k.specularColor = Color3.Black(); k.zOffset = -0.5; c.material = k; e.free.push(() => k.dispose());
  }
  for (const [type, l] of Object.entries(p.lights)) addLamp(e, p, type, l);
  for (const [type, f] of Object.entries(p.fx)) addEffect(e, p, type, f);
  lampCasters();
}
let spawnT; const spawnTex = () => (spawnT ||= paint("spawn", 256, 256, (c) => { c.clearRect(0, 0, 256, 256); c.fillStyle = "rgba(255,255,255,.85)"; c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, r = i % 2 ? 44 : 92; c.lineTo(128 + Math.sin(a) * r, 128 - Math.cos(a) * r); } c.fill(); }));
const faceSize = (f, s) => (/Top|Bottom/.test(f) ? [s[0], s[2]] : /Left|Right/.test(f) ? [s[2], s[1]] : [s[0], s[1]]);
const linkTex = new Map();
function image(link, done) {
  loadImage(link).then((im) => {
    if (!linkTex.has(link)) {
      const k = Math.min(1, 1024 / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), hh = Math.max(1, Math.round(im.height * k));
      const t = paint(link, w, hh, (c) => { c.clearRect(0, 0, w, hh); c.drawImage(im, 0, 0, w, hh); }); t.hasAlpha = true; t.anisotropicFilteringLevel = 4; linkTex.set(link, t);
    }
    done(linkTex.get(link));
  }).catch((err) => warnOnce(link, err));
}
const warned = new Map();
function warnOnce(link, err) { const now = Date.now(); if (now - (warned.get(link) || 0) > 4000) notify(err.message, "error"); warned.set(link, now); }

export function placePart(p) { const m = meshOf(p.id); if (m) { m.position.fromArray(p.pos); m.rotationQuaternion.copyFromFloats(...p.rot); m.computeWorldMatrix(true); } }

const lamps = new Set();
function addLamp(e, p, type, l) {
  const range = Math.max(0.1, l.range), n = type === "PointLight" ? null : V(FACES[l.face]), start = n ? n.scale(Math.abs(n.x * p.size[0] + n.y * p.size[1] + n.z * p.size[2]) / 2 + (type === "SurfaceLight" ? 0 : -0.01)) : Vector3.Zero();
  const s = n ? new SpotLight(type, start, n, Math.min(3.1, Math.max(0.02, (l.angle * Math.PI) / 180 + (type === "SurfaceLight" ? 0.6 : 0))), type === "SurfaceLight" ? 1 : 2, scene) : new PointLight(type, start, scene);
  s.parent = e.mesh; s.diffuse = col(l.color); s.specular = s.diffuse.scale(0.4); s.range = range; s.intensity = l.brightness * 1.4; s.falloffType = 2;
  const lamp = { s, id: p.id, g: null }; lamps.add(lamp);
  if (l.shadows) { lamp.g = new ShadowGenerator(512, s); lamp.g.bias = 0.005; s.shadowMinZ = 0.1; s.shadowMaxZ = range + 1; }
  e.free.push(() => { lamps.delete(lamp); lamp.g?.dispose(); s.dispose(); });
}
function lampCasters() { for (const l of lamps) if (l.g) l.g.getShadowMap().renderList = [...live.values()].filter((e) => e.id !== l.id && e.mesh.visibility).map((e) => e.mesh); }

let puff; const puffTex = () => (puff ||= paint("puff", 64, 64, (c) => { c.clearRect(0, 0, 64, 64); const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.5, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
function addEffect(e, p, type, f) {
  const make = (n) => { const s = new ParticleSystem(type, n, scene); s.particleTexture = puffTex().clone(); copyCanvas(puffTex(), s.particleTexture); s.particleTexture.hasAlpha = true; s.emitter = e.mesh; s.updateSpeed = 1 / 60; s.start(); e.free.push(() => s.dispose()); return s; };
  const c4 = (h, a) => { const c = col(h); return new Color4(c.r, c.g, c.b, a); }, [hx, hy, hz] = p.size.map((v) => v / 2);
  if (type === "Smoke") {
    const s = make(160), z = Math.max(0.1, f.size); s.minEmitBox = new Vector3(-hx * 0.3, hy, -hz * 0.3); s.maxEmitBox = new Vector3(hx * 0.3, hy, hz * 0.3);
    s.blendMode = ParticleSystem.BLENDMODE_STANDARD; s.minLifeTime = 2.5; s.maxLifeTime = 5; s.emitRate = 24; s.direction1 = new Vector3(-0.2, 1, -0.2); s.direction2 = new Vector3(0.2, 1, 0.2); s.minEmitPower = s.maxEmitPower = f.velocity;
    s.addSizeGradient(0, z); s.addSizeGradient(1, z * 3.5); s.addColorGradient(0, c4(f.color, 0)); s.addColorGradient(0.15, c4(f.color, f.opacity * 0.6)); s.addColorGradient(1, c4(f.color, 0));
  } else if (type === "Fire") {
    for (const [n, h2, k, life] of [[120, f.color, 0.42, 1.1], [80, f.secondary, 0.24, 0.8]]) {
      const s = make(n), z = Math.max(0.1, f.size) * k; s.minEmitBox = new Vector3(-z * 0.4, 0, -z * 0.4); s.maxEmitBox = new Vector3(z * 0.4, 0, z * 0.4);
      s.blendMode = ParticleSystem.BLENDMODE_ADD; s.minLifeTime = life * 0.6; s.maxLifeTime = life; s.emitRate = n * 0.8; s.direction1 = new Vector3(-0.15, 1, -0.15); s.direction2 = new Vector3(0.15, 1, 0.15); s.minEmitPower = s.maxEmitPower = Math.max(0, f.heat) * 0.35;
      s.addSizeGradient(0, z); s.addSizeGradient(1, z * 0.25); s.addColorGradient(0, c4(h2, 0.75)); s.addColorGradient(1, c4(h2, 0));
    }
  } else {
    const s = make(90); s.minEmitBox = new Vector3(-hx - 0.6, -hy - 0.3, -hz - 0.6); s.maxEmitBox = new Vector3(hx + 0.6, hy + 0.9, hz + 0.6);
    s.blendMode = ParticleSystem.BLENDMODE_ADD; s.minLifeTime = 0.5; s.maxLifeTime = 1.4; s.emitRate = 45; s.minEmitPower = 0.2; s.maxEmitPower = 0.9; s.gravity = new Vector3(0, -1.5, 0); s.direction1 = new Vector3(-1, 0.4, -1); s.direction2 = new Vector3(1, 1.4, 1);
    s.minSize = 0.12; s.maxSize = 0.4; s.color1 = c4(f.color, 1); s.color2 = new Color4(1, 1, 1, 1); s.colorDead = c4(f.color, 0);
  }
}

/* ---------- outlines ---------- */
const outlines = new Map();
export function setOutlines(list) { // [{ id, size, color, parent }] or free boxes with pos
  const want = new Set(list.map((o) => o.id));
  for (const [id, o] of outlines) if (!want.has(id)) { o.dispose(false, true); outlines.delete(id); }
  for (const o of list) {
    const key = o.size.join() + o.color, old = outlines.get(o.id);
    if (old && old.metadata.key === key) { put(old, o); continue; }
    old?.dispose(false, true);
    const [x, y, z] = o.size.map((v) => v / 2 + 0.02), t = 0.05, bars = [];
    for (const s of [-1, 1]) for (const q of [-1, 1]) bars.push(box(2 * x + t, t, t, [0, s * y, q * z]), box(t, 2 * y + t, t, [s * x, 0, q * z]), box(t, t, 2 * z + t, [s * x, q * y, 0]));
    const d = bars[0]; d.merge(bars.slice(1));
    const m = new Mesh("outline", scene); d.applyToMesh(m); const k = new StandardMaterial("outline", scene); k.disableLighting = true; k.emissiveColor = col(o.color); k.alpha = o.alpha ?? 0.75; m.material = k; m.isPickable = false;
    const c = [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]].map(V);
    const l = CreateLineSystem("lines", { lines: [[0, 1, 2, 3, 0], [4, 5, 6, 7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map((a) => a.map((i) => c[i])) }, scene); l.color = col(o.color); l.isPickable = false; l.parent = m;
    m.rotationQuaternion = Quaternion.Identity(); m.metadata = { key }; outlines.set(o.id, m); put(m, o);
  }
}
const put = (m, o) => { m.position.fromArray(o.pos); m.rotationQuaternion.copyFromFloats(...o.rot); };
export const moveOutline = (id, p) => { const m = outlines.get(id); if (m) put(m, p); };

export function makeArcs() {
  const ring = (f) => Array.from({ length: 61 }, (_, i) => f((i / 60) * Math.PI * 2)), list = [];
  for (const [axis, color, f] of [["X", "#ff0000", (a) => new Vector3(0, Math.cos(a), Math.sin(a))], ["Y", "#00ff00", (a) => new Vector3(Math.cos(a), 0, Math.sin(a))], ["Z", "#0000ff", (a) => new Vector3(Math.cos(a), Math.sin(a), 0)]]) {
    const l = CreateLineSystem("arc" + axis, { lines: [0.997, 1, 1.003].map((r) => ring(f).map((v) => v.scale(r))) }, scene); l.color = col(color); l.alpha = 0.7; l.isPickable = false; l.rotationQuaternion = Quaternion.Identity(); l.setEnabled(false); list.push(l);
  }
  return list;
}

/* ---------- physics ---------- */
let havok = null; const welds = [];
export const physicsReady = () => !!havok;
function dropBody(e) { if (e.body) { e.body.dispose(); e.shape.dispose(); e.body = null; } }
export function syncBody(p, held) {
  const e = live.get(p.id); if (!e) return; dropBody(e); if (!havok || held) return;
  const s = V(p.size), id = Quaternion.Identity(), o = Vector3.Zero();
  let shape;
  if (p.shape === "Ball") shape = new PhysicsShapeSphere(o, Math.min(...p.size) / 2, scene);
  else if (p.shape === "Cylinder") shape = new PhysicsShapeCylinder(new Vector3(-s.x / 2, 0, 0), new Vector3(s.x / 2, 0, 0), Math.min(s.y, s.z) / 2, scene);
  else if ((p.shape === "Wedge" || p.shape === "Corner")) { const h = new Mesh("hull", scene); shapeData(p.shape, p.size).applyToMesh(h); shape = new PhysicsShapeConvexHull(h, scene); h.dispose(); }
  else shape = new PhysicsShapeBox(o, id, s, scene);
  shape.material = { friction: 0.6, restitution: 0.1 };
  if (!p.canCollide) shape.isTrigger = true;
  const type = p.anchored ? PhysicsMotionType.STATIC : PhysicsMotionType.DYNAMIC;
  e.body = new PhysicsBody(e.mesh, type, false, scene); e.shape = shape; e.body.shape = shape;
  const [x, y, z] = p.size, mass = Math.max(0.05, x * y * z * 0.7);
  e.body.setMassProperties({ mass, centerOfMass: o, inertia: new Vector3((mass / 12) * (y * y + z * z), (mass / 12) * (x * x + z * z), (mass / 12) * (x * x + y * y)), inertiaOrientation: id });
}
export function syncWelds(list) {
  welds.splice(0).forEach((c) => c.dispose());
  if (!havok) return;
  for (const { a, b } of list) {
    const A = live.get(a), B = live.get(b); if (!A?.body || !B?.body) continue;
    const world = A.mesh.position.add(B.mesh.position).scale(0.5), local = (e) => { const q = Quaternion.Inverse(e.mesh.rotationQuaternion), r = (v) => v.applyRotationQuaternion(q); return [r(world.subtract(e.mesh.position)), r(new Vector3(1, 0, 0)), r(new Vector3(0, 1, 0))]; };
    const [pivotA, axisA, perpAxisA] = local(A), [pivotB, axisB, perpAxisB] = local(B);
    const c = new PhysicsConstraint(PhysicsConstraintType.LOCK, { pivotA, pivotB, axisA, axisB, perpAxisA, perpAxisB, collision: false }, scene);
    A.body.addConstraint(B.body, c); welds.push(c);
  }
}
export async function startPhysics() {
  const h = await HavokPhysics();
  scene.enablePhysics(new Vector3(0, -50, 0), new HavokPlugin(true, h)); havok = h;
  // The editable Baseplate is a normal workspace part; syncBody supplies its static collider.
}
placeCamera();

