import * as THREE from 'three/webgpu'
import { addSolid, describe, makeSolution, makeWater, mix, speciesNameVi, step as stepKinetics, type Mixture, type ReactionResult } from '../chem/index'
import type { AssetLoader } from '../engine/assetLoader'
import type { CameraPose } from '../engine/CameraRig'
import type { LabEngine } from '../engine/LabEngine'
import type { PhysicsWorld, SurfaceHit } from '../physics/PhysicsWorld'
import { burnerStationShapes, rackShapes, shapesFor } from '../physics/propShapes'
import { LabSoundFx, type LabSoundName } from './audio/LabSoundFx'
import type { SpecimenId } from '../bio/index'
import { BioStation, type BioHit } from './bio/BioStation'
import {
  BURNER_MOUTH_Y, BURNER_POSITION, GAUZE_BOTTOM_Y, INITIAL_PROPS, isVessel, KINDS, RACK_HOLES, RACK_POSITION, TILE_POSITION, TRIPOD_TOP_Y, type PropKind, type VesselKind,
} from './data/catalog'
import { DEMO_EXPERIMENTS, type DemoExperiment } from './data/demos'
import { BENCH, LAYOUT } from './data/layout'
import { cool, decant, emptyMixture, heatOnBurner, isEmpty } from './experiment/mixtures'
import { outflow } from './experiment/pouring'
import { FILM_M } from './experiment/puddleShape'
import { FreePour } from './interaction/FreePour'
import { HandActions } from './interaction/HandActions'
import { HandPour, isPourable } from './interaction/HandPour'
import { LandingTracer, type Landing } from './interaction/Landing'
import { Placement, RACK_TOP, type Aim } from './interaction/Placement'
import { PointerInput } from './interaction/PointerInput'
import { Timeline, type Step } from './interaction/Timeline'
import { BunsenFlame } from './props/BunsenFlame'
import { ContactShadows } from './props/ContactShadows'
import { DropGuide, type GuideMark } from './props/DropGuide'
import { LabMaterials } from './props/labMaterials'
import { buildProps, dressModel, heightOf, type Pose, type PropView } from './props/PropView'
import { Puddles, type Puddle } from './props/Puddles'
import { brimMl, brimY, radiusAt } from './props/vesselGeometry'
import { Room } from './room/Room'
import type { Stool } from './room/Stools'

export interface ReactionLogEntry {
  id: number
  time: string
  actor: string
  target: string
  result: ReactionResult
}

export interface LabSnapshot {
  burnerLit: boolean
  pourMl: number
  muted: boolean
  busy: boolean
  heldLabel: string | null
  /** Đang chọn thứ rót được: hiện phần chỉnh lượng rót. */
  canPour: boolean
  seated: boolean
  hint: string
  demo: { title: string; equation: string; step: number; steps: number; observe: string } | null
  selected: {
    label: string
    isVessel: boolean
    volumeMl: number
    capacityMl: number
    temperatureC: number
    pH?: number
    colorHex: string
    indicator?: string
    contents: { name: string; nameVi: string; mmol: number; solid: boolean }[]
  } | null
  log: ReactionLogEntry[]
}

export interface LabEvents {
  onChange(snapshot: LabSnapshot): void
  onHover(label: string | null, x: number, y: number): void
  onOpenMicroscope(): void
  /** Hình trong thị kính cần vẽ lại. */
  onMicroscopeChanged(): void
  /** Mẫu dưới kính vừa chuyển động thêm một khung hình. */
  onMicroscopeFrame(): void
}

interface Item extends PropView {
  mixture: Mixture | null
  onBurner: boolean
  /** Bình đang bị nút này đậy. */
  plugs: Item | null
  /** Chỗ ban đầu, dùng khi "Đặt lại". */
  origin: Pose
  /** Bình đang đổ: lượng (mL) đã qua miệng nhưng chưa tính vào vũng. */
  leaking: number
}

type Target = Item | 'burner' | 'sink'

/** Vật đang được kéo bằng chuột. */
interface Drag {
  item: Item
  /** Điểm tay đang hướng tới. */
  goal: THREE.Vector3
  /** Chỗ tay đang đưa tới lúc này khi bình đứng thẳng; đi mượt theo `goal`. */
  base: THREE.Vector3
  /** Cổ tay, chỉ có ở thứ rót được. */
  hand: HandPour | null
}

/** Một lần chất lỏng chảy từ nơi này sang nơi kia, gom lại để ghi nhật ký một lần khi dòng dứt. */
interface Transfer {
  from: string
  to: string
  intoPuddle: boolean
  before: Mixture
  whole: Mixture
  idleS: number
}

const LOG_LIMIT = 25
const UI_INTERVAL_S = 0.2
/** Bình không ai cầm mà nghiêng dưới mức này (rad) thì coi như đang đứng. */
const STANDING_TILT = 0.1
const LEAK_FLUSH_ML = 0.4
/** Dòng chảy dứt chừng này giây thì coi như rót xong. */
const TRANSFER_DONE_S = 0.8
/** Vệt vừa rót hoà với chừng này phần chất lỏng cũ ngay chỗ rơi. */
const LOCAL_SHARE = 0.6
/** Tràn từ mặt này xuống mặt khác nhiều nhất chừng này lần (lót sứ → bàn → sàn). */
const MAX_FALLS = 4
/** Khăn thấm: bề ngang quệt (m), nửa bề rộng khăn và phần tự hút khi để yên (mL/s). */
const CLOTH = { width: 0.05, half: 0.045, soakMlS: 3 }
const PLUG_DEPTH: Partial<Record<PropKind, number>> = { stopper: 0.012, stopper_small: 0.011 }
const PLUG_FITS: Partial<Record<PropKind, PropKind>> = { stopper: 'erlenmeyer', stopper_small: 'test_tube' }
const TUBE_POUR_LIMIT_ML = 10
export const POUR_RANGE_ML = { min: 0.5, max: 250 }
/** Các vật được nhấc lên khi chọn; lọ chất rắn và lọ nhỏ giọt vẫn đứng yên, chỉ dùng thìa / ống hút. */
const LIFTED = new Set<PropKind>(['beaker', 'erlenmeyer', 'test_tube', 'reagent_bottle', 'wash_bottle', 'cloth'])
const LIFT_M = 0.05
const CARRY_HEIGHT = 0.05
/** Ống nghiệm phải nhấc cao hơn giá để không xuyên qua giá khi dời lỗ. */
const TUBE_CARRY_HEIGHT = 0.12
const HOLE_MARK = 0.018
/** Bóng dưới chân đồ thủy tinh trong, so với vật đặc. */
const GLASS_SHADOW = 0.3
const BURNER_REACH = 0.045
/** Mét mỗi giây khi kéo vật ra sát mép màn hình. */
const EDGE_PAN_SPEED = 0.45
/** Khi soi kính: nhìn vào khoảng giữa bàn kính và mâm vật kính, từ phía trước hơi chếch phải để thấy ốc. */
const SCOPE_AIM = new THREE.Vector3(0, 0.04, -0.03)
const SCOPE_EYE = new THREE.Vector3(0.4, 0.14, 0.5)
/** Bảng che gần hết màn hình (điện thoại) thì không cần dời kính sang bên. */
const MIN_CLEAR = 0.15
/** Bấm lệch chừng này (radian, khoảng 12 điểm ảnh) khỏi vật mảnh như ống nghiệm, đũa vẫn tính là trúng. */
const PICK_SLACK = 0.014
/** Lượng nước tráng mỗi lần, so với dung tích bình. */
const RINSE_SHARE = 0.2
const SINK = new THREE.Vector3(BENCH.x + LAYOUT.mainSink.x, BENCH.topY, BENCH.z + LAYOUT.mainSink.z)
/** Đầu vòi nước (xem faucet() trong tools/blender/build_room.py). */
const TAP = new THREE.Vector3(SINK.x, BENCH.topY + 0.14, SINK.z - LAYOUT.mainSink.d / 2 + 0.115)
const isCarried = (item: PropView): boolean => !KINDS[item.spec.kind].loose
const CARRY_RATE = 16
const SUN_SHADOW_INTERVAL_S = 0.25
const STAND_EYE_Y = 1.62

const mlText = (ml: number): string => String(Math.round(ml * 10) / 10).replace('.', ',')

/** Điều phối phòng thí nghiệm: nối thao tác của người dùng, chuyển động tay, vật lý và bộ máy hoá học. */
export class LabScene {
  readonly bio: BioStation
  private readonly engine: LabEngine
  private readonly assets: AssetLoader
  private readonly physics: PhysicsWorld
  private readonly events: LabEvents
  private readonly materials: LabMaterials
  private readonly sound = new LabSoundFx()
  private readonly hands: HandActions
  private readonly timeline = new Timeline()
  private readonly flame = new BunsenFlame(GAUZE_BOTTOM_Y - BURNER_MOUTH_Y)
  private readonly room: Room
  private readonly items = new Map<string, Item>()
  private readonly burner = new THREE.Group()
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private readonly tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0))
  private readonly placement: Placement
  private readonly dragPlane = new THREE.Plane()
  private readonly point = new THREE.Vector3()
  private readonly marker: THREE.Mesh
  private shadows!: ContactShadows
  private input: PointerInput | null = null

  private selected: Item | null = null
  private held: Item | null = null
  private drag: Drag | null = null
  private stoolDrag: { stool: Stool; offset: THREE.Vector3 } | null = null
  private seated = false
  /** Góc nhìn trước khi cúi vào kính hiển vi, để trả lại khi đóng bảng. */
  private beforeScope: { pose: CameraPose; seated: boolean } | null = null
  /** Chỗ con trỏ đang nhắm khi có vật trên tay, và bình (hoặc đèn) sẽ nhận vật đó. */
  private aim: Aim | null = null
  private over: Target | null = null
  /** Lý do không dùng được lên `over`; null là được. */
  private refused: string | null = null
  private slideDrag: { id: SpecimenId; onStage: boolean } | null = null
  private readonly guide = new DropGuide()
  private readonly puddles: Puddles
  private readonly tracer: LandingTracer<Item>
  private readonly free: FreePour<Item>
  private readonly transfers = new Map<string, Transfer>()
  private cloth: { material: THREE.MeshPhysicalNodeMaterial; clean: THREE.Color; soiled: boolean } | null = null
  private burnerLit = false
  private pourMl = 25
  private hint = 'Bấm một chai hóa chất rồi bấm cốc để rót, hoặc mở "Thí nghiệm mẫu".'
  private log: ReactionLogEntry[] = []
  private logId = 1
  private demo: { spec: DemoExperiment; step: number; waitS: number } | null = null
  /** Bóng nắng phủ cả phòng, đắt gấp nhiều lần bóng đèn bàn, nên khi có vật chuyển động chỉ vẽ lại vài lần mỗi giây. */
  private sunShadowStale = false
  private sunShadowAge = 0
  private uiDirty = true
  private uiClock = 0

  constructor(engine: LabEngine, assets: AssetLoader, physics: PhysicsWorld, events: LabEvents) {
    this.engine = engine
    this.assets = assets
    this.physics = physics
    this.events = events
    this.materials = new LabMaterials(engine.quality.refraction)
    this.hands = new HandActions(physics, this.sound, this.materials)
    this.room = new Room(engine, assets, physics)
    this.bio = new BioStation(assets, this.materials)
    this.placement = new Placement(physics, () => this.items.values())
    this.puddles = new Puddles(physics, this.materials.reflection)
    this.tracer = new LandingTracer(physics, () => this.items.values(), (v) => this.isPlugged(v))
    this.free = new FreePour(this.hands.stream, this.sound, this.tracer, {
      volumeMl: (v) => (v.mixture ? v.mixture.volumeL * 1000 : Infinity),
      colorHex: (v) => this.liquidColor(v),
      draw: (v, ml) => this.draw(v, ml),
      receive: (from, landing, portion, at) => this.receive(from, landing, portion, at),
    })
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicNodeMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthWrite: false }),
    )
    this.marker.visible = false
    this.marker.raycast = () => undefined
  }

  async load(): Promise<void> {
    const { scene, renderer } = this.engine
    const anisotropy = Math.min(8, renderer.getMaxAnisotropy())
    const [, views, rack, bunsen, tripod, tile] = await Promise.all([
      this.room.load(),
      buildProps(INITIAL_PROPS, this.assets, this.materials, anisotropy),
      this.assets.model('/models/test_tube_rack.glb'),
      this.assets.model('/models/bunsen_burner.glb'),
      this.assets.model('/models/tripod_gauze.glb'),
      this.assets.model('/models/white_tile.glb'),
      this.bio.load(),
    ])
    this.room.captureEnvironment()

    const rackModel = dressModel(rack, this.materials)
    rackModel.position.set(...RACK_POSITION)
    const tileModel = dressModel(tile, this.materials)
    tileModel.position.set(...TILE_POSITION)
    const { w, d, h } = LAYOUT.whiteTile
    this.physics.addStaticShapes(TILE_POSITION, [{ type: 'box', half: [w / 2, h / 2, d / 2], at: [0, h / 2, 0] }])
    this.burner.position.set(...BURNER_POSITION)
    this.flame.group.position.y = BURNER_MOUTH_Y - BENCH.topY
    this.burner.add(dressModel(bunsen, this.materials), dressModel(tripod, this.materials), this.flame.group)
    this.physics.addStaticShapes(RACK_POSITION, rackShapes())
    this.physics.addStaticShapes(BURNER_POSITION, burnerStationShapes())
    scene.add(rackModel, tileModel, this.burner, this.bio.group, this.hands.group, this.marker, this.guide.group, this.puddles.group)

    for (const view of views) {
      const { kind, id } = view.spec
      const { massKg, friction, restitution } = KINDS[kind]
      scene.add(view.root)
      this.physics.register(id, view.root, { shapes: shapesFor(kind), massKg, friction, restitution })
      this.items.set(id, { ...view, mixture: isVessel(kind) ? emptyMixture() : null, onBurner: false, plugs: null, origin: view.home, leaking: 0 })
    }
    this.items.get('cloth')!.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshPhysicalNodeMaterial | undefined
      if (m) this.cloth = { material: m, clean: m.color.clone(), soiled: false }
    })
    this.shadows = new ContactShadows(
      [
        ...views.map((v) => ({ id: v.spec.id, root: v.root, radius: KINDS[v.spec.kind].radius, height: KINDS[v.spec.kind].height, density: isVessel(v.spec.kind) || v.spec.kind === 'glass_rod' ? GLASS_SHADOW : 1 })),
        ...this.room.stools.casters,
      ],
      this.physics,
    )
    scene.add(this.shadows.mesh)
    this.anchorTubes()
    this.physics.step(1 / 60) // dựng cấu trúc truy vấn trước lần bắn tia đầu tiên
    this.shadows.update()
    this.input = new PointerInput(renderer.domElement, this.engine.camera, {
      onGrab: (ray) => this.grab(ray),
      onDrag: (ray) => this.dragTo(ray),
      onDrop: () => this.drop(),
      onTilt: (px) => this.tiltBy((hand, ml) => hand.steer(px * this.screenSide(), ml)),
      onTiltEnd: () => this.drag?.hand?.relax(),
      onTiltWheel: (px) => this.tiltBy((hand, ml, side) => hand.scroll(px, side, ml)),
      onClick: (ray) => this.click(ray),
      onHover: (ray, x, y) => this.hover(ray, x, y),
    })
    window.addEventListener('keydown', this.onKey)
  }

  // ---------------------------------------------------------------- vòng lặp

  /** Trả về true khi còn gì đó chuyển động cần vẽ. */
  update(dt: number): boolean {
    const edge = this.input?.edge ?? 0
    if (this.input && edge !== 0) {
      this.engine.rig.slide(edge * EDGE_PAN_SPEED * dt)
      this.engine.camera.updateMatrixWorld()
      this.input.redrag()
    }
    const carrying = this.carry(dt) || edge !== 0
    const acting = this.timeline.update(dt) || carrying
    const moving = this.physics.step(dt)
    if (moving) this.room.stools.sync()
    let visual = false
    for (const item of this.items.values()) {
      if (item.mixture) {
        this.advanceChemistry(item, dt)
        if (this.leak(item, dt)) visual = true
      }
      if (item.plugs) this.followVessel(item)
      if (item.visuals?.update(dt, item.root.quaternion)) visual = true
    }
    if (this.puddles.update(dt)) visual = true
    if (this.advanceTransfers(dt)) visual = true
    this.advanceDemo(dt)
    const bio = this.bio.update(dt)
    if (bio.view) this.events.onMicroscopeFrame()

    if (acting || moving || bio.scene) {
      this.shadows.update()
      this.room.refreshLampShadow()
      this.sunShadowStale = true
      this.sunShadowAge += dt
      if (this.sunShadowAge > SUN_SHADOW_INTERVAL_S) {
        this.sunShadowAge = 0
        this.room.refreshShadows()
      }
    } else if (this.sunShadowStale) {
      this.sunShadowStale = false
      this.room.refreshShadows()
    }
    this.placeMarker()
    this.guide.show(this.guideMarks())
    this.uiClock += dt
    if (this.uiDirty && this.uiClock >= UI_INTERVAL_S) this.emit()
    return acting || moving || this.sunShadowStale || visual || bio.scene || this.burnerLit
  }

  private advanceChemistry(item: Item, dt: number): void {
    const before = item.mixture!
    let m = before
    if (m.kinetic || (m.solutes.H2O2 ?? 0) > 1e-9) m = stepKinetics(m, dt).mixture
    if (item.onBurner && this.burnerLit) {
      const r = heatOnBurner(m, dt)
      m = r.mixture
      if (r.reaction) this.report('Đun nóng', item.spec.label, r.reaction)
    } else m = cool(m, dt)
    if (m === before) return
    item.mixture = m
    item.visuals!.sync(m)
    if (item === this.selected) this.uiDirty = true
  }

  /** Bình bị đổ: chảy qua mép thấp nhất theo đúng góc nghiêng, thành vũng ngay bên dưới. */
  private leak(item: Item, dt: number): boolean {
    const m = item.mixture!
    if (m.volumeL <= 1e-7 || !this.physics.isFree(item.spec.id)) return false
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(item.root.quaternion)
    const tilt = Math.acos(THREE.MathUtils.clamp(axis.y, -1, 1))
    if (tilt < STANDING_TILT || this.isPlugged(item)) return false
    const kind = item.spec.kind as VesselKind
    const have = m.volumeL * 1000 - item.leaking
    const out = Math.min(have, outflow(kind, have, tilt, dt))
    item.leaking += out
    if (item.leaking <= 0) return false
    if (out > 0 && item.leaking < LEAK_FLUSH_ML) return true
    const low = new THREE.Vector3(0, -1, 0).addScaledVector(axis, axis.y).normalize()
    const lip = item.root.position.clone().addScaledVector(axis, brimY(kind)).addScaledVector(low, radiusAt(kind, brimY(kind)))
    lip.y += 0.01
    const portion = this.draw(item, item.leaking)
    item.leaking = 0
    this.receive(item, this.tracer.settle(lip, new THREE.Vector3(0, 1, 0)), portion, lip)
    return true
  }

  private followVessel(plug: Item): void {
    const vessel = plug.plugs!
    const up = new THREE.Vector3(0, heightOf(vessel) - PLUG_DEPTH[plug.spec.kind]!, 0).applyQuaternion(vessel.root.quaternion)
    this.physics.hold(plug.spec.id, up.add(vessel.root.position), vessel.root.quaternion)
  }

  private placeMarker(): void {
    const item = this.held ?? this.selected
    this.marker.visible = item !== null && !this.timeline.busy && !this.drag
    if (!item || !this.marker.visible) return
    const r = KINDS[item.spec.kind].radius * 1.35
    this.marker.scale.set(r, 1, r)
    this.marker.position.copy(item.root.position)
    this.marker.position.y += 0.0015
  }

  // ---------------------------------------------------------------- con trỏ

  private pick(ray: THREE.Raycaster, except?: Item): { item: Item | null; bio: BioHit | null; burner: boolean; distance: number } {
    const roots = [...this.items.values()].filter((i) => i !== except).map((i) => i.root)
    const first = ray.intersectObjects([...roots, this.burner], true)[0]
    const bio = this.bio.pick(ray)
    const distance = Math.min(first?.distance ?? Infinity, bio?.distance ?? Infinity)
    if (distance === Infinity) {
      const near = this.pickNear(ray, except)
      if (near) return { item: near.item, bio: null, burner: false, distance: near.distance }
    }
    if (bio && bio.distance === distance) return { item: null, bio: bio.hit, burner: false, distance }
    for (let o: THREE.Object3D | null = first?.object ?? null; o; o = o.parent) {
      if (o === this.burner) return { item: null, bio: null, burner: true, distance }
      const id = o.userData.propId as string | undefined
      if (id) return { item: this.items.get(id)!, bio: null, burner: false, distance }
    }
    return { item: null, bio: null, burner: false, distance }
  }

  /** Dụng cụ gần đường ngắm nhất, khi tia chuột không chạm trúng thứ gì. */
  private pickNear(ray: THREE.Raycaster, except?: Item): { item: Item; distance: number } | null {
    let best: { item: Item; distance: number } | null = null
    let least = 1
    const top = new THREE.Vector3()
    const near = new THREE.Vector3()
    for (const item of this.items.values()) {
      if (item === except) continue
      const { radius, height } = KINDS[item.spec.kind]
      top.set(0, height, 0).applyQuaternion(item.root.quaternion).add(item.root.position)
      const gap = Math.sqrt(ray.ray.distanceSqToSegment(item.root.position, top, near)) - radius
      const distance = near.distanceTo(ray.ray.origin)
      const miss = gap / (distance * PICK_SLACK)
      if (miss >= least) continue
      least = miss
      best = { item, distance }
    }
    return best
  }

  /** Ghế dưới con trỏ, nếu không bị dụng cụ hay bàn che. */
  private pickStool(ray: THREE.Raycaster): { stool: Stool; point: THREE.Vector3 } | null {
    const hit = this.room.stools.pick(ray)
    if (!hit || this.pick(ray).distance < hit.distance) return null
    const wall: SurfaceHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 }
    return this.physics.surfaceAlong(ray.ray, hit.distance - 0.02, wall) ? null : hit
  }

  private hover(ray: THREE.Raycaster | null, x: number, y: number): void {
    let label: string | null = null
    if (ray && !this.timeline.busy) {
      if (this.held) this.takeAim(this.held, ray)
      const { item, bio, burner } = this.pick(ray)
      if (item) label = item.spec.label
      else if (burner) label = this.burnerLit ? 'Đèn Bunsen (đang cháy)' : 'Đèn Bunsen và kiềng'
      else if (bio?.type === 'microscope') label = 'Kính hiển vi: bấm để quan sát'
      else if (bio) label = 'Tiêu bản: bấm để đặt lên kính'
      else if (this.puddleUnder(ray)) label = `Vũng chất lỏng, ${mlText(this.puddleUnder(ray)!.ml)} mL: bấm để lau`
      else if (this.pickStool(ray)) label = 'Ghế: bấm để ngồi, kéo để dời'
    }
    this.engine.renderer.domElement.style.cursor = label ? 'pointer' : ''
    this.events.onHover(label, x, y)
  }

  /** Vũng dưới con trỏ, nếu không bị dụng cụ che. */
  private puddleUnder(ray: THREE.Raycaster): Puddle | null {
    const hit = this.puddles.pick(ray)
    return hit && hit.distance <= this.pick(ray, this.held ?? undefined).distance ? hit.puddle : null
  }

  private grab(ray: THREE.Raycaster): boolean {
    if (this.timeline.busy || this.demo) return false
    const hit = this.pickStool(ray)
    if (hit) {
      // Kéo trên mặt phẳng ngang qua đúng điểm nắm, nên ghế không giật khi bắt đầu kéo
      this.floorPlane.constant = -hit.point.y
      this.stoolDrag = { stool: hit.stool, offset: hit.stool.object.position.clone().sub(hit.point).setY(0) }
      return true
    }
    if (this.held) return false
    const { item, bio } = this.pick(ray)
    if (bio?.type === 'slide') {
      this.slideDrag = { id: bio.id, onStage: false }
      return true
    }
    if (!item) return false
    if (KINDS[item.spec.kind].loose && !item.plugs) item.home = { position: item.root.position.clone(), rotation: item.root.quaternion.clone() }
    this.drag = { item, goal: item.root.position.clone(), base: item.root.position.clone(), hand: isPourable(item.spec.kind) ? new HandPour(item) : null }
    this.aim = this.over = null
    return true
  }

  private dragTo(ray: THREE.Raycaster): void {
    if (this.stoolDrag) {
      const { stool, offset } = this.stoolDrag
      if (!ray.ray.intersectPlane(this.floorPlane, this.point)) return
      const { x0, x1, z0, z1 } = LAYOUT.room
      this.point.add(offset).clamp(new THREE.Vector3(x0 + 0.35, 0, z0 + 0.35), new THREE.Vector3(x1 - 0.35, 3, z1 - 0.35))
      return this.physics.startDrag(stool.id, this.point)
    }
    if (this.slideDrag) return this.dragSlide(this.slideDrag, ray)
    const drag = this.drag
    if (!drag) return
    const { item } = drag
    if (this.selected !== item) {
      this.selected = item
      this.uiDirty = true
    }
    if (item.plugs || item.onBurner) this.uiDirty = true
    item.plugs = null
    item.onBurner = false

    const before = this.over
    this.takeAim(item, ray)
    const { over, aim } = this
    const loose = KINDS[item.spec.kind].loose
    if (over) {
      const base = over === 'burner' ? new THREE.Vector3(BURNER_POSITION[0], TRIPOD_TOP_Y, BURNER_POSITION[2])
        : over === 'sink' ? SINK : over.root.position.clone().setY(over.root.position.y + heightOf(over))
      drag.goal.copy(base).setY(base.y + CARRY_HEIGHT * 0.6)
    } else if (aim) {
      const lift = item.spec.kind === 'test_tube' ? TUBE_CARRY_HEIGHT : item.spec.kind === 'cloth' ? 0.001 : CARRY_HEIGHT
      drag.goal.copy(aim.point).setY(aim.point.y + lift)
    }
    if (loose) this.physics.startDrag(item.spec.id, drag.goal)
    if (drag.hand?.active) return // đang rót: để lời báo lượng đã rót
    if (over !== before || !this.hint.startsWith('Đang cầm')) this.say(`Đang cầm ${item.spec.label}: ${this.dropHint(item, over)}`)
  }

  private dragSlide(drag: { id: SpecimenId; onStage: boolean }, ray: THREE.Raycaster): void {
    const before = drag.onStage
    drag.onStage = this.bio.isOverStage(ray)
    if (drag.onStage !== before || !this.hint.startsWith('Đang cầm')) {
      this.say(`Đang cầm tiêu bản: ${drag.onStage ? 'thả tay để đặt lên bàn kính.' : 'đưa lên bàn kính hiển vi, thả chỗ khác thì về khay.'}`)
    }
    if (drag.onStage) this.point.copy(this.bio.stage).setY(this.bio.stage.y + 0.02)
    else {
      const surface: SurfaceHit = { point: this.point, normal: new THREE.Vector3(), distance: 0 }
      if (!this.physics.surfaceAlong(ray.ray, 9, surface)) return
      this.point.y += 0.03
    }
    this.bio.carry(drag.id, this.point)
    this.engine.invalidate()
  }

  /** Xác định thả ở đây thì vật sẽ được dùng lên đâu, hoặc đặt xuống chỗ nào. */
  private takeAim(item: Item, ray: THREE.Raycaster): void {
    const under = this.pick(ray, item)
    const target: Target | null = under.item ?? (under.burner ? 'burner' : null)
    this.over = target && this.canUse(item, target) ? target : null
    if (!this.over && this.canUse(item, 'burner') && (under.item?.onBurner || this.pointsAtBurner(ray.ray))) this.over = 'burner'
    this.refused = this.over && this.refusal(item, this.over)
    this.aim = this.over ? null : isCarried(item) ? this.placement.aim(item, ray.ray) : this.placement.aimLoose(item, ray.ray)
    if (!under.item && this.canUse(item, 'sink') && this.pointsAtSink(ray.ray)) {
      this.over = 'sink'
      this.refused = this.refusal(item, 'sink')
      this.aim = null
    }
    this.engine.invalidate()
  }

  /** Đèn mảnh và có khoảng hở giữa các chân kiềng, nên trỏ sát cạnh cũng tính là trỏ vào đèn. */
  private pointsAtBurner(ray: THREE.Ray): boolean {
    const foot = this.burner.position
    return Math.sqrt(ray.distanceSqToSegment(foot, foot.clone().setY(TRIPOD_TOP_Y))) < BURNER_REACH
  }

  /** Xét ở mặt miệng chậu và nới ra một chút: trỏ vào thành chậu hay vòi nước cũng là muốn đổ vào chậu. */
  private pointsAtSink(ray: THREE.Ray): boolean {
    const { w, d } = LAYOUT.mainSink
    this.tablePlane.constant = -SINK.y
    if (!ray.intersectPlane(this.tablePlane, this.point)) return false
    const { x, z } = this.point
    return Math.abs(x - SINK.x) < w / 2 + 0.03 && z < SINK.z + d / 2 + 0.03 && z > SINK.z - d / 2 - 0.3
  }

  /** Vòng báo cho vật đang trên tay: xanh là dùng/đặt được, đỏ là không. */
  private guideMarks(): GuideMark[] {
    if (this.slideDrag) return [{ position: this.bio.stage, radius: 0.034, state: this.slideDrag.onStage ? 'active' : 'option' }]
    if (this.stoolDrag) return [{ position: this.stoolDrag.stool.object.position, radius: 0.31, state: 'active' }]
    const item = this.drag && this.selected === this.drag.item ? this.drag.item : this.held
    if (!item || this.timeline.busy) return []
    const marks: GuideMark[] = []
    const add = (target: Target, position: THREE.Vector3, radius: number) => {
      if (target === this.over) marks.push({ position, radius, state: this.refused ? 'blocked' : 'active' })
      else if (!this.refusal(item, target)) marks.push({ position, radius, state: 'option' })
    }
    const atMouth = PLUG_FITS[item.spec.kind] !== undefined || item.spec.kind === 'glass_rod'
    for (const o of this.items.values()) {
      if (o === item || !this.canUse(item, o)) continue
      const { radius } = KINDS[o.spec.kind]
      if (atMouth) add(o, o.root.position.clone().setY(o.root.position.y + heightOf(o)), radiusAt(o.spec.kind as VesselKind, heightOf(o)) * 1.5)
      else if (o.spec.kind === 'test_tube') add(o, o.root.position.clone().setY(BENCH.topY + RACK_TOP), HOLE_MARK)
      else add(o, o.root.position, radius * 1.35)
    }
    if (this.canUse(item, 'burner')) add('burner', new THREE.Vector3(BURNER_POSITION[0], TRIPOD_TOP_Y, BURNER_POSITION[2]), 0.056)
    if (this.canUse(item, 'sink')) add('sink', SINK, 0.13)
    if (item.spec.kind === 'cloth') {
      for (const p of this.puddles.all) marks.push({ position: p.center, radius: Math.max(0.02, ...p.settledRadii()) + 0.012, state: 'option' })
    }
    const { aim } = this
    if (item.spec.kind === 'test_tube') {
      for (const hole of this.placement.freeHoles(item)) {
        marks.push({ position: hole.clone().setY(BENCH.topY + RACK_TOP), radius: HOLE_MARK, state: aim?.ok && aim.point.distanceTo(hole) < 1e-4 ? 'active' : 'option' })
      }
      if (aim && !aim.ok) marks.push({ position: aim.point, radius: 0.02, state: 'blocked' })
    } else if (aim) marks.push({ position: aim.point, radius: Math.max(0.014, KINDS[item.spec.kind].radius) * 1.25, state: aim.ok ? 'active' : 'blocked' })
    return marks
  }

  private dropHint(item: Item, over: Target | null): string {
    if (over && this.refused) return this.refused
    if (over === 'burner') return item.mixture ? 'thả tay để đặt lên kiềng.' : 'thả tay để châm đèn.'
    if (over === 'sink') return item.spec.kind === 'cloth' ? 'thả tay để giặt khăn dưới vòi.' : 'thả tay để đổ bỏ vào chậu và tráng sạch.'
    if (over) {
      const { kind } = item.spec
      const verb = PLUG_FITS[kind] ? 'đậy' : kind === 'glass_rod' ? 'khuấy' : item.spec.indicator ? 'nhỏ vào' : kind === 'solid_jar' ? 'xúc vào' : `rót ${mlText(over.spec.kind === 'test_tube' ? Math.min(this.pourMl, TUBE_POUR_LIMIT_ML) : this.pourMl)} mL vào`
      return `thả tay để ${verb} ${over.spec.label}${isPourable(kind) ? ', hoặc giữ Shift rê ngang (hay lăn chuột) để tự nghiêng' : ''}.`
    }
    if (item.spec.kind === 'cloth') return 'rê qua vũng chất lỏng để lau, đưa vào chậu để giặt.'
    return KINDS[item.spec.kind].loose ? 'thả tay để rơi, vẩy chuột để ném.' : 'thả tay để đặt xuống, hoặc đưa lên bình khác để dùng.'
  }

  /** Vật này có liên quan tới chỗ kia không (chưa xét lúc này có dùng được hay không). */
  private canUse(item: Item, target: Target): boolean {
    const { kind, speciesId, indicator } = item.spec
    const filled = item.mixture !== null && !isEmpty(item.mixture)
    if (target === 'burner') return item.mixture !== null || kind === 'matchbox'
    if (target === 'sink') return filled || (kind === 'cloth' && this.cloth!.soiled)
    if (!target.mixture) return false
    return PLUG_FITS[kind] !== undefined || kind === 'glass_rod' || speciesId !== undefined || indicator !== undefined || filled
  }

  private isPlugged(vessel: Item): boolean {
    return [...this.items.values()].some((i) => i.plugs === vessel)
  }

  /** Lý do lúc này không dùng được, viết cho học sinh đọc; null là dùng được. */
  private refusal(item: Item, target: Target): string | null {
    const { kind, label } = item.spec
    if (item.mixture && this.isPlugged(item)) return target === 'burner' ? 'Không đun bình đậy kín: hơi giãn nở có thể bật nút, vỡ bình.' : `${label} đang đậy nút. Hãy mở nút trước.`
    if (target === 'sink') return null
    if (target === 'burner') {
      if (kind === 'test_tube') return 'Ống nghiệm không đứng được trên kiềng. Hãy đun bằng cốc hoặc bình tam giác.'
      return kind === 'matchbox' && this.burnerLit ? 'Đèn đang cháy rồi.' : null
    }
    const name = target.spec.label
    if (this.isPlugged(target)) return `${name} đang đậy nút. Hãy mở nút trước.`
    if (PLUG_FITS[kind]) {
      if (PLUG_FITS[kind] !== target.spec.kind) return `${label} không vừa miệng ${name}.`
      const building = describe(target.mixture!).gasBubbling > 0.01 || (target.onBurner && this.burnerLit)
      return building ? 'Không đậy kín bình đang sinh khí hoặc đang đun: áp suất tăng có thể bật nút, vỡ bình.' : null
    }
    const pours = item.mixture !== null || kind === 'reagent_bottle' || kind === 'wash_bottle'
    if (pours && KINDS[target.spec.kind].capacityMl! - target.mixture!.volumeL * 1000 < 0.5) return `${name} đã đầy, không rót thêm được.`
    return null
  }

  /** Bình, chai, lọ đang kéo: đi mượt theo con trỏ, nghiêng theo cổ tay. */
  private carry(dt: number): boolean {
    const drag = this.drag
    if (!drag || this.selected !== drag.item || KINDS[drag.item.spec.kind].loose) return false
    const { item, base, hand } = drag
    base.lerp(drag.goal, 1 - Math.exp(-CARRY_RATE * dt))
    if (!hand) {
      if (item.spec.kind === 'cloth') this.rub(base.distanceTo(item.root.position), base, dt)
      this.physics.hold(item.spec.id, base, item.home.rotation)
      return true
    }
    const target = this.over && typeof this.over === 'object' && this.over.mixture ? this.over : null
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    hand.pose(base, target, dt, p, q)
    this.physics.hold(item.spec.id, p, q)
    if (hand.active) this.hands.openCap(item, dt)
    this.free.update(item, hand, item.mixture !== null && this.isPlugged(item), dt)
    return true
  }

  private tiltBy(turn: (hand: HandPour, ml: number, side: number) => void): void {
    const { drag, over } = this
    if (!drag?.hand || this.selected !== drag.item) return
    const { item, hand } = drag
    const towards = over && typeof over === 'object' ? over.root.position.x - item.home.position.x : 1
    turn(hand, item.mixture ? item.mixture.volumeL * 1000 : Infinity, towards < 0 ? -1 : 1)
    if (item.mixture && this.isPlugged(item)) this.say(`${item.spec.label} đang đậy nút nên không chảy ra. Hãy mở nút trước.`)
    this.engine.invalidate()
  }

  /** Rê chuột sang phải màn hình là nghiêng sang phải màn hình, kể cả khi đứng nhìn từ phía sau bàn. */
  private screenSide(): number {
    return this.point.setFromMatrixColumn(this.engine.camera.matrixWorld, 0).x < 0 ? -1 : 1
  }

  private drop(): void {
    this.physics.endDrag()
    this.stoolDrag = null
    if (this.slideDrag) {
      const { id, onStage } = this.slideDrag
      this.slideDrag = null
      this.bio.release(id, onStage)
      this.say(onStage ? 'Đã đặt tiêu bản lên kính hiển vi.' : 'Đã cất tiêu bản về khay.')
      if (onStage) this.events.onOpenMicroscope()
      this.events.onMicroscopeChanged()
      return this.engine.invalidate()
    }
    const drag = this.drag
    this.drag = null
    if (!drag) return
    const { item } = drag
    const { over } = this
    const spot = this.aim?.ok ? this.aim.point : null
    this.aim = this.over = null
    if (this.selected !== item) return // bấm giữ nhưng chưa kéo
    if (drag.hand?.used) {
      this.free.stop()
      // Đã tự rót thì thả tay chỉ là đặt bình về, không rót thêm lượng định sẵn
      if (over !== null && over !== 'burner') return this.setDown(item, item.home)
    }
    if (over) {
      const refused = this.refusal(item, over)
      if (!refused) return this.applyTo(item, over)
      if (isCarried(item)) this.setDown(item, item.home)
      return this.say(refused)
    }
    if (KINDS[item.spec.kind].loose) return
    this.setDown(item, spot ? { position: spot, rotation: item.home.rotation } : item.home)
    if (spot && drag.hand?.used) return // giữ lại lời báo vừa rót được bao nhiêu, phản ứng ra sao
    this.say(
      spot ? `Đã đặt ${item.spec.label} xuống.`
        : item.spec.kind === 'test_tube' ? 'Ống nghiệm không tự đứng được: hãy cắm vào lỗ trống trên giá.' : `Chỗ đó không đặt được. Đã trả ${item.spec.label} về chỗ cũ.`,
    )
  }

  private applyTo(item: Item, target: Target): void {
    if (target === 'burner') {
      if (item.mixture) this.placeOnBurner(item)
      else this.strikeMatch(item)
    } else if (target === 'sink') this.emptyIntoSink(item)
    else this.apply(item, target)
  }

  private emptyIntoSink(item: Item): void {
    if (item.spec.kind === 'cloth') this.washCloth(item)
    else this.pourAway(item)
  }

  /** Đổ bỏ, tráng bằng nước vòi rồi trả bình về chỗ. */
  private pourAway(item: Item): void {
    this.held = null
    item.onBurner = false
    let content = item.mixture!
    const show = (mixture: Mixture) => {
      item.mixture = mixture
      item.visuals!.sync(mixture)
      this.uiDirty = true
    }
    this.run(this.hands.rinse({
      vessel: item, sink: SINK, tap: TAP,
      colorHex: () => describe(content).colorHex,
      onLevel: (share) => show(decant(content, content.volumeL * 1000 * share).poured),
      onTap: () => (content = makeWater(KINDS[item.spec.kind].capacityMl! * RINSE_SHARE)),
      onClean: () => show(emptyMixture()),
    }), [item], () => this.say(`Đã đổ bỏ và tráng sạch ${item.spec.label}. Ở phòng thí nghiệm thật, muối chì, bạc, đồng phải gom vào bình thải riêng.`))
    this.say(`Đang đổ bỏ và tráng ${item.spec.label} bằng nước vòi…`)
  }

  private setDown(item: Item, pose: Pose): void {
    this.held = null
    this.aim = this.over = null
    item.home = pose
    const tilted = new THREE.Vector3(0, 1, 0).applyQuaternion(item.root.quaternion).y < 0.98
    this.run([this.hands.putBack(item, pose, tilted ? 0.55 : 0.22, 0), ...this.hands.closeCap(item)], [item])
  }

  private click(ray: THREE.Raycaster): void {
    this.drag = this.stoolDrag = this.slideDrag = null
    if (this.timeline.busy || this.demo) return
    const stool = this.pickStool(ray)
    if (stool) return this.sitOn(stool.stool)
    const { item, bio, burner } = this.pick(ray)
    if (this.held && this.held !== item) {
      this.takeAim(this.held, ray)
      if (this.over === 'burner') return this.clickBurner()
    }
    const puddle = this.puddleUnder(ray)
    if (puddle && (!this.held || this.held.spec.kind === 'cloth')) return this.wipePuddle(puddle)
    if (bio) {
      if (bio.type === 'slide') this.bio.mount(bio.id)
      this.events.onOpenMicroscope()
      this.engine.invalidate()
    } else if (burner) this.clickBurner()
    else if (item) this.clickItem(item)
    else if (this.held) this.placeHeld(ray)
  }

  // ---------------------------------------------------------------- ngồi, đứng

  private sitOn(stool: Stool): void {
    this.engine.setCameraPose(this.room.stools.seatedView(stool))
    this.seated = true
    this.say('Đã ngồi xuống. Kéo chuột để nhìn quanh, lăn chuột để cúi sát hơn, bấm "Đứng dậy" hoặc phím C để đứng lên.')
  }

  /** Nút Ngồi/Đứng: ngồi vào ghế gần mép trước bàn chính nhất, hoặc đứng dậy ngay tại chỗ. */
  toggleSeat(): void {
    if (!this.seated) return this.sitOn(this.room.stools.nearest(BENCH.x - 0.3, BENCH.z + 1.1))
    const { camera, rig } = this.engine
    const { x, z } = camera.position
    this.engine.setCameraPose({ position: [x, STAND_EYE_Y, z + 0.2], target: rig.controls.target.toArray() })
    this.leaveSeat()
    this.say('Đã đứng dậy.')
  }

  /** Gọi khi người dùng chuyển sang góc nhìn khác. */
  leaveSeat(): void {
    this.seated = false
    this.uiDirty = true
    this.engine.invalidate()
  }

  private clickBurner(): void {
    const { held } = this
    if (!held || !this.canUse(held, 'burner')) return this.toggleBurner()
    const refused = this.refusal(held, 'burner')
    if (refused) this.say(refused)
    else this.applyTo(held, 'burner')
  }

  private clickItem(item: Item): void {
    const held = this.held
    if (held === item) return this.putHeldBack()
    if (held && this.canUse(held, item)) {
      const refused = this.refusal(held, item)
      if (refused) this.say(refused)
      else this.applyTo(held, item)
      return
    }
    if (held) this.putHeldBack()
    this.take(item)
  }

  private take(item: Item): void {
    // Dụng cụ nhỏ lăn đi đâu thì dùng xong đặt lại chỗ đó; nút đang cắm trên bình thì về chỗ cũ
    if (KINDS[item.spec.kind].loose && !item.plugs) item.home = { position: item.root.position.clone(), rotation: item.root.quaternion.clone() }
    item.plugs = null
    item.onBurner = false
    this.selected = this.held = item
    this.sound.play('glassClink', 0.18)
    const { kind, label } = item.spec
    this.aim = this.over = null
    if (LIFTED.has(kind)) {
      const up = { position: item.root.position.clone().setY(item.root.position.y + (kind === 'test_tube' ? TUBE_CARRY_HEIGHT : LIFT_M)), rotation: item.home.rotation }
      this.run([this.hands.move(item, () => up, 0.25, 0)], [])
    }
    this.say(
      item.mixture ? `Đang cầm ${label}: bấm bình khác để rót sang, bấm kiềng để đun, bấm mặt bàn để đặt.`
        : item.spec.speciesId || item.spec.indicator ? `Đã chọn ${label}: bấm vào cốc, bình tam giác hoặc ống nghiệm.`
          : kind === 'glass_rod' ? 'Đã chọn đũa thủy tinh: bấm vào bình để khuấy.'
            : kind === 'cloth' ? 'Đã cầm khăn: bấm vào vũng chất lỏng để lau, bấm mặt bàn để đặt.'
            : kind === 'matchbox' ? 'Đã chọn hộp diêm: bấm vào đèn Bunsen để châm lửa.'
              : PLUG_FITS[kind] ? `Đã chọn ${label}: bấm vào ${kind === 'stopper' ? 'bình tam giác' : 'ống nghiệm'} để đậy.`
                : `Đã chọn ${label}.`,
    )
  }

  private putHeldBack(): void {
    const item = this.held
    this.held = null
    if (!item) return
    if (LIFTED.has(item.spec.kind)) this.physics.rest(item.spec.id, item.home.position, item.home.rotation)
    this.afterTeleport()
    this.say(`Đã trả ${item.spec.label} về chỗ cũ.`)
  }

  private placeHeld(ray: THREE.Raycaster): void {
    const item = this.held!
    if (!LIFTED.has(item.spec.kind)) {
      this.held = null
      this.uiDirty = true
      return
    }
    this.takeAim(item, ray)
    if (this.over === 'sink') return this.refused ? this.say(this.refused) : this.emptyIntoSink(item)
    const { aim } = this
    if (!aim?.ok) return this.say(item.spec.kind === 'test_tube' ? 'Ống nghiệm không tự đứng được: hãy bấm vào giá ống nghiệm.' : 'Chỗ này không đặt được. Hãy bấm vào một mặt phẳng còn trống.')
    this.setDown(item, { position: aim.point, rotation: item.home.rotation })
    this.say(`Đã đặt ${item.spec.label} xuống.`)
  }

  // ---------------------------------------------------------------- thao tác

  /** Dùng vật lên bình. Nơi gọi đã kiểm tra `canUse` và `refusal`. */
  private apply(actor: Item, target: Item, ml = this.pourMl): void {
    const { kind, indicator, label } = actor.spec
    if (PLUG_FITS[kind]) return this.plug(actor, target)
    if (kind === 'glass_rod') this.stir(actor, target)
    else if (indicator) this.drip(actor, target)
    else if (kind === 'solid_jar') this.scoop(actor, target)
    else return this.pour(actor, target, ml)
    this.say(`${kind === 'glass_rod' ? 'Đang khuấy' : `Đang cho ${label} vào`} ${target.spec.label}…`)
  }

  private run(steps: Step[], views: PropView[], done?: () => void): void {
    this.timeline.play(steps, () => {
      this.hands.settle(...views)
      this.anchorTubes()
      this.uiDirty = true
      done?.()
    }, () => this.hands.settle(...views))
    this.engine.invalidate()
  }

  /** Ống nghiệm đang nằm trong lỗ thì được giá giữ chặt, va vào không đổ. */
  private anchorTubes(): void {
    for (const { spec, root } of this.items.values()) {
      if (spec.kind !== 'test_tube') continue
      if (RACK_HOLES.some(([x, y, z]) => Math.hypot(root.position.x - x, root.position.y - y, root.position.z - z) < 0.002)) this.physics.anchor(spec.id)
    }
  }

  private conditions(target: Item) {
    return { heated: target.onBurner && this.burnerLit, temperatureC: target.mixture!.temperatureC }
  }

  private pour(actor: Item, target: Item, requested: number): void {
    const room = KINDS[target.spec.kind].capacityMl! - target.mixture!.volumeL * 1000
    const limit = target.spec.kind === 'test_tube' ? TUBE_POUR_LIMIT_ML : Infinity
    const available = actor.mixture ? actor.mixture.volumeL * 1000 : Infinity
    const ml = Math.min(requested, limit, room, available)
    const before = target.mixture!
    let whole = emptyMixture()
    this.held = null
    this.selected = target
    actor.onBurner = false
    const steps = this.hands.pour({
      actor, target, ml,
      colorHex: () => this.liquidColor(actor),
      onFlow: (v) => {
        const portion = this.draw(actor, v)
        whole = mix(whole, portion).mixtureAfter
        this.addLiquid(target, portion, actor.root.position)
      },
    })
    this.run(steps, [actor], () => {
      const what = `${actor.spec.label} (${mlText(ml)} mL)`
      if (isEmpty(before)) this.say(`Đã rót ${what} vào ${target.spec.label}.`)
      else this.report(what, target.spec.label, mix(before, whole, this.conditions(target)))
    })
    const capped = ml === limit && requested > limit ? ` Ống nghiệm chỉ rót tối đa ${limit} mL mỗi lần.` : ''
    this.say(`Đang rót ${mlText(ml)} mL ${actor.spec.label} vào ${target.spec.label}…${capped}`)
  }

  private liquidColor(item: Item): string {
    return item.mixture ? describe(item.mixture).colorHex : item.spec.tintHex ?? '#ffffff'
  }

  /** Lấy `ml` mililit ra khỏi bình (kèm phần kết tủa đang lơ lửng) hoặc từ chai hóa chất. */
  private draw(item: Item, ml: number): Mixture {
    if (item.mixture) {
      const { poured, left } = decant(item.mixture, ml, item.visuals!.suspension)
      item.mixture = left
      item.visuals!.sync(left)
      this.uiDirty = true
      return poured
    }
    const { speciesId, concM } = item.spec
    return speciesId === 'H2O' ? makeWater(ml) : makeSolution(speciesId!, concM!, ml)
  }

  /** Cho chất lỏng vào bình tại chỗ gần `at` nhất: phản ứng, để lại vệt loang, đầy quá miệng thì tràn ra ngoài. */
  private addLiquid(target: Item, portion: Mixture, at: THREE.Vector3): void {
    const kind = target.spec.kind as VesselKind
    const before = target.mixture!
    const visuals = target.visuals!
    if (before.volumeL > 1e-7) {
      // Ngay chỗ rơi, chất mới đang nhiều hơn hẳn: hỏi bộ máy hoá học xem hỗn hợp tại đó màu gì
      const near = decant(before, portion.volumeL * 1000 * LOCAL_SHARE, visuals.suspension).poured
      const local = mix(near, portion, this.conditions(target)).mixtureAfter
      const out = this.point.copy(at).sub(target.root.position).setY(0).clampLength(0, radiusAt(kind, visuals.surfaceY) * 0.6)
      visuals.pourIn(before, local, portion.volumeL / (before.volumeL + portion.volumeL), out.x, out.z)
    }
    this.commit(target, mix(before, portion, this.conditions(target)))
    const excess = target.mixture!.volumeL * 1000 - brimMl(kind)
    if (excess <= 0.05) return
    const over = this.draw(target, excess)
    const foot = target.root.position.clone()
    const away = at.clone().sub(foot).setY(0)
    if (away.lengthSq() < 1e-8) away.set(0, 0, 1)
    foot.addScaledVector(away.normalize(), KINDS[kind].radius + 0.004)
    foot.y += 0.02
    const landing = this.tracer.settle(foot, new THREE.Vector3(0, 1, 0))
    this.receive(target, landing, over, foot)
  }

  /** Chất lỏng tự chảy vừa tới đích: vào bình, xuống chậu, hoặc thành vũng. */
  private receive(from: Item, landing: Landing<Item> | null, portion: Mixture, at: THREE.Vector3): void {
    if (portion.volumeL <= 1e-9) return
    if (landing?.type === 'vessel') {
      const { vessel } = landing
      this.track(from, vessel.spec.id, vessel.spec.label, false, vessel.mixture!, portion)
      this.addLiquid(vessel, portion, at)
    } else if (landing?.type === 'surface') {
      const t = this.track(from, 'puddle', 'Vũng chất lỏng', true, this.puddles.at(landing.point, 0.008)?.mixture ?? emptyMixture(), portion)
      const met = this.spill(landing.point, portion)
      // Vũng vừa loang chạm vũng khác: tính cả chất trong vũng kia là "có sẵn" để nhật ký ghi đúng phản ứng
      if (met) t.before = isEmpty(t.before) ? met : mix(t.before, met).mixtureAfter
    }
    this.uiDirty = true
    this.engine.invalidate()
  }

  /** Trả về chất trong vũng khác mà vũng này vừa loang chạm phải, nếu có. */
  private spill(point: THREE.Vector3, mixture: Mixture): Mixture | null {
    let touched: Mixture | null = null
    let next: { point: THREE.Vector3; mixture: Mixture } | null = { point, mixture }
    for (let i = 0; next && i < MAX_FALLS; i++) {
      const { excess, met } = this.puddles.add(next.point, next.mixture)
      touched ??= met
      const landing = excess && this.tracer.settle(excess.point, new THREE.Vector3(0, 1, 0))
      next = excess && landing?.type === 'surface' ? { point: landing.point, mixture: excess.mixture } : null
    }
    return touched
  }

  private track(from: Item, id: string, to: string, intoPuddle: boolean, before: Mixture, portion: Mixture): Transfer {
    const key = `${from.spec.id}>${id}`
    let t = this.transfers.get(key)
    if (!t) this.transfers.set(key, (t = { from: from.spec.label, to, intoPuddle, before, whole: emptyMixture(), idleS: 0 }))
    t.whole = mix(t.whole, portion).mixtureAfter
    t.idleS = 0
    this.hint = intoPuddle ? `${t.from} đang chảy ra ngoài, được ${mlText(t.whole.volumeL * 1000)} mL.` : `Đang rót ${t.from} vào ${to}: ${mlText(t.whole.volumeL * 1000)} mL.`
    return t
  }

  private advanceTransfers(dt: number): boolean {
    for (const [key, t] of this.transfers) {
      t.idleS += dt
      if (t.idleS < TRANSFER_DONE_S) continue
      this.transfers.delete(key)
      const what = `${t.from} (${mlText(t.whole.volumeL * 1000)} mL)`
      const result = isEmpty(t.before) ? null : mix(t.before, t.whole)
      if (result) this.report(what, t.to, result)
      if (t.intoPuddle && !result?.happened) this.say(`${mlText(t.whole.volumeL * 1000)} mL từ ${t.from} đã chảy ra ngoài. Kéo khăn lau qua vũng, hoặc bấm vào vũng để lau.`)
      else if (!result) this.say(`Đã rót ${what} vào ${t.to}.`)
    }
    return this.transfers.size > 0
  }

  // ---------------------------------------------------------------- khăn lau

  /** Khăn đang kéo đi `moved` mét trên mặt bàn: thấm phần màng nước nó quét qua. */
  private rub(moved: number, at: THREE.Vector3, dt: number): void {
    const wiped = this.puddles.wipe(at, CLOTH.half, moved * CLOTH.width * FILM_M * 1e6 + CLOTH.soakMlS * dt)
    if (!wiped) return
    this.soak(wiped.color)
    if (wiped.dried) this.say('Đã lau khô vũng này. Đưa khăn vào chậu để giặt.')
  }

  private wipePuddle(puddle: Puddle): void {
    const cloth = this.items.get('cloth')!
    this.held = null
    this.selected = cloth
    const total = puddle.ml
    this.run(this.hands.wipe(cloth, puddle.center, Math.max(...puddle.settledRadii()), (p) => this.placement.dodge(cloth, p), (k) => {
      if (this.puddles.has(puddle)) this.soak(this.puddles.absorb(puddle, k >= 1 ? Infinity : puddle.ml - total * (1 - k)).color)
    }), [cloth], () => this.say('Đã lau khô. Đưa khăn vào chậu để giặt.'))
    this.say('Đang lau…')
  }

  /** Khăn ướt sẫm lại và nhuốm màu chất vừa thấm. */
  private soak(color: THREE.Color): void {
    const cloth = this.cloth!
    cloth.soiled = true
    cloth.material.color.lerp(cloth.clean.clone().multiply(color).multiplyScalar(0.72), 0.06)
    this.engine.invalidate()
  }

  private washCloth(item: Item): void {
    this.held = null
    const cloth = this.cloth!
    const dirty = cloth.material.color.clone()
    this.run(this.hands.washCloth(item, TAP, SINK.y, (k) => cloth.material.color.lerpColors(dirty, cloth.clean, k)), [item], () => {
      cloth.soiled = false
      this.say('Đã giặt sạch khăn.')
    })
    this.say('Đang giặt khăn…')
  }

  private scoop(jar: Item, target: Item): void {
    const spoon = this.items.get('spatula')!
    const { speciesId, doseG, label } = jar.spec
    this.held = null
    this.selected = target
    const steps = this.hands.scoop(spoon, jar, target, () => {
      const what = `${label} (${doseG!.toLocaleString('vi')} g)`
      const alone = isEmpty(target.mixture!)
      const result = addSolid(target.mixture!, speciesId!, doseG!, this.conditions(target))
      this.commit(target, result)
      if (alone) this.say(`Đã cho ${what} vào ${target.spec.label}.`)
      else this.report(what, target.spec.label, result)
    })
    this.run(steps, [jar, spoon])
  }

  private drip(dropper: Item, target: Item): void {
    this.held = null
    this.selected = target
    const steps = this.hands.drip(dropper, target, (i) => {
      if (i > 0) return
      const before = target.mixture!
      target.mixture = { ...before, indicator: dropper.spec.indicator }
      target.visuals!.pourIn(before, target.mixture, 0.12, 0, 0)
      target.visuals!.sync(target.mixture)
      const pH = describe(target.mixture).pH
      this.say(`Đã nhỏ ${dropper.spec.label} vào ${target.spec.label}${pH === undefined ? '' : ` (pH ≈ ${pH.toFixed(1).replace('.', ',')})`}.`)
    })
    this.run(steps, [dropper])
  }

  private stir(rod: Item, target: Item): void {
    this.held = null
    this.selected = target
    this.run(this.hands.stir(rod, target, () => target.visuals!.stir()), [], () => this.say(`Đã khuấy đều ${target.spec.label}.`))
  }

  private plug(stopper: Item, vessel: Item): void {
    const { kind } = stopper.spec
    this.held = null
    this.selected = vessel
    const over = { position: vessel.root.position.clone().setY(vessel.root.position.y + heightOf(vessel) - PLUG_DEPTH[kind]!), rotation: new THREE.Quaternion() }
    this.run([this.hands.move(stopper, () => over, 0.6, 0.06)], [], () => {
      stopper.plugs = vessel
      this.say(`Đã đậy ${vessel.spec.label}.`)
    })
  }

  private placeOnBurner(vessel: Item): void {
    for (const o of this.items.values()) {
      if (!o.onBurner) continue
      o.onBurner = false
      this.physics.rest(o.spec.id, o.home.position, o.home.rotation)
    }
    this.held = null
    vessel.onBurner = true
    this.physics.rest(vessel.spec.id, new THREE.Vector3(BURNER_POSITION[0], TRIPOD_TOP_Y, BURNER_POSITION[2]), vessel.home.rotation)
    this.sound.play('glassPut', 0.25)
    this.afterTeleport()
    this.say(`Đã đặt ${vessel.spec.label} lên kiềng. ${this.burnerLit ? 'Đang đun.' : 'Bấm đèn Bunsen để châm lửa.'}`)
  }

  private strikeMatch(matchbox: Item): void {
    this.held = null
    const mouth = new THREE.Vector3(BURNER_POSITION[0], BURNER_MOUTH_Y, BURNER_POSITION[2])
    this.run(this.hands.strike(matchbox, mouth, () => this.setBurner(true)), [])
  }

  private commit(target: Item, result: ReactionResult): void {
    target.mixture = result.mixtureAfter
    target.visuals!.sync(target.mixture)
    target.visuals!.trigger(result.phenomena)
    this.uiDirty = true
  }

  private report(actor: string, target: string, raw: ReactionResult): void {
    const look = describe(raw.mixtureAfter)
    const quiet = raw.happened && look.indicatorState !== undefined && raw.phenomena.every((p) => p.type === 'temperature' || p.type === 'none')
    // Bộ máy không biết trong bình đã có chỉ thị, nên đừng để nó khuyên "dùng chỉ thị"
    const result = quiet ? { ...raw, explanationVi: `Có phản ứng, nhưng chỉ thị chưa đổi màu (pH ≈ ${look.pH?.toFixed(1).replace('.', ',')}).` } : raw
    if (result.phenomena.some((p) => p.type === 'gas')) this.sound.play('fizz', 0.4)
    this.log = [{ id: this.logId++, time: new Date().toTimeString().slice(0, 8), actor, target, result }, ...this.log].slice(0, LOG_LIMIT)
    this.say(result.happened ? `${result.equations[0]?.text ?? 'Có phản ứng'}. ${result.explanationVi}` : result.explanationVi)
  }

  // ---------------------------------------------------------------- thí nghiệm mẫu

  runDemo(id: string): void {
    const spec = DEMO_EXPERIMENTS.find((d) => d.id === id)
    if (!spec) return
    this.resetAll()
    this.demo = { spec, step: 0, waitS: 0.8 }
    this.selected = this.items.get(spec.targetVesselId)!
    this.lookAt(this.selected, 0.46, 0.2, 0.075)
    this.say(`Thí nghiệm mẫu: ${spec.title}.`)
  }

  private lookAt(item: Item, distance: number, eyeHeight: number, targetHeight: number): void {
    const { x, y, z } = item.root.position
    this.engine.setCameraPose({ position: [x, y + eyeHeight, z + distance], target: [x, y + targetHeight, z] })
  }

  private advanceDemo(dt: number): void {
    const demo = this.demo
    if (!demo || this.timeline.busy) return
    demo.waitS -= dt
    if (demo.waitS > 0) return
    const step = demo.spec.steps[demo.step]
    if (!step) {
      this.demo = null
      this.lookAt(this.items.get(demo.spec.targetVesselId)!, 0.27, 0.14, 0.03)
      this.say(`Quan sát: ${demo.spec.observe}`)
      return
    }
    demo.step++
    demo.waitS = step.observeS
    this.apply(this.items.get(step.actorId)!, this.items.get(demo.spec.targetVesselId)!, step.ml)
  }

  // ---------------------------------------------------------------- nút điều khiển

  setPourMl(ml: number): void {
    this.pourMl = THREE.MathUtils.clamp(Math.round(ml * 10) / 10, POUR_RANGE_ML.min, POUR_RANGE_ML.max)
    this.uiDirty = true
  }

  /** Phát một âm ngoài thao tác trong phòng (ví dụ tiếng cửa mở lúc vào lab). Tôn trọng tắt tiếng. */
  playCue(name: LabSoundName, volume?: number): void {
    this.sound.play(name, volume)
  }

  toggleMute(): void {
    this.sound.muted = !this.sound.muted
    this.uiDirty = true
  }

  toggleBurner(): void {
    this.setBurner(!this.burnerLit)
  }

  private setBurner(lit: boolean): void {
    this.burnerLit = lit
    this.flame.lit = lit
    if (lit) this.sound.play('burnerOn', 0.35)
    this.engine.invalidate()
    this.say(lit ? 'Đèn Bunsen đang cháy. Đặt cốc hoặc bình tam giác lên kiềng để đun.' : 'Đã tắt đèn Bunsen.')
  }

  /** Buông vật đang cầm cho rơi tự do; nếu không cầm gì thì gạt nhẹ vật đang chọn. */
  dropHeld(): void {
    if (this.timeline.busy) return
    const item = this.held ?? this.selected
    if (!item) return this.say('Hãy chọn một dụng cụ trước.')
    const falling = this.held !== null && LIFTED.has(item.spec.kind)
    this.held = null
    item.plugs = null
    item.onBurner = false
    const push = falling ? new THREE.Vector3(0.05, 0, 0.1) : new THREE.Vector3(0.35, 0.5, 0.15)
    this.physics.release(item.spec.id, push, new THREE.Vector3(1.2, 0, -2.2))
    this.sound.play('glassClink', 0.35)
    this.say(`Đã thả ${item.spec.label}.`)
  }

  rinseSelected(): void {
    const item = this.selected
    if (!item?.mixture || this.timeline.busy || this.demo) return
    if (isEmpty(item.mixture)) return this.say(`${item.spec.label} đang sạch.`)
    const refused = this.refusal(item, 'sink')
    if (refused) this.say(refused)
    else this.pourAway(item)
  }

  /** Nhìn gần kính hiển vi; `clear` là phần bề ngang màn hình (0..1) bên trái còn trống để đặt kính vào giữa. */
  leanToScope(clear: number): void {
    const { camera, rig } = this.engine
    this.beforeScope ??= { pose: { position: camera.position.toArray(), target: rig.controls.target.toArray() }, seated: this.seated }
    const target = this.bio.stage.clone().add(SCOPE_AIM)
    const position = target.clone().add(SCOPE_EYE)
    // Dời ngang cả mắt lẫn điểm nhìn: kính lệch sang trái mà hướng nhìn không đổi
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * SCOPE_EYE.length()
    const aside = new THREE.Vector3(SCOPE_EYE.z, 0, -SCOPE_EYE.x).normalize().multiplyScalar(clear > MIN_CLEAR ? (1 - clear) * halfWidth : 0)
    this.engine.setCameraPose({ position: position.add(aside).toArray(), target: target.add(aside).toArray() })
  }

  /** Trả góc nhìn như trước khi cúi vào kính, trừ khi người dùng đã đứng lên hoặc ngồi xuống trong lúc đó. */
  leaveScope(): void {
    const before = this.beforeScope
    this.beforeScope = null
    if (before && before.seated === this.seated) this.engine.setCameraPose(before.pose)
  }

  resetAll(): void {
    this.timeline.cancel()
    this.demo = null
    this.held = this.selected = this.drag = this.stoolDrag = this.slideDrag = null
    this.physics.endDrag()
    this.free.cancel()
    this.transfers.clear()
    this.puddles.clear()
    this.hands.settle(...this.items.values())
    if (this.cloth) {
      this.cloth.material.color.copy(this.cloth.clean)
      this.cloth.soiled = false
    }
    this.room.stools.reset()
    this.burnerLit = this.flame.lit = false
    this.log = []
    for (const item of this.items.values()) {
      item.plugs = null
      item.onBurner = false
      item.home = item.origin
      item.leaking = 0
      this.physics.rest(item.spec.id, item.home.position, item.home.rotation)
      if (!item.mixture) continue
      item.mixture = emptyMixture()
      item.visuals!.sync(item.mixture)
    }
    this.anchorTubes()
    this.bio.reset()
    this.events.onMicroscopeChanged()
    this.afterTeleport()
    this.say('Đã đặt lại bàn thí nghiệm.')
  }

  private afterTeleport(): void {
    this.anchorTubes()
    this.physics.step(1 / 60)
    this.shadows.update()
    this.room.refreshShadows()
    this.engine.invalidate()
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.code === 'KeyG') this.dropHeld()
    else if (e.code === 'KeyB') this.toggleBurner()
    else if (e.code === 'KeyR') this.resetAll()
    else if (e.code === 'KeyC') this.toggleSeat()
    else if (e.code === 'Escape' && !this.timeline.busy) this.putHeldBack()
  }

  // ---------------------------------------------------------------- báo cho giao diện

  private say(hint: string): void {
    this.hint = hint
    this.uiDirty = true
    this.engine.invalidate()
  }

  private emit(): void {
    this.uiDirty = false
    this.uiClock = 0
    const item = this.selected
    const m = item?.mixture
    const look = m ? describe(m) : null
    const list = (from: Record<string, number>, solid: boolean) =>
      Object.entries(from).filter(([, mol]) => mol > 1e-6).map(([name, mol]) => ({ name, nameVi: speciesNameVi(name), mmol: mol * 1000, solid }))
    this.events.onChange({
      burnerLit: this.burnerLit,
      pourMl: this.pourMl,
      muted: this.sound.muted,
      busy: this.timeline.busy,
      heldLabel: this.held?.spec.label ?? null,
      canPour: [this.held, this.selected].some((i) => i && (i.mixture !== null || i.spec.kind === 'reagent_bottle' || i.spec.kind === 'wash_bottle')),
      seated: this.seated,
      hint: this.hint,
      demo: this.demo && {
        title: this.demo.spec.title, equation: this.demo.spec.equation, step: this.demo.step, steps: this.demo.spec.steps.length, observe: this.demo.spec.observe,
      },
      selected: item && {
        label: item.spec.label,
        isVessel: !!m,
        volumeMl: m ? m.volumeL * 1000 : 0,
        capacityMl: KINDS[item.spec.kind].capacityMl ?? 0,
        temperatureC: m?.temperatureC ?? 25,
        pH: look?.pH,
        colorHex: look?.colorHex ?? '#ffffff',
        indicator: m?.indicator,
        contents: m ? [...list(m.solutes, false), ...list(m.solids, true)] : [],
      },
      log: this.log,
    })
  }

  /** Đọc trạng thái để kiểm thử trên trình duyệt (chỉ dùng ở bản dev). */
  inspect(id: string): { mixture: Mixture | null; position: number[]; up: number } {
    const item = this.items.get(id)
    if (!item) throw new Error(`Không có dụng cụ "${id}"`)
    return { mixture: item.mixture, position: item.root.position.toArray(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(item.root.quaternion).y }
  }

  dispose(): void {
    this.input?.dispose()
    this.room.dispose()
    window.removeEventListener('keydown', this.onKey)
  }
}
