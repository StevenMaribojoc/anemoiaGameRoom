// src/game/rooms/hallway.js
//
// GLB-based room. Model this room in Blender (1 unit = 1 Three.js unit),
// export as GLB, and place it at public/assets/rooms/hallway.glb.
//
// Required objects in the Blender scene:
//   spawn          — Empty, marks where the player appears
//   exit_room0     — Empty at the door back to room0
//   col_*          — Box meshes at walls/obstacles (auto-converted to circle colliders)
//
import { loadGLTF } from "../../engine/gltfLoader.js";
import { parseRoomGLTF } from "./fromGLTF.js";

export async function createRoomHallway(common) {
  const gltf = await loadGLTF("/assets/rooms/hallway.glb");
  return parseRoomGLTF(gltf, common);
}
