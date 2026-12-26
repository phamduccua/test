import * as THREE from 'three/webgpu'
import type { CameraPose } from '../../engine/CameraRig'
import type { ColliderShape, PhysicsWorld } from '../../physics/PhysicsWorld'
import { LAYOUT } from '../data/layout'
import type { ShadowCaster } from '../props/ContactShadows'

const HEIGHT = 0.66
const BASE_RADIUS = 0.26
const BODY = { massKg: 6, friction: 0.4, restitution: 0.05, slides: true }
/** Khối đế nằm cao hơn sàn một chút để không cọ vào lưới tam giác của sàn. */
const SHAPES: ColliderShape[] = [
  { type: 'cylinder', radius: 0.186, halfHeight: 0.0375, y: HEIGHT - 0.0375 },
  { type: 'cylinder', radius: 0.033, halfHeight: 0.27, y: 0.33 },
  { type: 'cylinder', radius: BASE_RADIUS, halfHeight: 0.025, y: 0.04 },
]
const SEATED_EYE_Y = 1.34
/** Khoảng cách ngang từ mắt tới chỗ làm việc khi ngồi chồm tới bàn. */
const REACH = 0.72
const WORK_HEIGHT = 0.08

export interface Stool {
  id: string
  /** Vật đại diện để vật lý điều khiển; hình thật là các bản sao trong InstancedMesh. */
  object: THREE.Object3D
  home: { position: THREE.Vector3; rotation: THREE.Quaternion }
}

/** Ghế trong phòng: kéo để dời (va vào bàn, đẩy ghế khác), bấm để ngồi. */
export class Stools {
  readonly group = new THREE.Group()
  private readonly stools: Stool[]
  private readonly parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[] = []
  private readonly matrix = new THREE.Matrix4()

  constructor(model: THREE.Group, private readonly physics: PhysicsWorld) {
    this.stools = LAYOUT.tables.flatMap((t, i) => LAYOUT.stools.map(([dx, dz], k): Stool => {
      const object = new THREE.Object3D()
      object.position.set(t.x + dx!, 0, t.z + dz!)
      object.rotation.y = -(i + k * 0.7)
      return { id: `stool_${i}_${k}`, object, home: { position: object.position.clone(), rotation: object.quaternion.clone() } }
    }))
    for (const s of this.stools) physics.register(s.id, s.object, { shapes: SHAPES, ...BODY })
    model.updateMatrixWorld(true)
    model.traverse((node) => {
      const source = node as THREE.Mesh
      if (!source.isMesh) return
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, this.stools.length)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      this.parts.push({ mesh, local: source.matrixWorld.clone() })
      this.group.add(mesh)
    })
    this.sync()
  }

  get casters(): ShadowCaster[] {
    return this.stools.map((s) => ({ id: s.id, root: s.object, radius: BASE_RADIUS, height: HEIGHT }))
  }

  /** Chép vị trí từ vật lý sang hình. Gọi khi có vật chuyển động. */
  sync(): void {
    this.stools.forEach((s, i) => {
      s.object.updateMatrix()
      for (const { mesh, local } of this.parts) mesh.setMatrixAt(i, this.matrix.multiplyMatrices(s.object.matrix, local))
    })
    for (const { mesh } of this.parts) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere() // tia chuột dùng mặt cầu này để loại nhanh
    }
  }

  pick(ray: THREE.Raycaster): { stool: Stool; distance: number; point: THREE.Vector3 } | null {
    const hit = ray.intersectObjects(this.parts.map((p) => p.mesh), false)[0]
    return hit?.instanceId === undefined ? null : { stool: this.stools[hit.instanceId]!, distance: hit.distance, point: hit.point }
  }

  /** Ghế gần một điểm nhất, dùng cho nút "Ngồi vào bàn". */
  nearest(x: number, z: number): Stool {
    const d = (s: Stool) => Math.hypot(s.object.position.x - x, s.object.position.z - z)
    return this.stools.reduce((a, b) => (d(b) < d(a) ? b : a))
  }

  /** Góc nhìn của người ngồi trên ghế, hướng về chỗ làm việc của bàn gần nhất. */
  seatedView({ object: { position: p } }: Stool): CameraPose {
    const table = LAYOUT.tables.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a))
    const target = new THREE.Vector3(
      table.x + THREE.MathUtils.clamp((p.x - table.x) * 0.35, -0.5, 0.5),
      LAYOUT.table.topY + WORK_HEIGHT,
      table.z + THREE.MathUtils.clamp((p.z - table.z) * 0.24, -0.28, 0.28),
    )
    const back = new THREE.Vector3(p.x - target.x, 0, p.z - target.z)
    if (Math.abs(p.z - table.z) > LAYOUT.table.d / 2) back.x *= 0.25 // ngồi mép trước hoặc sau thì nhìn thẳng vào bàn
    back.setLength(Math.min(back.length(), REACH))
    return { position: [target.x + back.x, SEATED_EYE_Y, target.z + back.z], target: target.toArray() }
  }

  reset(): void {
    for (const s of this.stools) this.physics.rest(s.id, s.home.position, s.home.rotation)
    this.sync()
  }
}
