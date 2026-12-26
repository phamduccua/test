import * as THREE from 'three/webgpu'
import { SPECIMENS, type SpecimenId } from '../../bio/index'
import type { AssetLoader } from '../../engine/assetLoader'
import { LAYOUT } from '../data/layout'
import { ease, Timeline } from '../interaction/Timeline'
import type { LabMaterials } from '../props/labMaterials'
import { dressModel } from '../props/PropView'
import { makeCanvas } from '../room/textures/canvas'
import { MicroscopeSession } from './MicroscopeSession'
import { ScopeMotion } from './ScopeMotion'

const TOP_Y = LAYOUT.table.topY
/** Mặt bàn kính và trục quang theo hệ của kính hiển vi (xem build_microscope trong labkit.py). */
const STAGE_Y = 0.1467
const OPTICAL_AXIS_Z = 0.02
/** Mẫu vật nằm lệch tâm lam kính. */
const SPECIMEN_X = 0.008
const TRAY_FLOOR_Y = 0.0042
const TRAY_CELL_X = 0.0455
const MOVE_S = 0.7
const UM = 1e-6

/** Cụm chuyển động của kính bàn Sinh học: một mesh trong microscope.glb. */
interface ScopePart {
  instances: THREE.InstancedMesh
  /** Vị trí nghỉ của mesh trong hệ của kính. */
  rest: THREE.Matrix4
  /** Tính chuyển động hiện tại trong hệ riêng của mesh. */
  pose(out: THREE.Matrix4): void
}

export type BioHit = { type: 'slide'; id: SpecimenId } | { type: 'microscope' }

/** Bàn Sinh học: kính hiển vi, khay sáu tiêu bản và việc đặt tiêu bản lên bàn kính. */
export class BioStation {
  readonly group = new THREE.Group()
  readonly session = new MicroscopeSession()
  private readonly assets: AssetLoader
  private readonly materials: LabMaterials
  private readonly timeline = new Timeline()
  private readonly slides = new Map<SpecimenId, { root: THREE.Object3D; home: THREE.Vector3 }>()
  private readonly motion = new ScopeMotion(this.session)
  private readonly parts: ScopePart[] = []
  private readonly bioIndex = LAYOUT.microscopes.findIndex((m) => m.bio)
  /** Tiêu bản đang trong tay người dùng, không theo bàn kính. */
  private carried: SpecimenId | null = null
  /** Chỗ của lam kính trên bàn kính; đi theo ốc chỉnh và núm dời lam. */
  readonly stage: THREE.Vector3
  private scope!: THREE.Mesh
  private readonly pickables: THREE.Object3D[] = []

  constructor(assets: AssetLoader, materials: LabMaterials) {
    this.assets = assets
    this.materials = materials
    const scope = LAYOUT.microscopes[this.bioIndex]
    if (!scope) throw new Error('layout.json thiếu kính hiển vi của bàn Sinh học')
    this.stage = new THREE.Vector3(scope.x - SPECIMEN_X, TOP_Y + STAGE_Y, scope.z + OPTICAL_AXIS_Z)
  }

  async load(): Promise<void> {
    const [microscope, slide, tray] = await Promise.all(['microscope', 'slide', 'slide_tray'].map((n) => this.assets.model(`/models/${n}.glb`)))
    this.addMicroscopes(microscope!)
    const { x, z, pitch, rows } = LAYOUT.slideTray
    for (let r = 0; r < rows; r++) {
      const t = dressModel(tray!, this.materials)
      t.position.set(x, TOP_Y, z + r * pitch)
      this.group.add(t)
    }
    const numbers = this.numberLabels()
    SPECIMENS.forEach((s, i) => {
      const root = dressModel(slide!, this.materials, this.materials.contents(s.tintHex, false))
      const home = new THREE.Vector3(x + (i % 2 ? 1 : -1) * TRAY_CELL_X, TOP_Y + TRAY_FLOOR_Y, z + Math.floor(i / 2) * pitch)
      root.position.copy(home)
      root.userData.bioHit = { type: 'slide', id: s.id } satisfies BioHit
      root.add(numbers[i]!)
      this.group.add(root)
      this.pickables.push(root)
      this.slides.set(s.id, { root, home })
    })
  }

  /** Bốn kính hiển vi của phòng là các bản instance của cùng một GLB; chỉ kính bàn Sinh học có cụm chuyển động. */
  private addMicroscopes(model: THREE.Group): void {
    model.updateMatrixWorld(true)
    const places = LAYOUT.microscopes
    const matrix = new THREE.Matrix4()
    const poses: Partial<Record<string, ScopePart['pose']>> = {
      Microscope_Stage: (m) => void m.makeTranslation(0, this.motion.stageLift, 0),
      Microscope_Holder: (m) => void m.makeTranslation(this.motion.slide.x * UM, this.motion.stageLift, this.motion.slide.z * UM),
      Microscope_SlideX: (m) => void m.makeRotationY(this.motion.slideKnobs.x).setPosition(0, this.motion.stageLift, 0),
      Microscope_SlideZ: (m) => void m.makeRotationY(this.motion.slideKnobs.z).setPosition(0, this.motion.stageLift, 0),
      Microscope_Turret: (m) => void m.makeRotationY(this.motion.turret),
      Microscope_Coarse: (m) => void m.makeRotationX(this.motion.coarse),
      Microscope_Fine: (m) => void m.makeRotationX(this.motion.fine),
    }
    for (const name of Object.keys(poses)) if (!model.getObjectByName(name)) throw new Error(`microscope.glb thiếu cụm ${name}: chạy lại npm run assets -- props`)
    model.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      const instances = new THREE.InstancedMesh(mesh.geometry, mesh.material, places.length)
      places.forEach((p, i) => {
        matrix.makeRotationY(p.turn).setPosition(p.x, TOP_Y, p.z)
        instances.setMatrixAt(i, matrix.multiply(mesh.matrixWorld))
      })
      instances.castShadow = instances.receiveShadow = true
      instances.computeBoundingSphere()
      this.group.add(instances)
      // Cụm nhiều vật liệu được GLTFLoader tách thành các mesh con của nút mang tên cụm
      const pose = poses[mesh.name] ?? poses[mesh.parent?.name ?? '']
      if (pose) this.parts.push({ instances, rest: mesh.matrixWorld.clone(), pose })
    })
    this.poseScope()
    const bio = places[this.bioIndex]!
    const target = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.41, 0.24), new THREE.MeshBasicMaterial({ visible: false }))
    target.position.set(bio.x, TOP_Y + 0.205, bio.z)
    target.userData.bioHit = { type: 'microscope' } satisfies BioHit
    this.scope = target
    this.group.add(target)
    this.pickables.push(target)
  }

  /** Đưa mâm vật kính, hai ốc, bàn kính và lam kính trên đó về đúng tư thế hiện tại. */
  private poseScope(): void {
    const { x, z, turn } = LAYOUT.microscopes[this.bioIndex]!
    const place = new THREE.Matrix4().makeRotationY(turn).setPosition(x, TOP_Y, z)
    const matrix = new THREE.Matrix4()
    const moved = new THREE.Matrix4()
    for (const { instances, rest, pose } of this.parts) {
      pose(moved)
      instances.setMatrixAt(this.bioIndex, matrix.multiplyMatrices(place, rest).multiply(moved))
      instances.instanceMatrix.needsUpdate = true
    }
    const { slide, stageLift } = this.motion
    this.stage.set(slide.x * UM - SPECIMEN_X, STAGE_Y + stageLift, OPTICAL_AXIS_Z + slide.z * UM).applyMatrix4(place)
    const mounted = this.session.specimen?.id
    if (mounted && mounted !== this.carried && !this.timeline.busy) this.slides.get(mounted)?.root.position.copy(this.stage)
  }

  private numberLabels(): THREE.Mesh[] {
    const size = 96
    const canvas = makeCanvas(size * SPECIMENS.length, size, (g) => {
      g.fillStyle = '#fbf9f4'
      g.fillRect(0, 0, size * SPECIMENS.length, size)
      g.fillStyle = '#1f5b3f'
      g.font = '700 70px "Segoe UI", system-ui, sans-serif'
      g.textAlign = 'center'
      SPECIMENS.forEach((_, i) => g.fillText(String(i + 1), size * (i + 0.5), 73))
    })
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.8 })
    return SPECIMENS.map((_, i) => {
      const geometry = new THREE.PlaneGeometry(0.0155, 0.0155).rotateX(-Math.PI / 2)
      const uv = geometry.getAttribute('uv')
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / SPECIMENS.length)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(-0.028, 0.0013, 0)
      return mesh
    })
  }

  pick(ray: THREE.Raycaster): { hit: BioHit; distance: number } | null {
    const first = ray.intersectObjects(this.pickables, true)[0]
    if (!first) return null
    for (let o: THREE.Object3D | null = first.object; o; o = o.parent) {
      if (o.userData.bioHit) return { hit: o.userData.bioHit as BioHit, distance: first.distance }
    }
    return null
  }

  /** Cất tiêu bản đang quan sát về khay rồi đặt tiêu bản mới lên bàn kính. */
  mount(id: SpecimenId | null): void {
    const current = this.session.specimen?.id ?? null
    if (current === id) return
    this.timeline.cancel()
    for (const [key, s] of this.slides) if (key !== id) s.root.position.copy(key === current ? this.stage : s.home)
    this.session.load(id)
    const steps = []
    if (current) steps.push(this.slideStep(current, () => this.slides.get(current)!.home))
    if (id) steps.push(this.slideStep(id, () => this.stage))
    if (steps.length > 0) this.timeline.play(steps, () => undefined, () => undefined)
  }

  /** Cầm một tiêu bản đi theo tay. */
  carry(id: SpecimenId, at: THREE.Vector3): void {
    this.timeline.cancel()
    this.carried = id
    this.slides.get(id)!.root.position.copy(at)
  }

  isOverStage(ray: THREE.Raycaster): boolean {
    return ray.intersectObject(this.scope).length > 0
  }

  /** Thả tiêu bản đang cầm: lên bàn kính, hoặc trả về khay. */
  release(id: SpecimenId, onStage: boolean): void {
    this.carried = null
    this.timeline.cancel()
    if (onStage && this.session.specimen?.id !== id) return this.mount(id)
    if (!onStage && this.session.specimen?.id === id) this.session.load(null)
    const { home } = this.slides.get(id)!
    this.timeline.play([this.slideStep(id, () => (onStage ? this.stage : home))], () => undefined, () => undefined)
  }

  private slideStep(id: SpecimenId, to: () => THREE.Vector3) {
    const { root } = this.slides.get(id)!
    const from = new THREE.Vector3()
    return {
      seconds: MOVE_S,
      start: () => void from.copy(root.position),
      run: (k: number) => {
        root.position.lerpVectors(from, to(), ease(k))
        root.position.y += Math.sin(ease(k) * Math.PI) * 0.03
      },
    }
  }

  /** `scene`: cần vẽ lại cảnh 3D; `view`: cần vẽ lại hình trong thị kính. */
  update(dt: number): { scene: boolean; view: boolean } {
    const sliding = this.timeline.update(dt)
    const turning = this.motion.update(dt, this.session)
    if (turning) this.poseScope()
    return { scene: sliding || turning, view: this.session.update(dt) }
  }

  reset(): void {
    this.carried = null
    this.timeline.cancel()
    this.session.load(null)
    for (const s of this.slides.values()) s.root.position.copy(s.home)
  }
}
