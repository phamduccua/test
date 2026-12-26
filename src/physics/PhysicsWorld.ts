import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three/webgpu'
import { massProperties } from './massProperties'

export type ColliderShape =
  | { type: 'cylinder'; radius: number; halfHeight: number; y: number }
  | { type: 'box'; half: [number, number, number]; at: [number, number, number] }
  | { type: 'capsule'; radius: number; halfHeight: number; y: number }
  /** Nón cụt đứng: đáy bán kính r0 ở y0, đỉnh bán kính r1 ở y1. */
  | { type: 'frustum'; r0: number; r1: number; y0: number; y1: number }

export interface BodyOptions {
  shapes: ColliderShape[]
  massKg: number
  friction: number
  restitution: number
  /** Vật nặng đứng trên sàn: chỉ trượt và xoay quanh trục đứng, không đổ, không nảy. */
  slides?: boolean
}

export interface SurfaceHit {
  point: THREE.Vector3
  normal: THREE.Vector3
  distance: number
}

interface Entry {
  body: RAPIER.RigidBody
  object: THREE.Object3D
  held: boolean
  slides: boolean
  /** Bị giữ chặt (ống nghiệm trong lỗ giá): va vào không đổ. */
  anchored: boolean
}

const FIXED_STEP = 1 / 60
const MAX_SUBSTEPS = 12
const DRAG_GAIN = 14
const MAX_DRAG_SPEED = 5
const MAX_THROW_SPEED = 3.5
const SLIDE_DAMPING = 7

function toColliderDesc(s: ColliderShape): RAPIER.ColliderDesc {
  switch (s.type) {
    case 'cylinder':
      return RAPIER.ColliderDesc.cylinder(s.halfHeight, s.radius).setTranslation(0, s.y, 0)
    case 'capsule':
      return RAPIER.ColliderDesc.capsule(s.halfHeight, s.radius).setTranslation(0, s.y, 0)
    case 'box':
      return RAPIER.ColliderDesc.cuboid(...s.half).setTranslation(...s.at)
    case 'frustum': {
      const points: number[] = []
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2
        points.push(Math.cos(a) * s.r0, s.y0, Math.sin(a) * s.r0, Math.cos(a) * s.r1, s.y1, Math.sin(a) * s.r1)
      }
      const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(points))
      if (!hull) throw new Error('[PhysicsWorld] Nón cụt suy biến, không dựng được bao lồi')
      return hull
    }
  }
}

/**
 * Bọc Rapier. Dụng cụ đứng yên là thân động đang ngủ: gần như không tốn CPU nhưng bị va là phản ứng thật.
 * Khi học sinh cầm hoặc khi chạy hoạt cảnh rót, thân chuyển sang "held" (điều khiển theo tư thế).
 * Không dùng vật lý để quyết định hoá học: việc đó thuộc src/chem.
 */
export class PhysicsWorld {
  private world!: RAPIER.World
  private readonly entries = new Map<string, Entry>()
  /** Thân của dụng cụ và ghế, để phân biệt với phòng, bàn, kệ, giá. */
  private readonly movable = new Set<number>()
  private accumulator = 0
  private drag: { id: string; target: THREE.Vector3 } | null = null
  private ray!: RAPIER.Ray
  /** Tia hướng bất kỳ; `ray` ở trên luôn chĩa thẳng xuống. */
  private aside!: RAPIER.Ray

  async init(): Promise<void> {
    await RAPIER.init()
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.world.timestep = FIXED_STEP
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
    this.aside = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  }

  addStaticBox(center: [number, number, number], size: [number, number, number]): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setTranslation(...center).setFriction(0.7),
    )
  }

  addStaticShapes(position: [number, number, number], shapes: ColliderShape[]): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...position))
    for (const s of shapes) this.world.createCollider(toColliderDesc(s).setFriction(0.7), body)
  }

  /** Dùng chính lưới tam giác của phòng làm vật cản, nên va chạm khớp với hình nhìn thấy. */
  addStaticMesh(vertices: Float32Array, indices: Uint32Array): void {
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(0.7).setRestitution(0.2))
  }

  /** Đăng ký dụng cụ. Gốc của `object` nằm ở đáy; các khối va chạm tính từ gốc đó. */
  register(id: string, object: THREE.Object3D, options: BodyOptions): void {
    const { position: p, quaternion: q } = object
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y, p.z)
      .setRotation(q)
      .setLinearDamping(options.slides ? SLIDE_DAMPING : 0.15)
      .setAngularDamping(options.slides ? SLIDE_DAMPING : 0.5)
      .setCcdEnabled(!options.slides)
      .setSleeping(true)
    if (options.slides) desc.enabledTranslations(true, false, true).enabledRotations(false, true, false)
    const { center, inertia } = massProperties(options.shapes, options.massKg)
    desc.setAdditionalMassProperties(options.massKg, center, inertia, { x: 0, y: 0, z: 0, w: 1 })
    const body = this.world.createRigidBody(desc)
    for (const shape of options.shapes) {
      this.world.createCollider(
        toColliderDesc(shape)
          .setDensity(0)
          .setFriction(options.friction)
          .setRestitution(options.restitution),
        body,
      )
    }
    this.movable.add(body.handle)
    this.entries.set(id, { body, object, held: false, slides: options.slides === true, anchored: false })
  }

  /** Điều khiển trực tiếp tư thế (đang cầm / đang diễn hoạt). Vật không còn chịu trọng lực. */
  hold(id: string, position: THREE.Vector3, rotation: THREE.Quaternion): void {
    const e = this.entry(id)
    if (!e.held) {
      e.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
      e.held = true
      e.anchored = false
      this.setSolid(e, false)
    }
    e.body.setNextKinematicTranslation(position)
    e.body.setNextKinematicRotation(rotation)
    e.object.position.copy(position)
    e.object.quaternion.copy(rotation)
  }

  /** Đặt vật nằm yên tại chỗ; từ đây nó lại chịu va chạm. */
  rest(id: string, position: THREE.Vector3, rotation: THREE.Quaternion): void {
    const e = this.entry(id)
    this.makeDynamic(e)
    e.body.setTranslation(position, false)
    e.body.setRotation(rotation, false)
    e.body.setLinvel({ x: 0, y: 0, z: 0 }, false)
    e.body.setAngvel({ x: 0, y: 0, z: 0 }, false)
    e.body.sleep()
    e.object.position.copy(position)
    e.object.quaternion.copy(rotation)
  }

  /** Cố định vật tại chỗ cho tới khi có người cầm lên. */
  anchor(id: string): void {
    const e = this.entry(id)
    if (e.anchored) return
    e.body.setBodyType(RAPIER.RigidBodyType.Fixed, false)
    e.anchored = true
  }

  /** Thả rơi / đẩy nhẹ vật bằng vận tốc ban đầu. */
  release(id: string, velocity: THREE.Vector3, spin: THREE.Vector3): void {
    const e = this.entry(id)
    this.makeDynamic(e)
    e.body.setLinvel(velocity, true)
    e.body.setAngvel(spin, true)
  }

  startDrag(id: string, target: THREE.Vector3): void {
    const e = this.entry(id)
    this.makeDynamic(e)
    if (!e.slides && this.drag?.id !== id) {
      this.setSolid(e, false) // tay cầm lách qua đồ thủy tinh, không quét đổ
    }
    this.drag = { id, target: target.clone() }
  }

  moveDrag(target: THREE.Vector3): void {
    this.drag?.target.copy(target)
  }

  /** Buông tay: vật giữ vận tốc đang có nên ném được, có giới hạn để không bay khỏi bàn quá mạnh. */
  endDrag(): void {
    if (!this.drag) return
    const e = this.entry(this.drag.id)
    const { body } = e
    this.setSolid(e, true)
    const v = new THREE.Vector3().copy(body.linvel()).clampLength(0, MAX_THROW_SPEED)
    body.setLinvel(v, true)
    this.drag = null
  }

  isMoving(id: string): boolean {
    const e = this.entry(id)
    return !e.held && !e.anchored && !e.body.isSleeping()
  }

  /** Mặt đỡ gần nhất phía dưới, bỏ qua chính vật đó. */
  surfaceBelow(id: string, origin: THREE.Vector3, maxDistance: number, out: SurfaceHit): boolean {
    this.ray.origin = origin
    const hit = this.world.castRayAndGetNormal(this.ray, maxDistance, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.entry(id).body)
    if (!hit) return false
    out.distance = hit.toi
    out.point.set(origin.x, origin.y - hit.toi, origin.z)
    out.normal.copy(hit.normal as THREE.Vector3)
    return true
  }

  /** Bề mặt cố định (bàn, kệ, sàn, tường…) đầu tiên mà tia chuột chạm tới; bỏ qua mọi dụng cụ và ghế. */
  surfaceAlong(ray: THREE.Ray, maxDistance: number, out: SurfaceHit): boolean {
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(ray.origin, ray.direction), maxDistance, true, undefined, undefined, undefined, undefined, this.isFixed)
    if (!hit) return false
    out.distance = hit.toi
    ray.at(hit.toi, out.point)
    out.normal.copy(hit.normal as THREE.Vector3)
    return true
  }

  // Lọc bằng hàm: các cờ EXCLUDE_* loại luôn cả khối tĩnh không gắn thân, mà lưới căn phòng thuộc loại đó
  private readonly isFixed = (c: RAPIER.Collider): boolean => {
    const body = c.parent()
    return !body || !this.movable.has(body.handle)
  }

  /** Bề mặt cố định đầu tiên trên đoạn dài `reach` theo hướng `direction` (đã chuẩn hoá). */
  fixedToward(origin: THREE.Vector3, direction: THREE.Vector3, reach: number, out: SurfaceHit): boolean {
    this.aside.origin = origin
    this.aside.dir = direction
    return this.take(this.world.castRayAndGetNormal(this.aside, reach, true, undefined, undefined, undefined, undefined, this.isFixed), this.aside, out)
  }

  /** Thứ đầu tiên (kể cả dụng cụ) mà một giọt bay từ `from` tới `to` đập vào; bỏ qua vật `except` và vật đang cầm. */
  firstHit(from: THREE.Vector3, to: THREE.Vector3, except: string, out: SurfaceHit): boolean {
    this.aside.origin = from
    this.aside.dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
    return this.take(
      this.world.castRayAndGetNormal(this.aside, 1, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.entry(except).body),
      this.aside, out,
    )
  }

  private take(hit: RAPIER.RayColliderIntersection | null, ray: RAPIER.Ray, out: SurfaceHit): boolean {
    if (!hit) return false
    out.distance = hit.toi
    out.point.set(ray.origin.x + ray.dir.x * hit.toi, ray.origin.y + ray.dir.y * hit.toi, ray.origin.z + ray.dir.z * hit.toi)
    out.normal.copy(hit.normal as THREE.Vector3)
    return true
  }

  /** Không ai cầm, không bị giá giữ: vật đang chịu trọng lực. */
  isFree(id: string): boolean {
    const e = this.entry(id)
    return !e.held && !e.anchored
  }

  /** Tiến mô phỏng với bước cố định; trả về true nếu có vật đang chuyển động. */
  step(dt: number): boolean {
    this.accumulator = Math.min(this.accumulator + dt, FIXED_STEP * MAX_SUBSTEPS)
    while (this.accumulator >= FIXED_STEP) {
      this.accumulator -= FIXED_STEP
      if (this.drag) this.pullDragged(this.drag)
      this.world.step()
    }
    let moving = this.drag !== null
    for (const e of this.entries.values()) {
      if (e.held || e.anchored || e.body.isSleeping()) continue
      moving = true
      e.object.position.copy(e.body.translation() as THREE.Vector3)
      e.object.quaternion.copy(e.body.rotation() as THREE.Quaternion)
    }
    return moving
  }

  private pullDragged(drag: { id: string; target: THREE.Vector3 }): void {
    const { body, slides } = this.entry(drag.id)
    const center = body.worldCom()
    const v = new THREE.Vector3(drag.target.x - center.x, slides ? 0 : drag.target.y - center.y, drag.target.z - center.z)
    body.setLinvel(v.multiplyScalar(DRAG_GAIN).clampLength(0, MAX_DRAG_SPEED), true)
    const w = body.angvel()
    body.setAngvel({ x: w.x * 0.85, y: w.y * 0.85, z: w.z * 0.85 }, true)
  }

  private makeDynamic(e: Entry): void {
    if (!e.held && !e.anchored) return
    e.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
    e.held = e.anchored = false
    this.setSolid(e, true)
  }

  /** Vật đang được cầm không xô đổ đồ khác; thả ra mới va chạm lại. */
  private setSolid(e: Entry, solid: boolean): void {
    for (let i = 0; i < e.body.numColliders(); i++) e.body.collider(i).setSensor(!solid)
  }

  private entry(id: string): Entry {
    const e = this.entries.get(id)
    if (!e) throw new Error(`[PhysicsWorld] Chưa đăng ký vật thể "${id}"`)
    return e
  }

  dispose(): void {
    this.world.free()
    this.entries.clear()
  }
}
