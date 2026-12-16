import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three/webgpu'

export interface PhysicsBodyEntry {
  id: string
  body: RAPIER.RigidBody
  object: THREE.Object3D
  /** Offset from bottom-center of GLB mesh to center of Rapier collider */
  centerOffsetY: number
  isKinematic: boolean
}

/**
 * Thế giới vật lý Rapier 3D cho va chạm phụ:
 * - Mặt bàn, kệ hóa chất, sàn nhà, tường là static colliders.
 * - Cốc, bình tam giác, chai hóa chất, lọ chất rắn có RigidBody để thả rơi, đổ nghiêng,
 *   nảy nhẹ và va đập thực tế với nhau.
 * - KHÔNG dùng Rapier cho tính toán hóa học (src/chem/ giữ nguyên tính giải tích chuẩn SGK).
 */
export class PhysicsWorld {
  private world!: RAPIER.World
  private entries = new Map<string, PhysicsBodyEntry>()
  private ready = false

  async init(): Promise<void> {
    await RAPIER.init()
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.buildStaticLabColliders()
    this.ready = true
  }

  private addStaticBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    const desc = RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2)
      .setTranslation(cx, cy, cz)
      .setFriction(0.65)
      .setRestitution(0.12)
    this.world.createCollider(desc)
  }

  private buildStaticLabColliders(): void {
    // Floor (Y = 0)
    this.addStaticBox(0, -0.05, 0, 9.0, 0.10, 8.0)

    // Central Island Lab Bench (matches scripts/blender/build_room.py: 3.4m x 1.2m, top at Y=0.90m)
    this.addStaticBox(0, 0.45, 0, 3.4, 0.90, 1.2)

    // Upper Reagent Shelf Rack tiers (Blender Z=1.22m & 1.48m -> Three.js Y=1.22m & 1.48m)
    // Shelf thickness 0.026m, X from -0.96 to +1.38 (center 0.21, width 2.34), Z depth 0.32
    this.addStaticBox(0.21, 1.22, 0, 2.34, 0.026, 0.32)
    this.addStaticBox(0.21, 1.48, 0, 2.34, 0.026, 0.32)

    // Fume Hood deck (Blender X=2.4, Y=2.95 -> Three.js X=2.4, Z=-2.95, top at Y=0.9225)
    this.addStaticBox(2.4, 0.46, -2.95, 1.80, 0.92, 0.94)

    // Room boundary walls so dropped objects never escape the lab
    this.addStaticBox(0, 1.6, -3.68, 8.6, 3.2, 0.16)
    this.addStaticBox(0, 1.6, 3.68, 8.6, 3.2, 0.16)
    this.addStaticBox(-4.28, 1.6, 0, 0.16, 3.2, 7.4)
    this.addStaticBox(4.28, 1.6, 0, 0.16, 3.2, 7.4)
  }

  /**
   * Register an interactive lab prop with a cylinder collider.
   * Starts in Kinematic mode for crisp bench placement, and switches to Dynamic when dropped/knocked.
   */
  registerCylinderProp(
    id: string,
    object: THREE.Object3D,
    radius: number,
    height: number,
    mass = 0.25,
  ): PhysicsBodyEntry {
    const centerOffsetY = height / 2
    const pos = object.position
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(pos.x, pos.y + centerOffsetY, pos.z)
      .setLinearDamping(0.4)
      .setAngularDamping(0.6)
    const body = this.world.createRigidBody(bodyDesc)

    const colDesc = RAPIER.ColliderDesc.cylinder(height / 2, radius)
      .setMass(mass)
      .setFriction(0.58)
      .setRestitution(0.18)
    this.world.createCollider(colDesc, body)

    const entry: PhysicsBodyEntry = { id, body, object, centerOffsetY, isKinematic: true }
    this.entries.set(id, entry)
    return entry
  }

  /** Snap object to an exact upright bench/rack pose (Kinematic). */
  setKinematicPose(id: string, pos: THREE.Vector3, quat?: THREE.Quaternion): void {
    const e = this.entries.get(id)
    if (!e) return
    if (!e.isKinematic) {
      e.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
      e.isKinematic = true
    }
    const q = quat ?? new THREE.Quaternion()
    e.body.setTranslation({ x: pos.x, y: pos.y + e.centerOffsetY, z: pos.z }, true)
    e.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true)
    e.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    e.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    e.object.position.copy(pos)
    e.object.quaternion.copy(q)
  }

  /** Release prop into full Rapier dynamic simulation (gravity, bounce, tipping, collisions). */
  releaseDynamic(id: string, linearVelocity?: THREE.Vector3, angularImpulse?: THREE.Vector3): void {
    const e = this.entries.get(id)
    if (!e) return
    if (e.isKinematic) {
      e.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
      e.isKinematic = false
    }
    e.body.wakeUp()
    if (linearVelocity) {
      e.body.setLinvel({ x: linearVelocity.x, y: linearVelocity.y, z: linearVelocity.z }, true)
    }
    if (angularImpulse) {
      e.body.applyTorqueImpulse({ x: angularImpulse.x, y: angularImpulse.y, z: angularImpulse.z }, true)
    }
  }

  /** Trigger a gentle physics knock/bump on a prop to demonstrate Rapier collisions. */
  knockProp(id: string, dirX = 0.35, dirZ = 0.25): void {
    const e = this.entries.get(id)
    if (!e) return
    if (e.isKinematic) {
      e.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
      e.isKinematic = false
    }
    e.body.wakeUp()
    e.body.applyImpulse({ x: dirX * 0.22, y: 0.14, z: dirZ * 0.22 }, true)
    e.body.applyTorqueImpulse({ x: dirZ * 0.015, y: 0.005, z: -dirX * 0.015 }, true)
  }

  isDynamic(id: string): boolean {
    return !(this.entries.get(id)?.isKinematic ?? true)
  }

  step(dt: number): void {
    if (!this.ready) return
    this.world.timestep = Math.min(dt, 1 / 30)
    this.world.step()

    const q = new THREE.Quaternion()
    const offset = new THREE.Vector3()
    for (const e of this.entries.values()) {
      if (e.isKinematic) continue
      const t = e.body.translation()
      const r = e.body.rotation()
      q.set(r.x, r.y, r.z, r.w)
      // Transform local (0, -centerOffsetY, 0) by body rotation so bottom-origin GLB aligns with collider
      offset.set(0, -e.centerOffsetY, 0).applyQuaternion(q)
      e.object.position.set(t.x + offset.x, t.y + offset.y, t.z + offset.z)
      e.object.quaternion.copy(q)
    }
  }

  dispose(): void {
    if (this.ready) {
      this.world.free()
      this.ready = false
    }
    this.entries.clear()
  }
}
