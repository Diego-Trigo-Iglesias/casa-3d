import { Box3, Color, Group, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Material, Object3D } from "three";
import type { HomeObject } from "../data/objects";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export interface Model {
  data: HomeObject;
  root: Group;
  copies: Group[];
  size: Vector3;
  triangles: number;
}

const meshesOf = (object: Object3D) => {
  const meshes: Mesh[] = [];
  object.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
};

export const loadModel = async (data: HomeObject, anisotropy: number): Promise<Model> => {
  const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${data.id}.glb`);

  let triangles = 0;
  for (const mesh of meshesOf(scene)) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.objectId = data.id;
    const vertices = mesh.geometry.index?.count ?? mesh.geometry.attributes.position!.count;
    triangles += (vertices / 3) * (mesh instanceof InstancedMesh ? mesh.count : 1);
    for (const material of [mesh.material].flat() as MeshStandardMaterial[]) {
      // The sources paint the glass black: make it clear, with sharp reflections.
      if (/glass/i.test(material.name) && material.transparent) {
        Object.assign(material, {
          map: null,
          color: new Color("#000"),
          opacity: 0.08,
          roughness: 0.04,
          roughnessMap: null,
          metalnessMap: null,
          metalness: 0,
        });
        mesh.castShadow = false;
      }
      for (const map of [material.map, material.normalMap, material.roughnessMap]) {
        if (map) map.anisotropy = anisotropy;
      }
    }
  }

  // Sources place their origin differently: measure and centre them all.
  const box = new Box3().setFromObject(scene);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  scene.position.sub(new Vector3(centre.x, data.anchor === "top" ? box.max.y : box.min.y, centre.z));

  const place = (content: Object3D, position: HomeObject["position"], yaw = 0) => {
    const group = new Group().add(content);
    group.position.fromArray(position);
    group.rotation.y = MathUtils.degToRad(yaw);
    return group;
  };
  const copies = (data.copies ?? []).map(({ position, yaw }) => place(scene.clone(), position, yaw));
  return {
    data,
    root: place(scene, data.position, data.yaw),
    copies,
    size,
    triangles: Math.round(triangles),
  };
};

export type Surface = "texture" | "clay" | "wireframe";

const clay = new MeshStandardMaterial({ color: "#c9c4bc", roughness: 0.75 });
const wire = new MeshStandardMaterial({
  color: "#14181c",
  roughness: 1,
  wireframe: true,
  transparent: true,
  opacity: 0.45,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

/** Repeated parts (chess pawns, for instance) are instances of one geometry. */
const wireframeOf = (mesh: Mesh) => {
  if (!(mesh instanceof InstancedMesh)) return new Mesh(mesh.geometry, wire);
  const overlay = new InstancedMesh(mesh.geometry, wire, mesh.count);
  overlay.instanceMatrix = mesh.instanceMatrix;
  return overlay;
};

/** Shows the model as finished, as plain geometry or with its polygons on top. */
export const setSurface = (model: Model, surface: Surface) => {
  for (const mesh of meshesOf(model.root)) {
    if (mesh.userData.isWire) {
      mesh.removeFromParent();
      continue;
    }
    mesh.userData.original ??= mesh.material;
    mesh.material = surface === "texture" ? (mesh.userData.original as Material) : clay;
    if (surface === "wireframe") {
      const overlay = wireframeOf(mesh);
      overlay.userData = { isWire: true, objectId: model.data.id };
      mesh.add(overlay);
    }
  }
};
