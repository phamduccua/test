import * as THREE from 'three/webgpu'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** Nạp GLB nén Draco và ảnh nướng sẵn. Mỗi URL chỉ tải một lần; các bản sao dùng chung geometry + vật liệu. */
export class AssetLoader {
  private readonly draco = new DRACOLoader().setDecoderPath('/decoders/draco/')
  private readonly gltf = new GLTFLoader().setDRACOLoader(this.draco)
  private readonly textures = new THREE.TextureLoader()
  private readonly cache = new Map<string, Promise<THREE.Group>>()

  model(url: string): Promise<THREE.Group> {
    let pending = this.cache.get(url)
    if (!pending) {
      pending = this.gltf.loadAsync(url).then((g) => g.scene)
      this.cache.set(url, pending)
    }
    return pending
  }

  /** Texture màu; `glTF` = true khi dùng với UV của GLB (gốc v ở trên). */
  async texture(url: string, options: { gltfUv?: boolean } = {}): Promise<THREE.Texture> {
    const t = await this.textures.loadAsync(url)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = !options.gltfUv
    return t
  }

  dispose(): void {
    this.draco.dispose()
    this.cache.clear()
  }
}
