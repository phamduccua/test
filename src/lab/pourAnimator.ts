import * as THREE from 'three/webgpu'
import type { LabSoundFx } from './soundFx'

export interface AnimatedPropHandle {
  id: string
  root: THREE.Object3D
  homePos: THREE.Vector3
  height: number
  radius: number
  setPose(pos: THREE.Vector3, quat?: THREE.Quaternion): void
}

interface ActiveTask {
  update(dt: number): boolean
  onDone?: () => void
  dispose(): void
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/**
 * Bộ diễn hoạt thao tác phòng thí nghiệm 3D chân thực:
 * - Rót dung dịch: chai/cốc bay sang miệng bình nhận, nghiêng ~108°, vẽ dòng chất lỏng cong parabol + vòng sóng mặt thoáng, rồi dựng thẳng trả về kệ.
 * - Thả chất rắn: lọ nghiêng trên miệng bình, thả 7 hạt kim loại/bột rơi tự do theo trọng lực xuống dung dịch.
 * - Nhỏ giọt chỉ thị: lọ nhỏ giọt di chuyển lên trên miệng bình, nhỏ 3 giọt nối tiếp rơi vào dung dịch.
 */
export class PourAnimator {
  private readonly scene: THREE.Scene
  private readonly sound: LabSoundFx
  private tasks: ActiveTask[] = []

  constructor(scene: THREE.Scene, sound: LabSoundFx) {
    this.scene = scene
    this.sound = sound
  }

  get isBusy(): boolean {
    return this.tasks.length > 0
  }

  /** Diễn hoạt rót dung dịch từ chai/cốc `actor` sang bình `target`. */
  startLiquidPour(
    actor: AnimatedPropHandle,
    targetPos: THREE.Vector3,
    targetTopY: number,
    streamColorHex: string,
    returnToHome: boolean,
    onPourImpact: () => void,
    onComplete?: () => void,
  ): void {
    const startPos = actor.root.position.clone()
    const endPos = returnToHome ? actor.homePos.clone() : startPos.clone()
    const side = startPos.x <= targetPos.x ? -1 : 1
    // Hover beside and above target rim; right-hand rule around +Z: negative angle tilts +Y toward +X (right), positive tilts toward -X (left)
    const pourPos = new THREE.Vector3(targetPos.x + side * 0.095, targetTopY + 0.088, targetPos.z)
    const tiltAngle = side * (Math.PI * 0.60) // ~108 deg directly TOWARD target mouth!
    const qUpright = new THREE.Quaternion()
    const qTilted = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tiltAngle)

    // Parabolic stream mesh (rebuilt dynamically during pour phase)
    const streamMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(streamColorHex),
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
    })
    const streamMesh = new THREE.Mesh(new THREE.BufferGeometry(), streamMat)
    streamMesh.visible = false
    this.scene.add(streamMesh)

    // Surface splash ripple ring at target liquid top
    const rippleGeo = new THREE.RingGeometry(0.004, 0.009, 24)
    rippleGeo.rotateX(-Math.PI / 2)
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    })
    const ripple = new THREE.Mesh(rippleGeo, rippleMat)
    ripple.position.set(targetPos.x, targetTopY - 0.035, targetPos.z)
    this.scene.add(ripple)

    let elapsed = 0
    let impactFired = false
    let soundFired = false
    const T_MOVE = 0.34
    const T_TILT = 0.22
    const T_POUR = 0.78
    const T_UNTILT = 0.22
    const T_RETURN = 0.34
    const TOTAL = T_MOVE + T_TILT + T_POUR + T_UNTILT + T_RETURN

    const curPos = new THREE.Vector3()
    const curQuat = new THREE.Quaternion()

    const task: ActiveTask = {
      update: (dt: number) => {
        elapsed += dt

        if (elapsed < T_MOVE) {
          const k = easeInOutCubic(elapsed / T_MOVE)
          curPos.lerpVectors(startPos, pourPos, k)
          curPos.y += Math.sin(k * Math.PI) * 0.06
          actor.setPose(curPos, qUpright)
        } else if (elapsed < T_MOVE + T_TILT) {
          const k = easeInOutCubic((elapsed - T_MOVE) / T_TILT)
          curQuat.slerpQuaternions(qUpright, qTilted, k)
          actor.setPose(pourPos, curQuat)
        } else if (elapsed < T_MOVE + T_TILT + T_POUR) {
          const p = (elapsed - T_MOVE - T_TILT) / T_POUR
          actor.setPose(pourPos, qTilted)

          if (!soundFired) {
            soundFired = true
            this.sound.play('pour', 0.45)
          }
          if (!impactFired && p >= 0.22) {
            impactFired = true
            onPourImpact()
          }

          // Compute tilted spout world position & natural gravity arc flowing FROM spout DOWN INTO target vessel
          const spoutLocal = new THREE.Vector3(0, actor.height * 0.96, 0).applyQuaternion(qTilted)
          const p0 = pourPos.clone().add(spoutLocal)
          const p2 = new THREE.Vector3(targetPos.x, targetTopY - 0.045, targetPos.z)
          const p1 = new THREE.Vector3(p2.x, p0.y - 0.008, p0.z)

          const radius = 0.0028 * Math.sin(Math.min(1, p * 1.15) * Math.PI) + 0.0012
          const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2)
          streamMesh.geometry.dispose()
          streamMesh.geometry = new THREE.TubeGeometry(curve, 14, radius, 8, false)
          streamMesh.visible = true

          // Expanding ripple ring on target surface
          const rPhase = (p * 3.5) % 1
          const s = 0.6 + rPhase * 2.4
          ripple.scale.set(s, s, s)
          rippleMat.opacity = (1 - rPhase) * 0.55
        } else if (elapsed < T_MOVE + T_TILT + T_POUR + T_UNTILT) {
          streamMesh.visible = false
          rippleMat.opacity = 0
          const k = easeInOutCubic((elapsed - T_MOVE - T_TILT - T_POUR) / T_UNTILT)
          curQuat.slerpQuaternions(qTilted, qUpright, k)
          actor.setPose(pourPos, curQuat)
        } else if (elapsed < TOTAL) {
          const k = easeInOutCubic((elapsed - T_MOVE - T_TILT - T_POUR - T_UNTILT) / T_RETURN)
          curPos.lerpVectors(pourPos, endPos, k)
          curPos.y += Math.sin(k * Math.PI) * 0.05
          actor.setPose(curPos, qUpright)
        } else {
          actor.setPose(endPos, qUpright)
          this.sound.play('glassPut', 0.25)
          return true
        }
        return false
      },
      onDone: onComplete,
      dispose: () => {
        streamMesh.geometry.dispose()
        streamMat.dispose()
        this.scene.remove(streamMesh)
        rippleGeo.dispose()
        rippleMat.dispose()
        this.scene.remove(ripple)
      },
    }

    this.tasks.push(task)
  }

  /** Diễn hoạt thả hạt kim loại / bột rắn rơi tự do từ lọ vào bình nhận. */
  startSolidDrop(
    actor: AnimatedPropHandle,
    targetPos: THREE.Vector3,
    targetTopY: number,
    particleColorHex: string,
    isMetal: boolean,
    onSplash: () => void,
    onComplete?: () => void,
  ): void {
    const startPos = actor.root.position.clone()
    const endPos = actor.homePos.clone()
    const hoverPos = new THREE.Vector3(targetPos.x - 0.045, targetTopY + 0.11, targetPos.z)
    const qUpright = new THREE.Quaternion()
    const qTilted = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI * 0.42)

    const pGeo = new THREE.DodecahedronGeometry(0.0038, 0)
    const pMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(particleColorHex),
      roughness: isMetal ? 0.28 : 0.82,
      metalness: isMetal ? 0.85 : 0.05,
    })

    const particles: { mesh: THREE.Mesh; delay: number; vel: THREE.Vector3; hit: boolean }[] = []
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(pGeo, pMat)
      m.visible = false
      this.scene.add(m)
      particles.push({
        mesh: m,
        delay: i * 0.045,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.03, -0.08, (Math.random() - 0.5) * 0.03),
        hit: false,
      })
    }

    let elapsed = 0
    let dropSoundPlayed = false
    let splashFired = false
    const T_MOVE = 0.32
    const T_TILT = 0.18
    const T_DROP = 0.65
    const T_RETURN = 0.36
    const TOTAL = T_MOVE + T_TILT + T_DROP + T_RETURN
    const curPos = new THREE.Vector3()
    const curQuat = new THREE.Quaternion()

    const task: ActiveTask = {
      update: (dt: number) => {
        elapsed += dt
        if (elapsed < T_MOVE) {
          const k = easeInOutCubic(elapsed / T_MOVE)
          curPos.lerpVectors(startPos, hoverPos, k)
          curPos.y += Math.sin(k * Math.PI) * 0.05
          actor.setPose(curPos, qUpright)
        } else if (elapsed < T_MOVE + T_TILT) {
          const k = easeInOutCubic((elapsed - T_MOVE) / T_TILT)
          curQuat.slerpQuaternions(qUpright, qTilted, k)
          actor.setPose(hoverPos, curQuat)
        } else if (elapsed < T_MOVE + T_TILT + T_DROP) {
          actor.setPose(hoverPos, qTilted)
          if (!dropSoundPlayed) {
            dropSoundPlayed = true
            this.sound.play('solidDrop', 0.45)
          }
          const tDrop = elapsed - T_MOVE - T_TILT
          const spawnPos = new THREE.Vector3(targetPos.x, targetTopY + 0.09, targetPos.z)
          for (const p of particles) {
            if (tDrop < p.delay) continue
            const age = tDrop - p.delay
            if (!p.mesh.visible && !p.hit) {
              p.mesh.visible = true
              p.mesh.position.copy(spawnPos)
            }
            if (!p.hit) {
              p.mesh.position.x = spawnPos.x + p.vel.x * age
              p.mesh.position.z = spawnPos.z + p.vel.z * age
              p.mesh.position.y = spawnPos.y + p.vel.y * age - 0.5 * 5.8 * age * age
              p.mesh.rotation.x += dt * 7
              p.mesh.rotation.y += dt * 5
              if (p.mesh.position.y <= targetTopY - 0.04) {
                p.hit = true
                p.mesh.visible = false
                if (!splashFired) {
                  splashFired = true
                  this.sound.play('plop', 0.35)
                  onSplash()
                }
              }
            }
          }
        } else if (elapsed < TOTAL) {
          const k = easeInOutCubic((elapsed - T_MOVE - T_TILT - T_DROP) / T_RETURN)
          curQuat.slerpQuaternions(qTilted, qUpright, Math.min(1, k * 2))
          curPos.lerpVectors(hoverPos, endPos, k)
          actor.setPose(curPos, curQuat)
        } else {
          actor.setPose(endPos, qUpright)
          this.sound.play('glassPut', 0.25)
          return true
        }
        return false
      },
      onDone: onComplete,
      dispose: () => {
        for (const p of particles) this.scene.remove(p.mesh)
        pGeo.dispose()
        pMat.dispose()
      },
    }

    this.tasks.push(task)
  }

  /** Diễn hoạt nhỏ 3 giọt chất chỉ thị từ lọ ống nhỏ giọt vào miệng bình. */
  startDropper(
    actor: AnimatedPropHandle,
    targetPos: THREE.Vector3,
    targetTopY: number,
    dropColorHex: string,
    onDropHit: () => void,
    onComplete?: () => void,
  ): void {
    const startPos = actor.root.position.clone()
    const endPos = actor.homePos.clone()
    const hoverPos = new THREE.Vector3(targetPos.x, targetTopY + 0.085, targetPos.z)
    const qUpright = new THREE.Quaternion()
    const qInv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.85)

    const dropGeo = new THREE.SphereGeometry(0.0032, 10, 10)
    dropGeo.scale(0.8, 1.35, 0.8)
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(dropColorHex),
      roughness: 0.05,
      transparent: true,
      opacity: 0.85,
    })
    const drops = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(dropGeo, dropMat)
      m.visible = false
      this.scene.add(m)
      return { mesh: m, startT: i * 0.18, hit: false }
    })

    let elapsed = 0
    let callbackFired = false
    const T_MOVE = 0.30
    const T_DRIP = 0.72
    const T_RETURN = 0.32
    const TOTAL = T_MOVE + T_DRIP + T_RETURN
    const curPos = new THREE.Vector3()
    const curQuat = new THREE.Quaternion()

    const task: ActiveTask = {
      update: (dt: number) => {
        elapsed += dt
        if (elapsed < T_MOVE) {
          const k = easeInOutCubic(elapsed / T_MOVE)
          curPos.lerpVectors(startPos, hoverPos, k)
          curQuat.slerpQuaternions(qUpright, qInv, k)
          actor.setPose(curPos, curQuat)
        } else if (elapsed < T_MOVE + T_DRIP) {
          actor.setPose(hoverPos, qInv)
          const tDrip = elapsed - T_MOVE
          for (const d of drops) {
            if (tDrip < d.startT || d.hit) continue
            const age = tDrip - d.startT
            d.mesh.visible = true
            const y = targetTopY + 0.06 - 0.5 * 4.2 * age * age
            d.mesh.position.set(targetPos.x, y, targetPos.z)
            if (y <= targetTopY - 0.04) {
              d.hit = true
              d.mesh.visible = false
              this.sound.play('drip', 0.4)
              if (!callbackFired) {
                callbackFired = true
                onDropHit()
              }
            }
          }
        } else if (elapsed < TOTAL) {
          const k = easeInOutCubic((elapsed - T_MOVE - T_DRIP) / T_RETURN)
          curPos.lerpVectors(hoverPos, endPos, k)
          curQuat.slerpQuaternions(qInv, qUpright, k)
          actor.setPose(curPos, curQuat)
        } else {
          actor.setPose(endPos, qUpright)
          this.sound.play('glassPut', 0.25)
          return true
        }
        return false
      },
      onDone: onComplete,
      dispose: () => {
        for (const d of drops) this.scene.remove(d.mesh)
        dropGeo.dispose()
        dropMat.dispose()
      },
    }

    this.tasks.push(task)
  }

  update(dt: number): void {
    const doneCallbacks: (() => void)[] = []
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      const t = this.tasks[i]!
      if (t.update(dt)) {
        t.dispose()
        this.tasks.splice(i, 1)
        if (t.onDone) doneCallbacks.push(t.onDone)
      }
    }
    for (const cb of doneCallbacks) cb()
  }

  clear(): void {
    for (const t of this.tasks) t.dispose()
    this.tasks = []
  }
}
