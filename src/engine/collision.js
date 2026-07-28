import * as THREE from "three";

/**
 * Colliders are plain objects:
 * Circle: { type: "circle", x, z, r, tag, id }
 * Box:    { type: "box", x, z, halfW, halfD, tag, id }
 *         x,z = center; halfW = half-width (X axis); halfD = half-depth (Z axis)
 *
 * We use 2D (XZ) collisions since your world is effectively top-down movement.
 */

export function circleCollider({ x, z, r, tag = "solid", id = "" }) {
  return { type: "circle", x, z, r, tag, id };
}

export function boxCollider({ x, z, halfW, halfD, tag = "solid", id = "" }) {
  return { type: "box", x, z, halfW, halfD, tag, id };
}

export function resolveCircleCollisions({ x, z, radius, colliders = [] }) {
  let px = x;
  let pz = z;

  for (const c of colliders) {
    if (c.tag !== "solid") continue;

    if (c.type === "circle") {
      const dx = px - c.x;
      const dz = pz - c.z;
      const minDist = radius + c.r;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.0001;
        const push = minDist - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      }
    } else if (c.type === "box") {
      // Circle-vs-AABB: find closest point on box to circle center, push out
      const closestX = Math.max(c.x - c.halfW, Math.min(px, c.x + c.halfW));
      const closestZ = Math.max(c.z - c.halfD, Math.min(pz, c.z + c.halfD));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq < 0.00001) {
          // Circle center is inside the box — push out along shortest axis
          const overlapX = c.halfW - Math.abs(px - c.x) + radius;
          const overlapZ = c.halfD - Math.abs(pz - c.z) + radius;
          if (overlapX < overlapZ) {
            px += px < c.x ? -overlapX : overlapX;
          } else {
            pz += pz < c.z ? -overlapZ : overlapZ;
          }
        } else {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        }
      }
    }
  }

  return { x: px, z: pz };
}

export function queryCircleOverlaps({ x, z, radius, colliders = [], tag = "interact" }) {
  // Returns all colliders overlapping a circle, used for interactions.
  const hits = [];

  for (const c of colliders) {
    if (c.type !== "circle" || c.tag !== tag) continue;

    const dx = x - c.x;
    const dz = z - c.z;
    const minDist = radius + c.r;

    if (dx * dx + dz * dz <= minDist * minDist) {
      hits.push(c);
    }
  }

  return hits;
}
