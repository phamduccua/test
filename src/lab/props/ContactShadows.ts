import * as THREE from 'three/webgpu'
import { attribute, float, length, max, positionLocal, smoothstep, uv, varying, vec2 } from 'three/tsl'
import type { PhysicsWorld, SurfaceHit } from '../../physics/PhysicsWorld'
import { ORDER } from './labMaterials'

export interface ShadowCaster {
  id: string
  root: THREE.Object3D
  radius: number
  height: number
  /** Độ đậm so với vật đặc; đồ thủy tinh trong cho gần hết ánh sáng đi qua. Mặc định 1. */
  density?: number
}

const FADE_DISTANCE = 0.16
const MAX_OPACITY = 0.62
const LIFT = 0.0006
const Y_AXIS = new THREE.Vector3(0, 1, 0)

/**
 * Bóng tiếp xúc mềm: mỗi dụng cụ có một vệt tối ôm sát chân, nhoè và nhạt dần khi nhấc lên.
 * Rapier bắn tia xuống tìm mặt đỡ nên vệt nằm đúng trên bàn, bục, kệ, ghế hay sàn.
 * Toàn bộ là một InstancedMesh (một draw call).
 */
export class ContactShadows {
  readonly mesh: THREE.InstancedMesh
  private readonly casters: ShadowCaster[]
  private readonly physics: PhysicsWorld
  /** x: nửa chiều dài / nửa cạnh tấm, y: nửa chiều rộng / nửa cạnh, z: độ nhoè, w: độ đậm. */
  private readonly params: THREE.InstancedBufferAttribute
  private readonly hit: SurfaceHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 }
  private readonly axis = new THREE.Vector3()
  private readonly center = new THREE.Vector3()
  private readonly matrix = new THREE.Matrix4()
  private readonly tilt = new THREE.Quaternion()
  private readonly turn = new THREE.Quaternion()
  private readonly scale = new THREE.Vector3()

  constructor(casters: ShadowCaster[], physics: PhysicsWorld) {
    this.casters = casters
    this.physics = physics
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(casters.length * 4), 4)
    this.params.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('shadowParams', this.params)

    const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false })
    material.userData.onSurface = true
    const p = varying(attribute<'vec4'>('shadowParams', 'vec4'))
    const local = uv().sub(0.5).mul(2)
    // Khoảng cách tới hình viên thuốc: chân tròn của cốc và đũa nằm dài dùng chung một công thức
    const d = length(vec2(max(local.x.abs().sub(max(p.x.sub(p.y), 0)), 0), local.y)).sub(p.y)
    material.opacityNode = float(1).sub(smoothstep(p.z.negate().mul(0.55), p.z, d)).mul(p.w)
    material.positionNode = positionLocal

    this.mesh = new THREE.InstancedMesh(geometry, material, casters.length)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = ORDER.contactShadow
    this.mesh.raycast = () => undefined
  }

  update(): void {
    this.casters.forEach((c, i) => this.place(c, i))
    this.mesh.instanceMatrix.needsUpdate = true
    this.params.needsUpdate = true
  }

  private place(c: ShadowCaster, i: number): void {
    this.axis.copy(Y_AXIS).applyQuaternion(c.root.quaternion)
    this.center.copy(c.root.position).addScaledVector(this.axis, c.height / 2)
    const lying = Math.hypot(this.axis.x, this.axis.z)
    // Điểm thấp nhất của vật: đứng thì là đáy, nằm thì là thân
    const reach = (c.height / 2) * Math.abs(this.axis.y) + c.radius * lying
    if (!this.physics.surfaceBelow(c.id, this.center, reach + FADE_DISTANCE, this.hit)) {
      this.params.setW(i, 0)
      return
    }
    const gap = Math.max(0, this.hit.distance - reach)
    const closeness = Math.max(0, 1 - gap / FADE_DISTANCE)
    const half = { long: c.radius + (c.height / 2) * lying, wide: c.radius }
    const soft = Math.min(c.radius, 0.03) * 0.5 + 0.003 + gap * 0.35
    const extent = half.long + soft

    this.tilt.setFromUnitVectors(Y_AXIS, this.hit.normal)
    this.turn.setFromAxisAngle(Y_AXIS, lying > 1e-3 ? Math.atan2(-this.axis.z, this.axis.x) : 0)
    this.matrix.compose(
      this.hit.point.addScaledVector(this.hit.normal, LIFT),
      this.tilt.multiply(this.turn),
      this.scale.set(extent, 1, extent),
    )
    this.mesh.setMatrixAt(i, this.matrix)
    this.params.setXYZW(i, half.long / extent, half.wide / extent, soft / extent, MAX_OPACITY * (c.density ?? 1) * closeness * closeness)
  }
}
