import { describe, expect, it } from 'vitest'
import { decant } from '../../src/lab/experiment/mixtures'
import { addSolid, makeSolution, mix } from '../../src/chem/index'
import { bottleFlow, MAX_TILT, outflow } from '../../src/lab/experiment/pouring'
import { areaOf, FILM_M, puddleRadii } from '../../src/lab/experiment/puddleShape'
import { brimMl, brimY, heldMl, levelForVolume, radiusAt, surfaceHeight, volumeBelow } from '../../src/lab/props/vesselGeometry'

const KINDS = ['beaker', 'erlenmeyer', 'test_tube'] as const

describe('bình nghiêng', () => {
  it('thể tích và mực nước là hai hàm ngược nhau', () => {
    for (const k of KINDS) for (const share of [0.1, 0.5, 0.9]) expect(volumeBelow(k, levelForVolume(k, brimMl(k) * share))).toBeCloseTo(brimMl(k) * share, 2)
  })
  it('càng nghiêng càng giữ được ít, nghiêng hết tay thì cạn', () => {
    for (const k of KINDS) {
      const kept = [0.01, 0.3, 0.6, 0.9, 1.2, 1.5, MAX_TILT.vessel].map((t) => heldMl(k, t))
      kept.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(kept[i]! * 1.01))
      expect(kept.at(-1)!).toBeLessThan(brimMl(k) * 0.02)
    }
  })
  it('đang giữ đúng mức tối đa thì mặt thoáng vừa chạm mép thấp', () => {
    for (const k of KINDS) for (const t of [0.4, 0.8, 1.2]) {
      const lip = brimY(k) * Math.cos(t) - radiusAt(k, brimY(k)) * Math.sin(t)
      expect(surfaceHeight(k, heldMl(k, t), t)).toBeCloseTo(lip, 3)
    }
  })
})

describe('rót tay', () => {
  it('chưa tới mép thì không chảy, nghiêng thêm chảy mạnh hơn, không chảy quá lượng đang có', () => {
    expect(outflow('beaker', 100, 0.3, 0.1)).toBe(0)
    const flows = [1.09, 1.12, 1.25].map((t) => outflow('beaker', 100, t, 0.01))
    expect(flows[0]!).toBeGreaterThan(0)
    expect(flows[1]!).toBeGreaterThan(flows[0]!)
    expect(flows[2]!).toBeGreaterThanOrEqual(flows[1]!)
    for (const k of KINDS) {
      let ml = 20
      for (let i = 0; i < 600 && ml > 0; i++) ml -= outflow(k, ml, MAX_TILT.vessel, 1 / 30)
      expect(ml).toBeCloseTo(0, 6)
    }
  })
  it('chai hóa chất: dưới ngưỡng không chảy, bình tia chảy theo lực bóp', () => {
    expect(bottleFlow('reagent_bottle', 1, 0)).toBe(0)
    expect(bottleFlow('reagent_bottle', 1.5, 0)).toBeGreaterThan(bottleFlow('reagent_bottle', 1.2, 0))
    expect(bottleFlow('wash_bottle', 0.3, 0)).toBe(0)
    expect(bottleFlow('wash_bottle', 0.3, 1)).toBeGreaterThan(5)
  })
  it('kết tủa đang lơ lửng chảy theo, đã lắng thì ở lại; kim loại luôn ở lại; không mất chất', () => {
    const cloudy = addSolid(mix(makeSolution('Pb(NO3)2', 0.1, 25), makeSolution('KI', 0.1, 50)).mixtureAfter, 'Cu', 0.5).mixtureAfter
    const { poured, left } = decant(cloudy, 37.5, 1)
    expect(poured.solids.PbI2).toBeCloseTo(cloudy.solids.PbI2! / 2, 8)
    expect(poured.solids.PbI2! + left.solids.PbI2!).toBeCloseTo(cloudy.solids.PbI2!, 10)
    expect(poured.solids.Cu ?? 0).toBe(0)
    expect(decant(cloudy, 37.5).poured.solids).toEqual({})
  })
})

describe('vũng loang', () => {
  const noise = Array.from({ length: 64 }, (_, i) => 1 + 0.12 * Math.sin(i * 0.6))
  it('diện tích × bề dày bằng thể tích, kể cả khi một phía bị chặn', () => {
    const open = Array.from({ length: 64 }, () => 0.5)
    const walled = open.map((v, i) => (i < 20 ? 0.03 : v))
    for (const limits of [open, walled]) expect(areaOf(puddleRadii(50, limits, noise)) * FILM_M * 1e6).toBeCloseTo(50, 1)
    expect(Math.max(...puddleRadii(50, walled, noise))).toBeGreaterThan(Math.max(...puddleRadii(50, open, noise)))
  })
  it('không loang qua giới hạn dù đổ quá nhiều', () => {
    const limits = Array.from({ length: 64 }, () => 0.05)
    expect(Math.max(...puddleRadii(500, limits, noise))).toBeLessThanOrEqual(0.05)
  })
})
