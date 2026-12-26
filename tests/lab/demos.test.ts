import { describe as group, expect, it } from 'vitest'
import { addSolid, describe, makeSolution, makeWater, mix, step, type Mixture } from '../../src/chem/index'
import { INITIAL_PROPS, KINDS } from '../../src/lab/data/catalog'
import { DEMO_EXPERIMENTS } from '../../src/lab/data/demos'
import { cool, decant, emptyMixture, heatOnBurner } from '../../src/lab/experiment/mixtures'

/** Chạy một thí nghiệm mẫu bằng đúng bộ máy hoá học và lượng chất mà phòng 3D dùng. */
function play(id: string): Mixture[] {
  const demo = DEMO_EXPERIMENTS.find((d) => d.id === id)!
  let m = emptyMixture()
  return demo.steps.map((s) => {
    const p = INITIAL_PROPS.find((x) => x.id === s.actorId)!
    if (p.indicator) m = { ...m, indicator: p.indicator }
    else if (p.doseG) m = addSolid(m, p.speciesId!, p.doseG).mixtureAfter
    else m = mix(m, p.speciesId === 'H2O' ? makeWater(s.ml!) : makeSolution(p.speciesId!, p.concM!, s.ml!)).mixtureAfter
    return m
  })
}
const run = (m: Mixture, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.5) m = step(m, 0.5).mixture
  return m
}

group('hiện tượng của 4 thí nghiệm mẫu', () => {
  it('mọi bước trỏ tới dụng cụ có thật và không tràn bình', () => {
    for (const d of DEMO_EXPERIMENTS) {
      const target = INITIAL_PROPS.find((p) => p.id === d.targetVesselId)!
      for (const s of d.steps) expect(INITIAL_PROPS.some((p) => p.id === s.actorId), s.actorId).toBe(true)
      expect(d.steps.reduce((v, s) => v + (s.ml ?? 0), 0)).toBeLessThan(KINDS[target.kind].capacityMl!)
    }
  })

  it('trung hòa: hồng suốt cho tới đúng 50 mL HCl mới mất màu', () => {
    const states = play('neutralization').map(describe)
    expect(states[0]!.indicatorState).toBeUndefined()
    expect(states.slice(1).map((s) => s.indicatorState)).toEqual(['pink', 'pink', 'pink', 'colorless'])
    expect(states.at(-1)!.pH).toBeCloseTo(7, 1)
  })

  it('PbI₂: kết tủa vàng, phản ứng vừa đủ, dung dịch còn lại không màu', () => {
    const [before, after] = play('golden_rain')
    expect(describe(before!).hasPrecipitate).toBe(false)
    const look = describe(after!)
    expect(look.precipitateColorHex).toBe('#f5d000')
    expect(look.colorSources).toEqual([])
    expect(after!.solids.PbI2).toBeCloseTo(0.0025, 5)
    expect(after!.solutes['Pb(NO3)2'] ?? 0).toBeLessThan(1e-9)
    expect(after!.solutes.KI ?? 0).toBeLessThan(1e-9)
  })

  it('H₂O₂: chỉ sủi mạnh khi có MnO₂, yếu dần, xúc tác còn nguyên', () => {
    const [peroxide, catalysed] = play('catalysis')
    expect(describe(run(peroxide!, 2)).gasBubbling).toBeLessThan(0.02)
    const start = describe(catalysed!).gasBubbling
    const later = run(catalysed!, 60)
    expect(start).toBeGreaterThan(0.5)
    expect(describe(later).gasBubbling).toBeLessThan(start * 0.2)
    expect(later.solids.MnO2).toBeCloseTo(catalysed!.solids.MnO2!, 9)
  })

  it('H₂O₂ để một lúc rồi mới thêm MnO₂ vẫn được ghi nhận là có phản ứng', () => {
    const waited = run(play('catalysis')[0]!, 3)
    const r = addSolid(waited, 'MnO2', 0.2)
    expect(r.happened).toBe(true)
    expect(r.equations[0]!.ascii).toContain('O2')
    expect(r.phenomena.some((p) => p.type === 'gas' && p.species === 'O2')).toBe(true)
    // thêm xúc tác lần nữa không sinh ra phản ứng thứ hai
    expect(Object.keys(addSolid(r.mixtureAfter, 'MnO2', 0.2).mixtureAfter.kinetic!)).toEqual(['peroxide'])
  })

  it('Zn + HCl: khí thoát liên tục, kẽm tan dần, dung dịch ấm lên và không màu', () => {
    const start = play('zinc_acid').at(-1)!
    const later = run(start, 60)
    expect(describe(start).gasBubbling).toBeGreaterThan(0.1)
    expect(later.solids.Zn!).toBeLessThan(start.solids.Zn! * 0.8)
    expect(later.temperatureC).toBeGreaterThan(start.temperatureC)
    expect(describe(later).colorSources).toEqual([])
  })
})

group('thao tác trên hỗn hợp', () => {
  it('gạn bảo toàn thể tích và chất tan, chất rắn ở lại', () => {
    const m = play('golden_rain').at(-1)!
    const { poured, left } = decant(m, 25)
    expect(poured.volumeL + left.volumeL).toBeCloseTo(m.volumeL, 10)
    expect(poured.solutes.KNO3! + left.solutes.KNO3!).toBeCloseTo(m.solutes.KNO3!, 10)
    expect(poured.solids).toEqual({})
    expect(left.solids.PbI2).toBe(m.solids.PbI2)
  })
  it('gạn quá lượng có hoặc bình rỗng không sinh số âm', () => {
    expect(decant(makeWater(10), 50).left.volumeL).toBe(0)
    expect(decant(emptyMixture(), 50).poured.volumeL).toBe(0)
  })
  it('nhiệt của phản ứng chậm không bị mất khi cập nhật 60 lần mỗi giây', () => {
    let m = play('zinc_acid').at(-1)!
    for (let i = 0; i < 60 * 60; i++) m = cool(step(m, 1 / 60).mixture, 1 / 60)
    expect(m.temperatureC).toBeGreaterThan(25.5)
    expect(m.temperatureC).toBeLessThan(35)
  })
  it('dung dịch đun không vượt 100 °C và nguội về nhiệt độ phòng', () => {
    let m = makeWater(50)
    for (let i = 0; i < 100; i++) m = heatOnBurner(m, 0.5).mixture
    expect(m.temperatureC).toBe(100)
    for (let i = 0; i < 2000; i++) m = cool(m, 1)
    expect(m.temperatureC).toBe(25)
  })
})
