import './styles.css'
import * as THREE from 'three/webgpu'
import { AssetLoader } from '../engine/assetLoader'
import { LabEngine } from '../engine/LabEngine'
import { saveTier } from '../engine/quality'
import { CAMERA_PRESETS } from '../lab/data/catalog'
import { LAYOUT } from '../lab/data/layout'
import { LabScene } from '../lab/LabScene'
import { PhysicsWorld } from '../physics/PhysicsWorld'
import { LabUI } from '../ui/LabUI'
import { MicroscopePanel } from '../ui/MicroscopePanel'
import { TouchMove } from '../ui/TouchMove'

const WALL_GAP = 0.25
/** Sau khi cửa mở: nhìn trọn phòng một thoáng rồi ngồi vào bàn. */
const INTRO_MS = 900
const SLOW_FPS = 20
/** Số lần báo liên tiếp (mỗi lần 0,5 giây) trước khi coi là máy chậm. */
const SLOW_REPORTS = 6

function cameraBounds(): THREE.Box3 {
  const { x0, x1, z0, z1, h } = LAYOUT.room
  return new THREE.Box3(new THREE.Vector3(x0 + WALL_GAP, 0.3, z0 + WALL_GAP), new THREE.Vector3(x1 - WALL_GAP, h - 0.45, z1 - WALL_GAP))
}

/** Vào cửa xong, cho thấy cả phòng một thoáng rồi ngồi vào bàn. Người dùng chạm vào trước thì thôi. */
function sitDownAfterIntro(lab: LabScene): void {
  const events = ['pointerdown', 'keydown', 'wheel'] as const
  const stop = () => {
    clearTimeout(timer)
    for (const e of events) window.removeEventListener(e, stop, true)
  }
  const timer = setTimeout(() => {
    stop()
    lab.toggleSeat()
  }, INTRO_MS)
  for (const e of events) window.addEventListener(e, stop, true)
}

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')
  if (!app) throw new Error('Thiếu phần tử #app')
  const viewport = document.createElement('div')
  viewport.className = 'relative h-full w-full'
  const hud = document.createElement('div')
  app.append(viewport, hud)

  const engine = new LabEngine(viewport, cameraBounds())
  const physics = new PhysicsWorld()
  const ui = new LabUI(hud, {
    onCameraPreset: (p) => {
      engine.setCameraPose(p.pose)
      lab.leaveSeat()
    },
    onToggleSeat: () => lab.toggleSeat(),
    onToggleBurner: () => lab.toggleBurner(),
    onDrop: () => lab.dropHeld(),
    onRinse: () => lab.rinseSelected(),
    onReset: () => lab.resetAll(),
    onRunDemo: (id) => lab.runDemo(id),
    onPourMl: (ml) => lab.setPourMl(ml),
    onToggleMute: () => lab.toggleMute(),
    onQuality: (tier) => {
      saveTier(tier)
      const url = new URL(location.href)
      url.searchParams.delete('q')
      location.replace(url)
    },
  })
  const lab = new LabScene(engine, new AssetLoader(), physics, {
    onChange: (s) => ui.update(s),
    onHover: (label, x, y) => ui.hover(label, x, y),
    onOpenMicroscope: () => {
      microscope.open()
      lab.leanToScope(microscope.clearWidth)
    },
    onMicroscopeChanged: () => microscope.refresh(),
    onMicroscopeFrame: () => microscope.tick(),
  })
  new TouchMove(hud, engine.rig, hud.querySelector<HTMLElement>('#btn-touch'))
  const microscope = new MicroscopePanel(hud, lab.bio.session, (id) => {
    lab.bio.mount(id)
    engine.invalidate()
  }, () => lab.leaveScope())

  try {
    ui.setLoading('Đang khởi động đồ họa và vật lý…')
    await Promise.all([engine.init(), physics.init()])
    engine.onLost(() => ui.showGraphicsLost())
    ui.setLoading('Đang tải phòng và dụng cụ…')
    await lab.load()
    ui.setLoading('Đang chuẩn bị ánh sáng…')
    engine.setCameraPose(CAMERA_PRESETS[0]!.pose, true)
    engine.rig.update(0)
    await engine.prepare()
    let slowReports = 0
    engine.start((dt) => lab.update(dt), (stats) => {
      ui.updateStats(stats)
      if (stats.tier !== 'high' || stats.fps === null) return
      slowReports = stats.fps < SLOW_FPS ? slowReports + 1 : 0
      if (slowReports === SLOW_REPORTS) ui.suggestLighter(stats.fps)
    })
    if (import.meta.env.DEV) Object.assign(window, { __lab: { engine, lab, physics } })
    await ui.enterLab(viewport, () => lab.playCue('burnerOn', 0.3))
    sitDownAfterIntro(lab)
  } catch (err) {
    console.error('[lab] Không khởi động được:', err)
    ui.setLoading(`Không mở được phòng thí nghiệm: ${err instanceof Error ? err.message : String(err)}`, true)
  }
}

void bootstrap()
