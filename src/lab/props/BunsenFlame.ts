import * as THREE from 'three/webgpu'
import { float, mix, normalView, positionLocal, positionViewDirection, sin, smoothstep, time, uniform, vec3 } from 'three/tsl'
import { ORDER } from './labMaterials'

type Profile = [radius: number, height: number][]

/** Chóp ngoài chạm lưới thì xoè ra ngay bên dưới lưới, không xuyên qua. `gap` là khoảng từ miệng đèn tới lưới. */
const outerProfile = (gap: number): Profile => [
  [0.0066, 0], [0.0086, gap * 0.18], [0.0094, gap * 0.45], [0.0104, gap * 0.68], [0.0145, gap * 0.85], [0.023, gap * 0.95], [0.03, gap],
]
const innerProfile = (gap: number): Profile => [
  [0.0052, 0], [0.0054, gap * 0.12], [0.0044, gap * 0.32], [0.0024, gap * 0.52], [0.00001, gap * 0.66],
]

/**
 * Ngọn lửa Bunsen mở lỗ khí: chóp ngoài xanh tím nhạt, chóp trong xanh sáng.
 * Trộn màu thường chứ không cộng sáng: nền phòng màu trắng, cộng sáng thì ngọn lửa biến mất.
 * Không kèm nguồn sáng: lửa xanh trong phòng sáng gần như không hắt sáng lên bàn.
 */
export class BunsenFlame {
  readonly group = new THREE.Group()

  constructor(gap: number) {
    this.group.add(
      this.cone(outerProfile(gap), gap, new THREE.Color(0.1, 0.24, 1), new THREE.Color(0.42, 0.3, 0.95), 1.1),
      this.cone(innerProfile(gap), gap, new THREE.Color(0.12, 0.62, 1), new THREE.Color(0.35, 0.95, 1), 2.4),
    )
    this.group.visible = false
  }

  private cone(profile: Profile, gap: number, base: THREE.Color, tip: THREE.Color, strength: number): THREE.Mesh {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const h = positionLocal.y.div(gap)
    const sway = sin(time.mul(23).add(h.mul(5))).mul(0.0006).add(sin(time.mul(37)).mul(0.0004)).mul(h)
    m.positionNode = vec3(positionLocal.x.add(sway), positionLocal.y, positionLocal.z)
    // Rìa ngọn lửa sáng hơn vì đường nhìn xuyên qua lớp cháy dày hơn
    const edge = float(1).sub(normalView.dot(positionViewDirection).abs())
    m.colorNode = mix(uniform(base), uniform(tip), h).mul(strength)
    m.opacityNode = mix(float(0.3), float(0.85), edge).mul(smoothstep(1.02, 0.6, h))
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28), 32), m)
    mesh.renderOrder = ORDER.fume
    mesh.raycast = () => undefined
    return mesh
  }

  set lit(on: boolean) {
    this.group.visible = on
  }
}
