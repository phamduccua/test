import type { VesselKind } from '../data/catalog'

/**
 * Lòng trong của bình: các điểm (bán kính, độ cao) từ đáy lên miệng, mét, khớp với
 * tools/blender/build_props.py. Mực chất lỏng tính từ thể tích thật nên trùng vạch chia độ.
 */
type Profile = readonly (readonly [r: number, y: number])[]

const tubeRadius = 0.0083
const tubeBottom = Array.from({ length: 9 }, (_, i) => {
  const a = (i / 8) * (Math.PI / 2)
  return [tubeRadius * Math.sin(a), 0.0012 + tubeRadius * (1 - Math.cos(a))] as const
})

export const INTERIORS: Record<VesselKind, Profile> = {
  beaker: [[0, 0.0024], [0.03, 0.0024], [0.033, 0.0032], [0.0349, 0.007], [0.0349, 0.088]],
  erlenmeyer: [[0, 0.0024], [0.036, 0.0024], [0.04, 0.0032], [0.0421, 0.007], [0.0417, 0.0122], [0.0169, 0.0915], [0.0157, 0.1], [0.0157, 0.13]],
  test_tube: [...tubeBottom, [tubeRadius, 0.139]],
}

export const floorY = (kind: VesselKind): number => INTERIORS[kind][0]![1]
export const brimY = (kind: VesselKind): number => INTERIORS[kind].at(-1)![1]

export function radiusAt(kind: VesselKind, y: number): number {
  const p = INTERIORS[kind]
  for (let i = 1; i < p.length; i++) {
    const [r0, y0] = p[i - 1]!
    const [r1, y1] = p[i]!
    if (y <= y1 && y1 > y0) return r0 + (r1 - r0) * Math.max(0, (y - y0) / (y1 - y0))
  }
  return p.at(-1)![0]
}

const frustumMl = (r0: number, r1: number, h: number): number => ((Math.PI * h) / 3) * (r0 * r0 + r0 * r1 + r1 * r1) * 1e6

/** Độ cao mặt thoáng khi bình chứa `ml` mililit; đầy quá thì dừng ở miệng. */
export function levelForVolume(kind: VesselKind, ml: number): number {
  const p = INTERIORS[kind]
  let left = Math.max(0, ml)
  for (let i = 1; i < p.length; i++) {
    const [r0, y0] = p[i - 1]!
    const [r1, y1] = p[i]!
    const h = y1 - y0
    if (h <= 0) continue
    const full = frustumMl(r0, r1, h)
    if (left < full) {
      let lo = 0
      let hi = 1
      for (let k = 0; k < 24; k++) {
        const t = (lo + hi) / 2
        if (frustumMl(r0, r0 + (r1 - r0) * t, h * t) < left) lo = t
        else hi = t
      }
      return y0 + h * lo
    }
    left -= full
  }
  return brimY(kind)
}

/** Thể tích (mL) lòng bình từ đáy tới độ cao `y`; hàm ngược của `levelForVolume`. */
export function volumeBelow(kind: VesselKind, y: number): number {
  const p = INTERIORS[kind]
  let ml = 0
  for (let i = 1; i < p.length; i++) {
    const [r0, y0] = p[i - 1]!
    const [r1, y1] = p[i]!
    if (y1 <= y0 || y <= y0) continue
    const top = Math.min(y, y1)
    ml += frustumMl(r0, r0 + ((r1 - r0) * (top - y0)) / (y1 - y0), top - y0)
  }
  return ml
}

/** Thể tích tối đa trước khi tràn miệng. */
export const brimMl = (kind: VesselKind): number => volumeBelow(kind, brimY(kind))

const SLICES = 64
const LEVEL_TILT = 0.02
const slices = new Map<VesselKind, { y: number; r: number }[]>()
function slicesOf(kind: VesselKind): { y: number; r: number }[] {
  let s = slices.get(kind)
  if (!s) {
    const step = (brimY(kind) - floorY(kind)) / SLICES
    s = Array.from({ length: SLICES }, (_, i) => {
      const y = floorY(kind) + step * (i + 0.5)
      return { y, r: radiusAt(kind, y) }
    })
    slices.set(kind, s)
  }
  return s
}

/*
 * Bình nghiêng góc `tilt` về phía +x của nó: điểm (x, y) trong bình có độ cao y·cos − x·sin so với gốc.
 * Chất lỏng chiếm mọi điểm thấp hơn mặt thoáng, nên mỗi lát cắt ngang trục là một hình viên phân.
 */
function volumeUnderPlane(kind: VesselKind, tilt: number, height: number): number {
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  const thick = (brimY(kind) - floorY(kind)) / SLICES
  let area = 0
  for (const { y, r } of slicesOf(kind)) {
    const c = (y * cos - height) / sin
    if (c >= r) continue
    area += c <= -r ? Math.PI * r * r : r * r * Math.acos(c / r) - c * Math.sqrt(r * r - c * c)
  }
  return area * thick * 1e6
}

/** Lượng (mL) bình còn giữ được khi nghiêng `tilt` rad; đổ quá mức này thì chảy qua mép thấp nhất của miệng. */
export function heldMl(kind: VesselKind, tilt: number): number {
  if (tilt < LEVEL_TILT) return brimMl(kind)
  const y = brimY(kind)
  return volumeUnderPlane(kind, tilt, y * Math.cos(tilt) - radiusAt(kind, y) * Math.sin(tilt))
}

/** Độ cao mặt thoáng so với gốc bình (theo phương đứng) khi bình nghiêng `tilt` và chứa `ml`. */
export function surfaceHeight(kind: VesselKind, ml: number, tilt: number): number {
  if (tilt < LEVEL_TILT) return levelForVolume(kind, ml)
  const reach = brimY(kind) + 0.05
  let lo = -reach
  let hi = reach
  for (let k = 0; k < 20; k++) {
    const mid = (lo + hi) / 2
    if (volumeUnderPlane(kind, tilt, mid) < ml) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
