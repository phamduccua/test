// Build all Blender 4.5 + Cycles baked + Draco-compressed GLB assets and copy local Draco/Basis decoders.
// Usage: npm run blender:build [-- --samples 24 --size 2048]
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const candidates = [
  process.env.BLENDER,
  '.tools/blender-4.5.18-windows-x64/blender.exe',
  'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe',
  'C:/Program Files/Blender Foundation/Blender 4.4/blender.exe',
  'C:/Program Files/Blender Foundation/Blender 4.3/blender.exe',
  '/usr/bin/blender',
  '/Applications/Blender.app/Contents/MacOS/Blender',
]

const blender = candidates.find((p) => p && existsSync(p))
if (!blender) {
  console.error('[blender] Không tìm thấy Blender 4.x! Đặt biến môi trường BLENDER=/path/to/blender.exe')
  process.exit(1)
}

console.log(`[blender] Using: ${blender}`)
const extraArgs = process.argv.slice(2)

const t0 = Date.now()
console.log('[blender] 1/3 Modeling & Cycles-baking Chemistry Room -> public/models/lab_room.glb ...')
execFileSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'scripts/blender/build_room.py', '--', ...extraArgs], {
  stdio: 'inherit',
  maxBuffer: 1 << 28,
})

console.log('[blender] 2/3 Modeling & Cycles-AO baking 9 interactive props -> public/models/*.glb ...')
execFileSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'scripts/blender/build_props.py'], {
  stdio: 'inherit',
  maxBuffer: 1 << 28,
})

console.log('[blender] 3/3 Copying local Draco & Basis/KTX2 decoders from three.js -> public/libs/ ...')
mkdirSync('public/libs/draco', { recursive: true })
mkdirSync('public/libs/basis', { recursive: true })
cpSync('node_modules/three/examples/jsm/libs/draco/gltf', 'public/libs/draco', { recursive: true })
cpSync('node_modules/three/examples/jsm/libs/basis', 'public/libs/basis', { recursive: true })

console.log('\n[blender] Generated GLB assets:')
let totalKB = 0
for (const f of readdirSync('public/models').filter((x) => x.endsWith('.glb')).sort()) {
  const kb = statSync(join('public/models', f)).size / 1024
  totalKB += kb
  console.log(`  - public/models/${f.padEnd(22)} ${kb.toFixed(1)} KB`)
}
console.log(`[blender] Total: ${totalKB.toFixed(1)} KB in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
