import * as THREE from 'three/webgpu'
import { toDisplay } from '../../chem/index'
import type { AssetLoader } from '../../engine/assetLoader'
import { isVessel, KINDS, METALS, modelUrl, type PropKind, type PropSpec } from '../data/catalog'
import { buildLabels, type LabelSpec } from './labels'
import { ORDER, type LabMaterials } from './labMaterials'
import { VesselVisuals } from './VesselVisuals'

export interface Pose {
  position: THREE.Vector3
  rotation: THREE.Quaternion
}

/** Phần nhìn thấy của một dụng cụ. */
export interface PropView {
  spec: PropSpec
  root: THREE.Group
  /** Chỗ đứng hiện tại: nơi vật được đặt lại sau mỗi thao tác. */
  home: Pose
  /** Nắp (hoặc nắp kèm ống hút) tháo rời được. */
  cap: THREE.Object3D | null
  visuals: VesselVisuals | null
}

type Role = 'Glass' | 'Contents' | 'Solid' | 'Cap'

/** Vai trò lấy từ tên mesh trong GLB (hợp đồng với tools/blender/build_props.py). */
function roleOf(node: THREE.Object3D): Role {
  for (let o: THREE.Object3D | null = node; o; o = o.parent) {
    const m = /_(Glass|Contents|Solid|Cap)(_\d+)?$/.exec(o.name)
    if (m) return m[1] as Role
  }
  throw new Error(`Mesh "${node.name}" không theo quy ước tên *_Glass | *_Contents | *_Solid | *_Cap`)
}

/** Nhân bản một GLB, gắn vật liệu hiển thị và lớp phản chiếu cho thuỷ tinh. */
export function dressModel(source: THREE.Group, materials: LabMaterials, contents?: THREE.Material): THREE.Group {
  const model = source.clone(true)
  const meshes: THREE.Mesh[] = []
  model.traverse((n) => {
    if ((n as THREE.Mesh).isMesh) meshes.push(n as THREE.Mesh)
  })
  for (const mesh of meshes) {
    const original = mesh.material as THREE.MeshStandardMaterial
    const clear = original.name === 'Mat_BoroGlass'
    mesh.material = roleOf(mesh) === 'Contents' && contents ? contents : materials.resolve(original)
    const seeThrough = clear || mesh.material.transparent
    mesh.castShadow = !seeThrough
    mesh.receiveShadow = !seeThrough
    if (!seeThrough) continue
    mesh.renderOrder = roleOf(mesh) === 'Contents' ? ORDER.bottled : ORDER.glass
    if (!clear || !materials.refraction) continue
    const shine = new THREE.Mesh(mesh.geometry, materials.reflection)
    shine.renderOrder = ORDER.reflection
    shine.raycast = () => undefined
    mesh.add(shine)
  }
  return model
}

/** Gần trắng = dung dịch không màu. */
const isColorless = (hex: string): boolean => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l > 0.7

const LABEL_SHAPE: Partial<Record<PropKind, Pick<LabelSpec, 'radius' | 'width' | 'height' | 'y' | 'band'>>> = {
  reagent_bottle: { radius: 0.0287, width: 0.05, height: 0.046, y: 0.045, band: '#1f5fa8' },
  dropper_bottle: { radius: 0.0207, width: 0.036, height: 0.029, y: 0.03, band: '#7b3fa0' },
  solid_jar: { radius: 0.0297, width: 0.044, height: 0.031, y: 0.029, band: '#8a5a2b' },
}

function labelText(spec: PropSpec): { title: string; detail: string } {
  if (!spec.speciesId) return { title: spec.label, detail: 'Chỉ thị' }
  const title = toDisplay(spec.speciesId)
  if (spec.kind === 'solid_jar') return { title, detail: spec.label.replace(/\s*\(.*\)$/, '') }
  return { title, detail: spec.label.split(' ').slice(1).join(' ') }
}

export async function buildProps(specs: PropSpec[], assets: AssetLoader, materials: LabMaterials, anisotropy: number): Promise<PropView[]> {
  const models = await Promise.all(specs.map((s) => assets.model(modelUrl(s.kind))))
  const labelled = specs.filter((s) => LABEL_SHAPE[s.kind])
  const labels = new Map(
    buildLabels(labelled.map((s) => ({ ...labelText(s), ...LABEL_SHAPE[s.kind]! })), anisotropy).map((mesh, i) => [labelled[i]!.id, mesh]),
  )
  return specs.map((spec, i) => {
    const contents = !spec.tintHex ? undefined
      : spec.kind === 'solid_jar' ? materials.contents(spec.tintHex, METALS.has(spec.speciesId ?? ''))
        : materials.solution(spec.tintHex, isColorless(spec.tintHex))
    const root = dressModel(models[i]!, materials, contents)
    root.position.set(...spec.position)
    root.rotation.set(...(spec.rotation ?? [0, 0, 0]))
    root.userData.propId = spec.id
    const label = labels.get(spec.id)
    if (label) root.add(label)
    let cap: THREE.Object3D | null = null
    root.traverse((o) => {
      if (!cap && /_Cap$/.test(o.name)) cap = o
    })
    const visuals = isVessel(spec.kind) ? new VesselVisuals(spec.kind, materials.refraction) : null
    if (visuals) root.add(visuals.group)
    return { spec, root, cap, visuals, home: { position: root.position.clone(), rotation: root.quaternion.clone() } }
  })
}

export const heightOf = (view: PropView): number => KINDS[view.spec.kind].height
