import * as THREE from "three";
import { resolveCircleCollisions } from "../engine/collision.js";

// Your spritesheet row order (top -> bottom):
// 0:S, 1:SW, 2:W, 3:NW, 4:N, 5:NE, 6:E, 7:SE
const DIRS = 8;
const FRAMES = 2;

// Screen-space direction mapping (WASD => sprite dir index)
const DIR_FROM_SCREEN = {
  N: 4,
  NE: 5,
  E: 6,
  SE: 7,
  S: 0,
  SW: 1,
  W: 2,
  NW: 3,
};

function setSpriteCell(tex, dirIndex, frameIndex) {
  // rows are top->bottom in the PNG, but texture offset treats (0,0) as bottom-left
  const rowFromTop = dirIndex;
  const rowFromBottom = (DIRS - 1) - rowFromTop;

  tex.repeat.set(1 / FRAMES, 1 / DIRS);
  tex.offset.set(frameIndex / FRAMES, rowFromBottom / DIRS);
  tex.needsUpdate = true;
}

function makePlaceholderSpriteTexture() {
  const c = document.createElement("canvas");
  c.width = 40; // make it match your eventual sheet proportions better
  c.height = 30;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(16, 6, 8, 10);
  ctx.fillStyle = "#a0c4ff";
  ctx.fillRect(14, 16, 12, 12);
  ctx.fillStyle = "#000000";
  ctx.fillRect(18, 10, 2, 2);
  ctx.fillRect(20, 10, 2, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export class Player {
  constructor(scene, {
    speed = 2.0,
    bounds = { minX: -2.6, maxX: 2.6, minZ: -2.6, maxZ: 2.6 },

    planeHeight = 1.0,
    planeWidth = 20 / 30,

    usePlaceholder = true,
    spriteSheetUrl = null,

    // if your plane faces “backwards” after billboarding, flip this
    billboardFlipY = true,
  } = {}) {
    this.speed = speed;
    this.bounds = bounds;
    this.billboardFlipY = billboardFlipY;

    this.tmpForward = new THREE.Vector3();
    this.tmpRight = new THREE.Vector3();
    this.moveWorld = new THREE.Vector3();

    // True position (for physics/collision) — mesh.position gets the snapped visual position
    this.truePos = new THREE.Vector3();

    // This is the sprite facing index in YOUR row order (0..7)
    this.facingDir = DIR_FROM_SCREEN.S; // start facing South

    // For idle camera-rotation shifting
    this.lastYawIndex = 0;

    // animation time
    this.walkTime = 0;

    // texture
    if (usePlaceholder) {
      this.tex = makePlaceholderSpriteTexture();
    } else if (spriteSheetUrl) {
      this.tex = new THREE.TextureLoader().load(spriteSheetUrl);
      this.tex.minFilter = THREE.NearestFilter;
      this.tex.magFilter = THREE.NearestFilter;
      this.tex.generateMipmaps = false;
      this.tex.wrapS = THREE.ClampToEdgeWrapping;
      this.tex.wrapT = THREE.ClampToEdgeWrapping;
    } else {
      throw new Error("Player: set usePlaceholder=true or provide spriteSheetUrl.");
    }

    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
      depthTest: true,
      fog: false,
    });

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(planeWidth, planeHeight), mat);
    this.mesh.renderOrder = 999;    // render after all room geometry
    this.mesh.position.set(-1.0, 0.45, 1.0);
    scene.add(this.mesh);

    // Silhouette: gray ghost shown only where player is behind opaque geometry
    const silhouetteMat = new THREE.MeshBasicMaterial({
      color: 0x666666,
      map: this.tex,
      transparent: true,
      opacity: 0.45,
      alphaTest: 0.1,
      depthTest: true,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.silhouetteMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(planeWidth, planeHeight),
      silhouetteMat,
    );
    this.silhouetteMesh.renderOrder = 997; // draw before NPC (998) and player (999)
    scene.add(this.silhouetteMesh);

    this.truePos.copy(this.mesh.position);

    // Keep a reference to the original texture for restoring after a swap
    this._originalTex = this.tex;

    // initialize
    setSpriteCell(this.tex, this.facingDir, 0);
  }

  /**
   * Swap to a different sprite sheet (e.g. wading through tall grass).
   * Safe to call even if the URL hasn't loaded yet — Three.js handles it gracefully.
   */
  swapTexture(url) {
    if (this.tex === this._originalTex && this.mesh.material.map?.image?.currentSrc?.includes(url)) return;
    const newTex = new THREE.TextureLoader().load(url);
    newTex.minFilter = THREE.NearestFilter;
    newTex.magFilter = THREE.NearestFilter;
    newTex.generateMipmaps = false;
    newTex.wrapS = THREE.ClampToEdgeWrapping;
    newTex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex = newTex;
    this.mesh.material.map = newTex;
    this.mesh.material.needsUpdate = true;
    this.silhouetteMesh.material.map = newTex;
    this.silhouetteMesh.material.needsUpdate = true;
  }

  /** Restore the original sprite sheet loaded at construction. */
  restoreTexture() {
    if (this.tex === this._originalTex) return;
    this.tex = this._originalTex;
    this.mesh.material.map = this._originalTex;
    this.mesh.material.needsUpdate = true;
    this.silhouetteMesh.material.map = this._originalTex;
    this.silhouetteMesh.material.needsUpdate = true;
  }

  update({ dt, camera, keys, yawIndex, colliders = [], playerRadius = 0.25, movementEnabled = true }) {
    // --- Camera-relative basis on XZ plane ---
    camera.getWorldDirection(this.tmpForward);
    this.tmpForward.y = 0;
    this.tmpForward.normalize();

    this.tmpRight.copy(this.tmpForward).cross(new THREE.Vector3(0, 1, 0)).normalize();

    // const movementEnabled = opts.movementEnabled ?? true;

    // --- Read input as SCREEN-space direction first ---
    const up = movementEnabled && (keys.has("KeyW") || keys.has("ArrowUp"));
    const down = movementEnabled && (keys.has("KeyS") || keys.has("ArrowDown"));
    const left = movementEnabled && (keys.has("KeyA") || keys.has("ArrowLeft"));
    const right = movementEnabled && (keys.has("KeyD") || keys.has("ArrowRight"));

    const moving = up || down || left || right;

    // --- Moving: camera-relative motion + sprite faces the screen direction ---
    if (moving) {
      // 1) choose facing based on SCREEN direction (not world)
      let dir = null;
      if (up && right) dir = DIR_FROM_SCREEN.NE;
      else if (up && left) dir = DIR_FROM_SCREEN.NW;
      else if (down && right) dir = DIR_FROM_SCREEN.SE;
      else if (down && left) dir = DIR_FROM_SCREEN.SW;
      else if (up) dir = DIR_FROM_SCREEN.N;
      else if (down) dir = DIR_FROM_SCREEN.S;
      else if (right) dir = DIR_FROM_SCREEN.E;
      else if (left) dir = DIR_FROM_SCREEN.W;

      this.facingDir = dir;

      // 2) move in world using camera basis
      this.moveWorld.set(0, 0, 0);
      if (up) this.moveWorld.add(this.tmpForward);
      if (down) this.moveWorld.addScaledVector(this.tmpForward, -1);
      if (right) this.moveWorld.add(this.tmpRight);
      if (left) this.moveWorld.addScaledVector(this.tmpRight, -1);

      if (this.moveWorld.lengthSq() > 0) {
        this.moveWorld.normalize();
        this.truePos.addScaledVector(this.moveWorld, this.speed * dt);
      }

      // animate
      this.walkTime += dt;
    } else {
      // --- Idle: adjust facing only when camera steps change ---
      this.walkTime = 0;

      // yawIndex is 0..7 (each step = 45°)
      // Determine delta in steps, with wrap-around
      let delta = (yawIndex - this.lastYawIndex) % DIRS;
      if (delta < 0) delta += DIRS;
      if (delta > 4) delta -= DIRS; // choose shortest signed delta (-4..+4)

      if (delta !== 0) {
        this.facingDir = (this.facingDir - delta) % DIRS;
        if (this.facingDir < 0) this.facingDir += DIRS;
        this.lastYawIndex = yawIndex;
      }
    }

    // Collision resolution on true position
    const resolved = resolveCircleCollisions({
        x: this.truePos.x,
        z: this.truePos.z,
        radius: playerRadius,
        colliders,
    });
    this.truePos.x = resolved.x;
    this.truePos.z = resolved.z;

    // Clamp bounds (null = rely on collision walls instead)
    if (this.bounds) {
      this.truePos.x = THREE.MathUtils.clamp(this.truePos.x, this.bounds.minX, this.bounds.maxX);
      this.truePos.z = THREE.MathUtils.clamp(this.truePos.z, this.bounds.minZ, this.bounds.maxZ);
    }

    // No per-sprite pixel snap — camera-level snapping handles pixel alignment
    this.mesh.position.copy(this.truePos);










    // Billboard (screen-aligned to avoid foreshortening “squash”)
    this.mesh.quaternion.copy(camera.quaternion);
    if (this.billboardFlipY) this.mesh.rotateY(Math.PI);

    // Keep silhouette co-located with main mesh
    this.silhouetteMesh.position.copy(this.mesh.position);
    this.silhouetteMesh.quaternion.copy(this.mesh.quaternion);

    // Sprite frame selection
    const frame = moving ? (Math.floor(this.walkTime / 0.15) % 2) : 0;
    setSpriteCell(this.tex, this.facingDir, frame);
  }
}
