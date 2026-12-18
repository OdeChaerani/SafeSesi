// Penempatan kartu panduan di dekat elemen yang disorot, dipakai Panduan Fitur dan onboarding.
export const SPOTLIGHT_PAD = 8
export const TOP_SAFE = 68 // bilah atas 56px + jarak aman 12px
const EDGE_MARGIN = 16
const POPOVER_GAP = 12
const MIN_SIDE_WIDTH = 224

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export function computePopoverStyle(rect, popSize) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = popSize.width || Math.min(352, vw - EDGE_MARGIN * 2)
  const height = popSize.height || 180

  const spaceBelow = vh - (rect.bottom + SPOTLIGHT_PAD + POPOVER_GAP) - EDGE_MARGIN
  const spaceAbove = rect.top - SPOTLIGHT_PAD - POPOVER_GAP - TOP_SAFE

  // Sasaran tinggi (mis. menu samping) tidak menyisakan ruang di atas atau bawah: kartu diletakkan di sisinya agar sasaran tidak tertutup.
  if (Math.max(spaceBelow, spaceAbove) < height) {
    const spaceRight = vw - (rect.right + SPOTLIGHT_PAD + POPOVER_GAP) - EDGE_MARGIN
    const spaceLeft = rect.left - SPOTLIGHT_PAD - POPOVER_GAP - EDGE_MARGIN
    // Layar sempit: kartu dipersempit (minimal 14rem) agar muat di sisi sasaran.
    const sideWidth = Math.min(width, Math.max(spaceRight, spaceLeft))
    if (sideWidth >= MIN_SIDE_WIDTH) {
      const onRight = spaceRight >= sideWidth
      return {
        top: clamp(rect.top, TOP_SAFE, Math.max(TOP_SAFE, vh - height - EDGE_MARGIN)),
        left: onRight ? rect.right + SPOTLIGHT_PAD + POPOVER_GAP : rect.left - SPOTLIGHT_PAD - POPOVER_GAP - sideWidth,
        width: sideWidth,
      }
    }
  }

  let top
  if (spaceBelow >= height || spaceBelow >= spaceAbove) {
    top = rect.bottom + SPOTLIGHT_PAD + POPOVER_GAP
  } else {
    top = rect.top - SPOTLIGHT_PAD - POPOVER_GAP - height
  }
  top = clamp(top, TOP_SAFE, Math.max(TOP_SAFE, vh - height - EDGE_MARGIN))

  const left = clamp(rect.left - SPOTLIGHT_PAD, EDGE_MARGIN, Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN))
  return { top, left }
}
