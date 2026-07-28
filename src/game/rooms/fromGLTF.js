// src/game/rooms/fromGLTF.js
import * as THREE from "three";
import { boxCollider } from "../../engine/collision.js";
import { SectorManager } from "../../engine/sectorManager.js";
import { NPC } from "../npc.js";

/**
 * Parse a loaded GLTF object into the standard room shape
 * { group, colliders, interactables, spawn } using Blender naming conventions.
 *
 * Naming conventions (set in Blender's Outliner):
 *
 *   sector_<name>  Parent empty/group — children are only visible when this
 *                  sector is active. Managed by SectorManager.
 *
 *   wall_<name>    Visual wall mesh — participates in occlusion fading.
 *                  Fades when between camera and player. Thin axis auto-detected.
 *                  Must be inside a sector_* parent.
 *
 *   col_*          Any mesh — becomes a circle collider.
 *                  Radius = max(bbox.x, bbox.z) / 2 from the mesh's bounding box.
 *                  The mesh itself is hidden (not added to the scene group).
 *
 *   spawn          Any object — world position becomes the player spawn point.
 *
 *   exit_<room>    Any object — becomes a proximity trigger that calls onExit(room).
 *                  e.g. "exit_room0" → onExit("room0")
 *                  If target matches a sector name, becomes an auto-crossfade zone.
 *
 *   exit_<room>_locked
 *                  Same as exit_<room>, but checks gameState.flags.has('<room>_unlocked')
 *                  first. If locked, shows a short "It's locked." dialogue line instead.
 *
 *   Everything else — added to the group as visual geometry.
 *
 * @param {import("three/examples/jsm/loaders/GLTFLoader.js").GLTF} gltf
 * @param {object} common - The common object from main.js (circleCollider, Interactables, etc.)
 */
export function parseRoomGLTF(gltf, common) {
  const {
    circleCollider,
    Interactables,
    Interactable,
    interactionKey = "Space",
    onExit = () => {},
    dialogue,
    dialogueRunner,
    gameState,
    dialogues = {},
    npcs = {},
  } = common;

  const group = new THREE.Group();
  const colliders = [];
  const interactables = new Interactables();
  const npcsArr = [];           // NPC instances, returned as result.npcs
  const npcMap  = new Map();    // id → NPC, so interact_* closures can call faceToward
  let spawn = new THREE.Vector3(0, 0.45, 0);

  const sectorManager = new SectorManager();
  let hasSectors = false;

  // Clone the scene so the cached original is never mutated
  const sceneRoot = gltf.scene.clone(true);

  // ── Move all top-level children into group first ────────────────────────
  // This ensures everything is in the scene graph before we process it.
  // (Three.js's add() reparents, so we drain the array from the front.)
  while (sceneRoot.children.length > 0) {
    group.add(sceneRoot.children[0]);
  }

  // ── Helper: find the sector an object belongs to ──────────────────────────
  function getParentSectorName(obj) {
    let current = obj.parent;
    while (current && current !== group) {
      const n = current.name ?? "";
      if (n.startsWith("sector_")) return n.slice("sector_".length);
      current = current.parent;
    }
    return null;
  }

  // ── Pass 1: register all sectors first ──────────────────────────────────
  // Exits reference sectors by name, so all sectors must be registered
  // before we process exit_* triggers (traverse order isn't guaranteed).
  group.traverse((obj) => {
    const name = (obj.name ?? "").replace(/\.\d+$/, ""); // strip Blender dedup suffix (.001, .002…)
    if (name.startsWith("sector_")) {
      const sectorName = name.slice("sector_".length);
      sectorManager.addSector(sectorName, obj);
      hasSectors = true;
    }
  });

  // ── Pass 2: colliders, walls, exits, spawn ──────────────────────────────
  group.traverse((obj) => {
    const name = (obj.name ?? "").replace(/\.\d+$/, ""); // strip Blender dedup suffix (.001, .002…)

    // Skip sector groups (already registered in pass 1)
    if (name.startsWith("sector_")) return;

    // ── Collision mesh ──────────────────────────────────────────────────────
    if (name.startsWith("col_")) {
      if (obj.isMesh) {
        obj.visible = false; // hide collision mesh

        obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox;
        const center = new THREE.Vector3();
        bb.getCenter(center);
        obj.localToWorld(center);

        const sizeX = (bb.max.x - bb.min.x) * obj.scale.x;
        const sizeZ = (bb.max.z - bb.min.z) * obj.scale.z;
        const radius = Math.max(sizeX, sizeZ) / 2;

        const collider = circleCollider({
          id: name,
          x: center.x,
          z: center.z,
          r: radius,
          tag: "solid",
        });

        // Tag collider with its parent sector (if any)
        const sectorName = getParentSectorName(obj);
        if (sectorName) {
          sectorManager.addCollider(collider, sectorName);
        } else {
          colliders.push(collider);
        }
      }
      return;
    }

    // ── Box collision mesh ──────────────────────────────────────────────────
    if (name.startsWith("colbox_")) {
      if (obj.isMesh) {
        obj.visible = false;
        const worldBox = new THREE.Box3().setFromObject(obj);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        worldBox.getCenter(center);
        worldBox.getSize(size);
        const collider = boxCollider({
          id: name,
          x: center.x,
          z: center.z,
          halfW: size.x / 2,
          halfD: size.z / 2,
          tag: "solid",
        });
        const sectorName = getParentSectorName(obj);
        if (sectorName) {
          sectorManager.addCollider(collider, sectorName);
        } else {
          colliders.push(collider);
        }
      }
      return;
    }

    // ── Wall mesh (occlusion + collision) ───────────────────────────────────
    if (name.startsWith("wall_") && obj.isMesh) {
      const sectorName = getParentSectorName(obj);

      // World-space AABB — accounts for rotation applied in Blender.
      // Local bbox * scale ignores rotation, which swaps halfW/halfD for rotated walls.
      const worldBox = new THREE.Box3().setFromObject(obj);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      worldBox.getCenter(center);
      worldBox.getSize(size);

      const collider = boxCollider({
        id: name,
        x: center.x,
        z: center.z,
        halfW: size.x / 2,
        halfD: size.z / 2,
        tag: "solid",
      });

      if (sectorName) {
        sectorManager.addCollider(collider, sectorName);

        // Wall's thin axis is the occlusion plane axis.
        // No direction sign needed — update() checks camera/player sides.
        const thinAxis = size.x < size.z ? "x" : "z";
        const planeOffset = thinAxis === "x" ? center.x : center.z;

        // Clone material to avoid mutating shared GLTF materials
        obj.material = obj.material.clone();
        obj.material.transparent = true;
        obj.material._wasTransparent = true;

        sectorManager.addWall(obj, thinAxis, planeOffset, sectorName);
      } else {
        colliders.push(collider);
      }
      // Wall stays in scene graph as visual geometry
      return;
    }

    // ── NPC billboard sprite ─────────────────────────────────────────────────
    // npc_<id>  — spawns a billboard NPC at the Blender object's world position.
    //   Requires npcs[id] in the room's companion file:
    //     { spriteUrl, width?, height?, rows?, cols?, frameTime?, facing?, flipY? }
    //   Pair with interact_<id> for dialogue and col_*/colbox_* for collision.
    //   interact_<id> will automatically call faceToward(player) when Space is pressed.
    if (name.startsWith("npc_")) {
      const id  = name.slice("npc_".length);
      const def = npcs[id];
      if (!def) return; // silently skip — allows roughing out positions before sprite exists

      const texture = new THREE.TextureLoader().load(def.spriteUrl);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;

      const w = def.width  ?? 0.5;
      const h = def.height ?? 1.0;

      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          alphaTest: 0.1,
          side: THREE.DoubleSide,
          depthTest: true,
          fog: false,
        }),
      );

      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      mesh.position.set(wp.x, h / 2, wp.z); // Y center = h/2 → feet at Y=0
      mesh.renderOrder = 998; // render after room geometry, just below player (999)
      group.add(mesh);

      // Interaction marker: placed at the same position for interact_<id> to reference
      const interactMarker = new THREE.Object3D();
      interactMarker.position.copy(mesh.position);
      group.add(interactMarker);

      // Collider ownership: if def.radius is set, create collider automatically
      // (no separate col_* object needed in Blender)
      let ownedCollider = null;
      if (def.radius) {
        ownedCollider = circleCollider({
          id: `col_npc_${id}`,
          x: wp.x,
          z: wp.z,
          r: def.radius,
          tag: "solid",
        });
        const sectorName = getParentSectorName(obj);
        if (sectorName) {
          sectorManager.addCollider(ownedCollider, sectorName);
        } else {
          colliders.push(ownedCollider);
        }
      }

      const npc = new NPC({ mesh, collider: ownedCollider, interactMarker, def });
      npcsArr.push(npc);
      npcMap.set(id, npc);

      // InteractMarker ownership: if def.interactRadius is set, create interactable
      // automatically (no separate interact_<id> object needed in Blender)
      if (def.interactRadius != null) {
        interactables.add(new Interactable({
          object: interactMarker,
          radius: def.interactRadius,
          key: interactionKey,
          onInteract: (ctx) => {
            if (dialogueRunner?.active) return;
            if (ctx?.playerPos) npc.faceToward(ctx.playerPos.x, ctx.playerPos.z);
            const entry = dialogues[id];
            if (!entry) return;
            const graph = typeof entry === "string"
              ? { start: "line", nodes: { line: { speaker: null, text: entry, next: null } } }
              : entry;
            dialogueRunner?.start(graph);
          },
          onProximity: () => {},
        }));
      }

      return;
    }

    // ── Spawn point ──────────────────────────────────────────────────────────
    if (name === "spawn") {
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      spawn = new THREE.Vector3(wp.x, 0.45, wp.z);
      return;
    }

    // ── Interactable object ──────────────────────────────────────────────────
    // interact_<id>  — activates on Space press within 1 unit.
    //   Looks up dialogues[id] for the conversation graph.
    //   Supports a plain string shorthand: "A dusty lamp." → one-liner dialogue.
    //   Visual mesh/empty stays in scene; pair with col_* or colbox_* for collision.
    if (name.startsWith("interact_")) {
      const id = name.slice("interact_".length);
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      const marker = new THREE.Object3D();
      marker.position.copy(wp);
      group.add(marker);

      interactables.add(new Interactable({
        object: marker,
        radius: 1.0,
        key: interactionKey,
        onInteract: (ctx) => {
          if (dialogueRunner?.active) return;

          // If there's an NPC with the same id, turn them to face the player
          const npc = npcMap.get(id);
          if (npc && ctx?.playerPos) {
            npc.faceToward(ctx.playerPos.x, ctx.playerPos.z);
          }

          const entry = dialogues[id];
          if (!entry) return;
          const graph = typeof entry === "string"
            ? { start: "line", nodes: { line: { speaker: null, text: entry, next: null } } }
            : entry;
          dialogueRunner?.start(graph);
        },
        onProximity: () => {},
      }));
      return;
    }

    // ── Exit triggers ────────────────────────────────────────────────────────
    if (name.startsWith("exit_")) {
      // Suffixes: "locked" = Space + flag check, "door" = Space only, none = walk-through
      const parts = name.split("_");
      const lastPart = parts[parts.length - 1];
      const isLocked   = lastPart === "locked";
      const isInteract = lastPart === "door" || isLocked; // requires Space press
      let targetName = isInteract ? parts.slice(1, -1).join("_") : parts.slice(1).join("_");

      const marker = new THREE.Object3D();
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      marker.position.copy(wp);
      group.add(marker);

      // Resolve Blender dedup suffixes that weren't caught by the regex strip.
      // Blender may append digits without a dot (e.g. "exit_hallway003" instead
      // of "exit_hallway.003"). If targetName doesn't directly match a sector,
      // find the longest registered sector name that is a prefix of targetName
      // and whose remainder is purely digits (with optional leading dot).
      if (hasSectors && !sectorManager._sectors.has(targetName)) {
        let bestLen = 0;
        for (const sectorName of sectorManager._sectors.keys()) {
          const remainder = targetName.slice(sectorName.length);
          if (
            targetName.startsWith(sectorName) &&
            sectorName.length > bestLen &&
            /^\.?\d+$/.test(remainder)
          ) {
            targetName = sectorName;
            bestLen = sectorName.length;
          }
        }
      }

      // Sector-to-sector: proximity-driven fade + soft switch at doorway
      const isSectorExit = hasSectors && sectorManager._sectors.has(targetName);

      if (isSectorExit) {
        const sourceSector = getParentSectorName(obj);

        // Compute stable approach direction ONCE at parse time.
        // Direction = exit → target sector center (points into the target sector).
        // Using the TARGET center (not source) is more reliable: the exit is always
        // at the sector boundary, so the target center is always clearly on the far
        // side and the direction is guaranteed non-degenerate (no near-zero risk).
        let approachDir = { x: 0, z: 1 }; // fallback
        const tgtGroup = sectorManager._sectors.get(targetName)?.group;
        if (tgtGroup) {
          tgtGroup.updateWorldMatrix(true, true);
          const tgtBox = new THREE.Box3().setFromObject(tgtGroup);
          const tgtCenter = new THREE.Vector3();
          tgtBox.getCenter(tgtCenter);
          const dx = tgtCenter.x - wp.x;
          const dz = tgtCenter.z - wp.z;
          const len = Math.sqrt(dx * dx + dz * dz) || 1;
          approachDir = { x: dx / len, z: dz / len };
        }

        interactables.add(new Interactable({
          object: marker,
          radius: 2.0, // approach detection radius
          key: "__zone__",
          onInteract: () => {},
          onProximity: (_ctx, near) => {
            if (!sourceSector) return;
            // Only respond to exits in the player's current sector
            if (sectorManager._activeSector !== sourceSector) return;

            if (near) {
              sectorManager.approachTarget(targetName, marker.position, approachDir);
            } else {
              sectorManager.clearTarget(targetName);
            }
          },
        }));
      } else if (isLocked) {
        // Locked door: Space to interact, flag required
        interactables.add(new Interactable({
          object: marker,
          radius: 1.2,
          key: interactionKey,
          onInteract: () => {
            const unlockFlag = `${targetName}_unlocked`;
            if (!gameState?.flags?.has(unlockFlag)) {
              dialogue?.showLine?.("It's locked.");
              return;
            }
            onExit(targetName);
          },
          onProximity: () => {},
        }));
      } else if (isInteract) {
        // Door: Space to interact, no flag required
        interactables.add(new Interactable({
          object: marker,
          radius: 1.2,
          key: interactionKey,
          onInteract: () => onExit(targetName),
          onProximity: () => {},
        }));
      } else {
        // Open exit: walk through (cave, portal, open doorway)
        let wasNear = false;
        interactables.add(new Interactable({
          object: marker,
          radius: 1.2,
          key: "__zone__",
          onInteract: () => {},
          onProximity: (_ctx, near) => {
            if (near === wasNear) return;
            wasNear = near;
            if (near) onExit(targetName);
          },
        }));
      }
      return;
    }
  });

  const result = { group, colliders, interactables, spawn, npcs: npcsArr };

  // Only include sectorManager if the GLB actually has sectors
  if (hasSectors) {
    result.sectorManager = sectorManager;

    // Activate the first sector by default
    const firstSector = [...sectorManager._sectors.keys()][0];
    if (firstSector) sectorManager.setActiveSector(firstSector);
  }

  return result;
}
