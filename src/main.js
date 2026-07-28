// src/main.js
import * as THREE from "three";
import { CONFIG } from "./config/constants.js";
import { createPixelRenderer } from "./engine/renderer.js";
import { circleCollider } from "./engine/collision.js";

import { Player } from "./game/player.js";
import { Interactables, Interactable, makeEmissivePulse } from "./game/interactables.js";
import { RoomManager } from "./game/roomManager.js";
import { createVoidRoom } from "./game/rooms/void.js";
import { createRoom0 } from "./game/rooms/room0.js";
import { createRoom1 } from "./game/rooms/room1.js";
import { createRoomHallway } from "./game/rooms/hallway.js";
import { createTestSectorsRoom } from "./game/rooms/testSectors.js";

import { Dialogue } from "./game/dialogue.js";
import { DialogueRunner, GameState } from "./game/dialogueRunner.js";

import "./styles/fonts.css";
import { createTouchControls } from "./engine/touchControls.js";
import { createTransition } from "./engine/transition.js";
import { AudioEngine } from "./engine/audio.js";


// ---------------------------
// Renderer (pixel internal)
// ---------------------------
const INTERNAL_W = CONFIG.internal.w;
const INTERNAL_H = CONFIG.internal.h;

const pixel = createPixelRenderer({ internalW: INTERNAL_W, internalH: INTERNAL_H });
pixel.mountToBody();
pixel.resizeToWindow();
window.addEventListener("resize", pixel.resizeToWindow);

// ---------------------------
// Scene + lighting
// ---------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 6, 18);

scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const dir = new THREE.DirectionalLight(0xffffff, 0.9);
dir.position.set(3, 6, 4);
scene.add(dir);

// ---------------------------
// Camera rig (ortho orbit)
// ---------------------------
const aspect = INTERNAL_W / INTERNAL_H;
const frustumHeight = CONFIG.camera.frustumHeight;
const frustumWidth = frustumHeight * aspect;

const camera = new THREE.OrthographicCamera(
  -frustumWidth / 2,
  frustumWidth / 2,
  frustumHeight / 2,
  -frustumHeight / 2,
  0.1,
  100
);

const cameraTarget = new THREE.Vector3(0, 0.3, 0);

let yawTarget = 0;
let yawCurrent = 0;

const yawStep = THREE.MathUtils.degToRad(CONFIG.camera.yawStepDeg);
const tilt = THREE.MathUtils.degToRad(CONFIG.camera.tiltDeg);
const orbitRadius = CONFIG.camera.orbitRadius;

// ---------------------------
// Input
// ---------------------------
const keys = new Set();
const keysJustPressed = new Set();

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") e.preventDefault(); // IMPORTANT

  if (!keys.has(e.code)) keysJustPressed.add(e.code);
  keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));


// ---------------------------
// Dialogue
// ---------------------------
const dialogue = new Dialogue();

const gameState = new GameState();
const dialogueRunner = new DialogueRunner({ dialogue, state: gameState });

// ---------------------------
// Touch controls
// ---------------------------
createTouchControls({ keys, keysJustPressed });

// ---------------------------
// Transition + Audio
// ---------------------------
const transition = createTransition({ duration: 250 });
const audio = new AudioEngine();

// Resume AudioContext on first interaction (browser requirement)
window.addEventListener("keydown",    () => audio.resume(), { once: true });
window.addEventListener("touchstart", () => audio.resume(), { once: true });

// ---------------------------
// Player
// ---------------------------
const isTouchDevice = navigator.maxTouchPoints > 0;

const player = new Player(scene, {
  speed: CONFIG.player.speed * (isTouchDevice ? 2 : 1),
  bounds: CONFIG.player.bounds,
  usePlaceholder: false,
  spriteSheetUrl: CONFIG.player.spriteSheetUrl,
  planeHeight: CONFIG.player.planeHeight,
  planeWidth: CONFIG.player.planeWidth,
  billboardFlipY: false,
});

// ---------------------------
// Rooms
// ---------------------------
const roomManager = new RoomManager(scene);

async function loadRoom(name) {
  const common = {
    circleCollider,
    Interactables,
    Interactable,
    makeEmissivePulse,
    interactionKey: CONFIG.interaction.key,
    dialogue,
    dialogueRunner,
    gameState,
    audio,
    camera,
    player,
    grassSpriteUrl: CONFIG.player.grassSpriteSheetUrl,
    onExit: (nextName) => loadRoom(nextName),
  };

  await transition.fade(async () => {
    player.restoreTexture(); // always reset sprite before entering a new room
    dialogue.close();

    if (name === "void") {
      await roomManager.load(() => createVoidRoom(common));
    } else if (name === "room0") {
      await roomManager.load(() => createRoom0(common));
    } else if (name === "room1") {
      await roomManager.load(() => createRoom1(common));
    } else if (name === "hallway") {
      await roomManager.load(() => createRoomHallway(common));
    } else if (name === "testSectors") {
      await roomManager.load(() => createTestSectorsRoom(common));
    } else {
      console.warn("Unknown room:", name);
      return;
    }

    if (roomManager.spawn) {
      player.truePos.copy(roomManager.spawn);
      player.mesh.position.copy(roomManager.spawn);
    }

    // Apply per-room bounds (null = rely on Blender collision walls)
    player.bounds = roomManager.current?.bounds ?? null;
  });
}

// initial room
loadRoom("void");

// ---------------------------
// Main loop
// ---------------------------
let last = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // Camera follow — track player unless room locks the camera
  if (!roomManager.cameraLocked) {
    const followEase = 1 - Math.pow(0.001, dt);
    cameraTarget.x = THREE.MathUtils.lerp(cameraTarget.x, player.truePos.x, followEase);
    cameraTarget.z = THREE.MathUtils.lerp(cameraTarget.z, player.truePos.z, followEase);

    // Dead-zone snap: if within half a pixel of the player, lock on instantly.
    // This stops the lerp from endlessly chasing sub-pixel remainders (settling jitter).
    const pixelSize = frustumHeight / INTERNAL_H;
    const halfPx = pixelSize * 0.5;
    if (Math.abs(cameraTarget.x - player.truePos.x) < halfPx) cameraTarget.x = player.truePos.x;
    if (Math.abs(cameraTarget.z - player.truePos.z) < halfPx) cameraTarget.z = player.truePos.z;
  } else {
    // Reset to origin when camera is locked (void room, cinematics)
    cameraTarget.x = 0;
    cameraTarget.z = 0;
  }

  // Ease yaw toward target
  const ease = 1 - Math.pow(CONFIG.camera.easePow, dt);
  yawCurrent = THREE.MathUtils.lerp(yawCurrent, yawTarget, ease);

  // Camera orbit update — no pixel-snap on camera.
  // The low-res render target + NearestFilter provides natural pixel
  // quantization. Explicit camera snapping causes 0-or-1-pixel jumps
  // that fight the smooth follow lerp, producing visible stutter.
  const cy = Math.cos(yawCurrent);
  const sy = Math.sin(yawCurrent);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);

  const camX = cameraTarget.x + orbitRadius * cy * ct;
  const camZ = cameraTarget.z + orbitRadius * sy * ct;
  const camY = cameraTarget.y + orbitRadius * st;

  camera.position.set(camX, camY, camZ);
  camera.lookAt(cameraTarget);

  // Camera rotation — blocked when room sets cameraLocked: true
  if (!roomManager.cameraLocked) {
    if (keysJustPressed.has("KeyQ")) yawTarget += yawStep;
    if (keysJustPressed.has("KeyE")) yawTarget -= yawStep;
  }

  const yawIndex = ((Math.round(yawTarget / yawStep) % 8) + 8) % 8;

  if (dialogueRunner.active && keysJustPressed.has("Space")) {
    dialogueRunner.confirm();
    keysJustPressed.delete("Space");
  }

  // Choice navigation while in choices
  if (dialogueRunner.active) {
    if (keysJustPressed.has("ArrowUp") || keysJustPressed.has("KeyW")) {
      dialogueRunner.moveChoice(-1);
    }
    if (keysJustPressed.has("ArrowDown") || keysJustPressed.has("KeyS")) {
      dialogueRunner.moveChoice(1);
    }
  }

  // Update player (collision comes from room)
  player.update({
    dt,
    camera,
    keys,
    yawIndex,
    colliders: roomManager.colliders,
    playerRadius: CONFIG.player.radius,
    movementEnabled: !dialogueRunner.active,
  });

  // Update interactables (from room)
  roomManager.interactables?.update({
    dt,
    time: now,
    playerPos: player.truePos,
    keysJustPressed,
    camera,
  });

  // Wall occlusion (sector-based, after player position is finalized)
  roomManager.sectorManager?.update({ dt, camera, playerPos: player.truePos });

  // NPC update: billboard alignment, sprite direction, idle animation
  for (const npc of roomManager.npcs) {
    npc.update({ dt, camera, playerPos: player.truePos });
  }

  // Footsteps
  const isMoving = keys.has("KeyW") || keys.has("KeyS") || keys.has("KeyA") || keys.has("KeyD");
  audio.updateFootsteps(dt, isMoving && !dialogueRunner.active);

  // Render
  pixel.render(scene, camera);

  keysJustPressed.clear();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
