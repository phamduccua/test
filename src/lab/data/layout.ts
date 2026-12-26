import layout from './layout.json'

/** Bố trí phòng (mét). Dữ liệu ở layout.json, dùng chung với tools/blender/build_room.py. */
export const LAYOUT = layout

const main = layout.tables.find((t) => t.main)!

/** Gốc toạ độ của bàn thí nghiệm chính, nơi học sinh thao tác. */
export const BENCH = {
  x: main.x,
  z: main.z,
  topY: layout.table.topY,
  riserY: layout.table.topY + layout.mainRiser.h,
  shelfY: layout.mainShelf.y,
}

/** Toạ độ trong phòng của một điểm cho theo hệ bàn chính. */
export const onBench = (x: number, y: number, z: number): [number, number, number] => [BENCH.x + x, y, BENCH.z + z]
