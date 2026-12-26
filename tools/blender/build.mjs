// Dựng toàn bộ tài nguyên 3D bằng Blender. Kết quả nằm ở public/models/.
//   npm run assets                      # tất cả
//   npm run assets -- room --samples 16 # chỉ một phần (room | props | backdrop), kèm tham số cho script Python
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const TARGETS = ['props', 'backdrop', 'room']
const portable = existsSync('.tools') ? readdirSync('.tools').filter((d) => d.startsWith('blender-')).map((d) => `.tools/${d}/blender.exe`) : []
const blender = [
  process.env.BLENDER,
  ...portable,
  'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe',
  '/usr/bin/blender',
  '/Applications/Blender.app/Contents/MacOS/Blender',
].find((p) => p && existsSync(p))
if (!blender) {
  console.error('Không tìm thấy Blender 4.5. Đặt biến môi trường BLENDER=/đường/dẫn/blender')
  process.exit(1)
}

const [first, ...rest] = process.argv.slice(2)
const one = TARGETS.includes(first)
const targets = one ? [first] : TARGETS
const args = one ? rest : first ? [first, ...rest] : []

for (const target of targets) {
  const start = Date.now()
  const r = spawnSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', `tools/blender/build_${target}.py`, '--', ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  })
  const lines = `${r.stdout}\n${r.stderr}`.split(/\r?\n/)
  if (r.status !== 0) {
    console.error(lines.slice(-40).join('\n'))
    process.exit(r.status ?? 1)
  }
  console.log(lines.filter((l) => /^\[(room|blender|backdrop)\]/.test(l)).join('\n'))
  console.log(`${target}: ${((Date.now() - start) / 1000).toFixed(0)} s`)
}

cpSync('node_modules/three/examples/jsm/libs/draco/gltf', 'public/decoders/draco', { recursive: true })
const total = readdirSync('public/models').reduce((sum, f) => sum + statSync(join('public/models', f)).size, 0)
console.log(`public/models: ${(total / 1024 / 1024).toFixed(2)} MB`)
