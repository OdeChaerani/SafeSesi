import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/dashboard/SectionState'
import { SCENARIO_COLUMNS, ScenarioRow, SessionListSkeleton } from '../../components/history/SessionRow'
import practiceTimeStat from '../../components/dashboard/practiceTimeStat'
import StatCards from '../../components/ui/StatCards'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { listSessions } from '../../services/sessions'
import { groupByContext } from '../../utils/sessionNumbers'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'

const PAGE_SIZE = 10
const KINDS = [
  { value: 'all', label: 'Semua jenis' },
  { value: 'independent', label: 'Mandiri' },
  { value: 'class', label: 'Kelas' },
]
// shortcut: API membatasi 100 sesi dan belum punya offset; saringan dan halaman diproses di browser.
const loadSessions = () => listSessions({ limit: 100 })

export default function HistoryPage() {
  const navigate = useNavigate()
  const sessions = useRequest(loadSessions)
  const { data, error, reload } = sessions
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
        action={<Button size="sm" className="min-h-9 mt-1" onClick={() => navigate('/latihan-mandiri')}>Mulai latihan pertama</Button>}
      >
        Sesi latihan akan tercatat di sini.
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
      <Panel round="2xl">
        {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
        <div aria-hidden="true" className={`hidden md:grid ${SCENARIO_COLUMNS} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand`}>
          <span>Latihan</span>
          <span>Terakhir</span>
          <span>Jenis</span>
          <span>Status</span>
        </div>
        <ul key={`${kind}-${currentPage}`} className="flex flex-col gap-1 p-1">
          {visible.map((group, index) => (
            <ScenarioRow
              key={group[0].id}
              sessions={group}
              index={index}
              exact={!isTruncated}
              delay={index * 30}
              onOpen={(id) => navigate(`/evaluasi/${id}`)}
            />
          ))}
        </ul>
      </Panel>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      <PageHeader title="Riwayat">Semua sesi latihan, terbaru di atas.</PageHeader>

      <div data-tour="riwayat-statistik">
        <StatCards
          className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
          stats={[
            { id: 'tercatat', title: 'Sesi tercatat', icon: 'history', subtitle: 'Semua sesi latihan', source: sessions, value: data?.total_sessions },
            { id: 'selesai', title: 'Sesi selesai', icon: 'check_circle', subtitle: 'Sesi yang sudah diakhiri', source: sessions, value: data?.completed_sessions },
            {
              id: 'dievaluasi',
              title: 'Sudah dievaluasi',
              icon: 'insights',
              // API belum menghitung ini: dihitung dari baris yang dimuat (paling banyak 100 sesi terbaru).
              subtitle: isTruncated ? `Dari ${data.items.length} sesi terbaru` : 'Sesi yang punya hasil evaluasi',
              source: sessions,
              value: data?.items.filter((item) => item.evaluation_status === 'completed').length,
            },
            practiceTimeStat(sessions),
          ]}
        />
      </div>

      <div data-tour="riwayat-filter" role="search" className="flex flex-col sm:flex-row sm:items-center gap-2">
        <SearchInput className="sm:flex-1" value={search} onChange={onSearch} placeholder="Cari judul atau nama klien" label="Cari riwayat" />
        <Select aria-label="Jenis latihan" className="!h-11 !rounded-full" value={kind} onChange={(e) => onKind(e.target.value)}>
          {KINDS.map(({ value, label }) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <p aria-live="polite" className="sm:pl-1 min-h-4 text-[11px] text-slate-600">
          {data ? `${matches.length} skenario · ${sessionCount} sesi` : ''}
        </p>
      </div>

      {isTruncated && (
        <p className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-xs">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
          Menampilkan {data.items.length} sesi terbaru dari {data.total}. Sesi yang lebih lama tidak tampil dan tidak ikut dicari.
        </p>
      )}

      <div data-tour="riwayat-daftar">{content}</div>

      {totalPages > 1 && (
        <nav aria-label="Halaman riwayat" className="flex items-center justify-between gap-3">
          <span className="text-xs text-onpage-muted">Halaman {currentPage} dari {totalPages}</span>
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
