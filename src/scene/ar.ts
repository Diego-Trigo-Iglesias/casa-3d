import {
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  RingGeometry,
  Scene,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Object3D } from "three";

/** Shows a piece through the camera of an Android phone: it goes where the floor is touched. */
export const openCamera = async (piece: Object3D, overlay: HTMLElement) => {
  const session = await navigator.xr!.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["dom-overlay"],
    domOverlay: { root: overlay },
  });
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local");

  const scene = new Scene();
  const generator = new PMREMGenerator(renderer);
  const light = generator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = light.texture;
  scene.environmentIntensity = 0.7;
  const placed = new Group().add(piece);
  placed.visible = false;
  const ring = new Mesh(
    new RingGeometry(0.09, 0.11, 40).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: "#ffffff" }),
  );
  ring.visible = false;
  scene.add(placed, ring);

  let source: XRHitTestSource | undefined;
  const end = new Promise<void>((resolve) =>
    session.addEventListener("end", () => {
      source?.cancel();
      renderer.setAnimationLoop(null);
      ring.geometry.dispose();
      ring.material.dispose();
      light.dispose();
      generator.dispose();
      renderer.dispose();
      resolve();
    }),
  );
  const camera = new PerspectiveCamera();
  // Before the session: afterwards it would also run outside it, and erase what the session draws.
  renderer.setAnimationLoop((_, frame) => {
    const space = renderer.xr.getReferenceSpace();
    const pose = source && space && frame?.getHitTestResults(source)[0]?.getPose(space);
    ring.visible = Boolean(pose);
    if (pose) ring.position.setFromMatrixPosition(new Matrix4().fromArray(pose.transform.matrix));
    renderer.render(scene, camera);
  });
  try {
    await renderer.xr.setSession(session);
    source = await session.requestHitTestSource!({ space: await session.requestReferenceSpace("viewer") });
  } catch (error) {
    await session.end();
    throw error;
  }

  session.addEventListener("select", () => {
    if (!ring.visible) return;
    placed.position.copy(ring.position);
    // Facing whoever looks at it.
    const { x, z } = renderer.xr.getCamera().position;
    placed.rotation.y = Math.atan2(x - placed.position.x, z - placed.position.z);
    placed.visible = true;
  });
  return { stop: () => session.end(), end };
};
