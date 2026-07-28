// src/engine/gltfLoader.js
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const loader = new GLTFLoader();
const cache = new Map();

/**
 * Load a GLB/GLTF file and cache it so subsequent loads are instant.
 * @param {string} url - Path to the .glb file (relative to /public)
 * @returns {Promise<import("three/examples/jsm/loaders/GLTFLoader.js").GLTF>}
 */
export function loadGLTF(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  return new Promise((resolve, reject) =>
    loader.load(
      url,
      (gltf) => { cache.set(url, gltf); resolve(gltf); },
      null,
      reject,
    )
  );
}
