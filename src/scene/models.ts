import { Box3, Color, Group, MathUtils, Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Material, MeshStandardMaterial, Object3D } from "three";
import { findObject } from "../data/objects";
import type { HomeObject } from "../data/objects";
import type { Item } from "../design/design";
import { createDecor, disposeDecor } from "./decor";
import { dye } from "./dye";
import { disposeMaterial } from "./materials";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** A piece of the design, ready to be drawn. */
export interface Model {
  item: Item;
  root: Group;
}

const meshesOf = (object: Object3D) => {
  const meshes: Mesh[] = [];
  object.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
};

/** Model centred on its base and facing +z. Repeated pieces share it. */
const loadTemplate = async (data: HomeObject, anisotropy: number) => {
  const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${data.id}.glb`);

  for (const mesh of meshesOf(scene)) {
    mesh.castShadow = mesh.receiveShadow = true;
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
  const centre = box.getCenter(new Vector3());
  scene.position.sub(new Vector3(centre.x, box.min.y, centre.z));
  const template = new Group().add(scene);
  template.rotation.y = MathUtils.degToRad(data.turn ?? 0);
  return template;
};

const templates = new Map<string, Promise<Group>>();

export const loadModel = async (item: Item, anisotropy: number): Promise<Model> => {
  const data = findObject(item.id);
  let content: Group;
  if (data) {
    const template = templates.get(item.id) ?? loadTemplate(data, anisotropy);
    templates.set(item.id, template);
    // A failed download can be tried again.
    template.catch(() => templates.delete(item.id));
    content = (await template).clone();
    if (data.dye && item.colors) dye(content, item, data);
  } else {
    content = await createDecor(item);
  }
  for (const mesh of meshesOf(content)) mesh.userData.uid = item.uid;
  const model = { item, root: new Group().add(content) };
  placeModel(model, item);
  return model;
};

export const placeModel = (model: Model, item: Item) => {
  model.item = item;
  model.root.position.fromArray(item.position);
  model.root.rotation.y = MathUtils.degToRad(item.yaw);
  model.root.scale.setScalar(item.scale);
};

/** Models from files stay in memory, in case they are added again. */
export const disposeModel = ({ item, root }: Model) => {
  root.removeFromParent();
  if (!findObject(item.id)) return disposeDecor(root);
  for (const { userData } of meshesOf(root)) if (userData.dyed) disposeMaterial(userData.dyed as Material);
};
