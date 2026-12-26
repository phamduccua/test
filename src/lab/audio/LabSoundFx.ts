/**
 * Trình phát âm thanh phòng thí nghiệm (CC0 từ public/audio/lab/).
 * Tự động im lặng an toàn nếu trình duyệt chưa cho phép autoplay hoặc người dùng tắt âm.
 */
export type LabSoundName =
  | 'pour'
  | 'drip'
  | 'solidDrop'
  | 'plop'
  | 'fizz'
  | 'sizzle'
  | 'glassPut'
  | 'glassClink'
  | 'burnerOn'

const SOUND_URLS: Record<LabSoundName, string> = {
  pour: '/audio/lab/pour-short.mp3',
  drip: '/audio/lab/drip.mp3',
  solidDrop: '/audio/lab/salt-pour.mp3',
  plop: '/audio/lab/water-plop.mp3',
  fizz: '/audio/lab/fizz.mp3',
  sizzle: '/audio/lab/sizzle.mp3',
  glassPut: '/audio/lab/glass-put.mp3',
  glassClink: '/audio/lab/glass-clink.mp3',
  burnerOn: '/audio/lab/flare-whoosh.mp3',
}

export class LabSoundFx {
  muted = false

  play(name: LabSoundName, volume = 0.45): void {
    if (this.muted) return
    try {
      const audio = new Audio(SOUND_URLS[name])
      audio.volume = Math.max(0, Math.min(1, volume))
      void audio.play().catch(() => {
        // Ignore autoplay policy rejections before first user gesture
      })
    } catch {
      // Ignore in headless/non-audio environments
    }
  }
}
