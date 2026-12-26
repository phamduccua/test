/** Diễn biến nguyên phân của một tế bào thực vật, nén vài giờ còn nửa phút. */
export type MitosisPhase = 'inter' | 'pro' | 'meta' | 'ana' | 'telo' | 'done'

interface PhaseSpec {
  phase: MitosisPhase
  seconds: number
  text: string
}

const PHASES: PhaseSpec[] = [
  { phase: 'inter', seconds: 3, text: 'Kì trung gian: nhân còn màng, nhiễm sắc thể đã nhân đôi nhưng ở dạng sợi mảnh.' },
  { phase: 'pro', seconds: 6, text: 'Kì đầu: nhiễm sắc thể kép co xoắn, màng nhân tiêu biến, thoi phân bào hình thành.' },
  { phase: 'meta', seconds: 5, text: 'Kì giữa: nhiễm sắc thể kép co xoắn cực đại, xếp một hàng trên mặt phẳng xích đạo.' },
  { phase: 'ana', seconds: 6, text: 'Kì sau: hai nhiễm sắc tử tách nhau, đi về hai cực của tế bào.' },
  { phase: 'telo', seconds: 6, text: 'Kì cuối: nhiễm sắc thể dãn xoắn, màng nhân xuất hiện, vách ngăn lớn dần từ giữa ra.' },
  { phase: 'done', seconds: 4, text: 'Hai tế bào con có bộ nhiễm sắc thể giống nhau và giống tế bào mẹ.' },
]

export const MITOSIS_SECONDS = PHASES.reduce((sum, p) => sum + p.seconds, 0)

export interface MitosisMoment {
  phase: MitosisPhase
  /** Tiến độ trong kì, 0..1. */
  progress: number
  text: string
}

/** Kì và tiến độ tại giây thứ `time`; hết thì chạy lại từ đầu. */
export function mitosisAt(time: number): MitosisMoment {
  let left = ((time % MITOSIS_SECONDS) + MITOSIS_SECONDS) % MITOSIS_SECONDS
  for (const { phase, seconds, text } of PHASES) {
    if (left < seconds) return { phase, progress: left / seconds, text }
    left -= seconds
  }
  return { phase: 'done', progress: 1, text: PHASES.at(-1)!.text }
}
