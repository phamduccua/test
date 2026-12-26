export interface Step {
  seconds: number
  start?(): void
  /** k chạy 0 → 1 trong bước. */
  run?(k: number, dt: number): void
  end?(): void
}

/** Chạy tuần tự các bước của một thao tác. Mỗi lúc chỉ có một thao tác, như một người làm thí nghiệm. */
export class Timeline {
  private steps: Step[] = []
  private elapsed = 0
  private started = false
  private onDone: (() => void) | null = null
  private onCancel: (() => void) | null = null

  get busy(): boolean {
    return this.steps.length > 0
  }

  play(steps: Step[], onDone: () => void, onCancel: () => void): void {
    if (this.busy) throw new Error('Timeline đang bận: phải chờ hoặc huỷ thao tác trước')
    this.steps = [...steps]
    this.elapsed = 0
    this.started = false
    this.onDone = onDone
    this.onCancel = onCancel
  }

  /** Trả về true nếu thao tác đang chạy trong khung này. */
  update(dt: number): boolean {
    if (!this.busy) return false
    let left = dt
    while (this.steps.length > 0) {
      const step = this.steps[0]!
      if (!this.started) {
        this.started = true
        step.start?.()
      }
      const used = Math.min(left, step.seconds - this.elapsed)
      this.elapsed += used
      left -= used
      const finished = this.elapsed >= step.seconds - 1e-9
      step.run?.(finished ? 1 : this.elapsed / step.seconds, used)
      if (!finished) return true
      step.end?.()
      if (!this.busy) return true // bước vừa rồi đã huỷ cả thao tác
      this.steps.shift()
      this.elapsed = 0
      this.started = false
    }
    const done = this.onDone
    this.onDone = this.onCancel = null
    done?.()
    return true
  }

  cancel(): void {
    if (!this.busy) return
    this.steps = []
    const undo = this.onCancel
    this.onDone = this.onCancel = null
    undo?.()
  }
}

export const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
