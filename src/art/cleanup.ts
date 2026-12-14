import { BufferGeometry, InstancedMesh, Material, Mesh, type Object3D, ShaderMaterial, Texture } from "three";

/** Everything below `root` that holds graphics memory, which no garbage collector ever frees. */
export class Resources {
  readonly geometries = new Set<BufferGeometry>();
  readonly materials = new Set<Material>();
  readonly textures = new Set<Texture>();
  readonly #instanced = new Set<InstancedMesh>();

  /** `spare` are materials that are not on any object right now. */
  constructor(root: Object3D, spare: readonly Material[] = []) {
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      this.geometries.add(object.geometry as BufferGeometry);
      for (const material of [object.material].flat() as Material[]) this.#addMaterial(material);
      if (object instanceof InstancedMesh) this.#instanced.add(object);
    });
    for (const material of spare) this.#addMaterial(material);
  }

  #addMaterial(material: Material): void {
    this.materials.add(material);
    const uniforms = material instanceof ShaderMaterial ? Object.values(material.uniforms).map(({ value }) => value) : [];
    for (const value of [...Object.values(material), ...uniforms]) if (value instanceof Texture) this.textures.add(value);
  }

  /** Everything but the materials. Those hold the compiled shaders, which the next level can use again. */
  dispose(): void {
    for (const set of [this.geometries, this.textures, this.#instanced]) {
      for (const resource of set) resource.dispose();
    }
    for (const { image } of this.textures) if (image instanceof ImageBitmap) image.close();
    for (const set of [this.geometries, this.textures, this.#instanced]) set.clear();
  }
}
