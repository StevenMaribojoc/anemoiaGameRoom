// src/game/roomManager.js
export class RoomManager {
  constructor(scene) {
    this.scene = scene;
    this.current = null; // { group, colliders, interactables, spawn, sectorManager? }
  }

  async load(roomFactory) {
    if (this.current) {
      this.current.sectorManager?.clear();
      this.current.cleanup?.();
      this.scene.remove(this.current.group);
    }

    this.current = await roomFactory();
    this.scene.add(this.current.group);

    return this.current;
  }

  get colliders() {
    // If the room has sectors, use sector-filtered colliders + room-level colliders
    const sectorColliders = this.current?.sectorManager?.colliders ?? [];
    const roomColliders = this.current?.colliders ?? [];
    return sectorColliders.length > 0
      ? [...roomColliders, ...sectorColliders]
      : roomColliders;
  }

  get interactables() {
    return this.current?.interactables ?? null;
  }

  get spawn() {
    return this.current?.spawn ?? null;
  }

  get cameraLocked() {
    return this.current?.cameraLocked ?? false;
  }

  get sectorManager() {
    return this.current?.sectorManager ?? null;
  }

  get npcs() {
    return this.current?.npcs ?? [];
  }
}
