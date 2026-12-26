import * as THREE from 'three/webgpu'

export type Ctx = CanvasRenderingContext2D
export type Paint = (g: Ctx, w: number, h: number) => void

export function makeCanvas(w: number, h: number, paint: Paint): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Trình duyệt không cấp được canvas 2D để vẽ texture')
  paint(g, w, h)
  return canvas
}

/** Texture lặp theo mét: `metres` là cạnh thật mà một ô texture phủ. */
export function tiling(canvas: HTMLCanvasElement, metres: number, color: boolean, anisotropy: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / metres, 1 / metres)
  t.anisotropy = anisotropy
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

/** Texture tranh phủ đúng một tấm UV 0..1 của GLB. */
export function artwork(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas)
  t.flipY = false
  t.anisotropy = anisotropy
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Bộ sinh số giả ngẫu nhiên có hạt giống, để texture giống nhau ở mọi lần tải. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
