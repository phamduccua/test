import { describe, expect, it } from 'vitest'
import { OBJECTIVES } from '../../src/bio/index'
import { ScopeMotion, STAGE_TRAVEL_M } from '../../src/lab/bio/ScopeMotion'

type Settings = Parameters<ScopeMotion['update']>[1]
const at = (objective: Settings['objective'], focus: number, x = 0, y = 0): Settings => ({ objective, focus, stage: { x, y } })

const settle = (m: ScopeMotion, objective: (typeof OBJECTIVES)[number], focus: number): number => {
  let frames = 0
  while (m.update(1 / 60, at(objective, focus))) if (++frames > 600) throw new Error('không dừng')
  return frames
}

describe('phần cơ của kính hiển vi', () => {
  it('đổi giữa hai vật kính bất kì luôn quay đúng một nấc 120° rồi dừng hẳn', () => {
    for (const from of OBJECTIVES) {
      for (const to of OBJECTIVES.filter((o) => o !== from)) {
        const m = new ScopeMotion(at(from, 0.15))
        const start = m.turret
        let swept = 0
        for (let last = start; m.update(1 / 60, at(to, 0.15)); last = m.turret) swept += Math.min(Math.abs(m.turret - last), 2 * Math.PI - Math.abs(m.turret - last))
        expect(swept).toBeCloseTo((2 * Math.PI) / 3, 2)
        expect(m.update(1 / 60, at(to, 0.15))).toBe(false)
      }
    }
  })

  it('vặn ốc nâng bàn kính, ốc tinh quay nhanh hơn ốc thô', () => {
    const m = new ScopeMotion(at(OBJECTIVES[0]!, 0))
    expect(settle(m, OBJECTIVES[0]!, 1)).toBeGreaterThan(5)
    expect(m.stageLift).toBeCloseTo(STAGE_TRAVEL_M)
    expect(m.fine).toBeGreaterThan(m.coarse)
    settle(m, OBJECTIVES[0]!, 0)
    expect(m.stageLift).toBe(0)
  })

  it('lam kính đi ngược chiều ảnh và kéo theo núm, bỏ qua độ lệch mắt không thấy', () => {
    const [low] = OBJECTIVES
    const m = new ScopeMotion(at(low!, 0))
    expect(m.update(1 / 60, at(low!, 0, 60, -60))).toBe(false)
    const target = at(low!, 0, 3000, -2000)
    for (let i = 0; m.update(1 / 60, target); i++) if (i > 600) throw new Error('không dừng')
    expect(Math.hypot(m.slide.x - 3000, m.slide.z + 2000)).toBeLessThanOrEqual(100)
    expect(m.slideKnobs.x).toBeGreaterThan(0)
    expect(m.slideKnobs.z).toBeLessThan(0)
  })
})
