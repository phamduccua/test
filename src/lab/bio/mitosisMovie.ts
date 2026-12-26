import { mitosisAt } from '../../bio/index'
import { seeded } from '../room/textures/canvas'

type Ctx = CanvasRenderingContext2D

/** Nửa bề ngang vùng nhìn khi theo dõi một tế bào, micromet. */
export const MITOSIS_VIEW_UM = 21

const CELL = { w: 30, h: 24 }
/** Hành tây thật có 2n = 16; vẽ 2n = 8 để từng chiếc không che nhau, và ghi rõ điều đó trên bảng. */
const CHROMOSOME_COUNT = 8
const POLE_X = 8.4
const CHROMATIN = '#8e1230'
const ease = (k: number): number => k * k * (3 - 2 * k)
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

interface Chromosome {
  /** Chỗ trong nhân ở kì đầu. */
  x: number
  y: number
  turn: number
  wave: number
  /** Chỗ trên mặt phẳng xích đạo. */
  plateY: number
}

const rand = seeded(2024)
const CHROMOSOMES: Chromosome[] = Array.from({ length: CHROMOSOME_COUNT }, (_, k) => {
  // Góc vàng: rải đều trong nhân, không dồn cục
  const a = k * 2.4
  const d = Math.sqrt((k + 0.5) / CHROMOSOME_COUNT) * 4
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, turn: rand() * Math.PI, wave: rand() * 6.28, plateY: (k - (CHROMOSOME_COUNT - 1) / 2) * 2.35 }
})

/** Một nhiễm sắc tử: `coil` 0 là sợi mảnh lượn sóng nửa dài `loose`, 1 là que ngắn dày. `vee` bẻ hai cánh. */
function strand(g: Ctx, x: number, y: number, turn: number, coil: number, wave: number, vee: number, loose: number): void {
  const half = lerp(loose, 0.66, coil)
  const wiggle = lerp(1.1, 0.04, coil)
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  g.lineWidth = lerp(0.22, 0.46, coil)
  g.beginPath()
  for (let k = 0; k <= 12; k++) {
    const u = (k / 12) * 2 - 1
    const along = u * half
    const across = Math.sin(u * 5 + wave) * wiggle + Math.abs(u) * vee
    g.lineTo(x + c * along - s * across, y + s * along + c * across)
  }
  g.stroke()
}

function nucleus(g: Ctx, x: number, r: number, alpha: number): void {
  if (alpha <= 0) return
  g.globalAlpha = alpha
  g.beginPath()
  g.arc(x, 0, r, 0, 7)
  g.fillStyle = 'rgba(224,140,158,.45)'
  g.fill()
  g.strokeStyle = '#a8425c'
  g.lineWidth = 0.35
  g.stroke()
  g.beginPath()
  g.arc(x + r * 0.3, -r * 0.25, r * 0.2, 0, 7)
  g.fillStyle = CHROMATIN
  g.fill()
  g.globalAlpha = 1
}

function spindle(g: Ctx, alpha: number): void {
  if (alpha <= 0) return
  g.globalAlpha = alpha
  g.strokeStyle = 'rgba(120,110,170,.7)'
  g.lineWidth = 0.18
  for (let k = -7; k <= 7; k++) {
    g.beginPath()
    g.moveTo(-12.4, k * 0.3)
    g.quadraticCurveTo(0, k * 2.3, 12.4, k * 0.3)
    g.stroke()
  }
  g.globalAlpha = 1
}

/** Một tế bào đỉnh rễ hành đi hết nguyên phân. Gốc toạ độ ở tâm tế bào, đơn vị micromet. */
export function paintMitosisMovie(g: Ctx, time: number): void {
  const { phase, progress } = mitosisAt(time)
  const k = ease(progress)
  g.fillStyle = '#d28f9c'
  g.fillRect(-MITOSIS_VIEW_UM, -MITOSIS_VIEW_UM, MITOSIS_VIEW_UM * 2, MITOSIS_VIEW_UM * 2)
  g.lineCap = g.lineJoin = 'round'
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      g.beginPath()
      g.roundRect(i * CELL.w - CELL.w / 2 + (j ? 9 : 0), j * CELL.h - CELL.h / 2, CELL.w, CELL.h, 2.5)
      g.fillStyle = i || j ? '#f6dfe3' : '#f7d3d9'
      g.fill()
      g.strokeStyle = '#d28f9c'
      g.lineWidth = 0.9
      g.stroke()
    }
  }

  const apart = phase === 'ana' ? k : phase === 'telo' || phase === 'done' ? 1 : 0
  const loosen = phase === 'telo' ? k : phase === 'done' ? 1 : 0
  const coil = phase === 'inter' ? 0 : phase === 'pro' ? k : 1 - loosen
  const align = phase === 'inter' || phase === 'pro' ? 0 : phase === 'meta' ? ease(Math.min(1, progress * 2)) : 1
  nucleus(g, 0, 7, phase === 'inter' ? 1 : phase === 'pro' ? 1 - ease(Math.max(0, progress * 2 - 1)) : 0)
  spindle(g, phase === 'pro' ? Math.max(0, progress * 2 - 1) : phase === 'meta' || phase === 'ana' ? 1 : phase === 'telo' ? 1 - k : 0)
  if (loosen > 0) for (const s of [-1, 1]) nucleus(g, s * POLE_X, 4.3, ease(Math.max(0, loosen * 2 - 1)))

  g.strokeStyle = CHROMATIN
  g.globalAlpha = lerp(0.6, 1, coil)
  for (const c of CHROMOSOMES) {
    const turn = lerp(lerp(c.turn, Math.PI / 2, align), c.turn, loosen)
    for (const s of [-1, 1]) {
      // Hai nhiễm sắc tử dính nhau ở tâm động cho tới kì sau
      const gap = 0.27 * coil * (1 - apart)
      const x = lerp(c.x, 0, align) - Math.sin(turn) * -s * gap + s * apart * POLE_X + loosen * c.x * 0.55
      const y = lerp(lerp(c.y, c.plateY, align) * (1 - apart * 0.2), c.y * 0.55, loosen) + Math.cos(turn) * -s * gap
      // Kì giữa hai cánh choãi ra thành hình chữ X; kì sau tâm động đi trước, hai cánh kéo theo sau thành chữ V
      const vee = s * lerp(-0.55 * coil, 1.5 * (1 - loosen), ease(Math.min(1, apart * 3)))
      strand(g, x, y, turn, coil, c.wave, vee, loosen > 0 ? 2.1 : 3.6)
    }
  }
  g.globalAlpha = 1

  // Tế bào thực vật: vách ngăn hình thành từ giữa ra hai bên
  const plate = phase === 'telo' ? k : phase === 'done' ? 1 : 0
  if (plate > 0) {
    g.strokeStyle = '#d28f9c'
    g.lineWidth = 0.9
    g.beginPath()
    g.moveTo(0, (-CELL.h / 2) * plate)
    g.lineTo(0, (CELL.h / 2) * plate)
    g.stroke()
  }
}
