import Button from './Button'
import Input from './Input'
import Select from './Select'
import Tooltip from './Tooltip'

const SIZES = [10, 20, 50, 100]

/**
 * Paginasi: nomor halaman bisa diketik (Enter atau pindah fokus), jumlah baris per halaman bisa dipilih.
 * total = jumlah seluruh data, noun = sebutannya. Warna teks mengikuti wadah pemanggil.
 */
export default function Pagination({ page, pageSize, total, noun, onPage, onPageSize, disabled = false }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))

  // Isian di luar jangkauan dibulatkan ke halaman terdekat; isian bukan angka dikembalikan.
  const jump = (input) => {
    const next = Math.min(pages, Math.max(1, Number.parseInt(input.value, 10) || page))
    input.value = next
    if (next !== page) onPage(next)
  }
  const arrow = (icon, label, next, off) => (
    <Tooltip text={label} decorative focusable={false}><Button variant="outline" size="sm" icon={icon} aria-label={label} className="w-9 h-9 !px-0" disabled={disabled || off} onClick={() => onPage(next)} /></Tooltip>
  )

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span>Halaman</span>
      {arrow('chevron_left', 'Halaman sebelumnya', page - 1, page <= 1)}
      <Input
        key={page}
        defaultValue={page}
        inputMode="numeric"
        aria-label="Nomor halaman"
        disabled={disabled}
        onBlur={(e) => jump(e.target)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          jump(e.target)
        }}
        className="w-14 text-center"
      />
      <span>dari {pages}</span>
      {arrow('chevron_right', 'Halaman berikutnya', page + 1, page >= pages)}
      <Select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} aria-label="Baris per halaman" disabled={disabled}>
        {SIZES.map((size) => <option key={size} value={size}>{size} baris</option>)}
      </Select>
      <span className="ml-1">{total} {noun}</span>
    </div>
  )
}
