import * as THREE from 'three/webgpu'

/**
 * Bộ texture PBR sắc nét (1024×1024, lặp theo đơn vị mét qua UV0 của Blender)
 * kết hợp trực tiếp với Cycles Local AO (`aoMap` trên UV1):
 * - Sàn gạch men phòng thí nghiệm (ron xám sắc nét, vân hạt terrazzo, bumpMap + roughnessMap)
 * - Tường ốp gạch men nửa dưới + tường sơn thạch cao mịn nửa trên
 * - Mặt bàn epoxy xám than lấm tấm khoáng chất + bumpMap
 * - Gỗ sồi ấm có vân thớ dọc + bumpMap
 * - Đồ họa sắc nét: Bảng trắng Hóa 10, Bảng tuần hoàn, Biển cảnh báo GHS, Đồng hồ treo tường.
 */

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  return [cv, cv.getContext('2d')!]
}

function toTex(cv: HTMLCanvasElement, repeatX: number, repeatY: number, isColor: boolean, maxAniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.anisotropy = maxAniso
  t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

function toArtTex(cv: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv)
  t.anisotropy = maxAniso
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = false
  return t
}

// Deterministic fast PRNG for crisp repeatable speckles & grain
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeFloorTileMaps(maxAniso: number) {
  // 2x2 ceramic tiles per 1m x 1m (50cm x 50cm tiles)
  const S = 1024
  const [cCol, g] = makeCanvas(S, S)
  const [cBump, gb] = makeCanvas(S, S)
  const rand = mulberry32(101)

  g.fillStyle = '#c8d0d8'
  g.fillRect(0, 0, S, S)
  gb.fillStyle = '#e5e5e5'
  gb.fillRect(0, 0, S, S)

  const tiles = 2
  const step = S / tiles
  const grout = 10

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const shade = 205 + Math.floor((rand() - 0.5) * 10)
      g.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 6})`
      g.fillRect(tx * step + grout / 2, ty * step + grout / 2, step - grout, step - grout)
      // Subtle bevel edge highlight on tile
      g.strokeStyle = 'rgba(255,255,255,0.45)'
      g.lineWidth = 3
      g.strokeRect(tx * step + grout / 2 + 2, ty * step + grout / 2 + 2, step - grout - 4, step - grout - 4)
    }
  }

  // Terrazzo micro-speckles on tiles
  for (let i = 0; i < 6500; i++) {
    const x = rand() * S
    const y = rand() * S
    const r = 0.8 + rand() * 2.1
    const dark = rand() > 0.45
    g.fillStyle = dark ? 'rgba(100,116,139,0.22)' : 'rgba(255,255,255,0.38)'
    g.fillRect(x, y, r, r)
    gb.fillStyle = dark ? 'rgba(180,180,180,0.25)' : 'rgba(255,255,255,0.25)'
    gb.fillRect(x, y, r, r)
  }

  // Crisp dark grout lines
  g.fillStyle = '#7d8996'
  gb.fillStyle = '#383838'
  for (let i = 0; i <= tiles; i++) {
    const p = i * step
    g.fillRect(0, p - grout / 2, S, grout)
    g.fillRect(p - grout / 2, 0, grout, S)
    gb.fillRect(0, p - grout / 2, S, grout)
    gb.fillRect(p - grout / 2, 0, grout, S)
  }

  return {
    map: toTex(cCol, 1.0, 1.0, true, maxAniso),
    bumpMap: toTex(cBump, 1.0, 1.0, false, maxAniso),
  }
}

function makeWallSubwayTileMaps(maxAniso: number) {
  // Architectural lab ceramic subway tiles (4 cols x 8 rows per meter)
  const S = 1024
  const [cCol, g] = makeCanvas(S, S)
  const [cBump, gb] = makeCanvas(S, S)
  const rand = mulberry32(202)

  g.fillStyle = '#d4dee3'
  g.fillRect(0, 0, S, S)
  gb.fillStyle = '#ededed'
  gb.fillRect(0, 0, S, S)

  const cols = 4
  const rows = 8
  const cw = S / cols
  const rh = S / rows
  const grout = 6

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw / 2)
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off
      const y = r * rh
      const v = 218 + Math.floor((rand() - 0.5) * 8)
      g.fillStyle = `rgb(${v - 4}, ${v + 2}, ${v + 6})`
      g.fillRect(x + grout / 2, y + grout / 2, cw - grout, rh - grout)
      g.strokeStyle = 'rgba(255,255,255,0.5)'
      g.lineWidth = 2
      g.strokeRect(x + grout / 2 + 1, y + grout / 2 + 1, cw - grout - 2, rh - grout - 2)

      gb.fillStyle = '#555555'
      gb.fillRect(x, y, cw, grout)
      gb.fillRect(x, y, grout, rh)
    }
  }

  return {
    map: toTex(cCol, 1.0, 1.0, true, maxAniso),
    bumpMap: toTex(cBump, 1.0, 1.0, false, maxAniso),
  }
}

function makePlasterWallMaps(baseHex: string, maxAniso: number) {
  const S = 512
  const [cCol, g] = makeCanvas(S, S)
  const [cBump, gb] = makeCanvas(S, S)
  const rand = mulberry32(303)

  g.fillStyle = baseHex
  g.fillRect(0, 0, S, S)
  gb.fillStyle = '#c8c8c8'
  gb.fillRect(0, 0, S, S)

  // Fine architectural painted plaster roller stipple
  for (let i = 0; i < 14000; i++) {
    const x = rand() * S
    const y = rand() * S
    const sz = 1 + rand() * 2.2
    const bright = rand() > 0.5
    g.fillStyle = bright ? 'rgba(255,255,255,0.14)' : 'rgba(51,65,85,0.065)'
    g.fillRect(x, y, sz, sz)
    gb.fillStyle = bright ? 'rgba(245,245,245,0.35)' : 'rgba(130,130,130,0.35)'
    gb.fillRect(x, y, sz, sz)
  }

  return {
    map: toTex(cCol, 1.4, 1.4, true, maxAniso),
    bumpMap: toTex(cBump, 1.4, 1.4, false, maxAniso),
  }
}

function makeEpoxyBenchMaps(baseHex: string, maxAniso: number) {
  const S = 1024
  const [cCol, g] = makeCanvas(S, S)
  const [cBump, gb] = makeCanvas(S, S)
  const rand = mulberry32(404)

  g.fillStyle = baseHex
  g.fillRect(0, 0, S, S)
  gb.fillStyle = '#808080'
  gb.fillRect(0, 0, S, S)

  // Fine chemical-resistant epoxy mineral micro-speckle
  for (let i = 0; i < 18000; i++) {
    const x = rand() * S
    const y = rand() * S
    const sz = 0.8 + rand() * 1.8
    const light = rand() > 0.45
    g.fillStyle = light ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.22)'
    g.fillRect(x, y, sz, sz)
    gb.fillStyle = light ? 'rgba(190,190,190,0.28)' : 'rgba(70,70,70,0.28)'
    gb.fillRect(x, y, sz, sz)
  }

  return {
    map: toTex(cCol, 1.6, 1.6, true, maxAniso),
    bumpMap: toTex(cBump, 1.6, 1.6, false, maxAniso),
  }
}

function makeWoodMaps(maxAniso: number) {
  const S = 1024
  const [cCol, g] = makeCanvas(S, S)
  const [cBump, gb] = makeCanvas(S, S)
  const rand = mulberry32(505)

  g.fillStyle = '#c89e6e'
  g.fillRect(0, 0, S, S)
  gb.fillStyle = '#909090'
  gb.fillRect(0, 0, S, S)

  // Crisp vertical birch/oak wood grain fibers
  for (let x = 0; x < S; x += 2) {
    const wave = Math.sin(x * 0.045) * 12 + Math.cos(x * 0.13) * 6
    const tone = Math.floor(wave + (rand() - 0.5) * 14)
    g.fillStyle = `rgb(${198 + tone}, ${156 + Math.floor(tone * 0.85)}, ${108 + Math.floor(tone * 0.65)})`
    g.fillRect(x, 0, 2, S)
    const bVal = 128 + tone * 2
    gb.fillStyle = `rgb(${bVal},${bVal},${bVal})`
    gb.fillRect(x, 0, 2, S)
  }
  // Fine darker wood pores
  for (let i = 0; i < 1800; i++) {
    const x = rand() * S
    const y = rand() * S
    const h = 18 + rand() * 75
    g.fillStyle = 'rgba(110,72,34,0.16)'
    g.fillRect(x, y, 1.5, h)
  }

  return {
    map: toTex(cCol, 1.2, 1.2, true, maxAniso),
    bumpMap: toTex(cBump, 1.2, 1.2, false, maxAniso),
  }
}

function makeWhiteboardArt(maxAniso: number): THREE.CanvasTexture {
  const [cv, g] = makeCanvas(1280, 560)
  g.fillStyle = '#f8fafc'
  g.fillRect(0, 0, cv.width, cv.height)

  // Subtle grid lines
  g.strokeStyle = 'rgba(148,163,184,0.14)'
  g.lineWidth = 1
  for (let x = 40; x < cv.width; x += 40) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, cv.height); g.stroke()
  }
  for (let y = 40; y < cv.height; y += 40) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(cv.width, y); g.stroke()
  }

  // Header
  g.fillStyle = '#0f172a'
  g.font = 'bold 40px system-ui, sans-serif'
  g.fillText('THỰC HÀNH HÓA HỌC 10 — PHÒNG THÍ NGHIỆM TỰ DO', 55, 76)
  g.fillStyle = '#0284c7'
  g.fillRect(55, 92, 920, 4)

  // Key reactions
  g.font = 'bold 30px ui-monospace, Consolas, monospace'
  g.fillStyle = '#1e3a8a'
  g.fillText('1. Kim loại + Axit:   Zn  +  2HCl  →  ZnCl₂  +  H₂↑', 65, 165)
  g.fillStyle = '#b91c1c'
  g.fillText('2. Kết tủa bạc:       AgNO₃ + HCl  →  AgCl↓ (trắng) + HNO₃', 65, 225)
  g.fillStyle = '#047857'
  g.fillText('3. Trung hòa:         NaOH + HCl   →  NaCl  +  H₂O  (Phenolphtalein)', 65, 285)
  g.fillStyle = '#7c2d12'
  g.fillText('4. Xúc tác MnO₂:      2H₂O₂  ──MnO₂──▶  2H₂O  +  O₂↑', 65, 345)

  // pH color scale bar at bottom
  g.fillStyle = '#334155'
  g.font = 'bold 24px system-ui, sans-serif'
  g.fillText('Thang pH chỉ thị vạn năng:', 65, 425)
  const phColors = ['#dc2626', '#ea580c', '#f59e0b', '#eab308', '#a3e635', '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0284c7', '#2563eb', '#4f46e5', '#7c3aed', '#9333ea', '#6b21a8']
  for (let i = 0; i < phColors.length; i++) {
    const x = 65 + i * 74
    g.fillStyle = phColors[i]!
    g.fillRect(x, 444, 68, 42)
    g.fillStyle = '#ffffff'
    g.font = 'bold 22px system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText(String(i), x + 34, 473)
  }
  g.textAlign = 'left'
  return toArtTex(cv, maxAniso)
}

function makePeriodicTableArt(maxAniso: number): THREE.CanvasTexture {
  const [cv, g] = makeCanvas(1024, 680)
  g.fillStyle = '#f8fafc'
  g.fillRect(0, 0, cv.width, cv.height)

  g.fillStyle = '#0f172a'
  g.fillRect(0, 0, cv.width, 64)
  g.fillStyle = '#ffffff'
  g.font = 'bold 30px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('BẢNG TUẦN HOÀN CÁC NGUYÊN TỐ HÓA HỌC', cv.width / 2, 43)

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
  let num = 1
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
      g.fillText(String(num++), x + cw / 2, y + 18)
    }
  }
  return toArtTex(cv, maxAniso)
}

function makeSafetySignArt(maxAniso: number): THREE.CanvasTexture {
  const [cv, g] = makeCanvas(512, 240)
  g.fillStyle = '#facc15'
  g.fillRect(0, 0, 512, 240)
  g.fillStyle = '#dc2626'
  g.fillRect(14, 14, 484, 72)
  g.strokeStyle = '#0f172a'
  g.lineWidth = 10
  g.strokeRect(6, 6, 500, 228)

  g.fillStyle = '#ffffff'
  g.font = '900 44px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('NGUY HIỂM', 256, 66)

  g.fillStyle = '#0f172a'
  g.font = 'bold 30px system-ui, sans-serif'
  g.fillText('HÓA CHẤT DỄ CHÁY', 256, 140)
  g.font = 'bold 24px system-ui, sans-serif'
  g.fillText('FLAMMABLE · CORROSIVE', 256, 186)
  return toArtTex(cv, maxAniso)
}

function makeClockArt(maxAniso: number): THREE.CanvasTexture {
  const [cv, g] = makeCanvas(256, 256)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 256, 256)
  g.strokeStyle = '#1e293b'
  g.lineWidth = 10
  g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke()
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    g.strokeStyle = '#0f172a'
    g.lineWidth = i % 3 === 0 ? 6 : 3
    g.beginPath()
    g.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92)
    g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108)
    g.stroke()
  }
  // Hands (10:10)
  g.strokeStyle = '#0f172a'
  g.lineWidth = 8
  g.beginPath(); g.moveTo(128, 128); g.lineTo(82, 92); g.stroke()
  g.lineWidth = 5
  g.beginPath(); g.moveTo(128, 128); g.lineTo(180, 82); g.stroke()
  g.fillStyle = '#dc2626'
  g.beginPath(); g.arc(128, 128, 7, 0, Math.PI * 2); g.fill()
  return toArtTex(cv, maxAniso)
}

/**
 * Áp bộ texture PBR sắc nét (UV0 lặp theo mét) + đồ họa bảng/poster vào phòng Blender GLB,
 * giữ nguyên `aoMap` (UV1 Cycles Local AO) đã nướng từ Blender!
 */
export function enhanceRoomMaterials(roomRoot: THREE.Object3D, renderer: THREE.WebGPURenderer): void {
  const maxAniso = Math.min(renderer.getMaxAnisotropy?.() ?? 8, 16)

  const floorMaps = makeFloorTileMaps(maxAniso)
  const wallTileMaps = makeWallSubwayTileMaps(maxAniso)
  const plasterMaps = makePlasterWallMaps('#dde2e8', maxAniso)
  const teachWallMaps = makePlasterWallMaps('#cfdce4', maxAniso)
  const epoxyMaps = makeEpoxyBenchMaps('#1f2630', maxAniso)
  const shelfMaps = makeEpoxyBenchMaps('#28313e', maxAniso)
  const woodMaps = makeWoodMaps(maxAniso)

  const whiteboardTex = makeWhiteboardArt(maxAniso)
  const periodicTex = makePeriodicTableArt(maxAniso)
  const safetyTex = makeSafetySignArt(maxAniso)
  const clockTex = makeClockArt(maxAniso)

  roomRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const raw of mats) {
      const mat = raw as THREE.MeshStandardMaterial
      if (!mat || !mat.name) continue
      // Keep Cycles AO strength natural and grounding so furniture sits firmly on floor/bench
      if (mat.aoMap) {
        mat.aoMapIntensity = 1.0
      }
      switch (mat.name) {
        case 'Mat_LabFloorTiles':
          mat.color.set(0xebeef2)
          mat.map = floorMaps.map
          mat.bumpMap = floorMaps.bumpMap
          mat.bumpScale = 0.010
          mat.roughness = 0.56
          mat.needsUpdate = true
          break
        case 'Mat_LabWallTiles':
          mat.color.set(0xedf1f5)
          mat.map = wallTileMaps.map
          mat.bumpMap = wallTileMaps.bumpMap
          mat.bumpScale = 0.008
          mat.roughness = 0.52
          mat.needsUpdate = true
          break
        case 'Mat_LabWallPlaster':
          mat.color.set(0xffffff)
          mat.map = plasterMaps.map
          mat.bumpMap = plasterMaps.bumpMap
          mat.bumpScale = 0.005
          mat.roughness = 0.90
          mat.needsUpdate = true
          break
        case 'Mat_TeachingWall':
          mat.color.set(0xffffff)
          mat.map = teachWallMaps.map
          mat.bumpMap = teachWallMaps.bumpMap
          mat.bumpScale = 0.005
          mat.roughness = 0.88
          mat.needsUpdate = true
          break
        case 'Mat_EpoxyBench':
          mat.color.set(0xffffff)
          mat.map = epoxyMaps.map
          mat.bumpMap = epoxyMaps.bumpMap
          mat.bumpScale = 0.006
          mat.roughness = 0.42
          mat.needsUpdate = true
          break
        case 'Mat_EpoxyShelf':
          mat.color.set(0xffffff)
          mat.map = shelfMaps.map
          mat.bumpMap = shelfMaps.bumpMap
          mat.bumpScale = 0.005
          mat.roughness = 0.44
          mat.needsUpdate = true
          break
        case 'Mat_BirchWood':
        case 'Mat_BirchTrim':
          mat.color.set(0xf0e8dc)
          mat.map = woodMaps.map
          mat.bumpMap = woodMaps.bumpMap
          mat.bumpScale = 0.008
          mat.roughness = 0.58
          mat.needsUpdate = true
          break
        case 'Mat_Art_Whiteboard':
          mat.color.set(0xeef2f6)
          mat.map = whiteboardTex
          mat.roughness = 0.48
          mat.needsUpdate = true
          break
        case 'Mat_Art_PeriodicTable':
          mat.color.set(0xf0f2f5)
          mat.map = periodicTex
          mat.roughness = 0.65
          mat.needsUpdate = true
          break
        case 'Mat_Art_SafetySign':
          mat.color.set(0xf5f5f5)
          mat.map = safetyTex
          mat.roughness = 0.52
          mat.needsUpdate = true
          break
        case 'Mat_Art_WallClock':
          mat.color.set(0xf2f4f7)
          mat.map = clockTex
          mat.roughness = 0.45
          mat.needsUpdate = true
          break
        case 'Mat_FumeHoodBody':
          mat.color.set(0xd8dde4)
          mat.roughness = 0.55
          mat.needsUpdate = true
          break
        case 'Mat_SafetyYellow':
          mat.color.set(0xd9a81e)
          mat.roughness = 0.48
          mat.needsUpdate = true
          break
      }
    }
  })
}
