import * as THREE from 'three/webgpu'
import {
  addSolid,
  cloneMixture,
  describe,
  heat,
  makeSolution,
  makeWater,
  mix,
  speciesNameVi,
  step as stepKinetics,
  type Mixture,
  type ReactionResult,
} from '../chem/index'
import type { LabAssetLoader } from '../engine/gltfLoader'
import type { WebGPUEngine } from '../engine/WebGPUEngine'
import type { PhysicsWorld } from '../physics/PhysicsWorld'
import {
  BENCH_TOP_Y,
  CAMERA_PRESETS,
  INITIAL_PROPS,
  TRIPOD_TOP_Y,
  type PropPlacementSpec,
} from './catalog'
import { createBunsenFlame, VesselVisuals } from './vesselVisuals'
import { enhanceRoomMaterials } from './roomTextures'
import { PourAnimator, type AnimatedPropHandle } from './pourAnimator'
import { LabSoundFx } from './soundFx'
import { DEMO_EXPERIMENTS } from './demos'

export interface ReactionLogEntry {
  id: number
  timestamp: string
  actorLabel: string
  targetLabel: string
  result: ReactionResult
}

export interface LabPropState {
  spec: PropPlacementSpec
  root: THREE.Group
  visuals: VesselVisuals | null
  mixture: Mixture | null
  onBurner: boolean
  homePos: THREE.Vector3
}

export interface LabSnapshot {
  selectedId: string | null
  heldId: string | null
  burnerLit: boolean
  pourVolumeMl: number
  muted: boolean
  animating: boolean
  selectedProp: {
    id: string
    label: string
    kind: PropPlacementSpec['kind']
    isVessel: boolean
    isDynamic: boolean
    onBurner: boolean
    volumeMl: number
    tempC: number
    pH?: number
    colorHex?: string
    solutes: { id: string; nameVi: string; mol: number }[]
    solids: { id: string; nameVi: string; mol: number }[]
    indicator?: string
  } | null
  heldLabel: string | null
  logs: ReactionLogEntry[]
  statusHint: string
}

const BURNER_POS = new THREE.Vector3(0.95, BENCH_TOP_Y, 0.34)
const RACK_POS = new THREE.Vector3(0.40, BENCH_TOP_Y, 0.35)

function emptyMixture(): Mixture {
  return { volumeL: 0, solutes: {}, solids: {}, gases: {}, temperatureC: 25 }
}

function makeBottleLabelSprite(text: string, kind: PropPlacementSpec['kind']): THREE.Mesh {
  const cv = document.createElement('canvas')
  cv.width = 256
  cv.height = 128
  const g = cv.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, cv.width, cv.height)
  // Color-coded top band (amber/red for liquid reagents, slate for solids, purple for indicators)
  g.fillStyle = kind === 'solid_jar' ? '#334155' : kind === 'dropper_bottle' ? '#9333ea' : '#0284c7'
  g.fillRect(0, 0, cv.width, 22)
  g.strokeStyle = '#1e293b'
  g.lineWidth = 8
  g.strokeRect(4, 4, cv.width - 8, cv.height - 8)
  g.fillStyle = '#0f172a'
  g.font = '800 54px system-ui, -apple-system, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const short = text.length > 10 ? text.slice(0, 10) : text
  g.fillText(short, cv.width / 2, cv.height / 2 + 12)

  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.028), mat)
  return mesh
}

export class ChemLabScene {
  private readonly engine: WebGPUEngine
  private readonly loader: LabAssetLoader
  private readonly physics: PhysicsWorld
  private readonly sound = new LabSoundFx()
  private readonly animator: PourAnimator
  private readonly props = new Map<string, LabPropState>()
  private readonly pickables: THREE.Object3D[] = []
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()

  private benchHitPlane!: THREE.Mesh
  private tripodGroup!: THREE.Group
  private flame!: ReturnType<typeof createBunsenFlame>
  private selectRing!: THREE.Mesh

  private selectedId: string | null = null
  private heldId: string | null = null
  private burnerLit = false
  private pourVolumeMl = 25
  private demoQueue: { actorId: string; targetId: string }[] = []
  private elapsed = 0
  private logSeq = 1
  private logs: ReactionLogEntry[] = []
  private statusHint = 'Bấm chai hóa chất rồi bấm cốc/bình để rót có hoạt ảnh — hoặc chọn "Thí nghiệm mẫu" ở góc trái!'
  private onChange: (snap: LabSnapshot) => void
  private pointerDownXY = { x: 0, y: 0 }

  constructor(
    engine: WebGPUEngine,
    loader: LabAssetLoader,
    physics: PhysicsWorld,
    onChange: (snap: LabSnapshot) => void,
  ) {
    this.engine = engine
    this.loader = loader
    this.physics = physics
    this.animator = new PourAnimator(engine.scene, this.sound)
    this.onChange = onChange
  }

  async init(): Promise<void> {
    // 1. Load dual-UV Cycles-AO-baked Chemistry Room GLB + apply crisp meter-scale PBR textures & artwork
    const roomGlb = await this.loader.load('/models/lab_room.glb')
    enhanceRoomMaterials(roomGlb.scene, this.engine.renderer)
    roomGlb.scene.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (!m.isMesh) return
      m.receiveShadow = true
      if (m.name !== 'LabRoom_CyclesBaked') {
        m.castShadow = true
      }
    })
    this.engine.scene.add(roomGlb.scene)

    // 2. Load Test Tube Rack, Bunsen Burner & Tripod GLBs
    const [rackModel, burnerModel, tripodModel] = await Promise.all([
      this.loader.cloneModel('/models/test_tube_rack.glb'),
      this.loader.cloneModel('/models/bunsen_burner.glb'),
      this.loader.cloneModel('/models/tripod_gauze.glb'),
    ])
    rackModel.position.copy(RACK_POS)
    rackModel.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    this.engine.scene.add(rackModel)

    burnerModel.position.copy(BURNER_POS)
    burnerModel.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    this.engine.scene.add(burnerModel)

    this.flame = createBunsenFlame()
    this.flame.group.position.set(BURNER_POS.x, BENCH_TOP_Y + 0.146, BURNER_POS.z)
    this.engine.scene.add(this.flame.group)

    this.tripodGroup = tripodModel
    this.tripodGroup.position.copy(BURNER_POS)
    this.tripodGroup.userData.isTripod = true
    this.tripodGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.userData.isTripod = true
      }
    })
    this.engine.scene.add(this.tripodGroup)

    // Invisible bench raycast target for placing held items cleanly on benchtop
    this.benchHitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.3, 1.15),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.benchHitPlane.rotation.x = -Math.PI / 2
    this.benchHitPlane.position.set(0, BENCH_TOP_Y + 0.001, 0)
    this.benchHitPlane.userData.isBench = true
    this.engine.scene.add(this.benchHitPlane)

    // Selection indicator ring
    const ringGeo = new THREE.RingGeometry(0.032, 0.044, 32)
    ringGeo.rotateX(-Math.PI / 2)
    this.selectRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    )
    this.selectRing.visible = false
    this.engine.scene.add(this.selectRing)

    // 3. Load all interactive glassware, reagent bottles, droppers, solid jars
    await Promise.all(INITIAL_PROPS.map((spec) => this.spawnProp(spec)))

    // Pre-fill Beaker A with 30 mL HCl 1M & Beaker B with 30 mL NaOH 1M?
    // Keep vessels clean on start, set camera to main bench preset
    this.engine.setCameraPose(CAMERA_PRESETS[0]!.pose, true)

    // Wire pointer & keyboard events
    const dom = this.engine.renderer.domElement
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('keydown', this.onKeyDown)

    this.emit()
  }

  private async spawnProp(spec: PropPlacementSpec): Promise<void> {
    const root = await this.loader.cloneModel(spec.modelUrl)
    root.position.set(...spec.position)
    root.userData.propId = spec.id

    const isVessel = spec.kind === 'beaker' || spec.kind === 'erlenmeyer' || spec.kind === 'test_tube'

    root.traverse((obj) => {
      obj.userData.propId = spec.id
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = !isVessel
      mesh.receiveShadow = true
      const m = mesh.material as THREE.MeshPhysicalMaterial
      if (isVessel && m) {
        m.transparent = true
        m.opacity = 0.18
        m.roughness = 0.05
        m.metalness = 0.08
        m.color.set(0xdff4ff)
        m.depthWrite = false
        m.side = THREE.FrontSide
      }
      // Tint reagent bottle liquid/contents if specified
      if (spec.tintHex && (mesh.name.includes('Body') || mesh.name.includes('SolidJar'))) {
        if (m.color) m.color.lerp(new THREE.Color(spec.tintHex), 0.35)
      }
    })

    // Add front readable formula label on reagent bottles / jars / droppers
    if (spec.kind === 'reagent_bottle' || spec.kind === 'solid_jar' || spec.kind === 'dropper_bottle') {
      const lbl = makeBottleLabelSprite(spec.speciesId ?? spec.label, spec.kind)
      lbl.position.set(0, spec.kind === 'solid_jar' ? 0.036 : 0.052, spec.radius + 0.002)
      lbl.userData.propId = spec.id
      root.add(lbl)
    }
    let visuals: VesselVisuals | null = null
    let mixture: Mixture | null = null
    if (isVessel) {
      visuals = new VesselVisuals(spec.kind)
      root.add(visuals.group)
      mixture = emptyMixture()
    }

    this.engine.scene.add(root)
    this.pickables.push(root)
    this.physics.registerCylinderProp(spec.id, root, spec.radius, spec.height, spec.mass)

    this.props.set(spec.id, {
      spec,
      root,
      visuals,
      mixture,
      onBurner: false,
      homePos: new THREE.Vector3(...spec.position),
    })
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownXY = { x: e.clientX, y: e.clientY }
  }

  private onPointerUp = (e: PointerEvent): void => {
    // Ignore orbit drags
    const dx = e.clientX - this.pointerDownXY.x
    const dy = e.clientY - this.pointerDownXY.y
    if (dx * dx + dy * dy > 36) return

    const rect = this.engine.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.engine.camera)

    // 1. Check interactive props first
    const hits = this.raycaster.intersectObjects(this.pickables, true)
    if (hits.length > 0) {
      const propId = this.findPropId(hits[0]!.object)
      if (propId) {
        this.handlePropClick(propId)
        return
      }
    }

    // 2. Check tripod (place held vessel on burner)
    if (this.heldId) {
      const tripodHits = this.raycaster.intersectObject(this.tripodGroup, true)
      if (tripodHits.length > 0) {
        const held = this.props.get(this.heldId)
        if (held && held.mixture) {
          this.placeOnBurner(held)
          return
        }
      }

      // 3. Check benchtop placement
      const benchHits = this.raycaster.intersectObject(this.benchHitPlane, false)
      if (benchHits.length > 0) {
        const pt = benchHits[0]!.point
        const held = this.props.get(this.heldId)
        if (held) {
          const clamped = new THREE.Vector3(
            THREE.MathUtils.clamp(pt.x, -1.05, 1.45),
            BENCH_TOP_Y,
            THREE.MathUtils.clamp(pt.z, 0.20, 0.52),
          )
          held.onBurner = false
          this.physics.setKinematicPose(held.spec.id, clamped)
          this.statusHint = `Đã đặt ${held.spec.label} lên bàn thí nghiệm.`
          this.heldId = null
          this.emit()
        }
      }
    }
  }

  private findPropId(obj: THREE.Object3D | null): string | null {
    let cur = obj
    while (cur) {
      if (typeof cur.userData?.propId === 'string') return cur.userData.propId
      cur = cur.parent
    }
    return null
  }

  private makeAnimHandle(p: LabPropState): AnimatedPropHandle {
    return {
      id: p.spec.id,
      root: p.root,
      homePos: p.homePos,
      height: p.spec.height,
      radius: p.spec.radius,
      setPose: (pos, quat) => this.physics.setKinematicPose(p.spec.id, pos, quat),
    }
  }

  private handlePropClick(propId: string): void {
    if (this.animator.isBusy) return
    const target = this.props.get(propId)
    if (!target) return

    // Clicking the same held prop puts it back to its home position
    if (this.heldId === propId) {
      target.onBurner = false
      this.physics.setKinematicPose(target.spec.id, target.homePos)
      this.sound.play('glassPut', 0.25)
      this.heldId = null
      this.selectedId = propId
      this.statusHint = `Đã trả ${target.spec.label} về vị trí cũ.`
      this.emit()
      return
    }

    // If holding something and clicking a vessel -> run realistic 3D pour / solid-drop / dropper animation!
    if (this.heldId && target.mixture) {
      const held = this.props.get(this.heldId)!
      this.applyInteraction(held, target)
      return
    }

    // Otherwise select & pick up this prop (return previously held reagent bottle to shelf first)
    if (this.heldId && this.heldId !== propId) {
      const prev = this.props.get(this.heldId)
      if (prev && !prev.mixture) {
        this.physics.setKinematicPose(prev.spec.id, prev.homePos)
      }
    }
    this.selectedId = propId
    this.heldId = propId
    target.onBurner = false
    const lifted = target.root.position.clone()
    lifted.y = Math.max(lifted.y, BENCH_TOP_Y) + 0.08
    this.physics.setKinematicPose(target.spec.id, lifted)
    this.sound.play('glassClink', 0.22)

    if (target.mixture) {
      this.statusHint = `Đang cầm ${target.spec.label} — Bấm bình khác để rót, bấm kiềng đèn Bunsen để đun, bấm mặt bàn để đặt, hoặc bấm [G] để thả vật lý.`
    } else {
      this.statusHint = `Đang cầm ${target.spec.label} — Bấm vào cốc/bình tam giác/ống nghiệm để đổ/thả vào.`
    }
    this.emit()
  }

  private applyInteraction(actor: LabPropState, target: LabPropState, onDone?: () => void): void {
    if (!target.mixture) return
    const cap = target.spec.capacityMl ?? 250
    const pourMl = target.spec.kind === 'test_tube' ? Math.min(10, this.pourVolumeMl) : this.pourVolumeMl
    const targetPos = target.root.position.clone()
    const targetTopY = targetPos.y + target.spec.height

    this.heldId = null
    this.selectedId = target.spec.id

    const finishReaction = (result: ReactionResult) => {
      target.mixture = result.mixtureAfter
      target.visuals?.syncFromMixture(target.mixture, cap)
      target.visuals?.triggerPhenomena(result.phenomena)
      if (result.phenomena.some((p) => p.type === 'gas')) this.sound.play('fizz', 0.45)
      else if (result.phenomena.some((p) => p.type === 'temperature' && p.deltaC > 12)) this.sound.play('sizzle', 0.45)
      this.pushLog(actor.spec.label, target.spec.label, result)
      this.statusHint = result.happened
        ? `Phản ứng xảy ra trong ${target.spec.label}: ${result.equations[0]?.text ?? ''}`
        : `Không xảy ra phản ứng trong ${target.spec.label} (${result.explanationVi})`
      this.emit()
    }

    // Case 1: Indicator dropper -> animated 3 drops falling into vessel
    if (actor.spec.kind === 'dropper_bottle' && actor.spec.indicator) {
      const ind = actor.spec.indicator
      this.statusHint = `Đang nhỏ ${actor.spec.label} vào ${target.spec.label}…`
      this.emit()
      this.animator.startDropper(
        this.makeAnimHandle(actor),
        targetPos,
        targetTopY,
        ind === 'litmus' ? '#7c3aed' : ind === 'universal' ? '#16a34a' : '#f8fafc',
        () => {
          if (!target.mixture) return
          target.mixture.indicator = ind
          target.visuals?.syncFromMixture(target.mixture, cap)
          const app = describe(target.mixture)
          this.statusHint = `Đã nhỏ ${actor.spec.label} vào ${target.spec.label} (pH ≈ ${app.pH?.toFixed(1) ?? '—'}).`
          this.emit()
        },
        onDone,
      )
      return
    }

    // Case 2: Liquid reagent bottle -> animated tilt & curved liquid stream pour
    if (actor.spec.kind === 'reagent_bottle' && actor.spec.speciesId) {
      const spId = actor.spec.speciesId
      const streamColor = actor.spec.tintHex ?? '#cfe8ff'
      this.statusHint = `Đang rót ${pourMl} mL ${actor.spec.label} vào ${target.spec.label}…`
      this.emit()
      this.animator.startLiquidPour(
        this.makeAnimHandle(actor),
        targetPos,
        targetTopY,
        streamColor,
        true,
        () => {
          if (!target.mixture) return
          const added = spId === 'H2O' ? makeWater(pourMl) : makeSolution(spId, actor.spec.concM ?? 1.0, pourMl)
          const result = mix(target.mixture, added, {
            heated: target.onBurner && this.burnerLit,
            temperatureC: target.mixture.temperatureC,
          })
          finishReaction(result)
        },
        onDone,
      )
      return
    }

    // Case 3: Solid jar -> animated tilt & falling metallic/powder granules
    if (actor.spec.kind === 'solid_jar' && actor.spec.speciesId) {
      const spId = actor.spec.speciesId
      const isMetal = ['Zn', 'Fe', 'Cu', 'Mg', 'Na'].includes(spId)
      this.statusHint = `Đang thả ${actor.spec.label} vào ${target.spec.label}…`
      this.emit()
      this.animator.startSolidDrop(
        this.makeAnimHandle(actor),
        targetPos,
        targetTopY,
        actor.spec.tintHex ?? '#94a3b8',
        isMetal,
        () => {
          if (!target.mixture) return
          const result = addSolid(target.mixture, spId, 0.5, {
            heated: target.onBurner && this.burnerLit,
            temperatureC: target.mixture.temperatureC,
          })
          finishReaction(result)
        },
        onDone,
      )
      return
    }

    // Case 4: Vessel -> Vessel pour (animated tilt & curved stream transferring 50% volume)
    if (actor.mixture && (actor.mixture.volumeL > 0 || Object.keys(actor.mixture.solids).length > 0)) {
      const app = describe(actor.mixture)
      this.statusHint = `Đang rót dung dịch từ ${actor.spec.label} sang ${target.spec.label}…`
      this.emit()
      this.animator.startLiquidPour(
        this.makeAnimHandle(actor),
        targetPos,
        targetTopY,
        app.colorHex,
        true,
        () => {
          if (!actor.mixture || !target.mixture) return
          const half = cloneMixture(actor.mixture)
          half.volumeL *= 0.5
          for (const k of Object.keys(half.solutes)) {
            half.solutes[k]! *= 0.5
            actor.mixture.solutes[k]! *= 0.5
          }
          for (const k of Object.keys(half.solids)) {
            half.solids[k]! *= 0.5
            actor.mixture.solids[k]! *= 0.5
          }
          actor.mixture.volumeL *= 0.5
          actor.visuals?.syncFromMixture(actor.mixture, actor.spec.capacityMl ?? 250)
          const result = mix(target.mixture, half, {
            heated: target.onBurner && this.burnerLit,
            temperatureC: target.mixture.temperatureC,
          })
          finishReaction(result)
        },
        onDone,
      )
    }
  }

  /** Chạy tự động một thí nghiệm mẫu Hóa 10 (có đầy đủ hoạt ảnh đổ rót / thả rắn / nhỏ giọt). */
  runDemoExperiment(demoId: string): void {
    const demo = DEMO_EXPERIMENTS.find((d) => d.id === demoId)
    if (!demo) return
    this.demoQueue = []
    this.animator.clear()
    this.heldId = null
    // Reset target vessel cleanly and bring camera to bench
    const target = this.props.get(demo.targetVesselId)
    if (target && target.mixture) {
      target.onBurner = false
      this.physics.setKinematicPose(target.spec.id, target.homePos)
      target.mixture = emptyMixture()
      target.visuals?.syncFromMixture(target.mixture, target.spec.capacityMl ?? 250)
    }
    this.engine.setCameraPose(CAMERA_PRESETS[0]!.pose)
    this.demoQueue = demo.steps.map((s) => ({ actorId: s.actorId, targetId: demo.targetVesselId }))
    this.statusHint = `Đang trình diễn thí nghiệm: ${demo.title} (${demo.subtitle})…`
    this.emit()
    this.pumpDemoQueue()
  }

  private pumpDemoQueue(): void {
    if (this.animator.isBusy || this.demoQueue.length === 0) return
    const next = this.demoQueue.shift()!
    const actor = this.props.get(next.actorId)
    const target = this.props.get(next.targetId)
    if (!actor || !target) return
    this.applyInteraction(actor, target, () => {
      if (this.demoQueue.length > 0) this.pumpDemoQueue()
    })
  }

  setPourVolumeMl(ml: number): void {
    this.pourVolumeMl = ml
    this.emit()
  }

  toggleMute(): void {
    this.sound.muted = !this.sound.muted
    this.emit()
  }

  private placeOnBurner(vessel: LabPropState): void {
    // Clear any previous vessel on burner
    for (const p of this.props.values()) {
      if (p.onBurner && p.spec.id !== vessel.spec.id) {
        p.onBurner = false
        this.physics.setKinematicPose(p.spec.id, p.homePos)
      }
    }
    vessel.onBurner = true
    this.physics.setKinematicPose(vessel.spec.id, new THREE.Vector3(BURNER_POS.x, TRIPOD_TOP_Y, BURNER_POS.z))
    this.heldId = null
    this.selectedId = vessel.spec.id
    this.statusHint = `Đã đặt ${vessel.spec.label} lên kiềng đèn Bunsen. ${this.burnerLit ? 'Đang đun nóng!' : 'Bật đèn Bunsen để đun nóng.'}`
    this.emit()
  }

  private pushLog(actorLabel: string, targetLabel: string, result: ReactionResult): void {
    const now = new Date()
    const timestamp = now.toTimeString().slice(0, 8)
    this.logs.unshift({
      id: this.logSeq++,
      timestamp,
      actorLabel,
      targetLabel,
      result,
    })
    if (this.logs.length > 25) this.logs.pop()
  }

  toggleBurner(): void {
    this.burnerLit = !this.burnerLit
    if (this.burnerLit) this.sound.play('burnerOn', 0.4)
    this.statusHint = this.burnerLit ? 'Đã bật đèn Bunsen — Đặt bình lên kiềng để đun nóng.' : 'Đã tắt đèn Bunsen.'
    this.emit()
  }

  /** Drop or knock the selected/held prop using live Rapier 3D rigid-body physics! */
  dropSelectedWithPhysics(): void {
    const id = this.heldId ?? this.selectedId ?? 'beaker_1'
    const prop = this.props.get(id)
    if (!prop) return
    prop.onBurner = false
    if (this.heldId === id) {
      this.heldId = null
      this.physics.releaseDynamic(id, new THREE.Vector3(0.08, -0.1, 0.05), new THREE.Vector3(0.008, 0.002, -0.006))
    } else {
      // Lift slightly or knock sideways so student immediately sees Rapier collision & tipping
      this.physics.knockProp(id, (Math.random() - 0.5) * 0.9, 0.45)
    }
    this.selectedId = id
    this.sound.play('glassClink', 0.4)
    this.statusHint = `Rapier 3D: Đã thả/đẩy vật lý ${prop.spec.label}! (Bấm "Đặt lại [R]" để dựng lại)`
    this.emit()
  }

  /** Clear contents of selected vessel */
  clearSelectedVessel(): void {
    if (!this.selectedId) return
    const prop = this.props.get(this.selectedId)
    if (!prop || !prop.mixture) return
    prop.mixture = emptyMixture()
    prop.visuals?.syncFromMixture(prop.mixture, prop.spec.capacityMl ?? 250)
    this.statusHint = `Đã rửa sạch ${prop.spec.label}.`
    this.emit()
  }

  resetAll(): void {
    this.demoQueue = []
    this.animator.clear()
    this.heldId = null
    this.selectedId = null
    this.burnerLit = false
    this.logs = []
    for (const p of this.props.values()) {
      p.onBurner = false
      this.physics.setKinematicPose(p.spec.id, p.homePos)
      if (p.mixture) {
        p.mixture = emptyMixture()
        p.visuals?.syncFromMixture(p.mixture, p.spec.capacityMl ?? 250)
      }
    }
    this.statusHint = 'Đã đặt lại toàn bộ bàn thí nghiệm về trạng thái ban đầu.'
    this.emit()
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (e.code === 'KeyG') this.dropSelectedWithPhysics()
    else if (e.code === 'KeyB') this.toggleBurner()
    else if (e.code === 'KeyR') this.resetAll()
    else if (e.code === 'Escape' && this.heldId) {
      const p = this.props.get(this.heldId)
      if (p) this.physics.setKinematicPose(p.spec.id, p.homePos)
      this.heldId = null
      this.emit()
    }
  }

  update(dt: number): void {
    this.elapsed += dt
    this.animator.update(dt)
    this.flame.update(this.elapsed, this.burnerLit)

    let needsEmit = false

    for (const prop of this.props.values()) {
      prop.visuals?.update(dt, this.elapsed)

      if (!prop.mixture) continue

      // Step analytical chemical kinetics
      if (prop.mixture.kinetic && Object.keys(prop.mixture.kinetic).length > 0) {
        const kRes = stepKinetics(prop.mixture, dt)
        if (kRes.events.length > 0) {
          prop.visuals?.syncFromMixture(prop.mixture, prop.spec.capacityMl ?? 250)
          needsEmit = true
        }
      }

      // Heating on Bunsen burner triggers analytical `heat()` in src/chem/
      if (prop.onBurner && this.burnerLit) {
        const prevT = prop.mixture.temperatureC
        const nextT = Math.min(220, prevT + dt * 28)
        prop.mixture.temperatureC = nextT
        // Check thermal reactions at key temperature thresholds (70°C, 120°C, 180°C)
        const crossed =
          (prevT < 70 && nextT >= 70) ||
          (prevT < 120 && nextT >= 120) ||
          (prevT < 180 && nextT >= 180)
        if (crossed && (prop.mixture.volumeL > 0 || Object.keys(prop.mixture.solids).length > 0)) {
          const r = heat(prop.mixture, nextT, { heated: true, temperatureC: nextT })
          if (r.happened) {
            prop.mixture = r.mixtureAfter
            prop.visuals?.syncFromMixture(prop.mixture, prop.spec.capacityMl ?? 250)
            prop.visuals?.triggerPhenomena(r.phenomena)
            this.pushLog('Đèn Bunsen (t°)', prop.spec.label, r)
            needsEmit = true
          }
        }
        if (Math.floor(prevT / 5) !== Math.floor(nextT / 5)) needsEmit = true
      } else if (prop.mixture.temperatureC > 25.2) {
        prop.mixture.temperatureC = Math.max(25, prop.mixture.temperatureC - dt * 6)
      }
    }

    // Update selection ring position
    const activeId = this.heldId ?? this.selectedId
    const active = activeId ? this.props.get(activeId) : null
    if (active) {
      this.selectRing.visible = true
      this.selectRing.position.set(active.root.position.x, active.root.position.y + 0.003, active.root.position.z)
      const s = 1 + Math.sin(this.elapsed * 5) * 0.08
      this.selectRing.scale.set(s, s, s)
    } else {
      this.selectRing.visible = false
    }

    if (needsEmit) this.emit()
  }

  private emit(): void {
    const sel = this.selectedId ? this.props.get(this.selectedId) : null
    const held = this.heldId ? this.props.get(this.heldId) : null

    let selectedProp: LabSnapshot['selectedProp'] = null
    if (sel) {
      const m = sel.mixture
      const app = m ? describe(m) : null
      selectedProp = {
        id: sel.spec.id,
        label: sel.spec.label,
        kind: sel.spec.kind,
        isVessel: !!m,
        isDynamic: this.physics.isDynamic(sel.spec.id),
        onBurner: sel.onBurner,
        volumeMl: m ? Math.round(m.volumeL * 1000) : 0,
        tempC: m ? Math.round(m.temperatureC) : 25,
        pH: app?.pH,
        colorHex: app?.colorHex,
        solutes: m
          ? Object.entries(m.solutes)
              .filter(([, mol]) => mol > 1e-6)
              .map(([id, mol]) => ({ id, nameVi: speciesNameVi(id), mol }))
          : [],
        solids: m
          ? Object.entries(m.solids)
              .filter(([, mol]) => mol > 1e-6)
              .map(([id, mol]) => ({ id, nameVi: speciesNameVi(id), mol }))
          : [],
        indicator: m?.indicator,
      }
    }

    this.onChange({
      selectedId: this.selectedId,
      heldId: this.heldId,
      burnerLit: this.burnerLit,
      pourVolumeMl: this.pourVolumeMl,
      muted: this.sound.muted,
      animating: this.animator.isBusy,
      selectedProp,
      heldLabel: held?.spec.label ?? null,
      logs: [...this.logs],
      statusHint: this.statusHint,
    })
  }

  dispose(): void {
    const dom = this.engine.renderer.domElement
    dom.removeEventListener('pointerdown', this.onPointerDown)
    dom.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('keydown', this.onKeyDown)
  }
}
