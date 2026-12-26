import * as THREE from 'three/webgpu'
import type { PhysicsWorld } from '../../physics/PhysicsWorld'
import type { LabSoundFx } from '../audio/LabSoundFx'
import { isVessel, METALS, type PropKind } from '../data/catalog'
import type { LabMaterials } from '../props/labMaterials'
import { LiquidStream } from '../props/LiquidStream'
import { heightOf, type Pose, type PropView } from '../props/PropView'
import { brimY, floorY, radiusAt } from '../props/vesselGeometry'
import { ease, type Step } from './Timeline'

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const GRAVITY = 9.81

/** Nơi đặt nắp khi mở (lệch so với chai) và đáy nắp theo hệ của chai. */
const CAP_REST: Partial<Record<PropKind, { offset: [number, number, number]; capBottom: number }>> = {
  reagent_bottle: { offset: [0, 0, 0.056], capBottom: 0.114 },
  solid_jar: { offset: [0.0675, 0, 0], capBottom: 0.076 },
}
/** Miệng rót theo hệ của dụng cụ và góc nghiêng khi rót. */
export const SPOUT: Partial<Record<PropKind, { x: number; y: number; tilt: number }>> = {
  reagent_bottle: { x: 0.0112, y: 0.122, tilt: 1.72 },
  wash_bottle: { x: 0.056, y: 0.154, tilt: 0.3 },
}
export const LIP_CLEARANCE = 0.012
export const STREAM = { radius: 0.0026, side: 0.1, down: 0.22 }
const POUR = { baseS: 0.7, perMlS: 0.034 }
/** Góc nghiêng khi đổ bỏ: từ lúc bắt đầu chảy tới lúc dốc hết. */
const POUR_OUT = { start: 1.1, end: 2 }
/** Từ mặt bàn xuống đáy chậu (xem sink() trong tools/blender/build_room.py). */
const SINK_DEPTH = 0.18
const WATER_HEX = '#eef6fa'
const PIPETTE_TIP_Y = 0.008
const DROP_INTERVAL_S = 0.45
const DROPS = 3
const GRAINS = 30
const SPOON_BOWL_Y = 0.009
const STIR_S = 2.6
const WIPE = { strokes: 4, baseS: 1.2, perMeterS: 8, rate: 14 }

export interface RinseJob {
  vessel: PropView
  /** Tâm chậu ở ngang mặt bàn, và đầu vòi nước. */
  sink: THREE.Vector3
  tap: THREE.Vector3
  colorHex(): string
  /** Phần còn lại trong bình (0..1) khi đang đổ ra, hoặc phần đã hứng được khi đang mở vòi. */
  onLevel(share: number): void
  /** Bình đã dốc hết, bắt đầu hứng nước vòi. */
  onTap(): void
  onClean(): void
}

export interface PourJob {
  actor: PropView
  target: PropView
  ml: number
  colorHex: () => string
  /** Gọi nhiều lần khi dòng chất lỏng đang chảy vào bình nhận. */
  onFlow(ml: number): void
}

/** Dựng các bước chuyển động của tay cho từng thao tác. Không biết gì về hoá học. */
export class HandActions {
  readonly group = new THREE.Group()
  private readonly physics: PhysicsWorld
  private readonly sound: LabSoundFx
  readonly stream: LiquidStream
  private readonly drop: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardNodeMaterial>
  private readonly grains: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>
  private readonly heap: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>
  private readonly dummy = new THREE.Object3D()

  constructor(physics: PhysicsWorld, sound: LabSoundFx, materials: LabMaterials) {
    this.physics = physics
    this.sound = sound
    this.stream = new LiquidStream(materials.refraction)
    this.drop = new THREE.Mesh(new THREE.SphereGeometry(0.0021, 14, 12).scale(0.85, 1.2, 0.85), new THREE.MeshStandardNodeMaterial({ roughness: 0.08 }))
    this.grains = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardNodeMaterial(), GRAINS)
    this.grains.frustumCulled = false
    this.heap = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), new THREE.MeshStandardNodeMaterial())
    this.heap.scale.set(0.0022, 0.0074, 0.0058)
    this.heap.position.set(0.0032, SPOON_BOWL_Y, 0)
    for (const o of [this.drop, this.grains, this.heap]) {
      o.visible = false
      o.raycast = () => undefined
    }
    this.group.add(this.stream.mesh, this.drop, this.grains)
  }

  /** Dọn mọi thứ tạm khi thao tác xong hoặc bị huỷ, trả nắp về chỗ. */
  settle(...views: PropView[]): void {
    this.stream.hide()
    this.drop.visible = this.grains.visible = this.heap.visible = false
    this.heap.removeFromParent()
    for (const v of views) {
      if (!v.cap || v.cap.parent === v.root) continue
      v.root.add(v.cap)
      v.cap.position.set(0, 0, 0)
      v.cap.quaternion.identity()
    }
  }

  /** Đưa vật tới tư thế mới theo đường cong nhấc lên rồi hạ xuống. */
  move(view: PropView, to: () => Pose, seconds: number, arc = 0.05): Step {
    const from: Pose = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() }
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    let goal: Pose
    return {
      seconds,
      start: () => {
        from.position.copy(view.root.position)
        from.rotation.copy(view.root.quaternion)
        goal = to()
      },
      run: (k) => {
        const e = ease(k)
        p.lerpVectors(from.position, goal.position, e)
        p.y += Math.sin(e * Math.PI) * arc
        this.physics.hold(view.spec.id, p, q.slerpQuaternions(from.rotation, goal.rotation, e))
      },
    }
  }

  /** Đặt vật xuống một chỗ; từ đó vật lại chịu vật lý. */
  putBack(view: PropView, pose: Pose, seconds = 0.6, arc = 0.05): Step {
    return {
      ...this.move(view, () => pose, seconds, arc),
      end: () => {
        this.physics.rest(view.spec.id, pose.position, pose.rotation)
        this.sound.play('glassPut', 0.22)
      },
    }
  }

  /** Tay kia nhấc nắp ra đặt cạnh chỗ của chai trong lúc tự nghiêng; gọi mỗi khung hình. `closeCap` đậy lại. */
  openCap(view: PropView, dt: number): void {
    const spot = this.capSpot(view)
    if (!view.cap || !spot) return
    if (view.cap.parent === view.root) this.group.attach(view.cap)
    const k = 1 - Math.exp(-9 * dt)
    view.cap.position.lerp(spot, k)
    view.cap.quaternion.slerp(new THREE.Quaternion(), k)
  }

  /** Các bước đậy lại nắp đã mở bằng `openCap`. */
  closeCap(view: PropView): Step[] {
    return view.cap && view.cap.parent !== view.root ? this.capSteps(view).close : []
  }

  /** Chỗ để nắp trong lúc mở, cạnh chỗ đứng của chai. */
  private capSpot(view: PropView): THREE.Vector3 | null {
    const rest = CAP_REST[view.spec.kind]
    if (!rest) return null
    const spot = view.home.position.clone().add(new THREE.Vector3(...rest.offset))
    spot.y -= rest.capBottom
    return spot
  }

  private moveCap(view: PropView, to: () => THREE.Vector3, seconds: number, arc: number, attach: boolean): Step {
    const cap = view.cap!
    const from = new THREE.Vector3()
    let goal: THREE.Vector3
    return {
      seconds,
      start: () => {
        this.group.attach(cap)
        from.copy(cap.position)
        goal = to()
      },
      run: (k) => {
        cap.position.lerpVectors(from, goal, ease(k))
        cap.position.y += Math.sin(ease(k) * Math.PI) * arc
      },
      end: () => {
        if (attach) this.settle(view)
      },
    }
  }

  private capSteps(view: PropView): { open: Step[]; close: Step[] } {
    const spot = this.capSpot(view)
    if (!view.cap || !spot) return { open: [], close: [] }
    return {
      open: [this.moveCap(view, () => spot, 0.5, 0.05, false)],
      close: [this.moveCap(view, () => view.root.position.clone(), 0.45, 0.05, true)],
    }
  }

  /** Rót: mở nắp, đưa miệng bình tới sát thành bình nhận, nghiêng từ từ, dựng lên, trả về chỗ, đậy nắp. */
  pour(job: PourJob): Step[] {
    const { actor, target } = job
    const kind = actor.spec.kind
    const dir = actor.root.position.x <= target.root.position.x ? 1 : -1
    const targetKind = target.spec.kind
    if (!isVessel(targetKind)) throw new Error('Chỉ rót được vào bình chứa')
    const rim = radiusAt(targetKind, brimY(targetKind))
    const lip = new THREE.Vector3()
    const lipLocal = new THREE.Vector3()
    const placeLip = () => {
      const inset = Math.max(rim - 0.011, rim * 0.35)
      lip.set(target.root.position.x - dir * inset, target.root.position.y + heightOf(target) + LIP_CLEARANCE, target.root.position.z)
      if (isVessel(kind)) lipLocal.set(radiusAt(kind, brimY(kind)) + (kind === 'beaker' ? 0.008 : 0.002), heightOf(actor), 0)
      else lipLocal.set(SPOUT[kind]!.x * (turned ? 1 : dir), SPOUT[kind]!.y, 0)
    }
    // Bình có mỏ rót phải quay mỏ về phía bình nhận; chai tròn thì giữ nguyên để nhãn vẫn hướng ra ngoài
    const turned = kind !== 'reagent_bottle'
    const yaw = new THREE.Quaternion().setFromAxisAngle(Y, turned && dir < 0 ? Math.PI : 0)
    /** Tư thế sao cho miệng rót luôn đứng yên tại `lip` khi góc nghiêng thay đổi. */
    const poseAt = (tilt: number): Pose => {
      const rotation = new THREE.Quaternion().setFromAxisAngle(Z, -dir * tilt).multiply(yaw)
      return { rotation, position: lip.clone().sub(lipLocal.clone().applyQuaternion(rotation)) }
    }
    const fullTilt = () => {
      if (!isVessel(kind)) return SPOUT[kind]!.tilt
      const level = actor.visuals!.surfaceY
      return Math.min(1.36, Math.atan2(brimY(kind) - level, radiusAt(kind, level)) + 0.1)
    }
    const hold = (tilt: number) => {
      const p = poseAt(tilt)
      this.physics.hold(actor.spec.id, p.position, p.rotation)
    }
    const caps = this.capSteps(actor)
    const seconds = POUR.baseS + job.ml * POUR.perMlS
    const velocity = new THREE.Vector3(dir * STREAM.side * Math.min(1, rim / 0.03), -STREAM.down, 0)
    let elapsed = 0
    let sent = 0
    let last = 0
    return [
      ...caps.open,
      { ...this.move(actor, () => (placeLip(), poseAt(0.12)), 0.75), end: () => this.stream.mesh.material.color.set(job.colorHex()) },
      { seconds: 0.45, run: (k) => hold(0.12 + (fullTilt() - 0.12) * ease(k)), end: () => this.sound.play('pour', 0.4) },
      {
        seconds,
        run: (k, dt) => {
          elapsed += dt
          hold(fullTilt())
          const surface = target.root.position.y + target.visuals!.surfaceY
          const fall = LiquidStream.fallTime(lip.y, surface, STREAM.down)
          const flowing = seconds - fall
          this.stream.update(lip, velocity, surface, Math.max(0, (elapsed - flowing) / fall), Math.min(1, elapsed / fall), STREAM.radius * (rim < 0.01 ? 0.7 : 1))
          const arrived = Math.min(1, Math.max(0, (elapsed - fall) / (seconds - fall)))
          if (arrived - last >= 0.08 || k === 1) {
            last = arrived
            const total = k === 1 ? job.ml : job.ml * arrived
            if (total > sent) job.onFlow(total - sent)
            sent = total
          }
        },
        end: () => this.stream.hide(),
      },
      { seconds: 0.4, run: (k) => hold(fullTilt() * (1 - ease(k))) },
      this.putBack(actor, actor.home, 0.7),
      ...caps.close,
    ]
  }

  /** Xúc chất rắn bằng thìa: mở lọ, xúc, đưa ngang bằng tới miệng bình, úp thìa, trả thìa, đậy lọ. */
  scoop(spoon: PropView, jar: PropView, target: PropView, onLand: () => void): Step[] {
    const metal = METALS.has(jar.spec.speciesId ?? '')
    const caps = this.capSteps(jar)
    const spoonBack: Pose = { position: spoon.root.position.clone(), rotation: spoon.root.quaternion.clone() }
    /** `lean`: cán ngả sang trái; `twist`: xoay quanh cán để úp thìa. */
    const at = (bowl: THREE.Vector3, lean: number, twist = 0): Pose => {
      const rotation = new THREE.Quaternion().setFromAxisAngle(Z, lean).multiply(new THREE.Quaternion().setFromAxisAngle(Y, twist))
      return { rotation, position: bowl.clone().sub(new THREE.Vector3(0, SPOON_BOWL_Y, 0).applyQuaternion(rotation)) }
    }
    const jarPoint = (y: number) => jar.root.position.clone().add(new THREE.Vector3(0.004, y, 0))
    const drop = new THREE.Vector3()
    const particles = Array.from({ length: GRAINS }, (_, i) => ({
      delay: (i / GRAINS) * 0.3, vx: (Math.random() - 0.5) * 0.05, vz: (Math.random() - 0.5) * 0.05, size: (metal ? 0.0011 : 0.0005) * (0.7 + Math.random() * 0.6),
    }))
    let clock = 0
    let landed = false
    const spread = target.spec.kind === 'beaker' ? 1 : 0.3 // cổ hẹp: hạt rơi chụm
    return [
      ...caps.open,
      {
        ...this.move(spoon, () => at(jarPoint(0.105), 0.3), 0.75, 0.08),
        end: () => {
          for (const m of [this.heap.material, this.grains.material]) {
            m.color.set(jar.spec.tintHex ?? '#999999')
            m.roughness = metal ? 0.35 : 0.9
            m.metalness = metal ? 0.85 : 0
          }
          spoon.root.add(this.heap)
        },
      },
      { ...this.move(spoon, () => at(jarPoint(0.044), 0.3), 0.35, 0), end: () => (this.heap.visible = true) },
      this.move(spoon, () => at(jarPoint(0.115), 0.75), 0.4, 0),
      this.move(
        spoon,
        () => {
          drop.copy(target.root.position)
          drop.y += heightOf(target) + 0.02
          return at(drop, 1.25)
        },
        0.8,
      ),
      {
        ...this.move(spoon, () => at(drop, 1.25, Math.PI * 0.8), 0.3, 0),
        end: () => {
          this.heap.visible = false
          this.grains.visible = true
          this.sound.play('solidDrop', 0.35)
        },
      },
      {
        seconds: 0.75,
        run: (k, dt) => {
          clock += dt
          const bottom = target.root.position.y + Math.max(target.visuals!.surfaceY, floorY('beaker'))
          let allDown = true
          particles.forEach((g, i) => {
            const t = Math.max(0, clock - g.delay)
            const y = drop.y - (GRAVITY * t * t) / 2
            const down = y <= bottom
            if (!down) allDown = false
            this.dummy.position.set(drop.x + g.vx * t * spread, Math.max(y, bottom), drop.z + g.vz * t * spread)
            this.dummy.rotation.set(i + t * 9, i * 2, t * 6)
            this.dummy.scale.setScalar(down ? 1e-6 : g.size)
            this.dummy.updateMatrix()
            this.grains.setMatrixAt(i, this.dummy.matrix)
          })
          this.grains.instanceMatrix.needsUpdate = true
          if (!landed && (allDown || k === 1)) {
            landed = true
            this.grains.visible = false
            this.sound.play('plop', 0.3)
            onLand()
          }
        },
      },
      this.putBack(spoon, spoonBack, 0.8),
      ...caps.close,
    ]
  }

  /** Nhỏ giọt: rút ống hút khỏi lọ, giữ thẳng đứng trên miệng bình (không chạm thành), bóp từng giọt. */
  drip(dropper: PropView, target: PropView, onDrop: (index: number) => void): Step[] {
    const bottle = dropper.root.position
    const above = () => bottle.clone().add(new THREE.Vector3(0, 0.085, 0))
    const over = () => target.root.position.clone().add(new THREE.Vector3(0, heightOf(target) + 0.012 - PIPETTE_TIP_Y, 0))
    let clock = 0
    let fallen = 0
    return [
      this.moveCap(dropper, above, 0.4, 0, false),
      { ...this.moveCap(dropper, over, 0.75, 0.04, false), end: () => this.drop.material.color.set(dropper.spec.tintHex ?? '#ffffff') },
      {
        seconds: DROPS * DROP_INTERVAL_S,
        run: (k, dt) => {
          clock += dt
          const n = Math.min(DROPS - 1, Math.floor(clock / DROP_INTERVAL_S))
          const t = clock - n * DROP_INTERVAL_S
          const swell = Math.min(1, t / 0.16)                          // giọt lớn dần ở đầu ống rồi mới rơi
          const fall = Math.max(0, t - 0.16)
          const surface = target.root.position.y + target.visuals!.surfaceY
          const y = target.root.position.y + heightOf(target) + 0.0105 - (GRAVITY * fall * fall) / 2
          this.drop.visible = fallen <= n && y > surface
          this.drop.scale.setScalar(swell)
          this.drop.position.set(target.root.position.x, y, target.root.position.z)
          if (fallen <= n && (y <= surface || k === 1)) {
            fallen = n + 1
            this.drop.visible = false
            this.sound.play('drip', 0.4)
            onDrop(n)
          }
        },
      },
      this.moveCap(dropper, above, 0.7, 0.04, false),
      this.moveCap(dropper, () => bottle.clone(), 0.35, 0, true),
    ]
  }

  /** Khuấy: đũa tựa miệng bình, đầu dưới đi vòng tròn sát đáy mà không chạm thành. */
  stir(rod: PropView, target: PropView, onStir: () => void): Step[] {
    const kind = target.spec.kind
    if (!isVessel(kind)) throw new Error('Chỉ khuấy được trong bình chứa')
    const floor = floorY(kind) + 0.004
    const orbit = Math.min(radiusAt(kind, floor + 0.004) * 0.6, radiusAt(kind, brimY(kind)) * 0.75)
    const at = (angle: number, lift: number): Pose => {
      const base = target.root.position
      const tip = new THREE.Vector3(base.x + Math.cos(angle) * orbit, base.y + floor + lift, base.z + Math.sin(angle) * orbit)
      const pivot = new THREE.Vector3(base.x, base.y + brimY(kind) + lift, base.z)
      return { position: tip, rotation: new THREE.Quaternion().setFromUnitVectors(Y, pivot.sub(tip).normalize()) }
    }
    const clear = heightOf(target) + 0.03
    let clinks = 0
    return [
      this.move(rod, () => at(0, clear), 0.8),
      { ...this.move(rod, () => at(0, 0), 0.4, 0), end: onStir },
      {
        seconds: STIR_S,
        run: (k) => {
          const pose = at(k * Math.PI * 2 * 5, 0)
          this.physics.hold(rod.spec.id, pose.position, pose.rotation)
          if (k * 4 > clinks) {
            clinks++
            this.sound.play('glassClink', 0.12)
            onStir()
          }
        },
      },
      this.move(rod, () => at(0, clear), 0.4, 0),
      this.putBack(rod, rod.home, 0.8),
    ]
  }

  /** Đổ hết vào chậu, hứng nước vòi, tráng rồi đổ bỏ lần nữa, dựng lên và trả về chỗ. */
  rinse(job: RinseJob): Step[] {
    const { vessel: view, sink, tap } = job
    const kind = view.spec.kind
    if (!isVessel(kind)) throw new Error('Chỉ rửa được bình chứa')
    // Mỏ rót quay sang trái, bình nghiêng quanh mép miệng để dòng chảy luôn rơi vào giữa chậu
    const lip = sink.clone().add(new THREE.Vector3(0.03, 0.1, 0))
    const lipLocal = new THREE.Vector3(-radiusAt(kind, brimY(kind)), heightOf(view), 0)
    const poseAt = (tilt: number): Pose => {
      const rotation = new THREE.Quaternion().setFromAxisAngle(Z, tilt)
      return { rotation: rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)), position: lip.clone().sub(lipLocal.clone().applyQuaternion(rotation)) }
    }
    const underTap: Pose = { position: tap.clone().setY(tap.y - heightOf(view) - 0.012), rotation: poseAt(0).rotation }
    const floor = sink.y - SINK_DEPTH
    const narrow = radiusAt(kind, brimY(kind)) < 0.01 ? 0.7 : 1
    const flow = (from: THREE.Vector3, velocity: THREE.Vector3, endY: number, k: number, seconds: number, radius: number) => {
      const fall = LiquidStream.fallTime(from.y, endY, -velocity.y) / seconds
      this.stream.update(from, velocity, endY, Math.max(0, (k - 1 + fall) / fall), Math.min(1, k / fall), radius)
    }
    const hold = (tilt: number) => {
      const p = poseAt(tilt)
      this.physics.hold(view.spec.id, p.position, p.rotation)
    }
    const drain = (seconds: number): Step => {
      const spill = new THREE.Vector3(-STREAM.side, -STREAM.down, 0)
      return {
        seconds,
        start: () => {
          this.stream.mesh.material.color.set(job.colorHex())
          this.sound.play('pour', 0.4)
        },
        run: (k) => {
          hold(POUR_OUT.start + (POUR_OUT.end - POUR_OUT.start) * k)
          flow(lip, spill, floor, k, seconds, STREAM.radius * 1.5 * narrow)
          job.onLevel(1 - k)
        },
        end: () => this.stream.hide(),
      }
    }
    return [
      this.move(view, () => poseAt(0.12), 0.7),
      { seconds: 0.35, run: (k) => hold(0.12 + (POUR_OUT.start - 0.12) * ease(k)) },
      drain(1.1),
      this.move(view, () => underTap, 0.55, 0),
      {
        seconds: 1.1,
        start: () => {
          job.onTap()
          this.stream.mesh.material.color.set(WATER_HEX)
          this.sound.play('pour', 0.4)
        },
        run: (k) => {
          flow(tap, new THREE.Vector3(0, -0.4, 0), underTap.position.y + view.visuals!.surfaceY, k, 1.1, STREAM.radius)
          job.onLevel(k)
        },
        end: () => this.stream.hide(),
      },
      this.move(view, () => poseAt(POUR_OUT.start), 0.5, 0),
      drain(0.7),
      { seconds: 0.3, run: (k) => hold(POUR_OUT.end * (1 - ease(k))), end: job.onClean },
      this.putBack(view, view.home, 0.7),
    ]
  }

  /** Lau: áp khăn xuống vũng, chà qua lại rộng dần vào, rồi trả khăn về chỗ. `dodge` đẩy khăn ra khỏi đồ đang đứng trên vũng; `onRub` nhận tiến độ 0..1. */
  wipe(cloth: PropView, center: THREE.Vector3, radius: number, dodge: (p: THREE.Vector3) => void, onRub: (k: number) => void): Step[] {
    const reach = Math.max(0, radius - 0.03)
    const at = (k: number): Pose => ({
      position: center.clone().add(new THREE.Vector3(Math.sin(k * Math.PI * 2 * WIPE.strokes) * reach, 0.001, Math.cos(k * Math.PI * 2) * reach * 0.6)),
      rotation: new THREE.Quaternion().setFromAxisAngle(Y, 0.18 + Math.sin(k * Math.PI * 2 * WIPE.strokes) * 0.25),
    })
    const start = (): Pose => {
      const pose = at(0)
      dodge(pose.position)
      return pose
    }
    return [
      this.move(cloth, start, 0.55, 0.09),
      {
        seconds: WIPE.baseS + radius * WIPE.perMeterS,
        run: (k, dt) => {
          const pose = at(k)
          dodge(pose.position)
          // Lách qua một món đồ thì vòng quanh nó, không nhảy cóc
          pose.position.lerpVectors(cloth.root.position, pose.position, 1 - Math.exp(-WIPE.rate * dt))
          this.physics.hold(cloth.spec.id, pose.position, pose.rotation)
          onRub(k)
        },
      },
      this.putBack(cloth, cloth.home, 0.6, 0.09),
    ]
  }

  /** Giặt khăn dưới vòi rồi trả về chỗ. */
  washCloth(cloth: PropView, tap: THREE.Vector3, sinkY: number, onRinse: (k: number) => void): Step[] {
    const under: Pose = { position: tap.clone().setY(sinkY - 0.02), rotation: new THREE.Quaternion() }
    const velocity = new THREE.Vector3(0, -0.4, 0)
    return [
      this.move(cloth, () => under, 0.6, 0.06),
      {
        seconds: 1.3,
        start: () => {
          this.stream.mesh.material.color.set(WATER_HEX)
          this.sound.play('pour', 0.4)
        },
        run: (k) => {
          this.stream.update(tap, velocity, under.position.y + heightOf(cloth), 0, Math.min(1, k * 8), STREAM.radius)
          onRinse(k)
        },
        end: () => this.stream.hide(),
      },
      this.putBack(cloth, cloth.home, 0.7, 0.09),
    ]
  }

  /** Quẹt diêm: đưa hộp diêm tới cạnh miệng đèn rồi trả về. */
  strike(matchbox: PropView, mouth: THREE.Vector3, onLit: () => void): Step[] {
    const near: Pose = { position: mouth.clone().add(new THREE.Vector3(0.055, 0, 0.05)), rotation: new THREE.Quaternion().setFromAxisAngle(X, 0.5) }
    return [{ ...this.move(matchbox, () => near, 0.6), end: onLit }, this.putBack(matchbox, matchbox.home)]
  }
}
