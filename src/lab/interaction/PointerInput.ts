import * as THREE from 'three/webgpu'

export interface PointerHandlers {
  /** Nhấn xuống; trả về true để giành quyền kéo (camera không xoay). */
  onGrab(ray: THREE.Raycaster): boolean
  onDrag(ray: THREE.Raycaster): void
  onDrop(): void
  /** Đang kéo mà giữ Shift hoặc nút phải rồi rê ngang `px` điểm ảnh. */
  onTilt(px: number): void
  /** Nhả Shift hoặc nút phải. */
  onTiltEnd(): void
  /** Lăn chuột trong lúc đang kéo; `px` dương là lăn xuống. */
  onTiltWheel(px: number): void
  onClick(ray: THREE.Raycaster): void
  onHover(ray: THREE.Raycaster | null, x: number, y: number): void
}

const CLICK_SLOP_PX = 6
/** Một dòng cuộn (Firefox báo theo dòng) quy ra điểm ảnh. */
const LINE_PX = 33
/** Từ phần này của nửa màn hình trở ra thì coi là đang kéo ra mép. */
const EDGE_START = 0.86

/** Phân biệt bấm, kéo vật và xoay camera; đổi toạ độ chuột thành tia trong cảnh. */
export class PointerInput {
  private readonly raycaster = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()
  private readonly dom: HTMLElement
  private readonly camera: THREE.Camera
  private readonly handlers: PointerHandlers
  private down: { x: number; y: number; grabbed: boolean; dragging: boolean; lastX: number; tilting: boolean } | null = null
  /** Đoạn con trỏ đã đi khi nghiêng bình: trừ ra để vật trên tay không nhảy theo. */
  private offset = 0

  constructor(dom: HTMLElement, camera: THREE.Camera, handlers: PointerHandlers) {
    this.dom = dom
    this.camera = camera
    this.handlers = handlers
    // capture: phải quyết định trước OrbitControls
    dom.addEventListener('pointerdown', this.onDown, { capture: true })
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.onUp)
    dom.addEventListener('pointerleave', this.onLeave)
    dom.addEventListener('wheel', this.onWheel, { capture: true, passive: false })
    window.addEventListener('keyup', this.onKeyUp)
  }

  private ray(e: PointerEvent): THREE.Raycaster {
    const r = this.dom.getBoundingClientRect()
    this.ndc.set(((e.clientX - this.offset - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    return this.raycaster
  }

  /** Đang kéo vật sát mép màn hình: -1..1 (trái..phải), 0 khi còn ở giữa. */
  get edge(): number {
    if (!this.down?.grabbed || !this.down.dragging) return 0
    const past = Math.max(0, Math.abs(this.ndc.x) - EDGE_START) / (1 - EDGE_START)
    return Math.sign(this.ndc.x) * Math.min(1, past)
  }

  /** Camera vừa dời dưới con trỏ đứng yên: tính lại thứ đang được trỏ tới. */
  redrag(): void {
    this.raycaster.setFromCamera(this.ndc, this.camera)
    this.handlers.onDrag(this.raycaster)
  }

  private onDown = (e: PointerEvent): void => {
    if (this.down?.grabbed) return e.stopImmediatePropagation() // ngón thứ hai: để nghiêng bình, không xoay camera
    if (e.button !== 0 || !e.isPrimary) return
    this.offset = 0
    const grabbed = this.handlers.onGrab(this.ray(e))
    if (grabbed) e.stopImmediatePropagation()
    this.down = { x: e.clientX, y: e.clientY, grabbed, dragging: false, lastX: e.clientX, tilting: false }
    this.handlers.onHover(null, 0, 0)
  }

  private onMove = (e: PointerEvent): void => {
    if (!this.down) {
      if (e.target === this.dom && e.pointerType === 'mouse') this.handlers.onHover(this.ray(e), e.clientX, e.clientY)
      return
    }
    const { down } = this
    if (!e.isPrimary) {
      if (down.grabbed && down.dragging) this.handlers.onTilt(e.movementX)
      return
    }
    const dx = e.clientX - down.lastX
    down.lastX = e.clientX
    if (down.grabbed && e.pointerType === 'mouse' && (e.buttons & 1) === 0) return this.onUp(e) // nhả nút trái khi nút phải còn giữ
    if (down.grabbed && (e.shiftKey || (e.buttons & 2) !== 0)) {
      this.startDragging()
      down.tilting = true
      this.offset += dx
      return this.handlers.onTilt(dx)
    }
    if (down.tilting) this.endTilt()
    if (!this.down.dragging && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > CLICK_SLOP_PX) this.down.dragging = true
    if (this.down.dragging && this.down.grabbed) this.handlers.onDrag(this.ray(e))
  }

  private startDragging(): void {
    if (!this.down || this.down.dragging) return
    this.down.dragging = true
    this.redrag()
  }

  private endTilt(): void {
    if (!this.down?.tilting) return
    this.down.tilting = false
    this.handlers.onTiltEnd()
  }

  private onWheel = (e: WheelEvent): void => {
    if (!this.down?.grabbed) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.startDragging()
    this.handlers.onTiltWheel(e.deltaY * (e.deltaMode === 1 ? LINE_PX : 1))
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') this.endTilt()
  }

  private onUp = (e: PointerEvent): void => {
    if (!e.isPrimary) return this.handlers.onTiltEnd()
    const d = this.down
    this.down = null
    if (!d) return
    if (d.dragging) {
      if (d.grabbed) this.handlers.onDrop()
      this.offset = 0
    } else if (e.type !== 'pointercancel') this.handlers.onClick(this.ray(e))
  }

  private onLeave = (): void => this.handlers.onHover(null, 0, 0)

  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.onDown, { capture: true })
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
    this.dom.removeEventListener('pointerleave', this.onLeave)
    this.dom.removeEventListener('wheel', this.onWheel, { capture: true })
    window.removeEventListener('keyup', this.onKeyUp)
  }
}
