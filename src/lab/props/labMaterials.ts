import * as THREE from 'three/webgpu'
import { float, materialColor, mix, normalView, positionLocal, positionViewDirection, sin, vec3 } from 'three/tsl'
import { artwork } from '../room/textures/canvas'
import { matchboxTop } from '../room/textures/artworks'

const rim = (power: number) => float(1).sub(normalView.dot(positionViewDirection).abs()).pow(power)

/** Thứ tự vẽ vật trong suốt: bóng và vũng nước sát mặt bàn → kính khúc xạ → chất lỏng bên trong → lớp phản chiếu mặt ngoài. */
export const ORDER = { contactShadow: -2, puddle: -1, bottled: 0, glass: 1, liquid: 2, reflection: 3, fume: 4 } as const

/** Vải dệt kiểu tổ ong: ô nổi 4 mm và lớp lông mịn bắt sáng ở rìa; giữ AO đã nướng từ Blender. */
function clothMaterial(source: THREE.MeshStandardMaterial): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: source.color, aoMap: source.aoMap, roughness: 0.95, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.9, 0.95, 1) })
  const cell = positionLocal.mul((Math.PI * 2) / 0.004)
  m.colorNode = materialColor.mul(sin(cell.x).mul(sin(cell.z)).mul(0.09).add(0.95))
  return m
}

/**
 * Vật liệu dụng cụ, mỗi loại một thể hiện dùng chung cho mọi bản sao.
 *
 * Thuỷ tinh được vẽ hai lớp. Lớp khúc xạ (transmission) bẻ cong nền phía sau; lớp phản chiếu là mặt đen
 * cộng dồn nên chỉ thêm ánh phản xạ. Tách ra vì Three.js không cho vật khúc xạ nhìn thấy vật khúc xạ khác:
 * nếu gộp một lớp, chất lỏng trong cốc sẽ biến mất sau thành kính.
 */
export class LabMaterials {
  readonly refraction: boolean
  private readonly clearGlass: THREE.Material
  private readonly amberGlass: THREE.Material
  private readonly softPlastic: THREE.Material
  readonly reflection: THREE.Material
  private readonly byName = new Map<string, THREE.Material>()

  constructor(refraction: boolean) {
    this.refraction = refraction

    if (refraction) {
      const m = new THREE.MeshPhysicalNodeMaterial({ transmission: 1, ior: 1.47, thickness: 0.004, roughness: 0.02, depthWrite: false })
      // Nhìn xiên, đường đi trong thuỷ tinh dài hơn nên mép bình sẫm và hơi xanh
      m.colorNode = mix(vec3(0.985, 0.995, 0.995), vec3(0.6, 0.72, 0.72), rim(3.4))
      this.clearGlass = m
    } else {
      const m = new THREE.MeshStandardNodeMaterial({ color: 0xcfe0e4, roughness: 0.05, transparent: true, depthWrite: false })
      m.opacityNode = mix(float(0.08), float(0.6), rim(2.4))
      this.clearGlass = m
    }

    const shine = new THREE.MeshStandardNodeMaterial({ color: 0x000000, roughness: 0.03, transparent: true, depthWrite: false })
    shine.blending = THREE.AdditiveBlending
    shine.side = THREE.DoubleSide
    // Nhìn thẳng thì kính gần như không phản chiếu, càng về mép càng sáng
    shine.opacityNode = mix(float(0.5), float(1), rim(2))
    this.reflection = shine

    const amber = new THREE.MeshStandardNodeMaterial({ color: 0x5a2206, roughness: 0.07, transparent: true, depthWrite: false })
    amber.opacityNode = mix(float(0.5), float(0.94), rim(1.6))
    this.amberGlass = amber

    const plastic = new THREE.MeshStandardNodeMaterial({ color: 0xe6eef2, roughness: 0.38, transparent: true, depthWrite: false })
    plastic.opacityNode = mix(float(0.42), float(0.85), rim(1.8))
    this.softPlastic = plastic
  }

  /** Vật liệu hiển thị cho một vật liệu của GLB. */
  resolve(source: THREE.MeshStandardMaterial): THREE.Material {
    switch (source.name) {
      case 'Mat_BoroGlass': return this.clearGlass
      case 'Mat_AmberGlass': return this.amberGlass
      case 'Mat_SoftPlastic': return this.softPlastic
      case 'Mat_Art_Match': return this.named('matchbox', () => new THREE.MeshStandardNodeMaterial({ map: artwork(matchboxTop(), 4), roughness: 0.6 }))
      case 'Mat_Cloth': return this.named('cloth', () => clothMaterial(source))
      default: return this.named(source.uuid, () => source)
    }
  }

  /** Dung dịch trong chai: trong suốt, không màu thì gần như chỉ thấy viền. */
  solution(colorHex: string, colorless: boolean): THREE.Material {
    return this.named(`solution:${colorHex}`, () => new THREE.MeshStandardNodeMaterial({
      color: colorHex, roughness: 0.06, transparent: true, opacity: colorless ? 0.16 : 0.8, depthWrite: false,
    }))
  }

  /** Chất rắn trong lọ và mẫu vật trên lam kính, dùng chung theo màu. */
  contents(colorHex: string, metallic: boolean): THREE.Material {
    return this.named(`contents:${colorHex}:${metallic}`, () => new THREE.MeshStandardNodeMaterial({
      color: colorHex, roughness: metallic ? 0.34 : 0.55, metalness: metallic ? 0.85 : 0,
    }))
  }

  private named(key: string, build: () => THREE.Material): THREE.Material {
    let m = this.byName.get(key)
    if (!m) this.byName.set(key, (m = build()))
    return m
  }
}
