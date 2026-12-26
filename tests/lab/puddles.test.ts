import * as THREE from 'three/webgpu'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeSolution } from '../../src/chem/index'
import { Puddles } from '../../src/lab/props/Puddles'
import { PhysicsWorld } from '../../src/physics/PhysicsWorld'

const at = (x: number, z = 0) => new THREE.Vector3(x, 1, z)
const total = (p: Puddles) => [...p.all].reduce((sum, v) => sum + v.ml, 0)

describe('vũng trên bàn (Rapier thật)', () => {
  let physics: PhysicsWorld
  let puddles: Puddles
  beforeEach(async () => {
    physics = new PhysicsWorld()
    await physics.init()
    physics.addStaticBox([0, 0.95, 0], [1, 0.1, 1])
    physics.addStaticBox([0.3, 1.05, 0], [0.1, 0.1, 1]) // bục chắn bên phải, mặt trái ở x = 0,25
    physics.step(1 / 60)
    puddles = new Puddles(physics, new THREE.MeshBasicNodeMaterial())
  })

  it('đổ thêm vào vũng thì nhập một và phản ứng', () => {
    puddles.add(at(-0.1), makeSolution('Pb(NO3)2', 0.1, 20))
    const { puddle } = puddles.add(at(-0.1), makeSolution('KI', 0.1, 40))
    expect([...puddles.all]).toHaveLength(1)
    expect(puddle.ml).toBeCloseTo(60, 6)
    expect(puddle.mixture.solids.PbI2).toBeCloseTo(0.002, 6)
  })
  it('rơi cạnh vũng cũ rồi loang chạm nhau: nhập, phản ứng và báo đã gặp chất gì', () => {
    puddles.add(at(-0.1), makeSolution('CuSO4', 0.5, 6))
    const { met, puddle } = puddles.add(at(-0.05), makeSolution('NaOH', 0.1, 20))
    expect([...puddles.all]).toHaveLength(1)
    expect(met?.volumeL).toBeCloseTo(0.006, 6)
    expect(Object.keys(puddle.mixture.solids)).toContain('Cu(OH)2')
    expect(total(puddles)).toBeCloseTo(26, 6)
  })
  it('bục chặn lại, vũng xa nhau thì không nhập', () => {
    const { puddle } = puddles.add(at(0.2), makeSolution('CuSO4', 0.5, 60))
    expect(puddle.radiusTowards(1, 0)).toBeLessThan(0.0505)
    puddles.add(at(-0.35), makeSolution('CuSO4', 0.5, 5))
    expect([...puddles.all]).toHaveLength(2)
  })
  it('đầy mặt bàn thì phần thừa chảy qua mép, không mất giọt nào', () => {
    physics.addStaticBox([3, 0.95, 0], [0.12, 0.1, 0.12])
    physics.step(1 / 60)
    const { excess, puddle } = puddles.add(at(3), makeSolution('CuSO4', 0.5, 60))
    expect(excess).not.toBeNull()
    expect(excess!.mixture.volumeL * 1000 + puddle.ml).toBeCloseTo(60, 6)
    expect(Math.max(Math.abs(excess!.point.x - 3), Math.abs(excess!.point.z))).toBeGreaterThan(0.06)
  })
  it('lau dần rồi khô hẳn', () => {
    puddles.add(at(0), makeSolution('CuSO4', 0.5, 10))
    expect(puddles.wipe(at(0), 0.045, 4)?.dried).toBe(false)
    expect(total(puddles)).toBeCloseTo(6, 6)
    expect(puddles.wipe(at(0), 0.045, 6)?.dried).toBe(true)
    expect([...puddles.all]).toHaveLength(0)
    expect(puddles.wipe(at(0), 0.045, 6)).toBeNull()
  })
})
