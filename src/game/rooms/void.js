// src/game/rooms/void.js
import * as THREE from "three";
import { createWorldLabel } from "../../engine/worldLabel.js";

export function createVoidRoom({
  Interactables,
  Interactable,
  interactionKey = "Space",
  onExit = () => {},
  camera,
}) {
  const group = new THREE.Group();
  const interactables = new Interactables();

  // ── Door ────────────────────────────────────────────────────────────────────
  const doorTex = new THREE.TextureLoader().load("/assets/void_door.png");
  doorTex.minFilter = THREE.NearestFilter;
  doorTex.magFilter = THREE.NearestFilter;
  doorTex.generateMipmaps = false;

  const doorMat = new THREE.MeshBasicMaterial({
    map: doorTex,
    transparent: true,
    side: THREE.DoubleSide,
    opacity: 0.85,
    fog: false,
  });

  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), doorMat);
  door.position.set(-1.3, 0.75, 0.0);

  // Always face the camera (fixed camera, but billboard keeps it correct)
  door.onBeforeRender = (_renderer, _scene, cam) => {
    door.quaternion.copy(cam.quaternion);
  };

  group.add(door);

  let wasNear = false;
  interactables.add(new Interactable({
    object: door,
    radius: 1.3,
    key: "__zone__",
    onInteract: () => {},
    onProximity: (_ctx, near) => {
      doorMat.opacity = near ? 1.0 : 0.85;
      if (near === wasNear) return;
      wasNear = near;
      if (near) onExit("testSectors");
    },
  }));

  // ── World-space label ────────────────────────────────────────────────────────
  // Camera up in world space ≈ (-0.81, 0.59, 0). Offset along that
  // direction so the label appears directly above the door on screen.
  const label = camera
    ? createWorldLabel({
        text: "How did YOU get here?",
        worldPos: new THREE.Vector3(-3.0, 1.0, 0.5),
        camera,
        style: { fontSize: "24px" },
      })
    : null;

  // ── Spawn ────────────────────────────────────────────────────────────────────
  const spawn = new THREE.Vector3(2.0, 0.45, 0.0);

  return {
    group,
    colliders: [],
    interactables,
    spawn,
    cameraLocked: true,
    bounds: { minX: -4, maxX: 4, minZ: -2, maxZ: 2 },
    cleanup: () => label?.dispose(),
  };
}
