import * as THREE from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'])
const WALK_SPEED = 1.8
const TWEEN_RATE = 6
const MAX_POLAR = Math.PI * 0.56
/** Nhìn vật trên bàn (điểm nhìn từ độ cao này trở lên) thì mắt không được tụt xuống dưới mặt bàn. */
const TABLE_TARGET_Y = 0.85
const EYE_MIN_Y = 1.02

/** Camera: xoay quanh điểm nhìn, đi bằng WASD/QE hoặc cần điều khiển ảo, bay mượt tới góc nhìn định sẵn, luôn ở trong phòng. */
export class CameraRig {
  readonly controls: OrbitControls
  private readonly camera: THREE.PerspectiveCamera
  private readonly bounds: THREE.Box3
  private readonly keys = new Set<string>()
  private tween: { position: THREE.Vector3; target: THREE.Vector3 } | null = null
  private readonly lastPosition = new THREE.Vector3()
  private readonly lastQuaternion = new THREE.Quaternion()
  private readonly forward = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private readonly move = new THREE.Vector3()
  /** Cần điều khiển ảo trên màn hình cảm ứng: x sang phải, y tiến tới, lift lên trên; mỗi trục -1..1. */
  private readonly stick = { x: 0, y: 0, lift: 0 }

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement, bounds: THREE.Box3) {
    this.camera = camera
    this.bounds = bounds
    this.controls = new OrbitControls(camera, dom)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.09
    this.controls.minDistance = 0.25
    this.controls.maxDistance = 9
    this.controls.addEventListener('start', () => (this.tween = null))
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
  }

  goTo(pose: CameraPose, instant = false): void {
    const position = new THREE.Vector3(...pose.position)
    const target = new THREE.Vector3(...pose.target)
    if (instant) {
      this.camera.position.copy(position)
      this.controls.target.copy(target)
      this.tween = null
    } else {
      this.tween = { position, target }
    }
  }

  /** Trả về true nếu camera vừa di chuyển (cần vẽ lại). */
  update(dt: number): boolean {
    if (this.tween) {
      const k = 1 - Math.exp(-TWEEN_RATE * dt)
      this.camera.position.lerp(this.tween.position, k)
      this.controls.target.lerp(this.tween.target, k)
      if (this.camera.position.distanceTo(this.tween.position) < 0.004) this.tween = null
    }
    if (this.keys.size > 0 || this.stick.x || this.stick.y || this.stick.lift) this.walk(dt)
    this.controls.maxPolarAngle = this.lowestAngle()
    this.controls.update()
    this.camera.position.clamp(this.bounds.min, this.bounds.max)

    const moved =
      this.lastPosition.distanceToSquared(this.camera.position) > 1e-9 ||
      1 - Math.abs(this.lastQuaternion.dot(this.camera.quaternion)) > 1e-9
    this.lastPosition.copy(this.camera.position)
    this.lastQuaternion.copy(this.camera.quaternion)
    return moved
  }

  /** Dời ngang cả mắt lẫn điểm nhìn, dừng ở tường. */
  slide(distance: number): void {
    this.right.setFromMatrixColumn(this.camera.matrix, 0).setY(0).normalize()
    const next = this.camera.position.clone().addScaledVector(this.right, distance).clamp(this.bounds.min, this.bounds.max)
    this.controls.target.add(next.clone().sub(this.camera.position))
    this.camera.position.copy(next)
    this.tween = null
  }

  /** Đi bằng cần điều khiển ảo (thay cho WASD/QE khi không có bàn phím). Đặt về 0 để dừng. */
  setStick(x: number, y: number, lift = this.stick.lift): void {
    const clamp = (v: number) => THREE.MathUtils.clamp(v, -1, 1)
    this.stick.x = clamp(x)
    this.stick.y = clamp(y)
    this.stick.lift = clamp(lift)
  }

  private lowestAngle(): number {
    const { target } = this.controls
    if (target.y < TABLE_TARGET_Y) return MAX_POLAR
    const rise = (EYE_MIN_Y - target.y) / this.camera.position.distanceTo(target)
    return Math.min(MAX_POLAR, Math.acos(THREE.MathUtils.clamp(rise, -1, 1)))
  }

  private walk(dt: number): void {
    const step = WALK_SPEED * dt
    const key = (plus: string, minus: string) => Number(this.keys.has(plus)) - Number(this.keys.has(minus))
    const axis = (plus: string, minus: string, analog: number) => THREE.MathUtils.clamp(key(plus, minus) + analog, -1, 1)
    this.camera.getWorldDirection(this.forward).setY(0).normalize()
    this.right.crossVectors(this.forward, THREE.Object3D.DEFAULT_UP)
    this.move
      .set(0, axis('KeyE', 'KeyQ', this.stick.lift) * step * 0.7, 0)
      .addScaledVector(this.forward, axis('KeyW', 'KeyS', this.stick.y) * step)
      .addScaledVector(this.right, axis('KeyD', 'KeyA', this.stick.x) * step)
    if (this.move.lengthSq() === 0) return
    this.tween = null
    // Chặn ở tường trước khi dời điểm nhìn, để camera và điểm nhìn không lệch nhau
    const next = this.camera.position.clone().add(this.move).clamp(this.bounds.min, this.bounds.max)
    this.controls.target.add(next.clone().sub(this.camera.position))
    this.camera.position.copy(next)
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (MOVE_KEYS.has(e.code) && !e.ctrlKey && !e.metaKey) this.keys.add(e.code)
  }
  private onKeyUp = (e: KeyboardEvent): void => void this.keys.delete(e.code)
  private onBlur = (): void => {
    this.keys.clear()
    this.setStick(0, 0, 0)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    this.controls.dispose()
  }
}
