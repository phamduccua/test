import * as THREE from 'three/webgpu'
import { Fn, unpackRGBToNormal, packNormalToRGB, float, length, mix, mrt, normalView, output, pass, renderOutput, rtt, sample, screenUV, smoothstep, vec4 } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { smaa } from 'three/addons/tsl/display/SMAANode.js'
import type { QualitySettings } from './quality'

const AO_RADIUS_M = 0.28
const BLOOM = { strength: 0.16, radius: 0.45, threshold: 1.6 }

/**
 * Pháp tuyến cho AO, alpha = 1 ở vật đặc và 0 ở vật nhìn xuyên được. Vật trong suốt không ghi độ sâu, nên nếu
 * để nó ghi pháp tuyến thì AO lấy pháp tuyến của kính ghép với độ sâu của mặt bàn và làm kính ám nâu.
 * Lớp dán sát mặt đặc (bóng tiếp xúc, vòng báo) đặt `userData.onSurface` để vẫn được tính như mặt đó.
 */
const solidNormal = Fn((builder: THREE.NodeBuilder) => {
  const m = builder.material as THREE.MeshPhysicalNodeMaterial
  const seeThrough = (m.transparent || m.transmission > 0) && !m.userData.onSurface
  return seeThrough ? vec4(0) : vec4(packNormalToRGB(normalView), 1)
})

/**
 * Hậu kỳ: cảnh HDR → AO màn hình (GTAO) → khử nhiễu → bloom → ACES → khử răng cưa.
 *
 * Pháp tuyến được ghi cùng lúc với màu (MRT). Suy pháp tuyến từ depth phải đọc depth nhiều lần cho mỗi
 * mẫu AO và mỗi mẫu khử nhiễu, đo trên Intel UHD 630 chậm hơn nhiều. Khử răng cưa chạy sau tone mapping vì FXAA/SMAA cần ảnh đã nén dải sáng.
 */
export class PostPipeline {
  private readonly pipeline: THREE.RenderPipeline

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, q: QualitySettings) {
    this.pipeline = new THREE.RenderPipeline(renderer)
    this.pipeline.outputColorTransform = false

    const scenePass = pass(scene, camera, { samples: 0 })
    const beauty = scenePass.getTextureNode('output')
    let rgb: THREE.Node<'vec3'> = beauty.rgb

    if (q.aoSamples > 0) {
      scenePass.setMRT(mrt({ output, normal: solidNormal() }))
      const packed = scenePass.getTexture('normal')
      packed.type = THREE.UnsignedByteType
      const packedNormal = scenePass.getTextureNode('normal')
      const normal = sample((at) => unpackRGBToNormal(packedNormal.sample(at)))
      const depth = scenePass.getTextureNode('depth')
      const aoPass = ao(depth, normal, camera)
      aoPass.resolutionScale = q.aoResolutionScale
      aoPass.samples.value = q.aoSamples
      aoPass.radius.value = AO_RADIUS_M
      const clean = rtt(denoise(aoPass.getTextureNode(), depth, normal, camera) as unknown as THREE.Node<'vec4'>)
      clean.setResolutionScale(q.aoResolutionScale)
      rgb = rgb.mul(mix(float(1), clean.r, packedNormal.a)) as THREE.Node<'vec3'>
    }
    if (q.bloom) rgb = rgb.add(bloom(beauty, BLOOM.strength, BLOOM.radius, BLOOM.threshold).rgb) as THREE.Node<'vec3'>

    const vignette = mix(float(0.86), float(1), smoothstep(float(0.95), float(0.35), length(screenUV.sub(0.5))))
    const display = renderOutput(vec4(rgb.mul(vignette), 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace)
    this.pipeline.outputNode = q.antialias === 'smaa' ? smaa(display) : fxaa(display)
  }

  render(): void {
    this.pipeline.render()
  }

  dispose(): void {
    this.pipeline.dispose()
  }
}
