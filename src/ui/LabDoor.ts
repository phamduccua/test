/**
 * Cánh cửa vào phòng thí nghiệm, thay cho màn hình tải.
 *
 * Kịch bản (theo kiểu cửa trượt sci-fi): trong lúc tải, cửa đóng với đĩa logo ở giữa và các vòng
 * neon đồng tâm đổi màu xanh → hồng → tím. Tải xong, cửa mời chạm; chạm (hoặc Enter/Space) thì
 * khe giữa loé sáng, hai nửa cửa trượt sang hai bên, máy quay đẩy vào trong và cảnh 3D phía sau
 * sáng bừng rồi dịu lại.
 *
 * Mỗi nửa cửa chứa cùng một mặt cửa vẽ bằng SVG, cắt đôi bằng overflow, nên khi trượt ra hình
 * logo và các vòng bị tách đúng tại khe.
 */

const SEAM_MS = 260
const SLIDE_MS = 950
const SETTLE_MS = 1250
const EASE_DOOR = 'cubic-bezier(0.7, 0, 0.25, 1)'
const EASE_PUSH = 'cubic-bezier(0.3, 0, 0.2, 1)'

/** Bán kính các vòng (đơn vị SVG, đĩa logo bán kính 200) và độ dày nét. */
const RINGS: [r: number, w: number][] = [
  [222, 3], [250, 12], [296, 3], [340, 18], [400, 4], [470, 22], [560, 5], [660, 26], [790, 6], [930, 30], [1100, 8],
]

function circuitTraces(): string {
  const parts: string[] = []
  const count = 16
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.PI / count
    const r0 = 340
    const r1 = 430 + (i % 3) * 60
    const x0 = Math.cos(a) * r0
    const y0 = Math.sin(a) * r0
    const x1 = Math.cos(a) * r1
    const y1 = Math.sin(a) * r1
    // rẽ ngang hoặc dọc ra phía ngoài như đường mạch in
    const horizontal = i % 2 === 0
    const len = 140 + (i % 4) * 70
    const x2 = horizontal ? x1 + Math.sign(x1 || 1) * len : x1
    const y2 = horizontal ? y1 : y1 + Math.sign(y1 || 1) * len
    const f = (n: number) => n.toFixed(1)
    parts.push(`<polyline points="${f(x0)},${f(y0)} ${f(x1)},${f(y1)} ${f(x2)},${f(y2)}"/>`)
    parts.push(`<circle class="door-node" cx="${f(x2)}" cy="${f(y2)}" r="9"/>`)
  }
  // vài vạch dài nằm ngang/dọc chạy ra mép cửa
  for (const y of [-610, -380, 380, 610]) parts.push(`<line x1="-2200" y1="${y}" x2="2200" y2="${y}" class="door-faint"/>`)
  for (const x of [-760, 760]) parts.push(`<line x1="${x}" y1="-2200" x2="${x}" y2="2200" class="door-faint"/>`)
  return parts.join('')
}

function doorFace(): string {
  const rings = RINGS.map(([r, w]) => `<circle r="${r}" stroke-width="${w}"/>`).join('')
  return `
    <svg class="door-art" viewBox="-500 -500 1000 1000" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <radialGradient id="door-disc-fill" cx="0.42" cy="0.38" r="0.75">
          <stop offset="0" stop-color="#e0f7ff"/>
          <stop offset="0.6" stop-color="#9fd8f0"/>
          <stop offset="1" stop-color="#5aa9d0"/>
        </radialGradient>
      </defs>
      <g class="door-glow" fill="none" stroke="currentColor">
        <g class="door-traces" stroke-width="6" stroke-linejoin="round">${circuitTraces()}</g>
        ${rings}
      </g>
      <circle r="200" fill="url(#door-disc-fill)" stroke="currentColor" stroke-width="5"/>
      <circle r="200" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2" transform="scale(0.93)"/>
      <g class="door-logo" fill="none" stroke="#14325c" stroke-width="11" stroke-linejoin="round" stroke-linecap="round" transform="translate(0,-48)">
        <path d="M-34,-74 L-34,-14 L-82,66 Q-90,82 -72,82 L72,82 Q90,82 82,66 L34,-14 L34,-74"/>
        <path d="M-48,-74 L48,-74"/>
        <path d="M-60,34 L60,34" stroke-width="8"/>
        <circle cx="-14" cy="56" r="9" fill="#14325c" stroke="none"/>
        <circle cx="22" cy="48" r="6" fill="#14325c" stroke="none"/>
      </g>
      <text y="92" text-anchor="middle" class="door-word">LAB 3D</text>
      <text y="128" text-anchor="middle" class="door-sub">HÓA · SINH</text>
    </svg>`
}

/** HTML của cửa; đặt vào chỗ màn hình tải cũ (id lab-loading). */
export function doorTemplate(title: string): string {
  return `
    <div id="lab-loading" class="lab-door" role="dialog" aria-label="${title}">
      <div class="door-half door-left"><div class="door-face">${doorFace()}</div></div>
      <div class="door-half door-right"><div class="door-face">${doorFace()}</div></div>
      <div class="door-seam"></div>
      <div class="door-ui">
        <h1 class="door-title">${title}</h1>
        <button type="button" class="door-press" disabled aria-label="Vào phòng thí nghiệm">
          <svg class="door-hand" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1.5v-2a1.5 1.5 0 0 1 3 0V12m0-1.5a1.5 1.5 0 0 1 3 0V12m0-.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L3.4 15a1.5 1.5 0 0 1 2.4-1.8L8 15.5"/></svg>
        </button>
        <div class="door-status">
          <div id="lab-spinner" class="door-spinner"></div>
          <p id="lab-loading-msg" role="status"></p>
        </div>
      </div>
    </div>`
}

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export class LabDoor {
  private readonly root: HTMLElement
  private readonly press: HTMLButtonElement
  private readonly msg: HTMLElement
  private readonly spinner: HTMLElement

  constructor(root: HTMLElement) {
    this.root = root
    this.press = root.querySelector<HTMLButtonElement>('.door-press')!
    this.msg = root.querySelector<HTMLElement>('#lab-loading-msg')!
    this.spinner = root.querySelector<HTMLElement>('#lab-spinner')!
  }

  setStatus(message: string, failed = false): void {
    this.msg.textContent = message
    this.spinner.classList.toggle('hidden', failed)
    this.root.classList.toggle('is-failed', failed)
  }

  /** Tải xong: mời người dùng chạm vào cửa; trả về khi họ chạm, bấm Enter hoặc Space. */
  waitForEntry(): Promise<void> {
    this.spinner.classList.add('hidden')
    this.msg.textContent = 'Chạm vào cửa để vào phòng thí nghiệm'
    this.root.classList.add('is-ready')
    this.press.disabled = false
    this.press.focus({ preventScroll: true })
    return new Promise((resolve) => {
      const done = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        this.root.removeEventListener('pointerdown', done)
        window.removeEventListener('keydown', onKey, true)
        resolve()
      }
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') done(e)
      }
      this.root.addEventListener('pointerdown', done)
      window.addEventListener('keydown', onKey, true)
    })
  }

  /** Mở cửa và đẩy máy quay vào phòng; `viewport` là khung chứa cảnh 3D phía sau cửa. */
  async open(viewport: HTMLElement): Promise<void> {
    this.press.disabled = true
    this.root.classList.add('is-opening')
    if (reducedMotion()) {
      await this.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }).finished
      this.root.remove()
      return
    }
    const ui = this.root.querySelector<HTMLElement>('.door-ui')!
    const seam = this.root.querySelector<HTMLElement>('.door-seam')!
    const left = this.root.querySelector<HTMLElement>('.door-left')!
    const right = this.root.querySelector<HTMLElement>('.door-right')!
    const slide = { duration: SLIDE_MS, delay: SEAM_MS, easing: EASE_DOOR, fill: 'forwards' as const }

    ui.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
    // Khe giữa loé sáng trước, rồi toác rộng theo hai cánh cửa
    seam.animate(
      [
        { opacity: 0, transform: 'scaleX(1) scaleY(0.2)' },
        { opacity: 1, transform: 'scaleX(1) scaleY(1)', offset: SEAM_MS / (SEAM_MS + SLIDE_MS) },
        { opacity: 0.7, transform: 'scaleX(14) scaleY(1)', offset: (SEAM_MS + SLIDE_MS * 0.25) / (SEAM_MS + SLIDE_MS) },
        { opacity: 0, transform: 'scaleX(30) scaleY(1)' },
      ],
      { duration: SEAM_MS + SLIDE_MS, easing: 'ease-out', fill: 'forwards' },
    )
    left.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-101%)' }], slide)
    right.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(101%)' }], slide)
    // Máy quay tiến vào khe cửa
    this.root.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }], { ...slide, easing: EASE_PUSH })
    // Cảnh bên trong: gần hơn và chói sáng lúc cửa vừa hé, rồi lùi về và dịu lại
    const inside = viewport.animate(
      [
        { transform: 'scale(1.22)', filter: 'brightness(2.2) saturate(1.3) blur(3px)' },
        { transform: 'scale(1.08)', filter: 'brightness(1.4) saturate(1.15) blur(0px)', offset: 0.45 },
        { transform: 'scale(1)', filter: 'brightness(1) saturate(1) blur(0px)' },
      ],
      { duration: SETTLE_MS, delay: SEAM_MS, easing: EASE_PUSH, fill: 'backwards' },
    )
    await inside.finished
    inside.cancel()
    this.root.remove()
  }
}
