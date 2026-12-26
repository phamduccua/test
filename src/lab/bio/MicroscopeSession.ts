import {
  blurAmount, describeOsmosis, describeStomata, fieldDiameterUm, getSpecimen, initialOsmosis, isSettled, mitosisAt, OBJECTIVES, stepOsmosis,
  type Medium, type Objective, type OsmosisState, type Specimen, type SpecimenId,
} from '../../bio/index'

/** Dưới vật kính này, vài micromet mỗi giây nhỏ hơn một điểm ảnh nên không vẽ chuyển động. */
const MOTION_POWER = 40
const FRAME_S = 1 / 24
/** Nửa bề rộng vùng lam kính dời được, micromet. */
const STAGE_TRAVEL_UM = 4000

/** Trạng thái một buổi quan sát dưới kính. Thuần logic: cảnh 3D và bảng thị kính cùng đọc từ đây. */
export class MicroscopeSession {
  specimen: Specimen | null = null
  objective: Objective = OBJECTIVES[0]!
  focus = 0.15
  light = 0.75
  /** Phóng to ảnh kĩ thuật số, thêm vào độ phóng đại quang học. */
  zoom = 1
  osmosis: OsmosisState = initialOsmosis()
  /** Đang xem chế độ chuyển động của tiêu bản cố định (máu tươi, diễn biến nguyên phân). */
  live = false
  /** Giây kể từ khi bắt đầu nhìn thấy chuyển động. */
  time = 0
  /** Điểm trên lam kính nằm giữa thị trường, micromet. */
  readonly stage = { x: 0, y: 0 }
  private pending = 0

  /** Đặt tiêu bản mới: luôn bắt đầu từ vật kính nhỏ nhất và phải lấy nét lại, như quy trình thật. */
  load(id: SpecimenId | null): void {
    this.specimen = id ? getSpecimen(id) : null
    this.objective = OBJECTIVES[0]!
    this.focus = 0.15
    this.osmosis = initialOsmosis()
    this.live = false
    this.zoom = 1
    this.time = 0
    this.stage.x = this.specimen?.startUm?.x ?? 0
    this.stage.y = this.specimen?.startUm?.y ?? 0
  }

  setObjective(power: number): void {
    const next = OBJECTIVES.find((o) => o.power === power)
    if (next) this.objective = next
  }

  setLive(live: boolean): void {
    this.live = live && this.specimen?.live !== undefined
    this.time = 0
  }

  /** Xoay ốc di chuyển lam kính. */
  moveStage(dxUm: number, dyUm: number): void {
    const clamp = (v: number) => Math.min(STAGE_TRAVEL_UM, Math.max(-STAGE_TRAVEL_UM, v))
    this.stage.x = clamp(this.stage.x + dxUm)
    this.stage.y = clamp(this.stage.y + dyUm)
  }

  /** Nhỏ dung dịch vào mép lamen, thấm bằng giấy ở mép đối diện. */
  irrigate(medium: Medium): void {
    if (this.specimen?.osmotic) this.osmosis = { ...this.osmosis, medium }
  }

  get blur(): number {
    return this.followsOneCell ? 0 : blurAmount(this.objective, this.focus)
  }

  get fieldUm(): number {
    return fieldDiameterUm(this.objective) / this.zoom
  }

  /** Mô phỏng phóng to một tế bào đang nguyên phân, không phải hình qua vật kính. */
  get followsOneCell(): boolean {
    return this.live && this.specimen?.id === 'mitosis'
  }

  get inMotion(): boolean {
    if (this.followsOneCell) return true
    return (this.live || this.specimen?.motion !== undefined) && this.objective.power >= MOTION_POWER
  }

  /** Trả về true khi hình dưới kính cần vẽ lại. */
  update(dt: number): boolean {
    const osmosis = this.specimen?.osmotic !== undefined && !isSettled(this.osmosis)
    if (osmosis) this.osmosis = stepOsmosis(this.osmosis, dt)
    if (!osmosis && !this.inMotion) return false
    if (this.inMotion) this.time += dt
    this.pending += dt
    if (this.pending < FRAME_S && !(osmosis && isSettled(this.osmosis))) return false
    this.pending = 0
    return true
  }

  get hint(): string {
    const { specimen } = this
    if (!specimen) return 'Chọn một tiêu bản để đặt lên bàn kính.'
    if (this.followsOneCell) return mitosisAt(this.time).text
    if (this.blur > 0.05) return 'Ảnh còn mờ: xoay ốc chỉnh tiêu cự cho đến khi nét.'
    const watching = this.osmosis.medium === 'saline' || !isSettled(this.osmosis)
    if (specimen.osmotic === 'stomata' && this.objective.power >= 10) return describeStomata(this.osmosis)
    if (specimen.osmotic && this.objective.power >= 10 && (watching || !this.inMotion)) return describeOsmosis(this.osmosis)
    if (this.objective.power < specimen.suggestedPower) return `Đã nét. Chuyển sang vật kính ${specimen.suggestedPower}× để thấy rõ cấu trúc.`
    if (this.live) return specimen.live?.note ?? specimen.observation
    return this.inMotion && specimen.motion ? specimen.motion : specimen.observation
  }
}
