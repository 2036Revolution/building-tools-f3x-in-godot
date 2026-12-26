# F3X Building Tools for Godot

A browser-playable Godot 4.8 prototype of a Roblox-style building workspace.

## Play

The GitHub Pages workflow builds and deploys the web export from the `main` branch:
https://2036revolution.github.io/building-tools-f3x-in-godot/

## Current prototype

- 3D baseplate and free camera (no avatar).
- F3X-style toolbar opens by default.
- Create, select, move, resize, rotate, paint, clone, and delete primitive parts.
- Buildverse Plugin Version toggle is enabled by default (the external plugin connection is not wired up yet).
- Four available F3X image assets are bundled under `assets/f3x/`.

## Controls

- WASD: move camera.
- Q / E: descend / ascend.
- Hold right mouse button and move: look around.
- Mouse wheel: zoom.
- Select tool: click the baseplate to create a part.
- Move tool: click a part, then click its destination.
- Resize / Rotate / Paint / Clone / Delete: choose the tool and click a part.

## Important scope

This is the first playable building-workspace prototype, not yet the original F3X RBXM running unchanged. Luau runtime and Roblox API compatibility are not implemented yet. The Buildverse toggle is currently a UI placeholder. The original F3X model still needs a successful script audit and compatibility port.

## Publishing

GitHub Actions enables GitHub Pages and publishes the web export automatically on pushes to `main`.

## Development

Godot 4.8 project. GitHub Actions validates the project and exports/deploys the web build to GitHub Pages.
