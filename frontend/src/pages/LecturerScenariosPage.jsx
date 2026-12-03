import { useState } from 'react'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import DashboardLayout from '../components/layout/DashboardLayout'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import ScenarioCardBase from '../components/ui/ScenarioCardBase'
import { useRequest } from '../hooks/useRequest'
import { listOwnScenarios } from '../services/lecturer'

export default function LecturerScenariosPage({ user, onLogout }) {
  const { data, error, reload } = useRequest(listOwnScenarios)
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const shown = (data ?? []).filter((s) => !needle || `${s.title} ${s.client_name ?? ''}`.toLowerCase().includes(needle))
  const createButton = <Button to="/dosen/skenario/baru" icon="add" size="sm" className="min-h-9">Buat skenario</Button>

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="text-white">
            <h1 className="text-xl font-bold font-display">Skenario</h1>
            <p className="text-xs text-[#e6deff]">Skenario yang kamu buat.</p>
          </div>
          {createButton}
        </div>

        {data === undefined ? (
          error ? (
            <ErrorState message={`Skenario belum bisa dimuat. ${error.message}`} onRetry={reload} />
          ) : (
            <p role="status" className="text-sm text-[#e6deff]">Memuat skenario...</p>
          )
        ) : data.length === 0 ? (
          <EmptyState icon="description" title="Belum ada skenario" action={createButton}>
            Skenario buatanmu akan tampil di sini.
          </EmptyState>
        ) : (
          <>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={100}
              placeholder="Cari judul atau nama klien"
              aria-label="Cari skenario"
              className="w-full sm:max-w-sm h-9 px-3 bg-white text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40"
            />
            {shown.length === 0 && <p className="text-sm text-[#e6deff]">Tidak ada skenario yang cocok.</p>}
            <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {shown.map((s, index) => (
                <ScenarioCardBase
                  key={s.id}
                  scenario={s}
                  titleId={`skenario-${s.id}`}
                  index={index}
                  badge={
                    s.visibility === 'catalog'
                      ? <Badge variant="success" icon="public">Katalog</Badge>
                      : <Badge icon="school">Kelas</Badge>
                  }
                  action={
                    <Button to={`/dosen/skenario/${s.id}`} size="sm" iconRight="edit" className="w-full min-h-9" aria-describedby={`skenario-${s.id}`}>
                      Ubah
                    </Button>
                  }
                >
                  <p className="text-[11px] text-slate-600">{s.class_count ? `Dipakai ${s.class_count} kelas` : 'Belum dipakai kelas'}</p>
                </ScenarioCardBase>
              ))}
            </ul>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
