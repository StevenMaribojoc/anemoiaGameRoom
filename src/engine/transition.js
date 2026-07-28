// src/engine/transition.js

/**
 * Creates a full-screen fade overlay for room transitions.
 *
 * Usage:
 *   const transition = createTransition();
 *   transition.fade(() => {
 *     // swap the room here — runs at peak black
 *   });
 */
export function createTransition({ duration = 200, color = "#000" } = {}) {
  const overlay = document.createElement("div");
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: ${color};
    opacity: 0;
    pointer-events: none;
    z-index: 999;
  `;
  document.body.appendChild(overlay);

  let busy = false;

  async function fade(callback) {
    if (busy) {
      await callback();
      return;
    }
    busy = true;

    // Fade to black
    overlay.style.transition = `opacity ${duration}ms ease-in`;
    overlay.style.opacity = "1";

    await new Promise((r) => setTimeout(r, duration));

    await callback(); // swap room at peak black (supports async room factories)

    // One frame delay so Three.js can render the new room before we reveal it
    requestAnimationFrame(() => {
      overlay.style.transition = `opacity ${duration}ms ease-out`;
      overlay.style.opacity = "0";
      setTimeout(() => { busy = false; }, duration);
    });
  }

  return { fade };
}
