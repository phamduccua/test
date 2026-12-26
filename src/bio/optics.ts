/** Quang học kính hiển vi trường học: độ phóng đại, thị trường, độ nét theo ốc chỉnh. */
export interface Objective {
  power: 4 | 10 | 40
  /** Vị trí ốc (0..1) cho ảnh nét nhất. */
  bestFocus: number
  /** Độ sâu trường ảnh tính theo ốc: vật kính càng mạnh càng khó lấy nét. */
  depth: number
}

export const EYEPIECE_POWER = 10
/** Số thị trường của thị kính (mm): đường kính nhìn thấy = số này / độ phóng đại vật kính. */
const FIELD_NUMBER_MM = 18

export const OBJECTIVES: Objective[] = [
  { power: 4, bestFocus: 0.42, depth: 0.16 },
  { power: 10, bestFocus: 0.5, depth: 0.08 },
  { power: 40, bestFocus: 0.57, depth: 0.03 },
]

export const totalMagnification = (o: Objective): number => o.power * EYEPIECE_POWER
export const fieldDiameterUm = (o: Objective): number => (FIELD_NUMBER_MM / o.power) * 1000

/** Độ nhoè 0 (nét) .. 1 (mờ hẳn). */
export function blurAmount(o: Objective, focus: number): number {
  const off = Math.max(0, Math.abs(focus - o.bestFocus) - o.depth * 0.25)
  return Math.min(1, off / (o.depth * 3))
}
