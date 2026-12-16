import * as THREE from 'three/webgpu'
import { dot, float, length, mix, pass, screenUV, smoothstep, vec3, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export interface EngineStats {
  backend: 'WebGPU' | 'WebGL2'
  fps: number
}

/**
 * Engine 3D thế hệ mới dựa trên three/webgpu (WebGPURenderer + tự lùi về WebGL2 trên máy cũ)
 * và hậu kỳ TSL (PostProcessing + BloomNode), thay thế hoàn toàn WebGLRenderer + postprocessing + n8ao cũ.
 */
export class WebGPUEngine {
  readonly container: HTMLElement
  readonly renderer: THREE.WebGPURenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  private postProcessing: THREE.PostProcessing | null = null
  private envRT: THREE.RenderTarget | null = null

  private backendLabel: 'WebGPU' | 'WebGL2' = 'WebGPU'
  private running = false
  private lastTime = 0
  private fpsAcc = 0
  private fpsFrames = 0
  private currentFps = 60
  private keys = new Set<string>()
  private onFrameCallback: ((dt: number) => void) | null = null
  private onStatsCallback: ((stats: EngineStats) => void) | null = null
  private resizeObserver: ResizeObserver

  // Camera smooth transition
  private animPos: THREE.Vector3 | null = null
  private animTarget: THREE.Vector3 | null = null

  constructor(container: HTMLElement) {
    this.container = container
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0f172a)

    const w = Math.max(container.clientWidth, 1)
    const h = Math.max(container.clientHeight, 1)
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.03, 60)
    this.camera.position.set(0.0, 1.55, 2.25)

    this.renderer = new THREE.WebGPURenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(w, h)
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 0.84
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.domElement.className = 'w-full h-full block outline-none'
    container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.maxDistance = 6.5
    this.controls.minDistance = 0.25
    this.controls.maxPolarAngle = Math.PI * 0.49
    this.controls.target.set(0.0, 1.02, 0.0)
    this.controls.update()

    // Cancel camera tween if user drags manually
    this.controls.addEventListener('start', () => {
      this.animPos = null
      this.animTarget = null
    })

    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
  }

  async init(): Promise<void> {
    await this.renderer.init()

    const backend = this.renderer.backend as { isWebGPUBackend?: boolean } | undefined
    this.backendLabel = backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2'

    // Grounded studio PMREM environment for realistic glass & metal reflections without washing out matte surfaces
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
    this.scene.environment = this.envRT.texture
    this.scene.environmentIntensity = 0.40
    pmrem.dispose()

    // Natural indoor laboratory lighting (real shadow depth, no blown-out white glare)
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x64748b, 0.52)
    this.scene.add(hemi)

    const key = new THREE.DirectionalLight(0xfff6ea, 1.0)
    key.position.set(-2.4, 3.0, 1.8)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.near = 0.5
    key.shadow.camera.far = 12
    const d = 3.6
    key.shadow.camera.left = -d
    key.shadow.camera.right = d
    key.shadow.camera.top = d
    key.shadow.camera.bottom = -d
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.015
    this.scene.add(key)

    // Subtle cool window fill light
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.28)
    fill.position.set(2.5, 2.6, 2.2)
    this.scene.add(fill)

    // Grounded TSL PostProcessing:
    // Strict bloom threshold (1.65) so ONLY LEDs & Bunsen flame bloom — never walls/whiteboard/fume hood!
    try {
      const pp = new THREE.PostProcessing(this.renderer)
      const scenePass = pass(this.scene, this.camera)
      const sceneColor = scenePass.getTextureNode('output')
      const bloomNode = bloom(sceneColor, 0.08, 0.25, 1.65)

      const combined = sceneColor.rgb.add(bloomNode.rgb)
      // Subtle filmic contrast & natural saturation (no cartoonish neon boost)
      const contrasted = combined.sub(0.5).mul(1.05).add(0.5).max(0.0)
      const luma = dot(contrasted, vec3(0.2126, 0.7152, 0.0722))
      const saturated = mix(vec3(luma), contrasted, float(1.04))
      // Very gentle edge vignette
      const dist = length(screenUV.sub(0.5))
      const vignette = smoothstep(float(0.92), float(0.32), dist)
      const finalRgb = saturated.mul(mix(float(0.88), float(1.0), vignette))

      pp.outputNode = vec4(finalRgb, 1.0)
      this.postProcessing = pp
    } catch (err) {
      console.warn('[WebGPUEngine] TSL PostProcessing fallback to direct render:', err)
      this.postProcessing = null
    }
  }

  get backend(): 'WebGPU' | 'WebGL2' {
    return this.backendLabel
  }

  setCameraPose(pose: CameraPose, instant = false): void {
    const p = new THREE.Vector3(...pose.position)
    const t = new THREE.Vector3(...pose.target)
    if (instant) {
      this.camera.position.copy(p)
      this.controls.target.copy(t)
      this.controls.update()
      this.animPos = null
      this.animTarget = null
    } else {
      this.animPos = p
      this.animTarget = t
    }
  }

  start(onFrame: (dt: number) => void, onStats?: (stats: EngineStats) => void): void {
    this.onFrameCallback = onFrame
    this.onStatsCallback = onStats ?? null
    this.running = true
    this.lastTime = performance.now()
    this.renderer.setAnimationLoop((now) => this.tick(now))
  }

  private tick(now: number): void {
    if (!this.running) return
    const dt = Math.min((now - this.lastTime) / 1000, 0.05)
    this.lastTime = now

    this.updateCameraControls(dt)
    this.onFrameCallback?.(dt)

    if (this.postProcessing) {
      this.postProcessing.render()
    } else {
      this.renderer.render(this.scene, this.camera)
    }

    this.fpsAcc += dt
    this.fpsFrames++
    if (this.fpsAcc >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAcc)
      this.fpsAcc = 0
      this.fpsFrames = 0
      this.onStatsCallback?.({ backend: this.backendLabel, fps: this.currentFps })
    }
  }

  private updateCameraControls(dt: number): void {
    if (this.animPos && this.animTarget) {
      const k = 1 - Math.exp(-7 * dt)
      this.camera.position.lerp(this.animPos, k)
      this.controls.target.lerp(this.animTarget, k)
      if (this.camera.position.distanceTo(this.animPos) < 0.005) {
        this.camera.position.copy(this.animPos)
        this.controls.target.copy(this.animTarget)
        this.animPos = null
        this.animTarget = null
      }
    }

    // Smooth WASD + QE free pan in lab space
    if (this.keys.size > 0) {
      const speed = 1.8 * dt
      const forward = new THREE.Vector3()
      this.camera.getWorldDirection(forward)
      forward.y = 0
      if (forward.lengthSq() > 1e-6) forward.normalize()
      const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize()
      const move = new THREE.Vector3()
      if (this.keys.has('KeyW')) move.addScaledVector(forward, speed)
      if (this.keys.has('KeyS')) move.addScaledVector(forward, -speed)
      if (this.keys.has('KeyD')) move.addScaledVector(right, speed)
      if (this.keys.has('KeyA')) move.addScaledVector(right, -speed)
      if (this.keys.has('KeyE')) move.y += speed * 0.7
      if (this.keys.has('KeyQ')) move.y -= speed * 0.7
      if (move.lengthSq() > 0) {
        this.animPos = null
        this.animTarget = null
        this.camera.position.add(move)
        this.controls.target.add(move)
        // Clamp inside room bounds
        this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -3.7, 3.7)
        this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -3.2, 3.2)
        this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.4, 2.8)
      }
    }

    this.controls.update()
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) {
      this.keys.add(e.code)
    }
  }

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private resize(): void {
    const w = Math.max(this.container.clientWidth, 1)
    const h = Math.max(this.container.clientHeight, 1)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  dispose(): void {
    this.running = false
    this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    this.controls.dispose()
    this.envRT?.dispose()
    this.renderer.dispose()
  }
}
