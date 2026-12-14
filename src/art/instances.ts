import {
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  type Material,
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
} from "three";

const WHITE = new Color(0xffffff);

/** Flat-shaded paint for models that carry their own colors. */
export function modelPaint(options: MeshLambertMaterialParameters = {}): MeshLambertMaterial {
  return new MeshLambertMaterial({ vertexColors: true, flatShading: true, ...options });
}

/**
 * Room for `count` copies of a shape, none of them shown yet. They are spread out, so they are never culled as one.
 * Say at once if they will be `tinted` with `setColorAt`: the first color means another shader, and during play
 * compiling that would stutter.
 */
export function instances(shape: BufferGeometry, count: number, paint: Material = modelPaint(), tinted = false): InstancedMesh {
  const mesh = new InstancedMesh(shape, paint, count);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  if (tinted) mesh.setColorAt(0, WHITE).instanceColor?.setUsage(DynamicDrawUsage);
  return mesh;
}

/** Call after placing the first `count` copies. Without the range, three.js would upload the room for all of them. */
export function show(mesh: InstancedMesh, count = mesh.count): void {
  mesh.count = count;
  mesh.visible = count > 0;
  if (count === 0) return;
  for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!attribute) continue;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
}
