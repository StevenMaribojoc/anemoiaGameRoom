// src/engine/worldLabel.js

/**
 * Creates a DOM text element that tracks a fixed 3D world position.
 *
 * Since projection is only recalculated on resize (not every frame),
 * this is only suitable for fixed-camera rooms where the projected
 * position never changes during play.
 *
 * Usage:
 *   const label = createWorldLabel({
 *     text: "How did you get here?",
 *     worldPos: new THREE.Vector3(0, 2.2, -2.5),
 *     camera,
 *   });
 *   // Later, when leaving the room:
 *   label.dispose();
 *
 * @param {object} opts
 * @param {string}           opts.text      - Display text
 * @param {THREE.Vector3}    opts.worldPos  - 3D position to project
 * @param {THREE.Camera}     opts.camera    - Camera used for projection
 * @param {object}           [opts.style]   - Additional CSS properties (override defaults)
 */
export function createWorldLabel({ text, worldPos, camera, style = {} }) {
  const el = document.createElement("div");
  el.textContent = text;

  Object.assign(el.style, {
    position: "fixed",
    color: "#ffffff",
    fontFamily: "'Dogica', monospace",
    fontSize: "8px",
    letterSpacing: "1px",
    pointerEvents: "none",
    zIndex: "100",
    transform: "translateX(-50%)",
    whiteSpace: "nowrap",
    opacity: "0.85",
    ...style,
  });

  document.body.appendChild(el);

  const _v = worldPos.clone();

  function update() {
    // Project world → normalized device coords (-1..1)
    _v.copy(worldPos).project(camera);

    // Behind the camera — hide
    if (_v.z > 1) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";

    // NDC → CSS pixels (centered on the projected point)
    el.style.left = `${(_v.x + 1) / 2 * window.innerWidth}px`;
    el.style.top  = `${(-_v.y + 1) / 2 * window.innerHeight}px`;
  }

  function dispose() {
    window.removeEventListener("resize", update);
    el.remove();
  }

  window.addEventListener("resize", update);
  update();

  return { update, dispose };
}
