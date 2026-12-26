/**
 * Thẩm thấu ở tế bào thực vật (Sinh học 10: co và phản co nguyên sinh).
 *
 * Mô hình: thể nguyên sinh là thẩm thấu kế, tuân theo Boyle – van 't Hoff:
 *   V_cân_bằng = b + (1 - b) · π_trong / π_ngoài,  π tính bằng osmol/L ở trạng thái vừa chạm thành.
 * Thành tế bào chặn thể nguyên sinh nở quá thể tích ban đầu. Nước qua màng làm V tiến dần về V_cân_bằng
 * theo hàm mũ; phản co chậm hơn co vì chất tan còn khuếch tán khỏi lam kính.
 */
export type Medium = 'water' | 'saline'

export interface OsmosisState {
  medium: Medium
  /** Thể tích thể nguyên sinh so với lúc trương nước (1 = áp sát thành). */
  volume: number
}

/** Nồng độ thẩm thấu dịch tế bào biểu bì hành khi thể nguyên sinh vừa chạm thành. */
const CELL_OSMOLARITY = 0.45
/** Phần không tham gia thẩm thấu (bào quan, protein). */
const INACTIVE_FRACTION = 0.12
/** NaCl 10% ≈ 1,71 M, phân li thành 2 ion, hệ số thẩm thấu ≈ 0,93. */
const SALINE_OSMOLARITY = 1.71 * 2 * 0.93
const WATER_OSMOLARITY = 0.001
const TIME_CONSTANT_S: Record<Medium, number> = { saline: 9, water: 15 }

export const initialOsmosis = (): OsmosisState => ({ medium: 'water', volume: 1 })

export function equilibriumVolume(medium: Medium): number {
  const outside = medium === 'saline' ? SALINE_OSMOLARITY : WATER_OSMOLARITY
  return Math.min(1, INACTIVE_FRACTION + (1 - INACTIVE_FRACTION) * (CELL_OSMOLARITY / outside))
}

export function stepOsmosis(state: OsmosisState, dt: number): OsmosisState {
  const target = equilibriumVolume(state.medium)
  const k = 1 - Math.exp(-Math.max(0, dt) / TIME_CONSTANT_S[state.medium])
  const volume = state.volume + (target - state.volume) * k
  return { ...state, volume: Math.abs(volume - target) < 1e-3 ? target : volume }
}

export const isSettled = (s: OsmosisState): boolean => s.volume === equilibriumVolume(s.medium)

export function describeStomata(s: OsmosisState): string {
  if (s.medium === 'saline') {
    return isSettled(s)
      ? 'Khí khổng đã đóng: tế bào hạt đậu mất nước, xẹp xuống. Nhỏ nước cất để khí khổng mở lại.'
      : 'NaCl 10% rút nước khỏi tế bào hạt đậu: tế bào mất sức trương, khe khí khổng đang khép.'
  }
  return isSettled(s)
    ? 'Tế bào hạt đậu trương nước: thành ngoài mỏng căng cong ra, kéo khe khí khổng mở. Nhỏ NaCl 10% để thấy khí khổng đóng.'
    : 'Nước vào tế bào hạt đậu, tế bào trương lên và khe khí khổng đang mở.'
}

export function describeOsmosis(s: OsmosisState): string {
  if (s.medium === 'saline') {
    return isSettled(s)
      ? 'Tế bào đã co nguyên sinh hoàn toàn: màng sinh chất tách khỏi thành. Nhỏ nước cất để phản co.'
      : 'NaCl 10% là môi trường ưu trương: nước ra khỏi tế bào, thể nguyên sinh đang co lại.'
  }
  return isSettled(s)
    ? 'Tế bào trương nước, màng sinh chất áp sát thành. Nhỏ NaCl 10% để gây co nguyên sinh.'
    : 'Nước cất là môi trường nhược trương: nước vào tế bào, thể nguyên sinh nở trở lại (phản co).'
}
