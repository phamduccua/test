import * as THREE from 'three/webgpu'
import type { Mixture } from '../../chem/index'
import type { LabSoundFx } from '../audio/LabSoundFx'
import { LiquidStream } from '../props/LiquidStream'
import type { PropView } from '../props/PropView'
import { STREAM } from './HandActions'
import type { HandPour } from './HandPour'
import type { Landing, LandingTracer } from './Landing'

/** Lưu lượng mà `STREAM.radius` vẽ đúng cỡ; dòng to nhỏ theo căn bậc hai của lưu lượng. */
const NOMINAL_ML_S = 25
const RADIUS_RANGE = { min: 0.0008, max: 0.0046 }
const FLUSH_S = 0.1
const SOUND_EVERY_S = 1.1
const RATE_SMOOTHING = 12

export interface FreePourHost<V extends PropView> {
  /** Lượng đang có (mL); vô cực với chai hóa chất. */
  volumeMl(view: V): number
  colorHex(view: V): string
  /** Lấy `ml` ra khỏi bình, chai. */
  draw(view: V, ml: number): Mixture
  /** Chất lỏng đã chạm đích; `at` là chỗ dòng chảy đi vào. Null là rơi mất ngoài phòng. */
  receive(from: V, landing: Landing<V> | null, portion: Mixture, at: THREE.Vector3): void
}

/** Dòng chảy khi người dùng tự nghiêng bình: chảy theo góc nghiêng, rơi mất đúng thời gian rơi, tới đâu phản ứng ở đó. */
export class FreePour<V extends PropView> {
  private view: V | null = null
  /** Đã rời miệng bình nhưng chưa tới đích (mL). */
  private falling = 0
  private rate = 0
  private head = 0
  private tail = 0
  private flushClock = 0
  private soundClock = 0
  private landing: Landing<V> | null = null
  private readonly velocity = new THREE.Vector3()
  private readonly entry = new THREE.Vector3()

  constructor(
    private readonly stream: LiquidStream,
    private readonly sound: LabSoundFx,
    private readonly tracer: LandingTracer<V>,
    private readonly host: FreePourHost<V>,
  ) {}

  /** Trả về true khi còn dòng chảy. `blocked`: bình đang đậy nút. */
  update(view: V, hand: HandPour, blocked: boolean, dt: number): boolean {
    this.view = view
    const available = this.host.volumeMl(view) - this.falling
    const out = blocked ? 0 : Math.min(hand.flow(available, dt), available)
    this.rate += (out / Math.max(dt, 1e-4) - this.rate) * (1 - Math.exp(-RATE_SMOOTHING * dt))
    if (out <= 0 && this.falling <= 0) {
      this.stream.hide()
      this.head = this.tail = this.rate = 0
      this.soundClock = 0
      return false
    }
    this.falling += out
    this.velocity.set(hand.direction * STREAM.side, -STREAM.down, 0)
    this.landing = this.tracer.trace(hand.lip, this.velocity, view.spec.id)
    const endY = this.landing?.y ?? 0
    const fall = Math.max(0.02, LiquidStream.fallTime(hand.lip.y, endY, STREAM.down))
    this.entry.copy(hand.lip).addScaledVector(this.velocity, fall).setY(endY)
    if (out > 0) {
      if (this.tail > 0) this.head = this.tail = 0 // chảy lại sau khi dòng cũ đã đứt
      this.head = Math.min(1, this.head + dt / fall)
      this.soundClock -= dt
      if (this.soundClock <= 0) {
        this.soundClock = SOUND_EVERY_S
        this.sound.play('pour', THREE.MathUtils.clamp(0.12 + this.rate / 120, 0.12, 0.5))
      }
    } else {
      this.head = Math.min(1, this.head + dt / fall)
      this.tail = Math.min(1, this.tail + dt / fall)
    }
    this.stream.mesh.material.color.set(this.host.colorHex(view))
    const radius = THREE.MathUtils.clamp(STREAM.radius * Math.sqrt(this.rate / NOMINAL_ML_S), RADIUS_RANGE.min, RADIUS_RANGE.max)
    this.stream.update(hand.lip, this.velocity, endY, this.tail, this.head, radius)
    this.flushClock += dt
    if ((this.head >= 1 && this.flushClock >= FLUSH_S) || this.tail >= 1) this.flush()
    return true
  }

  private flush(): void {
    this.flushClock = 0
    if (!this.view || this.falling <= 0) return
    const portion = this.host.draw(this.view, this.falling)
    this.falling = 0
    this.host.receive(this.view, this.landing, portion, this.entry)
  }

  /** Buông tay: phần đang rơi tới đích nốt, dòng chảy tắt. */
  stop(): void {
    this.flush()
    this.cancel()
  }

  cancel(): void {
    this.view = null
    this.falling = this.rate = this.head = this.tail = this.flushClock = this.soundClock = 0
    this.stream.hide()
  }
}
