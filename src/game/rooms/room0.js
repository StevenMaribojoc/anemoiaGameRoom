// src/game/rooms/room0.js
import * as THREE from "three";

// ── Garden helpers ────────────────────────────────────────────────────────────

function makeGrassTuft(x, z, group) {
  const geo = new THREE.PlaneGeometry(0.35, 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x3a7d44,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.1,
  });
  // Two planes crossed at 90° — looks 3D from any angle
  const p1 = new THREE.Mesh(geo, mat);
  const p2 = new THREE.Mesh(geo, mat);
  p2.rotation.y = Math.PI / 2;

  const g = new THREE.Group();
  g.add(p1, p2);
  g.position.set(x, 0.25, z);
  group.add(g);
}

function makeFlower(x, z, color, group) {
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.28, 5);
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x2d6a2d });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.y = 0.14;

  const headGeo = new THREE.SphereGeometry(0.075, 6, 5);
  const headMat = new THREE.MeshLambertMaterial({ color });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 0.34;

  const g = new THREE.Group();
  g.add(stem, head);
  g.position.set(x, 0, z);
  group.add(g);
}

// ── Room factory ──────────────────────────────────────────────────────────────

export function createRoom0({
  circleCollider,
  Interactables,
  Interactable,
  makeEmissivePulse,
  interactionKey = "Space",
  onExit = () => {},
  player = null,
  grassSpriteUrl = null,
}) {
  const group = new THREE.Group();
  const colliders = [];
  const interactables = new Interactables();

  // Floor / platform
  const floorGeo = new THREE.BoxGeometry(6, 0.5, 6);
  const floorMat = new THREE.MeshLambertMaterial({ color: 0x1b1f2a });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -0.25, 0);
  group.add(floor);

  // Save point pillar
  const pillarGeo = new THREE.CylinderGeometry(0.25, 0.25, 1.4, 12);
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x7aa7ff });
  pillarMat.emissive = new THREE.Color(0x000000);
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.set(1.5, 0.7, -1.0);
  group.add(pillar);

  colliders.push(circleCollider({
    id: "pillar-solid",
    x: pillar.position.x,
    z: pillar.position.z,
    r: 0.35,
    tag: "solid",
  }));

  interactables.add(new Interactable({
    object: pillar,
    radius: 1.2,
    key: interactionKey,
    onInteract: () => console.log("SAVE POINT TRIGGERED"),
    onProximity: makeEmissivePulse(pillar.material, {
      glow: new THREE.Color(0x7aa7ff),
      strength: 0.6,
      speed: 0.005,
    }),
  }));

  // Door to Room 1
  const doorGeo = new THREE.BoxGeometry(0.6, 1.0, 0.25);
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x7affb7 });
  doorMat.emissive = new THREE.Color(0x000000);
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(-2.2, 0.5, 0.0);
  group.add(door);

  interactables.add(new Interactable({
    object: door,
    radius: 1.3,
    key: interactionKey,
    onInteract: () => onExit("room1"),
    onProximity: makeEmissivePulse(door.material, {
      glow: new THREE.Color(0x7affb7),
      strength: 0.7,
      speed: 0.006,
    }),
  }));

  // ── Garden (northeast corner) ───────────────────────────────────────────────

  // Grass tufts — scattered cluster around (1.2, 1.5)
  const tufts = [
    [0.7,  1.2], [1.1,  1.0], [1.5,  1.1], [1.9,  1.3],
    [0.9,  1.6], [1.3,  1.5], [1.7,  1.7], [2.0,  1.8],
    [1.0,  2.0], [1.5,  2.1], [1.9,  2.2],
  ];
  for (const [x, z] of tufts) makeGrassTuft(x, z, group);

  // Flowers — mixed colours
  makeFlower(0.85, 1.35, 0xffffff, group); // white
  makeFlower(1.25, 1.85, 0xffe566, group); // yellow
  makeFlower(1.65, 1.25, 0xffaad4, group); // pink
  makeFlower(1.95, 1.55, 0xc9a0e8, group); // lilac
  makeFlower(1.10, 2.15, 0xffffff, group); // white

  // Grass zone trigger — invisible marker; player walks through (no collider)
  const grassZone = new THREE.Object3D();
  grassZone.position.set(1.35, 0, 1.6);
  group.add(grassZone);

  let wasInGrass = false;
  interactables.add(new Interactable({
    object: grassZone,
    radius: 1.5,
    key: "__zone__", // never pressed — onInteract never fires
    onInteract: () => {},
    onProximity: (_ctx, near) => {
      if (near === wasInGrass) return; // no state change, skip
      wasInGrass = near;
      if (player) {
        near ? player.swapTexture(grassSpriteUrl) : player.restoreTexture();
      }
    },
  }));

  // Player spawn
  const spawn = new THREE.Vector3(-1.0, 0.45, 1.0);
  const bounds = { minX: -2.6, maxX: 2.6, minZ: -2.6, maxZ: 2.6 };

  return { group, colliders, interactables, spawn, bounds };
}
