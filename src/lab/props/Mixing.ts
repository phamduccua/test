import { lerpLook, type LiquidLook } from './liquidLook'

/** Thời gian đặc trưng (giây) để vệt màu tan đều: để yên, đang sủi bọt hoặc sôi, đang khuấy. */
const EVEN_S = { still: 14, gas: 3, stir: 0.45 }
const STIR_HOLD_S = 0.8
const START_SPREAD = 0.2
const SPREAD_RATE = { still: 0.05, stir: 1.2 }
const MAX_SPREAD = 1.5
/** Hai vùng khác nhau ít hơn mức này thì mắt không thấy vệt nào. */
const VISIBLE = 0.025

const difference = (a: LiquidLook, b: LiquidLook): number =>
  Math.max(
    Math.abs(a.solution.r - b.solution.r), Math.abs(a.solution.g - b.solution.g), Math.abs(a.solution.b - b.solution.b),
    Math.abs(a.turbidity - b.turbidity), Math.abs(a.tint - b.tint),
  )

/**
 * Độ không đều của dung dịch sau khi rót: `far` là phần chất lỏng cũ chưa bị chạm tới, `core` là vệt vừa rót.
 * Cả hai tiến dần về màu cuối cùng do bộ máy hoá học tính, nên khi đã đều thì màu luôn đúng.
 */
export class Mixing {
  far: LiquidLook | null = null
  core: LiquidLook | null = null
  /** 1 = mới rót, 0 = đã đều. */
  streak = 0
  spread = 0
  private stirLeft = 0

  get stirring(): boolean {
    return this.stirLeft > 0
  }

  /** `before`: cả bình trước khi rót; `local`: chỗ vừa rót, nơi chất mới đang nhiều; `share`: phần chất mới trong bình. */
  pour(before: LiquidLook, local: LiquidLook, share: number): void {
    if (this.streak < 0.05 || !this.far || !this.core) {
      this.far = clone(before)
      this.core = clone(local)
      this.spread = START_SPREAD
      this.streak = 0
    } else lerpLook(this.core, local, 0.4)
    this.streak = Math.max(this.streak, Math.min(1, 0.45 + share * 4))
    this.spread = Math.min(1, this.spread + share * 0.8)
  }

  stir(): void {
    this.stirLeft = STIR_HOLD_S
  }

  clear(): void {
    this.streak = 0
    this.far = this.core = null
  }

  /** Trả về true khi vẫn còn vệt nhìn thấy được. */
  update(dt: number, final: LiquidLook, churned: boolean): boolean {
    this.stirLeft = Math.max(0, this.stirLeft - dt)
    if (!this.far || !this.core) return false
    const seconds = this.stirring ? EVEN_S.stir : churned ? EVEN_S.gas : EVEN_S.still
    this.streak *= Math.exp(-dt / seconds)
    this.spread = Math.min(MAX_SPREAD, this.spread + dt * (this.stirring ? SPREAD_RATE.stir : SPREAD_RATE.still))
    if (this.streak * Math.max(difference(this.far, final), difference(this.core, final)) < VISIBLE) this.clear()
    return this.streak > 0
  }
}

const clone = (l: LiquidLook): LiquidLook => ({ ...l, solution: l.solution.clone(), precipitate: l.precipitate.clone() })
