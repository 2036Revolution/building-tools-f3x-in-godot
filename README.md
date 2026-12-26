# Building Tools F3X in Godot

This repository is for the Godot version of Building Tools F3X.

## GitHub-hosted Godot environment

GitHub Actions automatically downloads and caches the official **Godot 4.8 stable** Linux editor whenever the workflow runs. It runs Godot in headless mode, so no local Godot installation or Mac processing is required for CI checks.

The workflow runs on pushes, pull requests, and manual dispatch:

- Verifies the Godot executable and version.
- Imports the project when a `project.godot` file is present.
- Keeps the downloaded Godot executable in the GitHub Actions cache between compatible runs.

## Current status

The repository was empty when this CI setup was added. Add the Godot project files, including `project.godot`, to enable automatic project import and validation.

## Version

Godot **4.8 stable** (standard build; GDScript/GDExtension, not the .NET build).

Official release: https://github.com/godotengine/godot/releases/tag/4.8-stable
