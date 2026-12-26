/** Các nấc chất lượng và bộ điều chỉnh độ phân giải động. Thuần logic, không phụ thuộc Three.js. */
export type QualityTier = 'low' | 'medium' | 'high'

export interface QualitySettings {
  maxPixelRatio: number
  minPixelRatio: number
  /** Số mẫu AO; 0 = tắt AO màn hình (AO nướng sẵn vẫn còn). */
  aoSamples: number
  aoResolutionScale: number
  bloom: boolean
  antialias: 'smaa' | 'fxaa'
  /** Khúc xạ thật (transmission). Tắt thì kính chỉ pha alpha + phản chiếu. */
  refraction: boolean
  sunShadowSize: number
  lampShadowSize: number
  envSize: number
}

/**
 * AO tính ở nửa độ phân giải kể cả khi `high`: so ảnh phóng to không thấy khác, mà nhanh hơn 50 ms mỗi khung
 * trên Intel UHD 630 (127 ms còn 78 ms, đo ở 1920x850).
 *
 * `high` là mặc định cho mọi máy và không bao giờ tự hạ độ phân giải: ưu tiên hình đẹp.
 * Máy yếu chọn nấc thấp hơn trên thanh công cụ; chỉ hai nấc đó mới có độ phân giải động.
 */
export const QUALITY: Record<QualityTier, QualitySettings> = {
  high: {
    maxPixelRatio: 2, minPixelRatio: 2, aoSamples: 16, aoResolutionScale: 0.5, bloom: true, antialias: 'smaa',
    refraction: true, sunShadowSize: 4096, lampShadowSize: 2048, envSize: 512,
  },
  medium: {
    maxPixelRatio: 1, minPixelRatio: 0.7, aoSamples: 10, aoResolutionScale: 0.5, bloom: true, antialias: 'smaa',
    refraction: true, sunShadowSize: 2048, lampShadowSize: 1024, envSize: 256,
  },
  low: {
    maxPixelRatio: 1, minPixelRatio: 0.5, aoSamples: 0, aoResolutionScale: 0.5, bloom: false, antialias: 'fxaa',
    refraction: false, sunShadowSize: 1024, lampShadowSize: 512, envSize: 128,
  },
}

const STORAGE_KEY = 'lab-quality'
const isTier = (v: string | null): v is QualityTier => v === 'low' || v === 'medium' || v === 'high'

/** Thứ tự ưu tiên: `?q=` trên URL, lựa chọn đã lưu, rồi mặc định `high`. */
export function pickTier(query: string, saved: string | null): QualityTier {
  const forced = new URLSearchParams(query).get('q')
  if (isTier(forced)) return forced
  return isTier(saved) ? saved : 'high'
}

export const loadSavedTier = (): string | null => localStorage.getItem(STORAGE_KEY)
export const saveTier = (tier: QualityTier): void => localStorage.setItem(STORAGE_KEY, tier)

const STEP = 0.1
const SAMPLE_FRAMES = 24
/** Chỉ tăng lại khi còn dư nhiều, và chờ lâu dần, để độ phân giải không dao động qua lại. */
const RAISE_BELOW_MS = 13
const LOWER_ABOVE_MS = 24

/** Hạ độ phân giải khi khung hình quá chậm, tăng lại khi dư sức. */
export class AdaptiveResolution {
  ratio: number
  private readonly min: number
  private readonly max: number
  private frames: number[] = []
  private raiseCooldown = 0
  private raisePenalty = 2

  constructor(min: number, max: number) {
    this.min = Math.min(min, max)
    this.max = max
    this.ratio = max
  }

  /** Nhận thời gian một khung (ms); trả về true nếu `ratio` vừa đổi. */
  sample(frameMs: number): boolean {
    this.frames.push(frameMs)
    if (this.frames.length < SAMPLE_FRAMES) return false
    const median = this.frames.sort((a, b) => a - b)[SAMPLE_FRAMES >> 1]!
    this.frames = []
    if (median > LOWER_ABOVE_MS && this.ratio > this.min) {
      // Chi phí tỉ lệ với số điểm ảnh nên nhảy thẳng tới gần mức cần, không dò từng nấc
      const ideal = this.ratio * Math.sqrt(LOWER_ABOVE_MS / median)
      this.ratio = Math.max(this.min, Math.min(this.ratio - STEP, Math.round(ideal / 0.05) * 0.05))
      this.raisePenalty = Math.min(this.raisePenalty * 2, 32)
      this.raiseCooldown = this.raisePenalty
      return true
    }
    if (this.raiseCooldown > 0) this.raiseCooldown--
    else if (median < RAISE_BELOW_MS && this.ratio < this.max) {
      this.ratio = Math.min(this.max, this.ratio + STEP)
      return true
    }
    return false
  }

  /** Bỏ mẫu dở dang (vd. sau khi tạm nghỉ vẽ). */
  discard(): void {
    this.frames = []
  }
}
