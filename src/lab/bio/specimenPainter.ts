import { brownianOffset, budSize, stomaAperture, STREAMING_UM_PER_S, type SpecimenId } from '../../bio/index'
import { seeded } from '../room/textures/canvas'

type Ctx = CanvasRenderingContext2D
type Rand = () => number

export interface PaintOptions {
  /** Thể tích thể nguyên sinh 0..1, dùng cho biểu bì hành và khí khổng. */
  protoplast: number
  /** Giây kể từ khi đặt tiêu bản; null khi vật kính quá nhỏ để thấy chuyển động. */
  time: number | null
  /** Máu tươi thay cho tiêu bản nhuộm. */
  live: boolean
}

/** Phần tiêu bản cần vẽ, micromet: tâm và nửa bề ngang, nửa bề cao. */
export interface Field {
  x: number
  y: number
  rx: number
  ry: number
}

/**
 * Vẽ tiêu bản theo kích thước thật: hệ toạ độ là micromet gắn với lam kính. Nhờ vậy đổi vật kính
 * hay dời lam kính chỉ là đổi `field`, tỉ lệ giữa các tế bào luôn đúng.
 */
export function paintSpecimen(g: Ctx, id: SpecimenId, field: Field, options: PaintOptions): void {
  PAINTERS[id](g, field, options)
}

const PAINTERS: Record<SpecimenId, (g: Ctx, f: Field, o: PaintOptions) => void> = {
  onion: paintOnion, cheek: paintCheek, stomata: paintStomata, mitosis: paintMitosis, yeast: paintYeast, blood: paintBlood,
}

/** Hạt giống theo ô, để một tế bào giữ nguyên hình dạng ở mọi độ phóng đại. */
const cellRand = (salt: number, i: number, j: number): Rand => seeded(salt * 7919 + (i + 500) * 1009 + (j + 500) * 9176)

function eachCell({ x, y, rx, ry }: Field, w: number, h: number, visit: (i: number, j: number) => void): void {
  for (let j = Math.floor((y - ry) / h) - 1; j <= Math.ceil((y + ry) / h) + 1; j++) {
    for (let i = Math.floor((x - rx) / w) - 1; i <= Math.ceil((x + rx) / w) + 1; i++) visit(i, j)
  }
}

interface TileCell {
  x: number
  y: number
  col: number
  row: number
  /** Dãy ngẫu nhiên riêng của tế bào này. */
  rand(salt: number): Rand
}

/**
 * Lấp thị trường bằng một ô mẫu `n × n` tế bào lặp lại. Vật kính 4× nhìn thấy hàng trăm nghìn hồng cầu:
 * vẽ từng tế bào làm sập tiến trình đồ hoạ của trình duyệt, còn vẽ một ô rồi lát thì vài chục mili giây.
 */
function tiled(g: Ctx, f: Field, w: number, h: number, n: number, key: string | null, draw: (t: Ctx, cell: TileCell) => void): void {
  const wrap = (k: number) => ((k % n) + n) % n
  const cellAt = (i: number, j: number): TileCell => ({ x: i * w, y: j * h, col: i, row: j, rand: (salt) => cellRand(salt, wrap(i), wrap(j)) })
  // Hình đang chuyển động, hoặc chỉ thấy vài chục tế bào: vẽ thẳng rẻ hơn dựng cả ô
  // (tính theo cả khung hình chứ không theo `f`, để dải vẽ thêm khi kéo hình khớp với phần đã có)
  const scale = g.getTransform().a
  const view = g.canvas.width / scale
  if (key === null || (view / w) * (view / h) < (n * n) / 4) {
    eachCell(f, w, h, (i, j) => draw(g, cellAt(i, j)))
    return
  }
  const fullKey = `${key}|${scale}`
  if (tile?.key !== fullKey) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(n * w * scale))
    canvas.height = Math.max(1, Math.round(n * h * scale))
    const t = canvas.getContext('2d', { willReadFrequently: true })!
    t.scale(canvas.width / (n * w), canvas.height / (n * h))
    // Thêm một hàng ngoài mỗi mép để tế bào vắt qua mép ô vẫn liền
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) draw(t, cellAt(i, j))
    tile = { key: fullKey, canvas }
  }
  // Chép ô theo điểm ảnh nguyên: createPattern phải sao chép và nội suy cả ô lớn ở mỗi lần kéo hình, chậm gấp nhiều lần
  const { canvas } = tile
  const { e, f: down } = g.getTransform()
  g.save()
  g.resetTransform()
  for (let y = (Math.round(down) % canvas.height) - canvas.height; y < g.canvas.height; y += canvas.height) {
    for (let x = (Math.round(e) % canvas.width) - canvas.width; x < g.canvas.width; x += canvas.width) {
      if (x + canvas.width > 0 && y + canvas.height > 0) g.drawImage(canvas, x, y)
    }
  }
  g.restore()
}

/** Ô mẫu vẽ gần nhất: dời lam kính chỉ cần lát lại chứ không phải vẽ lại. */
let tile: { key: string; canvas: HTMLCanvasElement } | null = null

function blob(g: Ctx, x: number, y: number, rx: number, ry: number, rand: Rand, rough: number, turn = 0): void {
  const n = 14
  const r = Array.from({ length: n }, () => 1 + (rand() - 0.5) * rough)
  const at = (k: number) => {
    const a = (k / n) * Math.PI * 2
    const d = r[k % n]!
    const px = Math.cos(a) * rx * d
    const py = Math.sin(a) * ry * d
    return [x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)] as const
  }
  g.beginPath()
  for (let k = 0; k < n; k++) {
    const [ax, ay] = at(k)
    const [bx, by] = at(k + 1)
    if (k === 0) g.moveTo((at(n - 1)[0] + ax) / 2, (at(n - 1)[1] + ay) / 2)
    g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
  }
  g.closePath()
}

function fillBackground(g: Ctx, { x, y, rx, ry }: Field, color: string): void {
  g.fillStyle = color
  g.fillRect(x - rx, y - ry, rx * 2, ry * 2)
}

const ONION = { w: 270, h: 66, wall: 4.5 }

/** Vách dọc chung của hai hàng tế bào: hơi lượn, không thẳng tắp. */
function onionRowY(j: number, x: number): number {
  const rand = cellRand(9, 0, j)
  return j * ONION.h + (rand() - 0.5) * 16 + Math.sin(x / 170 + rand() * 6.28) * 6 + Math.sin(x / 61 + rand() * 6.28) * 1.6
}

/** Vách ngang chung của hai tế bào kề nhau: vị trí và độ vát ngẫu nhiên. */
function onionEnd(i: number, j: number): { x: number; slant: number } {
  const rand = cellRand(2, i, j)
  const stagger = cellRand(10, 0, j)() * ONION.w
  return { x: i * ONION.w + stagger + (rand() - 0.5) * 110, slant: (rand() - 0.5) * 84 }
}

/** Đi quãng `s` dọc chu vi hình chữ nhật nửa cạnh a × b; trả về vị trí chuẩn hoá -1..1. */
function squareAt(s: number, a: number, b: number): [number, number] {
  if (s < 2 * a) return [s / a - 1, -1]
  if (s < 2 * a + 2 * b) return [1, (s - 2 * a) / b - 1]
  if (s < 4 * a + 2 * b) return [1 - (s - 2 * a - 2 * b) / a, 1]
  return [-1, 1 - (s - 4 * a - 2 * b) / b]
}

function paintOnion(g: Ctx, f: Field, { protoplast, time }: PaintOptions): void {
  fillBackground(g, f, '#f3ecdf')
  const { w, h, wall } = ONION
  const shrink = 1 - protoplast
  eachCell({ ...f, rx: f.rx + w }, w, h, (i, j) => {
    const rand = cellRand(1, i, j)
    const left = onionEnd(i, j)
    const right = onionEnd(i + 1, j)
    // Bỏ tế bào nằm hẳn ngoài phần cần vẽ: khi kéo hình, phần đó chỉ là một dải hẹp
    const spare = wall + Math.max(Math.abs(left.slant), Math.abs(right.slant)) / 2
    if (right.x + spare < f.x - f.rx || left.x - spare > f.x + f.rx) return
    const rows = [left.x, (left.x + right.x) / 2, right.x].flatMap((x) => [onionRowY(j, x), onionRowY(j + 1, x)])
    if (Math.max(...rows) + h / 4 < f.y - f.ry || Math.min(...rows) - h / 4 > f.y + f.ry) return
    /** Toạ độ trong tế bào: u dọc 0..1, v ngang -1..1, bám theo vách lượn. */
    const at = (u: number, v: number): [number, number] => {
      const x = left.x + (right.x - left.x) * u + (left.slant + (right.slant - left.slant) * u) * v * 0.5
      const top = onionRowY(j, x)
      return [x, top + (onionRowY(j + 1, x) - top) * (v + 1) * 0.5]
    }
    g.beginPath()
    for (let k = 0; k <= 12; k++) g.lineTo(...at(k / 12, -1))
    for (let k = 12; k >= 0; k--) g.lineTo(...at(k / 12, 1))
    g.closePath()
    g.lineJoin = 'round'
    g.fillStyle = '#f7efe4'
    g.fill()
    g.lineWidth = wall
    g.strokeStyle = '#b9a58a'
    g.stroke()
    g.lineWidth = wall * 0.35
    g.strokeStyle = '#e9dcc4'
    g.stroke()

    // Thể nguyên sinh co dọc nhiều hơn ngang; góc bo tròn dần khi rời khỏi thành
    const len = right.x - left.x
    const halfU = (0.5 - 5 / len) * (1 - shrink * 0.62)
    const halfV = (1 - 7 / h) * (1 - shrink * 0.42)
    const cu = 0.5 + (rand() - 0.5) * (1 - 2 * halfU) * 0.6
    const cv = (rand() - 0.5) * (1 - halfV) * 0.9
    const power = 9 - Math.min(1, shrink * 2.2) * 6.2
    /** Điểm trên viền thể nguyên sinh theo hướng (c, q), lùi vào trong `inset` micromet. */
    const onEdge = (c: number, q: number, inset: number): [number, number] => {
      const d = (Math.abs(c) ** power + Math.abs(q) ** power) ** (-1 / power)
      return at(cu + c * d * (halfU - inset / len), cv + q * d * (halfV - (inset * 2) / h))
    }
    const outline = (inset: number) => {
      g.beginPath()
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * Math.PI * 2
        g.lineTo(...onEdge(Math.cos(a), Math.sin(a), inset))
      }
      g.closePath()
    }
    if (shrink > 0.05) {                                   // sợi Hecht nối màng với thành
      g.strokeStyle = 'rgba(150,90,130,.35)'
      g.lineWidth = 0.8
      for (let k = 0; k < 8; k++) {
        const t = (k + 0.5) / 8
        const side = k % 2 ? -1 : 1
        g.beginPath()
        g.moveTo(...at(cu + (t * 2 - 1) * halfU * 0.85, cv + side * halfV * 0.97))
        g.lineTo(...at(0.06 + t * 0.88, side * 0.95))
        g.stroke()
      }
    }
    outline(0)
    g.fillStyle = 'rgba(233,205,222,.9)'
    g.fill()
    g.strokeStyle = 'rgba(120,60,105,.75)'
    g.lineWidth = 1.2
    g.stroke()
    outline(3.5)
    // Sắc tố đậm lên khi không bào mất nước; vài tế bào nhạt màu như mẫu thật
    const tone = 0.3 + rand() * 0.34 + shrink * 0.4
    g.fillStyle = `rgba(164,58,132,${Math.min(0.92, tone).toFixed(3)})`
    g.fill()
    const side = rand() > 0.5 ? 1 : -1
    const [nx, ny] = at(cu + (rand() - 0.5) * halfU * 1.2, cv + side * (halfV - 20 / h))
    g.beginPath()
    g.ellipse(nx, ny, 10, 7, 0, 0, 7)
    g.fillStyle = 'rgba(214,190,206,.95)'
    g.fill()
    g.strokeStyle = 'rgba(93,58,99,.8)'
    g.lineWidth = 1.2
    g.stroke()
    g.beginPath()
    g.arc(nx + 2, ny - 1, 2.1, 0, 7)
    g.fillStyle = 'rgba(93,58,99,.85)'
    g.fill()

    if (time === null) return
    // Hạt trôi theo dòng tế bào chất, trong lớp mỏng giữa màng sinh chất và không bào
    const a = halfU * len
    const b = (halfV * h) / 2
    const around = 4 * (a + b)
    const drift = rand() > 0.5 ? 1 : -1
    g.fillStyle = 'rgba(96,52,92,.9)'
    g.beginPath()
    for (let k = 0; k < 46; k++) {
      const start = rand() * around
      const speed = STREAMING_UM_PER_S * (0.6 + rand() * 0.8)
      const [c, q] = squareAt((((start + drift * speed * time) % around) + around) % around, a, b)
      const [px, py] = onEdge(c, q, 1 + rand() * 1.8)
      const r = 0.5 + rand() * 0.45
      g.moveTo(px + r, py)
      g.arc(px, py, r, 0, 7)
    }
    g.fill()
  })
}

function paintCheek(g: Ctx, f: Field, { time }: PaintOptions): void {
  fillBackground(g, f, '#eff4f8')
  tiled(g, f, 92, 88, 14, time === null ? 'cheek' : null, (g, cell) => {
    const rand = cell.rand(3)
    if (rand() < 0.36) return
    const x = cell.x + (rand() - 0.5) * 64
    const y = cell.y + (rand() - 0.5) * 60
    const r = 27 + rand() * 9
    blob(g, x, y, r * 1.12, r, rand, 0.42, rand() * 3)
    g.fillStyle = 'rgba(150,188,226,.55)'
    g.fill()
    g.strokeStyle = 'rgba(84,130,182,.9)'
    g.lineWidth = 0.8
    g.stroke()
    g.save()
    g.clip()
    for (let k = 0; k < 46; k++) {
      g.fillStyle = `rgba(60,104,170,${0.12 + rand() * 0.25})`
      g.beginPath()
      g.arc(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2, 0.4 + rand() * 0.8, 0, 7)
      g.fill()
    }
    g.restore()
    blob(g, x + (rand() - 0.5) * 9, y + (rand() - 0.5) * 9, 5.2, 4.3, rand, 0.12)
    g.fillStyle = '#26478f'
    g.fill()
  })
  // Vi khuẩn khoang miệng quanh tế bào; nhỏ cỡ 1 µm nên chỉ thấy ở vật kính 40×
  if (time === null) return
  eachCell(f, 20, 20, (i, j) => {
    const rand = cellRand(11, i, j)
    if (rand() < 0.45) return
    const [dx, dy] = brownianOffset(0.5, time, rand)
    const x = (i + rand()) * 20 + dx
    const y = (j + rand()) * 20 + dy
    const turn = rand() * 3.14 + dx * 0.5
    const long = rand() > 0.5 ? 1.1 : 0.05
    g.strokeStyle = 'rgba(38,71,143,.9)'
    g.lineWidth = 0.95
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(x - Math.cos(turn) * long, y - Math.sin(turn) * long)
    g.lineTo(x + Math.cos(turn) * long, y + Math.sin(turn) * long)
    g.stroke()
  })
}

function paintStomata(g: Ctx, f: Field, { protoplast }: PaintOptions): void {
  const aperture = stomaAperture(protoplast)
  const shrink = 1 - protoplast
  fillBackground(g, f, '#e3edcf')
  const half = 46                                          // nửa bề ngang lục giác
  const rise = 33                                          // nửa chiều cao
  const w = half * 1.5
  const h = rise * 2
  tiled(g, f, w, h, 24, `stomata${protoplast.toFixed(3)}`, (g, cell) => {
    const rand = cell.rand(4)
    const { x } = cell
    const y = cell.y + (cell.col % 2 ? rise : 0)
    // Lục giác chung cạnh, chung đỉnh: mô biểu bì kín, không có khe hở hay chồng lấn
    g.beginPath()
    for (const [dx, dy] of [[1, 0], [0.5, 1], [-0.5, 1], [-1, 0], [-0.5, -1], [0.5, -1]] as const) g.lineTo(x + dx * half, y + dy * rise)
    g.closePath()
    g.fillStyle = `rgb(${212 + rand() * 12},${228 + rand() * 8},${186 + rand() * 12})`
    g.fill()
    g.strokeStyle = '#9db27f'
    g.lineWidth = 2
    g.stroke()
    const plain = rand() < 0.66
    if (plain && shrink > 0.05) {                          // tế bào biểu bì cũng co nguyên sinh trong nước muối
      blob(g, x, y, half * (0.86 - shrink * 0.32), rise * (0.88 - shrink * 0.32), cell.rand(12), 0.16)
      g.fillStyle = 'rgba(196,216,160,.75)'
      g.fill()
      g.strokeStyle = 'rgba(120,146,88,.8)'
      g.lineWidth = 0.9
      g.stroke()
    }
    if (plain) return
    g.save()
    g.translate(x, y)
    g.rotate((rand() - 0.5) * 0.3)
    // Tế bào phụ ôm quanh khí khổng, đặc trưng của lá thài lài
    g.strokeStyle = '#a9bd8b'
    g.lineWidth = 1.2
    g.beginPath()
    g.ellipse(0, 0, 33, 21, 0, 0, 7)
    g.moveTo(-33, 0)
    g.lineTo(-23, 0)
    g.moveTo(23, 0)
    g.lineTo(33, 0)
    g.stroke()
    const open = (2.4 + rand() * 3.2) * aperture
    const bulge = 13 + 4 * aperture                        // trương nước thì thành ngoài phồng ra
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(-23, 0)
      g.bezierCurveTo(-21, s * bulge, 21, s * bulge, 23, 0)
      g.bezierCurveTo(12, s * open, -12, s * open, -23, 0)
      g.fillStyle = '#a5cd76'
      g.fill()
      g.strokeStyle = '#557a37'
      g.lineWidth = 1.2
      g.stroke()
      for (let k = 0; k < 9; k++) {
        const t = (k + 0.5) / 9
        const px = -17 + 34 * t
        g.beginPath()
        g.ellipse(px, s * (open + 1.5 + (Math.sin(t * Math.PI) * (5.6 + 1.9 * aperture) - open) * (0.35 + rand() * 0.5)), 1.9, 1.5, 0, 0, 7)
        g.fillStyle = '#2f7d32'
        g.fill()
      }
    }
    g.beginPath()
    g.moveTo(-14, 0)
    g.quadraticCurveTo(0, open * 1.5, 14, 0)
    g.quadraticCurveTo(0, -open * 1.5, -14, 0)
    g.fillStyle = '#39452c'
    if (open > 0.1) g.fill()
    g.restore()
  })
}

type Phase = 'inter' | 'pro' | 'meta' | 'ana' | 'telo'

/** Tỉ lệ các kì gần với chỉ số phân bào đo được ở đỉnh rễ hành. */
function pickPhase(v: number): Phase {
  if (v < 0.72) return 'inter'
  if (v < 0.85) return 'pro'
  if (v < 0.91) return 'meta'
  return v < 0.955 ? 'ana' : 'telo'
}

function paintMitosis(g: Ctx, f: Field): void {
  fillBackground(g, f, '#fbeef0')
  const w = 27
  const h = 23
  const rows = 40
  tiled(g, f, w, h, rows, 'mitosis', (g, cell) => {
    const rand = cell.rand(5)
    const x = cell.x + (cellRand(6, 0, ((cell.row % rows) + rows) % rows)() - 0.5) * 18
    const { y } = cell
    g.beginPath()
    g.roundRect(x - w / 2, y - h / 2, w, h, 3)
    g.fillStyle = `rgb(${244 - rand() * 8},${208 - rand() * 14},${214 - rand() * 12})`
    g.fill()
    g.strokeStyle = '#d28f9c'
    g.lineWidth = 0.9
    g.stroke()
    g.save()
    g.translate(x, y)
    drawPhase(g, pickPhase(rand()), rand)
    g.restore()
  })
}

function chromosome(g: Ctx, x: number, y: number, len: number, turn: number, bend: number): void {
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  g.beginPath()
  g.moveTo(x - c * len, y - s * len)
  g.quadraticCurveTo(x - s * bend, y + c * bend, x + c * len, y + s * len)
  g.stroke()
}

function drawPhase(g: Ctx, phase: Phase, rand: Rand): void {
  g.strokeStyle = g.fillStyle = '#8e1230'
  g.lineCap = 'round'
  g.lineWidth = 1.15
  if (phase === 'inter') {
    g.fillStyle = 'rgba(190,64,92,.72)'
    g.beginPath()
    g.arc(0, 0, 6.6, 0, 7)
    g.fill()
    g.fillStyle = '#8e1230'
    g.beginPath()
    g.arc(1.6, -1.2, 1.5, 0, 7)
    g.fill()
  } else if (phase === 'pro') {
    g.fillStyle = 'rgba(214,120,140,.4)'
    g.beginPath()
    g.arc(0, 0, 7.4, 0, 7)
    g.fill()
    for (let k = 0; k < 12; k++) {
      const a = rand() * 6.28
      const d = rand() * 4.6
      chromosome(g, Math.cos(a) * d, Math.sin(a) * d, 2.4, rand() * 3.14, (rand() - 0.5) * 4)
    }
  } else if (phase === 'meta') {
    for (let k = 0; k < 9; k++) chromosome(g, (rand() - 0.5) * 1.6, -7 + k * 1.75, 1.7, (rand() - 0.5) * 0.7, 0.5)
  } else if (phase === 'ana') {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const y = -4.8 + k * 1.6
        chromosome(g, s * 5.2, y, 2, (y > 0 ? 0.5 : -0.5) * s, 0)
      }
    }
  } else {
    for (const s of [-1, 1]) {
      blob(g, s * 7.6, 0, 2.7, 5, rand, 0.2)
      g.fill()
    }
    g.strokeStyle = '#d28f9c'
    g.lineWidth = 0.9
    g.beginPath()
    g.moveTo(0, -11)
    g.lineTo(0, 11)
    g.stroke()
  }
}

function paintYeast(g: Ctx, f: Field, { time }: PaintOptions): void {
  fillBackground(g, f, '#eef1ea')
  // Cả đám trôi chậm theo dịch dưới lamen, mỗi tế bào còn rung Brown riêng
  const shift = (time ?? 0) * 1.2
  g.save()
  g.translate(shift, shift * 0.3)
  tiled(g, { x: f.x - shift, y: f.y - shift * 0.3, rx: f.rx, ry: f.ry }, 13, 13, 40, time === null ? 'yeast' : null, (g, at) => {
    const rand = at.rand(7)
    if (rand() < 0.5) return
    const [dx, dy] = time === null ? [0, 0] : brownianOffset(3, time, at.rand(13))
    const x = at.x + (rand() - 0.5) * 9 + dx
    const y = at.y + (rand() - 0.5) * 9 + dy
    const r = 2.6 + rand() * 1.1
    const turn = rand() * 3.14 + dx * 0.25
    const cell = (cx: number, cy: number, rr: number, color: string) => {
      g.beginPath()
      g.ellipse(cx, cy, rr * 1.2, rr, turn, 0, 7)
      g.fillStyle = color
      g.fill()
      g.strokeStyle = '#7d7449'
      g.lineWidth = 0.35
      g.stroke()
    }
    // Gần nửa số tế bào đang có chồi lúc bắt đầu xem, số còn lại nảy dần sau đó
    const bud = r * budSize(rand() * 1.4 - 0.85, time ?? 0)
    if (bud > 0.15) cell(x + Math.cos(turn) * (r * 1.12 + bud), y + Math.sin(turn) * (r * 1.12 + bud), bud, '#c9ba80')
    cell(x, y, r, '#ddd3a8')
    g.beginPath()
    g.arc(x - Math.cos(turn) * r * 0.35, y - Math.sin(turn) * r * 0.35, r * 0.46, 0, 7)
    g.fillStyle = 'rgba(246,243,226,.9)'
    g.fill()
    g.beginPath()
    g.arc(x + Math.cos(turn) * r * 0.55, y + Math.sin(turn) * r * 0.55, r * 0.22, 0, 7)
    g.fillStyle = '#4a6f9c'
    g.fill()
  })
  g.restore()
}

function paintBlood(g: Ctx, f: Field, { time, live }: PaintOptions): void {
  if (live) return paintFreshBlood(g, f, time ?? 0)
  fillBackground(g, f, '#f8f1ec')
  tiled(g, f, 9.4, 9.4, 50, 'blood', (g, cell) => {
    const rand = cell.rand(8)
    const x = cell.x + (rand() - 0.5) * 5
    const y = cell.y + (rand() - 0.5) * 5
    const kind = rand()
    if (kind < 0.24) return
    if (kind > 0.992) return whiteCell(g, x, y, rand)
    if (kind > 0.95) {
      g.fillStyle = '#9a6bb5'
      g.beginPath()
      g.arc(x, y, 1.1, 0, 7)
      return g.fill()
    }
    const r = 3.75 + (rand() - 0.5) * 0.4
    const shade = g.createRadialGradient(x, y, r * 0.1, x, y, r)
    shade.addColorStop(0, 'rgba(246,208,202,.92)')
    shade.addColorStop(0.45, 'rgba(232,160,155,.92)')
    shade.addColorStop(0.85, 'rgba(212,112,112,.94)')
    shade.addColorStop(1, 'rgba(196,96,98,.94)')
    g.fillStyle = shade
    g.beginPath()
    g.ellipse(x, y, r, r * (0.92 + rand() * 0.08), rand() * 3, 0, 7)
    g.fill()
  })
}

/** Máu tươi trong nước muối sinh lí: trôi theo dòng, vài hồng cầu lật nghiêng lộ hình đĩa lõm. */
function paintFreshBlood(g: Ctx, f: Field, time: number): void {
  fillBackground(g, f, '#f4f3ea')
  const flow = { x: time * 6, y: time * 1.6 }
  g.save()
  g.translate(flow.x, flow.y)
  tiled(g, { x: f.x - flow.x, y: f.y - flow.y, rx: f.rx, ry: f.ry }, 11, 11, 50, null, (g, cell) => {
    const rand = cell.rand(14)
    const kind = rand()
    if (kind < 0.55) return
    const [dx, dy] = brownianOffset(3.7, time, cell.rand(15))
    const x = cell.x + (rand() - 0.5) * 6 + dx
    const y = cell.y + (rand() - 0.5) * 6 + dy
    if (kind > 0.996) {
      blob(g, x, y, 6.3, 6, rand, 0.14)
      g.fillStyle = 'rgba(226,226,214,.95)'
      g.fill()
      g.strokeStyle = 'rgba(130,130,112,.8)'
      g.lineWidth = 0.4
      return g.stroke()
    }
    const r = 3.75
    const tumble = rand() < 0.25 ? Math.abs(Math.cos(time * (0.25 + rand() * 0.5) + rand() * 6)) : 1
    const flat = Math.max(0.3, tumble)
    g.save()
    g.translate(x, y)
    g.rotate(rand() * 6.28 + time * (rand() - 0.5) * 0.3)
    g.beginPath()
    g.ellipse(0, 0, r, r * flat, 0, 0, 7)
    g.fillStyle = 'rgba(214,166,104,.85)'
    g.fill()
    g.strokeStyle = 'rgba(158,104,58,.85)'
    g.lineWidth = 0.4
    g.stroke()
    g.beginPath()
    g.ellipse(0, 0, r * 0.5, r * 0.5 * flat, 0, 0, 7)
    g.fillStyle = `rgba(240,220,178,${(0.8 * (flat - 0.3) / 0.7).toFixed(2)})`
    g.fill()
    g.restore()
  })
  g.restore()
}

function whiteCell(g: Ctx, x: number, y: number, rand: Rand): void {
  blob(g, x, y, 6.6, 6.2, rand, 0.12)
  g.fillStyle = '#e9d6ea'
  g.fill()
  g.fillStyle = '#6b3fa0'
  for (const [dx, dy] of [[-2.4, -1.2], [0.2, 1.5], [2.5, -0.8]] as const) {
    blob(g, x + dx, y + dy, 2.1, 1.8, rand, 0.25)
    g.fill()
  }
}
