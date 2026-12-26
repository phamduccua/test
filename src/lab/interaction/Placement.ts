import * as THREE from 'three/webgpu'
import type { PhysicsWorld, SurfaceHit } from '../../physics/PhysicsWorld'
import { BURNER_POSITION, KINDS, RACK_HOLES, RACK_POSITION } from '../data/catalog'
import type { PropView } from '../props/PropView'

const MAX_REACH = 9
const GAP = 0.004
/** Hai vật lệch độ cao quá mức này thì nằm trên hai mặt khác nhau, không vướng nhau. */
const SAME_LEVEL = 0.12
const BURNER_RADIUS = 0.09
const RACK_HALF = { x: 0.132, z: 0.038 }
const HOLE_REACH = 0.075
/** Độ cao mặt trên của giá so với mặt bàn. */
export const RACK_TOP = 0.102
const FLAT = 0.9

export interface Aim {
  point: THREE.Vector3
  ok: boolean
}

/** Tìm chỗ đặt hợp lệ cho bình, chai, lọ: trên mặt phẳng, không đè lên vật khác, không chìa ra khỏi mép. */
export class Placement {
  private readonly hit: SurfaceHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 }
  private readonly probe = new THREE.Vector3()

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly items: () => Iterable<PropView>,
  ) {}

  /** Chỗ con trỏ đang nhắm tới; `ok` là đặt được. Null khi con trỏ ở ngoài phòng. */
  aim(item: PropView, ray: THREE.Ray): Aim | null {
    if (item.spec.kind === 'test_tube') {
      const hole = this.holeAlong(item, ray)
      if (hole) return { point: hole, ok: true }
    }
    if (!this.physics.surfaceAlong(ray, MAX_REACH, this.hit)) return null
    const radius = KINDS[item.spec.kind].radius
    const p = this.hit.point.clone()
    if (this.hit.normal.y < FLAT) return { point: p.addScaledVector(this.hit.normal, radius), ok: false }
    if (item.spec.kind === 'test_tube') return { point: p, ok: false }
    const wanted = p.clone()
    for (let i = 0; i < 8 && this.pushOut(item, p, radius); i++);
    const placed = this.pushOut(item, p, radius) ? null : this.settle(item, p, radius)
    return placed ? { point: placed, ok: true } : { point: wanted, ok: false }
  }

  /** Điểm thả cho vật nhỏ: chỗ con trỏ chỉ tới, lách khỏi đồ đang đứng đó để không rơi trúng. */
  aimLoose(item: PropView, ray: THREE.Ray): Aim | null {
    if (!this.physics.surfaceAlong(ray, MAX_REACH, this.hit)) return null
    const p = this.hit.point.clone()
    if (this.hit.normal.y < FLAT) return { point: p.addScaledVector(this.hit.normal, 0.03), ok: false }
    const radius = Math.min(KINDS[item.spec.kind].radius, 0.02)
    for (let i = 0; i < 8 && this.pushOut(item, p, radius); i++);
    return { point: p, ok: true }
  }

  /** Dời `p` ra khỏi mọi thứ đang đứng quanh đó, để vật trượt sát mặt bàn không đi xuyên đồ khác. */
  dodge(item: PropView, p: THREE.Vector3): void {
    for (let i = 0; i < 8 && this.pushOut(item, p, KINDS[item.spec.kind].radius); i++);
  }

  /** Đẩy điểm đặt ra khỏi vật đang vướng; trả về true nếu có vướng. */
  private pushOut(item: PropView, p: THREE.Vector3, radius: number): boolean {
    const away = (x: number, z: number, other: number): boolean => {
      const need = radius + other + GAP
      const dx = p.x - x
      const dz = p.z - z
      const d = Math.hypot(dx, dz)
      if (d >= need) return false
      const k = (need + 1e-4) / Math.max(d, 1e-6)
      p.x = d < 1e-6 ? x : x + dx * k
      p.z = d < 1e-6 ? z + need + 1e-4 : z + dz * k
      return true
    }
    let hit = false
    for (const o of this.items()) {
      if (o === item) continue
      // Tránh cả chỗ đang để dành cho bình tạm nhấc đi (vd. đang đun trên kiềng)
      const spots = KINDS[o.spec.kind].loose ? [o.root.position] : [o.root.position, o.home.position]
      for (const at of spots) if (Math.abs(at.y - p.y) < SAME_LEVEL && away(at.x, at.z, KINDS[o.spec.kind].radius)) hit = true
    }
    if (Math.abs(BURNER_POSITION[1] - p.y) < 0.25 && away(BURNER_POSITION[0], BURNER_POSITION[2], BURNER_RADIUS)) hit = true
    if (Math.abs(RACK_POSITION[1] - p.y) < 0.15) {
      const qx = THREE.MathUtils.clamp(p.x, RACK_POSITION[0] - RACK_HALF.x, RACK_POSITION[0] + RACK_HALF.x)
      const qz = THREE.MathUtils.clamp(p.z, RACK_POSITION[2] - RACK_HALF.z, RACK_POSITION[2] + RACK_HALF.z)
      if (qx === p.x && qz === p.z) {
        p.z = RACK_POSITION[2] + RACK_HALF.z + radius + GAP + 1e-4
        hit = true
      } else if (away(qx, qz, 0)) hit = true
    }
    return hit
  }

  /** Hạ xuống mặt đỡ và kiểm tra bốn phía chân đều có chỗ tựa. */
  private settle(item: PropView, p: THREE.Vector3, radius: number): THREE.Vector3 | null {
    const below = (dx: number, dz: number, reach: number) =>
      this.physics.surfaceBelow(item.spec.id, this.probe.set(p.x + dx, p.y + 0.02, p.z + dz), reach, this.hit)
    if (!below(0, 0, 0.4)) return null
    p.y = this.hit.point.y
    const r = radius * 0.7
    return below(r, 0, 0.03) && below(-r, 0, 0.03) && below(0, r, 0.03) && below(0, -r, 0.03) ? p : null
  }

  /** Lỗ còn trống trên giá ống nghiệm. */
  freeHoles(item: PropView): THREE.Vector3[] {
    const taken = [...this.items()].filter((o) => o !== item && o.spec.kind === 'test_tube').map((o) => o.home.position)
    return RACK_HOLES.map((h) => new THREE.Vector3(...h)).filter((p) => !taken.some((t) => t.distanceTo(p) < 0.01))
  }

  /** Lỗ trống nằm gần đường ngắm nhất: chỉ cần trỏ quanh giá, không phải trúng đúng lỗ. */
  private holeAlong(item: PropView, ray: THREE.Ray): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null
    let reach = HOLE_REACH
    const nearest = new THREE.Vector3()
    for (const p of this.freeHoles(item)) {
      const top = p.clone().setY(RACK_POSITION[1] + RACK_TOP)
      const d = Math.sqrt(ray.distanceSqToSegment(p, top, undefined, nearest))
      // Trong tầm thì ưu tiên theo khoảng cách tới miệng lỗ, để chọn đúng lỗ mắt đang nhìn
      if (d > HOLE_REACH) continue
      const toMouth = Math.sqrt(ray.distanceSqToPoint(top)) * 0.5 + d * 0.5
      if (toMouth >= reach) continue
      reach = toMouth
      best = p
    }
    return best
  }
}
