import * as THREE from 'three/webgpu'
import { CameraRig, type CameraPose } from './CameraRig'
import { PostPipeline } from './PostPipeline'
import { AdaptiveResolution, loadSavedTier, pickTier, QUALITY, type QualitySettings, type QualityTier } from './quality'

export interface EngineStats {
  backend: 'WebGPU' | 'WebGL2'
  tier: QualityTier
  /** null khi cảnh đứng yên và engine đang nghỉ vẽ. */
  fps: number | null
  pixelRatio: number
}

const EXPOSURE = 1.0
/** Máy chậm vẫn chạy đúng tốc độ thật tới 5 FPS; dưới mức đó mới chậm lại. */
const MAX_DT = 0.2
/** Vẽ thêm vài khung sau thay đổi cuối cùng để mọi pass kịp ổn định. */
const SETTLE_FRAMES = 3
const STATS_INTERVAL_S = 0.5

/** Báo rõ lý do thay vì để Three.js lỗi khó hiểu khi trình duyệt không cấp GPU. */
async function assertGraphics(): Promise<void> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  if (await gpu?.requestAdapter()) return
  if (document.createElement('canvas').getContext('webgl2')) return
  throw new Error('trình duyệt chưa bật tăng tốc đồ họa (WebGPU/WebGL 2). Hãy bật "Sử dụng tính năng tăng tốc đồ họa" trong cài đặt trình duyệt rồi khởi động lại trình duyệt.')
}

/**
 * Vòng đời hiển thị: renderer (WebGPU, tự lùi về WebGL2), hậu kỳ, camera và độ phân giải động.
 * Chỉ vẽ khi có thay đổi: camera động, cảnh báo đang hoạt động, hoặc có người gọi `invalidate()`.
 */
export class LabEngine {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGPURenderer
  readonly rig: CameraRig
  readonly tier: QualityTier = pickTier(location.search, loadSavedTier())
  private readonly container: HTMLElement
  private readonly resizeObserver: ResizeObserver
  private post: PostPipeline | null = null
  private resolution = new AdaptiveResolution(1, 1)
  private dirtyFrames = SETTLE_FRAMES
  private lastTime = 0
  private wasIdle = true
  private statsTime = 0
  private statsFrames = 0

  constructor(container: HTMLElement, cameraBounds: THREE.Box3) {
    this.container = container
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 45)
    this.renderer = new THREE.WebGPURenderer({
      antialias: false, // khử răng cưa nằm ở hậu kỳ
      forceWebGL: new URLSearchParams(location.search).has('webgl'),
    })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = EXPOSURE
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.domElement.className = 'w-full h-full block outline-none touch-none'
    container.appendChild(this.renderer.domElement)
    this.rig = new CameraRig(this.camera, this.renderer.domElement, cameraBounds)
    this.resizeObserver = new ResizeObserver(() => this.resize())
  }

  get quality(): QualitySettings {
    return QUALITY[this.tier]
  }

  get backend(): EngineStats['backend'] {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2'
  }

  async init(): Promise<void> {
    await assertGraphics()
    await this.renderer.init()
    const { minPixelRatio, maxPixelRatio } = this.quality
    this.resolution = new AdaptiveResolution(minPixelRatio, Math.min(Math.max(window.devicePixelRatio, 1), maxPixelRatio))
    this.renderer.setPixelRatio(this.resolution.ratio)
    this.resize()
    this.resizeObserver.observe(this.container)
  }

  /** Trình duyệt thu hồi GPU (driver sập, máy ngủ dậy…): không vẽ tiếp được, phải tải lại trang. */
  onLost(notify: () => void): void {
    this.renderer.onDeviceLost = (info) => {
      console.error('[lab] Mất thiết bị đồ họa:', info.message)
      void this.renderer.setAnimationLoop(null)
      notify()
    }
  }

  /** Dựng hậu kỳ và biên dịch shader trước khung đầu để không giật khi vào phòng. */
  async prepare(): Promise<void> {
    this.post = new PostPipeline(this.renderer, this.scene, this.camera, this.quality)
    await this.renderer.compileAsync(this.scene, this.camera)
  }

  setCameraPose(pose: CameraPose, instant = false): void {
    this.rig.goTo(pose, instant)
    this.invalidate()
  }

  invalidate(): void {
    this.dirtyFrames = SETTLE_FRAMES
  }

  /** `update` trả về true khi trong cảnh còn thứ đang chuyển động. */
  start(update: (dt: number) => boolean, onStats: (stats: EngineStats) => void): void {
    this.lastTime = performance.now()
    void this.renderer.setAnimationLoop((now) => this.tick(now, update, onStats))
  }

  private tick(now: number, update: (dt: number) => boolean, onStats: (s: EngineStats) => void): void {
    const frameMs = now - this.lastTime
    this.lastTime = now
    const dt = Math.min(Math.max(frameMs, 0) / 1000, MAX_DT)

    const active = update(dt)
    const moved = this.rig.update(dt)
    if (active || moved) this.dirtyFrames = SETTLE_FRAMES

    if (this.dirtyFrames > 0) {
      this.dirtyFrames--
      this.post?.render()
      this.statsFrames++
      if (this.wasIdle) this.resolution.discard()
      else if (this.resolution.sample(frameMs)) {
        this.renderer.setPixelRatio(this.resolution.ratio)
        this.dirtyFrames = SETTLE_FRAMES
      }
      this.wasIdle = false
    } else {
      this.wasIdle = true
    }

    this.statsTime += frameMs / 1000
    if (this.statsTime >= STATS_INTERVAL_S) {
      const fps = this.wasIdle ? null : Math.round(this.statsFrames / this.statsTime)
      onStats({ backend: this.backend, tier: this.tier, fps, pixelRatio: this.resolution.ratio })
      this.statsTime = 0
      this.statsFrames = 0
    }
  }

  private resize(): void {
    const w = Math.max(this.container.clientWidth, 1)
    const h = Math.max(this.container.clientHeight, 1)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.invalidate()
  }

  dispose(): void {
    void this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    this.rig.dispose()
    this.post?.dispose()
    this.renderer.dispose()
  }
}
