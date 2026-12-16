/**
 * Trình phát âm thanh phòng thí nghiệm (CC0 từ public/api/assets/lab3d/audio/lab/).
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
  pour: '/api/assets/lab3d/audio/lab/pour-short.mp3',
  drip: '/api/assets/lab3d/audio/lab/drip.mp3',
  solidDrop: '/api/assets/lab3d/audio/lab/salt-pour.mp3',
  plop: '/api/assets/lab3d/audio/lab/water-plop.mp3',
  fizz: '/api/assets/lab3d/audio/lab/fizz.mp3',
  sizzle: '/api/assets/lab3d/audio/lab/sizzle.mp3',
  glassPut: '/api/assets/lab3d/audio/lab/glass-put.mp3',
  glassClink: '/api/assets/lab3d/audio/lab/glass-clink.mp3',
  burnerOn: '/api/assets/lab3d/audio/lab/flare-whoosh.mp3',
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
