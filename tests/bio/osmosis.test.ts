import { describe, expect, it } from 'vitest'
import { blurAmount, equilibriumVolume, fieldDiameterUm, initialOsmosis, isSettled, OBJECTIVES, SPECIMENS, stepOsmosis, totalMagnification, type OsmosisState } from '../../src/bio/index'

const run = (s: OsmosisState, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.05) s = stepOsmosis(s, 0.05)
  return s
}

describe('co và phản co nguyên sinh', () => {
  it('trong nước cất tế bào trương, thành tế bào chặn không cho nở quá', () => {
    expect(equilibriumVolume('water')).toBe(1)
    expect(run(initialOsmosis(), 60).volume).toBe(1)
  })
  it('trong NaCl 10% thể nguyên sinh co mạnh nhưng không biến mất', () => {
    const s = run({ medium: 'saline', volume: 1 }, 120)
    expect(isSettled(s)).toBe(true)
    expect(s.volume).toBeGreaterThan(0.2)
    expect(s.volume).toBeLessThan(0.35)
  })
  it('phản co phục hồi hoàn toàn khi trả về nước cất', () => {
    const shrunk = run({ medium: 'saline', volume: 1 }, 120)
    expect(run({ ...shrunk, medium: 'water' }, 180).volume).toBe(1)
  })
  it('kết quả không phụ thuộc tốc độ khung hình', () => {
    const start: OsmosisState = { medium: 'saline', volume: 1 }
    const coarse = stepOsmosis(start, 5).volume
    expect(run(start, 5).volume).toBeCloseTo(coarse, 2)
  })
  it('dt âm hoặc bằng 0 không làm đổi trạng thái', () => {
    expect(stepOsmosis({ medium: 'saline', volume: 0.8 }, -1).volume).toBe(0.8)
  })
})

describe('quang học kính hiển vi', () => {
  it('độ phóng đại và thị trường', () => {
    expect(OBJECTIVES.map(totalMagnification)).toEqual([40, 100, 400])
    expect(OBJECTIVES.map(fieldDiameterUm)).toEqual([4500, 1800, 450])
  })
  it('nét ở đúng vị trí ốc, mờ dần ra xa, vật kính mạnh khó lấy nét hơn', () => {
    for (const o of OBJECTIVES) expect(blurAmount(o, o.bestFocus)).toBe(0)
    const off = 0.05
    expect(blurAmount(OBJECTIVES[2]!, OBJECTIVES[2]!.bestFocus + off)).toBeGreaterThan(blurAmount(OBJECTIVES[0]!, OBJECTIVES[0]!.bestFocus + off))
    expect(blurAmount(OBJECTIVES[2]!, 0)).toBe(1)
  })
  it('mỗi tiêu bản gợi ý một vật kính có thật', () => {
    for (const s of SPECIMENS) expect(OBJECTIVES.some((o) => o.power === s.suggestedPower)).toBe(true)
  })
})
