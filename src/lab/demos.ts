export interface DemoExperiment {
  id: string
  title: string
  subtitle: string
  targetVesselId: string
  steps: { actorId: string }[]
}

/**
 * 6 thí nghiệm Hóa 10 đặc sắc — chạy trực tiếp qua hệ thống đổ rót 3D có hoạt ảnh
 * và phán xét 100% bởi bộ máy hóa học giải tích `src/chem/`.
 */
export const DEMO_EXPERIMENTS: DemoExperiment[] = [
  {
    id: 'golden_rain',
    title: 'Cơn mưa vàng PbI₂↓',
    subtitle: 'Pb(NO₃)₂ + 2HI → PbI₂↓ (vàng rực)',
    targetVesselId: 'beaker_1',
    steps: [{ actorId: 'bot_PbNO32' }, { actorId: 'bot_HI' }],
  },
  {
    id: 'cu_hno3_no2',
    title: 'Khí nâu đỏ NO₂↑',
    subtitle: 'Cu + 4HNO₃ đặc → Cu(NO₃)₂ xanh + 2NO₂↑',
    targetVesselId: 'beaker_2',
    steps: [{ actorId: 'bot_HNO3' }, { actorId: 'jar_Cu' }],
  },
  {
    id: 'na_h2o_phenol',
    title: 'Natri + Nước bừng hồng',
    subtitle: '2Na + 2H₂O → 2NaOH + H₂↑ (Phenolphtalein)',
    targetVesselId: 'beaker_1',
    steps: [{ actorId: 'bot_H2O' }, { actorId: 'drop_phenol' }, { actorId: 'jar_Na' }],
  },
  {
    id: 'kmno4_hcl_cl2',
    title: 'Thuốc tím + HCl đặc (Cl₂↑)',
    subtitle: 'KMnO₄ tím mất màu + khí Cl₂↑ vàng lục',
    targetVesselId: 'erlenmeyer_1',
    steps: [{ actorId: 'bot_KMnO4' }, { actorId: 'bot_HCl' }],
  },
  {
    id: 'h2o2_mno2',
    title: 'Xúc tác dị thể MnO₂',
    subtitle: '2H₂O₂ —MnO₂→ 2H₂O + O₂↑ sủi bọt mạnh',
    targetVesselId: 'beaker_2',
    steps: [{ actorId: 'bot_H2O2' }, { actorId: 'jar_MnO2' }],
  },
  {
    id: 'neutralization',
    title: 'Chuẩn độ đổi màu chỉ thị',
    subtitle: 'NaOH + Phenolphtalein (hồng) + HCl → trong suốt',
    targetVesselId: 'erlenmeyer_1',
    steps: [{ actorId: 'bot_NaOH' }, { actorId: 'drop_phenol' }, { actorId: 'bot_HCl' }],
  },
]
