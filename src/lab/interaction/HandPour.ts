import * as THREE from 'three/webgpu'
import { isVessel, type PropKind } from '../data/catalog'
import { bottleFlow, MAX_TILT, outflow } from '../experiment/pouring'
import { heightOf, type PropView } from '../props/PropView'
import { brimY, heldMl, radiusAt } from '../props/vesselGeometry'
import { LIP_CLEARANCE, SPOUT } from './HandActions'

const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
/** Rad cho mỗi điểm ảnh: đi nhanh khi còn xa mép, chậm lại khi sắp chảy để tay chỉnh được từng mL. */
const COARSE = 0.008
const FINE = 0.0022
/** Còn cách lúc chảy chừng này (phần dung tích giữ được) thì chuyển sang chỉnh tinh. */
const NEAR_SHARE = 0.12
const NOTCH = 0.16
const TILT_RATE = 11
const YAW_RATE = 9
/** Bình tia: quá góc nghiêng tối đa thì phần tay kéo thêm là lực bóp. */
const SQUEEZE_SPAN = 0.6
/** Nghiêng tới đây thì miệng bình đã nằm đúng chỗ rót. */
const LEAN_IN = 0.45

export type PourableKind = 'beaker' | 'erlenmeyer' | 'test_tube' | 'reagent_bottle' | 'wash_bottle'
export const isPourable = (kind: PropKind): kind is PourableKind => isVessel(kind) || kind === 'reagent_bottle' || kind === 'wash_bottle'

/** Cổ tay khi tự nghiêng bình: đổi chuyển động chuột thành góc nghiêng, giữ miệng rót đứng yên. Không biết gì về hoá học. */
export class HandPour {
  readonly view: PropView
  private readonly kind: PourableKind
  private readonly homeYaw: number
  /** Góc tay muốn tới và góc đang có; dấu là phía nghiêng (+ phải, - trái). */
  private wanted = 0
  private shown = 0
  private side = 1
  private yaw: number
  /** Miệng rót lúc này, trong toạ độ phòng. */
  readonly lip = new THREE.Vector3()
  /** Đã từng nghiêng trong lần cầm này. */
  used = false

  constructor(view: PropView) {
    if (!isPourable(view.spec.kind)) throw new Error(`${view.spec.label} không rót được`)
    this.view = view
    this.kind = view.spec.kind
    this.homeYaw = this.yaw = 2 * Math.atan2(view.home.rotation.y, view.home.rotation.w)
  }

  get direction(): number {
    return this.side
  }

  get tilt(): number {
    return Math.min(Math.abs(this.shown), this.maxTilt)
  }

  /** Đang nghiêng hoặc đang dựng lại. */
  get active(): boolean {
    return this.wanted !== 0 || Math.abs(this.shown) > 0.01
  }

  private get maxTilt(): number {
    return isVessel(this.kind) ? MAX_TILT.vessel : MAX_TILT[this.kind]
  }

  private gain(ml: number): number {
    if (this.kind === 'wash_bottle') return COARSE * 0.5
    if (this.kind === 'reagent_bottle') return Math.abs(this.wanted) < 1 ? COARSE : FINE * 1.6
    const kept = heldMl(this.kind, Math.abs(this.wanted))
    return ml > 0 && kept < ml + heldMl(this.kind, 0) * NEAR_SHARE ? FINE : COARSE
  }

  /** Rê chuột ngang `px` điểm ảnh: sang phía nào thì nghiêng về phía đó. */
  steer(px: number, ml: number): void {
    // Chia nhỏ để một cú rê nhanh không nhảy vọt qua vùng chỉnh tinh
    for (let left = Math.abs(px); left > 0; left -= 4) this.turn(Math.sign(px) * Math.min(4, left) * this.gain(ml))
  }

  /** Lăn chuột: `delta` dương là nghiêng thêm về phía `side`, âm là dựng lên, không vượt qua tư thế đứng. */
  scroll(delta: number, side: number, ml: number): void {
    const towards = this.wanted === 0 ? side : Math.sign(this.wanted)
    const next = Math.max(0, Math.abs(this.wanted) + delta * NOTCH * this.gain(ml))
    this.turn(towards * next - this.wanted)
  }

  private turn(by: number): void {
    const limit = this.maxTilt + (this.kind === 'wash_bottle' ? SQUEEZE_SPAN : 0)
    this.wanted = THREE.MathUtils.clamp(this.wanted + by, -limit, limit)
    this.used = true
  }

  /** Thôi nghiêng: bình tự dựng thẳng. */
  relax(): void {
    this.wanted = 0
  }

  /** Lượng (mL) chảy ra trong `dt`; `ml` là lượng đang có trong bình (chai hóa chất coi như đầy). */
  flow(ml: number, dt: number): number {
    if (isVessel(this.kind)) return outflow(this.kind, ml, this.tilt, dt)
    return bottleFlow(this.kind, this.tilt, (Math.abs(this.shown) - this.maxTilt) / SQUEEZE_SPAN) * dt
  }

  /**
   * Tư thế cho khung hình này. `base` là chỗ đứng thẳng tay đang đưa bình tới; nếu có `target`,
   * miệng rót áp sát thành trong của bình nhận, nếu không thì bình nghiêng quanh chính miệng nó.
   */
  pose(base: THREE.Vector3, target: PropView | null, dt: number, position: THREE.Vector3, rotation: THREE.Quaternion): void {
    this.shown += (this.wanted - this.shown) * (1 - Math.exp(-TILT_RATE * dt))
    if (this.wanted === 0 && Math.abs(this.shown) < 0.004) this.shown = 0
    if (Math.abs(this.shown) > 0.02) this.side = Math.sign(this.shown)
    const turns = this.kind !== 'reagent_bottle' // chai tròn giữ nguyên để nhãn vẫn hướng ra ngoài
    const facing = !turns || !this.active ? this.homeYaw : this.side < 0 ? Math.PI : 0
    const gap = Math.atan2(Math.sin(facing - this.yaw), Math.cos(facing - this.yaw))
    this.yaw += gap * (1 - Math.exp(-YAW_RATE * dt))

    const reach = isVessel(this.kind) ? radiusAt(this.kind, brimY(this.kind)) + (this.kind === 'beaker' ? 0.008 : 0.002) : SPOUT[this.kind]!.x
    const mouth = isVessel(this.kind) ? heightOf(this.view) : SPOUT[this.kind]!.y
    const lean = new THREE.Quaternion().setFromAxisAngle(Z, -this.side * this.tilt)
    rotation.copy(lean).multiply(new THREE.Quaternion().setFromAxisAngle(Y, this.yaw))
    const offset = new THREE.Vector3(this.side * reach, mouth, 0)
    this.lip.copy(base).add(offset)
    if (target && isVessel(target.spec.kind)) {
      const rim = radiusAt(target.spec.kind, brimY(target.spec.kind))
      const over = new THREE.Vector3(
        target.root.position.x - this.side * Math.max(rim - 0.011, rim * 0.35),
        target.root.position.y + heightOf(target) + LIP_CLEARANCE,
        target.root.position.z,
      )
      this.lip.lerp(over, THREE.MathUtils.smoothstep(this.tilt, 0, Math.min(LEAN_IN, this.maxTilt)))
    }
    position.copy(this.lip).sub(offset.applyQuaternion(lean))
  }
}
