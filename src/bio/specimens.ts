/** Danh mục tiêu bản và phần cần nhận ra dưới kính. Kích thước thật lấy theo SGK Sinh học 10. */
export type SpecimenId = 'onion' | 'cheek' | 'stomata' | 'mitosis' | 'yeast' | 'blood'

export interface Specimen {
  id: SpecimenId
  label: string
  stain: string
  /** Màu mẫu vật nhìn bằng mắt thường trên lam kính. */
  tintHex: string
  /** Vật kính nên dùng để thấy rõ nhất. */
  suggestedPower: 4 | 10 | 40
  observation: string
  legend: { name: string; colorHex: string }[]
  /** Nhỏ dung dịch được: xem co nguyên sinh hay đóng mở khí khổng. */
  osmotic?: 'plasmolysis' | 'stomata'
  /** Chỗ trên lam kính nằm sẵn giữa thị trường, micromet; để vừa đặt vào đã thấy tế bào. */
  startUm?: { x: number; y: number }
  /** Mẫu còn sống: mô tả chuyển động tự nhiên thấy được ở vật kính 40×. */
  motion?: string
  /** Mẫu đã cố định nên đứng yên; có thêm chế độ xem chuyển động. */
  live?: { still: string; moving: string; note?: string }
}

export const SPECIMENS: Specimen[] = [
  {
    id: 'onion', label: 'Biểu bì hành tím', stain: 'Không nhuộm (sắc tố anthocyanin)', tintHex: '#a4407f', suggestedPower: 10, osmotic: 'plasmolysis',
    motion: 'Các hạt nhỏ trôi trong lớp tế bào chất mỏng sát thành: đó là dòng chảy tế bào chất, vài micromet mỗi giây.',
    observation: 'Tế bào thực vật hình chữ nhật dài, xếp khít nhau, có thành cellulose; không bào lớn chứa sắc tố tím.',
    legend: [{ name: 'Thành tế bào', colorHex: '#b9a58a' }, { name: 'Không bào', colorHex: '#a8428a' }, { name: 'Nhân', colorHex: '#5d3a63' }],
  },
  {
    id: 'cheek', label: 'Niêm mạc miệng', stain: 'Xanh methylene', tintHex: '#6f9fd0', suggestedPower: 40, startUm: { x: 38, y: -70 },
    motion: 'Các que, hạt nhỏ rung liên tục quanh tế bào là vi khuẩn miệng bị phân tử nước xô đẩy (chuyển động Brown). Kéo "Phóng to ảnh" để thấy rõ.',
    observation: 'Tế bào động vật dẹt, hình đa giác không đều, không có thành tế bào; nhân bắt màu xanh đậm ở giữa.',
    legend: [{ name: 'Màng sinh chất', colorHex: '#6d9ccc' }, { name: 'Tế bào chất', colorHex: '#b5d0ea' }, { name: 'Nhân', colorHex: '#1f3f86' }],
  },
  {
    id: 'stomata', label: 'Khí khổng lá thài lài', stain: 'Không nhuộm', tintHex: '#7fae5a', suggestedPower: 40, osmotic: 'stomata',
    observation: 'Mỗi khí khổng gồm hai tế bào hình hạt đậu chứa lục lạp, quay mặt lõm vào nhau tạo khe khí khổng.',
    legend: [{ name: 'Tế bào khí khổng', colorHex: '#8fbf62' }, { name: 'Lục lạp', colorHex: '#2f7d32' }, { name: 'Khe khí khổng', colorHex: '#39452c' }],
  },
  {
    id: 'mitosis', label: 'Nguyên phân ở rễ hành', stain: 'Carmin acetic', tintHex: '#c23b52', suggestedPower: 40,
    live: { still: 'Tiêu bản nhuộm', moving: 'Diễn biến một tế bào' },
    observation: 'Mô phân sinh đỉnh rễ: phần lớn tế bào ở kì trung gian; tìm các tế bào đang ở kì đầu, giữa, sau, cuối.',
    legend: [{ name: 'Nhiễm sắc thể', colorHex: '#8e1230' }, { name: 'Tế bào chất', colorHex: '#f3c9cf' }],
  },
  {
    id: 'yeast', label: 'Nấm men', stain: 'Xanh methylene loãng', tintHex: '#cdbb8a', suggestedPower: 40,
    motion: 'Tế bào rung và trôi nhẹ trong nước theo thời gian thật; chồi lớn dần, tăng tốc 120 lần. Kéo "Phóng to ảnh" để thấy rõ.',
    observation: 'Tế bào nhân thực đơn bào hình trứng, nhỏ 5-8 µm; nhiều tế bào đang nảy chồi.',
    legend: [{ name: 'Tế bào nấm men', colorHex: '#d9cfa4' }, { name: 'Chồi', colorHex: '#c3b478' }, { name: 'Không bào', colorHex: '#f1ecd4' }],
  },
  {
    id: 'blood', label: 'Máu người', stain: 'Giemsa', tintHex: '#b8323a', suggestedPower: 40,
    live: { still: 'Nhuộm Giemsa', moving: 'Máu tươi', note: 'Máu tươi pha trong NaCl 0,9%, không nhuộm: hồng cầu vàng nhạt, trôi và lật theo dòng dịch; bạch cầu gần như trong suốt.' },
    observation: 'Hồng cầu hình đĩa lõm hai mặt, không nhân, khoảng 7,5 µm; bạch cầu lớn hơn, nhân bắt màu tím.',
    legend: [{ name: 'Hồng cầu', colorHex: '#e39a96' }, { name: 'Bạch cầu', colorHex: '#6b3fa0' }, { name: 'Tiểu cầu', colorHex: '#9a6bb5' }],
  },
]

export function getSpecimen(id: SpecimenId): Specimen {
  const s = SPECIMENS.find((x) => x.id === id)
  if (!s) throw new Error(`Không có tiêu bản "${id}"`)
  return s
}
