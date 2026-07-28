import * as THREE from "three";

export function createPixelRenderer({
  internalW,
  internalH,
  clearColor = 0x000000,
}) {
  // Base renderer
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
  renderer.setPixelRatio(1);
  renderer.setClearColor(clearColor, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // no gamma — pixel art colors pass through exact

  renderer.domElement.style.imageRendering = "pixelated";
  renderer.domElement.style.display = "block";

  // Render target for low-res internal rendering
  const rt = new THREE.WebGLRenderTarget(internalW, internalH, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.generateMipmaps = false;

  // Fullscreen pass scene (present the low-res texture)
  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postMat = new THREE.MeshBasicMaterial({ map: rt.texture });
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
  postScene.add(postQuad);

  function mountToBody() {
    document.body.style.margin = "0";
    document.body.style.background = "#000";
    document.body.style.overflow = "hidden";
    document.body.appendChild(renderer.domElement);
  }

  // Integer-scale fit for crisp pixels
  function resizeToWindow() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const scaleX = Math.floor(vw / internalW);
    const scaleY = Math.floor(vh / internalH);
    const scale = Math.max(1, Math.min(scaleX, scaleY));

    const outW = internalW * scale;
    const outH = internalH * scale;

    renderer.setSize(outW, outH, false);

    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.left = `${Math.floor((vw - outW) / 2)}px`;
    renderer.domElement.style.top = `${Math.floor((vh - outH) / 2)}px`;
  }

  function render(scene, camera) {
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  }

  return {
    renderer,
    rt,
    mountToBody,
    resizeToWindow,
    render,
  };
}
