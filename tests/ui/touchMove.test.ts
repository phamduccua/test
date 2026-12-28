import { describe, expect, it } from 'vitest'
import { touchMoveVisible } from '../../src/ui/TouchMove'

describe('touchMoveVisible', () => {
  it('tự động: chỉ hiện khi đã phát hiện chạm hoặc bút', () => {
    expect(touchMoveVisible('auto', true)).toBe(true)
    expect(touchMoveVisible('auto', false)).toBe(false)
  })
  it('luôn hiện cho bảng tương tác giả làm chuột', () => {
    expect(touchMoveVisible('on', false)).toBe(true)
  })
  it('ẩn dù là màn hình chạm', () => {
    expect(touchMoveVisible('off', true)).toBe(false)
  })
})
