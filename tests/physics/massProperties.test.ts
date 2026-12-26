import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { INITIAL_PROPS, KINDS, type PropKind } from '../../src/lab/data/catalog'
import { massProperties } from '../../src/physics/massProperties'
import type { ColliderShape } from '../../src/physics/PhysicsWorld'
import { shapesFor } from '../../src/physics/propShapes'

const kinds = [...new Set(INITIAL_PROPS.map((p) => p.kind))] as PropKind[]

describe('trọng tâm và quán tính', () => {
  beforeAll(() => RAPIER.init())

  it.each(kinds)('%s: trọng tâm nằm trong vật, quán tính dương', (kind) => {
    const { radius, height, massKg } = KINDS[kind]
    const { center, inertia } = massProperties(shapesFor(kind), massKg)
    expect(Math.hypot(center.x, center.z)).toBeLessThan(radius)
    expect(center.y).toBeGreaterThan(0)
    expect(center.y).toBeLessThan(height * 0.62)
    for (const v of Object.values(inertia)) expect(v).toBeGreaterThan(0)
  })

  it('nón cụt suy về hình trụ khi hai đáy bằng nhau', () => {
    const a = massProperties([{ type: 'frustum', r0: 0.02, r1: 0.02, y0: 0, y1: 0.1 }], 1)
    const b = massProperties([{ type: 'cylinder', radius: 0.02, halfHeight: 0.05, y: 0.05 }], 1)
    expect(a.center.y).toBeCloseTo(b.center.y, 10)
    expect(a.inertia.x).toBeCloseTo(b.inertia.x, 10)
  })

  it('khớp Rapier với từng khối đơn', () => {
    const cases = [
      { shape: { type: 'box', half: [0.1, 0.2, 0.3], at: [0, 0.2, 0] } as const, desc: RAPIER.ColliderDesc.cuboid(0.1, 0.2, 0.3).setTranslation(0, 0.2, 0) },
      { shape: { type: 'cylinder', radius: 0.1, halfHeight: 0.2, y: 0.6 } as const, desc: RAPIER.ColliderDesc.cylinder(0.2, 0.1).setTranslation(0, 0.6, 0) },
    ]
    for (const { shape, desc } of cases) {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic())
      world.createCollider(desc.setDensity(100), body)
      world.step()
      const ours = massProperties([{ ...shape } as ColliderShape], body.mass())
      expect(ours.center.y).toBeCloseTo(body.localCom().y, 4)
      const sorted = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].sort((a, b) => a - b)
      sorted(body.principalInertia()).forEach((v, k) => expect(sorted(ours.inertia)[k]).toBeCloseTo(v, 3))
    }
  })

  it('ghép hai khối theo định lý Steiner (đối chiếu tính tay)', () => {
    // Hộp 0,2×0,4×0,2 (0,016 m³) dưới, hộp 0,2×0,2×0,2 (0,008 m³) trên; tổng 3 kg nên 2 kg và 1 kg
    const { center, inertia } = massProperties(
      [
        { type: 'box', half: [0.1, 0.2, 0.1], at: [0, 0.2, 0] },
        { type: 'box', half: [0.1, 0.1, 0.1], at: [0, 0.5, 0] },
      ],
      3,
    )
    // Hai khối ghép thành một hộp 0,2×0,6×0,2 đồng chất
    expect(center.y).toBeCloseTo(0.3, 10)
    expect(inertia.x).toBeCloseTo((3 * (0.6 ** 2 + 0.2 ** 2)) / 12, 10)
    expect(inertia.y).toBeCloseTo((3 * (0.2 ** 2 + 0.2 ** 2)) / 12, 10)
  })
})
