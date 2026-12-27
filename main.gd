extends Node3D

# Godot implementation guided by the audited F3X RBXM. Roblox-specific behavior
# and the original serialization modules remain separate compatibility work.
const TOOLS = [["Move","Z","✥","141741366"],["Resize","X","↗","141794324"],["Rotate","C","⟳","141807775"],["Paint","V","◉","141741444"],["Surface","B","▧","141803491"],["Material","N","◈","141809090"],["Anchor","M","⚑","141741323"],["Collision","K","▣","141809596"],["New Part","J","＋","141741393"],["Mesh","H","◇","141806786"],["Texture","G","▦","141805275"],["Weld","F","⌁","141741418"],["Lighting","U","☼","141741341"],["Decorate","P","✿","141741412"]]
const COLORS = ["#d8e1e8","#e85d5d","#4c9be8","#59b879","#f1c75b","#9b78d0","#f29b38","#343a40","#ffffff","#111111"]
const MATERIALS = ["Standard","Metallic","Rough","Glass","Emissive"]
const TOOL_COLORS = {"Move":"#ffb000","Resize":"#04afec","Rotate":"#4b974b","Paint":"#ff0000","Surface":"#6b327c","Material":"#6b327c","Mesh":"#6b327c","Texture":"#6b327c"}
var camera: Camera3D
var ui_layer: CanvasLayer
var pivot := Vector3.ZERO
var yaw := 0.72
var pitch := -0.55
var distance := 28.0
var orbit := false
var pan := false
var active_tool := "Move"
var parts: Array[Node3D] = []
var selected: Node3D
var selected_items: Array[Node3D] = []
var tool_buttons := {}
var action_buttons := {}
var clear_all_button: Button
var multi_select_button: Button
var frame_select_button: Button
var multi_select_enabled := false
var frame_select_enabled := false
var frame_dragging := false
var frame_start := Vector2.ZERO
var selection_frame: Panel
var tool_windows := {}
var explorer: PanelContainer
var inspector: PanelContainer
var status: Label
var axis := "Y"
var amount := 1.0
var color := Color("#d8e1e8")
var undo_stack: Array[Dictionary] = []
var redo_stack: Array[Dictionary] = []
var restoring := false

func _ready():
 _world()
 _ui()
 _save_history()
 _status("Ready · F3X Building Tools")

func _world():
 var env=WorldEnvironment.new()
 var e=Environment.new()
 e.background_mode=Environment.BG_COLOR
 e.background_color=Color("#171d29")
 e.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
 e.ambient_light_color=Color("#b9c9df")
 e.ambient_light_energy=.7
 env.environment=e
 add_child(env)
 var sun=DirectionalLight3D.new()
 sun.rotation_degrees=Vector3(-55,-35,0)
 sun.light_energy=1.2
 add_child(sun)
 var ground=StaticBody3D.new()
 ground.name="Baseplate"
 var mesh=MeshInstance3D.new()
 var box=BoxMesh.new()
 box.size=Vector3(100,1,100)
 mesh.mesh=box
 var mat=StandardMaterial3D.new()
 mat.albedo_color=Color("#536579")
 mat.roughness=.92
 mesh.material_override=mat
 ground.add_child(mesh)
 var cs=CollisionShape3D.new()
 var shape=BoxShape3D.new()
 shape.size=box.size
 cs.shape=shape
 ground.add_child(cs)
 ground.position.y=-.5
 add_child(ground)
 var grid=MeshInstance3D.new()
 var im=ImmediateMesh.new()
 im.surface_begin(Mesh.PRIMITIVE_LINES)
 for n in range(-50,51):
  im.surface_set_color(Color(.82,.89,1,.3 if n%5==0 else .12))
  im.surface_add_vertex(Vector3(n,.012,-50)); im.surface_add_vertex(Vector3(n,.012,50))
  im.surface_add_vertex(Vector3(-50,.012,n)); im.surface_add_vertex(Vector3(50,.012,n))
 im.surface_end()
 grid.mesh=im
 var gm=StandardMaterial3D.new()
 gm.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
 gm.vertex_color_use_as_albedo=true
 gm.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
 grid.material_override=gm
 add_child(grid)
 camera=Camera3D.new()
 camera.current=true
 camera.fov=70
 add_child(camera)
 _camera()

func _ui():
 ui_layer=CanvasLayer.new()
 add_child(ui_layer)
 var dock=PanelContainer.new()
 dock.name="F3XRightDock"
 dock.anchor_left=1
 dock.anchor_right=1
 dock.anchor_top=.6
 dock.anchor_bottom=.6
 dock.offset_left=-80
 dock.offset_right=-10
 dock.offset_top=-192
 dock.offset_bottom=192
 var dock_style=_style(Color(0,0,0,.8))
 dock_style.content_margin_left=0
 dock_style.content_margin_right=0
 dock_style.content_margin_top=0
 dock_style.content_margin_bottom=0
 dock.add_theme_stylebox_override("panel",dock_style)
 ui_layer.add_child(dock)
 var col=VBoxContainer.new()
 col.add_theme_constant_override("separation",1)
 dock.add_child(col)
 var grid=GridContainer.new()
 grid.columns=2
 grid.add_theme_constant_override("h_separation",0)
 grid.add_theme_constant_override("v_separation",0)
 col.add_child(grid)
 for spec in TOOLS:
  var b=Button.new()
  b.tooltip_text=spec[0]+" Tool · "+spec[1]
  b.custom_minimum_size=Vector2(35,35)
  b.icon=_asset_texture(spec[3])
  b.expand_icon=true
  b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
  b.text=""
  var hotkey=Label.new()
  hotkey.text=spec[1]
  hotkey.position=Vector2(3,1)
  hotkey.add_theme_font_size_override("font_size",9)
  hotkey.add_theme_color_override("font_color",Color.WHITE)
  hotkey.mouse_filter=Control.MOUSE_FILTER_IGNORE
  b.add_child(hotkey)
  b.toggle_mode=true
  b.focus_mode=Control.FOCUS_NONE
  b.pressed.connect(_set_tool.bind(spec[0]))
  grid.add_child(b)
  tool_buttons[spec[0]]=b
 var actions=GridContainer.new()
 actions.columns=2
 col.add_child(actions)
 _action(actions,"Undo · Shift-Z","141741408","142074557",_undo)
 _action(actions,"Redo · Shift-Y","141741327","142074553",_redo)
 _action(actions,"Delete · Shift-X","141896298","142074644",_delete)
 _action(actions,"Export · Shift-P","141741337","142074569",_export)
 _action(actions,"Clone · Shift-C","142073926","142074563",_clone)
 _action(actions,"Explorer · Shift-H","2326621485","",_toggle_explorer)
 var selection_row=HBoxContainer.new()
 selection_row.add_theme_constant_override("separation",2)
 col.add_child(selection_row)
 multi_select_button=Button.new()
 multi_select_button.text="Multi"
 multi_select_button.tooltip_text="Multi-select: click individual parts to add or remove them"
 multi_select_button.toggle_mode=true
 multi_select_button.custom_minimum_size=Vector2(34,32)
 multi_select_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 multi_select_button.toggled.connect(_set_multi_select)
 selection_row.add_child(multi_select_button)
 clear_all_button=Button.new()
 clear_all_button.text="Clear"
 clear_all_button.tooltip_text="Clear all created parts"
 clear_all_button.custom_minimum_size=Vector2(34,32)
 clear_all_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 clear_all_button.pressed.connect(_clear_all)
 selection_row.add_child(clear_all_button)
 frame_select_button=Button.new()
 frame_select_button.text="Multi-select 2 · Drag Frame"
 frame_select_button.tooltip_text="Drag a rectangle over the 3D view to select every part covered by the frame"
 frame_select_button.toggle_mode=true
 frame_select_button.custom_minimum_size=Vector2(70,30)
 frame_select_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 frame_select_button.toggled.connect(_set_frame_select)
 col.add_child(frame_select_button)
 var about=HBoxContainer.new()
 about.custom_minimum_size=Vector2(70,32)
 col.add_child(about)
 var signature=TextureRect.new()
 signature.texture=_asset_texture("2326685066")
 signature.custom_minimum_size=Vector2(38,28)
 signature.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 signature.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
 signature.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
 about.add_child(signature)
 var help=Button.new()
 help.icon=_asset_texture("141911973")
 help.expand_icon=true
 help.custom_minimum_size=Vector2(30,30)
 help.tooltip_text="F3X Help"
 help.pressed.connect(_help)
 about.add_child(help)
 var bar=PanelContainer.new()
 bar.anchor_left=0
 bar.anchor_top=1
 bar.anchor_bottom=1
 bar.offset_left=10
 bar.offset_top=-38
 bar.offset_right=470
 bar.offset_bottom=-8
 bar.add_theme_stylebox_override("panel",_style(Color(.04,.05,.07,.84)))
 ui_layer.add_child(bar)
 status=Label.new()
 bar.add_child(status)
 inspector=PanelContainer.new()
 inspector.anchor_left=1
 inspector.anchor_right=1
 inspector.anchor_top=.5
 inspector.anchor_bottom=.5
 inspector.offset_left=-260
 inspector.offset_right=-100
 inspector.offset_top=-145
 inspector.offset_bottom=145
 inspector.visible=false
 inspector.add_theme_stylebox_override("panel",_style(Color("#202630")))
 ui_layer.add_child(inspector)
 selection_frame=Panel.new()
 selection_frame.mouse_filter=Control.MOUSE_FILTER_IGNORE
 selection_frame.visible=false
 selection_frame.z_index=100
 var frame_style=StyleBoxFlat.new()
 frame_style.bg_color=Color(0.18,0.55,1.0,0.20)
 frame_style.border_color=Color(0.35,0.72,1.0,0.95)
 frame_style.set_border_width_all(2)
 selection_frame.add_theme_stylebox_override("panel",frame_style)
 ui_layer.add_child(selection_frame)
 _update_tool_buttons()

func _set_multi_select(enabled:bool):
 multi_select_enabled=enabled
 if enabled and frame_select_enabled:
  frame_select_enabled=false
  frame_select_button.button_pressed=false
 _status("Multi-select enabled" if enabled else "Multi-select disabled")

func _set_frame_select(enabled:bool):
 frame_select_enabled=enabled
 if enabled and multi_select_enabled:
  multi_select_enabled=false
  multi_select_button.button_pressed=false
 if not enabled:
  frame_dragging=false
  selection_frame.visible=false
 _status("Drag-frame selection enabled" if enabled else "Drag-frame selection disabled")

func _style(c:Color)->StyleBoxFlat:
 var s=StyleBoxFlat.new()
 s.bg_color=c
 s.set_corner_radius_all(4)
 s.content_margin_left=8
 s.content_margin_right=8
 s.content_margin_top=7
 s.content_margin_bottom=7
 return s

func _asset_texture(asset_id:String)->Texture2D:
 var path="res://assets/f3x/icons/"+asset_id+".png"
 if ResourceLoader.exists(path): return load(path) as Texture2D
 return null

func _action(parent:GridContainer,tip:String,asset_id:String,inactive_id:String,fn:Callable):
 var b=Button.new()
 b.tooltip_text=tip
 b.custom_minimum_size=Vector2(35,35)
 b.icon=_asset_texture(asset_id)
 b.expand_icon=true
 b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
 b.pressed.connect(fn)
 parent.add_child(b)
 action_buttons[tip]={"button":b,"active":asset_id,"inactive":inactive_id}

func _status(t:String):
 if is_instance_valid(status): status.text=t
 _update_action_buttons()

func _update_action_buttons():
 if is_instance_valid(clear_all_button): clear_all_button.disabled=parts.is_empty()
 if action_buttons.is_empty(): return
 var can_select=not _targets().is_empty()
 var states={"Undo · Shift-Z":undo_stack.size()>1,"Redo · Shift-Y":not redo_stack.is_empty(),"Delete · Shift-X":can_select,"Export · Shift-P":can_select,"Clone · Shift-C":can_select,"Explorer · Shift-H":true}
 for tip in action_buttons:
  var item=action_buttons[tip]
  var button=item["button"] as Button
  var active=bool(states.get(tip,true))
  var inactive_id=str(item["inactive"])
  if not active and not inactive_id.is_empty():
   button.icon=_asset_texture(inactive_id)
   button.modulate=Color(1,1,1,1)
  else:
   button.icon=_asset_texture(str(item["active"]))
   button.modulate=Color(1,1,1,1 if active else .5)

func _update_tool_buttons():
 for k in tool_buttons: tool_buttons[k].button_pressed=(k==active_tool)

func _set_tool(n:String):
 active_tool=n
 _update_tool_buttons()
 _tool_window(n)
 _status(n+" tool selected")

func _tool_window(n:String):
 if tool_windows.has(n) and is_instance_valid(tool_windows[n]):
  tool_windows[n].visible=true
  return
 var p=PanelContainer.new()
 p.position=Vector2(24+(tool_windows.size()%4)*26,65+(tool_windows.size()%4)*24)
 p.custom_minimum_size=Vector2(260,225)
 p.add_theme_stylebox_override("panel",_style(Color("#202630")))
 ui_layer.add_child(p)
 tool_windows[n]=p
 var col=VBoxContainer.new()
 p.add_child(col)
 var head=HBoxContainer.new()
 col.add_child(head)
 var title=Label.new()
 title.text=n
 title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 head.add_child(title)
 var close=Button.new()
 close.text="×"
 close.pressed.connect(func(): p.visible=false)
 head.add_child(close)
 var desc=Label.new()
 desc.text=_description(n)
 desc.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
 col.add_child(desc)
 col.add_child(HSeparator.new())
 match n:
  "New Part":
   for shape in ["Block","Sphere","Cylinder","Wedge"]: _button(col,shape,_new_part.bind(shape))
  "Paint":
   var palette=GridContainer.new()
   palette.columns=5
   col.add_child(palette)
   for c in COLORS:
    var b=Button.new()
    b.custom_minimum_size=Vector2(36,28)
    b.add_theme_stylebox_override("normal",_style(Color(c)))
    b.pressed.connect(_paint.bind(Color(c)))
    palette.add_child(b)
   _button(col,"Apply selected color",_paint.bind(color))
  "Move","Resize","Rotate":
   _axes(col)
   var slider=HSlider.new()
   slider.min_value=-32 if n=="Move" else (-180 if n=="Rotate" else .25)
   slider.max_value=32 if n!="Rotate" else 180
   slider.step=.25
   slider.value=1
   slider.value_changed.connect(func(v): amount=v)
   col.add_child(slider)
   _button(col,"Apply "+n.to_lower(),_transform.bind(n))
  "Anchor": _button(col,"Toggle anchored",_anchor)
  "Collision": _button(col,"Toggle collision",_collision)
  "Material":
   for m in MATERIALS: _button(col,m,_material.bind(m))
  "Surface":
   _button(col,"Smooth surface",_surface.bind(true))
   _button(col,"Flat surface",_surface.bind(false))
  "Mesh":
   for m in ["Box","Sphere","Cylinder","Capsule","Torus"]: _button(col,m,_mesh.bind(m))
  "Texture": _button(col,"Choose image texture",_choose_texture)
  "Weld": _button(col,"Weld selected parts",_weld_selected)
  "Lighting": _button(col,"Add point light",_light)
  "Decorate": _button(col,"Add sparkle particles",_particles)

func _description(n:String)->String:
 var d={"Move":"Move selected objects along an axis.","Resize":"Change selected object dimensions.","Rotate":"Rotate selected objects.","Paint":"Apply a color to selected objects.","Surface":"Choose surface shading.","Material":"Set material appearance.","Anchor":"Toggle anchoring.","Collision":"Toggle collision.","New Part":"Create a primitive part.","Mesh":"Change the selected mesh.","Texture":"Texture controls.","Weld":"Connect two selected parts.","Lighting":"Add lighting to selected parts.","Decorate":"Add decorative effects."}
 return d.get(n,"F3X tool")

func _button(parent:VBoxContainer,t:String,fn:Callable):
 var b=Button.new()
 b.text=t
 b.pressed.connect(fn)
 parent.add_child(b)

func _axes(parent:VBoxContainer):
 var row=HBoxContainer.new()
 parent.add_child(row)
 for a in ["X","Y","Z"]:
  var b=Button.new()
  b.text=a
  b.toggle_mode=true
  b.button_pressed=(a==axis)
  b.pressed.connect(_axis.bind(a,row))
  row.add_child(b)

func _axis(a:String,row:HBoxContainer):
 axis=a
 for b in row.get_children(): b.button_pressed=(b.text==a)

func _new_part(shape_name:String="Block"):
 var p=RigidBody3D.new()
 p.name="Part"
 p.freeze=true
 var mesh=MeshInstance3D.new()
 mesh.name="Geometry"
 match shape_name:
  "Sphere": mesh.mesh=SphereMesh.new()
  "Cylinder": mesh.mesh=CylinderMesh.new()
  "Wedge": mesh.mesh=PrismMesh.new()
  _: mesh.mesh=BoxMesh.new()
 var m=StandardMaterial3D.new()
 m.albedo_color=color
 mesh.material_override=m
 p.add_child(mesh)
 var cs=CollisionShape3D.new()
 cs.name="Collision"
 var bs=BoxShape3D.new()
 bs.size=Vector3.ONE
 cs.shape=bs
 p.add_child(cs)
 p.set_meta("shape",shape_name)
 p.set_meta("anchored",true)
 p.set_meta("collision",true)
 p.position=_snap(pivot+Vector3.UP*.5)
 add_child(p)
 parts.append(p)
 _select(p)
 _save_history()
 _refresh_explorer()
 _status("Created "+shape_name)

func _snap(v:Vector3)->Vector3:
 return Vector3(round(v.x),round(v.y),round(v.z))

func _select(p:Node3D, additive:bool=false):
 if not additive: selected_items.clear()
 if p != null:
  if additive and selected_items.has(p):
   selected_items.erase(p)
  elif not selected_items.has(p):
   selected_items.append(p)
 selected=selected_items.back() if not selected_items.is_empty() else null
 inspector.visible=(selected!=null)
 _refresh_selection_visuals()
 if selected!=null: _inspector_contents()
 _refresh_explorer()
 _update_action_buttons()

func _targets()->Array[Node3D]:
 var result:Array[Node3D]=[]
 for p in selected_items:
  if is_instance_valid(p): result.append(p)
 if result.is_empty() and is_instance_valid(selected): result.append(selected)
 return result

func _refresh_selection_visuals():
 var highlight=StandardMaterial3D.new()
 highlight.albedo_color=Color(0.25,0.62,1.0,0.22)
 highlight.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
 highlight.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
 for p in parts:
  if not is_instance_valid(p): continue
  var mesh=p.get_node_or_null("Geometry") as MeshInstance3D
  if mesh: mesh.material_overlay=highlight if selected_items.has(p) else null

func _inspector_contents():
 for c in inspector.get_children(): c.queue_free()
 var col=VBoxContainer.new()
 inspector.add_child(col)
 var head=HBoxContainer.new()
 col.add_child(head)
 var title=Label.new()
 title.text="Properties"
 title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 head.add_child(title)
 var close=Button.new()
 close.text="×"
 close.pressed.connect(func(): inspector.visible=false)
 head.add_child(close)
 if not is_instance_valid(selected): return
 var name_edit=LineEdit.new()
 name_edit.text=selected.name
 name_edit.text_submitted.connect(func(v): selected.name=v; _refresh_explorer())
 col.add_child(name_edit)
 _button(col,"Position: "+str(selected.position),func(): _status("Use Move tool to position"))
 _button(col,"Anchored: "+str(selected.get_meta("anchored",true)),_anchor)
 _button(col,"Collision: "+str(selected.get_meta("collision",true)),_collision)
 _button(col,"Delete",_delete)

func _hit(pos:Vector2)->Dictionary:
 var from=camera.project_ray_origin(pos)
 return get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from,from+camera.project_ray_normal(pos)*1000))

func _unhandled_input(e):
 if e is InputEventMouseButton:
  if e.button_index==MOUSE_BUTTON_RIGHT: orbit=e.pressed
  elif e.button_index==MOUSE_BUTTON_MIDDLE: pan=e.pressed
  elif e.button_index==MOUSE_BUTTON_WHEEL_UP and e.pressed: distance=max(2.0,distance*.88); _camera()
  elif e.button_index==MOUSE_BUTTON_WHEEL_DOWN and e.pressed: distance=min(300.0,distance*1.13); _camera()
  elif e.button_index==MOUSE_BUTTON_LEFT and e.pressed and not orbit and not pan:
   if frame_select_enabled: _begin_frame_selection(e.position)
   else: _click(e.position)
  elif e.button_index==MOUSE_BUTTON_LEFT and not e.pressed and frame_dragging:
   _finish_frame_selection(e.position)
 if e is InputEventMouseMotion:
  if frame_dragging:
   _update_frame_selection(e.position)
  elif orbit:
   yaw-=e.relative.x*.005
   pitch=clamp(pitch-e.relative.y*.005,deg_to_rad(-85),deg_to_rad(-5))
   _camera()
  elif pan:
   pivot+=(-camera.global_basis.x*e.relative.x+camera.global_basis.y*e.relative.y)*distance*.0018
   _camera()
 if e is InputEventScreenTouch:
  if e.pressed and frame_select_enabled: _begin_frame_selection(e.position)
  elif not e.pressed and frame_dragging: _finish_frame_selection(e.position)
 if e is InputEventScreenDrag and frame_dragging:
  _update_frame_selection(e.position)
 if e is InputEventKey and e.pressed and not e.echo: _hotkey(e)

func _begin_frame_selection(pos:Vector2):
 frame_dragging=true
 frame_start=pos
 selection_frame.position=pos
 selection_frame.size=Vector2.ZERO
 selection_frame.visible=true

func _update_frame_selection(pos:Vector2):
 if not frame_dragging: return
 var rect=Rect2(frame_start,pos-frame_start).abs()
 selection_frame.position=rect.position
 selection_frame.size=rect.size

func _finish_frame_selection(pos:Vector2):
 if not frame_dragging: return
 _update_frame_selection(pos)
 var rect=Rect2(frame_start,pos-frame_start).abs()
 frame_dragging=false
 selection_frame.visible=false
 if rect.size.x<4 or rect.size.y<4: return
 _select_parts_in_screen_rect(rect)

func _select_parts_in_screen_rect(rect:Rect2):
 var found:Array[Node3D]=[]
 for part in parts:
  if not is_instance_valid(part): continue
  var geometry=part.get_node_or_null("Geometry") as MeshInstance3D
  if geometry==null: continue
  var world_aabb=geometry.global_transform * geometry.get_aabb()
  var screen_min=Vector2(INF,INF)
  var screen_max=Vector2(-INF,-INF)
  var has_front_corner=false
  for x in [world_aabb.position.x,world_aabb.end.x]:
   for y in [world_aabb.position.y,world_aabb.end.y]:
    for z in [world_aabb.position.z,world_aabb.end.z]:
     var corner=Vector3(x,y,z)
     if camera.is_position_behind(corner): continue
     has_front_corner=true
     var screen_point=camera.unproject_position(corner)
     screen_min=screen_min.min(screen_point)
     screen_max=screen_max.max(screen_point)
  if not has_front_corner: continue
  var projected=Rect2(screen_min,screen_max-screen_min)
  if projected.intersects(rect): found.append(part)
 if not multi_select_enabled: selected_items.clear()
 for part in found:
  if not selected_items.has(part): selected_items.append(part)
 selected=selected_items.back() if not selected_items.is_empty() else null
 inspector.visible=(selected!=null)
 _refresh_selection_visuals()
 if selected!=null: _inspector_contents()
 _refresh_explorer()
 _update_action_buttons()
 _status("Frame selected %d part(s)" % found.size())

func _camera():
 var dir=Vector3(cos(pitch)*sin(yaw),-sin(pitch),cos(pitch)*cos(yaw))
 camera.global_position=pivot+dir*distance
 camera.look_at(pivot,Vector3.UP)

func _process(_dt):
 var move=Vector3.ZERO
 if Input.is_key_pressed(KEY_W): move-=camera.global_basis.z
 if Input.is_key_pressed(KEY_S): move+=camera.global_basis.z
 if Input.is_key_pressed(KEY_A): move-=camera.global_basis.x
 if Input.is_key_pressed(KEY_D): move+=camera.global_basis.x
 if Input.is_key_pressed(KEY_E): move+=Vector3.UP
 if Input.is_key_pressed(KEY_Q): move-=Vector3.UP
 if move.length()>0: pivot+=move.normalized()*.18; _camera()

func _hotkey(e:InputEventKey):
 if e.shift_pressed:
  match e.keycode:
   KEY_Z: _undo()
   KEY_Y: _redo()
   KEY_X: _delete()
   KEY_C: _clone()
   KEY_P: _export()
   KEY_H: _toggle_explorer()
   KEY_G: _group_selected("Model")
   KEY_F: _group_selected("Folder")
   KEY_U: _ungroup_selected()
  return
 var keys={KEY_Z:"Move",KEY_X:"Resize",KEY_C:"Rotate",KEY_V:"Paint",KEY_B:"Surface",KEY_N:"Material",KEY_M:"Anchor",KEY_K:"Collision",KEY_J:"New Part",KEY_H:"Mesh",KEY_G:"Texture",KEY_F:"Weld",KEY_U:"Lighting",KEY_P:"Decorate"}
 if keys.has(e.keycode): _set_tool(keys[e.keycode])

func _click(pos:Vector2):
 var h=_hit(pos)
 if h.is_empty():
  if not Input.is_key_pressed(KEY_SHIFT): _select(null)
  return
 var obj=h.collider
 if parts.has(obj):
  _select(obj,multi_select_enabled or Input.is_key_pressed(KEY_SHIFT))
  match active_tool:
   "Delete": _delete()
   "Clone": _clone()
   "Paint": _paint(color)
   "Anchor": _anchor()
   "Collision": _collision()
   "Resize": _transform("Resize")
   "Rotate": _transform("Rotate")
   "New Part": _new_part()
   _: _status("Selected "+obj.name)
 elif active_tool=="New Part": _new_part()

func _transform(kind:String):
 var targets=_targets()
 if targets.is_empty(): _status("Select a part first"); return
 var a=Vector3.RIGHT if axis=="X" else (Vector3.UP if axis=="Y" else Vector3.BACK)
 for target in targets:
  if kind=="Move": target.position=_snap(target.position+a*amount)
  elif kind=="Rotate": target.rotate(a,deg_to_rad(amount))
  elif kind=="Resize":
   var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
   if mesh and mesh.mesh is BoxMesh:
    var size=(mesh.mesh as BoxMesh).size+a*amount
    (mesh.mesh as BoxMesh).size=size.max(Vector3(.1,.1,.1))
   var cs=target.get_node_or_null("Collision") as CollisionShape3D
   if cs and cs.shape is BoxShape3D:
    var size=(cs.shape as BoxShape3D).size+a*amount
    (cs.shape as BoxShape3D).size=size.max(Vector3(.1,.1,.1))
 _save_history()
 _inspector_contents()
 _status(kind+" applied")

func _paint(c:Color):
 color=c
 var targets=_targets()
 if targets.is_empty(): _status("Color selected"); return
 for target in targets:
  var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
  if mesh:
   var m=StandardMaterial3D.new()
   m.albedo_color=c
   mesh.material_override=m
 _save_history()
 _status("Paint applied")

func _anchor():
 for target in _targets():
  var anchored=not bool(target.get_meta("anchored",true))
  target.set_meta("anchored",anchored)
  if target is RigidBody3D: target.freeze=anchored
 _save_history()
 _inspector_contents()
 _status("Anchored: "+str(selected.get_meta("anchored")))

func _collision():
 for target in _targets():
  var enabled=not bool(target.get_meta("collision",true))
  target.set_meta("collision",enabled)
  var cs=target.get_node_or_null("Collision") as CollisionShape3D
  if cs: cs.disabled=not enabled
 _save_history()
 _inspector_contents()

func _material(kind:String):
 var targets=_targets()
 if targets.is_empty(): return
 for target in targets:
  var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
  if not mesh: continue
  var m=StandardMaterial3D.new()
  m.albedo_color=color
  match kind:
   "Metallic": m.metallic=.85; m.roughness=.2
   "Rough": m.roughness=1
   "Glass": m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA; m.albedo_color.a=.4
   "Emissive": m.emission_enabled=true; m.emission=color
  mesh.material_override=m
 _save_history()

func _mesh(kind:String):
 var targets=_targets()
 if targets.is_empty(): return
 for target in targets:
  var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
  if not mesh: continue
  match kind:
   "Sphere": mesh.mesh=SphereMesh.new()
   "Cylinder": mesh.mesh=CylinderMesh.new()
   "Capsule": mesh.mesh=CapsuleMesh.new()
   "Torus": mesh.mesh=TorusMesh.new()
   _: mesh.mesh=BoxMesh.new()
  target.set_meta("shape",kind)
 _save_history()

func _surface(smooth:bool):
 for target in _targets():
  var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
  if mesh:
   var material=mesh.material_override as StandardMaterial3D
   if material:
    material.roughness=0.35 if smooth else 1.0
 _save_history()

func _choose_texture():
 var dialog=FileDialog.new()
 dialog.title="Choose a texture image"
 dialog.file_mode=FileDialog.FILE_MODE_OPEN_FILE
 dialog.access=FileDialog.ACCESS_FILESYSTEM
 dialog.filters=PackedStringArray(["*.png, *.jpg, *.jpeg, *.webp ; Image files"])
 dialog.file_selected.connect(_apply_texture_file)
 ui_layer.add_child(dialog)
 dialog.popup_centered(Vector2i(720,520))

func _apply_texture_file(path:String):
 var image=Image.load_from_file(path)
 if image==null or image.is_empty():
  _status("Could not read selected image")
  return
 var texture=ImageTexture.create_from_image(image)
 for target in _targets():
  var mesh=target.get_node_or_null("Geometry") as MeshInstance3D
  if not mesh: continue
  var material=mesh.material_override as StandardMaterial3D
  if material==null:
   material=StandardMaterial3D.new()
   material.albedo_color=color
  material.albedo_texture=texture
  mesh.material_override=material
 _save_history()
 _status("Texture applied")

func _weld_selected():
 var targets=_targets()
 if targets.size()!=2:
  _status("Select exactly two parts with Shift-click")
  return
 var joint=Generic6DOFJoint3D.new()
 joint.name="F3XWeld"
 add_child(joint)
 joint.global_position=(targets[0].global_position+targets[1].global_position)*0.5
 joint.node_a=joint.get_path_to(targets[0])
 joint.node_b=joint.get_path_to(targets[1])
 for axis_name in ["x","y","z"]:
  joint.set("linear_limit_"+axis_name+"/enabled",true)
  joint.set("linear_limit_"+axis_name+"/lower_distance",0.0)
  joint.set("linear_limit_"+axis_name+"/upper_distance",0.0)
  joint.set("angular_limit_"+axis_name+"/enabled",true)
  joint.set("angular_limit_"+axis_name+"/lower_angle",0.0)
  joint.set("angular_limit_"+axis_name+"/upper_angle",0.0)
 joint.exclude_nodes_from_collision=true
 _save_history()
 _status("Weld created")

func _light():
 for target in _targets():
  if target.get_node_or_null("F3XPointLight"): continue
  var l=OmniLight3D.new()
  l.name="F3XPointLight"
  l.position=Vector3(0,1,0)
  target.add_child(l)
 _save_history()

func _particles():
 for target in _targets():
  if target.get_node_or_null("F3XDecorativeParticles"): continue
  var p=GPUParticles3D.new()
  p.name="F3XDecorativeParticles"
  p.amount=24
  p.lifetime=1.5
  var process=ParticleProcessMaterial.new()
  process.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
  process.emission_sphere_radius=.35
  process.initial_velocity_min=.4
  process.initial_velocity_max=1.2
  process.gravity=Vector3(0,.4,0)
  p.process_material=process
  var particle_mesh=SphereMesh.new()
  particle_mesh.radius=.05
  particle_mesh.height=.1
  p.draw_pass_1=particle_mesh
  target.add_child(p)
 _save_history()

func _clear_all():
 if parts.is_empty():
  _status("Workspace is already empty")
  return
 var confirmation=ConfirmationDialog.new()
 confirmation.title="Clear all parts?"
 confirmation.dialog_text="Delete every created part from the workspace? This can be undone with Undo."
 confirmation.confirmed.connect(func():
  for p in parts:
   if is_instance_valid(p): p.queue_free()
  parts.clear()
  for child in get_children():
   if child is Node3D and (child.name=="Model" or child.name=="Folder"):
    child.queue_free()
  selected_items.clear()
  selected=null
  inspector.visible=false
  _save_history()
  _refresh_selection_visuals()
  _refresh_explorer()
  _status("All parts cleared")
  confirmation.queue_free())
 confirmation.canceled.connect(func(): confirmation.queue_free())
 ui_layer.add_child(confirmation)
 confirmation.popup_centered()

func _delete():
 var targets=_targets()
 if targets.is_empty(): return
 for target in targets:
  parts.erase(target)
  target.queue_free()
 selected_items.clear()
 selected=null
 inspector.visible=false
 _refresh_selection_visuals()
 _save_history()
 _refresh_explorer()
 _status("Deleted part")

func _clone():
 var targets=_targets()
 if targets.is_empty(): _status("Select a part first"); return
 var clones:Array[Node3D]=[]
 for target in targets:
  var data=_part_data(target)
  data["position"]=[target.position.x+2,target.position.y,target.position.z]
  var p=_part_from_data(data)
  add_child(p)
  parts.append(p)
  clones.append(p)
 selected_items=clones
 selected=clones.back()
 inspector.visible=true
 _refresh_selection_visuals()
 _inspector_contents()
 _save_history()
 _refresh_explorer()
 _status("Cloned %d part(s)" % clones.size())

func _part_data(p:Node3D)->Dictionary:
 var mesh=p.get_node_or_null("Geometry") as MeshInstance3D
 var shape=str(p.get_meta("shape","Block"))
 var size=Vector3.ONE
 var material_data={}
 if mesh:
  if mesh.mesh is BoxMesh: size=(mesh.mesh as BoxMesh).size
  elif mesh.mesh is PrismMesh: size=(mesh.mesh as PrismMesh).size
  elif mesh.mesh is SphereMesh:
   var sm=mesh.mesh as SphereMesh
   size=Vector3(sm.radius*2.0,sm.height,sm.radius*2.0)
   shape="Sphere"
  elif mesh.mesh is CylinderMesh:
   var cm=mesh.mesh as CylinderMesh
   size=Vector3(cm.top_radius*2.0,cm.height,cm.bottom_radius*2.0)
   shape="Cylinder"
  elif mesh.mesh is CapsuleMesh:
   var cm=mesh.mesh as CapsuleMesh
   size=Vector3(cm.radius*2.0,cm.height,cm.radius*2.0)
   shape="Capsule"
  if mesh.material_override is StandardMaterial3D:
   var m=mesh.material_override as StandardMaterial3D
   material_data={"color":m.albedo_color.to_html(true),"metallic":m.metallic,"roughness":m.roughness,"transparency":int(m.transparency),"emission_enabled":m.emission_enabled,"emission":m.emission.to_html(true)}
   if m.albedo_texture:
    var image=m.albedo_texture.get_image()
    if image and not image.is_empty():
     material_data["texture_png"]=Marshalls.raw_to_base64(image.save_png_to_buffer())
 var parent_name=""
 if p.get_parent()!=self: parent_name=p.get_parent().name
 return {
  "name":p.name,
  "position":[p.position.x,p.position.y,p.position.z],
  "rotation":[p.rotation.x,p.rotation.y,p.rotation.z],
  "scale":[p.scale.x,p.scale.y,p.scale.z],
  "shape":shape,
  "mesh_size":[size.x,size.y,size.z],
  "material":material_data,
  "color":material_data.get("color","#d8e1e8"),
  "anchored":bool(p.get_meta("anchored",true)),
  "collision":bool(p.get_meta("collision",true)),
  "group":parent_name,
  "point_light":p.get_node_or_null("F3XPointLight")!=null,
  "particles":p.get_node_or_null("F3XDecorativeParticles")!=null
}

func _part_from_data(d:Dictionary)->Node3D:
 var p=RigidBody3D.new()
 p.name=str(d.get("name","Part"))
 var mesh=MeshInstance3D.new()
 mesh.name="Geometry"
 var shape_name=str(d.get("shape","Block"))
 var size=_vec(d.get("mesh_size",[1,1,1]))
 match shape_name:
  "Sphere":
   var sm=SphereMesh.new()
   sm.radius=max(.05,size.x*.5)
   sm.height=max(.1,size.y)
   mesh.mesh=sm
  "Cylinder":
   var cm=CylinderMesh.new()
   cm.top_radius=max(.05,size.x*.5)
   cm.bottom_radius=max(.05,size.z*.5)
   cm.height=max(.1,size.y)
   mesh.mesh=cm
  "Capsule":
   var cm=CapsuleMesh.new()
   cm.radius=max(.05,size.x*.5)
   cm.height=max(.1,size.y)
   mesh.mesh=cm
  "Wedge":
   var pm=PrismMesh.new()
   pm.size=size
   mesh.mesh=pm
  _:
   var bm=BoxMesh.new()
   bm.size=size
   mesh.mesh=bm
 var md=d.get("material",{})
 var m=StandardMaterial3D.new()
 if md is Dictionary:
  m.albedo_color=Color(str(md.get("color",d.get("color","#d8e1e8"))))
  m.metallic=float(md.get("metallic",0.0))
  m.roughness=float(md.get("roughness",.7))
  m.transparency=int(md.get("transparency",0))
  m.emission_enabled=bool(md.get("emission_enabled",false))
  m.emission=Color(str(md.get("emission","#000000")))
  if md.has("texture_png"):
   var image=Image.new()
   var bytes=Marshalls.base64_to_raw(str(md["texture_png"]))
   if image.load_png_from_buffer(bytes)==OK:
    m.albedo_texture=ImageTexture.create_from_image(image)
 else:
  m.albedo_color=Color(str(d.get("color","#d8e1e8")))
 mesh.material_override=m
 p.add_child(mesh)
 var cs=CollisionShape3D.new()
 cs.name="Collision"
 var bs=BoxShape3D.new()
 bs.size=size
 cs.shape=bs
 cs.disabled=not bool(d.get("collision",true))
 p.add_child(cs)
 p.position=_vec(d.get("position",[0,.5,0]))
 p.rotation=_vec(d.get("rotation",[0,0,0]))
 p.scale=_vec(d.get("scale",[1,1,1]))
 p.set_meta("shape",shape_name)
 p.set_meta("anchored",bool(d.get("anchored",true)))
 p.freeze=bool(d.get("anchored",true))
 p.set_meta("collision",bool(d.get("collision",true)))
 if bool(d.get("point_light",false)):
  var light=OmniLight3D.new()
  light.name="F3XPointLight"
  light.position=Vector3(0,1,0)
  p.add_child(light)
 if bool(d.get("particles",false)):
  var particles=GPUParticles3D.new()
  particles.name="F3XDecorativeParticles"
  particles.amount=24
  particles.lifetime=1.5
  var process=ParticleProcessMaterial.new()
  process.emission_shape=ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
  process.emission_sphere_radius=.35
  process.initial_velocity_min=.4
  process.initial_velocity_max=1.2
  process.gravity=Vector3(0,.4,0)
  particles.process_material=process
  var particle_mesh=SphereMesh.new()
  particle_mesh.radius=.05
  particle_mesh.height=.1
  particles.draw_pass_1=particle_mesh
  p.add_child(particles)
 return p

func _vec(a:Array)->Vector3: return Vector3(float(a[0]),float(a[1]),float(a[2]))

func _workspace(selection_only:bool=false)->Dictionary:
 var items=[]
 var source=_targets() if selection_only else parts
 for p in source:
  if is_instance_valid(p): items.append(_part_data(p))
 return {"format":"f3x-godot-workspace","version":1,"items":items}

func _save_history():
 if restoring: return
 undo_stack.append(_workspace())
 if undo_stack.size()>80: undo_stack.pop_front()
 redo_stack.clear()

func _restore(data:Dictionary):
 restoring=true
 selected_items.clear()
 selected=null
 for p in parts:
  if is_instance_valid(p): p.queue_free()
 parts.clear()
 var groups={}
 for d in data.get("items",[]):
  if d is Dictionary:
   var p=_part_from_data(d)
   add_child(p)
   parts.append(p)
   var group_name=str(d.get("group",""))
   if not group_name.is_empty():
    if not groups.has(group_name):
     var group=Node3D.new()
     group.name=group_name
     add_child(group)
     groups[group_name]=group
    p.reparent(groups[group_name],true)
 restoring=false
 inspector.visible=false
 _refresh_explorer()

func _undo():
 if undo_stack.size()<2: _status("Nothing to undo"); return
 redo_stack.append(undo_stack.pop_back())
 _restore(undo_stack.back())
 _status("Undo")

func _redo():
 if redo_stack.is_empty(): _status("Nothing to redo"); return
 var d=redo_stack.pop_back()
 undo_stack.append(d)
 _restore(d)
 _status("Redo")

func _export():
 var d=AcceptDialog.new()
 d.title="Export workspace JSON"
 d.dialog_text="Export selected objects as Godot workspace JSON. This is separate from original F3X and Buildverse formats."
 ui_layer.add_child(d)
 var edit=TextEdit.new()
 edit.custom_minimum_size=Vector2(560,300)
 edit.text=JSON.stringify(_workspace(true),"  ")
 d.add_child(edit)
 var copy=Button.new()
 copy.text="Copy JSON"
 copy.pressed.connect(func(): DisplayServer.clipboard_set(edit.text); _status("JSON copied"))
 d.add_child(copy)
 d.popup_centered(Vector2i(600,430))

func _import():
 var d=AcceptDialog.new()
 d.title="Import workspace JSON"
 d.dialog_text="Paste a Godot workspace JSON document. F3X and Buildverse serializers are distinct formats."
 ui_layer.add_child(d)
 var edit=TextEdit.new()
 edit.custom_minimum_size=Vector2(560,300)
 d.add_child(edit)
 var load=Button.new()
 load.text="Import"
 load.pressed.connect(func():
  var parsed=JSON.parse_string(edit.text)
  if parsed is Dictionary and parsed.get("format","")=="f3x-godot-workspace":
   _restore(parsed); _save_history(); _status("Workspace imported")
  else: _status("Unsupported JSON format")
  d.queue_free())
 d.add_child(load)
 d.popup_centered(Vector2i(600,430))

func _toggle_explorer():
 if is_instance_valid(explorer):
  explorer.visible=not explorer.visible
  _refresh_explorer()
  return
 explorer=PanelContainer.new()
 explorer.position=Vector2(16,70)
 explorer.custom_minimum_size=Vector2(245,340)
 explorer.add_theme_stylebox_override("panel",_style(Color("#202630")))
 ui_layer.add_child(explorer)
 _refresh_explorer()

func _refresh_explorer():
 if not is_instance_valid(explorer): return
 for c in explorer.get_children(): c.queue_free()
 var col=VBoxContainer.new()
 explorer.add_child(col)
 var head=HBoxContainer.new()
 col.add_child(head)
 var title=Label.new()
 title.text="Explorer"
 title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 head.add_child(title)
 var close=Button.new()
 close.text="×"
 close.pressed.connect(func(): explorer.queue_free())
 head.add_child(close)
 var list=ItemList.new()
 list.custom_minimum_size=Vector2(220,265)
 list.add_item("Workspace")
 for p in parts:
  if is_instance_valid(p): list.add_item("  "+p.name)
 list.item_selected.connect(_explorer_select)
 col.add_child(list)
 _button(col,"Import JSON",_import)
 _button(col,"Group as Model · Shift-G",_group_selected.bind("Model"))
 _button(col,"Group as Folder · Shift-F",_group_selected.bind("Folder"))
 _button(col,"Ungroup · Shift-U",_ungroup_selected)
 _button(col,"Properties",func(): inspector.visible=true)

func _explorer_select(i:int):
 if i>0 and i-1<parts.size(): _select(parts[i-1])

func _group_selected(group_type:String):
 var targets=_targets()
 if targets.size()<2: _status("Select at least two parts to group"); return
 var group=Node3D.new()
 group.name=group_type
 add_child(group)
 for target in targets: target.reparent(group,true)
 _save_history()
 _refresh_explorer()
 _status("Grouped %d parts as %s" % [targets.size(),group_type])

func _ungroup_selected():
 var targets=_targets()
 var groups:Array[Node]=[]
 for target in targets:
  var parent=target.get_parent()
  if parent!=self and not groups.has(parent):
   target.reparent(self,true)
   if parent.get_child_count()==0: groups.append(parent)
 for group in groups: group.queue_free()
 _save_history()
 _refresh_explorer()
 _status("Ungrouped selection")

func _help():
 var d=AcceptDialog.new()
 d.title="Building Tools by F3X"
 d.dialog_text="Z Move · X Resize · C Rotate · V Paint · B Surface · N Material · M Anchor · K Collision · J New Part · H Mesh · G Texture · F Weld · U Lighting · P Decorate\nShift-Z Undo · Shift-Y Redo · Shift-X Delete · Shift-P Export · Shift-C Clone · Shift-H Explorer · Shift-G Model · Shift-F Folder · Shift-U Ungroup\nRight mouse orbit · Middle mouse pan · Wheel zoom · WASD/QE move camera."
 get_child(0).add_child(d)
 d.popup_centered(Vector2i(560,300))
