import * as THREE from 'three/webgpu'
import type { PhysicsWorld, SurfaceHit } from '../../physics/PhysicsWorld'
import { BURNER_POSITION, isVessel, RACK_POSITION } from '../data/catalog'
import { BENCH, LAYOUT } from '../data/layout'
import { heightOf, type PropView } from '../props/PropView'
import { brimY, radiusAt } from '../props/vesselGeometry'

const GRAVITY = 9.81
const STEP_S = 0.02
const MAX_FALL_S = 1
const UPRIGHT = 0.9
/** Dội khỏi thành vật rồi chảy xuống chân vật, cách ra chừng này. */
const RUN_OFF = 0.008
const { mainSink } = LAYOUT
/** Đồ đặt cố định trên bàn mà chất lỏng không đọng lại được: nó chảy xuống bàn, ra phía trước. */
const DRAINS = [
  { x: RACK_POSITION[0], z: RACK_POSITION[2], halfX: 0.132, halfZ: 0.038 },
  { x: BURNER_POSITION[0], z: BURNER_POSITION[2], halfX: 0.085, halfZ: 0.085 },
]

export type Landing<V extends PropView> =
  | { type: 'vessel'; vessel: V; y: number }
  | { type: 'sink'; y: number }
  /** `y` là chỗ dòng chảy đập vào, `point` là chỗ chất lỏng đọng lại. */
  | { type: 'surface'; point: THREE.Vector3; y: number }

/** Bám theo dòng chảy bằng tia của Rapier để biết nó rơi vào đâu. */
export class LandingTracer<V extends PropView> {
  private readonly hit: SurfaceHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 }
  private readonly up = new THREE.Vector3()

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly views: () => Iterable<V>,
    private readonly isPlugged: (view: V) => boolean,
  ) {}

  trace(origin: THREE.Vector3, velocity: THREE.Vector3, except: string): Landing<V> | null {
    const from = origin.clone()
    const to = new THREE.Vector3()
    for (let t = STEP_S; t <= MAX_FALL_S; t += STEP_S) {
      to.copy(origin).addScaledVector(velocity, t)
      to.y -= (GRAVITY * t * t) / 2
      const vessel = this.mouthBetween(from, to, except)
      if (vessel) return { type: 'vessel', vessel, y: vessel.root.position.y + Math.max(vessel.visuals!.surfaceY, 0.002) }
      if (this.physics.firstHit(from, to, except, this.hit)) return this.settle(this.hit.point.clone(), this.hit.normal.clone())
      from.copy(to)
    }
    return null
  }

  /** Bình đứng thẳng, không đậy nút, có miệng hứng đúng đoạn bay này. */
  private mouthBetween(from: THREE.Vector3, to: THREE.Vector3, except: string): V | null {
    for (const v of this.views()) {
      const { kind, id } = v.spec
      if (id === except || !isVessel(kind)) continue
      const rim = v.root.position.y + heightOf(v)
      if (from.y < rim || to.y >= rim) continue
      if (this.up.set(0, 1, 0).applyQuaternion(v.root.quaternion).y < UPRIGHT) continue
      const k = (from.y - rim) / (from.y - to.y)
      const dx = from.x + (to.x - from.x) * k - v.root.position.x
      const dz = from.z + (to.z - from.z) * k - v.root.position.z
      if (Math.hypot(dx, dz) < radiusAt(kind, brimY(kind)) && !this.isPlugged(v)) return v
    }
    return null
  }

  /** Chất lỏng chạm vào `point` thì cuối cùng đọng ở đâu. */
  settle(point: THREE.Vector3, normal: THREE.Vector3): Landing<V> | null {
    const { y } = point
    point.addScaledVector(this.up.copy(normal).setY(0), RUN_OFF)
    for (const d of DRAINS) {
      if (y > BENCH.topY + 0.25 || y < BENCH.topY - 0.01 || Math.abs(point.x - d.x) > d.halfX || Math.abs(point.z - d.z) > d.halfZ) continue
      point.z = d.z + d.halfZ + RUN_OFF
    }
    point.y += 0.004
    if (!this.physics.fixedToward(point, DOWN, 3, this.hit)) return null
    const at = this.hit.point
    if (at.y < BENCH.topY - 0.01 && Math.abs(at.x - BENCH.x - mainSink.x) < mainSink.w / 2 && Math.abs(at.z - BENCH.z - mainSink.z) < mainSink.d / 2) return { type: 'sink', y }
    return { type: 'surface', point: at.clone(), y }
  }
}

const DOWN = new THREE.Vector3(0, -1, 0)
