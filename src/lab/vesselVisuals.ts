import * as THREE from 'three/webgpu'
import { describe, getSpecies, type Mixture, type Phenomenon } from '../chem/index'
import type { PropKind } from './catalog'

interface BubbleParticle {
  mesh: THREE.Mesh
  speed: number
  phase: number
  radiusFrac: number
  angle0: number
}

interface FlakeParticle {
  mesh: THREE.Mesh
  phase: number
  radiusFrac: number
  angle0: number
  speed: number
}

interface FumePuff {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  phase: number
  driftX: number
  driftZ: number
}

/**
 * Biểu diễn trực quan 3D sống động bên trong bình thủy tinh:
 * - Mực chất lỏng dâng mượt + vòng mặt thoáng (meniscus) rõ ràng ngay cả với dung dịch không màu.
 * - Chuyển màu dung dịch mượt (Phenolphtalein bừng hồng, KMnO4 mất màu tím, CuSO4 xanh lam…).
 * - 28 bọt khí sủi + vòng bọt trắng mặt thoáng khi thoát khí mạnh.
 * - 18 tinh thể kết tủa lơ lửng rơi lắng dần xuống đáy (cơn mưa vàng PbI2↓, AgCl↓ trắng, Cu(OH)2↓ xanh lam…).
 * - Luồng khói/khí màu bốc lên từ miệng bình (NO2↑ nâu đỏ, Cl2↑ vàng lục, hơi nước khi đun sôi).
 * - Lóe sáng tỏa nhiệt khi phản ứng mãnh liệt (Na + H2O).
 */
export class VesselVisuals {
  readonly group = new THREE.Group()
  private liquidMesh: THREE.Mesh
  private liquidMat: THREE.MeshPhysicalMaterial
  private meniscusRing: THREE.Mesh
  private meniscusMat: THREE.MeshBasicMaterial
  private foamRing: THREE.Mesh
  private foamMat: THREE.MeshBasicMaterial
  private solidMesh: THREE.Mesh
  private solidMat: THREE.MeshStandardMaterial
  private precipMesh: THREE.Mesh
  private precipMat: THREE.MeshStandardMaterial
  private exoGlow: THREE.PointLight

  private bubbles: BubbleParticle[] = []
  private flakes: FlakeParticle[] = []
  private fumePuffs: FumePuff[] = []

  private readonly innerRadius: number
  private readonly maxLiquidHeight: number
  private readonly bottomY: number

  private currentLiquidH = 0
  private targetLiquidH = 0
  private currentColor = new THREE.Color('#dbeafe')
  private targetColor = new THREE.Color('#dbeafe')
  private targetOpacity = 0.35

  private gasIntensity = 0
  private gasTimer = 0
  private flakeTimer = 0
  private fumeTimer = 0
  private fumeColor = new THREE.Color('#c2410c')
  private exoTimer = 0
  private tempC = 25

  constructor(kind: PropKind) {
    if (kind === 'beaker') {
      this.innerRadius = 0.0315
      this.maxLiquidHeight = 0.074
      this.bottomY = 0.004
    } else if (kind === 'erlenmeyer') {
      this.innerRadius = 0.036
      this.maxLiquidHeight = 0.070
      this.bottomY = 0.004
    } else {
      this.innerRadius = 0.0074
      this.maxLiquidHeight = 0.098
      this.bottomY = 0.006
    }

    // 1. Liquid body
    const liqGeo =
      kind === 'erlenmeyer'
        ? new THREE.CylinderGeometry(this.innerRadius * 0.56, this.innerRadius, 1, 28)
        : new THREE.CylinderGeometry(this.innerRadius, this.innerRadius, 1, 28)
    liqGeo.translate(0, 0.5, 0)
    this.liquidMat = new THREE.MeshPhysicalMaterial({
      color: this.currentColor.clone(),
      roughness: 0.12,
      metalness: 0.0,
      transparent: true,
      opacity: 0.42,
      ior: 1.333,
      depthWrite: false,
    })
    this.liquidMesh = new THREE.Mesh(liqGeo, this.liquidMat)
    this.liquidMesh.position.y = this.bottomY
    this.liquidMesh.visible = false
    this.group.add(this.liquidMesh)

    // 2. Crisp bright meniscus ring at liquid surface so colorless solutions are unmistakably visible
    const menGeo = new THREE.RingGeometry(this.innerRadius * 0.80, this.innerRadius * 0.99, 28)
    menGeo.rotateX(-Math.PI / 2)
    this.meniscusMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.meniscusRing = new THREE.Mesh(menGeo, this.meniscusMat)
    this.meniscusRing.visible = false
    this.group.add(this.meniscusRing)

    // 3. Effervescent white foam ring during strong bubbling
    const foamGeo = new THREE.RingGeometry(this.innerRadius * 0.35, this.innerRadius * 0.95, 24)
    foamGeo.rotateX(-Math.PI / 2)
    this.foamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.foamRing = new THREE.Mesh(foamGeo, this.foamMat)
    this.foamRing.visible = false
    this.group.add(this.foamRing)

    // 4. Solid granules/chips at bottom
    const solidGeo = new THREE.DodecahedronGeometry(this.innerRadius * 0.34, 0)
    this.solidMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.38, metalness: 0.72 })
    this.solidMesh = new THREE.Mesh(solidGeo, this.solidMat)
    this.solidMesh.scale.set(1.35, 0.45, 1.35)
    this.solidMesh.position.y = this.bottomY + this.innerRadius * 0.16
    this.solidMesh.visible = false
    this.group.add(this.solidMesh)

    // 5. Settled precipitate layer at bottom
    const precGeo = new THREE.CylinderGeometry(this.innerRadius * 0.96, this.innerRadius * 0.96, 0.009, 24)
    this.precipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, transparent: true, opacity: 0.95 })
    this.precipMesh = new THREE.Mesh(precGeo, this.precipMat)
    this.precipMesh.position.y = this.bottomY + 0.0045
    this.precipMesh.visible = false
    this.group.add(this.precipMesh)

    // 6. 28 Rising gas bubbles
    const bubGeo = new THREE.SphereGeometry(Math.max(0.0016, this.innerRadius * 0.085), 8, 8)
    const bubMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 })
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(bubGeo, bubMat)
      m.visible = false
      const scale = 0.55 + Math.random() * 0.85
      m.scale.setScalar(scale)
      this.group.add(m)
      this.bubbles.push({
        mesh: m,
        speed: 0.55 + Math.random() * 0.75,
        phase: Math.random(),
        radiusFrac: 0.10 + Math.random() * 0.75,
        angle0: Math.random() * Math.PI * 2,
      })
    }

    // 7. 18 Swirling precipitate micro-crystals (Golden Rain PbI2↓, AgCl↓, Cu(OH)2↓)
    const flkGeo = new THREE.OctahedronGeometry(Math.max(0.0018, this.innerRadius * 0.09), 0)
    const flkMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.25 })
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(flkGeo, flkMat)
      m.visible = false
      this.group.add(m)
      this.flakes.push({
        mesh: m,
        phase: Math.random(),
        radiusFrac: 0.12 + Math.random() * 0.72,
        angle0: Math.random() * Math.PI * 2,
        speed: 0.22 + Math.random() * 0.25,
      })
    }

    // 8. 5 Billowing colored gas/steam puffs rising from vessel mouth
    const puffGeo = new THREE.SphereGeometry(this.innerRadius * 0.75, 14, 12)
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc2410c,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      })
      const m = new THREE.Mesh(puffGeo, mat)
      m.visible = false
      this.group.add(m)
      this.fumePuffs.push({
        mesh: m,
        mat,
        phase: i / 5,
        driftX: (Math.random() - 0.5) * 0.025,
        driftZ: (Math.random() - 0.5) * 0.025,
      })
    }

    // 9. Exothermic warm flash light (e.g. Na + H2O)
    this.exoGlow = new THREE.PointLight(0xf97316, 0, 0.6)
    this.exoGlow.position.set(0, this.bottomY + 0.04, 0)
    this.group.add(this.exoGlow)

    // Disable raycasting on internal visual meshes so they never block clicking bottles behind vessels
    const noopRaycast = () => {}
    this.group.traverse((obj) => {
      ;(obj as THREE.Mesh).raycast = noopRaycast
    })
  }

  syncFromMixture(mixture: Mixture, capacityMl: number): void {
    const app = describe(mixture)
    this.tempC = mixture.temperatureC
    const volMl = mixture.volumeL * 1000
    const fill = Math.min(1, volMl / Math.max(capacityMl * 0.65, 1))

    if (volMl > 0.1) {
      this.targetLiquidH = Math.max(0.008, fill * this.maxLiquidHeight)
      this.targetColor.set(app.colorHex)
      this.targetOpacity = THREE.MathUtils.clamp(0.40 + app.opacity * 0.52 + app.turbidity * 0.30, 0.38, 0.96)
    } else {
      this.targetLiquidH = 0
    }

    const solidEntries = Object.entries(mixture.solids).filter(([, mol]) => mol > 1e-6)
    this.solidMesh.visible = solidEntries.length > 0
    if (solidEntries.length > 0) {
      try {
        const sp = getSpecies(solidEntries[0]![0])
        if (sp?.color?.solid) this.solidMat.color.set(sp.color.solid)
      } catch {
        // Keep default metallic color
      }
    }

    if (app.hasPrecipitate) {
      this.precipMesh.visible = true
      this.precipMat.color.set(app.precipitateColorHex ?? '#ffffff')
    } else {
      this.precipMesh.visible = false
    }
  }

  triggerPhenomena(phenomena: Phenomenon[]): void {
    for (const ph of phenomena) {
      if (ph.type === 'gas') {
        this.gasIntensity = Math.max(this.gasIntensity, Math.min(1, ph.intensity || 0.75))
        this.gasTimer = Math.max(this.gasTimer, 8.0)
        if (ph.colorHex && ph.colorHex.toLowerCase() !== '#ffffff') {
          this.fumeColor.set(ph.colorHex)
          this.fumeTimer = Math.max(this.fumeTimer, 8.0)
        }
      } else if (ph.type === 'fume') {
        this.fumeColor.set(ph.colorHex)
        this.fumeTimer = Math.max(this.fumeTimer, 8.0)
      } else if (ph.type === 'precipitate') {
        this.precipMesh.visible = true
        this.precipMat.color.set(ph.colorHex)
        this.flakeTimer = Math.max(this.flakeTimer, 6.5)
        for (const flk of this.flakes) {
          ;(flk.mesh.material as THREE.MeshStandardMaterial).color.set(ph.colorHex)
        }
      } else if (ph.type === 'temperature' && ph.deltaC > 12) {
        this.exoTimer = Math.max(this.exoTimer, 3.0)
        this.fumeColor.set('#f1f5f9')
        this.fumeTimer = Math.max(this.fumeTimer, 5.0)
      } else if (ph.type === 'metal_coating') {
        this.solidMat.color.set(ph.colorHex)
      }
    }
  }

  update(dt: number, elapsed: number): void {
    // 1. Smoothly animate liquid height & color bloom
    const kH = 1 - Math.exp(-6.5 * dt)
    this.currentLiquidH = THREE.MathUtils.lerp(this.currentLiquidH, this.targetLiquidH, kH)
    if (this.currentLiquidH > 0.002) {
      this.liquidMesh.visible = true
      this.liquidMesh.scale.y = this.currentLiquidH
      this.currentColor.lerp(this.targetColor, 1 - Math.exp(-4.5 * dt))
      this.liquidMat.color.copy(this.currentColor)
      this.liquidMat.opacity = THREE.MathUtils.lerp(this.liquidMat.opacity, this.targetOpacity, kH)

      const surfY = this.bottomY + this.currentLiquidH
      this.meniscusRing.visible = true
      this.meniscusRing.position.y = surfY + 0.0006
      this.meniscusMat.color.copy(this.currentColor).lerp(new THREE.Color(0xffffff), 0.55)
    } else {
      this.liquidMesh.visible = false
      this.meniscusRing.visible = false
    }

    // 2. Gas bubbles + surface foam
    const boiling = this.tempC >= 92 && this.currentLiquidH > 0.005
    const activeGas = (this.gasTimer > 0 || boiling) && this.currentLiquidH > 0.005
    if (this.gasTimer > 0) this.gasTimer = Math.max(0, this.gasTimer - dt)

    if (activeGas) {
      const intensity = boiling ? Math.max(0.65, this.gasIntensity) : this.gasIntensity
      const activeCount = Math.ceil(this.bubbles.length * Math.max(0.35, intensity))
      for (let i = 0; i < this.bubbles.length; i++) {
        const b = this.bubbles[i]!
        if (i >= activeCount) {
          b.mesh.visible = false
          continue
        }
        b.mesh.visible = true
        b.phase = (b.phase + dt * b.speed * (0.8 + intensity * 0.7)) % 1
        const angle = b.angle0 + Math.sin(elapsed * 3 + i) * 0.35
        const r = this.innerRadius * b.radiusFrac
        b.mesh.position.set(
          Math.cos(angle) * r,
          this.bottomY + b.phase * this.currentLiquidH,
          Math.sin(angle) * r,
        )
      }
      this.foamRing.visible = true
      this.foamRing.position.y = this.bottomY + this.currentLiquidH + 0.0012
      this.foamMat.opacity = 0.35 + intensity * 0.35 + Math.sin(elapsed * 9) * 0.08
    } else {
      for (const b of this.bubbles) b.mesh.visible = false
      this.foamRing.visible = false
    }

    // 3. Swirling precipitate flakes settling down
    if (this.flakeTimer > 0 && this.currentLiquidH > 0.008) {
      this.flakeTimer = Math.max(0, this.flakeTimer - dt)
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i]!
        f.mesh.visible = true
        f.phase = (f.phase + dt * f.speed) % 1
        const yFrac = 1 - f.phase
        const angle = f.angle0 + elapsed * 0.9
        const r = this.innerRadius * f.radiusFrac
        f.mesh.position.set(
          Math.cos(angle) * r,
          this.bottomY + 0.004 + yFrac * (this.currentLiquidH - 0.006),
          Math.sin(angle) * r,
        )
        f.mesh.rotation.x += dt * 3
        f.mesh.rotation.y += dt * 2
      }
    } else {
      for (const f of this.flakes) f.mesh.visible = false
    }

    // 4. Multi-puff rising gas plume / steam
    const steaming = this.tempC >= 78 && this.currentLiquidH > 0.005
    if (this.fumeTimer > 0) this.fumeTimer = Math.max(0, this.fumeTimer - dt)
    const showFumes = this.fumeTimer > 0 || steaming
    if (showFumes) {
      const puffColor = this.fumeTimer > 0 ? this.fumeColor : new THREE.Color('#f1f5f9')
      const fade = this.fumeTimer > 0 ? Math.min(1, this.fumeTimer / 1.5) : 0.45
      for (const p of this.fumePuffs) {
        p.mesh.visible = true
        p.phase = (p.phase + dt * 0.48) % 1
        p.mat.color.copy(puffColor)
        p.mat.opacity = Math.sin(p.phase * Math.PI) * 0.46 * fade
        const scale = 0.6 + p.phase * 1.65
        p.mesh.scale.setScalar(scale)
        p.mesh.position.set(
          p.driftX * p.phase * 2.2 + Math.sin(elapsed * 2 + p.phase * 6) * 0.006,
          this.bottomY + this.maxLiquidHeight + 0.015 + p.phase * 0.14,
          p.driftZ * p.phase * 2.2,
        )
      }
    } else {
      for (const p of this.fumePuffs) p.mesh.visible = false
    }

    // 5. Exothermic flash glow
    if (this.exoTimer > 0) {
      this.exoTimer = Math.max(0, this.exoTimer - dt)
      this.exoGlow.intensity = (this.exoTimer / 3.0) * (1.2 + Math.sin(elapsed * 24) * 0.35)
    } else {
      this.exoGlow.intensity = 0
    }
  }
}

/**
 * Ngọn lửa đèn Bunsen (2 lớp: lõi xanh + vành ngoài xanh lam, phát sáng kích hoạt TSL Bloom).
 */
export function createBunsenFlame(): { group: THREE.Group; update(elapsed: number, lit: boolean): void } {
  const group = new THREE.Group()

  const outerGeo = new THREE.ConeGeometry(0.010, 0.055, 16)
  outerGeo.translate(0, 0.0275, 0)
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  })
  const outer = new THREE.Mesh(outerGeo, outerMat)

  const innerGeo = new THREE.ConeGeometry(0.0055, 0.032, 14)
  innerGeo.translate(0, 0.016, 0)
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const inner = new THREE.Mesh(innerGeo, innerMat)

  const glow = new THREE.PointLight(0x60a5fa, 0.85, 0.9)
  glow.position.set(0, 0.035, 0)

  group.add(outer, inner, glow)
  group.visible = false

  return {
    group,
    update(elapsed: number, lit: boolean) {
      group.visible = lit
      if (!lit) return
      const flicker = 1 + Math.sin(elapsed * 26) * 0.07 + Math.cos(elapsed * 41) * 0.04
      outer.scale.set(1, flicker, 1)
      inner.scale.set(1, 0.95 + (flicker - 1) * 0.7, 1)
      glow.intensity = 0.75 + Math.sin(elapsed * 33) * 0.15
    },
  }
}
