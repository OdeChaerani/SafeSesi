import { useState } from 'react'
import { EmptyState, ErrorState, LoadingText } from '../../components/dashboard/SectionState'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import ScenarioCardBase from '../../components/ui/ScenarioCardBase'
import { useRequest } from '../../hooks/useRequest'
import { listOwnScenarios } from '../../services/lecturer'
import SearchInput from '../../components/ui/SearchInput'
import PageHeader from '../../components/ui/PageHeader'

export default function LecturerScenariosPage() {
  const { data, error, reload } = useRequest(listOwnScenarios)
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const shown = (data ?? []).filter((s) => !needle || `${s.title} ${s.client_name ?? ''}`.toLowerCase().includes(needle))
  const createButton = <Button to="/dosen/skenario/baru" icon="add" size="sm" className="min-h-9">Buat skenario</Button>

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <div data-tour="dosen-skenario-header">
        <PageHeader title="Skenario" action={createButton}>Skenario buatan sendiri untuk latihan kelas.</PageHeader>
      </div>

      {data === undefined ? (
        error ? (
          <ErrorState message={`Skenario belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <LoadingText>Memuat skenario...</LoadingText>
        )
      ) : data.length === 0 ? (
        <EmptyState icon="description" title="Belum ada skenario" action={createButton}>
          Skenario buatan sendiri akan tampil di sini.
        </EmptyState>
      ) : (
        <div data-tour="dosen-skenario-daftar" className="flex flex-col gap-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Cari judul atau nama klien" label="Cari skenario" />
          {shown.length === 0 && <p className="text-sm text-onpage-muted">Tidak ada skenario yang cocok.</p>}
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {shown.map((s, index) => (
              <ScenarioCardBase
                key={s.id}
                scenario={s}
                titleId={`skenario-${s.id}`}
                index={index}
                badge={
                  <span className="flex flex-wrap gap-1.5">
                    {s.visibility === 'catalog'
                      ? <Badge variant="success" icon="public">Katalog</Badge>
                      : <Badge icon="school">Kelas</Badge>}
                    <Badge icon="groups">{s.class_count ? `Dipakai ${s.class_count} kelas` : 'Belum dipakai kelas'}</Badge>
                  </span>
                }
                action={
                  <Button to={`/dosen/skenario/${s.id}`} size="sm" iconRight="edit" className="w-full min-h-9" aria-describedby={`skenario-${s.id}`}>
                    Ubah
                  </Button>
                }
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
