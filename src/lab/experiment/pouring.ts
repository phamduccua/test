import type { VesselKind } from '../data/catalog'
import { heldMl } from '../props/vesselGeometry'

/** Phần thừa trên mép bình chảy hết trong chừng này giây: nghiêng thêm một chút thì dòng mạnh lên rõ. */
const DRAIN_S = 0.4
/** Dưới mức này sức căng bề mặt giữ chất lỏng lại ở mép. */
const CLING_ML = 0.12
/** Lưu lượng lớn nhất qua miệng (mL/s). */
const MAX_FLOW: Record<VesselKind, number> = { beaker: 80, erlenmeyer: 60, test_tube: 12 }
const BOTTLE = { startTilt: 1.05, fullTilt: 1.72, maxFlow: 35 }
const WASH_MAX_FLOW = 9

/** Góc nghiêng lớn nhất của cổ tay khi rót tay (rad). */
export const MAX_TILT = { vessel: 1.95, reagent_bottle: BOTTLE.fullTilt, wash_bottle: 0.3 } as const

/** Thể tích (mL) chảy khỏi bình chứa trong `dt` giây khi bình đang nghiêng `tilt` rad so với phương đứng. */
export function outflow(kind: VesselKind, ml: number, tilt: number, dt: number): number {
  if (ml <= 0) return 0
  const kept = heldMl(kind, tilt)
  const excess = ml - kept
  if (kept < 0.01 && ml < CLING_ML * 2) return ml // dốc ngược thì vài giọt cuối cũng rơi
  if (excess <= CLING_ML) return 0
  return Math.min(excess, Math.min(MAX_FLOW[kind], excess / DRAIN_S) * dt)
}

/** Chai hóa chất trên kệ coi như luôn đầy: lưu lượng chỉ phụ thuộc góc nghiêng, hoặc lực bóp bình tia (0..1). */
export function bottleFlow(kind: 'reagent_bottle' | 'wash_bottle', tilt: number, squeeze: number): number {
  if (kind === 'wash_bottle') return squeeze < 0.05 ? 0 : squeeze * WASH_MAX_FLOW
  const k = (tilt - BOTTLE.startTilt) / (BOTTLE.fullTilt - BOTTLE.startTilt)
  return k <= 0 ? 0 : Math.min(1, k) ** 1.5 * BOTTLE.maxFlow
}

