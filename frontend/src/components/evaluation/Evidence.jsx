import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { exchangeAt, splitTurnRefs, transcriptNotes } from '../../utils/evaluationView'
import { MINA_CODES, codeFullName } from '../../utils/mitiCodes'
import { labelFor } from '../../utils/turnLabels'
import TurnMeta from '../session/TurnMeta'
import { EvidenceContext } from './evidenceContext'

const CHIP_LIMIT = 6
const WIDTH = 352
const focusRing = 'focus-visible:ring-2 focus-visible:ring-[#f5b51b] outline-none'

// Posisi di dekat chip asal, di sisi (bawah/atas) yang ruangnya lebih lega. Layar sempit: lembar bawah (CSS).
function placeNear(anchor) {
  if (!window.matchMedia('(min-width: 640px)').matches) return undefined
  const rect = anchor.getBoundingClientRect()
  const left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - WIDTH - 8))
  const below = window.innerHeight - rect.bottom
  return below >= rect.top
    ? { left, top: rect.bottom + 6, bottom: 'auto', maxHeight: below - 14 }
    : { left, top: 'auto', bottom: window.innerHeight - rect.top + 6, maxHeight: rect.top - 14 }
}

// Gelembung chat seperti di Transkrip: kamu di kanan, klien di kiri.
function Bubble({ turn, labels, name, codes = [] }) {
  if (!turn) return null
  const mine = turn.speaker === 'counselor'
  return (
    <div className={`flex flex-col gap-1 max-w-[88%] ${mine ? 'self-end items-end' : 'self-start items-start'}`}>
      <TurnMeta turn={turn} label={labelFor(labels, turn.turn_no)} name={name} />
      <div
        className={`rounded-2xl px-3.5 py-2 flex flex-col gap-1.5 ${
          mine ? 'bg-[#5b5480] text-white rounded-tr-sm' : 'bg-[#ede9fe] text-[#1e1a34] rounded-tl-sm'
        }`}
      >
        <p className="text-xs leading-relaxed break-words line-clamp-5">{turn.content}</p>
        {codes.length > 0 && (
          <ul aria-label="Kode MITI" className="flex flex-wrap justify-end gap-1">
            {codes.map((u) => (
              <li
                key={u.unit_no}
                className={`text-[11px] font-semibold rounded-md px-2 py-0.5 ${MINA_CODES.includes(u.code) ? 'bg-rose-100 text-rose-800' : 'bg-white/15 text-white'}`}
              >
                {codeFullName(u.code)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function EvidenceDialog({ view, turns, labels, evaluation, clientName, onStep, onClose, onOpenTranscript }) {
  const ref = useRef(null)
  // showModal: Esc, jebakan fokus, dan lapisan teratas ditangani browser.
  useLayoutEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])

  const { group, index, style } = view
  const turnNo = group[index]
  const { counselor, client } = exchangeAt(turns, turnNo)
  // Hanya kode yang dihitung.
  const codes = evaluation?.codes_by_turn?.find((t) => t.turn_no === counselor?.turn_no)?.codes ?? []
  const head = transcriptNotes(evaluation).volleyHead[counselor?.turn_no]
  const label = labelFor(labels, turnNo)
  const step = `w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#352f55] cursor-pointer hover:bg-slate-100 disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent ${focusRing}`

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Klik pada lapisan di luar isi mengenai elemen dialog itu sendiri.
      onClick={(e) => e.target === e.currentTarget && ref.current.close()}
      aria-label={`Bukti giliran ${label}`}
      style={style}
      className="fixed m-0 p-0 right-auto w-[22rem] overflow-y-auto rounded-xl border border-slate-200 bg-white text-left shadow-2xl backdrop:bg-transparent max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-full max-sm:max-h-[80vh] max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:backdrop:bg-black/40"
    >
      {/* Judul dan tombol tutup menempel di atas saat isi digulir. */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 pb-1.5 pt-2.5">
        <p className="text-sm font-bold text-[#1e1a34]">Giliran {label}</p>
        <button type="button" aria-label="Tutup" onClick={() => ref.current.close()} className={step}>
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">close</span>
        </button>
      </div>
      <div className="flex flex-col gap-2 p-3 pt-2">
        {head != null && <p className="text-[11px] text-slate-600">Bagian dari volley giliran {labelFor(labels, head)}; kodenya dihitung di sana.</p>}
        <Bubble turn={counselor} labels={labels} name="Kamu" codes={codes} />
        <Bubble turn={client} labels={labels} name={clientName} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {group.length > 1 ? (
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Bukti sebelumnya" disabled={index === 0} onClick={() => onStep(index - 1)} className={step}>
                <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">chevron_left</span>
              </button>
              <span aria-live="polite" className="text-[11px] font-semibold text-slate-700">{index + 1}/{group.length}</span>
              <button type="button" aria-label="Bukti berikutnya" disabled={index === group.length - 1} onClick={() => onStep(index + 1)} className={step}>
                <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">chevron_right</span>
              </button>
            </div>
          ) : <span />}
          <button
            type="button"
            onClick={() => onOpenTranscript(turnNo)}
            className={`min-h-9 inline-flex items-center gap-0.5 rounded-lg px-2 text-xs font-bold text-[#352f55] cursor-pointer hover:underline ${focusRing}`}
          >
            Buka di transkrip
            <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">north_east</span>
          </button>
        </div>
      </div>
    </dialog>
  )
}

/**
 * Satu popover bukti untuk seluruh halaman. Teks giliran diambil dari transkrip yang sudah dimuat.
 * onOpenTranscript(turnNo, anchor): anchor = chip asal, agar fokus bisa dikembalikan.
 */
export function EvidenceProvider({ turns, labels, evaluation, clientName, onOpenTranscript, children }) {
  const [view, setView] = useState(null) // { group, index, anchor, style }
  const open = (group, turnNo, anchor) => setView({ group, index: group.indexOf(turnNo), anchor, style: placeNear(anchor) })
  const close = () => {
    view?.anchor.focus({ preventScroll: true })
    setView(null)
  }
  return (
    <EvidenceContext.Provider value={{ labels, open }}>
      {children}
      {view && (
        <EvidenceDialog
          view={view}
          turns={turns}
          labels={labels}
          evaluation={evaluation}
          clientName={clientName}
          onStep={(index) => setView((v) => ({ ...v, index }))}
          onClose={close}
          onOpenTranscript={(turnNo) => {
            setView(null)
            onOpenTranscript(turnNo, view.anchor)
          }}
        />
      )}
    </EvidenceContext.Provider>
  )
}

/** Chip giliran. group = giliran sekelompok yang bisa dijelajahi di popover (default: turnNos). */
export function TurnChips({ turnNos, group }) {
  const { labels, open } = useContext(EvidenceContext)
  const [all, setAll] = useState(false)
  const known = (list) => [...new Set(list)].filter((n) => labels[n])
  const unique = known(turnNos)
  const members = known(group ?? turnNos)
  const shown = all ? unique : unique.slice(0, CHIP_LIMIT)
  const chip = `min-h-6 inline-flex items-center rounded-md border border-[#352f55]/25 bg-white px-1.5 text-[11px] font-bold not-italic text-[#352f55] cursor-pointer hover:bg-[#ede9fe] ${focusRing}`
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-baseline">
      {shown.map((n) => (
        <button
          key={n}
          type="button"
          aria-haspopup="dialog"
          aria-label={`Buka giliran ${labels[n]} di transkrip`}
          onClick={(e) => open(members, n, e.currentTarget)}
          className={chip}
        >
          {labels[n]}
        </button>
      ))}
      {unique.length > shown.length && (
        <button type="button" aria-label={`Tampilkan ${unique.length - shown.length} giliran lagi`} onClick={() => setAll(true)} className={chip}>
          +{unique.length - shown.length}
        </button>
      )}
    </span>
  )
}

/** Teks dari evaluator dengan rujukan giliran ([T7] lama atau [K04]) diganti chip. */
export function TurnText({ text }) {
  const { labels } = useContext(EvidenceContext)
  const parts = splitTurnRefs(text ?? '', labels)
  const group = parts.filter((_, i) => i % 2).flat()
  return parts.map((part, i) => (i % 2 ? <TurnChips key={i} turnNos={part} group={group} /> : part))
}
