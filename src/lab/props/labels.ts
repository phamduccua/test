import * as THREE from 'three/webgpu'
import { makeCanvas } from '../room/textures/canvas'

export interface LabelSpec {
  title: string
  detail: string
  band: string
  /** Bán kính thân chai và kích thước nhãn (mét). */
  radius: number
  width: number
  height: number
  y: number
}

const CELL = { w: 256, h: 176 }
const COLS = 6
const ARC_SEGMENTS = 14

/** Gộp mọi nhãn chai vào một atlas: một texture và một vật liệu cho cả kệ hoá chất. */
export function buildLabels(specs: LabelSpec[], anisotropy: number): THREE.Mesh[] {
  const rows = Math.ceil(specs.length / COLS)
  const canvas = makeCanvas(CELL.w * COLS, CELL.h * rows, (g) => {
    specs.forEach((s, i) => {
      const x = (i % COLS) * CELL.w
      const y = Math.floor(i / COLS) * CELL.h
      g.fillStyle = '#fbf9f4'
      g.fillRect(x, y, CELL.w, CELL.h)
      g.fillStyle = s.band
      g.fillRect(x, y, CELL.w, 30)
      g.textAlign = 'center'
      g.fillStyle = '#1b2230'
      let size = 72
      do g.font = `700 ${(size -= 3)}px "Segoe UI", system-ui, sans-serif`
      while (g.measureText(s.title).width > CELL.w - 22)
      g.fillText(s.title, x + CELL.w / 2, y + 98)
      g.font = '600 44px "Segoe UI", system-ui, sans-serif'
      g.fillText(s.detail, x + CELL.w / 2, y + 154, CELL.w - 20)
    })
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = anisotropy
  const material = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.75 })
  return specs.map((s, i) => {
    const arc = s.width / s.radius
    const geometry = new THREE.CylinderGeometry(s.radius, s.radius, s.height, ARC_SEGMENTS, 1, true, -arc / 2, arc)
    const uv = geometry.getAttribute('uv')
    const row = Math.floor(i / COLS)
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLS) + uv.getX(k)) / COLS, 1 - (row + 1 - uv.getY(k)) / rows)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.y = s.y
    return mesh
  })
}
