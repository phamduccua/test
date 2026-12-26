import { KINDS, type PropKind } from '../lab/data/catalog'
import type { ColliderShape } from './PhysicsWorld'

/** Khối va chạm của từng loại dụng cụ, bám sát hình dựng trong tools/blender/build_props.py. */
export function shapesFor(kind: PropKind): ColliderShape[] {
  const { radius, height } = KINDS[kind]
  switch (kind) {
    case 'erlenmeyer':
      return [
        { type: 'frustum', r0: 0.0438, r1: 0.0185, y0: 0, y1: 0.092 },
        { type: 'cylinder', radius: 0.0195, halfHeight: (height - 0.092) / 2, y: (height + 0.092) / 2 },
      ]
    case 'test_tube':
    case 'glass_rod':
      return [{ type: 'capsule', radius, halfHeight: height / 2 - radius, y: height / 2 }]
    case 'spatula':
      return [
        { type: 'capsule', radius: 0.0017, halfHeight: 0.074, y: 0.09 },
        { type: 'box', half: [0.0018, 0.009, 0.007], at: [0.0018, 0.009, 0] },
      ]
    case 'reagent_bottle':
      return [
        { type: 'cylinder', radius, halfHeight: 0.045, y: 0.045 },
        { type: 'cylinder', radius: 0.0155, halfHeight: 0.0235, y: 0.1135 },
      ]
    case 'dropper_bottle':
      return [
        { type: 'cylinder', radius, halfHeight: 0.03, y: 0.03 },
        { type: 'cylinder', radius: 0.0112, halfHeight: 0.03, y: 0.09 },
      ]
    case 'wash_bottle':
      return [
        { type: 'cylinder', radius, halfHeight: 0.0525, y: 0.0525 },
        { type: 'cylinder', radius: 0.0185, halfHeight: 0.0205, y: 0.1255 },
        { type: 'box', half: [0.03, 0.006, 0.004], at: [0.027, 0.166, 0] },
      ]
    case 'stopper':
      return [{ type: 'frustum', r0: 0.0142, r1: 0.0182, y0: 0, y1: height }]
    case 'stopper_small':
      return [{ type: 'frustum', r0: 0.0072, r1: 0.0098, y0: 0, y1: height }]
    case 'cloth':
      return [{ type: 'box', half: [0.054, height / 2, 0.041], at: [0, height / 2, 0] }]
    case 'matchbox':
      return [
        { type: 'box', half: [0.027, 0.008, 0.018], at: [0, 0.008, 0] },
        { type: 'box', half: [0.0065, 0.006, 0.0165], at: [0.0335, 0.007, 0] },
      ]
    default:
      return [{ type: 'cylinder', radius, halfHeight: height / 2, y: height / 2 }]
  }
}

/** Kiềng: ba chân + mặt lưới. Đèn đứng giữa. */
export function burnerStationShapes(): ColliderShape[] {
  const legs = [0, 1, 2].map((i): ColliderShape => {
    const a = -Math.PI / 2 - (i * 2 * Math.PI) / 3
    return { type: 'box', half: [0.01, 0.09, 0.01], at: [0.07 * Math.cos(a), 0.09, 0.07 * Math.sin(a)] }
  })
  return [
    { type: 'box', half: [0.068, 0.0025, 0.068], at: [0, 0.188, 0] },
    { type: 'cylinder', radius: 0.044, halfHeight: 0.006, y: 0.006 },
    { type: 'cylinder', radius: 0.0105, halfHeight: 0.065, y: 0.08 },
    ...legs,
  ]
}

export function rackShapes(): ColliderShape[] {
  return [
    { type: 'box', half: [0.128, 0.008, 0.036], at: [0, 0.008, 0] },
    { type: 'box', half: [0.13, 0.006, 0.029], at: [0, 0.096, 0] },
    { type: 'box', half: [0.006, 0.048, 0.03], at: [-0.124, 0.056, 0] },
    { type: 'box', half: [0.006, 0.048, 0.03], at: [0.124, 0.056, 0] },
  ]
}
