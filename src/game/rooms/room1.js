// src/game/rooms/room1.js
import * as THREE from "three";

export function createRoom1({
  circleCollider,
  Interactables,
  Interactable,
  makeEmissivePulse,
  interactionKey = "Space",
  dialogueRunner,
  onExit = () => {},
}) {
  const group = new THREE.Group();
  const colliders = [];
  const interactables = new Interactables();

  // Floor (different color so you can tell it changed)
  const floorGeo = new THREE.BoxGeometry(6, 0.5, 6);
  const floorMat = new THREE.MeshLambertMaterial({ color: 0x1f2a1b });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -0.25, 0);
  group.add(floor);

  // A different pillar just to confirm everything still works
  const pillarGeo = new THREE.CylinderGeometry(0.25, 0.25, 1.4, 12);
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0xffc37a });
  pillarMat.emissive = new THREE.Color(0x000000);
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.set(-1.2, 0.7, 1.0);
  group.add(pillar);

  colliders.push(circleCollider({
    id: "pillar2-solid",
    x: pillar.position.x,
    z: pillar.position.z,
    r: 0.35,
    tag: "solid",
  }));

  interactables.add(new Interactable({
    object: pillar,
    radius: 1.2,
    key: interactionKey,
    onInteract: () => console.log("ROOM 1 PILLAR INTERACT"),
    onProximity: makeEmissivePulse(pillar.material, {
      glow: new THREE.Color(0xffc37a),
      strength: 0.6,
      speed: 0.005,
    }),
  }));

  // Exit “door” back to room0
  const doorGeo = new THREE.BoxGeometry(0.6, 1.0, 0.25);
  const doorMat = new THREE.MeshLambertMaterial({ color: 0xa07aff });
  doorMat.emissive = new THREE.Color(0x000000);
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(2.2, 0.5, 0.0);
  group.add(door);

const npcConvo = {
    start: "greet",
    nodes: {
        greet: {
        speaker: "TestNPC",
        text: [
            "oh, hey.",
            "you made it this far.",
            "do you want this thing?",
        ],
        choices: [
            {
            label: "Yes",
            next: "yes",
            effects: { giveItems: ["seed"] },
            },
            {
            label: "No",
            next: "no",
            },
        ],
        },
        yes: {
        speaker: "TestNPC",
        text: ["okay.", "you received a seed."],
        next: null,
        },
        no: {
        speaker: "TestNPC",
        text: ["that's fine.", "maybe later."],
        next: null,
        },
    },
};

  interactables.add(new Interactable({
    object: door,
    radius: 1.3,
    key: interactionKey,
    onInteract: () => onExit("room0"),
    onProximity: makeEmissivePulse(door.material, {
      glow: new THREE.Color(0xa07aff),
      strength: 0.7,
      speed: 0.006,
    }),
  }));

  // NPC sprite (simple billboard plane)
    const npcGeo = new THREE.PlaneGeometry(0.8, 1.0);
    const npcMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, });
    const npc = new THREE.Mesh(npcGeo, npcMat);
    npc.position.set(0.0, 0.5, -1.6);
    group.add(npc);

    npc.onBeforeRender = (_renderer, _scene, cam) => {
        npc.quaternion.copy(cam.quaternion);
        // npc.rotateY(Math.PI); // match your player flip style if needed
    };

      colliders.push(circleCollider({
        id: "npc1-solid",
        x: npc.position.x,
        z: npc.position.z,
        r: 0.35,
        tag: "solid",
    }));


    // (Optional) make it look less like a rectangle by lowering opacity or using a texture later
    interactables.add(new Interactable({
    object: npc,
    radius: 1.25,
    key: interactionKey,
    onInteract: () => {
        if (!dialogueRunner.active) {
                dialogueRunner.start(npcConvo);

        } else {
            dialogueRunner.confirm();
        }
    },
    onProximity: (_ctx, near) => {
        // optional: tiny opacity bump instead of emissive (MeshBasicMaterial has no emissive)
        npc.material.opacity = near ? 1.0 : 0.92;
    },
    }));


  const spawn = new THREE.Vector3(1.6, 0.45, 0.0);
  const bounds = { minX: -2.6, maxX: 2.6, minZ: -2.6, maxZ: 2.6 };

  return { group, colliders, interactables, spawn, bounds };
}
