import { describe, expect, it } from 'vitest'
import { INITIAL_PROPS, KINDS } from '../../src/lab/data/catalog'
import { BENCH } from '../../src/lab/data/layout'
import { brimY, floorY, levelForVolume, radiusAt } from '../../src/lab/props/vesselGeometry'

describe('mực chất lỏng theo thể tích thật', () => {
  it('bình rỗng thì mực ở đáy, đầy tràn thì dừng ở miệng', () => {
    for (const k of ['beaker', 'erlenmeyer', 'test_tube'] as const) {
      expect(levelForVolume(k, 0)).toBeCloseTo(floorY(k), 5)
      expect(levelForVolume(k, 1e6)).toBe(brimY(k))
    }
  })
  it('cốc 250 mL: khớp công thức hình trụ', () => {
    const rise = levelForVolume('beaker', 200) - levelForVolume('beaker', 100)
    expect(rise).toBeCloseTo(100e-6 / (Math.PI * 0.0349 ** 2), 5)
  })
  it('mực tăng đều theo thể tích; lòng bình chứa đủ dung tích danh định', () => {
    for (const k of ['beaker', 'erlenmeyer', 'test_tube'] as const) {
      const cap = KINDS[k].capacityMl!
      const levels = Array.from({ length: 11 }, (_, i) => levelForVolume(k, (cap * i) / 10))
      levels.slice(1).forEach((y, i) => expect(y).toBeGreaterThan(levels[i]!))
      expect(levels.at(-1)!).toBeLessThan(brimY(k))
    }
  })
  it('bình tam giác thuôn dần lên cổ', () => {
    expect(radiusAt('erlenmeyer', 0.02)).toBeGreaterThan(radiusAt('erlenmeyer', 0.08))
  })
})

describe('bày đồ', () => {
  it('mã không trùng, không vật nào chồng lên nhau trên cùng mặt đỡ', () => {
    expect(new Set(INITIAL_PROPS.map((p) => p.id)).size).toBe(INITIAL_PROPS.length)
    const upright = INITIAL_PROPS.filter((p) => p.kind !== 'glass_rod' && p.kind !== 'spatula')
    upright.forEach((a, i) => {
      expect(a.position[1]).toBeGreaterThanOrEqual(BENCH.topY)
      for (const b of upright.slice(i + 1)) {
        if (Math.abs(a.position[1] - b.position[1]) > 0.05) continue
        const gap = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])
        expect(gap, `${a.id} / ${b.id}`).toBeGreaterThan(KINDS[a.kind].radius + KINDS[b.kind].radius)
      }
    })
  })
})
