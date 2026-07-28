// src/engine/sectorManager.js
import * as THREE from "three";
import { CONFIG } from "../config/constants.js";

/**
 * Manages sector-based visibility culling and wall occlusion.
 *
 * Doorway transition state machine:
 *   1. Idle       — only _activeSector visible
 *   2. Approach   — _targetSector fading in (0→1 over 2 units from exit)
 *   3. Bridge     — player crossed exit, both sectors at 1.0, can walk back
 *   4. Departing  — (within bridge) old sector fading out (1→0 over 2→3 units)
 *   5. Finalized  — old sector gone, _activeSector = new sector
 *
 * _activeSector doesn't change until the old sector has fully faded out.
 * Zone handlers only call approachTarget() / clearTarget().
 */
export class SectorManager {
  constructor() {
    /** @type {Map<string, { group: THREE.Object3D, walls: Array, colliders: Array }>} */
    this._sectors = new Map();

    this._activeSector = null;

    // Approach state
    this._targetSector = null;
    this._targetExitPos = null;   // { x, z }
    this._targetApproachDir = null; // { x, z } normalized, player→exit

    // Bridge state (both sectors visible, player at doorway)
    this._bridge = null; // { from, to, exitPos, approachDir }

    /** Crossfade state (stairs/elevators — separate from doorway logic) */
    this._crossfade = null;

    /** Reusable vector for camera world position */
    this._camPos = new THREE.Vector3();
  }

  // ── Registration (called during GLB parse) ──────────────────────────────

  addSector(name, groupObject) {
    if (!this._sectors.has(name)) {
      this._sectors.set(name, { group: groupObject, walls: [], colliders: [] });
    }
    groupObject.visible = false;
  }

  addWall(mesh, thinAxis, planeOffset, sectorName) {
    const sector = this._sectors.get(sectorName);
    if (!sector) return;

    sector.walls.push({
      mesh,
      thinAxis,
      planeOffset,
      currentOpacity: 1.0,
      targetOpacity: 1.0,
      originalOpacity: mesh.material.opacity ?? 1.0,
    });
  }

  addCollider(collider, sectorName) {
    const sector = this._sectors.get(sectorName);
    if (!sector) return;
    sector.colliders.push(collider);
  }

  // ── Sector switching ────────────────────────────────────────────────────

  /** Hard switch: shows only the named sector, hides all others. */
  setActiveSector(name) {
    this._crossfade = null;
    this._targetSector = null;
    this._targetExitPos = null;
    this._targetApproachDir = null;
    this._bridge = null;

    for (const [sectorName, sector] of this._sectors) {
      const active = sectorName === name;
      sector.group.visible = active;

      if (!active) {
        for (const w of sector.walls) {
          w.mesh.material.opacity = w.originalOpacity;
          w.mesh.material.depthWrite = true;
          w.currentOpacity = w.originalOpacity;
          w.targetOpacity = w.originalOpacity;
        }
      }
    }

    this._activeSector = name;
  }

  // ── Zone handler API ───────────────────────────────────────────────────

  /**
   * Signal that the player is near an exit leading to `name`.
   * @param {string} name - target sector name
   * @param {{ x: number, z: number }} exitPos - exit marker world position
   * @param {{ x: number, z: number }} approachDir - pre-computed direction (source center → exit), normalized
   */
  approachTarget(name, exitPos, approachDir) {
    if (this._bridge) return; // bridge handles visibility
    if (!this._sectors.has(name)) return;
    // Once a target is locked in, don't swap to a different one mid-approach.
    // If two exits overlap (player equidistant from two doors), first-registered
    // wins. Player must leave the first zone (clearTarget) before another can set.
    if (this._targetSector !== null && this._targetSector !== name) return;
    if (this._targetSector === name) return; // already set, no-op

    this._targetSector = name;
    this._targetExitPos = { x: exitPos.x, z: exitPos.z };
    this._targetApproachDir = approachDir;
  }

  /**
   * Signal that the player left the approach radius for `name`.
   */
  clearTarget(name) {
    if (this._targetSector !== name) return;
    if (this._bridge) return;
    const sector = this._sectors.get(name);
    if (sector) {
      sector.group.visible = false;
      this._setSectorOpacity(sector, 1.0);
    }
    this._targetSector = null;
    this._targetExitPos = null;
    this._targetApproachDir = null;
  }

  // ── Colliders ──────────────────────────────────────────────────────────

  /** Active sector colliders (+ both sectors during bridge). */
  get colliders() {
    if (this._bridge) {
      const from = this._sectors.get(this._bridge.from);
      const to = this._sectors.get(this._bridge.to);
      return [...(from?.colliders ?? []), ...(to?.colliders ?? [])];
    }
    if (this._crossfade) {
      const from = this._sectors.get(this._crossfade.from);
      const to = this._sectors.get(this._crossfade.to);
      return [...(from?.colliders ?? []), ...(to?.colliders ?? [])];
    }
    return this._sectors.get(this._activeSector)?.colliders ?? [];
  }

  // ── Crossfade (stairs / elevators) ──────────────────────────────────────

  crossfade(fromSector, toSector, progress) {
    const from = this._sectors.get(fromSector);
    const to = this._sectors.get(toSector);
    if (!from || !to) return;

    const p = THREE.MathUtils.clamp(progress, 0, 1);

    from.group.visible = true;
    to.group.visible = true;

    this._setSectorOpacity(from, 1.0 - p);
    this._setSectorOpacity(to, p);

    this._crossfade = { from: fromSector, to: toSector, progress: p };
    this._activeSector = null;

    if (p >= 1.0) {
      this._setSectorOpacity(from, 1.0);
      this.setActiveSector(toSector);
    } else if (p <= 0.0) {
      this._setSectorOpacity(to, 1.0);
      this.setActiveSector(fromSector);
    }
  }

  // ── Material helpers ───────────────────────────────────────────────────

  _setSectorOpacity(sector, opacity) {
    sector.group.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        // Lazy-clone so sectors don't share GLTF material instances.
        // Also permanently mark transparent=true so the material stays in
        // Three.js's transparent render queue and never jumps when opacity
        // changes (toggling transparent on/off causes a render-queue switch
        // that makes the material appear to pop rather than fade).
        if (!obj.material._sectorManaged) {
          obj.material = obj.material.clone();
          obj.material._sectorManaged = true;
          obj.material.transparent = true;
        }
        obj.material.opacity = opacity;
        obj.material.depthWrite = opacity >= 0.99;
      }
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  _xzDist(playerPos, exitPos) {
    const dx = playerPos.x - exitPos.x;
    const dz = playerPos.z - exitPos.z;
    return Math.sqrt(dx * dx + dz * dz);
  }

  /** Signed distance along the approach direction. Positive = target side. */
  _exitSide(playerPos, exitPos, approachDir) {
    return (playerPos.x - exitPos.x) * approachDir.x +
           (playerPos.z - exitPos.z) * approachDir.z;
  }

  // ── Per-frame update ───────────────────────────────────────────────────

  update({ dt, camera, playerPos }) {
    if (!playerPos) return;

    const cfg = CONFIG.sectorOcclusion ?? {};
    const approachRadius = cfg.approachRadius ?? 2.0;
    const graceRadius = cfg.graceRadius ?? 2.0;
    const fadeOutEnd = cfg.fadeOutEnd ?? 3.0;

    // ── Bridge: player at doorway, both sectors visible ─────────────────
    if (this._bridge) {
      const dist = this._xzDist(playerPos, this._bridge.exitPos);
      const side = this._exitSide(
        playerPos, this._bridge.exitPos, this._bridge.approachDir,
      );

      // Cancel bridge only if player is clearly back on the original side
      // (past a hysteresis threshold to prevent flicker at the doorway)
      if (side < 0 && dist > 0.3) {
        // Hide target sector
        const toSec = this._sectors.get(this._bridge.to);
        if (toSec) {
          toSec.group.visible = false;
          this._setSectorOpacity(toSec, 1.0);
        }
        // Restore from sector to full opacity (may have been partially faded)
        const fromSec = this._sectors.get(this._bridge.from);
        if (fromSec) {
          fromSec.group.visible = true;
          this._setSectorOpacity(fromSec, 1.0);
        }
        this._bridge = null;
        // Zone handler will re-trigger approachTarget if still within radius
      } else if (side >= 0) {
        // Player on target side → fade out old sector based on distance
        const fromSec = this._sectors.get(this._bridge.from);

        if (fromSec) {
          let t;
          if (dist <= graceRadius) {
            t = 1.0;
          } else if (dist <= fadeOutEnd) {
            t = 1.0 - (dist - graceRadius) / (fadeOutEnd - graceRadius);
          } else {
            t = 0;
          }

          fromSec.group.visible = t > 0.01;
          this._setSectorOpacity(fromSec, t);

          if (t <= 0.01) {
            // Old sector fully gone → finalize switch
            this._activeSector = this._bridge.to;
            this._bridge = null;
          }
        }
      }
      // else: player near doorway (within hysteresis), both sectors stay at 1.0
    }
    // ── Approaching target sector ────────────────────────────────────────
    else if (this._targetSector) {
      const target = this._sectors.get(this._targetSector);
      if (target) {
        const dist = this._xzDist(playerPos, this._targetExitPos);
        const side = this._exitSide(
          playerPos, this._targetExitPos, this._targetApproachDir,
        );

        // Use signed distance: once past the exit, target stays at 1.0
        let t;
        if (side >= 0) {
          t = 1.0; // past exit → fully visible
        } else {
          t = THREE.MathUtils.clamp(1.0 - dist / approachRadius, 0, 1);
        }

        target.group.visible = t > 0.01;
        this._setSectorOpacity(target, t);

        // Enter bridge when player crosses the exit (positive side)
        if (side >= 0) {
          this._bridge = {
            from: this._activeSector,
            to: this._targetSector,
            exitPos: this._targetExitPos,
            approachDir: this._targetApproachDir,
          };
          this._setSectorOpacity(target, 1.0);
          target.group.visible = true;

          this._targetSector = null;
          this._targetExitPos = null;
          this._targetApproachDir = null;
        }
      }
    }

    // ── Wall occlusion (runs on sector the player is in) ────────────────
    // During bridge the player is in the target sector
    const wallSectorName = this._bridge ? this._bridge.to : this._activeSector;
    const sector = wallSectorName ? this._sectors.get(wallSectorName) : null;
    if (!sector || sector.walls.length === 0) return;

    const fadeOpacity = cfg.fadeOpacity ?? 0.08;
    const fadeSpeed = cfg.fadeSpeed ?? 5.0;

    camera.getWorldPosition(this._camPos);

    for (const w of sector.walls) {
      const camVal = this._camPos[w.thinAxis];
      const playerVal = playerPos[w.thinAxis];
      const wallVal = w.planeOffset;

      const between = (camVal - wallVal) * (playerVal - wallVal) < 0;
      w.targetOpacity = between ? fadeOpacity : 1.0;

      w.currentOpacity = THREE.MathUtils.lerp(
        w.currentOpacity,
        w.targetOpacity,
        1 - Math.pow(1e-4, dt * fadeSpeed),
      );

      if (Math.abs(w.currentOpacity - w.targetOpacity) < 0.005) {
        w.currentOpacity = w.targetOpacity;
      }

      w.mesh.material.opacity = w.currentOpacity;
      w.mesh.material.depthWrite = w.currentOpacity >= 0.99;
    }
  }

  // ── Cleanup ─────────────────────────────────────────────────────────────

  clear() {
    for (const [, sector] of this._sectors) {
      for (const w of sector.walls) {
        w.mesh.material.opacity = w.originalOpacity;
        w.mesh.material.depthWrite = true;
      }
    }
    this._sectors.clear();
    this._activeSector = null;
    this._targetSector = null;
    this._bridge = null;
    this._crossfade = null;
  }
}
