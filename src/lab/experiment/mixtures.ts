import { cloneMixture, getSpecies, heat, type Mixture, type ReactionResult } from '../../chem/index'

const ROOM_C = 25
const BURNER_C_PER_S = 9
const MAX_BURNER_C = 220
const BOIL_C = 100
const COOL_RATE = 0.012
/** Các mốc nhiệt độ mà bộ máy hoá học được hỏi lại "có phản ứng khi nóng không". */
const HEAT_CHECKPOINTS = [70, 120, 180]

export const emptyMixture = (): Mixture => ({ volumeL: 0, solutes: {}, solids: {}, gases: {}, temperatureC: ROOM_C })

export const isEmpty = (m: Mixture): boolean => m.volumeL <= 1e-7 && Object.values(m.solids).every((mol) => mol <= 1e-9)

/**
 * Tách `ml` mililit dung dịch. Chất tan đi theo tỉ lệ; bột và kết tủa chỉ đi theo phần đang lơ lửng
 * (`suspended` 0..1), đã lắng thì ở lại như khi gạn. Hạt kim loại nặng luôn ở lại.
 */
export function decant(source: Mixture, ml: number, suspended = 0): { poured: Mixture; left: Mixture } {
  const fraction = source.volumeL > 0 ? Math.min(1, ml / 1000 / source.volumeL) : 0
  const poured = cloneMixture(source)
  const left = cloneMixture(source)
  poured.solids = {}
  poured.gases = {}
  delete poured.kinetic
  poured.volumeL = source.volumeL * fraction
  left.volumeL = source.volumeL - poured.volumeL
  for (const [id, mol] of Object.entries(source.solutes)) {
    poured.solutes[id] = mol * fraction
    left.solutes[id] = mol * (1 - fraction)
  }
  for (const [id, mol] of Object.entries(source.solids)) {
    if (suspended <= 0 || getSpecies(id).class === 'metal') continue
    poured.solids[id] = mol * fraction * suspended
    left.solids[id] = mol - poured.solids[id]!
  }
  // Rót hết thì bình thật sự trống, không để lại sai số dấu phẩy động
  if (left.volumeL < 1e-9) Object.assign(left, { volumeL: 0, solutes: {} })
  return { poured, left }
}

/** Đun trên đèn trong `dt` giây. Dung dịch dừng ở 100 °C; chất rắn khô nóng tiếp được. */
export function heatOnBurner(m: Mixture, dt: number): { mixture: Mixture; reaction: ReactionResult | null } {
  const limit = m.volumeL > 1e-7 ? BOIL_C : MAX_BURNER_C
  const before = m.temperatureC
  const after = Math.min(limit, before + BURNER_C_PER_S * dt)
  const mixture = { ...m, temperatureC: Math.max(before, after) }
  if (isEmpty(m) || !HEAT_CHECKPOINTS.some((c) => before < c && after >= c)) return { mixture, reaction: null }
  const r = heat(mixture, after, { heated: true, temperatureC: after })
  return r.happened ? { mixture: r.mixtureAfter, reaction: r } : { mixture, reaction: null }
}

/** Nguội dần về nhiệt độ phòng (định luật Newton). */
export function cool(m: Mixture, dt: number): Mixture {
  const gap = m.temperatureC - ROOM_C
  // Đang phản ứng thì không làm tròn: nhiệt sinh ra trong một khung hình rất nhỏ, làm tròn là mất hẳn
  if (Math.abs(gap) < 0.05 && !m.kinetic) return gap === 0 ? m : { ...m, temperatureC: ROOM_C }
  return { ...m, temperatureC: ROOM_C + gap * Math.exp(-COOL_RATE * dt) }
}
