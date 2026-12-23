import { useCallback, useState } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getClassRecap } from '../../services/lecturer'
import { downloadFile, printTable, toCsv, toXlsx } from '../../utils/exportTable'
import { buildRecapTable } from '../../utils/recapTable'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import Modal from '../ui/Modal'

const FORMATS = [
  { id: 'xlsx', icon: 'table_view', title: 'Excel (.xlsx)', action: 'Unduh Excel', note: 'Dibuka di Excel atau Google Sheets.' },
  { id: 'csv', icon: 'csv', title: 'CSV', action: 'Unduh CSV', note: 'Teks berpemisah titik koma, untuk diolah di aplikasi lain.' },
  { id: 'pdf', icon: 'picture_as_pdf', title: 'PDF', action: 'Unduh PDF', note: 'Dialog cetak terbuka; pilih "Simpan sebagai PDF".' },
]

/** Unduh rekap nilai satu kelas, atau satu latihan bila scenarioId diisi. Hanya nilai (bukan statistik MITI). */
export default function RecapDialog({ classId, scenarioId = null, onClose }) {
  const { addToast } = useToasts()
  const load = useCallback(() => getClassRecap(classId), [classId])
  const { data, error, reload } = useRequest(load)
  const [detail, setDetail] = useState(false)
  const [format, setFormat] = useState('xlsx')
  const hasSeveralReviewers = (data?.reviewers.length ?? 0) > 1

  const download = () => {
    const table = buildRecapTable(data, { detail: detail && hasSeveralReviewers, scenarioId })
    if (format === 'xlsx') downloadFile(toXlsx(table, table), `${table.filename}.xlsx`)
    else if (format === 'csv') downloadFile(toCsv(table), `${table.filename}.csv`)
    else printTable(table, table)
    addToast('success', format === 'pdf' ? 'Dialog cetak dibuka.' : 'Rekap diunduh.')
    onClose()
  }

  return (
    <Modal labelledBy="recap-dialog-title" onClose={onClose} closeOnBackdrop className="w-[min(28rem,calc(100vw-2rem))]">
      <div className="flex items-center justify-between gap-3 bg-brand-line py-2 pl-5 pr-3">
        <h2 id="recap-dialog-title" className="text-base font-bold font-display text-ink">Unduh rekap nilai</h2>
        <CloseButton label="Batal" onClick={onClose} />
      </div>
      <div className="flex flex-col gap-3 p-5">
        {data === undefined ? (
          error ? (
            <p role="alert" className="text-sm text-rose-700">
              Rekap belum bisa dimuat. {error.message}{' '}
              <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">Coba lagi</button>
            </p>
          ) : (
            <p role="status" className="text-sm text-slate-600">Memuat nilai…</p>
          )
        ) : (
          <>
            {hasSeveralReviewers && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-xs font-bold text-ink">Isi nilai</legend>
                {[[false, 'Rata-rata saja'], [true, 'Rata-rata dan nilai tiap dosen']].map(([value, label]) => (
                  <label key={label} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                    <input type="radio" name="recap-detail" className="accent-brand w-4 h-4" checked={detail === value} onChange={() => setDetail(value)} />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            <div role="radiogroup" aria-label="Format berkas" className="flex flex-col gap-2">
              {FORMATS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={format === option.id}
                  onClick={() => setFormat(option.id)}
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left cursor-pointer focus-visible:ring-2 focus-visible:ring-brand outline-none ${format === option.id ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-slate-200 hover:bg-brand-soft'}`}
                >
                  <span className="material-symbols-outlined text-brand !text-[24px]" aria-hidden="true">{option.icon}</span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-bold text-ink">{option.title}</span>
                    <span className="text-xs leading-relaxed text-slate-600">{option.note}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-snug text-slate-600">Berisi nama, NPM, dan nilai. Latihan yang belum dinilai dikosongkan.</p>
            <Button icon="download" className="w-full min-h-11" onClick={download}>{FORMATS.find((f) => f.id === format).action}</Button>
          </>
        )}
      </div>
    </Modal>
  )
}
