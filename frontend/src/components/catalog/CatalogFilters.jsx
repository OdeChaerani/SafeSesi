import SearchInput from '../ui/SearchInput'
import Select from '../ui/Select'
import Panel from '../ui/Panel'

const STATUS_OPTIONS = [
  { value: 'all', label: 'Semua status', count: 'total' },
  { value: 'unattempted', label: 'Belum dicoba', count: 'unattempted_count' },
  { value: 'attempted', label: 'Pernah dicoba', count: 'attempted_count' },
]

/** counts = respons katalog terakhir (undefined sebelum data pertama datang; angka tidak ditampilkan). */
export default function CatalogFilters({ search, onSearch, status, onStatus, counts, shown, isPending }) {
  return (
    <Panel role="search" className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
      <SearchInput className="flex-1 sm:max-w-md" value={search} onChange={onSearch} pending={isPending} placeholder="Cari judul, nama klien, atau kata kunci" label="Cari skenario" />

      <label htmlFor="saring-status" className="sr-only">Saring menurut status</label>
      <Select id="saring-status" value={status} onChange={(e) => onStatus(e.target.value)}>
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
            {counts ? ` (${counts[option.count]})` : ''}
          </option>
        ))}
      </Select>

      {/* Wadah selalu ada agar perubahan jumlah dibacakan pembaca layar. */}
      <p aria-live="polite" className="sm:ml-auto min-h-4 text-[11px] text-slate-600">
        {counts && !isPending ? `Menampilkan ${shown} dari ${counts.total} skenario` : ''}
      </p>
    </Panel>
  )
}
