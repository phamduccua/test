import * as THREE from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export interface LabAssetLoader {
  load(url: string): Promise<GLTF>
  cloneModel(url: string): Promise<THREE.Group>
  dispose(): void
}

/**
 * Bộ nạp GLB hiện đại cho mô hình dựng & nướng từ Blender:
 * - Draco mesh decompression (tải cục bộ từ /libs/draco/)
 * - Meshopt decoder
 * - KTX2 / Basis Universal texture transcoding (tải cục bộ từ /libs/basis/)
 */
export function createLabAssetLoader(renderer: THREE.WebGPURenderer): LabAssetLoader {
  const gltfLoader = new GLTFLoader()

  const draco = new DRACOLoader()
  draco.setDecoderPath('/libs/draco/')
  draco.preload()
  gltfLoader.setDRACOLoader(draco)
  gltfLoader.setMeshoptDecoder(MeshoptDecoder)

  const ktx2 = new KTX2Loader()
  ktx2.setTranscoderPath('/libs/basis/')
  try {
    // WebGPURenderer supports detectSupport when initialized; guard for fallback safety
    ktx2.detectSupport(renderer as unknown as Parameters<KTX2Loader['detectSupport']>[0])
  } catch {
    // Safe fallback if KTX2 feature detection is unavailable on current backend
  }
  gltfLoader.setKTX2Loader(ktx2)

  const cache = new Map<string, Promise<GLTF>>()

  const load = (url: string): Promise<GLTF> => {
    let p = cache.get(url)
    if (!p) {
      p = gltfLoader.loadAsync(url)
      cache.set(url, p)
    }
    return p
  }

  const cloneModel = async (url: string): Promise<THREE.Group> => {
    const gltf = await load(url)
    const root = gltf.scene.clone(true)
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      // Clone materials so per-instance highlight / tint does not bleed across instances
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone())
      } else if (mesh.material) {
        mesh.material = mesh.material.clone()
      }
    })
    return root
  }

  return {
    load,
    cloneModel,
    dispose() {
      draco.dispose()
      ktx2.dispose()
      cache.clear()
    },
  }
}
