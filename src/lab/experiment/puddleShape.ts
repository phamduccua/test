/** Vũng trên mặt phẳng đứng yên ở bề dày này nhờ sức căng bề mặt (mét). */
export const FILM_M = 0.002

/** Diện tích hình sao có bán kính `radii` chia đều quanh tâm (m²). */
export function areaOf(radii: readonly number[]): number {
  const step = (Math.PI * 2) / radii.length
  let sum = 0
  for (let i = 0; i < radii.length; i++) sum += radii[i]! * radii[(i + 1) % radii.length]!
  return (sum * Math.sin(step)) / 2
}

/**
 * Đường viền của vũng chứa `ml` mililit. Mỗi hướng chỉ loang tới `limits` (mép bàn, thành bục, miệng chậu);
 * phần bị chặn dồn sang các hướng còn trống, nên thể tích không đổi. `noise` quanh 1 cho mép tự nhiên.
 */
export function puddleRadii(ml: number, limits: readonly number[], noise: readonly number[]): number[] {
  const area = (ml * 1e-6) / FILM_M
  const at = (r: number) => limits.map((limit, i) => Math.min(limit, r * noise[i]!))
  let lo = 0
  let hi = Math.max(...limits) / Math.min(...noise)
  if (areaOf(at(hi)) <= area) return at(hi)
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2
    if (areaOf(at(mid)) < area) lo = mid
    else hi = mid
  }
  return at(hi)
}
