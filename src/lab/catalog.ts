import type { CameraPose } from '../engine/WebGPUEngine'
import type { Indicator } from '../chem/index'

export const BENCH_TOP_Y = 0.90
export const SHELF_LOW_Y = 1.233
export const SHELF_HIGH_Y = 1.493
export const TRIPOD_TOP_Y = BENCH_TOP_Y + 0.191

export interface CameraPreset {
  id: string
  label: string
  pose: CameraPose
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'bench',
    label: 'Bàn thí nghiệm',
    pose: { position: [0.16, 1.46, 1.92], target: [0.16, 1.05, 0.14] },
  },
  {
    id: 'overview',
    label: 'Toàn phòng',
    pose: { position: [-2.45, 2.05, 2.55], target: [0.2, 1.05, -0.35] },
  },
  {
    id: 'shelf',
    label: 'Kệ hóa chất',
    pose: { position: [0.22, 1.54, 1.05], target: [0.22, 1.38, 0.0] },
  },
  {
    id: 'burner',
    label: 'Đèn Bunsen',
    pose: { position: [1.05, 1.28, 0.92], target: [0.95, 1.04, 0.34] },
  },
  {
    id: 'hood',
    label: 'Tủ hút khí độc',
    pose: { position: [2.1, 1.62, -1.15], target: [2.4, 1.32, -2.95] },
  },
]

export type PropKind =
  | 'beaker'
  | 'erlenmeyer'
  | 'test_tube'
  | 'reagent_bottle'
  | 'dropper_bottle'
  | 'solid_jar'

export interface PropPlacementSpec {
  id: string
  kind: PropKind
  modelUrl: string
  label: string
  position: [number, number, number]
  radius: number
  height: number
  mass: number
  /** For reagent bottles / solid jars / droppers */
  speciesId?: string
  concM?: number
  indicator?: Indicator
  tintHex?: string
  /** Max liquid capacity in mL for vessels */
  capacityMl?: number
}

export const INITIAL_PROPS: PropPlacementSpec[] = [
  // ---------- Interactive Glassware on front work zone of central bench (Z = +0.30..+0.42) ----------
  {
    id: 'beaker_1',
    kind: 'beaker',
    modelUrl: '/models/beaker_250ml.glb',
    label: 'Cốc thủy tinh A (250 mL)',
    position: [-0.52, BENCH_TOP_Y, 0.34],
    radius: 0.037,
    height: 0.095,
    mass: 0.18,
    capacityMl: 250,
  },
  {
    id: 'beaker_2',
    kind: 'beaker',
    modelUrl: '/models/beaker_250ml.glb',
    label: 'Cốc thủy tinh B (250 mL)',
    position: [-0.28, BENCH_TOP_Y, 0.34],
    radius: 0.037,
    height: 0.095,
    mass: 0.18,
    capacityMl: 250,
  },
  {
    id: 'erlenmeyer_1',
    kind: 'erlenmeyer',
    modelUrl: '/models/erlenmeyer_250ml.glb',
    label: 'Bình tam giác (250 mL)',
    position: [-0.02, BENCH_TOP_Y, 0.34],
    radius: 0.044,
    height: 0.137,
    mass: 0.21,
    capacityMl: 250,
  },
  // 4 Test tubes sitting inside the wooden rack at X=0.40, Z=0.35
  {
    id: 'tube_1',
    kind: 'test_tube',
    modelUrl: '/models/test_tube.glb',
    label: 'Ống nghiệm 1',
    position: [0.325, BENCH_TOP_Y + 0.019, 0.35],
    radius: 0.011,
    height: 0.146,
    mass: 0.04,
    capacityMl: 25,
  },
  {
    id: 'tube_2',
    kind: 'test_tube',
    modelUrl: '/models/test_tube.glb',
    label: 'Ống nghiệm 2',
    position: [0.375, BENCH_TOP_Y + 0.019, 0.35],
    radius: 0.011,
    height: 0.146,
    mass: 0.04,
    capacityMl: 25,
  },
  {
    id: 'tube_3',
    kind: 'test_tube',
    modelUrl: '/models/test_tube.glb',
    label: 'Ống nghiệm 3',
    position: [0.425, BENCH_TOP_Y + 0.019, 0.35],
    radius: 0.011,
    height: 0.146,
    mass: 0.04,
    capacityMl: 25,
  },
  {
    id: 'tube_4',
    kind: 'test_tube',
    modelUrl: '/models/test_tube.glb',
    label: 'Ống nghiệm 4',
    position: [0.475, BENCH_TOP_Y + 0.019, 0.35],
    radius: 0.011,
    height: 0.146,
    mass: 0.04,
    capacityMl: 25,
  },

  // ---------- Liquid Reagent Bottles on Lower Shelf (Y = SHELF_LOW_Y) ----------
  {
    id: 'bot_HCl',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'HCl đặc 10M',
    speciesId: 'HCl',
    concM: 10.0,
    position: [-0.74, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_H2SO4',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'H₂SO₄ 1M',
    speciesId: 'H2SO4',
    concM: 1.0,
    position: [-0.58, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_HNO3',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'HNO₃ đặc 14M',
    speciesId: 'HNO3',
    concM: 14.0,
    position: [-0.42, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_HI',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'HI 1M',
    speciesId: 'HI',
    concM: 1.0,
    position: [-0.26, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_NaOH',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'NaOH 1M',
    speciesId: 'NaOH',
    concM: 1.0,
    position: [-0.10, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_PbNO32',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'Pb(NO₃)₂ 0.1M',
    speciesId: 'Pb(NO3)2',
    concM: 0.1,
    position: [0.06, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_AgNO3',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'AgNO₃ 0.1M',
    speciesId: 'AgNO3',
    concM: 0.1,
    position: [0.22, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_BaCl2',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'BaCl₂ 0.1M',
    speciesId: 'BaCl2',
    concM: 0.1,
    position: [0.38, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_KMnO4',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'KMnO₄ 0.02M',
    speciesId: 'KMnO4',
    concM: 0.02,
    tintHex: '#7e1d7a',
    position: [0.54, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_H2O2',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'H₂O₂ 3%',
    speciesId: 'H2O2',
    concM: 0.9,
    position: [0.70, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },
  {
    id: 'bot_H2O',
    kind: 'reagent_bottle',
    modelUrl: '/models/reagent_bottle.glb',
    label: 'Nước cất H₂O',
    speciesId: 'H2O',
    position: [0.86, SHELF_LOW_Y, 0.05],
    radius: 0.029,
    height: 0.136,
    mass: 0.32,
  },

  // ---------- Indicator Droppers on Lower Shelf right ----------
  {
    id: 'drop_phenol',
    kind: 'dropper_bottle',
    modelUrl: '/models/dropper_bottle.glb',
    label: 'Phenolphtalein',
    indicator: 'phenolphthalein',
    position: [1.02, SHELF_LOW_Y, 0.06],
    radius: 0.021,
    height: 0.120,
    mass: 0.12,
  },
  {
    id: 'drop_litmus',
    kind: 'dropper_bottle',
    modelUrl: '/models/dropper_bottle.glb',
    label: 'Quỳ tím',
    indicator: 'litmus',
    position: [1.13, SHELF_LOW_Y, 0.06],
    radius: 0.021,
    height: 0.120,
    mass: 0.12,
  },
  {
    id: 'drop_universal',
    kind: 'dropper_bottle',
    modelUrl: '/models/dropper_bottle.glb',
    label: 'Chỉ thị vạn năng',
    indicator: 'universal',
    position: [1.24, SHELF_LOW_Y, 0.06],
    radius: 0.021,
    height: 0.120,
    mass: 0.12,
  },

  // ---------- Solid Metals & Oxides on Upper Shelf (Y = SHELF_HIGH_Y) ----------
  {
    id: 'jar_Zn',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Kẽm hạt (Zn)',
    speciesId: 'Zn',
    tintHex: '#9aa4b0',
    position: [-0.55, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.28,
  },
  {
    id: 'jar_Fe',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Sắt bột (Fe)',
    speciesId: 'Fe',
    tintHex: '#636870',
    position: [-0.35, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.28,
  },
  {
    id: 'jar_Cu',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Đồng lá (Cu)',
    speciesId: 'Cu',
    tintHex: '#b8643a',
    position: [-0.15, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.28,
  },
  {
    id: 'jar_Mg',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Magie dải (Mg)',
    speciesId: 'Mg',
    tintHex: '#cfd6de',
    position: [0.05, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.24,
  },
  {
    id: 'jar_CuO',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Đồng(II) oxit (CuO)',
    speciesId: 'CuO',
    tintHex: '#222428',
    position: [0.25, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.28,
  },
  {
    id: 'jar_MnO2',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Mangan đioxit (MnO₂)',
    speciesId: 'MnO2',
    tintHex: '#2e2b29',
    position: [0.45, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.28,
  },
  {
    id: 'jar_CaO',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Canxi oxit (CaO)',
    speciesId: 'CaO',
    tintHex: '#e5e7eb',
    position: [0.65, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.26,
  },
  {
    id: 'jar_Na',
    kind: 'solid_jar',
    modelUrl: '/models/solid_jar.glb',
    label: 'Natri kim loại (Na)',
    speciesId: 'Na',
    tintHex: '#cbd5e1',
    position: [0.85, SHELF_HIGH_Y, 0.05],
    radius: 0.030,
    height: 0.090,
    mass: 0.22,
  },
]
