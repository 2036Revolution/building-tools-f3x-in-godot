> ⚠️ **VIBE-CODED PROJECT — NOT RECOMMENDED FOR USE**
>
> This repository was created with AI-assisted/vibe coding. Its code may contain bugs, security vulnerabilities, incomplete implementations, or untested functionality. It has not necessarily undergone independent security or quality review. Use at your own risk. **Not recommended for production or critical projects.**

---

# F3X Building Tools — Browser Workspace

The primary editor is a browser-native 3D workspace built with Babylon.js and Havok physics. It is designed to run directly in mobile Safari and desktop browsers.

## Open the site

- Main landing page: https://2036revolution.github.io/building-tools-f3x-in-godot/
- Browser 3D editor: https://2036revolution.github.io/building-tools-f3x-in-godot/editor/
- RBXM/RBXMX preview: https://2036revolution.github.io/building-tools-f3x-in-godot/rbx-preview/

No local install is required. The editor uses ordinary browser JavaScript and WebGL2; Havok runs through WebAssembly. Havok requires WebAssembly SIMD, which is supported on iOS 16.4 and later. If physics initialization fails, the page reports that status rather than hiding the failure.

## Browser editor

The interface is drawn from the original `F3X Tool.rbxm`, so sizes, colors, text and icons are F3X's own. The dock, dropdowns, color picker, handles and explorer follow the original Lua UI code.

- All 14 tools: Move, Resize, Rotate, Paint, Surface, Material, Anchor, Collision, New Part, Mesh, Texture, Weld, Lighting, Decorate.
- Original hotkeys, plus undo, redo, clone, delete, grouping and the explorer.
- Works with touch: tap to select, one finger to look around, pinch to zoom, two fingers to pan, and a Multi-select button in place of Shift.
- Material textures come from [MaximumADHD/Roblox-Materials](https://github.com/MaximumADHD/Roblox-Materials).
- Pictures and meshes load from direct links (`.png`, `.jpg`, `.webp`; `.glb`, `.gltf`, `.obj`, `.stl`, Roblox `.mesh` up to version 5). The site hosting the file must allow other sites to load it; raw GitHub links do.
- The build is kept in the browser between visits, and Save/Open use workspace files.

Not implemented yet: snap points (R), alignment while dragging (T), and Roblox-only features such as unions.

### Working on it

```
python tools/extract_f3x_ui.py "F3X Tool.rbxm" web-editor/src/f3x-ui.json   # only when the rbxm changes (needs lz4, zstandard)
python tools/fetch_editor_assets.py                                          # images and textures, not committed (needs pillow)
cd web-editor && npm install && npm run dev
```

## Serialization compatibility

The editor's f3x-browser-workspace JSON is a temporary, explicitly named workspace format. It is **not** F3X Team SerializationV3 and is **not** Buildverse serialization. Those serializers must be implemented as separate formats using their actual source modules. The discontinued f3xteam.com service is not used.

## Build and deployment

GitHub Actions builds the Babylon.js app from web-editor/, includes the RBXM preview under /rbx-preview/, and deploys the static landing page and editor to GitHub Pages.

Dependencies are pinned in web-editor/package.json; the published editor bundles its dependencies locally instead of loading Babylon or Havok from a third-party CDN.


## Environment and Baseplate

- Environment settings include adjustable daytime, an optional day/night cycle and cycle speed.
- The six-sided skybox accepts independent Right, Left, Top, Bottom, Front and Back images via direct URL or local PNG/JPG/WebP upload. Reset restores the generated default sky.
- The Baseplate is a regular workspace part in Explorer, locked by default. Unlock it in Explorer to select and edit it. Its neutral grid is original project artwork, not a Roblox texture or logo.
- Environment preferences are stored separately from workspace data. Uploaded sky images are stored as browser data URLs and may exceed local-storage limits if very large; use reasonably sized images.
- CI can verify syntax and bundling, but actual sky-face orientation, lighting, and mobile layout still require visual browser testing.
