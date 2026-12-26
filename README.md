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
- **Open** also reads Roblox model files (`.rbxm`), the format Studio saves and the Buildverse Cloud Plugin's serializer makes. Scripts are skipped, and MeshParts and unions become plain blocks.
- Parts stay still while you build. Play runs physics on unanchored parts; Stop puts everything back as it was, including edits made while playing.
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

The editor's f3x-browser-workspace JSON is a temporary, explicitly named workspace format. It is **not** F3X Team SerializationV3 and is **not** Buildverse serialization.

Export (Shift-P) also uploads the selection in F3X's own SerializationV3 format, ported from the rbxm to `web-editor/src/serialize.js`, to f3xteam.com or apis.valencel.com, and shows the import code. Both sites use the rbxm's `/bt/export` address. When checked on 26 December 2026, apis.valencel.com accepted exports and f3xteam.com did not respond. Welds and spawn locations are not part of that format.

Import (top bar) loads a build back from its code, from apis.valencel.com unless another site is chosen. The code is read from `/bt/export/<code>`; no `bv-userid` or `bv-productid` header is needed for either direction.

Neither site lets a web page call it directly, so both go through the Cloudflare Worker in `export-relay/`. It is deployed as `f3x-export-relay`, and its address is set in `web-editor/.env`.

## Build and deployment

GitHub Actions builds the Babylon.js app from web-editor/, includes the RBXM preview under /rbx-preview/, and deploys the static landing page and editor to GitHub Pages.

Dependencies are pinned in web-editor/package.json; the published editor bundles its dependencies locally instead of loading Babylon or Havok from a third-party CDN.
