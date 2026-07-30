# anemoia-room

A browser-based top-down RPG built from scratch with Three.js + Vite.
No game engine. ~3,000 lines of engine and game code.

Built as both a playable atmospheric game and a graphics engineering
portfolio piece: the kind of game that feels like a personal space
rather than a product.

![Sample Screenshot of the game](images/sampleScreenshot.png)

**[Play the demo →](https://vercel.com/steven-632a/anemoia-game-room-esly)**


## Controls

**Desktop:** WASD to move, Q/E to rotate camera, Space to interact

**Mobile:** Virtual joystick to move, corner buttons to rotate camera, tap to interact

---

## What makes this interesting technically

### Custom pixel renderer

The engine renders the full 3D scene to a 180×320 WebGLRenderTarget,
then integer-upscales to the window via a fullscreen quad with
THREE.NearestFilter. Scale factor is always floor(windowHeight /
internalHeight), so black letterbox bars fill the remainder. The result
is perfectly sharp pixel art at any screen size with zero sub-pixel
blurring.

### Depth and transparency handling

Sprites use depthTest: true + alphaTest rather than the transparent sort
queue, so they're correctly occluded by room geometry without Z-fighting.
RenderOrder assignments (geometry 0 → NPCs 998 → player 999) ensure
sprites always render after the depth buffer is written.

Player occlusion silhouette: a second co-located mesh uses
depthFunc: THREE.GreaterDepth and renders only where the player's depth
exceeds the buffer — i.e., only where the player is behind something.
The main mesh at renderOrder 999 covers the visible portion, leaving
just the silhouette showing through occluders.

Walls fade dynamically using depthWrite = opacity >= 0.99, so faded
walls don't block sprite depth tests but opaque walls occlude normally.

### Sector-based visibility culling

Rooms with multiple sub-spaces use a sector system with a doorway state
machine: Idle → Approach → Bridge → Departing → Finalized. During Bridge,
the player is at the threshold and both sectors are fully visible. Sector
colliders activate and deactivate with their sector; cross-sector
collision sets merge during Bridge. Wall occlusion auto-detects each
wall's thin axis from its AABB and fades to ~8% opacity when the camera
and player are on opposite sides.

All opacity transitions use Math.pow(easePow, dt) for frame-rate-
independent exponential easing.

### Blender → Three.js asset pipeline

A naming-convention parser (fromGLTF.js, ~475 lines) converts Blender
GLB exports into fully wired room objects. Naming a mesh sector_hallway
registers a sector. Naming it wall_north generates a collider and an
occlusion plane. exit_room2 creates a walk-through zone trigger. npc_id
spawns a billboard NPC. Zero per-room boilerplate.

The parser runs two passes: pass 1 registers all sectors so exits can
reference them regardless of traversal order, pass 2 processes everything
else. Handles Blender's automatic dedup renaming (.001, .002, and the
no-dot 001 variant) via regex strip + longest-prefix sector matching.

Any .glb becomes a playable room in ~5 lines:

    export async function createMyRoom(common) {
      const gltf = await loadGLTF("/assets/rooms/myRoom.glb");
      return parseRoomGLTF(gltf, { ...common, dialogues, npcs });
    }

### NPC world-facing math

NPCs have a world-space facing direction. Each frame it's projected onto
the camera's XZ basis to get screen-space components, then
atan2(screenRight, screenForward) maps to a clockwise angle, quantized
to 8 directions (45° steps), indexed to a sprite sheet row. The NPC
sprite always reflects actual world orientation relative to the camera.

### Touch controls

A virtual input layer injects synthetic keypresses into the same keys
Set that keyboard events write to — zero changes to any game logic.
Tap = interact. Drag = floating joystick with 8-direction WASD. Two-
finger Safari gesture = camera rotate via e.rotation threshold. Corner
DOM buttons = camera rotate.

### Web Audio engine

Web Audio API signal chain: music passes through an LPF (setFiltered
cuts to 800 Hz for muffled-through-wall effect), SFX bypasses it.
Footstep system fires at 0.42s intervals while moving; setGroundType
selects the sound, null silences it.

---

## Stack

Three.js, Vite, vanilla ES modules, Web Audio API

## Running locally

    npm install
    npm run dev