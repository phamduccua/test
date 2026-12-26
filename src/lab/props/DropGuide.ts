import * as THREE from 'three/webgpu'
import { ORDER } from './labMaterials'

export interface GuideMark {
  position: THREE.Vector3
  radius: number
  /** active: thả tay là đúng chỗ này; option: nơi có thể đưa tới; blocked: không đặt được. */
  state: 'active' | 'option' | 'blocked'
}

const STYLE = {
  active: { color: 0x22c55e, ring: 1, fill: 0.45 },
  option: { color: 0x22c55e, ring: 0.9, fill: 0.2 },
  blocked: { color: 0xef4444, ring: 1, fill: 0.35 },
}
const LIFT = 0.0018

function materialsFor(state: GuideMark['state']): Record<'ring' | 'fill', THREE.Material> {
  const { color, ring, fill } = STYLE[state]
  const make = (opacity: number) => {
    const m = new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false })
    m.userData.onSurface = true
    return m
  }
  return { ring: make(ring), fill: make(fill) }
}

/** Vòng báo chỗ thả: xanh là được, đỏ là không. */
export class DropGuide {
  readonly group = new THREE.Group()
  private readonly marks: THREE.Group[] = []
  private readonly ring = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2)
  private readonly disc = new THREE.CircleGeometry(0.86, 48).rotateX(-Math.PI / 2)
  private readonly materials = { active: materialsFor('active'), option: materialsFor('option'), blocked: materialsFor('blocked') }

  show(marks: GuideMark[]): void {
    while (this.marks.length < marks.length) this.marks.push(this.build())
    this.marks.forEach((g, i) => {
      const m = marks[i]
      g.visible = m !== undefined
      if (!m) return
      g.position.copy(m.position)
      g.position.y += LIFT
      g.scale.set(m.radius, 1, m.radius)
      ;(g.children[0] as THREE.Mesh).material = this.materials[m.state].ring
      ;(g.children[1] as THREE.Mesh).material = this.materials[m.state].fill
    })
  }

  private build(): THREE.Group {
    const g = new THREE.Group()
    for (const geometry of [this.ring, this.disc]) {
      const mesh = new THREE.Mesh(geometry, this.materials.option.ring)
      mesh.renderOrder = ORDER.contactShadow + 0.5
      mesh.raycast = () => undefined
      g.add(mesh)
    }
    this.group.add(g)
    return g
  }
}
