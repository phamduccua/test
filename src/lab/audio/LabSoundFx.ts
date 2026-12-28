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

/** Nơi nhớ lựa chọn tắt tiếng giữa các lần mở trang. */
const MUTE_KEY = 'lab.muted'

export class LabSoundFx {
  private mutedNow = readMuted()
  /** Các âm đang phát, để tắt tiếng là im ngay chứ không đợi âm dở chạy hết. */
  private readonly playing = new Set<HTMLAudioElement>()

  get muted(): boolean {
    return this.mutedNow
  }

  set muted(value: boolean) {
    this.mutedNow = value
    try {
      localStorage.setItem(MUTE_KEY, value ? '1' : '0')
    } catch {
      // chế độ riêng tư chặn lưu: vẫn áp dụng trong phiên này
    }
    if (!value) return
    for (const audio of this.playing) audio.pause()
    this.playing.clear()
  }

  play(name: LabSoundName, volume = 0.45): void {
    if (this.mutedNow) return
    try {
      const audio = new Audio(SOUND_URLS[name])
      audio.volume = Math.max(0, Math.min(1, volume))
      this.playing.add(audio)
      audio.addEventListener('ended', () => this.playing.delete(audio), { once: true })
      void audio.play().catch(() => {
        this.playing.delete(audio)
        // Ignore autoplay policy rejections before first user gesture
      })
    } catch {
      // Ignore in headless/non-audio environments
    }
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}
