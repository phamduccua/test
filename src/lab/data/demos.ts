export interface DemoStep {
  actorId: string
  /** Lượng rót (mL); bỏ trống với chất rắn và chỉ thị. */
  ml?: number
  /** Chờ sau bước này (giây) để kịp quan sát trước khi làm tiếp. */
  observeS: number
}

export interface DemoExperiment {
  id: string
  title: string
  equation: string
  targetVesselId: string
  steps: DemoStep[]
  /** Điều học sinh cần nhìn thấy; phải khớp với kết quả của src/chem (xem tests/lab/demos.test.ts). */
  observe: string
}

/**
 * Bốn thí nghiệm Hoá 10 được làm kĩ. Lượng chất chọn theo tỉ lệ phản ứng thật, nồng độ loãng an toàn.
 * Hiện tượng không viết sẵn ở đây: màu, kết tủa, bọt khí đều do bộ máy src/chem tính ra.
 */
export const DEMO_EXPERIMENTS: DemoExperiment[] = [
  {
    id: 'neutralization',
    title: 'Trung hòa axit – bazơ',
    equation: 'NaOH + HCl → NaCl + H₂O',
    targetVesselId: 'erlenmeyer_1',
    steps: [
      { actorId: 'bot_NaOH', ml: 50, observeS: 1 },
      { actorId: 'drop_phenol', observeS: 2.5 },
      { actorId: 'bot_HCl_dil', ml: 25, observeS: 1.5 },
      { actorId: 'bot_HCl_dil', ml: 20, observeS: 1.5 },
      { actorId: 'bot_HCl_dil', ml: 5, observeS: 2 },
    ],
    observe: 'Dung dịch NaOH hóa hồng khi nhỏ phenolphtalein. Rót HCl, màu hồng vẫn giữ cho đến khi đủ 50 mL (hết NaOH) thì mất màu.',
  },
  {
    id: 'golden_rain',
    title: 'Kết tủa vàng PbI₂',
    equation: 'Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃',
    targetVesselId: 'beaker_1',
    steps: [
      { actorId: 'bot_PbNO32', ml: 25, observeS: 1 },
      { actorId: 'bot_KI', ml: 50, observeS: 2 },
    ],
    observe: 'Hai dung dịch không màu trộn vào nhau tạo kết tủa vàng tươi làm đục cả cốc, sau đó lắng dần xuống đáy, phần dung dịch phía trên trong lại.',
  },
  {
    id: 'catalysis',
    title: 'Xúc tác MnO₂ phân hủy H₂O₂',
    equation: '2H₂O₂ → 2H₂O + O₂↑ (xúc tác MnO₂)',
    targetVesselId: 'beaker_2',
    steps: [
      { actorId: 'bot_H2O2', ml: 50, observeS: 2 },
      { actorId: 'jar_MnO2', observeS: 2 },
    ],
    observe: 'Riêng H₂O₂ hầu như không sủi bọt. Thêm bột đen MnO₂, khí O₂ thoát ra mạnh rồi yếu dần; bột MnO₂ còn nguyên vì là chất xúc tác.',
  },
  {
    id: 'zinc_acid',
    title: 'Kẽm tác dụng với axit',
    equation: 'Zn + 2HCl → ZnCl₂ + H₂↑',
    targetVesselId: 'beaker_1',
    steps: [
      { actorId: 'bot_HCl', ml: 50, observeS: 1 },
      { actorId: 'jar_Zn', observeS: 2 },
    ],
    observe: 'Bọt khí H₂ không màu bám và tách ra từ bề mặt hạt kẽm; hạt kẽm nhỏ dần, cốc hơi ấm lên, dung dịch vẫn không màu.',
  },
]
