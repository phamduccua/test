import * as THREE from 'three/webgpu'
import { float, mix, positionViewDirection, normalView } from 'three/tsl'
import { BakedMaterial } from './BakedMaterial'
import * as art from './textures/artworks'
import { artwork, tiling } from './textures/canvas'
import * as surface from './textures/surfaces'

interface Lightmap {
  texture: THREE.Texture
  /** Hệ số trả giá trị 0..1 trong ảnh về độ rọi thật của Blender. */
  scale: number
}

/** Tranh, màn hình: vẽ bằng canvas. `glow` > 0 là bề mặt tự phát sáng. */
const ARTWORKS: Record<string, { draw: () => HTMLCanvasElement; glow: number }> = {
  Mat_Art_Screen: { draw: art.screen, glow: 0.9 },
  Mat_Art_Periodic: { draw: art.periodicTable, glow: 0 },
  Mat_Art_Cell: { draw: art.cellPoster, glow: 0 },
  Mat_Art_Rules: { draw: art.safetyRules, glow: 0 },
  Mat_Art_Exit: { draw: art.emergencySign, glow: 0 },
  Mat_Art_HoodUI: { draw: art.hoodPanel, glow: 0.9 },
}

/** Lightmap của Cycles đã chứa sẵn che khuất; AO riêng chỉ nhấn thêm khe kẽ, để 1 thì tối hai lần. */
const BAKED_AO_INTENSITY = 0.4

const EMITTERS: Record<string, { color: number; intensity: number }> = {
  Mat_LED: { color: 0xfff1dc, intensity: 4 },
  Mat_RingLED: { color: 0xfff4e6, intensity: 4 },
  Mat_Cove: { color: 0xffbe78, intensity: 2.6 },
}

/** Đổi vật liệu của GLB phòng sang vật liệu hiển thị. Vật liệu trùng tên dùng chung một thể hiện. */
export class RoomMaterials {
  private readonly cache = new Map<string, THREE.Material>()
  private readonly surfaces: Record<string, Partial<THREE.MeshStandardMaterialParameters>>
  private readonly lightmap: Lightmap
  private readonly anisotropy: number

  constructor(lightmap: Lightmap, anisotropy: number) {
    this.lightmap = lightmap
    this.anisotropy = anisotropy
    const tile = (canvas: HTMLCanvasElement, metres: number, color = true) => tiling(canvas, metres, color, anisotropy)
    this.surfaces = {
      Mat_Terrazzo: { map: tile(surface.terrazzo(), 1.1), color: 0xffffff, roughness: 0.34 },
      Mat_WhiteBrick: { map: tile(surface.whiteBrick(false), 0.96), bumpMap: tile(surface.whiteBrick(true), 0.96, false), bumpScale: 1.6, color: 0xffffff, roughness: 0.28 },
      Mat_Oak: { map: tile(surface.oak(false), 0.7), color: 0xf0dcc8, roughness: 0.52 },
      Mat_OakCeiling: { map: tile(surface.oak(true), 0.9), color: 0xd8bfa6, roughness: 0.6 },
      Mat_BlackStone: { map: tile(surface.blackStone(), 0.4), color: 0xffffff, roughness: 0.3 },
    }
  }

  convert(source: THREE.MeshStandardMaterial): THREE.Material {
    let m = this.cache.get(source.name)
    if (!m) {
      m = this.build(source)
      m.name = source.name
      this.cache.set(source.name, m)
    }
    return m
  }

  private build(source: THREE.MeshStandardMaterial): THREE.Material {
    const emitter = EMITTERS[source.name]
    if (emitter) return new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(emitter.color).multiplyScalar(emitter.intensity) })
    const picture = ARTWORKS[source.name]
    if (picture) return this.picture(picture.draw(), picture.glow)
    if (source.transparent) return source.name.startsWith('Mat_Liquid') ? tintedLiquid(source) : paneGlass(source)

    const m = new BakedMaterial({ color: source.color, roughness: source.roughness, metalness: source.metalness })
    m.setValues(this.surfaces[source.name] ?? {})
    m.aoMap = source.aoMap
    m.aoMapIntensity = BAKED_AO_INTENSITY
    m.lightMap = this.lightmap.texture
    m.lightMapIntensity = Math.PI * this.lightmap.scale
    return m
  }

  private picture(canvas: HTMLCanvasElement, glow: number): THREE.Material {
    const map = artwork(canvas, this.anisotropy)
    if (glow > 0) return new THREE.MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: 0.25 })
    return new THREE.MeshStandardNodeMaterial({ map, roughness: 0.55 })
  }
}

const fresnel = (power: number) => float(1).sub(normalView.dot(positionViewDirection).abs()).pow(power)

/** Kính tấm và đồ thuỷ tinh trang trí: rẻ (không khúc xạ), đục dần ở góc nhìn xiên. */
function paneGlass(source: THREE.MeshStandardMaterial): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ color: source.color, roughness: 0.04, transparent: true, depthWrite: false })
  m.opacityNode = mix(float(source.opacity * 0.5), float(0.32), fresnel(4))
  if (source.name === 'Mat_DecorGlass') m.side = THREE.DoubleSide
  return m
}

function tintedLiquid(source: THREE.MeshStandardMaterial): THREE.Material {
  return new THREE.MeshStandardNodeMaterial({ color: source.color, roughness: 0.1, transparent: true, opacity: source.opacity })
}
