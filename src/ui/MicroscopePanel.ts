import { OBJECTIVES, SPECIMENS, totalMagnification, type Medium, type SpecimenId } from '../bio/index'
import type { MicroscopeSession } from '../lab/bio/MicroscopeSession'
import { MITOSIS_VIEW_UM, paintMitosisMovie } from '../lab/bio/mitosisMovie'
import { paintSpecimen } from '../lab/bio/specimenPainter'
import { escapeHtml, must, press } from './dom'

const VIEW_PX = 960
/** Bán kính nhoè lớn nhất, tính theo phần của đường kính thị trường. */
const MAX_BLUR = 0.045

/** Bảng quan sát qua thị kính: hình tiêu bản, vật kính, ốc tiêu cự, đèn, nhỏ dung dịch. */
export class MicroscopePanel {
  private readonly root: HTMLElement
  private readonly session: MicroscopeSession
  private readonly onMount: (id: SpecimenId) => void
  private readonly onClose: () => void
  private readonly view: CanvasRenderingContext2D
  /** Ảnh nét, chỉ vẽ lại khi mẫu vật đổi; chỉnh nét và đèn chỉ là phép lọc trên ảnh này. */
  private readonly sharp: CanvasRenderingContext2D
  private painted = ''
  /** Điểm ảnh của tiêu bản nằm giữa ảnh nét đang giữ. */
  private paintedAt = { x: 0, y: 0 }
  private opened = false

  constructor(container: HTMLElement, session: MicroscopeSession, onMount: (id: SpecimenId) => void, onClose: () => void) {
    this.session = session
    this.onMount = onMount
    this.onClose = onClose
    this.root = document.createElement('section')
    this.root.className = 'hud-card fixed inset-x-3 bottom-16 top-14 z-30 hidden overflow-auto p-4 lab-scroll md:inset-x-auto md:right-3 md:w-[min(880px,calc(100vw-1.5rem))]'
    this.root.setAttribute('aria-label', 'Quan sát qua kính hiển vi')
    this.root.innerHTML = `
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="text-sm font-semibold text-white">Kính hiển vi</h2>
        <button data-close class="hud-btn">Đóng</button>
      </div>
      <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <canvas width="${VIEW_PX}" height="${VIEW_PX}" title="Kéo để dời lam kính. Ảnh qua kính lộn ngược nên lam kính thật đi ngược chiều kéo" class="mx-auto block cursor-grab touch-none active:cursor-grabbing aspect-square w-full max-w-[min(100%,calc(100vh-17rem))] rounded-full bg-black"></canvas>
          <p data-scale class="mt-2 text-center text-xs tabular-nums text-slate-300"></p>
          <p data-hint class="mt-1 min-h-10 text-center text-sm text-slate-100" aria-live="polite"></p>
        </div>
        <div class="space-y-3 text-xs">
          <div>
            <h3 class="hud-title mb-1.5">Tiêu bản</h3>
            <div class="grid grid-cols-2 gap-1">${SPECIMENS.map((s, i) => `<button data-specimen="${s.id}" class="hud-btn text-left">${i + 1}. ${escapeHtml(s.label)}</button>`).join('')}</div>
          </div>
          <div>
            <h3 class="hud-title mb-1.5">Vật kính</h3>
            <div class="flex gap-1">${OBJECTIVES.map((o) => `<button data-power="${o.power}" class="hud-btn flex-1">${o.power}×</button>`).join('')}</div>
          </div>
          <label class="block"><span class="hud-title">Ốc chỉnh tiêu cự</span><input data-focus type="range" min="0" max="1" step="0.002" class="mt-1 w-full accent-cyan-400" /></label>
          <label class="block"><span class="hud-title">Phóng to ảnh</span><input data-zoom type="range" min="1" max="5" step="0.1" class="mt-1 w-full accent-cyan-400" /></label>
          <label class="block"><span class="hud-title">Độ sáng đèn</span><input data-light type="range" min="0.2" max="1.2" step="0.01" class="mt-1 w-full accent-cyan-400" /></label>
          <div data-live-group>
            <h3 class="hud-title mb-1.5">Cách xem</h3>
            <div class="flex gap-1"><button data-live="false" class="hud-btn flex-1"></button><button data-live="true" class="hud-btn flex-1"></button></div>
          </div>
          <div data-osmosis>
            <h3 class="hud-title mb-1.5">Nhỏ vào mép lamen</h3>
            <div class="flex gap-1"><button data-medium="saline" class="hud-btn flex-1">NaCl 10%</button><button data-medium="water" class="hud-btn flex-1">Nước cất</button></div>
          </div>
          <div data-legend></div>
        </div>
      </div>`
    container.append(this.root)
    this.view = must<HTMLCanvasElement>(this.root, 'canvas').getContext('2d')!
    const buffer = document.createElement('canvas')
    buffer.width = buffer.height = VIEW_PX
    this.sharp = buffer.getContext('2d', { willReadFrequently: true })! // vẽ bằng CPU, không tranh GPU với cảnh 3D
    this.bind()
  }

  private all(selector: string): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>(selector)]
  }

  private bind(): void {
    must(this.root, '[data-close]').addEventListener('click', () => this.close())
    for (const b of this.all('[data-specimen]')) b.addEventListener('click', () => (this.onMount(b.dataset.specimen as SpecimenId), this.refresh()))
    for (const b of this.all('[data-power]')) b.addEventListener('click', () => (this.session.setObjective(Number(b.dataset.power)), this.refresh()))
    for (const b of this.all('[data-live]')) b.addEventListener('click', () => (this.session.setLive(b.dataset.live === 'true'), this.refresh()))
    for (const b of this.all('[data-medium]')) b.addEventListener('click', () => (this.session.irrigate(b.dataset.medium as Medium), this.refresh()))
    const canvas = this.view.canvas
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId))
    canvas.addEventListener('pointermove', (e) => {
      if (!canvas.hasPointerCapture(e.pointerId) || this.session.followsOneCell) return
      const umPerPx = this.session.fieldUm / canvas.clientWidth
      this.session.moveStage(-e.movementX * umPerPx, -e.movementY * umPerPx)
      this.draw()
    })
    const slider = (name: 'focus' | 'light' | 'zoom') => {
      const el = must<HTMLInputElement>(this.root, `[data-${name}]`)
      el.addEventListener('input', () => {
        this.session[name] = Number(el.value)
        this.refresh()
      })
    }
    slider('focus')
    slider('light')
    slider('zoom')
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault()
      this.session.zoom = Math.min(5, Math.max(1, this.session.zoom * Math.exp(-e.deltaY / 600)))
      this.refresh()
    }, { passive: false })
  }

  open(): void {
    this.opened = true
    this.root.classList.remove('hidden')
    this.refresh()
  }

  /** Phần bề ngang màn hình (0..1) bên trái bảng còn nhìn thấy phòng. */
  get clearWidth(): number {
    return this.root.getBoundingClientRect().left / window.innerWidth
  }

  close(): void {
    if (!this.opened) return
    this.opened = false
    this.root.classList.add('hidden')
    this.onClose()
  }

  /** Khung hình mới của mẫu đang chuyển động: chỉ vẽ lại ảnh và lời chú, không đụng tới các nút. */
  tick(): void {
    if (!this.opened) return
    this.showHint()
    this.draw()
  }

  private showHint(): void {
    const el = must(this.root, '[data-hint]')
    const { hint } = this.session
    if (el.textContent !== hint) el.textContent = hint
  }

  /** Vẽ lại theo trạng thái hiện tại; không tốn gì khi bảng đang đóng. */
  refresh(): void {
    if (!this.opened) return
    const s = this.session
    press(this.all('[data-specimen]'), (b) => b.dataset.specimen === s.specimen?.id)
    press(this.all('[data-power]'), (b) => Number(b.dataset.power) === s.objective.power)
    press(this.all('[data-medium]'), (b) => b.dataset.medium === s.osmosis.medium)
    must<HTMLInputElement>(this.root, '[data-focus]').value = String(s.focus)
    must<HTMLInputElement>(this.root, '[data-zoom]').value = String(s.zoom)
    must<HTMLInputElement>(this.root, '[data-light]').value = String(s.light)
    must(this.root, '[data-osmosis]').classList.toggle('hidden', !s.specimen?.osmotic)
    must(this.root, '[data-live-group]').classList.toggle('hidden', !s.specimen?.live)
    for (const b of this.all('[data-live]')) b.textContent = (b.dataset.live === 'true' ? s.specimen?.live?.moving : s.specimen?.live?.still) ?? ''
    press(this.all('[data-live]'), (b) => b.dataset.live === String(s.live))
    this.showHint()
    const field = s.fieldUm
    must(this.root, '[data-scale]').textContent = s.followsOneCell ? 'Mô phỏng phóng to một tế bào, nén vài giờ còn nửa phút. Vẽ 2n = 8 cho dễ nhìn, hành thật có 2n = 16.' : `Độ phóng đại ${totalMagnification(s.objective)}× · thị trường ${field >= 1000 ? `${(field / 1000).toLocaleString('vi', { maximumFractionDigits: 1 })} mm` : `${Math.round(field)} µm`}${s.zoom > 1 ? ` · ảnh phóng thêm ${s.zoom.toLocaleString('vi', { maximumFractionDigits: 1 })}×` : ''}`
    must(this.root, '[data-legend]').innerHTML = s.specimen
      ? `<h3 class="hud-title mb-1.5">Cần nhận ra</h3><ul class="space-y-1">${s.specimen.legend.map((l) => `<li class="flex items-center gap-2 text-slate-200"><span class="h-3 w-3 rounded-full" style="background:${l.colorHex}"></span>${escapeHtml(l.name)}</li>`).join('')}</ul><p class="mt-2 text-slate-400">${escapeHtml(s.specimen.stain)}</p>`
      : ''
    this.draw()
  }

  /** Vẽ phần chữ nhật (điểm ảnh) của ảnh nét; `at` là điểm ảnh của tiêu bản nằm giữa thị trường. */
  private paint(left: number, top: number, width: number, height: number, radius: number, at: { x: number; y: number }, time: number | null): void {
    const { session: s, sharp: g } = this
    const c = VIEW_PX / 2
    const scale = c / radius
    g.save()
    g.resetTransform()
    g.beginPath()
    g.rect(left, top, width, height)
    g.clip()
    g.fillStyle = '#f4f2ea'
    g.fillRect(left, top, width, height)
    if (s.followsOneCell) {
      g.setTransform(scale, 0, 0, scale, c, c)
      paintMitosisMovie(g, s.time)
    } else if (s.specimen) {
      g.setTransform(scale, 0, 0, scale, c - at.x, c - at.y)
      const field = { x: (left + width / 2 - c + at.x) / scale, y: (top + height / 2 - c + at.y) / scale, rx: width / 2 / scale, ry: height / 2 / scale }
      paintSpecimen(g, s.specimen.id, field, { protoplast: s.osmosis.volume, time, live: s.live })
    }
    g.restore()
  }

  private draw(): void {
    const { session: s, view: g } = this
    const c = VIEW_PX / 2
    const time = s.inMotion ? s.time : null
    const radius = s.followsOneCell ? MITOSIS_VIEW_UM : s.fieldUm / 2
    // Dời theo điểm ảnh nguyên để ảnh cũ trượt đi vẫn khớp với phần vẽ thêm
    const at = { x: Math.round((s.stage.x * c) / radius), y: Math.round((s.stage.y * c) / radius) }
    const key = [s.specimen?.id, s.objective.power, s.zoom, s.osmosis.volume.toFixed(3), s.live, time].join('|')
    const dx = at.x - this.paintedAt.x
    const dy = at.y - this.paintedAt.y
    if (key !== this.painted || Math.abs(dx) >= VIEW_PX || Math.abs(dy) >= VIEW_PX) this.paint(0, 0, VIEW_PX, VIEW_PX, radius, at, time)
    else if (dx !== 0 || dy !== 0) {
      this.sharp.resetTransform()
      this.sharp.drawImage(this.sharp.canvas, -dx, -dy)
      if (dx !== 0) this.paint(dx > 0 ? VIEW_PX - dx : 0, 0, Math.abs(dx), VIEW_PX, radius, at, time)
      if (dy !== 0) this.paint(0, dy > 0 ? VIEW_PX - dy : 0, VIEW_PX, Math.abs(dy), radius, at, time)
    }
    this.painted = key
    this.paintedAt = at
    g.clearRect(0, 0, VIEW_PX, VIEW_PX)
    g.save()
    g.beginPath()
    g.arc(c, c, c - 2, 0, 7)
    g.clip()
    g.filter = `blur(${(s.blur * MAX_BLUR * VIEW_PX).toFixed(1)}px) brightness(${(0.35 + s.light * 0.8).toFixed(2)})`
    g.drawImage(this.sharp.canvas, 0, 0)
    g.filter = 'none'
    // Rìa thị trường tối dần như qua thị kính thật
    const edge = g.createRadialGradient(c, c, c * 0.72, c, c, c)
    edge.addColorStop(0, 'rgba(0,0,0,0)')
    edge.addColorStop(1, 'rgba(0,0,0,.72)')
    g.fillStyle = edge
    g.fillRect(0, 0, VIEW_PX, VIEW_PX)
    g.restore()
  }
}
