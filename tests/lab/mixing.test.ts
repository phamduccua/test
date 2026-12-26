import { describe, expect, it } from 'vitest'
import { makeSolution, makeWater } from '../../src/chem/index'
import { lookOf } from '../../src/lab/props/liquidLook'
import { Mixing } from '../../src/lab/props/Mixing'

const water = lookOf(makeWater(100))
const blue = lookOf(makeSolution('CuSO4', 0.5, 20))

function secondsToEven(mode: 'still' | 'gas' | 'stir'): number {
  const m = new Mixing()
  m.pour(water, blue, 0.2)
  const final = lookOf(makeSolution('CuSO4', 0.1, 120))
  for (let t = 0; t < 300; t += 0.05) {
    if (mode === 'stir') m.stir()
    if (!m.update(0.05, final, mode === 'gas')) return t
  }
  return Infinity
}

describe('loang màu', () => {
  it('khuấy đều nhanh hơn hẳn để yên, sủi bọt nằm giữa', () => {
    const [still, gas, stir] = [secondsToEven('still'), secondsToEven('gas'), secondsToEven('stir')]
    expect(stir).toBeLessThan(3)
    expect(gas).toBeGreaterThan(stir)
    expect(still).toBeGreaterThan(gas * 2)
    expect(still).toBeLessThan(90)
  })
  it('hai chất lỏng trông giống nhau thì không có vệt nào', () => {
    const m = new Mixing()
    m.pour(water, water, 0.5)
    expect(m.update(0.016, water, false)).toBe(false)
  })
})
