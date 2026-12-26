# F3X Building Tools — Browser Workspace

The primary editor is a browser-native 3D workspace built with Babylon.js and Havok physics. It is designed to run directly in mobile Safari and desktop browsers.

## Open the site

- Main landing page: https://2036revolution.github.io/building-tools-f3x-in-godot/
- Browser 3D editor: https://2036revolution.github.io/building-tools-f3x-in-godot/editor/
- Legacy Godot experiment: https://2036revolution.github.io/building-tools-f3x-in-godot/godot/
- RBXM/RBXMX preview: https://2036revolution.github.io/building-tools-f3x-in-godot/rbx-preview/

No local install is required. The editor uses ordinary browser JavaScript and WebGL2; Havok runs through WebAssembly. Havok requires WebAssembly SIMD, which is supported on iOS 16.4 and later. If physics initialization fails, the page reports that status rather than hiding the failure.

## Browser editor prototype

Current first-stage features:
- Touch-friendly orbit camera, pinch zoom and pan gestures.
- Create block, sphere and cylinder parts.
- Select parts and use Move, Resize and Rotate gizmos.
- Edit name, position, size, color and material.
- Toggle Anchored and CanCollide.
- Dynamic rigid-body physics with gravity and collisions through Havok.
- Two-part Weld tool using a locked physics constraint.
- Local JSON workspace import/export, undo and redo.

This is an early browser-editor foundation, not yet a complete reproduction of the original F3X interface. Tool behavior, selection parity, snapping, grouping, full material/texture support, mesh/union support, and the remaining original F3X tools still need implementation and testing on real devices.

## Serialization compatibility

The prototype's f3x-browser-workspace JSON is a temporary, explicitly named workspace format. It is **not** F3X Team SerializationV3 and is **not** Buildverse serialization. Those serializers must be implemented as separate formats using their actual source modules. The discontinued f3xteam.com service is not used.

## Build and deployment

GitHub Actions builds the Babylon.js app from web-editor/, exports the older Godot experiment into /godot/, includes the RBXM preview under /rbx-preview/, and deploys the static landing page and editor to GitHub Pages.

Dependencies are pinned in web-editor/package.json; the published editor bundles its dependencies locally instead of loading Babylon or Havok from a third-party CDN.
