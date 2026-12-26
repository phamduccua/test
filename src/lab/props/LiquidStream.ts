import * as THREE from 'three/webgpu'
import { ORDER } from './labMaterials'

const RINGS = 18
const SIDES = 10
const GRAVITY = 9.81
const Z = new THREE.Vector3(0, 0, 1)

/** Dòng chất lỏng rơi: quỹ đạo ném ngang thật, thon dần khi tăng tốc (bảo toàn lưu lượng). */
export class LiquidStream {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>
  private readonly tangent = new THREE.Vector3()
  private readonly normal = new THREE.Vector3()

  constructor(refraction: boolean) {
    const geometry = new THREE.BufferGeometry()
    const index: number[] = []
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < SIDES; s++) {
        const a = r * (SIDES + 1) + s
        index.push(a, a + 1, a + SIDES + 1, a + SIDES + 1, a + 1, a + SIDES + 2)
      }
    }
    geometry.setIndex(index)
    const count = RINGS * (SIDES + 1) * 3
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count), 3).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count), 3).setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.04, ior: 1.333, side: THREE.DoubleSide })
    if (refraction) {
      material.transmission = 1
      material.thickness = 0.004
    } else {
      material.transparent = true
      material.opacity = 0.55
    }
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.renderOrder = ORDER.liquid
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.raycast = () => undefined
  }

  hide(): void {
    this.mesh.visible = false
  }

  /** Thời gian rơi từ miệng rót xuống mặt thoáng. */
  static fallTime(fromY: number, toY: number, downSpeed: number): number {
    const h = Math.max(0, fromY - toY)
    return (-downSpeed + Math.sqrt(downSpeed * downSpeed + 2 * GRAVITY * h)) / GRAVITY
  }

  /** `tail`..`head` (0..1) là đoạn quỹ đạo đang có nước: đầu dòng chạy xuống trước, đuôi dòng rời miệng sau. */
  update(origin: THREE.Vector3, velocity: THREE.Vector3, endY: number, tail: number, head: number, radius: number): void {
    this.mesh.visible = head > tail + 1e-3
    if (!this.mesh.visible) return
    const total = LiquidStream.fallTime(origin.y, endY, -velocity.y)
    const v0 = velocity.length()
    const position = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const normals = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute
    let i = 0
    for (let r = 0; r < RINGS; r++) {
      const t = (tail + (head - tail) * (r / (RINGS - 1))) * total
      this.tangent.set(velocity.x, velocity.y - GRAVITY * t, velocity.z)
      const wide = radius * Math.sqrt(v0 / this.tangent.length())
      const closing = r === 0 && tail > 0 ? 0.05 : r === RINGS - 1 && head < 1 ? 0.3 : 1
      this.normal.crossVectors(this.tangent.normalize(), Z).normalize()
      const cx = origin.x + velocity.x * t
      const cy = origin.y + velocity.y * t - (GRAVITY * t * t) / 2
      for (let s = 0; s <= SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2
        const nx = this.normal.x * Math.cos(a)
        const ny = this.normal.y * Math.cos(a)
        const nz = Math.sin(a)
        const w = wide * closing
        position.setXYZ(i, cx + nx * w, cy + ny * w, origin.z + velocity.z * t + nz * w)
        normals.setXYZ(i++, nx, ny, nz)
      }
    }
    position.needsUpdate = normals.needsUpdate = true
  }
}
