import * as THREE from 'three/webgpu'
import { describe, type Mixture } from '../../chem/index'

/** Dung dịch màu đậm hấp thụ mạnh nên bớt trong suốt. */
const COLOR_BODY = 0.22

/** Phần nhìn thấy của một dung dịch, suy từ `describe()`. */
export interface LiquidLook {
  solution: THREE.Color
  precipitate: THREE.Color
  /** 0 = không màu, 1 = màu rất đậm. */
  tint: number
  turbidity: number
}

export function lookOf(mixture: Mixture): LiquidLook {
  const d = describe(mixture)
  return {
    solution: new THREE.Color(d.colorHex),
    precipitate: new THREE.Color(d.precipitateColorHex ?? '#ffffff'),
    tint: THREE.MathUtils.clamp((d.opacity - 0.12) / 0.75, 0, 1),
    turbidity: d.turbidity,
  }
}

export function lerpLook(a: LiquidLook, b: LiquidLook, k: number): void {
  a.solution.lerp(b.solution, k)
  a.precipitate.lerp(b.precipitate, k)
  a.tint += (b.tint - a.tint) * k
  a.turbidity += (b.turbidity - a.turbidity) * k
}

/** Màu và độ trong khi phần `suspended` (0..1) của chất rắn đang lơ lửng. Trả về độ trong 0..1. */
export function shade(look: LiquidLook, suspended: number, out: THREE.Color): number {
  const cloud = look.turbidity * suspended
  out.copy(look.solution).lerp(look.precipitate, Math.min(1, cloud * 1.15))
  return 1 - Math.min(0.96, cloud * 1.1 + look.tint * COLOR_BODY)
}
