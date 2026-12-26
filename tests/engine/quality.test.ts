import { describe, expect, it } from 'vitest'
import { AdaptiveResolution, pickTier } from '../../src/engine/quality'

const feed = (a: AdaptiveResolution, ms: number, frames: number) => {
  for (let i = 0; i < frames; i++) a.sample(ms)
}

describe('chọn nấc chất lượng', () => {
  it('mặc định là cao nhất', () => {
    expect(pickTier('', null)).toBe('high')
    expect(pickTier('?q=linh-tinh', 'hỏng')).toBe('high')
  })
  it('URL thắng lựa chọn đã lưu', () => {
    expect(pickTier('?q=low', 'medium')).toBe('low')
    expect(pickTier('', 'medium')).toBe('medium')
  })
})

describe('độ phân giải động', () => {
  it('khoá cứng khi min = max', () => {
    const a = new AdaptiveResolution(2, 2)
    feed(a, 200, 500)
    expect(a.ratio).toBe(2)
  })
  it('hạ khi chậm nhưng không dưới sàn', () => {
    const a = new AdaptiveResolution(0.7, 1)
    feed(a, 80, 500)
    expect(a.ratio).toBeCloseTo(0.7)
  })
  it('tăng lại khi dư sức', () => {
    const a = new AdaptiveResolution(0.7, 1)
    feed(a, 80, 48)
    feed(a, 6, 3000)
    expect(a.ratio).toBeCloseTo(1)
  })
  it('một khung giật đơn lẻ không làm đổi độ phân giải', () => {
    const a = new AdaptiveResolution(0.7, 1)
    for (let i = 0; i < 240; i++) a.sample(i % 24 === 0 ? 300 : 16)
    expect(a.ratio).toBe(1)
  })
})
