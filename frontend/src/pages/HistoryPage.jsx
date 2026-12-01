import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import { ScenarioRow, SessionListSkeleton } from '../components/history/SessionRow'
import Button from '../components/ui/Button'
import { useRequest } from '../hooks/useRequest'
import { listSessions } from '../services/sessions'
import { groupByContext } from '../utils/sessionNumbers'

const PAGE_SIZE = 10
const KINDS = [
  { value: 'all', label: 'Semua' },
  { value: 'independent', label: 'Mandiri' },
  { value: 'class', label: 'Kelas' },
]
const controlClass =
  'h-9 bg-slate-50 text-[#1e1a34] text-xs rounded-lg border border-slate-300 outline-none transition focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'

// shortcut: API membatasi 100 sesi dan belum punya offset; saringan dan halaman diproses di browser.
const loadSessions = () => listSessions({ limit: 100 })

export default function HistoryPage() {
  const navigate = useNavigate()
  const { data, error, reload } = useRequest(loadSessions)
  const [kind, setKind] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const isTruncated = data !== undefined && data.total > data.items.length
  const query = search.trim().toLowerCase()
  // Satu baris per skenario dan konteks. Pencarian mencocokkan sesi mana pun di dalam baris itu.
  const matches = groupByContext(data?.items ?? []).filter(
    (group) =>
      (kind === 'all' || group[0].kind === kind) &&
      group.some((item) => `${item.scenario_title} ${item.client_name}`.toLowerCase().includes(query)),
  )
  const sessionCount = matches.reduce((sum, group) => sum + group.length, 0)
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const visible = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const filterBy = (setter) => (value) => {
    setter(value)
    setPage(1)
  }
  const onKind = filterBy(setKind)
  const onSearch = filterBy(setSearch)

  let content
  if (data === undefined) {
    content = error ? (
      <ErrorState message={`Riwayat belum bisa dimuat. ${error.message}`} onRetry={reload} />
    ) : (
      <SessionListSkeleton rows={5} />
    )
  } else if (data.items.length === 0) {
    content = (
      <EmptyState
        icon="history"
        title="Belum ada sesi"
        action={<Button size="sm" className="min-h-9 mt-1" onClick={() => navigate('/latihan-mandiri')}>Mulai latihan pertamamu</Button>}
      >
        Sesi latihanmu akan tercatat di sini.
      </EmptyState>
    )
  } else if (matches.length === 0) {
    content = (
      <EmptyState
        icon="search_off"
        title="Tidak ada latihan yang cocok"
        action={
          <Button size="sm" className="min-h-9 mt-1" onClick={() => { onKind('all'); onSearch('') }}>
            Hapus saringan
          </Button>
        }
      >
        Coba kata kunci lain atau ganti jenis latihan.
      </EmptyState>
    )
  } else {
    content = (
      <ul
        key={`${kind}-${currentPage}`}
        className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden divide-y divide-slate-100"
      >
        {visible.map((group, index) => (
          <ScenarioRow
            key={group[0].id}
            sessions={group}
            exact={!isTruncated}
            delay={index * 30}
            onOpen={(id) => navigate(`/evaluasi/${id}`)}
          />
        ))}
      </ul>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      <header className="text-white">
        <h1 className="text-lg md:text-xl font-bold tracking-tight">Riwayat</h1>
        <p className="text-xs text-[#d3daea]">Sesi latihanmu, terbaru di atas.</p>
      </header>

      <div role="search" className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white p-3 rounded-xl border border-slate-100 shadow-xs">
        <fieldset className="flex gap-1 p-1 rounded-lg bg-slate-100">
          <legend className="sr-only">Jenis latihan</legend>
          {KINDS.map(({ value, label }) => (
            <label
              key={value}
              className={`flex-1 min-h-7 px-3 flex items-center justify-center rounded-md text-xs font-bold cursor-pointer transition focus-within:ring-2 focus-within:ring-[#352f55] ${
                kind === value ? 'bg-white text-[#1e1a34] shadow-xs' : 'text-slate-600 hover:text-[#1e1a34]'
              }`}
            >
              <input type="radio" name="jenis-latihan" checked={kind === value} onChange={() => onKind(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="relative flex-1 sm:max-w-sm">
          <label htmlFor="cari-riwayat" className="sr-only">Cari riwayat</label>
          <span className="material-symbols-outlined absolute left-2.5 top-2 text-[18px] text-slate-500" aria-hidden="true">search</span>
          <input
            id="cari-riwayat"
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            maxLength={100}
            placeholder="Cari judul atau nama klien"
            className={`${controlClass} w-full pl-9 pr-3`}
          />
        </div>
        <p aria-live="polite" className="sm:ml-auto min-h-4 text-[11px] text-slate-600">
          {data ? `${matches.length} skenario · ${sessionCount} sesi` : ''}
        </p>
      </div>

      {isTruncated && (
        <p className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-xs">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
          Menampilkan {data.items.length} sesi terbaru dari {data.total}. Sesi yang lebih lama tidak tampil dan tidak ikut dicari.
        </p>
      )}

      {content}

      {totalPages > 1 && (
        <nav aria-label="Halaman riwayat" className="flex items-center justify-between gap-3 text-white">
          <span className="text-xs text-[#d3daea]">Halaman {currentPage} dari {totalPages}</span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              icon="chevron_left"
              aria-label="Halaman sebelumnya"
              title="Sebelumnya"
              className="w-8 h-8 !px-0"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
            />
            <Button
              variant="outline"
              size="sm"
              icon="chevron_right"
              aria-label="Halaman berikutnya"
              title="Berikutnya"
              className="w-8 h-8 !px-0"
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
            />
          </div>
        </nav>
      )}
    </div>
  )
}
