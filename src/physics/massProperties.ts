import type { ColliderShape } from './PhysicsWorld'

export interface MassProperties {
  /** Trọng tâm trong hệ toạ độ của vật (gốc ở đáy). */
  center: { x: number; y: number; z: number }
  /** Mômen quán tính quanh ba trục của vật, đặt tại trọng tâm. */
  inertia: { x: number; y: number; z: number }
}

interface Part extends MassProperties {
  volume: number
}

/** Hình trụ đứng; `inertia` tính cho khối lượng 1 kg. */
function cylinder(radius: number, halfHeight: number, y: number, volume = 2 * Math.PI * radius ** 2 * halfHeight): Part {
  const side = radius ** 2 / 4 + halfHeight ** 2 / 3
  return { volume, center: { x: 0, y, z: 0 }, inertia: { x: side, y: radius ** 2 / 2, z: side } }
}

function partOf(s: ColliderShape): Part {
  switch (s.type) {
    case 'cylinder':
      return cylinder(s.radius, s.halfHeight, s.y)
    case 'capsule':
      // Hai chỏm cầu bằng thể tích một đoạn trụ dài thêm 2r/3 mỗi đầu
      return cylinder(s.radius, s.halfHeight + (s.radius * 2) / 3, s.y)
    case 'box': {
      const [a, b, c] = s.half
      const [x, y, z] = s.at
      return { volume: 8 * a * b * c, center: { x, y, z }, inertia: { x: (b * b + c * c) / 3, y: (a * a + c * c) / 3, z: (a * a + b * b) / 3 } }
    }
    case 'frustum': {
      const { r0, r1, y0, y1 } = s
      const h = y1 - y0
      const sum = r0 * r0 + r0 * r1 + r1 * r1
      const y = y0 + (h * (r0 * r0 + 2 * r0 * r1 + 3 * r1 * r1)) / (4 * sum)
      return cylinder(Math.sqrt(sum / 3), h / 2, y, (Math.PI * h * sum) / 3)
    }
  }
}

/**
 * Trọng tâm và mômen quán tính của vật ghép từ các khối đồng chất, khối lượng chia theo thể tích.
 * Tự tính thay vì để Rapier suy từ bao lồi: với bao lồi cỡ vài centimet, Rapier 0.12 cho trọng tâm lệch
 * hơn chục centimet ra ngoài vật (đo được ở nút cao su nhỏ), nên vật lộn nhào và treo lệch khỏi tay cầm.
 */
export function massProperties(shapes: ColliderShape[], massKg: number): MassProperties {
  const parts = shapes.map(partOf)
  const total = parts.reduce((v, p) => v + p.volume, 0)
  const center = { x: 0, y: 0, z: 0 }
  for (const p of parts) {
    center.x += (p.center.x * p.volume) / total
    center.y += (p.center.y * p.volume) / total
    center.z += (p.center.z * p.volume) / total
  }
  const inertia = { x: 0, y: 0, z: 0 }
  for (const p of parts) {
    const m = (massKg * p.volume) / total
    const dx = (p.center.x - center.x) ** 2
    const dy = (p.center.y - center.y) ** 2
    const dz = (p.center.z - center.z) ** 2
    inertia.x += m * (p.inertia.x + dy + dz)
    inertia.y += m * (p.inertia.y + dx + dz)
    inertia.z += m * (p.inertia.z + dx + dy)
  }
  return { center, inertia }
}
