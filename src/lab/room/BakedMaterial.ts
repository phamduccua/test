import * as THREE from 'three/webgpu'

/**
 * Vật liệu cho bề mặt đã nướng ánh sáng: khuếch tán gián tiếp lấy từ lightmap, còn môi trường (PMREM)
 * chỉ đóng góp phản chiếu. Nếu để mặc định, ánh sáng gián tiếp bị cộng hai lần và phòng cháy sáng.
 */
export class BakedMaterial extends THREE.MeshStandardNodeMaterial {
  setupEnvironment(builder: THREE.NodeBuilder): ReturnType<THREE.MeshStandardNodeMaterial['setupEnvironment']> {
    const environment = super.setupEnvironment(builder) 
    if (!environment) return null
    const setup = environment.setup.bind(environment)
    environment.setup = (b) => {
      const context = (b as unknown as { context: { iblIrradiance: unknown } }).context
      const kept = context.iblIrradiance
      context.iblIrradiance = { addAssign: () => undefined }
      const result = setup(b)
      context.iblIrradiance = kept
      return result
    }
    return environment
  }
}
