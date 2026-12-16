import './styles.css'
import { createLabAssetLoader } from '../engine/gltfLoader'
import { WebGPUEngine } from '../engine/WebGPUEngine'
import { ChemLabScene } from '../lab/ChemLabScene'
import { PhysicsWorld } from '../physics/PhysicsWorld'
import { LabUI } from '../ui/LabUI'

async function bootstrap() {
  const app = document.getElementById('app')
  if (!app) throw new Error('Missing #app root element')

  const viewport = document.createElement('div')
  viewport.className = 'w-full h-full relative'
  const hudRoot = document.createElement('div')
  app.append(viewport, hudRoot)

  const engine = new WebGPUEngine(viewport)
  let scene: ChemLabScene | null = null

  const ui = new LabUI(hudRoot, {
    onCameraPreset: (preset) => engine.setCameraPose(preset.pose),
    onToggleBurner: () => scene?.toggleBurner(),
    onPhysicsDrop: () => scene?.dropSelectedWithPhysics(),
    onClearVessel: () => scene?.clearSelectedVessel(),
    onResetAll: () => scene?.resetAll(),
    onRunDemo: (demoId) => scene?.runDemoExperiment(demoId),
    onSetPourVolume: (ml) => scene?.setPourVolumeMl(ml),
    onToggleMute: () => scene?.toggleMute(),
  })

  try {
    ui.setLoading('Đang khởi tạo WebGPU Renderer & TSL PostProcessing…')
    await engine.init()

    ui.setLoading('Đang khởi tạo động cơ vật lý Rapier 3D…')
    const physics = new PhysicsWorld()
    await physics.init()

    ui.setLoading('Đang nạp mô hình Blender Cycles GLB (nén Draco)…')
    const loader = createLabAssetLoader(engine.renderer)
    scene = new ChemLabScene(engine, loader, physics, (snap) => ui.updateLab(snap))
    await scene.init()

    engine.start(
      (dt) => {
        physics.step(dt)
        scene?.update(dt)
      },
      (stats) => ui.updateStats(stats),
    )

    ui.setLoading(null)
  } catch (err) {
    console.error('[ChemLab] Bootstrap error:', err)
    ui.setLoading(`Lỗi khởi tạo: ${err instanceof Error ? err.message : String(err)}`)
  }
}

void bootstrap()
