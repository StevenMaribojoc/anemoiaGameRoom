import { queryCircleOverlaps } from "../engine/collision.js";

export class InteractionSystem {
  constructor({ colliders, playerRadius = 0.25 }) {
    this.colliders = colliders;
    this.playerRadius = playerRadius;

    this.promptText = "";   // for UI later
    this.activeTarget = null;
  }

  update({ playerX, playerZ, keysJustPressed }) {
    const hits = queryCircleOverlaps({
      x: playerX,
      z: playerZ,
      radius: this.playerRadius,
      colliders: this.colliders,
      tag: "interact",
    });

    this.activeTarget = hits.length ? hits[0] : null;
    this.promptText = this.activeTarget ? "Press Space" : "";

    if (this.activeTarget && keysJustPressed.has("Space")) {
      // Fire an interaction event
      const id = this.activeTarget.id || "unknown";
      return { type: "interact", id };
    }

    return null;
  }
}
