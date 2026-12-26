import "./style.css";
import HavokPhysics from "@babylonjs/havok";
import {
  ArcRotateCamera, Color3, Color4, Engine, GizmoManager, HemisphericLight,
  DirectionalLight, HavokPlugin, LockConstraint, MeshBuilder, PhysicsAggregate,
  PhysicsMotionType, PhysicsShapeType, Scene, StandardMaterial, Vector3
} from "@babylonjs/core";

const $ = (id) => document.getElementById(id);
const canvas = $("renderCanvas");
const statusEl = $("status");
const countEl = $("part-count");
const parts = [];
let selected = null;
let activeTool = "Select";
let weldFirst = null;
let physicsReady = false;
let history = [];
let future = [];
let updatingInspector = false;

const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: false, stencil: true, adaptToDeviceRatio: true,
  antialias: true, powerPreference: "high-performance"
});
const scene = new Scene(engine);
scene.clearColor = new Color4(0.60, 0.66, 0.72, 1);
const camera = new ArcRotateCamera("EditorCamera", -Math.PI / 2.5, 1.12, 22, new Vector3(0, 2, 0), scene);
camera.lowerRadiusLimit = 3;
camera.upperRadiusLimit = 160;
camera.wheelPrecision = 45;
camera.panningSensibility = 85;
camera.pinchToPanMaxDistance = 40;
camera.attachControl(canvas, true);
new HemisphericLight("Ambient", new Vector3(0, 1, 0), scene).intensity = 0.82;
const sun = new DirectionalLight("Sun", new Vector3(-0.5, -1, 0.4), scene);
sun.position = new Vector3(12, 20, -10);
sun.intensity = 0.75;

const groundMat = new StandardMaterial("GroundMaterial", scene);
groundMat.diffuseColor = new Color3(0.40, 0.46, 0.52);
groundMat.specularColor = new Color3(0.08, 0.08, 0.08);
const ground = MeshBuilder.CreateBox("Baseplate", {width:100,height:0.5,depth:100}, scene);
ground.position.y = -0.35;
ground.material = groundMat;
ground.isPickable = false;
const grid = MeshBuilder.CreateGround("Grid", {width:100,height:100, subdivisions:100}, scene);
grid.position.y = -0.095;
const gridMat = new StandardMaterial("GridMaterial", scene);
gridMat.diffuseColor = new Color3(0.47,0.53,0.59);
gridMat.specularColor = Color3.Black();
gridMat.alpha = 0.22;
grid.material = gridMat;
grid.isPickable = false;

const gizmos = new GizmoManager(scene);
gizmos.positionGizmoEnabled = false;
gizmos.rotationGizmoEnabled = false;
gizmos.scaleGizmoEnabled = false;
gizmos.boundingBoxGizmoEnabled = false;
gizmos.usePointerToAttachGizmos = false;

function say(message){ statusEl.textContent = message; }
function updateCount(){ countEl.textContent = parts.length + (parts.length===1 ? " part" : " parts"); }
function colorToHex(c){ return "#" + [c.r,c.g,c.b].map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,"0")).join(""); }
function snapshot(){
  return parts.map(m=>({
    name:m.name, kind:m.metadata.kind, position:m.position.asArray(),
    rotation:m.rotationQuaternion ? m.rotationQuaternion.toEulerAngles().asArray() : m.rotation.asArray(),
    scaling:m.scaling.asArray(), color:colorToHex(m.material?.diffuseColor || Color3.White()),
    material:m.metadata.materialName || "Plastic", anchored:!!m.metadata.anchored,
    canCollide:m.metadata.canCollide !== false
  }));
}
function recordUndo(){
  history.push(JSON.stringify(snapshot()));
  if(history.length>60) history.shift();
  future=[];
  updateHistoryButtons();
}
function updateHistoryButtons(){ $("undo").disabled=!history.length; $("redo").disabled=!future.length; }
function disposePhysics(mesh){
  if(mesh.metadata?.aggregate){ mesh.metadata.aggregate.dispose(); mesh.metadata.aggregate=null; }
}
function setPhysics(mesh){
  if(!physicsReady || mesh.isDisposed()) return;
  disposePhysics(mesh);
  const aggregate = new PhysicsAggregate(mesh, mesh.metadata.shape || PhysicsShapeType.BOX, {
    mass: mesh.metadata.anchored ? 0 : 1,
    restitution: 0.05, friction: 0.7
  }, scene);
  mesh.metadata.aggregate = aggregate;
  if(mesh.metadata.canCollide === false) aggregate.shape.filterMembershipMask = 0;
}
function materialFor(name, baseColor){
  const mat = new StandardMaterial("Material_"+name+"_"+Math.random().toString(36).slice(2,7), scene);
  mat.diffuseColor = baseColor.clone();
  mat.specularColor = new Color3(0.15,0.15,0.15);
  if(name==="Metal"){mat.specularColor=new Color3(0.85,0.85,0.85);mat.specularPower=96;}
  if(name==="Glass"){mat.alpha=0.38;mat.specularColor=new Color3(0.95,0.95,0.95);}
  if(name==="Neon"){mat.emissiveColor=baseColor.scale(0.8);mat.disableLighting=true;}
  if(name==="Wood") mat.specularPower=12;
  if(name==="Concrete"||name==="Fabric") mat.specularPower=8;
  return mat;
}
function makePart(kind="Block", data=null){
  let mesh;
  const opts={width:2,height:2,depth:2};
  if(kind==="Sphere") mesh=MeshBuilder.CreateSphere("Part",{diameter:2,segments:20},scene);
  else if(kind==="Cylinder") mesh=MeshBuilder.CreateCylinder("Part",{height:2,diameter:2,tessellation:24},scene);
  else mesh=MeshBuilder.CreateBox("Part",opts,scene);
  mesh.position = data ? Vector3.FromArray(data.position) : new Vector3((parts.length%4)*2.8,3,0);
  if(data?.rotation) mesh.rotation=Vector3.FromArray(data.rotation);
  if(data?.scaling) mesh.scaling=Vector3.FromArray(data.scaling);
  mesh.name=data?.name || kind;
  const color=Color3.FromHexString(data?.color || "#4d9be8");
  mesh.material=materialFor(data?.material || "Plastic",color);
  mesh.metadata={kind,materialName:data?.material||"Plastic",anchored:data?.anchored??true,canCollide:data?.canCollide??true,shape:kind==="Sphere"?PhysicsShapeType.SPHERE:kind==="Cylinder"?PhysicsShapeType.CYLINDER:PhysicsShapeType.BOX,aggregate:null};
  mesh.isPickable=true;
  parts.push(mesh);
  if(physicsReady) setPhysics(mesh);
  updateCount();
  return mesh;
}
function clearParts(){
  for(const m of [...parts]){disposePhysics(m);m.dispose();}
  parts.length=0;selected=null;gizmos.attachToMesh(null);updateCount();refreshInspector();
}
function restoreSnapshot(json){
  const data=JSON.parse(json);
  clearParts();
  for(const d of data) makePart(d.kind||"Block",d);
  if(parts.length) select(parts[0]);
  updateCount();
}
function select(mesh){
  if(selected && !selected.isDisposed()) selected.showBoundingBox=false;
  selected=mesh && !mesh.isDisposed() ? mesh : null;
  if(selected){
    selected.showBoundingBox=true;
    gizmos.attachToMesh(selected);
    say(selected.name+" selected");
  }else{
    gizmos.attachToMesh(null);
    say("No part selected");
  }
  configureGizmos();
  refreshInspector();
}
function configureGizmos(){
  gizmos.positionGizmoEnabled=!!selected && activeTool==="Move";
  gizmos.scaleGizmoEnabled=!!selected && activeTool==="Resize";
  gizmos.rotationGizmoEnabled=!!selected && activeTool==="Rotate";
  gizmos.boundingBoxGizmoEnabled=false;
  if(selected?.metadata.aggregate){
    const editing=["Move","Resize","Rotate"].includes(activeTool);
    selected.metadata.aggregate.body.setMotionType(editing ? PhysicsMotionType.ANIMATED :
      (selected.metadata.anchored ? PhysicsMotionType.STATIC : PhysicsMotionType.DYNAMIC));
  }
}
function setTool(tool){
  activeTool=tool;weldFirst=null;
  document.querySelectorAll(".tool").forEach(b=>b.classList.toggle("active",b.dataset.tool===tool));
  if(tool==="Anchor"&&selected){recordUndo();selected.metadata.anchored=!selected.metadata.anchored;setPhysics(selected);refreshInspector();say(selected.metadata.anchored?"Anchored":"Unanchored");}
  else if(tool==="Collision"&&selected){recordUndo();selected.metadata.canCollide=!selected.metadata.canCollide;setPhysics(selected);refreshInspector();say(selected.metadata.canCollide?"Collision on":"Collision off");}
  else if(tool==="Material"&&selected){$("prop-material").focus();say("Choose a material in Properties");}
  else if(tool==="Weld"){say("Tap the first part, then the second part to weld them");}
  else say(tool+" tool");
  configureGizmos();
}
function refreshInspector(){
  updatingInspector=true;
  const empty=$("empty-selection"), props=$("properties");
  empty.hidden=!!selected;props.hidden=!selected;
  if(selected){
    $("prop-name").value=selected.name;
    $("pos-x").value=selected.position.x.toFixed(2);$("pos-y").value=selected.position.y.toFixed(2);$("pos-z").value=selected.position.z.toFixed(2);
    $("size-x").value=(selected.scaling.x*2).toFixed(2);$("size-y").value=(selected.scaling.y*2).toFixed(2);$("size-z").value=(selected.scaling.z*2).toFixed(2);
    $("prop-color").value=colorToHex(selected.material.diffuseColor);
    $("prop-material").value=selected.metadata.materialName;
    $("prop-anchored").checked=!!selected.metadata.anchored;
    $("prop-collide").checked=selected.metadata.canCollide!==false;
  }
  updatingInspector=false;
}
function applyProperties(){
  if(!selected||updatingInspector)return;
  recordUndo();
  selected.name=$("prop-name").value||"Part";
  selected.position=new Vector3(+$("pos-x").value||0,+$("pos-y").value||0,+$("pos-z").value||0);
  selected.scaling=new Vector3(Math.max(.05,(+$("size-x").value||2)/2),Math.max(.05,(+$("size-y").value||2)/2),Math.max(.05,(+$("size-z").value||2)/2));
  const color=Color3.FromHexString($("prop-color").value);
  selected.material=materialFor($("prop-material").value,color);
  selected.metadata.materialName=$("prop-material").value;
  selected.metadata.anchored=$("prop-anchored").checked;
  selected.metadata.canCollide=$("prop-collide").checked;
  setPhysics(selected);configureGizmos();refreshInspector();say("Properties updated");
}
function weld(a,b){
  if(!a||!b||a===b)return;
  if(!a.metadata.aggregate||!b.metadata.aggregate){say("Weld needs physics bodies");return;}
  recordUndo();
  try{
    a.computeWorldMatrix(true); b.computeWorldMatrix(true);
    const midpoint=Vector3.Center(a.getAbsolutePosition(),b.getAbsolutePosition());
    const invA=a.getWorldMatrix().clone().invert(), invB=b.getWorldMatrix().clone().invert();
    const pivotA=Vector3.TransformCoordinates(midpoint,invA);
    const pivotB=Vector3.TransformCoordinates(midpoint,invB);
    const axisA=Vector3.TransformNormal(Vector3.Right(),invA).normalize();
    const axisB=Vector3.TransformNormal(Vector3.Right(),invB).normalize();
    const joint=new LockConstraint(pivotA,pivotB,axisA,axisB,scene);
    a.metadata.aggregate.body.addConstraint(b.metadata.aggregate.body,joint);
    (a.metadata.welds ||= []).push({other:b.name,joint});
    say("Weld created between "+a.name+" and "+b.name);
  }catch(e){console.error(e);say("Weld could not be created on these parts");}
}
function onPicked(mesh){
  if(activeTool==="Weld"){
    if(!weldFirst){weldFirst=mesh;select(mesh);say("First part selected. Tap the second part.");}
    else{weld(weldFirst,mesh);select(mesh);weldFirst=null;}
    return;
  }
  select(mesh);
  if(activeTool==="Anchor"||activeTool==="Collision")setTool(activeTool);
}
scene.onPointerObservable.add((pointerInfo)=>{
  if(pointerInfo.type===8 && pointerInfo.pickInfo?.hit){
    const mesh=pointerInfo.pickInfo.pickedMesh;
    if(parts.includes(mesh)) onPicked(mesh);
  }
});
document.querySelectorAll(".tool").forEach(b=>b.addEventListener("click",()=>setTool(b.dataset.tool)));
$("add-block").addEventListener("click",()=>{recordUndo();select(makePart("Block"));});
$("add-sphere").addEventListener("click",()=>{recordUndo();select(makePart("Sphere"));});
$("add-cylinder").addEventListener("click",()=>{recordUndo();select(makePart("Cylinder"));});
$("delete-part").addEventListener("click",()=>{if(!selected)return;recordUndo();const m=selected;disposePhysics(m);parts.splice(parts.indexOf(m),1);m.dispose();select(null);updateCount();});
$("inspector-toggle").addEventListener("click",()=>{$("inspector").classList.toggle("collapsed");$("inspector-toggle").textContent=$("inspector").classList.contains("collapsed")?"+":"−";});
["prop-name","pos-x","pos-y","pos-z","size-x","size-y","size-z","prop-color","prop-material","prop-anchored","prop-collide"].forEach(id=>{
  $(id).addEventListener("change",applyProperties);
});
$("undo").addEventListener("click",()=>{if(!history.length)return;future.push(JSON.stringify(snapshot()));restoreSnapshot(history.pop());updateHistoryButtons();});
$("redo").addEventListener("click",()=>{if(!future.length)return;history.push(JSON.stringify(snapshot()));restoreSnapshot(future.pop());updateHistoryButtons();});
$("save-json").addEventListener("click",()=>{
  const payload={format:"f3x-browser-workspace",version:1,engine:"Babylon.js",parts:snapshot()};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="f3x-browser-workspace.json";a.click();URL.revokeObjectURL(url);
});
$("load-json").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{const parsed=JSON.parse(await file.text());if(parsed.format!=="f3x-browser-workspace"||!Array.isArray(parsed.parts))throw new Error("Unsupported workspace format");recordUndo();restoreSnapshot(JSON.stringify(parsed.parts));say("Workspace imported");}
  catch(err){say("Import failed: "+err.message);}e.target.value="";
});
engine.runRenderLoop(()=>scene.render());
window.addEventListener("resize",()=>engine.resize());
window.addEventListener("orientationchange",()=>setTimeout(()=>engine.resize(),250));

(async()=>{
  try{
    const havok=await HavokPhysics();
    scene.enablePhysics(new Vector3(0,-9.81,0),new HavokPlugin(true,havok));
    new PhysicsAggregate(ground,PhysicsShapeType.BOX,{mass:0,friction:0.9},scene);
    physicsReady=true;
    for(const mesh of parts)setPhysics(mesh);
    say("Ready · Havok physics enabled");
  }catch(error){
    console.error(error);
    say("3D editor ready · physics unavailable on this device");
  }
  const starter=makePart("Block");
  starter.position=new Vector3(0,1,0);
  select(starter);
  updateHistoryButtons();
})();
