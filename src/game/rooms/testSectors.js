// src/game/rooms/testSectors.js
import { loadGLTF } from "../../engine/gltfLoader.js";
import { parseRoomGLTF } from "./fromGLTF.js";
import { dialogues, npcs } from "./testSectors.content.js";

export async function createTestSectorsRoom(common) {
  const gltf = await loadGLTF("/assets/rooms/test_sectors.glb");
  return parseRoomGLTF(gltf, { ...common, dialogues, npcs });
}
