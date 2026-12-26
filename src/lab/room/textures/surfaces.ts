import { makeCanvas, seeded, type Ctx } from './canvas'

/** Vẽ một hình ở cả các mép đối diện để texture lặp liền mạch. */
function wrapped(size: number, x: number, y: number, r: number, draw: (x: number, y: number) => void): void {
  for (const ox of [0, x < r ? size : x > size - r ? -size : 0]) {
    for (const oy of [0, y < r ? size : y > size - r ? -size : 0]) {
      draw(x + ox, y + oy)
      if (oy === 0 && y >= r && y <= size - r) break
    }
    if (ox === 0 && x >= r && x <= size - r) break
  }
}

/** Sàn terrazzo: hạt đá nhiều cỡ, cạnh góc cạnh, trên nền xi măng sáng. */
export function terrazzo(): HTMLCanvasElement {
  const rand = seeded(101)
  const chips = ['#8f877c', '#b9aa96', '#6f6a64', '#cdbfa9', '#a39a8e', '#e9e4da', '#9c7f63', '#57534e']
  return makeCanvas(1024, 1024, (g, S) => {
    g.fillStyle = '#cbc6bd'
    g.fillRect(0, 0, S, S)
    const chip = (r: number) => {
      const x = rand() * S
      const y = rand() * S
      const n = 5 + Math.floor(rand() * 3)
      const spin = rand() * 6.28
      const shape = Array.from({ length: n }, (_, i) => {
        const a = spin + (i / n) * 6.28
        const d = r * (0.6 + rand() * 0.5)
        return [Math.cos(a) * d, Math.sin(a) * d * 0.8] as const
      })
      g.fillStyle = chips[Math.floor(rand() * chips.length)]!
      g.globalAlpha = 0.45 + rand() * 0.45
      wrapped(S, x, y, r * 1.2, (cx, cy) => {
        g.beginPath()
        shape.forEach(([dx, dy], i) => (i ? g.lineTo(cx + dx, cy + dy) : g.moveTo(cx + dx, cy + dy)))
        g.fill()
      })
    }
    for (let i = 0; i < 5200; i++) chip(1.5 + rand() * 2.5)
    for (let i = 0; i < 1300; i++) chip(4 + rand() * 5)
    for (let i = 0; i < 170; i++) chip(9 + rand() * 7)
    g.globalAlpha = 1
  })
}

function bricks(g: Ctx, S: number, cols: number, rows: number, joint: number, paint: (r: number, c: number) => string, jointColor: string): void {
  g.fillStyle = jointColor
  g.fillRect(0, 0, S, S)
  const w = S / cols
  const h = S / rows
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < cols; c++) {
      const x = c * w + (r % 2) * (w / 2)
      g.fillStyle = paint(r, (c + cols) % cols)
      g.beginPath()
      g.roundRect(x + joint / 2, r * h + joint / 2, w - joint, h - joint, 5)
      g.fill()
    }
  }
}

const BRICK = { cols: 4, rows: 12, joint: 7 }

/** Tường gạch thẻ men trắng; `height` là bản đồ độ cao cho bump. */
export function whiteBrick(height: boolean): HTMLCanvasElement {
  const rand = seeded(202)
  return makeCanvas(1024, 1024, (g, S) => {
    const tones = Array.from({ length: BRICK.cols * BRICK.rows }, () => 226 + Math.floor(rand() * 18))
    bricks(g, S, BRICK.cols, BRICK.rows, BRICK.joint, (r, c) => {
      const v = tones[r * BRICK.cols + c]!
      return height ? '#dcdcdc' : `rgb(${v},${v - 2},${v - 7})`
    }, height ? '#3c3c3c' : '#b4afa6')
  })
}

/** Vân gỗ sồi dọc thớ (thớ chạy theo trục v); `horizontal` cho lam trần chạy ngang. */
export function oak(horizontal: boolean): HTMLCanvasElement {
  const rand = seeded(505)
  return makeCanvas(1024, 1024, (g, S) => {
    if (horizontal) {
      g.translate(S, 0)
      g.rotate(Math.PI / 2)
    }
    g.fillStyle = '#b98a5c'
    g.fillRect(0, 0, S, S)
    for (let x = 0; x < S; x += 2) {
      const t = (x / S) * Math.PI * 2
      const wave = Math.sin(t * 9) * 9 + Math.sin(t * 23 + 1) * 7 + Math.sin(t * 61) * 4 + (rand() - 0.5) * 16
      g.fillStyle = `rgb(${182 + wave},${135 + wave * 0.85},${89 + wave * 0.65})`
      g.fillRect(x, 0, 2, S)
    }
    for (let i = 0; i < 2600; i++) {
      const y = rand() * S
      const len = 14 + rand() * 90
      const x = rand() * S
      g.fillStyle = `rgba(92,56,26,${0.08 + rand() * 0.16})`
      g.fillRect(x, y, 1 + rand(), len)
      if (y + len > S) g.fillRect(x, y - S, 1.5, len)
    }
  })
}

/** Đá granite đen: hạt khoáng li ti. */
export function blackStone(): HTMLCanvasElement {
  const rand = seeded(404)
  return makeCanvas(512, 512, (g, S) => {
    g.fillStyle = '#232427'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 9000; i++) {
      const light = rand()
      g.fillStyle = light > 0.93 ? 'rgba(176,180,188,.34)' : light > 0.5 ? 'rgba(96,100,108,.2)' : 'rgba(6,7,9,.4)'
      const s = 0.6 + rand() * 1.1
      g.fillRect(rand() * S, rand() * S, s, s)
    }
  })
}
