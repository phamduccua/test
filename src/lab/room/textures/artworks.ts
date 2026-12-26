import { makeCanvas, type Ctx } from './canvas'

const FONT = '"Segoe UI", system-ui, sans-serif'

function text(g: Ctx, s: string, x: number, y: number, size: number, color: string, weight = 600, align: CanvasTextAlign = 'left'): void {
  g.font = `${weight} ${size}px ${FONT}`
  g.fillStyle = color
  g.textAlign = align
  g.fillText(s, x, y)
}

/** Màn hình lớn trên tường giảng dạy. */
export const screen = () =>
  makeCanvas(1280, 720, (g, w, h) => {
    g.fillStyle = '#0b1220'
    g.fillRect(0, 0, w, h)
    text(g, 'THỰC HÀNH HÓA HỌC 10', 64, 104, 50, '#f4efe6', 700)
    text(g, 'Phòng thí nghiệm tự do', 64, 150, 28, '#e0a36a')
    const rows: [string, string][] = [
      ['Kim loại + axit', 'Zn + 2HCl → ZnCl₂ + H₂↑'],
      ['Kết tủa bạc', 'AgNO₃ + HCl → AgCl↓ + HNO₃'],
      ['Trung hòa', 'NaOH + HCl → NaCl + H₂O'],
      ['Xúc tác MnO₂', '2H₂O₂ → 2H₂O + O₂↑'],
    ]
    rows.forEach(([name, eq], i) => {
      const y = 236 + i * 76
      text(g, name, 64, y, 28, '#8fa3bf', 500)
      text(g, eq, 400, y, 36, '#f4efe6')
    })
    text(g, 'Thang pH', 64, 574, 24, '#8fa3bf', 500)
    const ph = ['#d7263d', '#e4572e', '#f08a24', '#f3b61f', '#d9cf2b', '#a4c639', '#5fb04a', '#2f9e44', '#1f9e8f', '#1c86b0', '#2467b4', '#3a4fae', '#4f3ca3', '#5d2f94', '#4b1f7a']
    ph.forEach((c, i) => {
      g.fillStyle = c
      g.fillRect(64 + i * 77, 596, 73, 52)
      text(g, String(i), 100 + i * 77, 631, 24, '#fff', 700, 'center')
    })
  })

/** Số hiệu nguyên tử theo ô (chu kì, nhóm); chu kì 6-7 nhảy qua họ Lantan/Actini. */
export function atomicNumber(row: number, col: number): number {
  const start = [1, 3, 11, 19, 37, 55, 87][row]!
  if (row === 0) return col === 0 ? 1 : 2
  if (row <= 2) return col < 2 ? start + col : start + col - 10
  if (row <= 4 || col <= 2) return start + col
  return start + col + 14
}

export const periodicTable = () =>
  makeCanvas(1024, 652, (g, w, h) => {
  g.fillStyle = '#f8fafc'
  g.fillRect(0, 0, w, h)

  g.fillStyle = '#0f172a'
  g.fillRect(0, 0, w, 64)
  g.fillStyle = '#ffffff'
  g.font = 'bold 30px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('BẢNG TUẦN HOÀN CÁC NGUYÊN TỐ HÓA HỌC', w / 2, 43)

  const layout: (string | null)[][] = [
    ['H', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 'He'],
    ['Li', 'Be', null, null, null, null, null, null, null, null, null, null, 'B', 'C', 'N', 'O', 'F', 'Ne'],
    ['Na', 'Mg', null, null, null, null, null, null, null, null, null, null, 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'],
    ['K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr'],
    ['Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe'],
    ['Cs', 'Ba', 'La', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn'],
    ['Fr', 'Ra', 'Ac', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'],
  ]
  const colColor = (c: number, r: number) => {
    if (r === 0 && c === 0) return '#38bdf8'
    if (c === 0) return '#f87171'
    if (c === 1) return '#fb923c'
    if (c >= 2 && c <= 11) return '#facc15'
    if (c === 17) return '#c084fc'
    if (c === 16) return '#34d399'
    return '#60a5fa'
  }

  const cw = 52
  const ch = 66
  const startX = 44
  const startY = 92
  for (let r = 0; r < layout.length; r++) {
    for (let c = 0; c < 18; c++) {
      const sym = layout[r]![c]
      if (!sym) continue
      const x = startX + c * cw
      const y = startY + r * ch
      g.fillStyle = colColor(c, r)
      g.fillRect(x + 2, y + 2, cw - 4, ch - 4)
      g.strokeStyle = '#1e293b'
      g.lineWidth = 1.5
      g.strokeRect(x + 2, y + 2, cw - 4, ch - 4)
      g.fillStyle = '#0f172a'
      g.font = 'bold 20px system-ui, sans-serif'
      g.textAlign = 'center'
      g.fillText(sym, x + cw / 2, y + 40)
      g.font = '11px monospace'
      g.fillText(String(atomicNumber(r, c)), x + cw / 2, y + 18)
    }
  }
  })

export const safetyRules = () =>
  makeCanvas(512, 730, (g, w, h) => {
    g.fillStyle = '#f6f3ec'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#16294f'
    g.fillRect(0, 0, w, 110)
    text(g, 'NỘI QUY AN TOÀN', w / 2, 70, 42, '#fff', 700, 'center')
    const rules = ['Đeo kính và mặc áo blouse', 'Không nếm, ngửi trực tiếp hóa chất', 'Rót axit vào nước, không làm ngược lại', 'Khí độc: làm trong tủ hút', 'Biết vị trí vòi tắm khẩn cấp', 'Rửa tay, dọn bàn trước khi về']
    rules.forEach((r, i) => {
      const y = 188 + i * 88
      g.fillStyle = '#c8552b'
      g.beginPath()
      g.arc(52, y - 9, 24, 0, 7)
      g.fill()
      text(g, String(i + 1), 52, y, 28, '#fff', 700, 'center')
      text(g, r, 92, y, 22, '#23262d', 600)
    })
  })

/** Poster so sánh tế bào thực vật và động vật (Sinh học 10). */
export const cellPoster = () =>
  makeCanvas(720, 1034, (g, w, h) => {
    g.fillStyle = '#f6f3ec'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#1f5b3f'
    g.fillRect(0, 0, w, 96)
    text(g, 'CẤU TRÚC TẾ BÀO', w / 2, 64, 44, '#fff', 700, 'center')
    const ellipse = (x: number, y: number, rx: number, ry: number, fill: string, stroke = '#0000', line = 3, turn = 0) => {
      g.beginPath()
      g.ellipse(x, y, rx, ry, turn, 0, 7)
      g.fillStyle = fill
      g.fill()
      g.strokeStyle = stroke
      g.lineWidth = line
      g.stroke()
    }
    const note = (s: string, x: number, y: number, tx: number, ty: number) => {
      g.strokeStyle = '#4b5563'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(tx - 8, ty - 8)
      g.stroke()
      text(g, s, tx, ty, 23, '#23262d', 600)
    }
    const nucleus = (x: number, y: number) => {
      ellipse(x, y, 44, 40, '#b99ad6', '#6b4a94')
      ellipse(x + 8, y - 4, 13, 13, '#6b4a94')
    }
    const mitochondrion = (x: number, y: number, turn: number) => ellipse(x, y, 25, 12, '#ef9a6b', '#b65a2a', 3, turn)

    text(g, 'Tế bào thực vật', 40, 146, 30, '#1f5b3f', 700)
    g.beginPath()
    g.roundRect(40, 170, 400, 330, 26)
    g.fillStyle = '#dcedc4'
    g.fill()
    g.strokeStyle = '#5d8a3a'
    g.lineWidth = 14
    g.stroke()
    g.beginPath()
    g.roundRect(54, 184, 372, 302, 18)
    g.strokeStyle = '#c79a3c'
    g.lineWidth = 4
    g.stroke()
    ellipse(270, 350, 118, 96, '#bfe0f0', '#5d9cbd', 4)
    nucleus(118, 252)
    for (const [x, y, t] of [[214, 218, 0.1], [330, 216, -0.2], [104, 402, 1.2], [180, 460, 0.1], [388, 440, 1]] as const) {
      ellipse(x, y, 30, 15, '#3f9142', '#256428', 3, t)
      for (let i = -1; i <= 1; i++) ellipse(x + Math.cos(t) * i * 13, y + Math.sin(t) * i * 13, 3.5, 8, '#256428', '#0000', 1, t)
    }
    mitochondrion(108, 334, 0.5)
    mitochondrion(330, 466, 0)
    note('Thành tế bào', 440, 196, 478, 212)
    note('Màng sinh chất', 427, 262, 478, 272)
    note('Không bào', 372, 336, 478, 332)
    note('Lục lạp', 392, 428, 478, 392)
    note('Nhân', 146, 272, 478, 452)

    text(g, 'Tế bào động vật', 40, 580, 30, '#1f5b3f', 700)
    ellipse(238, 772, 196, 158, '#f8dcd2', '#c79a3c', 5, 0.08)
    nucleus(226, 764)
    mitochondrion(120, 704, 0.6)
    mitochondrion(338, 852, -0.4)
    mitochondrion(150, 862, 0.2)
    for (const [x, y] of [[330, 700], [366, 760], [96, 790], [270, 880]] as const) ellipse(x, y, 13, 13, '#8fc1a9', '#4c8a6c')
    g.strokeStyle = '#7f8fc9'
    g.lineWidth = 5
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.arc(226, 764, 58 + i * 11, -0.7, 0.7)
      g.stroke()
    }
    note('Màng sinh chất', 424, 716, 478, 692)
    note('Lưới nội chất', 312, 776, 478, 752)
    note('Ti thể', 360, 848, 478, 812)
    note('Lizôxôm', 280, 884, 478, 872)
    text(g, 'Chỉ có ở thực vật: thành tế bào, lục lạp, không bào lớn', w / 2, 990, 23, '#23262d', 600, 'center')
  })

export const emergencySign = () =>
  makeCanvas(384, 588, (g, w, h) => {
    g.fillStyle = '#0c7a3e'
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#fff'
    g.lineWidth = 8
    g.strokeRect(16, 16, w - 32, h - 32)
    // Vòi sen và tia nước
    g.fillStyle = '#fff'
    g.fillRect(120, 90, 150, 16)
    g.fillRect(104, 90, 16, 210)
    g.beginPath()
    g.moveTo(222, 106)
    g.lineTo(318, 106)
    g.lineTo(340, 142)
    g.lineTo(200, 142)
    g.fill()
    for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) g.fillRect(212 + i * 28, 160 + k * 34, 7, 20)
    text(g, 'VÒI TẮM', w / 2, 400, 52, '#fff', 700, 'center')
    text(g, 'KHẨN CẤP', w / 2, 460, 52, '#fff', 700, 'center')
    text(g, 'Rửa mắt 15 phút', w / 2, 524, 32, '#fff', 500, 'center')
  })

export const hoodPanel = () =>
  makeCanvas(768, 142, (g, w, h) => {
    g.fillStyle = '#0d1730'
    g.fillRect(0, 0, w, h)
    text(g, 'TỦ HÚT KHÍ ĐỘC', 28, 62, 40, '#eef3fb', 700)
    text(g, 'Gió 0,52 m/s · Bình thường', 28, 110, 28, '#7fd6a0', 500)
    ;['#2f9e44', '#e0a36a', '#5b7bb5'].forEach((c, i) => {
      g.fillStyle = c
      g.beginPath()
      g.arc(560 + i * 74, 71, 24, 0, 7)
      g.fill()
    })
  })

export const matchboxTop = () =>
  makeCanvas(256, 168, (g, w, h) => {
    g.fillStyle = '#b3261e'
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#f3d38a'
    g.lineWidth = 7
    g.strokeRect(12, 12, w - 24, h - 24)
    text(g, 'DIÊM', w / 2, 92, 62, '#f3d38a', 800, 'center')
    text(g, 'AN TOÀN', w / 2, 134, 28, '#f3d38a', 600, 'center')
  })
