import { must } from './dom'

export interface TouchMoveTarget {
  /** x sang phải, y tiến tới, lift lên trên; mỗi trục -1..1. */
  setStick(x: number, y: number, lift: number): void
}

/** Độ lệch tối đa của núm so với tâm, điểm ảnh. */
const STICK_RADIUS_PX = 44
/** Dưới mức này coi như chưa đẩy cần, tránh trôi khi ngón tay rung. */
const DEAD_ZONE = 0.12
/** Khoảng cách giữa cần điều khiển và chân trang (gợi ý, lượng rót), điểm ảnh. */
const FOOTER_GAP_PX = 12
/** Có màn hình cảm ứng (điện thoại, máy tính bảng, laptop cảm ứng). */
const TOUCH_QUERY = '(any-pointer: coarse)'
/** Nơi nhớ lựa chọn bật/tắt của người dùng giữa các lần mở trang. */
const MODE_KEY = 'lab.touchMove'

/** auto: hiện khi phát hiện chạm hoặc bút; on/off: người dùng ép bật/tắt (bảng tương tác giả làm chuột). */
export type TouchMoveMode = 'auto' | 'on' | 'off'
const NEXT_MODE: Record<TouchMoveMode, TouchMoveMode> = { auto: 'on', on: 'off', off: 'auto' }
const MODE_LABEL: Record<TouchMoveMode, string> = { auto: 'Tự động', on: 'Luôn hiện', off: 'Ẩn' }

/** Có hiện cần điều khiển không, theo chế độ người dùng chọn và việc đã phát hiện màn hình chạm/bút. */
export function touchMoveVisible(mode: TouchMoveMode, touchDetected: boolean): boolean {
  return mode === 'on' || (mode === 'auto' && touchDetected)
}

/**
 * Cần điều khiển ảo thay cho W A S D / Q E trên máy không có bàn phím:
 * cần tròn bên trái để đi, hai nút bên phải để lên xuống.
 * Tự hiện khi có màn hình cảm ứng, hoặc ngay khi có lần chạm/bút đầu tiên (bảng tương tác chiếu từ máy tính);
 * nút bật/tắt cho bảng chỉ giả làm chuột, nơi trình duyệt không biết đó là màn hình chạm.
 */
export class TouchMove {
  private readonly root: HTMLElement
  private readonly target: TouchMoveTarget
  private readonly knob: HTMLElement
  private readonly base: HTMLElement
  private readonly media = matchMedia(TOUCH_QUERY)
  private x = 0
  private y = 0
  private lift = 0
  private stickPointer: number | null = null
  private readonly footerWatch: ResizeObserver | null = null
  private mode: TouchMoveMode = readMode()
  /** Đã thấy chạm hoặc bút: tin là màn hình chạm dù trình duyệt không báo (coarse) lúc mở trang. */
  private sawTouch = navigator.maxTouchPoints > 0
  private readonly toggle: HTMLElement | null

  constructor(container: HTMLElement, target: TouchMoveTarget, toggle: HTMLElement | null = null) {
    this.target = target
    this.root = document.createElement('div')
    this.root.innerHTML = template()
    container.append(this.root)
    this.base = must(this.root, '#touch-stick')
    this.knob = must(this.root, '#touch-knob')
    this.bindStick()
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-lift]')) this.bindLift(b, Number(b.dataset.lift))
    this.toggle = toggle
    toggle?.addEventListener('click', this.cycleMode)
    window.addEventListener('pointerdown', this.onAnyPointer, { capture: true, passive: true })
    this.media.addEventListener('change', this.onMedia)
    this.onMedia()
    // Chân trang cao lên khi hiện bảng lượng rót hoặc gợi ý dài: đẩy cần lên theo để không bị che
    const footer = container.querySelector('footer')
    if (footer) {
      this.footerWatch = new ResizeObserver(() => this.sitAbove(footer))
      this.footerWatch.observe(footer)
    }
  }

  private sitAbove(footer: HTMLElement): void {
    const bottom = `${innerHeight - footer.getBoundingClientRect().top + FOOTER_GAP_PX}px`
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-hud]')) el.style.bottom = bottom
  }

  private onMedia = (): void => {
    const show = touchMoveVisible(this.mode, this.sawTouch || this.media.matches)
    for (const el of this.root.querySelectorAll('[data-hud]')) el.classList.toggle('hidden', !show)
    if (!show) this.release()
    if (this.toggle) this.toggle.textContent = `Cần điều khiển: ${MODE_LABEL[this.mode]}`
  }

  private onAnyPointer = (e: PointerEvent): void => {
    if (this.sawTouch || (e.pointerType !== 'touch' && e.pointerType !== 'pen')) return
    this.sawTouch = true
    this.onMedia()
  }

  private cycleMode = (): void => {
    this.mode = NEXT_MODE[this.mode]
    try {
      localStorage.setItem(MODE_KEY, this.mode)
    } catch {
      // chế độ riêng tư chặn lưu: vẫn áp dụng trong phiên này
    }
    this.onMedia()
  }

  private bindStick(): void {
    const { base } = this
    base.addEventListener('pointerdown', (e) => {
      if (this.stickPointer !== null) return
      e.preventDefault()
      e.stopPropagation()
      this.stickPointer = e.pointerId
      base.setPointerCapture(e.pointerId)
      this.aim(e)
    })
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointer) return
      e.stopPropagation() // không để PointerInput tưởng là ngón thứ hai đang nghiêng bình
      this.aim(e)
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return
      e.stopPropagation()
      this.stickPointer = null
      this.x = this.y = 0
      this.knob.style.transform = ''
      this.push()
    }
    base.addEventListener('pointerup', end)
    base.addEventListener('pointercancel', end)
    base.addEventListener('lostpointercapture', end)
  }

  private aim(e: PointerEvent): void {
    const r = this.base.getBoundingClientRect()
    let dx = e.clientX - (r.left + r.width / 2)
    let dy = e.clientY - (r.top + r.height / 2)
    const len = Math.hypot(dx, dy)
    if (len > STICK_RADIUS_PX) {
      dx *= STICK_RADIUS_PX / len
      dy *= STICK_RADIUS_PX / len
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`
    const strength = Math.min(len, STICK_RADIUS_PX) / STICK_RADIUS_PX
    const live = strength < DEAD_ZONE ? 0 : (strength - DEAD_ZONE) / (1 - DEAD_ZONE) / (strength || 1)
    this.x = (dx / STICK_RADIUS_PX) * live
    this.y = (-dy / STICK_RADIUS_PX) * live
    this.push()
  }

  private bindLift(button: HTMLElement, dir: number): void {
    let pointer: number | null = null
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      pointer = e.pointerId
      button.setPointerCapture(e.pointerId)
      button.setAttribute('aria-pressed', 'true')
      this.lift = dir
      this.push()
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      e.stopPropagation()
      pointer = null
      button.setAttribute('aria-pressed', 'false')
      if (this.lift === dir) this.lift = 0
      this.push()
    }
    button.addEventListener('pointerup', end)
    button.addEventListener('pointercancel', end)
    button.addEventListener('lostpointercapture', end)
    button.addEventListener('contextmenu', (e) => e.preventDefault()) // nhấn giữ trên điện thoại không bật menu
  }

  private push(): void {
    this.target.setStick(this.x, this.y, this.lift)
  }

  private release(): void {
    this.stickPointer = null
    this.x = this.y = this.lift = 0
    this.knob.style.transform = ''
    this.push()
  }

  dispose(): void {
    this.media.removeEventListener('change', this.onMedia)
    window.removeEventListener('pointerdown', this.onAnyPointer, { capture: true })
    this.toggle?.removeEventListener('click', this.cycleMode)
    this.footerWatch?.disconnect()
    this.release()
    this.root.remove()
  }
}

function readMode(): TouchMoveMode {
  try {
    const saved = localStorage.getItem(MODE_KEY)
    if (saved === 'on' || saved === 'off' || saved === 'auto') return saved
  } catch {
    // không đọc được bộ nhớ: dùng mặc định
  }
  return 'auto'
}

function template(): string {
  const lift = (dir: number, label: string, glyph: string) =>
    `<button data-lift="${dir}" aria-label="${label}" aria-pressed="false" class="hud-btn flex h-12 w-12 touch-none select-none items-center justify-center text-lg">${glyph}</button>`
  return `
    <div data-hud class="pointer-events-none fixed bottom-24 left-4 z-20 hidden">
      <div id="touch-stick" role="application" aria-label="Cần điều khiển: kéo để đi tới, lùi, sang trái, sang phải" class="hud-card pointer-events-auto relative h-28 w-28 touch-none select-none rounded-full">
        <div id="touch-knob" class="pointer-events-none absolute left-1/2 top-1/2 -ml-6 -mt-6 h-12 w-12 rounded-full border border-cyan-300/60 bg-cyan-400/30 shadow-lg"></div>
      </div>
    </div>
    <div data-hud class="hud-card pointer-events-auto fixed bottom-24 right-4 z-20 hidden flex-col gap-1 p-1 [&:not(.hidden)]:flex">
      ${lift(1, 'Bay lên', '▲')}
      ${lift(-1, 'Hạ xuống', '▼')}
    </div>`
}
