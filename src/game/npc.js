// src/game/npc.js
import * as THREE from "three";

// Row order matches player.js sprite sheet convention:
// top→bottom: 0:S, 1:SW, 2:W, 3:NW, 4:N, 5:NE, 6:E, 7:SE
// (S = facing toward camera / viewer, N = facing away)

// Clockwise index (0=N, 1=NE, ..., 7=NW) → sprite sheet row
const CLOCKWISE_TO_ROW = [4, 5, 6, 7, 0, 1, 2, 3];

function setSpriteCell(tex, rowIndex, frameIndex, totalRows, totalCols) {
  // Three.js UV (0,0) = bottom-left, but sprite sheet row 0 = top → flip row
  const rowFromBottom = (totalRows - 1) - rowIndex;
  tex.repeat.set(1 / totalCols, 1 / totalRows);
  tex.offset.set(frameIndex / totalCols, rowFromBottom / totalRows);
  tex.needsUpdate = true;
}

export class NPC {
  /**
   * A billboard NPC sprite with 8-direction facing and idle frame animation.
   *
   * @param {object} opts
   * @param {THREE.Mesh}       opts.mesh           Billboard plane mesh (already in scene group)
   * @param {object}           opts.collider        Plain collider data object — x/z are mutable for future movement
   * @param {THREE.Object3D}   opts.interactMarker  Object3D used as the Interactable origin
   * @param {object}           opts.def             NPC definition from content file:
   *   def.cols       {number}  Sprite sheet frame columns (default 1 = static)
   *   def.rows       {number}  Sprite sheet direction rows (default 1, use 8 for 8-direction)
   *   def.frameTime  {number}  Seconds per idle animation frame (default 0.25)
   *   def.facing     {{x,z}}  Initial world-space facing direction (default {x:0,z:1} = south)
   *   def.flipY      {boolean} Flip billboard on Y axis (default false — matches player setup in main.js)
   */
  constructor({ mesh, collider, interactMarker, def }) {
    this.mesh         = mesh;
    this.collider     = collider;
    this.interactMarker = interactMarker;

    this.cols        = def.cols        ?? 1;
    this.rows        = def.rows        ?? 1;
    this.frameTime   = def.frameTime   ?? 0.25;
    this.flipY       = def.flipY       ?? false;
    this.trackPlayer = def.trackPlayer ?? false;

    // World-space facing direction (normalized XZ).
    // Default: south (toward a camera positioned at +Z looking at origin).
    const f   = def.facing ?? { x: 0, z: 1 };
    const len = Math.sqrt(f.x * f.x + f.z * f.z) || 1;
    this.facing = { x: f.x / len, z: f.z / len };

    // Animation state
    this._frameTimer = 0;
    this._frame      = 0;

    // Reusable vectors (avoids per-frame allocation)
    this._camFwd = new THREE.Vector3();
    this._camRgt = new THREE.Vector3();
    this._up     = new THREE.Vector3(0, 1, 0);

    // Initialise texture tiling if this is a sprite sheet
    const tex = mesh.material.map;
    if (tex && (this.cols > 1 || this.rows > 1)) {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      setSpriteCell(tex, 0, 0, this.rows, this.cols);
    }
  }

  /**
   * Turn the NPC to face toward a world-space XZ position.
   * Call this when interaction starts so the NPC looks at the player.
   */
  faceToward(px, pz) {
    const dx  = px - this.mesh.position.x;
    const dz  = pz - this.mesh.position.z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    this.facing.x = dx / len;
    this.facing.z = dz / len;
  }

  /**
   * Per-frame update. Call from the main tick loop.
   * @param {{ dt: number, camera: THREE.Camera }} opts
   */
  update({ dt, camera, playerPos }) {
    // ── Billboard: face camera (same as player) ──────────────────────────────
    this.mesh.quaternion.copy(camera.quaternion);
    if (this.flipY) this.mesh.rotateY(Math.PI);

    // ── trackPlayer: always face toward player ────────────────────────────────
    if (this.trackPlayer && playerPos) {
      this.faceToward(playerPos.x, playerPos.z);
    }

    // ── Idle frame animation ─────────────────────────────────────────────────
    if (this.cols > 1) {
      this._frameTimer += dt;
      if (this._frameTimer >= this.frameTime) {
        this._frameTimer -= this.frameTime;
        this._frame = (this._frame + 1) % this.cols;
      }
    }

    // ── Sprite row: convert world-facing direction to screen-space row ────────
    const row = this.rows > 1 ? this._worldFacingToRow(camera) : 0;

    const tex = this.mesh.material.map;
    if (tex) setSpriteCell(tex, row, this._frame, this.rows, this.cols);
  }

  /**
   * Map this NPC's world-space facing direction to one of the 8 sprite rows
   * by projecting it onto the camera's XZ basis (same basis the player uses
   * to convert WASD input into world movement and sprite direction).
   *
   * Camera "forward" on XZ = "N" direction (NPC back faces camera).
   * Camera "right"   on XZ = "E" direction (NPC faces screen-right).
   */
  _worldFacingToRow(camera) {
    // Camera's forward XZ direction (same as player.js tmpForward)
    camera.getWorldDirection(this._camFwd);
    this._camFwd.y = 0;
    this._camFwd.normalize();

    // Camera's screen-right direction (same as player.js tmpRight)
    this._camRgt.copy(this._camFwd).cross(this._up).normalize();

    // Project NPC facing onto camera basis → screen-space (forward, right) components
    const screenFwd = this.facing.x * this._camFwd.x + this.facing.z * this._camFwd.z;
    const screenRgt = this.facing.x * this._camRgt.x + this.facing.z * this._camRgt.z;

    // atan2: angle from N (forward) going clockwise toward E (right).
    // 0 = N, π/2 = E, ±π = S, -π/2 = W
    const angle = Math.atan2(screenRgt, screenFwd);

    // Quantise to the nearest of 8 directions (45° each).
    const step = Math.PI / 4;
    let clockwiseIdx = Math.round(angle / step);
    clockwiseIdx = ((clockwiseIdx % 8) + 8) % 8; // 0..7, N=0 clockwise

    return CLOCKWISE_TO_ROW[clockwiseIdx];
  }
}
