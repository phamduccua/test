import * as THREE from 'three/webgpu'
import { float, smoothstep, uniform, uv } from 'three/tsl'
import { describe, getSpecies, type Mixture, type Phenomenon } from '../../chem/index'
import type { VesselKind } from '../data/catalog'
import { ORDER } from './labMaterials'
import { LiquidBody, type Zone } from './LiquidBody'
import { lookOf, shade, type LiquidLook } from './liquidLook'
import { Mixing } from './Mixing'
import { brimY, floorY, levelForVolume, radiusAt } from './vesselGeometry'

const BUBBLES = 110
const FROTH = 90
const CRYSTALS = 160
const GRAINS = 5
const PUFFS = 9
/** Thời gian lắng đặc trưng của huyền phù (giây). */
const SETTLE_TIME_S = 16
/** Độ đục còn giữ khi khí thoát mạnh khuấy bột ở đáy lên. */
const STIR_BY_GAS = 0.45
const RISE_SPEED = 0.11
const LEVEL_RATE = 3.2
const COLOR_RATE = 3.5
const FUME_FADE_S = 6
const STEAM_FROM_C = 80
const BOIL_FROM_C = 99
/** Cường độ sôi, cùng thang với `gasBubbling`. */
const BOIL_RATE = 0.7
/** Natri nhẹ hơn nước nên nổi và chạy trên mặt. */
const STEAM_COLOR = new THREE.Color('#f4f6f8')
const FLOATING = new Set(['Na', 'K', 'Li'])

const hash = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

interface Resources {
  bubble: THREE.BufferGeometry
  crystal: THREE.BufferGeometry
  grain: THREE.BufferGeometry
  layer: THREE.BufferGeometry
  puff: THREE.BufferGeometry
  bubbleMaterial: THREE.Material
}
let shared: Resources | null = null
function resources(): Resources {
  shared ??= {
    bubble: new THREE.IcosahedronGeometry(1, 2),
    crystal: new THREE.CircleGeometry(1, 6),
    grain: new THREE.DodecahedronGeometry(1, 0),
    layer: new THREE.SphereGeometry(1, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    puff: new THREE.PlaneGeometry(1, 1),
    bubbleMaterial: new THREE.MeshStandardNodeMaterial({ color: 0xf2f7f9, roughness: 0.12 }),
  }
  return shared
}

/**
 * Hiện tượng trong bình, vẽ hoàn toàn từ trạng thái của bộ máy hoá học:
 * mực chất lỏng theo thể tích, màu theo `describe()`, số bọt theo tốc độ sinh khí tức thời, kích thước
 * hạt kim loại theo số mol còn lại, kết tủa đục rồi lắng dần. Không có thời lượng hiệu ứng định sẵn.
 */
export class VesselVisuals {
  readonly group = new THREE.Group()
  private readonly kind: VesselKind
  private readonly liquid: LiquidBody
  private readonly bubbles: THREE.InstancedMesh
  private readonly froth: THREE.InstancedMesh
  private readonly crystals: THREE.InstancedMesh
  private readonly grains: THREE.InstancedMesh
  private readonly layer: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>
  private readonly puffs: THREE.InstancedMesh
  private readonly puffMaterial: THREE.MeshBasicNodeMaterial
  private readonly dummy = new THREE.Object3D()
  private readonly look: LiquidLook = { solution: new THREE.Color('#e8f1f8'), precipitate: new THREE.Color('#ffffff'), tint: 0, turbidity: 0 }
  private readonly mixing = new Mixing()
  private readonly entry = new THREE.Vector3()
  private plumePhase = 0
  private readonly zone: Zone = { color: new THREE.Color(), clarity: 1 }
  private readonly spare = new THREE.Color()
  private readonly shownFar: Zone = { color: new THREE.Color(), clarity: 1 }
  private readonly shownCore: Zone = { color: new THREE.Color(), clarity: 1 }
  private readonly precipitateColor = new THREE.Color('#ffffff')

  private level: number
  private targetLevel: number
  private bubbling = 0
  private bubblePhase = 0
  private suspended = 0
  private layerMl = 0
  private metalMl = 0
  private floating = false
  private fume = 0
  private fumeClock = 0
  private readonly fumeColor = new THREE.Color('#ffffff')
  private readonly fumeStrength = uniform(0)
  private crystalPhase = 0
  private bubbleClock = 0
  private temperature = 25

  constructor(kind: VesselKind, refraction: boolean) {
    this.kind = kind
    this.level = this.targetLevel = floorY(kind)
    const r = resources()
    this.liquid = new LiquidBody(kind, refraction)
    this.bubbles = this.instanced(r.bubble, r.bubbleMaterial, BUBBLES)
    this.froth = this.instanced(r.bubble, r.bubbleMaterial, FROTH)
    this.crystals = this.instanced(r.crystal, new THREE.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.2, side: THREE.DoubleSide }), CRYSTALS)
    this.grains = this.instanced(r.grain, new THREE.MeshStandardNodeMaterial({ roughness: 0.38, metalness: 0.85 }), GRAINS)
    this.layer = new THREE.Mesh(r.layer, new THREE.MeshStandardNodeMaterial({ roughness: 0.9 }))
    this.puffMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
    this.puffMaterial.opacityNode = float(1).sub(smoothstep(0, 0.5, uv().sub(0.5).length())).mul(this.fumeStrength)
    this.puffs = this.instanced(r.puff, this.puffMaterial, PUFFS)
    this.puffs.renderOrder = ORDER.fume
    this.layer.visible = false
    this.layer.raycast = () => undefined
    this.group.add(this.liquid.mesh, this.layer)
  }

  private instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geometry, material, count)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.frustumCulled = false
    m.visible = false
    m.raycast = () => undefined
    this.group.add(m)
    return m
  }

  /** Đọc lại trạng thái hỗn hợp. Gọi khi thành phần đổi, kể cả từng bước động học. */
  sync(mixture: Mixture): void {
    const look = describe(mixture)
    this.temperature = mixture.temperatureC
    this.targetLevel = levelForVolume(this.kind, mixture.volumeL * 1000)
    this.bubbling = look.gasBubbling

    let metal = 0
    let powder = 0
    this.floating = false
    for (const [id, mol] of Object.entries(mixture.solids)) {
      if (mol <= 1e-7) continue
      const species = getSpecies(id)
      const grams = mol * species.molarMass
      if (species.class === 'metal') {
        metal += grams / 5
        this.floating ||= FLOATING.has(id)
        ;(this.grains.material as THREE.MeshStandardNodeMaterial).color.set(species.color?.solid ?? '#9aa3a8')
      } else {
        powder += grams / 1.3
      }
    }
    this.metalMl = metal
    if (powder > this.layerMl * 1.02 + 1e-4) this.suspended = 1       // có chất rắn mới: khuấy đục cả dung dịch
    this.layerMl = powder
    if (look.precipitateColorHex) this.precipitateColor.set(look.precipitateColorHex)
    Object.assign(this.look, lookOf(mixture), { precipitate: this.precipitateColor })
    if (mixture.volumeL <= 1e-7) this.mixing.clear()
  }

  /** Hiện tượng tức thời không suy ra được từ thành phần: khí có màu thoát ra, khói. */
  trigger(phenomena: Phenomenon[]): void {
    for (const p of phenomena) {
      const tinted = p.type === 'fume' || (p.type === 'gas' && p.colorHex && p.colorHex.toLowerCase() !== '#ffffff')
      if (tinted) {
        this.fume = 1
        this.fumeColor.set(p.colorHex!)
      } else if (p.type === 'metal_coating') {
        ;(this.grains.material as THREE.MeshStandardNodeMaterial).color.set(p.colorHex)
      }
    }
  }

  /** Độ cao mặt thoáng đang hiển thị, theo hệ của bình. */
  get surfaceY(): number {
    return this.level
  }

  /** Phần bột và kết tủa đang lơ lửng (0..1). */
  get suspension(): number {
    return this.suspended
  }

  /**
   * Vừa rót thêm một phần: chỗ rơi mang màu của `local` (hỗn hợp tại chỗ, nơi chất mới còn nhiều), phần còn lại
   * giữ màu cũ cho tới khi tan đều. Gọi trước `sync()`. `x`, `z` là chỗ rơi theo hệ của bình.
   */
  pourIn(before: Mixture, local: Mixture, share: number, x: number, z: number): void {
    if (before.volumeL <= 1e-7) return
    this.mixing.pour(lookOf(before), lookOf(local), share)
    this.entry.set(x, this.level, z)
  }

  /** Khuấy: vệt màu tan đều, bột và kết tủa ở đáy lơ lửng trở lại. */
  stir(): void {
    this.mixing.stir()
    if (this.layerMl > 0) this.suspended = 1
  }

  /** Trả về true khi còn thứ chuyển động cần vẽ tiếp. */
  update(dt: number, orientation: THREE.Quaternion): boolean {
    const ease = (rate: number) => 1 - Math.exp(-rate * dt)
    const levelGap = this.targetLevel - this.level
    this.level = Math.abs(levelGap) < 1e-5 ? this.targetLevel : this.level + levelGap * ease(LEVEL_RATE)
    const wet = this.level > floorY(this.kind) + 1e-3

    if (this.layerMl > 0 && wet) {
      const rest = Math.min(1, this.bubbling * STIR_BY_GAS)
      this.suspended = Math.max(rest, this.suspended * Math.exp(-dt / SETTLE_TIME_S))
      if (this.suspended < 0.015) this.suspended = 0
    } else this.suspended = 0
    const cloud = this.look.turbidity * this.suspended

    const boiling = this.temperature >= BOIL_FROM_C ? BOIL_RATE : 0
    const gas = wet ? Math.max(this.bubbling, boiling) : 0
    const { mixing } = this
    const uneven = mixing.update(dt, this.look, gas > 0.05)
    if (uneven) this.plumePhase += dt * (mixing.stirring ? 5 : 0.35)
    const blend = wet ? ease(COLOR_RATE) : 1
    const farGap = this.blendZone(this.shownFar, mixing.far, blend)
    const coreGap = this.blendZone(this.shownCore, mixing.core, blend)
    this.liquid.setAppearance(this.shownFar, this.shownCore)
    this.liquid.setPlume(this.entry, mixing.spread, this.plumePhase)
    this.liquid.setLevel(this.level, orientation)

    this.updateSolids(dt, wet)
    this.updateCrystals(dt, wet && cloud > 0.02)
    this.updateBubbles(dt, gas)
    const smoky = this.updateFume(dt, wet)
    return levelGap !== 0 || (wet && Math.max(farGap, coreGap) > 0.004) || uneven || this.suspended > 0 || gas > 0.002 || smoky
  }

  /** Đưa vùng đang hiện về màu phải có: màu cuối cùng, pha với màu riêng của vùng theo mức chưa đều. Trả về độ lệch còn lại. */
  private blendZone(shown: Zone, own: LiquidLook | null, k: number): number {
    const { zone, spare, mixing } = this
    zone.clarity = shade(this.look, this.suspended, zone.color)
    if (own) {
      const clarity = shade(own, this.suspended, spare)
      zone.color.lerp(spare, mixing.streak)
      zone.clarity += (clarity - zone.clarity) * mixing.streak
    }
    shown.color.lerp(zone.color, k)
    shown.clarity += (zone.clarity - shown.clarity) * k
    const { r, g, b } = zone.color
    return Math.abs(shown.color.r - r) + Math.abs(shown.color.g - g) + Math.abs(shown.color.b - b) + Math.abs(shown.clarity - zone.clarity)
  }

  private updateSolids(dt: number, wet: boolean): void {
    const settled = this.layerMl * (1 - this.suspended * 0.85)
    this.layer.visible = settled > 1e-4
    if (this.layer.visible) {
      const base = floorY(this.kind)
      const wide = radiusAt(this.kind, base + 0.004) * Math.min(0.94, 0.45 + Math.cbrt(settled) * 0.55)
      // Lớp mỏng thật chưa tới 1 mm; giữ đúng thể tích nhưng dồn thành ụ thoải để nhìn rõ
      const high = THREE.MathUtils.clamp((settled * 1.5e-6) / (Math.PI * wide * wide), 0.0006, 0.02)
      this.layer.position.y = base + 0.0003
      this.layer.scale.set(wide, high, wide)
      this.layer.material.color.copy(this.precipitateColor)
    }

    this.grains.visible = this.metalMl > 1e-5
    if (!this.grains.visible) return
    this.bubblePhase += dt
    const size = Math.cbrt((this.metalMl * 1e-6) / GRAINS) * 0.62
    const floor = floorY(this.kind)
    const spread = Math.min(radiusAt(this.kind, floor + 0.004) * 0.6, 0.005 + size * 5)
    for (let i = 0; i < GRAINS; i++) {
      const a = hash(i, 1) * Math.PI * 2
      const d = Math.sqrt(hash(i, 2)) * spread
      if (this.floating && wet) {
        const drift = this.bubblePhase * (0.8 + hash(i, 5))
        this.dummy.position.set(Math.cos(drift) * spread * 0.8 + Math.cos(a) * size, this.level + size * 0.3, Math.sin(drift * 1.3) * spread * 0.8 + Math.sin(a) * size)
      } else this.dummy.position.set(Math.cos(a) * d, floor + size * (0.75 + hash(i, 3) * 0.7), Math.sin(a) * d)
      this.dummy.rotation.set(hash(i, 4) * 6, hash(i, 6) * 6, 0)
      this.dummy.scale.set(size * 1.25, size * (0.6 + hash(i, 7) * 0.4), size)
      this.dummy.updateMatrix()
      this.grains.setMatrixAt(i, this.dummy.matrix)
    }
    this.grains.instanceMatrix.needsUpdate = true
  }

  private updateCrystals(dt: number, on: boolean): void {
    this.crystals.visible = on
    if (!on) return
    this.crystalPhase += dt
    ;(this.crystals.material as THREE.MeshStandardNodeMaterial).color.copy(this.precipitateColor)
    const floor = floorY(this.kind)
    const depth = this.level - floor
    const alive = Math.ceil(CRYSTALS * Math.min(1, this.suspended * 1.3))
    this.crystals.count = alive
    for (let i = 0; i < alive; i++) {
      const fall = (hash(i, 1) + (this.crystalPhase * (0.05 + hash(i, 2) * 0.05)) / Math.max(0.3, depth / 0.03)) % 1
      const y = floor + depth * (1 - fall) * 0.98 + 0.0004
      const a = hash(i, 3) * 6.283 + this.crystalPhase * 0.15 * (hash(i, 4) - 0.5)
      const d = Math.sqrt(hash(i, 5)) * radiusAt(this.kind, y) * 0.93
      this.dummy.position.set(Math.cos(a) * d, y, Math.sin(a) * d)
      this.dummy.rotation.set(this.crystalPhase * (1 + hash(i, 6) * 2) + i, this.crystalPhase * hash(i, 7) * 2, i)
      this.dummy.scale.setScalar(0.00028 + hash(i, 8) * 0.00035)
      this.dummy.updateMatrix()
      this.crystals.setMatrixAt(i, this.dummy.matrix)
    }
    this.crystals.instanceMatrix.needsUpdate = true
  }

  private updateBubbles(dt: number, rate: number): void {
    const on = rate > 0.002
    this.bubbles.visible = this.froth.visible = on
    if (!on) return
    this.bubbleClock += dt
    const floor = floorY(this.kind)
    const depth = Math.max(this.level - floor, 1e-3)
    const inner = radiusAt(this.kind, floor + 0.004)
    const small = Math.min(1, inner / 0.02)
    const source = this.metalMl > 0 ? Math.min(inner * 0.6, 0.012) : inner * 0.85      // bọt mọc từ bề mặt chất rắn
    const alive = Math.ceil(BUBBLES * Math.min(1, 0.06 + rate * 0.94))
    this.bubbles.count = alive
    for (let i = 0; i < alive; i++) {
      const phase = (hash(i, 1) + (this.bubbleClock * RISE_SPEED * (0.6 + hash(i, 2) * 0.7)) / (depth + 0.012)) % 1
      const grow = Math.min(1, phase * 5)                                               // bám bề mặt lớn dần rồi tách
      const y = floor + 0.0015 + depth * Math.max(0, (phase - 0.18) / 0.82) * 0.97
      const a = hash(i, 3) * 6.283
      const d = Math.min(Math.sqrt(hash(i, 4)) * source * (1 + phase * 0.6), radiusAt(this.kind, y) * 0.92)
      const wobble = Math.sin(this.bubbleClock * 14 + i) * 0.0006 * phase
      this.dummy.position.set(Math.cos(a) * d + wobble, y, Math.sin(a) * d - wobble)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.scale.setScalar((0.00035 + hash(i, 5) * 0.0006) * grow * (0.6 + small * 0.4))
      this.dummy.updateMatrix()
      this.bubbles.setMatrixAt(i, this.dummy.matrix)
    }
    this.bubbles.instanceMatrix.needsUpdate = true

    const frothCount = Math.ceil(FROTH * Math.min(1, rate * 1.2))
    this.froth.count = frothCount
    const surface = radiusAt(this.kind, this.level) * 0.95
    for (let i = 0; i < frothCount; i++) {
      const life = (hash(i, 6) + this.bubbleClock * (0.5 + hash(i, 7))) % 1
      const born = Math.floor(hash(i, 6) + this.bubbleClock * (0.5 + hash(i, 7)))
      const a = hash(i + born, 8) * 6.283
      const d = Math.sqrt(hash(i + born, 9)) * surface
      this.dummy.position.set(Math.cos(a) * d, this.level + 0.0003, Math.sin(a) * d)
      this.dummy.scale.setScalar((0.0006 + hash(i, 5) * 0.0011) * Math.sin(life * Math.PI) * (0.5 + small * 0.5) + 1e-5)
      this.dummy.updateMatrix()
      this.froth.setMatrixAt(i, this.dummy.matrix)
    }
    this.froth.instanceMatrix.needsUpdate = true
  }

  private updateFume(dt: number, wet: boolean): boolean {
    this.fume = Math.max(0, this.fume - (this.bubbling > 0.05 ? 0 : dt / FUME_FADE_S))
    const steam = wet ? THREE.MathUtils.clamp((this.temperature - STEAM_FROM_C) / 20, 0, 1) * 0.35 : 0
    const strength = Math.max(this.fume * 0.5, steam)
    this.puffs.visible = strength > 0.01
    if (!this.puffs.visible) return false
    this.fumeClock += dt
    this.puffMaterial.color.copy(this.fume > 0 ? this.fumeColor : STEAM_COLOR)
    this.fumeStrength.value = strength
    const mouth = brimY(this.kind)
    const bore = radiusAt(this.kind, mouth)
    for (let i = 0; i < PUFFS; i++) {
      const phase = (i / PUFFS + this.fumeClock * 0.22) % 1
      const swell = Math.sin(phase * Math.PI)
      this.dummy.position.set(Math.sin(this.fumeClock * 0.7 + i * 2) * 0.012 * phase, mouth - 0.01 + phase * 0.13, Math.cos(this.fumeClock * 0.6 + i) * 0.012 * phase)
      this.dummy.rotation.set(0, (i / PUFFS) * Math.PI, phase * 2)
      this.dummy.scale.setScalar(bore * (1.6 + phase * 3.4) * Math.max(0.05, swell))
      this.dummy.updateMatrix()
      this.puffs.setMatrixAt(i, this.dummy.matrix)
    }
    this.puffs.instanceMatrix.needsUpdate = true
    return true
  }

}
