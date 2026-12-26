import * as THREE from 'three/webgpu'
import { attribute, float, smoothstep, uniform } from 'three/tsl'
import { describe, mix, step as stepKinetics, type Mixture } from '../../chem/index'
import type { PhysicsWorld, SurfaceHit } from '../../physics/PhysicsWorld'
import { cool, decant } from '../experiment/mixtures'
import { areaOf, FILM_M, puddleRadii } from '../experiment/puddleShape'
import { ORDER } from './labMaterials'
import { lookOf } from './liquidLook'

const DIRS = 64
/** Khoảng cách từ mép vào trong của từng vòng lưới; mép dốc rồi phẳng dần như giọt nước thật. */
const INSETS = [0, 0.0005, 0.0013, 0.0026, 0.0045, 0.007]
const RINGS = INSETS.length + 2
const EDGE = INSETS[INSETS.length - 1]!
const LIFT = 0.0007
const MAX_REACH = 0.45
const PROBE_STEP = 0.012
/** Mặt đỡ thấp đi quá mức này là đã ra khỏi mép. */
const LEDGE = 0.004
const SAME_LEVEL = 0.003
const SPREAD_RATE = 4
const GONE_ML = 0.15
const BUBBLES = 60
const DOWN = new THREE.Vector3(0, -1, 0)
const angles = Array.from({ length: DIRS }, (_, i) => (i / DIRS) * Math.PI * 2)

const bubbleGeometry = new THREE.SphereGeometry(1, 8, 6)

export interface PuddleSpot {
  point: THREE.Vector3
  mixture: Mixture
}

/** Vũng chất lỏng trên một mặt phẳng. Là một hỗn hợp thật nên vẫn phản ứng, sủi bọt và đổi màu. */
export class Puddle {
  readonly group = new THREE.Group()
  readonly center: THREE.Vector3
  mixture: Mixture
  private readonly limits: number[]
  private readonly isEdge: boolean[]
  private readonly noise: number[]
  private readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>
  private readonly bubbles: THREE.InstancedMesh
  private readonly strength = uniform(0)
  private readonly color = new THREE.Color()
  private readonly dummy = new THREE.Object3D()
  private strengthGoal = 0
  private radii: number[] = angles.map(() => 0)
  private shownMl = 0
  private bubbling = 0
  private clock = 0
  private fresh = true

  constructor(center: THREE.Vector3, mixture: Mixture, reach: { limits: number[]; isEdge: boolean[] }, shine: THREE.Material) {
    this.center = center.clone()
    this.mixture = mixture
    this.limits = reach.limits
    this.isEdge = reach.isEdge
    const seed = Math.random() * 6.28
    this.noise = angles.map((a) => 1 + 0.1 * Math.sin(2 * a + seed) + 0.07 * Math.sin(3 * a - seed * 2) + 0.035 * Math.sin(7 * a + seed * 3))
    const geometry = new THREE.BufferGeometry()
    const index: number[] = []
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < DIRS; s++) {
        const a = r * DIRS + s
        const b = r * DIRS + ((s + 1) % DIRS)
        index.push(a, a + DIRS, b, b, a + DIRS, b + DIRS)
      }
    }
    geometry.setIndex(index)
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * DIRS * 3), 3).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('film', new THREE.BufferAttribute(new Float32Array(RINGS * DIRS), 1).setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.04, ior: 1.333, transparent: true, depthWrite: false })
    material.userData.onSurface = true
    // Lớp nước ở mép cong nên giữ ánh sáng lại: mép hơi sẫm hơn lòng vũng
    const film = attribute<'float'>('film', 'float')
    material.opacityNode = smoothstep(0, 0.3, film).mul(this.strength).mul(float(1.35).sub(smoothstep(0.5, 1, film).mul(0.35))).min(0.96)
    this.body = new THREE.Mesh(geometry, material)
    this.body.renderOrder = ORDER.puddle
    this.body.receiveShadow = true
    const gloss = new THREE.Mesh(geometry, shine)
    gloss.renderOrder = ORDER.puddle + 0.1
    gloss.raycast = () => undefined
    this.bubbles = new THREE.InstancedMesh(bubbleGeometry, new THREE.MeshStandardNodeMaterial({ color: 0xf2f7f9, roughness: 0.12 }), BUBBLES)
    this.bubbles.frustumCulled = false
    this.bubbles.visible = false
    this.bubbles.raycast = () => undefined
    this.group.add(this.body, gloss, this.bubbles)
    this.group.position.copy(center)
    this.group.position.y += LIFT
    this.sync()
  }

  get ml(): number {
    return this.mixture.volumeL * 1000
  }

  /** Bán kính vũng (khi đã loang xong) theo hướng tới (x, z). */
  radiusTowards(x: number, z: number, radii = this.settledRadii()): number {
    const a = Math.atan2(z - this.center.z, x - this.center.x)
    return radii[Math.round(((a + Math.PI * 2) / (Math.PI * 2)) * DIRS) % DIRS]!
  }

  settledRadii(): number[] {
    return puddleRadii(this.ml, this.limits, this.noise)
  }

  /** Lượng (mL) không còn chỗ chứa và nơi nó chảy qua mép; null nếu vũng vẫn nằm gọn. */
  excess(): { ml: number; over: THREE.Vector3 } | null {
    const ml = this.ml - areaOf(this.settledRadii()) * FILM_M * 1e6
    if (ml < 0.5) return null
    let best = -1
    this.isEdge.forEach((edge, i) => {
      if (edge && (best < 0 || this.limits[i]! < this.limits[best]!)) best = i
    })
    if (best < 0) return null
    const r = this.limits[best]! + 0.01
    return { ml, over: new THREE.Vector3(this.center.x + Math.cos(angles[best]!) * r, this.center.y, this.center.z + Math.sin(angles[best]!) * r) }
  }

  sync(): void {
    const look = lookOf(this.mixture)
    this.bubbling = describe(this.mixture).gasBubbling
    this.color.copy(look.solution).lerp(look.precipitate, Math.min(1, look.turbidity * 1.15))
    // Màng chỉ dày 2 mm nên dung dịch trong, dù có màu, vẫn thấy mặt bàn; chỉ kết tủa mới che kín.
    // Nước không màu thì làm mặt bàn bên dưới sẫm đi như bàn ướt.
    this.color.lerp(WET, (1 - Math.max(look.tint * 0.8, look.turbidity)) * 0.75)
    this.strengthGoal = Math.max(0.13 + 0.35 * Math.sqrt(look.tint), 0.13 + 0.67 * Math.sqrt(look.turbidity))
  }

  update(dt: number): boolean {
    const k = this.fresh ? 1 : 1 - Math.exp(-SPREAD_RATE * dt)
    const gap = this.ml - this.shownMl
    const colorGap = Math.abs(this.strengthGoal - this.strength.value) + Math.abs(this.color.r - this.body.material.color.r) + Math.abs(this.color.g - this.body.material.color.g) + Math.abs(this.color.b - this.body.material.color.b)
    this.body.material.color.lerp(this.color, k)
    this.strength.value += (this.strengthGoal - this.strength.value) * k
    if (Math.abs(gap) > 0.02) {
      this.shownMl += gap * (1 - Math.exp(-SPREAD_RATE * dt))
      this.radii = puddleRadii(this.shownMl, this.limits, this.noise)
      this.rebuild()
    }
    this.fresh = false
    this.updateBubbles(dt)
    return Math.abs(gap) > 0.02 || colorGap > 0.01 || this.bubbles.visible
  }

  private rebuild(): void {
    const position = this.body.geometry.getAttribute('position') as THREE.BufferAttribute
    const film = this.body.geometry.getAttribute('film') as THREE.BufferAttribute
    let v = 0
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < DIRS; s++) {
        const full = this.radii[s]!
        const scale = Math.min(1, full / (EDGE * 2.5)) // vũng bé tí thì mép cũng thu nhỏ theo
        const inset = (INSETS[r] ?? EDGE) * scale
        const share = r < INSETS.length ? 1 : r === INSETS.length ? 0.5 : 0
        const radius = Math.max(0, full - inset) * share
        const depth = Math.sqrt(1 - (1 - inset / (EDGE * scale + 1e-9)) ** 2)
        position.setXYZ(v, Math.cos(angles[s]!) * radius, depth * FILM_M * 0.8 * scale, Math.sin(angles[s]!) * radius)
        film.setX(v++, depth)
      }
    }
    position.needsUpdate = film.needsUpdate = true
    this.body.geometry.computeVertexNormals()
    this.body.geometry.computeBoundingSphere()
  }

  private updateBubbles(dt: number): void {
    this.bubbles.visible = this.bubbling > 0.002 && this.shownMl > 0.3
    if (!this.bubbles.visible) return
    this.clock += dt
    const alive = Math.ceil(BUBBLES * Math.min(1, 0.15 + this.bubbling))
    this.bubbles.count = alive
    for (let i = 0; i < alive; i++) {
      const life = this.clock * (0.5 + hash(i, 1) * 0.8) + hash(i, 2)
      const born = Math.floor(life)
      const s = Math.floor(hash(i + born * 7, 3) * DIRS) % DIRS
      const r = Math.sqrt(hash(i + born * 7, 4)) * this.radii[s]! * 0.92
      this.dummy.position.set(Math.cos(angles[s]!) * r, FILM_M * 0.7, Math.sin(angles[s]!) * r)
      this.dummy.scale.setScalar((0.0005 + hash(i, 5) * 0.0011) * Math.sin((life - born) * Math.PI) + 1e-5)
      this.dummy.updateMatrix()
      this.bubbles.setMatrixAt(i, this.dummy.matrix)
    }
    this.bubbles.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.body.geometry.dispose()
    this.body.material.dispose()
    ;(this.bubbles.material as THREE.Material).dispose()
    this.bubbles.dispose()
  }
}

const combine = (a: Mixture, b: Mixture): Mixture => mix(a, b, { heated: false, temperatureC: a.temperatureC }).mixtureAfter

const WET = new THREE.Color('#4a5358')
const hash = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** Mọi vũng trong phòng: loang tới vật cản và mép bàn (Rapier), nhập vào nhau khi chạm, tràn qua mép, lau được. */
export class Puddles {
  readonly group = new THREE.Group()
  private readonly physics: PhysicsWorld
  private readonly shine: THREE.Material
  private readonly list = new Set<Puddle>()
  private readonly hit: SurfaceHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 }

  constructor(physics: PhysicsWorld, reflection: THREE.Material) {
    this.physics = physics
    this.shine = reflection.clone()
    this.shine.userData.onSurface = true
  }

  get all(): Iterable<Puddle> {
    return this.list
  }

  /**
   * Đổ `mixture` xuống điểm `point` trên một mặt phẳng: nhập vào vũng đang có ở đó (và phản ứng) hoặc thành vũng mới.
   * Trả về vũng nhận, chất trong những vũng khác vừa loang chạm phải (`met`), và phần tràn qua mép để nơi gọi cho rơi tiếp.
   */
  add(point: THREE.Vector3, mixture: Mixture): { puddle: Puddle; met: Mixture | null; excess: PuddleSpot | null } {
    let puddle = this.at(point, 0.008)
    if (puddle) puddle.mixture = combine(puddle.mixture, mixture)
    else {
      puddle = new Puddle(point, mixture, this.reach(point), this.shine)
      this.list.add(puddle)
      this.group.add(puddle.group)
    }
    const joined = this.join(puddle)
    puddle = joined.puddle
    let excess: PuddleSpot | null = null
    const over = puddle.excess()
    if (over) {
      const { poured, left } = decant(puddle.mixture, over.ml, 1)
      puddle.mixture = left
      excess = { point: over.over, mixture: poured }
    }
    puddle.sync()
    return { puddle, met: joined.met, excess }
  }

  /** Vũng phủ lên điểm này, tính rộng thêm `margin`. */
  at(point: THREE.Vector3, margin = 0): Puddle | null {
    for (const p of this.list) {
      if (Math.abs(p.center.y - point.y) > SAME_LEVEL) continue
      if (Math.hypot(point.x - p.center.x, point.z - p.center.z) < p.radiusTowards(point.x, point.z) + margin) return p
    }
    return null
  }

  /** Hai vũng lan chạm nhau thì vũng nhỏ nhập vào vũng lớn. */
  private join(puddle: Puddle): { puddle: Puddle; met: Mixture | null } {
    let met: Mixture | null = null
    let main = puddle
    for (const other of [...this.list]) {
      if (other === main || Math.abs(other.center.y - main.center.y) > SAME_LEVEL) continue
      const { x, z } = other.center
      const gap = Math.hypot(x - main.center.x, z - main.center.z)
      if (gap > main.radiusTowards(x, z) + other.radiusTowards(main.center.x, main.center.z)) continue
      const [big, small] = main.ml >= other.ml ? [main, other] : [other, main]
      met = met ? combine(met, other.mixture) : other.mixture
      big.mixture = combine(big.mixture, small.mixture)
      this.remove(small)
      main = big
    }
    return { puddle: main, met }
  }

  /** Từ tâm loang được bao xa theo từng hướng: chạm vật cản cố định thì dừng, hết mặt đỡ thì là mép. */
  private reach(center: THREE.Vector3): { limits: number[]; isEdge: boolean[] } {
    const limits: number[] = []
    const isEdge: boolean[] = []
    const from = center.clone()
    const dir = new THREE.Vector3()
    const probe = new THREE.Vector3()
    from.y += 0.0015
    const supported = (r: number): boolean => {
      probe.copy(center).addScaledVector(dir, r).setY(center.y + 0.002)
      return this.physics.fixedToward(probe, DOWN, 0.002 + LEDGE, this.hit)
    }
    for (const a of angles) {
      dir.set(Math.cos(a), 0, Math.sin(a))
      const wall = this.physics.fixedToward(from, dir, MAX_REACH, this.hit) ? this.hit.distance : MAX_REACH
      let good = 0
      let bad = Infinity
      for (let r = PROBE_STEP; r < wall; r += PROBE_STEP) {
        if (supported(r)) good = r
        else {
          bad = r
          break
        }
      }
      if (bad === Infinity) {
        limits.push(Math.max(0.002, wall - 0.0005))
        isEdge.push(false)
        continue
      }
      for (let k = 0; k < 4; k++) {
        const mid = (good + bad) / 2
        if (supported(mid)) good = mid
        else bad = mid
      }
      limits.push(Math.max(0.002, good))
      isEdge.push(true)
    }
    return { limits, isEdge }
  }

  /** Khăn có nửa bề ngang `half` tại `point` thấm đi tối đa `ml`. Trả về màu phần vừa thấm, null nếu không chạm vũng nào. */
  wipe(point: THREE.Vector3, half: number, ml: number): { color: THREE.Color; dried: boolean } | null {
    const p = this.at(point, half)
    return p && this.absorb(p, ml)
  }

  absorb(p: Puddle, ml: number): { color: THREE.Color; dried: boolean } {
    const color = lookOf(p.mixture)
    const left = decant(p.mixture, ml, 1).left
    const dried = left.volumeL * 1000 < GONE_ML
    if (dried) this.remove(p)
    else {
      p.mixture = left
      p.sync()
    }
    return { color: color.solution.lerp(color.precipitate, Math.min(1, color.turbidity)), dried }
  }

  has(p: Puddle): boolean {
    return this.list.has(p)
  }

  pick(ray: THREE.Raycaster): { puddle: Puddle; distance: number } | null {
    let best: { puddle: Puddle; distance: number } | null = null
    for (const puddle of this.list) {
      const hit = ray.intersectObject(puddle.group, true)[0]
      if (hit && hit.distance < (best?.distance ?? Infinity)) best = { puddle, distance: hit.distance }
    }
    return best
  }

  update(dt: number): boolean {
    let busy = false
    for (const p of this.list) {
      let m = p.mixture
      if (m.kinetic || (m.solutes.H2O2 ?? 0) > 1e-9) m = stepKinetics(m, dt).mixture
      m = cool(m, dt)
      if (m !== p.mixture) {
        p.mixture = m
        p.sync()
      }
      if (p.update(dt)) busy = true
    }
    return busy
  }

  private remove(p: Puddle): void {
    this.list.delete(p)
    this.group.remove(p.group)
    p.dispose()
  }

  clear(): void {
    for (const p of [...this.list]) this.remove(p)
  }
}
