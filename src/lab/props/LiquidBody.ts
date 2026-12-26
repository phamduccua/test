import * as THREE from 'three/webgpu'
import { mix, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl'
import type { VesselKind } from '../data/catalog'
import { ORDER } from './labMaterials'
import { brimY, floorY, radiusAt, surfaceHeight, volumeBelow } from './vesselGeometry'

const SEGMENTS = 36
const SIDE_RINGS = 12
/** Mặt thoáng: từ mép (bám thành, dâng lên) vào tâm (phẳng). */
const SURFACE_RINGS = [1, 0.97, 0.9, 0.6, 0]
const WALL_GAP = 0.0003
const MENISCUS_RISE = 0.0011
/** Số búi xoáy trên bề ngang bình, và độ lượn của sợi màu. */
const SWIRL = { scale: 2.6, warp: 0.9 }
const MIN_UP = 0.06
const WORLD_UP = new THREE.Vector3(0, 1, 0)

/** Một vùng của khối chất lỏng. `clarity` 1 = trong suốt, 0 = đục hoàn toàn (huyền phù). */
export interface Zone {
  color: THREE.Color
  clarity: number
}

/**
 * Khối chất lỏng ôm lòng bình, có mặt khum và mặt thoáng luôn nằm ngang khi bình nghiêng.
 * Màu gồm hai vùng: nền và vệt vừa rót, ranh giới lượn thành sợi. Khi hai vùng giống nhau thì khối đồng màu.
 */
export class LiquidBody {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>
  private readonly kind: VesselKind
  private readonly up = new THREE.Vector3()
  private readonly inverse = new THREE.Quaternion()
  private readonly builtUp = new THREE.Vector3()
  private builtLevel = -1
  private readonly far = { color: uniform(new THREE.Color()), clarity: uniform(1) }
  private readonly core = { color: uniform(new THREE.Color()), clarity: uniform(1) }
  /** Chỗ chất lỏng rơi xuống (theo hệ của bình), độ lan 0..1,5 và pha chuyển động của sợi màu. */
  private readonly entry = uniform(new THREE.Vector3())
  private readonly spread = uniform(0)
  private readonly phase = uniform(0)

  constructor(kind: VesselKind, refraction: boolean) {
    this.kind = kind
    const rings = SIDE_RINGS + SURFACE_RINGS.length
    const index: number[] = []
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const a = r * (SEGMENTS + 1) + s
        const b = a + SEGMENTS + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(index)
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings * (SEGMENTS + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.03, ior: 1.333, thickness: refraction ? 0.02 : 0, depthWrite: false })
    const size = radiusAt(kind, floorY(kind) + 0.01)
    const p = positionLocal.sub(this.entry).div(size)
    const q = p.mul(SWIRL.scale)
    const bent = q.add(sin(q.yzx.mul(1.7).add(vec3(this.phase, this.phase.mul(-0.7), this.phase.mul(0.5)))).mul(SWIRL.warp))
    const threads = sin(bent.x.mul(1.9)).mul(sin(bent.y.mul(1.3).add(1.2))).add(sin(bent.z.mul(2.3).add(bent.x)).mul(0.5))
    const reach = vec3(p.x, p.y.mul(0.45), p.z).length() // chất rót vào có đà nên lan xuống sâu hơn sang ngang
    const inPlume = smoothstep(-0.3, 0.3, this.spread.mul(2.2).sub(reach).add(threads.mul(0.42)))
    material.colorNode = mix(this.far.color, this.core.color, inPlume)
    const clarity = mix(this.far.clarity, this.core.clarity, inPlume)
    material.roughnessNode = clarity.oneMinus().mul(0.35).add(0.03)
    if (refraction) material.transmissionNode = clarity.max(0.001)
    else {
      material.transparent = true
      material.opacityNode = clarity.mul(0.62).oneMinus()
    }
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.renderOrder = ORDER.liquid
    this.mesh.visible = false
    this.mesh.raycast = () => undefined
  }

  setAppearance(far: Zone, core: Zone): void {
    this.far.color.value.copy(far.color)
    this.far.clarity.value = far.clarity
    this.core.color.value.copy(core.color)
    this.core.clarity.value = core.clarity
  }

  /** Vệt màu toả ra từ `entry`, lan tới `spread`; `phase` làm các sợi màu trôi chậm. */
  setPlume(entry: THREE.Vector3, spread: number, phase: number): void {
    this.entry.value.copy(entry)
    this.spread.value = spread
    this.phase.value = phase
  }

  /** Dựng lại hình khi mực nước hoặc độ nghiêng đổi đủ thấy. */
  setLevel(level: number, orientation: THREE.Quaternion): void {
    this.mesh.visible = level > floorY(this.kind) + 2e-4
    if (!this.mesh.visible) return
    this.up.copy(WORLD_UP).applyQuaternion(this.inverse.copy(orientation).invert())
    if (Math.abs(level - this.builtLevel) < 2e-5 && this.up.distanceToSquared(this.builtUp) < 1e-6) return
    this.builtLevel = level
    this.builtUp.copy(this.up)
    this.rebuild(level)
  }

  private rebuild(level: number): void {
    const { kind, up } = this
    const bottom = floorY(kind)
    const brim = brimY(kind)
    const position = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    // Nghiêng thì mặt thoáng là mặt phẳng ngang chứa đúng thể tích cũ, không phải mực cũ xoay theo
    const tilt = Math.acos(THREE.MathUtils.clamp(up.y, -1, 1))
    const height = tilt < 0.02 ? level : surfaceHeight(kind, volumeBelow(kind, level), tilt)
    const rise = Math.max(up.y, MIN_UP)
    const surfaceAt = (x: number, z: number) => THREE.MathUtils.clamp((height - up.x * x - up.z * z) / rise, bottom, brim)
    /** Chỗ mặt thoáng gặp thành bình ở hướng (c, n). */
    const wallAt = (c: number, n: number): number => {
      const slope = up.x * c + up.z * n
      let lo = bottom
      let hi = brim
      for (let k = 0; k < 14; k++) {
        const y = (lo + hi) / 2
        if (y * rise + radiusAt(kind, y) * slope <= height) lo = y
        else hi = y
      }
      return lo
    }
    const tops = Array.from({ length: SEGMENTS + 1 }, (_, s) => wallAt(Math.cos((s / SEGMENTS) * Math.PI * 2), Math.sin((s / SEGMENTS) * Math.PI * 2)))
    let v = 0
    for (let r = 0; r < SIDE_RINGS + SURFACE_RINGS.length; r++) {
      for (let s = 0; s <= SEGMENTS; s++) {
        const a = (s / SEGMENTS) * Math.PI * 2
        const c = Math.cos(a)
        const n = Math.sin(a)
        const top = tops[s]!
        if (r < SIDE_RINGS) {
          const t = r / (SIDE_RINGS - 1)
          const y = bottom + WALL_GAP + (top + MENISCUS_RISE - bottom) * t * t
          const radius = r === 0 ? 0 : Math.max(0, radiusAt(kind, y) - WALL_GAP)
          position.setXYZ(v++, c * radius, y, n * radius)
        } else {
          const f = SURFACE_RINGS[r - SIDE_RINGS]!
          const radius = Math.max(0, radiusAt(kind, top) - WALL_GAP) * f
          const cling = f > 0.89 ? MENISCUS_RISE * ((f - 0.89) / 0.11) ** 2 : 0
          position.setXYZ(v++, c * radius, surfaceAt(c * radius, n * radius) + cling, n * radius)
        }
      }
    }
    position.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
    this.mesh.geometry.computeBoundingSphere()
  }
}
