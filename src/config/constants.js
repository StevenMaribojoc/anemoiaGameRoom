// src/config/constants.js
export const CONFIG = {
  internal: { w: 320, h: 180 },

  camera: {
    frustumHeight: 6,
    tiltDeg: 55,
    orbitRadius: 9.5,
    yawStepDeg: 45,
    easePow: 0.001,
  },

  player: {
    speed: 2.0,
    radius: 0.25, // used by collision solver
    bounds: { minX: -2.6, maxX: 2.6, minZ: -2.6, maxZ: 2.6 },
    planeHeight: 1.0,
    planeWidth: 20 / 30,
    spriteSheetUrl: "/assets/player_sheet.png",
    grassSpriteSheetUrl: "/assets/player_grass.png",
  },

  interaction: {
    key: "Space", // or "KeyF"
  },

  sectorOcclusion: {
    fadeOpacity: 0.08,      // how transparent occluding walls become
    fadeSpeed: 5.0,         // lerp speed (higher = faster fade, ~200ms at 5.0)
  },
};
