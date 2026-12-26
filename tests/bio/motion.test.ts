import { describe, expect, it } from 'vitest'
import { brownianOffset, budSize, diffusionUm2PerS, equilibriumVolume, MITOSIS_SECONDS, mitosisAt, stomaAperture } from '../../src/bio/index'

describe('chuyển động dưới kính', () => {
  it('hạt càng nhỏ rung Brown càng mạnh, khớp Stokes – Einstein', () => {
    expect(diffusionUm2PerS(0.5)).toBeCloseTo(0.49, 2)
    expect(diffusionUm2PerS(0.5)).toBeGreaterThan(diffusionUm2PerS(3))
  })

  it('biên độ rung trung bình đúng bằng quãng khuếch tán trong một giây', () => {
    let sum = 0
    const n = 4000
    for (let k = 0; k < n; k++) sum += brownianOffset(0.5, k * 0.37, () => 0.4)[0] ** 2
    expect(Math.sqrt(sum / n)).toBeCloseTo(Math.sqrt(2 * diffusionUm2PerS(0.5)), 1)
  })

  it('khí khổng mở trong nước, đóng kín trong NaCl 10%', () => {
    expect(stomaAperture(equilibriumVolume('water'))).toBe(1)
    expect(stomaAperture(equilibriumVolume('saline'))).toBe(0)
  })

  it('chồi nấm men chỉ lớn lên và luôn nhỏ hơn tế bào mẹ', () => {
    expect(budSize(-0.5, 0)).toBe(0)
    let last = 0
    for (let t = 0; t < 200; t += 5) {
      const size = budSize(-0.2, t)
      expect(size).toBeGreaterThanOrEqual(last)
      expect(size).toBeLessThan(1)
      last = size
    }
  })

  it('nguyên phân đi đúng thứ tự các kì rồi lặp lại', () => {
    const seen: string[] = []
    for (let t = 0; t < MITOSIS_SECONDS; t += 0.25) {
      const { phase, progress } = mitosisAt(t)
      expect(progress).toBeGreaterThanOrEqual(0)
      expect(progress).toBeLessThanOrEqual(1)
      if (seen.at(-1) !== phase) seen.push(phase)
    }
    expect(seen).toEqual(['inter', 'pro', 'meta', 'ana', 'telo', 'done'])
    expect(mitosisAt(MITOSIS_SECONDS + 1).phase).toBe('inter')
  })
})
