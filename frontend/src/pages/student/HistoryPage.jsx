import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/dashboard/SectionState'
import { ScenarioRow, SessionListSkeleton } from '../../components/history/SessionRow'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { listSessions } from '../../services/sessions'
import { groupByContext } from '../../utils/sessionNumbers'
import SearchInput from '../../components/ui/SearchInput'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'

const PAGE_SIZE = 10
const KINDS = [
  { value: 'all', label: 'Semua' },
  { value: 'independent', label: 'Mandiri' },
  { value: 'class', label: 'Kelas' },
]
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
      <Panel as="ul"
        key={`${kind}-${currentPage}`}
        className="overflow-hidden divide-y divide-slate-100"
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
      </Panel>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      <PageHeader title="Riwayat">Sesi latihanmu, terbaru di atas.</PageHeader>

      <Panel role="search" className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
        <fieldset className="flex gap-1 p-1 rounded-lg bg-slate-100">
          <legend className="sr-only">Jenis latihan</legend>
          {KINDS.map(({ value, label }) => (
            <label
              key={value}
              className={`flex-1 min-h-7 px-3 flex items-center justify-center rounded-md text-xs font-bold cursor-pointer transition focus-within:ring-2 focus-within:ring-brand ${
                kind === value ? 'bg-white text-ink shadow-xs' : 'text-slate-600 hover:text-ink'
              }`}
            >
              <input type="radio" name="jenis-latihan" checked={kind === value} onChange={() => onKind(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </fieldset>
        <SearchInput className="flex-1 sm:max-w-sm" value={search} onChange={onSearch} placeholder="Cari judul atau nama klien" label="Cari riwayat" />
        <p aria-live="polite" className="sm:ml-auto min-h-4 text-[11px] text-slate-600">
          {data ? `${matches.length} skenario · ${sessionCount} sesi` : ''}
        </p>
      </Panel>

      {isTruncated && (
        <p className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-xs">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
          Menampilkan {data.items.length} sesi terbaru dari {data.total}. Sesi yang lebih lama tidak tampil dan tidak ikut dicari.
        </p>
      )}

      {content}

      {totalPages > 1 && (
        <nav aria-label="Halaman riwayat" className="flex items-center justify-between gap-3 text-white">
          <span className="text-xs text-brand-on-muted">Halaman {currentPage} dari {totalPages}</span>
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
