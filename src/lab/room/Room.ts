import * as THREE from 'three/webgpu'
import { texture as textureNode, uv, vec2 } from 'three/tsl'
import type { AssetLoader } from '../../engine/assetLoader'
import type { LabEngine } from '../../engine/LabEngine'
import type { PhysicsWorld } from '../../physics/PhysicsWorld'
import { BENCH, LAYOUT } from '../data/layout'
import { RoomMaterials } from './roomMaterials'
import { Stools } from './Stools'

const ROOM_MODEL = '/models/lab_room.glb'
/** Trần và lam gỗ: đồ vật không bao giờ chạm tới, bỏ khỏi vật lý cho nhẹ. */
const NO_COLLISION = new Set(['Mat_OakCeiling', 'Mat_Ceiling', 'Mat_Duct'])
const BACKDROP = { radius: 15, brightness: 1.7, eyeY: 1.4 }
const SUN = { color: 0xffd7a3, intensity: 5 }
const LAMP = { color: 0xfff1e0, intensity: 3.4, y: 2.28 }

/** Lightmap dùng chung bộ UV với AO nướng sẵn; số kênh do Blender quyết định nên đọc từ GLB. */
function bakeChannel(glb: THREE.Group): number {
  let channel = -1
  glb.traverse((n) => {
    const ao = ((n as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.aoMap
    if (ao) channel = ao.channel
  })
  if (channel < 0) throw new Error(`${ROOM_MODEL} không có AO nướng sẵn, không biết UV của lightmap`)
  return channel
}

/** Phòng tĩnh: GLB nướng sẵn, ghế, phong cảnh, nắng, đèn bàn chính và môi trường phản chiếu. */
export class Room {
  stools!: Stools
  private readonly shadowLights: (THREE.DirectionalLight | THREE.SpotLight)[] = []
  private environment: THREE.RenderTarget | null = null

  constructor(
    private readonly engine: LabEngine,
    private readonly assets: AssetLoader,
    private readonly physics: PhysicsWorld,
  ) {}

  async load(): Promise<void> {
    const [glb, lightTexture, lightInfo, stool, outdoor] = await Promise.all([
      this.assets.model(ROOM_MODEL),
      this.assets.texture('/models/lab_room_light.webp', { gltfUv: true }),
      fetch('/models/lab_room_light.json').then((r) => r.json() as Promise<{ scale: number }>),
      this.assets.model('/models/stool.glb'),
      this.assets.texture('/models/outdoor.webp'),
    ])
    lightTexture.channel = bakeChannel(glb)
    const anisotropy = Math.min(8, this.engine.renderer.getMaxAnisotropy())
    this.addShell(glb, new RoomMaterials({ texture: lightTexture, scale: lightInfo.scale }, anisotropy))
    this.stools = new Stools(stool, this.physics)
    this.engine.scene.add(this.stools.group)
    this.addBackdrop(outdoor)
    this.addLights()
  }

  private addShell(glb: THREE.Group, materials: RoomMaterials): void {
    glb.updateMatrixWorld(true)
    glb.traverse((node) => {
      const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      if (!mesh.isMesh) return
      const sourceName = mesh.material.name
      const isStatic = mesh.material.aoMap !== null
      mesh.material = materials.convert(mesh.material) as THREE.MeshStandardMaterial
      mesh.matrixAutoUpdate = false
      if (!isStatic) return
      mesh.receiveShadow = true
      mesh.castShadow = true
      if (!NO_COLLISION.has(sourceName)) this.addCollision(mesh)
    })
    this.engine.scene.add(glb)
    // Tấm dày dưới sàn và quanh phòng: chặn vật nhỏ bay nhanh lọt qua lưới mỏng
    const { x0, prepX1, z0, z1, h } = LAYOUT.room
    const cx = (x0 + prepX1) / 2
    const cz = (z0 + z1) / 2
    this.physics.addStaticBox([cx, -0.25, cz], [prepX1 - x0 + 1, 0.5, z1 - z0 + 1])
    this.physics.addStaticBox([x0 - 0.25, h / 2, cz], [0.3, h, z1 - z0])
    this.physics.addStaticBox([LAYOUT.room.x1 + 0.03, h / 2, (LAYOUT.room.glassZ0 + z1) / 2], [0.04, h, z1 - LAYOUT.room.glassZ0])
  }

  private addCollision(mesh: THREE.Mesh): void {
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
    const position = g.getAttribute('position')
    const vertices = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) vertices.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3)
    if (g.index) this.physics.addStaticMesh(vertices, new Uint32Array(g.index.array))
    g.dispose()
  }

  /** Nửa trụ bao ngoài cửa sổ, ảnh lặp gương để phủ 180 độ. */
  private addBackdrop(image: THREE.Texture): void {
    image.wrapS = THREE.MirroredRepeatWrapping
    const { radius, brightness, eyeY } = BACKDROP
    const geometry = new THREE.CylinderGeometry(radius, radius, radius, 32, 1, true, Math.PI, Math.PI)
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false })
    material.colorNode = textureNode(image, vec2(uv().x.mul(2).add(0.5), uv().y)).mul(brightness)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(0, eyeY, 0)
    mesh.name = 'Backdrop'
    this.engine.scene.add(mesh)
  }

  private addLights(): void {
    const { quality, scene } = this.engine
    const { x0, x1, z0, z1, h } = LAYOUT.room
    const sun = new THREE.DirectionalLight(SUN.color, SUN.intensity)
    const center = new THREE.Vector3((x0 + x1) / 2, h / 2, (z0 + z1) / 2)
    sun.target.position.copy(center)
    sun.position.copy(center).addScaledVector(new THREE.Vector3(...(LAYOUT.sunDir as [number, number, number])).normalize(), 12)
    const cam = sun.shadow.camera
    cam.left = -6.6
    cam.right = 6.6
    cam.top = 5
    cam.bottom = -5
    cam.near = 1
    cam.far = 24
    sun.shadow.mapSize.setScalar(quality.sunShadowSize)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 2.5

    const lamp = new THREE.SpotLight(LAMP.color, LAMP.intensity, 4, 1.05, 0.8, 2)
    lamp.position.set(BENCH.x, LAMP.y, BENCH.z)
    lamp.target.position.set(BENCH.x, 0, BENCH.z)
    lamp.shadow.camera.near = 0.3
    lamp.shadow.camera.far = 3
    lamp.shadow.mapSize.setScalar(quality.lampShadowSize)
    lamp.shadow.bias = -0.0006
    lamp.shadow.normalBias = 0.006
    lamp.shadow.radius = 5

    for (const light of [sun, lamp]) {
      light.castShadow = true
      light.shadow.autoUpdate = false
      light.shadow.needsUpdate = true
      scene.add(light, light.target)
      this.shadowLights.push(light)
    }
  }

  /** Bóng của đèn bàn chính, đủ cho dụng cụ đang được cầm trên bàn. */
  refreshLampShadow(): void {
    this.shadowLights[1]!.shadow.needsUpdate = true
  }

  /** Vẽ lại mọi bản đồ bóng; chỉ gọi khi có vật vừa di chuyển. */
  refreshShadows(): void {
    for (const light of this.shadowLights) light.shadow.needsUpdate = true
  }

  /** Chụp chính căn phòng từ mặt bàn làm môi trường phản chiếu cho kính và kim loại. Gọi trước khi thêm dụng cụ. */
  captureEnvironment(): void {
    const { renderer, scene, quality } = this.engine
    const pmrem = new THREE.PMREMGenerator(renderer)
    const position = new THREE.Vector3(BENCH.x, 1.5, BENCH.z + 0.6)
    this.environment = pmrem.fromScene(scene, 0, 0.1, 40, { size: quality.envSize, position })
    scene.environment = this.environment.texture
    pmrem.dispose()
    this.refreshShadows()
  }

  dispose(): void {
    this.environment?.dispose()
  }
}
