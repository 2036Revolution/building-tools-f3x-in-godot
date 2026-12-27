import test from "node:test";
import assert from "node:assert/strict";
import { workspaceFromJSON, workspaceFromLuau, workspaceToLuau, workspaceToF3XV3 } from "../src/io.js";

const identityPart = (parent = 0, name = "") => [
  0, parent, name, 2, 4, 6,
  10, 20, 30,
  1, 0, 0, 0, 1, 0, 0, 0, 1,
  1, 0, 0, 256, 1, 1, 0, 0,
  0, 0, 0, 0, 0, 0, 0
];

test("imports F3X serialization v3 part geometry and properties", () => {
  const workspace = workspaceFromJSON({ Version: 3, Items: [identityPart()] });
  assert.equal(workspace.format, "f3x-browser-workspace");
  assert.equal(workspace.items.length, 1);
  assert.equal(workspace.items[0].k, "part");
  assert.deepEqual(workspace.items[0].pos, [10, 20, 30]);
  assert.deepEqual(workspace.items[0].size, [2, 4, 6]);
  assert.deepEqual(workspace.items[0].rot, [0, 0, 0, 1]);
  assert.equal(workspace.items[0].color, "#ff0000");
  assert.equal(workspace.items[0].material, "Plastic");
  assert.equal(workspace.items[0].anchored, true);
});

test("resolves F3X parent indices after reading the complete item list", () => {
  const model = [15, 0, "House", 0];
  const part = identityPart(1, "Wall");
  const workspace = workspaceFromJSON({ Version: 3, Items: [model, part] });
  assert.equal(workspace.items.length, 2);
  assert.equal(workspace.items[0].k, "group");
  assert.equal(workspace.items[1].parent, workspace.items[0].id);
});

test("Luau export safely round-trips its embedded workspace metadata", () => {
  const workspace = {
    format: "f3x-browser-workspace",
    version: 2,
    items: [
      { id: "group1", k: "group", type: "Model", name: "Building", parent: null },
      { id: "part1", k: "part", name: "Wall", shape: "Normal", parent: "group1", pos: [1, 2, 3], rot: [0, 0, 0, 1], size: [4, 1, 2], color: "#abcdef", material: "Plastic", anchored: true, canCollide: true, transparency: 0, reflectance: 0, surfaces: {}, mesh: null, decals: [], lights: {}, fx: {} }
    ]
  };
  const script = workspaceToLuau(workspace);
  assert.match(script, /Instance\.new\("Part"\)/);
  assert.match(script, /CFrame\.new\(1, 2, 3\)/);
  assert.deepEqual(workspaceFromLuau(script), workspace);
});

test("rejects arbitrary Luau instead of executing it", () => {
  assert.throws(() => workspaceFromLuau('print("hello")'), /not exported by F3X Browser Editor/);
});

test("exports F3X v3 arrays that round-trip through the importer", () => {
  const workspace = {
    format: "f3x-browser-workspace",
    version: 2,
    items: [
      { id: "group1", k: "group", type: "Model", name: "Building", parent: null },
      { id: "part1", k: "part", name: "Wall", shape: "Normal", parent: "group1", pos: [1, 2, 3], rot: [0, 0, 0, 1], size: [4, 1, 2], color: "#abcdef", material: "Plastic", anchored: true, canCollide: true, transparency: 0, reflectance: 0, surfaces: {}, mesh: null, decals: [], lights: {}, fx: {} }
    ]
  };
  const serialized = workspaceToF3XV3(workspace);
  assert.equal(serialized.Version, 3);
  assert.equal(serialized.Items[0][0], 15);
  assert.equal(serialized.Items[1][0], 0);
  assert.equal(serialized.Items[1][1], 1);
  const restored = workspaceFromJSON(serialized);
  assert.equal(restored.items[1].name, "Wall");
  assert.deepEqual(restored.items[1].pos, [1, 2, 3]);
  assert.deepEqual(restored.items[1].size, [4, 1, 2]);
});
