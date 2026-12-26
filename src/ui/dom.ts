export const escapeHtml = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** Lấy phần tử bắt buộc phải có; thiếu là lỗi lập trình nên báo ngay. */
export function must<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector)
  if (!el) throw new Error(`Giao diện thiếu phần tử ${selector}`)
  return el
}

/** Đánh dấu nút đang chọn trong một nhóm bằng aria-pressed (CSS lo phần màu). */
export function press(group: Iterable<HTMLElement>, active: (el: HTMLElement) => boolean): void {
  for (const el of group) el.setAttribute('aria-pressed', String(active(el)))
}

export const number = (v: number, digits = 1): string => v.toFixed(digits).replace('.', ',')
