import type { EngineStats } from '../engine/WebGPUEngine'
import { CAMERA_PRESETS, type CameraPreset } from '../lab/catalog'
import type { LabSnapshot } from '../lab/ChemLabScene'
import { DEMO_EXPERIMENTS } from '../lab/demos'

export interface LabUIHandlers {
  onCameraPreset(preset: CameraPreset): void
  onToggleBurner(): void
  onPhysicsDrop(): void
  onClearVessel(): void
  onResetAll(): void
  onRunDemo(demoId: string): void
  onSetPourVolume(ml: number): void
  onToggleMute(): void
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * Giao diện HUD hoàn toàn mới (Tailwind CSS v4, dark glassmorphism),
 * hiển thị trạng thái WebGPU/WebGL2 + FPS, góc nhìn nhanh, điều khiển đèn Bunsen & vật lý Rapier,
 * thông tin bình đang chọn và nhật ký phản ứng từ bộ máy `src/chem/`.
 */
export class LabUI {
  private readonly root: HTMLElement
  private readonly handlers: LabUIHandlers

  private backendBadge!: HTMLElement
  private fpsBadge!: HTMLElement
  private burnerBtn!: HTMLButtonElement
  private inspectorBody!: HTMLElement
  private logBody!: HTMLElement
  private hintText!: HTMLElement
  private heldPill!: HTMLElement
  private loadingOverlay!: HTMLElement
  private loadingMsg!: HTMLElement

  constructor(container: HTMLElement, handlers: LabUIHandlers) {
    this.root = container
    this.handlers = handlers
    this.mount()
  }

  private mount(): void {
    this.root.innerHTML = `
      <!-- Loading Overlay -->
      <div id="lab-loading" class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-md transition-opacity duration-500">
        <div class="w-12 h-12 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin mb-4"></div>
        <h1 class="text-lg font-semibold tracking-tight text-slate-100">Phòng thí nghiệm Hóa học 3D</h1>
        <p id="lab-loading-msg" class="text-xs text-slate-400 mt-1.5">Đang khởi tạo WebGPU, Rapier 3D &amp; mô hình Blender Cycles GLB…</p>
      </div>

      <!-- Top Bar (single compact row, no overlap with shelves) -->
      <header class="pointer-events-none fixed top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
        <div class="pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-900/85 border border-slate-700/60 backdrop-blur-md px-3 py-1.5 shadow-xl">
          <span class="inline-flex h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]"></span>
          <span class="text-xs font-semibold tracking-tight text-white">ChemLab 3D</span>
          <span class="hidden xl:inline text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">Blender Cycles</span>
          <span id="ui-backend" class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">WebGPU</span>
          <span class="hidden lg:inline text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Rapier</span>
          <span id="ui-fps" class="text-[10px] font-mono text-slate-400">-- FPS</span>
        </div>

        <!-- Camera Presets -->
        <div id="ui-cameras" class="pointer-events-auto flex items-center gap-0.5 rounded-xl bg-slate-900/85 border border-slate-700/60 backdrop-blur-md p-1 shadow-xl">
          ${CAMERA_PRESETS.map(
            (p, idx) => `
            <button data-cam="${p.id}" class="cursor-pointer px-2 py-1 rounded-lg text-[11px] font-medium transition ${
              idx === 0
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
            }">${escapeHtml(p.label)}</button>`,
          ).join('')}
        </div>

        <!-- Action Buttons -->
        <div class="pointer-events-auto flex items-center gap-1 rounded-xl bg-slate-900/85 border border-slate-700/60 backdrop-blur-md p-1 shadow-xl">
          <button id="btn-burner" title="Bật/tắt đèn Bunsen (B)" class="cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition">
            Bunsen: Tắt
          </button>
          <button id="btn-physics" title="Thả rơi hoặc đẩy va chạm bằng Rapier 3D (G)" class="cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/40 transition">
            Thả vật lý [G]
          </button>
          <button id="btn-reset" title="Đặt lại toàn bộ bàn thí nghiệm (R)" class="cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-500/40 transition">
            Đặt lại [R]
          </button>
        </div>
      </header>

      <!-- Right Sidebar: Compact auto-height Inspector + Reaction Log (doesn't block bench) -->
      <aside class="pointer-events-auto fixed top-14 right-2.5 z-20 w-72 max-w-[90vw] max-h-[calc(100vh-7rem)] flex flex-col gap-2">
        <!-- Inspector Card -->
        <section class="rounded-xl bg-slate-900/82 border border-slate-700/60 backdrop-blur-md p-3 shadow-xl flex flex-col gap-1.5">
          <div class="flex items-center justify-between">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Vật thể đang chọn</h2>
            <button id="btn-clear-vessel" class="hidden cursor-pointer text-[11px] text-cyan-300 hover:text-cyan-200 underline">Rửa bình</button>
          </div>
          <div id="ui-inspector" class="text-xs text-slate-300">
            <p class="text-[11px] text-slate-500">Bấm chai hóa chất trên kệ để cầm, rồi bấm vào cốc để rót.</p>
          </div>
        </section>

        <!-- Reaction Log Card (compact when empty, expands smoothly with logs) -->
        <section class="rounded-xl bg-slate-900/82 border border-slate-700/60 backdrop-blur-md p-3 shadow-xl flex flex-col max-h-[42vh]">
          <div class="flex items-center justify-between mb-1.5">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Nhật ký phản ứng</h2>
            <span class="text-[10px] text-slate-500">src/chem</span>
          </div>
          <div id="ui-logs" class="lab-scroll overflow-y-auto space-y-2 pr-1 text-xs">
            <p class="text-[11px] text-slate-500">Thử rót HCl 1M vào Cốc A rồi thả Kẽm (Zn) vào!</p>
          </div>
        </section>
      </aside>

      <!-- Bottom Status Hint Bar + Demo Experiments Popover + Pour Volume & Audio Controls -->
      <footer class="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex items-end justify-between gap-3">
        <div class="pointer-events-auto relative flex flex-col items-start gap-2">
          <!-- Collapsible Demo Experiments Drawer -->
          <div id="ui-demo-drawer" class="hidden w-80 rounded-2xl bg-slate-900/92 border border-slate-700/70 backdrop-blur-md p-2.5 shadow-2xl space-y-1.5">
            <div class="flex items-center justify-between px-1 pb-1 border-b border-slate-800">
              <span class="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Thí nghiệm mẫu Hóa 10</span>
              <span class="text-[10px] text-slate-400">Tự động đổ rót 3D</span>
            </div>
            ${DEMO_EXPERIMENTS.map(
              (d) => `
              <button data-demo="${d.id}" class="cursor-pointer w-full text-left px-2.5 py-1.5 rounded-xl bg-slate-800/60 hover:bg-cyan-500/20 border border-slate-700/50 hover:border-cyan-400/40 transition">
                <div class="text-xs font-semibold text-white">${escapeHtml(d.title)}</div>
                <div class="text-[10px] text-slate-400">${escapeHtml(d.subtitle)}</div>
              </button>`,
            ).join('')}
          </div>

          <div class="flex items-center gap-2 rounded-2xl bg-slate-900/88 border border-slate-700/60 backdrop-blur-md px-3 py-1.5 shadow-xl max-w-3xl">
            <button id="btn-demos" class="cursor-pointer shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 transition">
              Thí nghiệm mẫu (6)
            </button>
            <span id="ui-held-pill" class="hidden shrink-0 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40"></span>
            <p id="ui-hint" class="text-xs text-slate-200 leading-relaxed"></p>
          </div>
        </div>

        <div class="pointer-events-auto flex items-center gap-1.5 rounded-2xl bg-slate-900/85 border border-slate-700/60 backdrop-blur-md p-1.5 shadow-xl">
          <span class="text-[10px] text-slate-400 pl-1.5">Lượng rót:</span>
          <div id="ui-volumes" class="flex items-center gap-0.5">
            ${[10, 25, 50]
              .map(
                (ml) =>
                  `<button data-vol="${ml}" class="cursor-pointer px-2 py-0.5 rounded-lg text-[11px] font-mono transition ${
                    ml === 25
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                  }">${ml}mL</button>`,
              )
              .join('')}
          </div>
          <span class="h-3.5 w-px bg-slate-700 mx-0.5"></span>
          <button id="btn-mute" class="cursor-pointer px-2 py-0.5 rounded-lg text-[11px] text-slate-300 hover:bg-slate-800 transition">Âm: Bật</button>
        </div>
      </footer>
    `

    this.backendBadge = this.root.querySelector('#ui-backend')!
    this.fpsBadge = this.root.querySelector('#ui-fps')!
    this.burnerBtn = this.root.querySelector('#btn-burner')!
    this.inspectorBody = this.root.querySelector('#ui-inspector')!
    this.logBody = this.root.querySelector('#ui-logs')!
    this.hintText = this.root.querySelector('#ui-hint')!
    this.heldPill = this.root.querySelector('#ui-held-pill')!
    this.loadingOverlay = this.root.querySelector('#lab-loading')!
    this.loadingMsg = this.root.querySelector('#lab-loading-msg')!

    const camWrap = this.root.querySelector('#ui-cameras')!
    const camButtons = Array.from(camWrap.querySelectorAll<HTMLButtonElement>('button[data-cam]'))
    for (const btn of camButtons) {
      btn.classList.add('cursor-pointer')
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const preset = CAMERA_PRESETS.find((p) => p.id === btn.dataset.cam)
        if (!preset) return
        for (const b of camButtons) {
          b.className =
            'cursor-pointer px-2.5 py-1.5 rounded-xl text-xs font-medium transition text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
        }
        btn.className =
          'cursor-pointer px-2.5 py-1.5 rounded-xl text-xs font-medium transition bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
        this.handlers.onCameraPreset(preset)
      })
    }

    this.burnerBtn.addEventListener('click', () => this.handlers.onToggleBurner())
    this.root.querySelector('#btn-physics')!.addEventListener('click', () => this.handlers.onPhysicsDrop())
    this.root.querySelector('#btn-reset')!.addEventListener('click', () => this.handlers.onResetAll())
    this.root.querySelector('#btn-clear-vessel')!.addEventListener('click', () => this.handlers.onClearVessel())

    const demoDrawer = this.root.querySelector('#ui-demo-drawer')!
    this.root.querySelector('#btn-demos')!.addEventListener('click', (e) => {
      e.stopPropagation()
      demoDrawer.classList.toggle('hidden')
    })
    for (const btn of demoDrawer.querySelectorAll<HTMLButtonElement>('button[data-demo]')) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        demoDrawer.classList.add('hidden')
        if (btn.dataset.demo) this.handlers.onRunDemo(btn.dataset.demo)
      })
    }

    const volButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('#ui-volumes button[data-vol]'))
    for (const btn of volButtons) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const ml = Number(btn.dataset.vol)
        if (!Number.isFinite(ml)) return
        for (const b of volButtons) {
          b.className =
            'cursor-pointer px-2 py-0.5 rounded-lg text-[11px] font-mono transition text-slate-300 hover:bg-slate-800 border border-transparent'
        }
        btn.className =
          'cursor-pointer px-2 py-0.5 rounded-lg text-[11px] font-mono transition bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
        this.handlers.onSetPourVolume(ml)
      })
    }

    const muteBtn = this.root.querySelector<HTMLButtonElement>('#btn-mute')!
    muteBtn.addEventListener('click', () => {
      this.handlers.onToggleMute()
    })
  }

  setLoading(msg: string | null): void {
    if (msg === null) {
      this.loadingOverlay.classList.add('opacity-0', 'pointer-events-none')
      setTimeout(() => this.loadingOverlay.remove(), 500)
    } else {
      this.loadingMsg.textContent = msg
    }
  }

  updateStats(stats: EngineStats): void {
    this.backendBadge.textContent = stats.backend === 'WebGPU' ? 'WebGPU' : 'WebGL2 (fallback)'
    this.fpsBadge.textContent = `${stats.fps} FPS`
  }

  updateLab(snap: LabSnapshot): void {
    // Burner button state
    if (snap.burnerLit) {
      this.burnerBtn.textContent = 'Bunsen: Đang cháy'
      this.burnerBtn.className =
        'cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium bg-orange-500/25 hover:bg-orange-500/35 text-orange-200 border border-orange-400/50 transition'
    } else {
      this.burnerBtn.textContent = 'Bunsen: Tắt'
      this.burnerBtn.className =
        'cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition'
    }

    const muteBtn = this.root.querySelector<HTMLButtonElement>('#btn-mute')
    if (muteBtn) muteBtn.textContent = snap.muted ? 'Âm: Tắt' : 'Âm: Bật'

    // Held pill + hint
    if (snap.heldLabel) {
      this.heldPill.textContent = `Cầm: ${snap.heldLabel}`
      this.heldPill.classList.remove('hidden')
    } else {
      this.heldPill.classList.add('hidden')
    }
    this.hintText.textContent = snap.statusHint

    // Inspector
    const clearBtn = this.root.querySelector('#btn-clear-vessel')!
    const sp = snap.selectedProp
    if (!sp) {
      clearBtn.classList.add('hidden')
      this.inspectorBody.innerHTML = `<p class="text-slate-500">Chưa chọn vật nào. Bấm vào chai hóa chất, lọ chất rắn hoặc cốc thủy tinh.</p>`
    } else {
      clearBtn.classList.toggle('hidden', !sp.isVessel)
      const physBadge = sp.isDynamic
        ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">Dynamic (Rapier)</span>`
        : `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">Ổn định</span>`

      if (sp.isVessel) {
        const solutesHtml =
          sp.solutes.length > 0
            ? sp.solutes
                .map(
                  (s) =>
                    `<div class="flex justify-between text-[11px]"><span class="text-slate-200">${escapeHtml(s.id)} (${escapeHtml(s.nameVi)})</span><span class="font-mono text-slate-400">${(s.mol * 1000).toFixed(1)} mmol</span></div>`,
                )
                .join('')
            : '<div class="text-[11px] text-slate-500">Chưa có chất tan</div>'
        const solidsHtml =
          sp.solids.length > 0
            ? sp.solids
                .map(
                  (s) =>
                    `<div class="flex justify-between text-[11px]"><span class="text-amber-300">Rắn: ${escapeHtml(s.id)}</span><span class="font-mono text-slate-400">${(s.mol * 1000).toFixed(1)} mmol</span></div>`,
                )
                .join('')
            : ''

        this.inspectorBody.innerHTML = `
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="font-semibold text-white text-sm">${escapeHtml(sp.label)}</span>
            ${physBadge}
          </div>
          <div class="grid grid-cols-3 gap-1.5 mb-2 text-center">
            <div class="rounded-lg bg-slate-800/80 py-1 px-1.5">
              <div class="text-[10px] text-slate-400">Thể tích</div>
              <div class="font-mono text-xs text-white">${sp.volumeMl} mL</div>
            </div>
            <div class="rounded-lg bg-slate-800/80 py-1 px-1.5">
              <div class="text-[10px] text-slate-400">pH</div>
              <div class="font-mono text-xs text-cyan-300">${sp.pH !== undefined ? sp.pH.toFixed(1) : '—'}</div>
            </div>
            <div class="rounded-lg bg-slate-800/80 py-1 px-1.5">
              <div class="text-[10px] text-slate-400">Nhiệt độ</div>
              <div class="font-mono text-xs ${sp.tempC > 45 ? 'text-orange-300' : 'text-white'}">${sp.tempC} °C</div>
            </div>
          </div>
          ${sp.indicator ? `<div class="text-[11px] text-fuchsia-300 mb-1">Chỉ thị: ${escapeHtml(sp.indicator)}</div>` : ''}
          <div class="space-y-0.5 border-t border-slate-800 pt-1.5">${solutesHtml}${solidsHtml}</div>
        `
      } else {
        this.inspectorBody.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-white text-sm">${escapeHtml(sp.label)}</span>
            ${physBadge}
          </div>
          <p class="text-[11px] text-slate-400 mt-1">Bấm vào cốc thủy tinh, bình tam giác hoặc ống nghiệm để cho chất này vào.</p>
        `
      }
    }

    // Logs
    if (snap.logs.length === 0) {
      this.logBody.innerHTML = `<p class="text-slate-500">Chưa có thao tác pha trộn nào. Hãy thử rót HCl 1M vào Cốc A rồi thả Kẽm (Zn) vào!</p>`
    } else {
      this.logBody.innerHTML = snap.logs
        .map((entry) => {
          const r = entry.result
          const eqHtml = r.equations
            .map(
              (eq) =>
                `<div class="mt-1 px-2 py-1 rounded-lg bg-slate-950/80 border border-cyan-500/30 font-mono text-[11px] text-cyan-200 break-words">${escapeHtml(eq.text)}</div>`,
            )
            .join('')
          const safetyHtml = r.safety
            .map(
              (w) =>
                `<div class="mt-1 text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">⚠ ${escapeHtml(w.messageVi)}</div>`,
            )
            .join('')
          return `
            <div class="rounded-xl p-2.5 border ${
              r.happened ? 'bg-slate-800/70 border-cyan-500/30' : 'bg-slate-900/70 border-slate-800'
            }">
              <div class="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                <span>${escapeHtml(entry.actorLabel)} → ${escapeHtml(entry.targetLabel)}</span>
                <span class="font-mono">${entry.timestamp}</span>
              </div>
              <div class="text-[11px] font-medium ${r.happened ? 'text-emerald-300' : 'text-slate-400'}">
                ${r.happened ? 'Có phản ứng hóa học' : 'Không xảy ra phản ứng'}
              </div>
              ${eqHtml}
              <p class="text-[11px] text-slate-300 mt-1 leading-snug">${escapeHtml(r.explanationVi)}</p>
              ${safetyHtml}
            </div>
          `
        })
        .join('')
    }
  }
}
