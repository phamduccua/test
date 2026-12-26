/**
 * Chuyển động nhìn thấy dưới kính, tính bằng micromet và giây thật (trừ nảy chồi, xem BUDDING_SPEEDUP).
 * Mọi hàm chỉ phụ thuộc thời gian nên vẽ lại lúc nào cũng ra cùng một hình.
 */

/** Hằng số khuếch tán Stokes – Einstein trong nước 25 °C, µm²/s. */
export function diffusionUm2PerS(radiusUm: number): number {
  const kT = 4.11e-21
  const viscosity = 0.89e-3
  return (kT / (6 * Math.PI * viscosity * radiusUm * 1e-6)) * 1e12
}

const TWO_PI = Math.PI * 2
const JITTER_HZ = [0.31, 0.73, 1.37, 2.3]

/** Rung Brown của hạt bán kính `radiusUm` quanh chỗ của nó; biên độ bằng quãng khuếch tán trong một giây. */
export function brownianOffset(radiusUm: number, time: number, rand: () => number): [number, number] {
  const rms = Math.sqrt(2 * diffusionUm2PerS(radiusUm))
  const axis = () => JITTER_HZ.reduce((sum, hz) => sum + Math.sin(TWO_PI * (hz * (0.8 + rand() * 0.4) * time + rand())), 0) * rms * Math.sqrt(2 / JITTER_HZ.length)
  return [axis(), axis()]
}

/** Dòng tế bào chất ở biểu bì hành chảy cỡ vài micromet mỗi giây. */
export const STREAMING_UM_PER_S = 4.5

/** Một lần nảy chồi mất khoảng 90 phút; ở đây nhanh hơn 120 lần. */
export const BUDDING_SPEEDUP = 120
const BUDDING_S = (90 * 60) / BUDDING_SPEEDUP

/** Cỡ chồi so với tế bào mẹ (0 = chưa có); `start` là tuổi chồi lúc bắt đầu xem, âm là chưa nảy. */
export function budSize(start: number, time: number): number {
  const age = start + time / BUDDING_S
  return age <= 0 ? 0 : 0.8 * Math.cbrt(Math.min(1, age))
}

/** Độ mở khe khí khổng 0..1 theo thể tích tế bào hạt đậu (1 = trương nước). */
export function stomaAperture(volume: number): number {
  return Math.min(1, Math.max(0, (volume - 0.45) / 0.55))
}
