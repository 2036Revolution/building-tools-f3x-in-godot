extends Node3D

const GRID_SIZE := 1.0
const BASE_SIZE := 100.0
const MOVE_SPEED := 14.0
const LOOK_SENSITIVITY := 0.0025

var camera: Camera3D
var selected: RigidBody3D
var tool := "Select"
var parts: Array[RigidBody3D] = []
var palette_index := 0
var colors := [Color("#d8e1e8"), Color("#e85d5d"), Color("#4c9be8"), Color("#59b879"), Color("#f1c75b"), Color("#9b78d0")]
var status_label: Label
var tool_buttons: Dictionary = {}
var move_target: RigidBody3D

func _ready() -> void:
	_build_world()
	_build_ui()
	_set_status("Ready · Select a tool, then click the baseplate. Right-click to look around.")

func _build_world() -> void:
	var env := WorldEnvironment.new()
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color("#171d29")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("#b9c9df")
	environment.ambient_light_energy = 0.65
	env.environment = environment
	add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-55, -35, 0)
	sun.light_energy = 1.2
	add_child(sun)

	var ground := StaticBody3D.new()
	ground.name = "Baseplate"
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(BASE_SIZE, 1.0, BASE_SIZE)
	mesh.mesh = box
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("#536579")
	mat.roughness = 0.92
	mesh.material_override = mat
	ground.add_child(mesh)
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = box.size
	collision.shape = shape
	ground.add_child(collision)
	ground.position.y = -0.5
	add_child(ground)

	var grid := MeshInstance3D.new()
	var im := ImmediateMesh.new()
	im.surface_begin(Mesh.PRIMITIVE_LINES)
	for n in range(-50, 51):
		var alpha := 0.28 if n % 5 == 0 else 0.11
		im.surface_set_color(Color(0.78, 0.86, 0.96, alpha))
		im.surface_add_vertex(Vector3(n, 0.012, -50))
		im.surface_add_vertex(Vector3(n, 0.012, 50))
		im.surface_add_vertex(Vector3(-50, 0.012, n))
		im.surface_add_vertex(Vector3(50, 0.012, n))
	im.surface_end()
	grid.mesh = im
	var grid_mat := StandardMaterial3D.new()
	grid_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	grid_mat.vertex_color_use_as_albedo = true
	grid_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	grid.material_override = grid_mat
	add_child(grid)

	camera = Camera3D.new()
	camera.position = Vector3(13, 13, 17)
	camera.look_at(Vector3.ZERO, Vector3.UP)
	camera.current = true
	camera.fov = 70
	add_child(camera)

func _build_ui() -> void:
	var ui := CanvasLayer.new()
	add_child(ui)
	var top := PanelContainer.new()
	top.anchor_right = 1.0
	top.offset_bottom = 64
	top.add_theme_stylebox_override("panel", _panel_style(Color("#171d29ee"), 0))
	ui.add_child(top)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 7)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	top.add_child(row)
	var brand := Label.new()
	brand.text = "  F3X  "
	brand.add_theme_font_size_override("font_size", 22)
	brand.add_theme_color_override("font_color", Color("#f2f5fa"))
	row.add_child(brand)
	for name in ["Select", "Move", "Resize", "Rotate", "Paint", "Delete", "Clone"]:
		_add_tool(row, name)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(spacer)
	_add_action(row, "−", _resize_selected.bind(0.8))
	_add_action(row, "+", _resize_selected.bind(1.25))
	_add_action(row, "↶", _rotate_selected.bind(-15.0))
	_add_action(row, "↷", _rotate_selected.bind(15.0))
	_add_action(row, "Clear", _clear_parts)

	var info := PanelContainer.new()
	info.anchor_top = 1
	info.anchor_bottom = 1
	info.offset_left = 12
	info.offset_top = -78
	info.offset_right = 500
	info.offset_bottom = -12
	info.add_theme_stylebox_override("panel", _panel_style(Color("#171d29e8"), 10))
	ui.add_child(info)
	var info_col := VBoxContainer.new()
	info.add_child(info_col)
	status_label = Label.new()
	status_label.add_theme_color_override("font_color", Color("#f2f5fa"))
	info_col.add_child(status_label)
	var help := Label.new()
	help.text = "WASD move · Q/E down/up · Right-click + mouse look · Scroll zoom"
	help.add_theme_font_size_override("font_size", 12)
	help.add_theme_color_override("font_color", Color("#bac6d6"))
	info_col.add_child(help)

	var right := PanelContainer.new()
	right.anchor_left = 1
	right.anchor_right = 1
	right.anchor_top = 1
	right.anchor_bottom = 1
	right.offset_left = -205
	right.offset_top = -116
	right.offset_right = -12
	right.offset_bottom = -12
	right.add_theme_stylebox_override("panel", _panel_style(Color("#171d29e8"), 10))
	ui.add_child(right)
	var right_col := VBoxContainer.new()
	right.add_child(right_col)
	var title := Label.new()
	title.text = "BUILDVERSE"
	title.add_theme_font_size_override("font_size", 13)
	title.add_theme_color_override("font_color", Color("#a8c7ff"))
	right_col.add_child(title)
	var plugin := CheckButton.new()
	plugin.text = "Buildverse Plugin Version"
	plugin.button_pressed = true
	plugin.toggled.connect(func(on: bool): _set_status("Buildverse Plugin Version " + ("enabled" if on else "disabled") + " · plugin connection is not implemented yet."))
	right_col.add_child(plugin)
	var add := Button.new()
	add.text = "＋  Create Part"
	add.pressed.connect(_create_part_in_front)
	right_col.add_child(add)
	_update_tool_buttons()

func _panel_style(color: Color, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = color
	style.set_corner_radius_all(radius)
	style.content_margin_left = 10
	style.content_margin_right = 10
	style.content_margin_top = 7
	style.content_margin_bottom = 7
	return style

func _add_tool(parent: HBoxContainer, name: String) -> void:
	var button := Button.new()
	button.text = name
	button.toggle_mode = true
	button.custom_minimum_size = Vector2(68, 38)
	button.pressed.connect(_set_tool.bind(name))
	parent.add_child(button)
	tool_buttons[name] = button

func _add_action(parent: HBoxContainer, label: String, callback: Callable) -> void:
	var button := Button.new()
	button.text = label
	button.custom_minimum_size = Vector2(42, 36)
	button.pressed.connect(callback)
	parent.add_child(button)

func _set_tool(name: String) -> void:
	tool = name
	_update_tool_buttons()
	_set_status(name + " tool selected.")

func _update_tool_buttons() -> void:
	for name in tool_buttons:
		tool_buttons[name].button_pressed = name == tool

func _set_status(message: String) -> void:
	if is_instance_valid(status_label):
		status_label.text = message

func _input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_RIGHT:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if event.pressed else Input.MOUSE_MODE_VISIBLE
		elif event.button_index == MOUSE_BUTTON_WHEEL_UP and event.pressed:
			camera.position += -camera.global_basis.z * 1.5
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN and event.pressed:
			camera.position += camera.global_basis.z * 1.5
		elif event.button_index == MOUSE_BUTTON_LEFT and event.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			_handle_click(event.position)
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		rotate_y(-event.relative.x * LOOK_SENSITIVITY)
		camera.rotate_x(-event.relative.y * LOOK_SENSITIVITY)
		camera.rotation.x = clamp(camera.rotation.x, deg_to_rad(-85), deg_to_rad(85))

func _process(delta: float) -> void:
	var direction := Vector3.ZERO
	if Input.is_key_pressed(KEY_W): direction += -global_basis.z
	if Input.is_key_pressed(KEY_S): direction += global_basis.z
	if Input.is_key_pressed(KEY_D): direction += global_basis.x
	if Input.is_key_pressed(KEY_A): direction -= global_basis.x
	if Input.is_key_pressed(KEY_E): direction += Vector3.UP
	if Input.is_key_pressed(KEY_Q): direction -= Vector3.UP
	if direction.length() > 0:
		global_position += direction.normalized() * 14.0 * delta

func _ray_hit(screen_pos: Vector2) -> Dictionary:
	var origin := camera.project_ray_origin(screen_pos)
	var end := origin + camera.project_ray_normal(screen_pos) * 1000.0
	return get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(origin, end))

func _handle_click(screen_pos: Vector2) -> void:
	var hit := _ray_hit(screen_pos)
	if hit.is_empty():
		return
	var collider = hit.collider
	if collider is RigidBody3D:
		selected = collider
		match tool:
			"Delete": _delete_selected()
			"Clone": _clone_selected()
			"Paint": _paint_selected()
			"Move":
				move_target = selected
				_set_status("Move: click the destination on the baseplate.")
			"Resize": _resize_selected(1.25)
			"Rotate": _rotate_selected(15.0)
			_: _set_status("Part selected.")
	elif tool == "Move" and is_instance_valid(move_target):
		move_target.freeze = true
		move_target.global_position = _snap(hit.position + Vector3.UP * float(move_target.get_meta("half_height", 0.5)))
		move_target = null
		_set_status("Part moved.")
	elif tool == "Select":
		_create_part_at(hit.position)

func _create_part_in_front() -> void:
	var p := camera.global_position - camera.global_basis.z * 12.0
	_create_part_at(Vector3(p.x, 0, p.z))

func _create_part_at(point: Vector3) -> void:
	var body := RigidBody3D.new()
	body.name = "Part"
	body.freeze = true
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3.ONE
	mesh.mesh = box
	var material := StandardMaterial3D.new()
	material.albedo_color = colors[palette_index % colors.size()]
	mesh.material_override = material
	body.add_child(mesh)
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3.ONE
	collision.shape = shape
	body.add_child(collision)
	body.set_meta("half_height", 0.5)
	body.position = _snap(point + Vector3.UP * 0.5)
	add_child(body)
	parts.append(body)
	selected = body
	_set_status("Created part · %d total" % parts.size())

func _snap(p: Vector3) -> Vector3:
	return Vector3(round(p.x), round(p.y), round(p.z))

func _delete_selected() -> void:
	if is_instance_valid(selected):
		parts.erase(selected)
		selected.queue_free()
		selected = null
		_set_status("Part deleted.")

func _clone_selected() -> void:
	if not is_instance_valid(selected):
		_set_status("Select a part first.")
		return
	var p := selected.global_position + Vector3(2, 0, 0)
	var c: Color = selected.get_child(0).material_override.albedo_color
	_create_part_at(p - Vector3.UP * 0.5)
	selected.get_child(0).material_override.albedo_color = c
	_set_status("Part cloned.")

func _paint_selected() -> void:
	if not is_instance_valid(selected):
		_set_status("Select a part first.")
		return
	palette_index = (palette_index + 1) % colors.size()
	selected.get_child(0).material_override.albedo_color = colors[palette_index]
	_set_status("Part color changed.")

func _resize_selected(factor: float) -> void:
	if not is_instance_valid(selected):
		_set_status("Select a part first.")
		return
	var mesh: MeshInstance3D = selected.get_child(0)
	var collision: CollisionShape3D = selected.get_child(1)
	var size: Vector3 = (mesh.mesh as BoxMesh).size * factor
	size = size.clamp(Vector3(0.25, 0.25, 0.25), Vector3(32, 32, 32))
	var box := BoxMesh.new()
	box.size = size
	mesh.mesh = box
	var shape := BoxShape3D.new()
	shape.size = size
	collision.shape = shape
	selected.set_meta("half_height", size.y * 0.5)
	_set_status("Part resized.")

func _rotate_selected(degrees: float) -> void:
	if not is_instance_valid(selected):
		_set_status("Select a part first.")
		return
	selected.rotate_y(deg_to_rad(degrees))
	_set_status("Part rotated.")

func _clear_parts() -> void:
	for part in parts:
		if is_instance_valid(part):
			part.queue_free()
	parts.clear()
	selected = null
	_set_status("Workspace cleared.")
