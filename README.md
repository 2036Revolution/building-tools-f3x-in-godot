# F3X Building Tools for Godot

Browser-playable Godot 4.8 building workspace, developed against the audited original `F3X Tool.rbxm`.

## Play

https://2036revolution.github.io/building-tools-f3x-in-godot/ (project landing page; the Godot editor will be linked separately)

GitHub Actions validates and exports the Web build on pushes to `main`.

## Implemented in this Godot compatibility client

- Right-side, two-column dock with the original 14-tool order and hotkeys from the RBXM Core registration.
- Separate Undo, Redo, Delete, Export, Clone, and Explorer actions.
- Tool windows for Move, Resize, Rotate, Paint, Surface, Material, Anchor, Collision, New Part, Mesh, Texture, Weld, Lighting, and Decorate.
- Primitive creation, selection, transform, color/material changes, anchor/collision toggles, mesh changes, light and particle additions.
- Explorer and a basic Properties panel.
- Orbit, pan, zoom, and keyboard camera navigation.
- Undo/redo snapshots.
- Import/export for the explicitly named `f3x-godot-workspace` JSON format.

## Important compatibility boundaries

This is an expanded native Godot implementation, **not the original Roblox Luau tool running unchanged**. The original RBXM UI is dynamically composed with Roact, and Roblox services, selection, history, snapping, targeting, permissions, weld logic, and several tool-specific systems require deliberate Godot equivalents.

The dock layout/order and hotkeys were taken from the audited RBXM. Current glyphs are temporary visual stand-ins: the RBXM references original Roblox image asset IDs, but those original image files have not yet been extracted and bundled at their proper resolution. The UI is therefore not yet a pixel-identical reproduction.

The workspace JSON format in this build is a Godot-native interchange format. It is **not** the original F3X Team SerializationV3 format or the separate Buildverse serialization format. Those formats must remain distinct. The original embedded F3X V3 serializer has been audited; the Buildverse Serialization module has not yet been supplied. The discontinued `f3xteam.com` endpoint is not used.

Not yet complete: original Roact layout/styling fidelity, all original tool-specific controls and behavior, exact original icons/artwork, robust geometry and selection parity, two-object weld workflow, texture/image asset import, original serialization compatibility, and full end-to-end browser file import/export UX.

## Controls

- Right mouse drag: orbit.
- Middle mouse drag: pan.
- Mouse wheel: zoom.
- WASD/QE: move camera pivot.
- Tool shortcuts: Z, X, C, V, B, N, M, K, J, H, G, F, U, P.
- Shift-Z/Y/X/C/P/H: undo, redo, delete, clone, export, Explorer.

## Project

Godot 4.8, GL Compatibility renderer, Web export via GitHub Actions.
