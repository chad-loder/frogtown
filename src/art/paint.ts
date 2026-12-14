import {
  type AdditiveBlending,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from "three";
import { canvas, NOISE_SIZE } from "./brush.ts";
import type { Picture } from "./pictures.ts";

export function noiseTexture(pixels: Uint8Array<ArrayBuffer>): DataTexture {
  const texture = new DataTexture(pixels, NOISE_SIZE, NOISE_SIZE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function texture(picture: Picture): Texture {
  const result = new Texture(picture);
  result.colorSpace = SRGBColorSpace;
  result.anisotropy = 4;
  // WebGL cannot flip a bitmap, so the worker has already done it.
  result.flipY = !(picture instanceof ImageBitmap);
  result.needsUpdate = true;
  return result;
}

/** Fades from left to right, soft along both long edges. */
export function fade(ink: string, strength: number, blending?: typeof AdditiveBlending): MeshBasicMaterial {
  const g = canvas(128, 64);
  const run = g.createLinearGradient(0, 0, 128, 0);
  run.addColorStop(0, `rgb(${ink} / ${strength}%)`);
  run.addColorStop(0.35, `rgb(${ink} / ${strength * 0.55}%)`);
  run.addColorStop(1, `rgb(${ink} / 0%)`);
  g.fillStyle = run;
  g.fillRect(0, 0, 128, 64);
  g.globalCompositeOperation = "destination-in";
  const soft = g.createLinearGradient(0, 0, 0, 64);
  for (const [at, alpha] of [[0, 0], [0.25, 100], [0.75, 100], [1, 0]] as const) soft.addColorStop(at, `rgb(0 0 0 / ${alpha}%)`);
  g.fillStyle = soft;
  g.fillRect(0, 0, 128, 64);
  return new MeshBasicMaterial({ map: texture(g.canvas), transparent: true, depthWrite: false, ...(blending && { blending }) });
}
