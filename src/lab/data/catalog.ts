import type { Indicator } from '../../chem/index'
import type { CameraPose } from '../../engine/CameraRig'
import { BENCH, LAYOUT, onBench } from './layout'

export type VesselKind = 'beaker' | 'erlenmeyer' | 'test_tube'
export type ReagentKind = 'reagent_bottle' | 'dropper_bottle' | 'solid_jar' | 'wash_bottle'
export type ToolKind = 'stopper' | 'stopper_small' | 'glass_rod' | 'spatula' | 'matchbox' | 'cloth'
export type PropKind = VesselKind | ReagentKind | ToolKind

/** Đặc tính chung của một loại dụng cụ. */
export interface KindSpec {
  model: string
  radius: number
  height: number
  massKg: number
  friction: number
  restitution: number
  /** Dung tích (mL), chỉ có ở bình chứa. */
  capacityMl?: number
  /** Vật nhỏ, khó vỡ: kéo theo vật lý nên rơi, lăn, ném được. Còn lại (bình, chai, lọ) được cầm thẳng đứng và đặt xuống cẩn thận. */
  loose?: boolean
}

export const KINDS: Record<PropKind, KindSpec> = {
  beaker: { model: 'beaker_250ml', radius: 0.0375, height: 0.095, massKg: 0.12, friction: 0.5, restitution: 0.15, capacityMl: 250 },
  erlenmeyer: { model: 'erlenmeyer_250ml', radius: 0.044, height: 0.137, massKg: 0.13, friction: 0.5, restitution: 0.15, capacityMl: 250 },
  test_tube: { model: 'test_tube', radius: 0.0115, height: 0.146, massKg: 0.02, friction: 0.45, restitution: 0.2, capacityMl: 25 },
  reagent_bottle: { model: 'reagent_bottle', radius: 0.0285, height: 0.137, massKg: 0.25, friction: 0.55, restitution: 0.12 },
  dropper_bottle: { model: 'dropper_bottle', radius: 0.0205, height: 0.12, massKg: 0.08, friction: 0.55, restitution: 0.12 },
  solid_jar: { model: 'solid_jar', radius: 0.0295, height: 0.09, massKg: 0.2, friction: 0.55, restitution: 0.12 },
  wash_bottle: { model: 'wash_bottle', radius: 0.0345, height: 0.146, massKg: 0.2, friction: 0.6, restitution: 0.25 },
  stopper: { model: 'rubber_stopper', radius: 0.0182, height: 0.026, massKg: 0.02, friction: 0.9, restitution: 0.68, loose: true },
  stopper_small: { model: 'rubber_stopper_small', radius: 0.0098, height: 0.02, massKg: 0.008, friction: 0.9, restitution: 0.68, loose: true },
  glass_rod: { model: 'glass_rod', radius: 0.0032, height: 0.22, massKg: 0.018, friction: 0.25, restitution: 0.3, loose: true },
  spatula: { model: 'spatula', radius: 0.0074, height: 0.166, massKg: 0.02, friction: 0.4, restitution: 0.2, loose: true },
  matchbox: { model: 'matchbox', radius: 0.032, height: 0.016, massKg: 0.012, friction: 0.6, restitution: 0.25, loose: true },
  cloth: { model: 'cloth', radius: 0.055, height: 0.011, massKg: 0.04, friction: 0.9, restitution: 0 },
}

export interface PropSpec {
  id: string
  kind: PropKind
  label: string
  position: [number, number, number]
  /** Góc Euler XYZ ban đầu (đũa thuỷ tinh nằm ngang...). */
  rotation?: [number, number, number]
  speciesId?: string
  concM?: number
  indicator?: Indicator
  /** Khối lượng một thìa (gam), chỉ có ở lọ chất rắn. */
  doseG?: number
  /** Màu chất chứa bên trong chai/lọ. */
  tintHex?: string
}

/** Kim loại: vẽ hạt ánh kim; còn lại vẽ dạng bột. */
export const METALS = new Set(['Zn', 'Fe', 'Cu', 'Mg'])

export const isVessel = (kind: PropKind): kind is VesselKind => KINDS[kind].capacityMl !== undefined
export const modelUrl = (kind: PropKind): string => `/models/${KINDS[kind].model}.glb`

export const RACK_POSITION = onBench(LAYOUT.rack.x, BENCH.topY, LAYOUT.rack.z)
export const TILE_POSITION = onBench(LAYOUT.whiteTile.x, BENCH.topY, LAYOUT.whiteTile.z)
const TILE_Y = BENCH.topY + LAYOUT.whiteTile.h
export const BURNER_POSITION = onBench(LAYOUT.burner.x, BENCH.topY, LAYOUT.burner.z)
/** Mặt sứ của lưới trên kiềng, nơi đặt bình để đun. */
export const TRIPOD_TOP_Y = BENCH.topY + 0.1906
/** Mặt dưới của lưới amiăng, nơi ngọn lửa chạm vào. */
export const GAUZE_BOTTOM_Y = BENCH.topY + 0.1866
/** Miệng ống đèn Bunsen. */
export const BURNER_MOUTH_Y = BENCH.topY + 0.145
const RACK_FLOOR = 0.016
const RACK_HOLE_PITCH = 0.036
/** Sáu lỗ của giá ống nghiệm, từ trái sang phải. */
export const RACK_HOLES = [0, 1, 2, 3, 4, 5].map((i) => onBench(LAYOUT.rack.x + (i - 2.5) * RACK_HOLE_PITCH, BENCH.topY + RACK_FLOOR, LAYOUT.rack.z))

const vessels: PropSpec[] = [
  { id: 'beaker_1', kind: 'beaker', label: 'Cốc thủy tinh A (250 mL)', position: onBench(-0.48, TILE_Y, 0.3) },
  { id: 'beaker_2', kind: 'beaker', label: 'Cốc thủy tinh B (250 mL)', position: onBench(-0.3, TILE_Y, 0.3) },
  { id: 'erlenmeyer_1', kind: 'erlenmeyer', label: 'Bình tam giác (250 mL)', position: onBench(-0.1, TILE_Y, 0.3) },
  ...[0, 1, 2, 3].map((i): PropSpec => ({
    id: `tube_${i + 1}`,
    kind: 'test_tube',
    label: `Ống nghiệm ${i + 1}`,
    position: RACK_HOLES[i + 1]!,
  })),
]

type SolutionRow = [id: string, label: string, species: string, concM: number | undefined, tint: string]
const COLORLESS = '#e8eef0'
const SOLUTIONS: SolutionRow[] = [
  ['bot_NaOH', 'NaOH 0,1M', 'NaOH', 0.1, COLORLESS],
  ['bot_HCl_dil', 'HCl 0,1M', 'HCl', 0.1, COLORLESS],
  ['bot_HCl', 'HCl 1M', 'HCl', 1, COLORLESS],
  ['bot_H2SO4', 'H₂SO₄ 1M', 'H2SO4', 1, COLORLESS],
  ['bot_PbNO32', 'Pb(NO₃)₂ 0,1M', 'Pb(NO3)2', 0.1, COLORLESS],
  ['bot_KI', 'KI 0,1M', 'KI', 0.1, COLORLESS],
  ['bot_AgNO3', 'AgNO₃ 0,1M', 'AgNO3', 0.1, COLORLESS],
  ['bot_BaCl2', 'BaCl₂ 0,1M', 'BaCl2', 0.1, COLORLESS],
  ['bot_CuSO4', 'CuSO₄ 0,5M', 'CuSO4', 0.5, '#2f7fd0'],
  ['bot_H2O2', 'H₂O₂ 3%', 'H2O2', 0.9, COLORLESS],
  ['bot_H2O', 'H₂O cất', 'H2O', undefined, '#dcebf2'],
]
const INDICATORS: [id: string, label: string, indicator: Indicator, tint: string][] = [
  ['drop_phenol', 'Phenolphtalein', 'phenolphthalein', '#f3eef0'],
  ['drop_litmus', 'Quỳ tím', 'litmus', '#7c3aed'],
  ['drop_universal', 'Chỉ thị vạn năng', 'universal', '#2f9e44'],
]
/** Khối lượng một lần xúc (gam). */
const SOLIDS: [id: string, label: string, species: string, tint: string, grams: number][] = [
  ['jar_Zn', 'Kẽm hạt (Zn)', 'Zn', '#9aa4b0', 0.5],
  ['jar_Fe', 'Sắt bột (Fe)', 'Fe', '#636870', 0.5],
  ['jar_Cu', 'Đồng lá (Cu)', 'Cu', '#b8643a', 0.5],
  ['jar_Mg', 'Magie dải (Mg)', 'Mg', '#cfd6de', 0.1],
  ['jar_CuO', 'Đồng(II) oxit (CuO)', 'CuO', '#222428', 0.3],
  ['jar_MnO2', 'Mangan đioxit (MnO₂)', 'MnO2', '#2e2b29', 0.2],
  ['jar_CaO', 'Canxi oxit (CaO)', 'CaO', '#e5e7eb', 0.3],
  ['jar_CaCO3', 'Đá vôi (CaCO₃)', 'CaCO3', '#dcd8cf', 0.5],
]

const { mainRiser, mainShelf } = LAYOUT
const BOTTLE_PITCH = 0.086
const DROPPER_PITCH = 0.062
const JAR_PITCH = 0.135
const rowStart = mainRiser.x - 0.535
const rowZ = mainRiser.z + 0.13

const reagents: PropSpec[] = [
  ...SOLUTIONS.map(([id, label, speciesId, concM, tintHex], i): PropSpec => ({
    id, kind: 'reagent_bottle', label, speciesId, concM, tintHex,
    position: onBench(rowStart + i * BOTTLE_PITCH, BENCH.riserY, rowZ),
  })),
  ...INDICATORS.map(([id, label, indicator, tintHex], i): PropSpec => ({
    id, kind: 'dropper_bottle', label, indicator, tintHex,
    position: onBench(rowStart + 10.85 * BOTTLE_PITCH + i * DROPPER_PITCH, BENCH.riserY, rowZ),
  })),
  ...SOLIDS.map(([id, label, speciesId, tintHex, doseG], i): PropSpec => ({
    id, kind: 'solid_jar', label, speciesId, tintHex, doseG,
    position: onBench(mainShelf.x + (i - (SOLIDS.length - 1) / 2) * JAR_PITCH, BENCH.shelfY, mainShelf.z + 0.02),
  })),
]

const tools: PropSpec[] = [
  { id: 'wash_bottle', kind: 'wash_bottle', label: 'Bình tia nước cất', speciesId: 'H2O', tintHex: '#cfe6f2', position: onBench(0.8, BENCH.topY, 0.14), rotation: [0, Math.PI, 0] },
  { id: 'matchbox', kind: 'matchbox', label: 'Hộp diêm', position: onBench(0.5, BENCH.topY, 0.46), rotation: [0, -0.35, 0] },
  { id: 'cloth', kind: 'cloth', label: 'Khăn lau', position: onBench(-0.6, BENCH.topY, 0.47), rotation: [0, 0.18, 0] },
  { id: 'stopper_1', kind: 'stopper', label: 'Nút cao su lớn', position: onBench(-0.02, BENCH.topY, 0.47) },
  { id: 'stopper_2', kind: 'stopper', label: 'Nút cao su lớn (dự phòng)', position: onBench(0.045, BENCH.topY, 0.5) },
  { id: 'stopper_3', kind: 'stopper_small', label: 'Nút cao su nhỏ', position: onBench(0.12, BENCH.topY, 0.46) },
  { id: 'stopper_4', kind: 'stopper_small', label: 'Nút cao su nhỏ (dự phòng)', position: onBench(0.165, BENCH.topY, 0.49) },
  { id: 'spatula', kind: 'spatula', label: 'Thìa xúc hóa chất', position: onBench(0.36, BENCH.topY + 0.002, 0.49), rotation: [0, 0.1, Math.PI / 2] },
  { id: 'rod_1', kind: 'glass_rod', label: 'Đũa thủy tinh', position: onBench(-0.26, BENCH.topY + 0.0033, 0.46), rotation: [0, 0.12, Math.PI / 2] },
  { id: 'rod_2', kind: 'glass_rod', label: 'Đũa thủy tinh (dự phòng)', position: onBench(-0.3, BENCH.topY + 0.0033, 0.5), rotation: [0, 0.03, Math.PI / 2] },
]

export const INITIAL_PROPS: PropSpec[] = [...vessels, ...reagents, ...tools]

export interface CameraPreset {
  id: string
  label: string
  pose: CameraPose
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'overview', label: 'Toàn phòng', pose: { position: [0, 1.62, 5.35], target: [0, 1.42, 0] } },
  { id: 'bench', label: 'Bàn thí nghiệm', pose: { position: onBench(0.1, 1.5, 1.5), target: onBench(0.1, 1.08, 0) } },
  { id: 'shelf', label: 'Kệ hóa chất', pose: { position: onBench(0.1, 1.42, 0.62), target: onBench(0.1, 1.2, -0.3) } },
  { id: 'burner', label: 'Đèn Bunsen', pose: { position: onBench(0.62, 1.24, 0.92), target: onBench(0.55, 1.05, 0.27) } },
  { id: 'bio', label: 'Bàn Sinh học', pose: { position: [1.45, 1.36, 2.2], target: [1.45, 1.03, 1.0] } },
  { id: 'hood', label: 'Tủ hút', pose: { position: [1.0, 1.65, -3.7], target: [3.6, 1.3, -4.0] } },
]
