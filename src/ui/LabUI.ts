import type { EngineStats } from '../engine/LabEngine'
import type { QualityTier } from '../engine/quality'
import { CAMERA_PRESETS, type CameraPreset } from '../lab/data/catalog'
import { DEMO_EXPERIMENTS } from '../lab/data/demos'
import { POUR_RANGE_ML, type LabSnapshot, type ReactionLogEntry } from '../lab/LabScene'
import { toDisplay } from '../chem/index'
import { escapeHtml, must, number, press } from './dom'

export interface LabUIHandlers {
  onCameraPreset(preset: CameraPreset): void
  onToggleBurner(): void
  onDrop(): void
  onToggleSeat(): void
  onRinse(): void
  onReset(): void
  onRunDemo(id: string): void
  onPourMl(ml: number): void
  onToggleMute(): void
  onQuality(tier: QualityTier): void
}

const POUR_OPTIONS_ML = [5, 10, 25, 50]
const TIERS: { id: QualityTier; label: string }[] = [
  { id: 'high', label: 'Cao nhất' },
  { id: 'medium', label: 'Vừa' },
  { id: 'low', label: 'Nhẹ' },
]
const INDICATOR_NAMES: Record<string, string> = {
  litmus: 'quỳ tím', phenolphthalein: 'phenolphtalein', methyl_orange: 'metyl da cam', universal: 'chỉ thị vạn năng', starch: 'hồ tinh bột',
}

/** Giao diện HUD phủ trên cảnh 3D. Chỉ hiển thị `LabSnapshot` và chuyển thao tác về `handlers`. */
export class LabUI {
  private readonly root: HTMLElement
  private readonly handlers: LabUIHandlers
  private shownLog: ReactionLogEntry[] | null = null
  private hidden = false

  constructor(container: HTMLElement, handlers: LabUIHandlers) {
    this.root = container
    this.handlers = handlers
    this.root.innerHTML = template()
    this.bind()
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return must<T>(this.root, `#${id}`)
  }

  private all(selector: string): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>(selector)]
  }

  private bind(): void {
    const on = (id: string, run: () => void) => this.el(id).addEventListener('click', run)
    on('btn-burner', () => this.handlers.onToggleBurner())
    on('btn-drop', () => this.handlers.onDrop())
    on('btn-reset', () => this.handlers.onReset())
    on('btn-rinse', () => this.handlers.onRinse())
    on('btn-mute', () => this.handlers.onToggleMute())
    on('btn-lighter', () => this.handlers.onQuality('medium'))
    on('btn-keep', () => this.el('ui-slow').classList.add('hidden'))
    on('btn-seat', () => this.handlers.onToggleSeat())
    on('btn-hide', () => this.setHidden(!this.hidden))
    for (const b of this.all('[data-menu]')) b.addEventListener('click', () => this.toggleMenu(b.dataset.menu!))
    for (const b of this.all('[data-cam]')) {
      b.addEventListener('click', () => {
        const preset = CAMERA_PRESETS.find((p) => p.id === b.dataset.cam)
        if (!preset) return
        this.toggleMenu(null)
        this.handlers.onCameraPreset(preset)
      })
    }
    for (const b of this.all('[data-demo]')) {
      b.addEventListener('click', () => {
        this.toggleMenu(null)
        this.handlers.onRunDemo(b.dataset.demo!)
      })
    }
    for (const b of this.all('[data-ml]')) b.addEventListener('click', () => this.handlers.onPourMl(Number(b.dataset.ml)))
    const ml = this.el<HTMLInputElement>('ui-ml')
    ml.addEventListener('change', () => {
      const v = Number(ml.value.replace(',', '.'))
      if (Number.isFinite(v) && ml.value.trim() !== '') this.handlers.onPourMl(v)
      ml.blur() // trả phím tắt về cho phòng thí nghiệm; ô hiện lại giá trị đã được giới hạn
    })
    ml.addEventListener('focus', () => ml.select())
    this.el<HTMLSelectElement>('ui-quality').addEventListener('change', (e) => this.handlers.onQuality((e.target as HTMLSelectElement).value as QualityTier))
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (e.code === 'KeyH') this.setHidden(!this.hidden)
      else if (e.code === 'KeyM') this.handlers.onToggleMute()
      else if (e.code === 'Escape') this.toggleMenu(null)
    })
  }

  /** Mở một bảng thả xuống, đóng các bảng khác; gọi lại lần nữa thì đóng. */
  private toggleMenu(id: string | null): void {
    for (const b of this.all('[data-menu]')) {
      const panel = this.el(b.dataset.menu!)
      const open = b.dataset.menu === id && panel.classList.contains('hidden')
      panel.classList.toggle('hidden', !open)
      b.setAttribute('aria-expanded', String(open))
    }
  }

  /** Ẩn mọi thứ trên màn hình để nhìn trọn phòng; chỉ chừa một nút mờ để hiện lại. */
  private setHidden(hidden: boolean): void {
    this.hidden = hidden
    for (const el of this.all('[data-hud]')) el.classList.toggle('invisible', hidden)
    const b = this.el('btn-hide')
    b.textContent = hidden ? 'Hiện giao diện' : 'Ẩn giao diện'
    b.parentElement!.classList.toggle('opacity-40', hidden)
  }

  setLoading(message: string | null, failed = false): void {
    const overlay = this.root.querySelector('#lab-loading')
    if (!overlay) return
    if (message === null) {
      overlay.classList.add('opacity-0', 'pointer-events-none')
      setTimeout(() => overlay.remove(), 500)
      return
    }
    this.el('lab-loading-msg').textContent = message
    if (failed) this.el('lab-spinner').classList.add('hidden')
  }

  updateStats(s: EngineStats): void {
    this.el('ui-backend').textContent = s.backend
    this.el('ui-fps').textContent = s.fps === null ? 'nghỉ vẽ' : `${s.fps} FPS`
    this.el<HTMLSelectElement>('ui-quality').value = s.tier
  }

  showGraphicsLost(): void {
    const box = document.createElement('div')
    box.setAttribute('role', 'alert')
    box.className = 'hud-card fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 p-4 text-center text-sm text-slate-100'
    box.innerHTML = '<p class="mb-3">Trình duyệt vừa ngắt kết nối với card đồ họa.</p><button class="hud-btn" data-primary>Tải lại phòng thí nghiệm</button>'
    must(box, 'button').addEventListener('click', () => location.reload())
    this.root.append(box)
  }

  /** Máy yếu: gợi ý mức nhẹ hơn, không tự ý hạ chất lượng. */
  suggestLighter(fps: number): void {
    const box = this.el('ui-slow')
    must(box, 'p').textContent = `Máy này đang chạy khoảng ${fps} FPS ở mức hình ảnh Cao nhất.`
    box.classList.remove('hidden')
  }

  hover(label: string | null, x: number, y: number): void {
    const tip = this.el('ui-tip')
    tip.classList.toggle('hidden', label === null)
    if (label === null) return
    tip.textContent = label
    tip.style.transform = `translate(${Math.min(x + 14, innerWidth - tip.offsetWidth - 8)}px, ${y + 18}px)`
  }

  update(s: LabSnapshot): void {
    const burner = this.el('btn-burner')
    burner.textContent = s.burnerLit ? 'Tắt đèn Bunsen' : 'Bật đèn Bunsen'
    burner.setAttribute('aria-pressed', String(s.burnerLit))
    const mute = this.el('btn-mute')
    mute.textContent = s.muted ? '🔇 Bật tiếng' : '🔊 Tắt tiếng'
    mute.setAttribute('aria-pressed', String(s.muted))
    press(this.all('[data-ml]'), (b) => Number(b.dataset.ml) === s.pourMl)
    const ml = this.el<HTMLInputElement>('ui-ml')
    if (document.activeElement !== ml) ml.value = String(s.pourMl).replace('.', ',')
    this.el('ui-pour').classList.toggle('hidden', !s.canPour)
    this.el('btn-seat').textContent = s.seated ? 'Đứng dậy' : 'Ngồi vào bàn'
    this.el('btn-drop').classList.toggle('hidden', !s.selected)
    this.el('ui-selected').classList.toggle('hidden', !s.selected)
    const pill = this.el('ui-held')
    pill.classList.toggle('hidden', !s.heldLabel)
    pill.textContent = s.heldLabel ? `Đang chọn: ${s.heldLabel}` : ''
    this.el('ui-hint').textContent = s.demo ? `${s.demo.title} (bước ${Math.min(s.demo.step, s.demo.steps)}/${s.demo.steps}). ${s.hint}` : s.hint
    this.el('ui-inspector').innerHTML = inspector(s.selected)
    this.el('btn-rinse').classList.toggle('hidden', !s.selected?.isVessel)
    if (s.log !== this.shownLog) {
      this.shownLog = s.log
      this.el('ui-log-count').textContent = s.log.length ? ` (${s.log.length})` : ''
      this.el('ui-log').innerHTML = s.log.length ? s.log.map(logCard).join('') : '<p class="text-slate-400">Chưa có thao tác nào.</p>'
    }
  }
}

function inspector(sp: LabSnapshot['selected']): string {
  if (!sp) return ''
  const title = `<p class="mb-1.5 flex items-center gap-2 text-sm font-semibold text-white">${escapeHtml(sp.label)}</p>`
  if (!sp.isVessel) return title
  const cell = (name: string, value: string) => `<div class="rounded-lg bg-slate-800/80 px-1.5 py-1 text-center"><div class="text-[11px] text-slate-400">${name}</div><div class="tabular-nums text-white">${value}</div></div>`
  const rows = sp.contents.map(
    (c) => `<li class="flex justify-between gap-2"><span class="${c.solid ? 'text-amber-200' : 'text-slate-200'}">${escapeHtml(toDisplay(c.name))} ${c.solid ? '(rắn)' : ''} <span class="text-slate-400">${escapeHtml(c.nameVi)}</span></span><span class="shrink-0 tabular-nums text-slate-300">${number(c.mmol, 2)} mmol</span></li>`,
  )
  return `${title}
    <div class="mb-2 grid grid-cols-3 gap-1.5">
      ${cell('Thể tích', `${number(sp.volumeMl, 0)} mL`)}${cell('pH', sp.pH === undefined ? '–' : number(sp.pH))}${cell('Nhiệt độ', `${number(sp.temperatureC)} °C`)}
    </div>
    ${sp.indicator ? `<p class="mb-1 text-slate-300">Có ${escapeHtml(INDICATOR_NAMES[sp.indicator] ?? sp.indicator)}</p>` : ''}
    <ul class="space-y-0.5">${rows.join('') || '<li class="text-slate-400">Bình đang trống hoặc chỉ có nước.</li>'}</ul>`
}

function logCard({ actor, target, time, result: r }: ReactionLogEntry): string {
  const equations = r.equations.map((e) => `<p class="mt-1 rounded-md bg-slate-950/70 px-2 py-1 text-cyan-100">${escapeHtml(e.text)}</p>`).join('')
  const warnings = r.safety.map((w) => `<p class="mt-1 text-amber-200">Lưu ý: ${escapeHtml(w.messageVi)}</p>`).join('')
  return `<article class="rounded-lg bg-slate-800/60 p-2">
    <p class="flex justify-between gap-2 text-[11px] text-slate-400"><span>${escapeHtml(actor)} → ${escapeHtml(target)}</span><span class="tabular-nums">${time}</span></p>
    ${equations}<p class="mt-1 text-slate-200">${escapeHtml(r.explanationVi)}</p>${warnings}
  </article>`
}

function template(): string {
  return `
    <div id="lab-loading" class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 transition-opacity duration-500">
      <div id="lab-spinner" class="mb-4 h-12 w-12 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-400"></div>
      <h1 class="text-lg font-semibold text-slate-100">Phòng thí nghiệm Hóa – Sinh 3D</h1>
      <p id="lab-loading-msg" class="mt-1.5 max-w-md px-6 text-center text-sm text-slate-300" role="status"></p>
    </div>
    <div id="ui-tip" class="hud-card pointer-events-none fixed left-0 top-0 z-40 hidden px-2 py-1 text-xs text-white"></div>

    <header class="pointer-events-none fixed inset-x-2.5 top-2.5 z-20 flex items-start justify-between gap-2">
      <div data-hud class="relative z-10">
        <nav class="hud-card pointer-events-auto flex flex-wrap gap-0.5 p-1" aria-label="Điều khiển">
          <button id="btn-seat" title="Phím C" class="hud-btn" data-primary>Ngồi vào bàn</button>
          <button data-menu="menu-view" aria-expanded="false" class="hud-btn">Góc nhìn</button>
          <button data-menu="menu-demos" aria-expanded="false" class="hud-btn">Thí nghiệm mẫu</button>
          <button data-menu="menu-log" aria-expanded="false" class="hud-btn">Nhật ký<span id="ui-log-count"></span></button>
          <button data-menu="menu-more" aria-expanded="false" class="hud-btn">Cài đặt</button>
        </nav>
        <div id="menu-view" class="hud-card pointer-events-auto absolute left-0 top-11 hidden w-44 space-y-0.5 p-1.5">
          ${CAMERA_PRESETS.map((p) => `<button data-cam="${p.id}" class="hud-btn block w-full text-left">${escapeHtml(p.label)}</button>`).join('')}
        </div>
        <div id="menu-demos" class="hud-card pointer-events-auto absolute left-0 top-11 hidden w-80 max-w-[calc(100vw-1.25rem)] space-y-1 p-2">
          ${DEMO_EXPERIMENTS.map((d) => `<button data-demo="${d.id}" class="hud-btn block w-full py-1.5 text-left"><span class="block font-semibold text-white">${escapeHtml(d.title)}</span><span class="block text-slate-300">${escapeHtml(d.equation)}</span></button>`).join('')}
        </div>
        <div id="menu-log" class="hud-card pointer-events-auto absolute left-0 top-11 hidden w-80 max-w-[calc(100vw-1.25rem)] p-2.5 text-xs">
          <div id="ui-log" class="lab-scroll max-h-[60vh] space-y-2 overflow-y-auto pr-1"></div>
        </div>
        <div id="menu-more" class="hud-card pointer-events-auto absolute left-0 top-11 hidden w-64 space-y-2 p-3 text-xs text-slate-300">
          <label class="flex items-center justify-between gap-2">Hình ảnh
            <select id="ui-quality" class="cursor-pointer rounded-md border border-slate-600 bg-slate-800 px-1 py-0.5 text-slate-100">${TIERS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('')}</select>
          </label>
          <p class="flex justify-between"><span id="ui-backend"></span><span id="ui-fps" class="tabular-nums"></span></p>
          <div class="grid grid-cols-2 gap-1">
            <button id="btn-burner" title="Phím B" class="hud-btn col-span-2"></button>
            <button id="btn-touch" title="Cần tròn để đi và nút ▲ ▼ trên màn hình, cho điện thoại hoặc bảng tương tác" class="hud-btn col-span-2"></button>
            <button id="btn-reset" title="Phím R" class="hud-btn col-span-2">Đặt lại phòng</button>
          </div>
          <p class="leading-relaxed text-slate-400">Kéo để dời dụng cụ và ghế. Đang kéo bình mà giữ Shift (hoặc chuột phải) rê ngang, hay lăn chuột, là nghiêng bình để tự rót; nhả Shift là dựng thẳng. W A S D để đi, lăn chuột để lại gần. H ẩn giao diện, M tắt hoặc bật tiếng, C ngồi hoặc đứng, G thả rơi, B đèn, R đặt lại.</p>
          <p class="leading-relaxed text-slate-400">Trên điện thoại, máy tính bảng, bảng tương tác: kéo cần tròn ở góc dưới bên trái để đi, giữ nút ▲ ▼ bên phải để lên xuống, kéo một ngón để nhìn quanh, chụm hoặc mở hai ngón để lại gần. Đang kéo bình thì đặt thêm ngón thứ hai rê ngang để nghiêng rót. Nếu bảng không tự hiện cần điều khiển, bấm nút “Cần điều khiển” ở trên để chọn Luôn hiện.</p>
        </div>
      </div>
      <div class="hud-card pointer-events-auto flex shrink-0 gap-1 p-1 transition-opacity hover:opacity-100">
        <button id="btn-mute" title="Phím M" class="hud-btn"></button>
        <button id="btn-hide" title="Phím H" class="hud-btn">Ẩn giao diện</button>
      </div>
    </header>

    <div id="ui-slow" data-hud class="hud-card fixed left-2.5 top-14 z-20 hidden max-w-xs p-3 text-xs text-slate-100">
      <p class="mb-2"></p>
      <button id="btn-lighter" class="hud-btn" data-primary>Chuyển sang mức Vừa</button>
      <button id="btn-keep" class="hud-btn">Giữ nguyên</button>
    </div>

    <section id="ui-selected" data-hud class="hud-card fixed right-2.5 top-14 z-10 hidden w-64 p-2.5 text-xs">
      <div id="ui-inspector"></div>
      <div class="mt-1.5 flex gap-1">
        <button id="btn-rinse" class="hud-btn hidden">Đổ bỏ và rửa</button>
        <button id="btn-drop" title="Phím G" class="hud-btn">Thả rơi</button>
      </div>
    </section>

    <footer data-hud class="pointer-events-none fixed inset-x-2.5 bottom-2.5 z-20 flex flex-wrap items-end justify-between gap-2">
      <div class="hud-card flex max-w-2xl items-center gap-2 px-2.5 py-1.5">
        <span id="ui-held" class="hidden shrink-0 text-xs font-semibold text-amber-200"></span>
        <p id="ui-hint" class="text-xs leading-relaxed text-slate-100" aria-live="polite"></p>
      </div>
      <div class="flex max-w-full flex-col items-end gap-2 text-xs">
        <div id="ui-pour" class="hud-card pointer-events-auto hidden items-center gap-1 p-1.5 [&:not(.hidden)]:flex">
          <span class="pl-1 text-slate-300">Lượng rót</span>
          ${POUR_OPTIONS_ML.map((ml) => `<button data-ml="${ml}" class="hud-btn tabular-nums">${ml}</button>`).join('')}
          <label class="flex items-center gap-1 text-slate-300"><input id="ui-ml" inputmode="decimal" autocomplete="off" aria-label="Lượng rót tự nhập, từ ${String(POUR_RANGE_ML.min).replace('.', ',')} đến ${POUR_RANGE_ML.max} mL" class="w-14 rounded-md border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-right tabular-nums text-white focus:outline-2 focus:outline-cyan-300" /> mL</label>
        </div>
      </div>
    </footer>`
}
