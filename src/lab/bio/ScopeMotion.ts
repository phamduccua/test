import type { Objective } from '../../bio/index'

/** Góc mâm (rad, quanh trục mâm) để từng vật kính nằm đúng trục quang. Thứ tự quanh mâm: xem build_microscope trong labkit.py. */
const TURRET_ANGLE: Record<Objective['power'], number> = { 40: 0, 10: (-2 * Math.PI) / 3, 4: (2 * Math.PI) / 3 }
/** Bàn kính nâng được bấy nhiêu mét khi vặn hết ốc; ở nấc cao nhất vật kính 40× vẫn chưa chạm lam kính. */
export const STAGE_TRAVEL_M = 0.01
/** Trên kính thật ốc tinh quay hàng chục vòng cho một vòng ốc thô; ở đây rút còn 8 để mắt còn theo kịp. */
const FINE_PER_COARSE = 8
/** Một vòng núm dời lam kính được bấy nhiêu micromet. */
const SLIDE_UM_PER_TURN = 12000
/** Lam kính lệch ít hơn mức này thì mắt thường không thấy trên mô hình 3D, khỏi vẽ lại cả phòng (soi ở 40× luôn rơi vào đây). */
const SLIDE_VISIBLE_UM = 100
const RATE = 8
const SETTLED = 1e-3

const TAU = Math.PI * 2
/** Góc quay ngắn nhất từ `from` tới `to`, trong khoảng -π..π. */
const shortestTurn = (from: number, to: number): number => ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI

/** Những gì người dùng đang chọn trên bảng kính. */
export interface ScopeSettings {
  objective: Objective
  focus: number
  /** Điểm của ảnh nằm giữa thị trường, micromet. */
  stage: { x: number; y: number }
}

/** Phần cơ của kính hiển vi: mâm vật kính, hai ốc, bàn kính và lam kính đuổi theo giá trị đang chọn trên bảng. */
export class ScopeMotion {
  /** Góc mâm vật kính, rad. */
  turret: number
  /**
   * Lam kính lệch khỏi trục quang, micromet: x sang phải, z về phía người ngồi. Ảnh qua kính hiển vi quang học
   * lộn ngược cả hai chiều, nên muốn thấy phần bên phải của ảnh thì phải đẩy lam kính sang phải.
   */
  readonly slide: { x: number; z: number }
  private focus: number

  constructor({ objective, focus, stage }: ScopeSettings) {
    this.slide = { x: stage.x, z: stage.y }
    this.turret = TURRET_ANGLE[objective.power]
    this.focus = focus
  }

  get stageLift(): number {
    return this.focus * STAGE_TRAVEL_M
  }

  /** Góc ốc thô, rad: một vòng cho cả hành trình bàn kính. */
  get coarse(): number {
    return this.focus * TAU
  }

  get fine(): number {
    return this.coarse * FINE_PER_COARSE
  }

  /** Góc hai núm dời lam kính, rad. */
  get slideKnobs(): { x: number; z: number } {
    return { x: (this.slide.x / SLIDE_UM_PER_TURN) * TAU, z: (this.slide.z / SLIDE_UM_PER_TURN) * TAU }
  }

  /** Trả về true khi có bộ phận vừa dịch chuyển. */
  update(dt: number, { objective, focus, stage }: ScopeSettings): boolean {
    const turn = shortestTurn(this.turret, TURRET_ANGLE[objective.power])
    const lift = focus - this.focus
    const dx = stage.x - this.slide.x
    const dz = stage.y - this.slide.z
    const sliding = Math.hypot(dx, dz) > SLIDE_VISIBLE_UM
    if (turn === 0 && lift === 0 && !sliding) return false
    const k = 1 - Math.exp(-RATE * dt)
    if (sliding) {
      this.slide.x += dx * k
      this.slide.z += dz * k
    }
    if (Math.abs(turn) < SETTLED) this.turret = TURRET_ANGLE[objective.power]
    else this.turret += turn * k
    this.focus = Math.abs(lift) < SETTLED ? focus : this.focus + lift * k
    return true
  }
}
