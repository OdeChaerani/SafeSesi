import { useCallback, useContext, useEffect, useState } from 'react'
import TurnMeta from './TurnMeta'
import { TurnText } from './Evidence'
import Card from './Card'
import { EmptyState } from '../ui/SectionState'
import ExpressionBadge from './ExpressionBadge'
import { useRequest } from '../../hooks/useRequest'
import { expressionByTurn, voiceByTurn } from '../../utils/observationView'
import { getObservations } from '../../services/sessions'
import { labelFor } from '../../utils/turnLabels'
import { MINA_CODES, MITI_CODES, codeFullName, codeLabel } from '../../utils/mitiCodes'
import { transcriptNotes } from '../../utils/evaluationView'
import { TurnLabels } from '../../utils/evaluationShared'
import { Term, Reason } from './Bits'
import { usePrinting } from '../../context/printContext'
import Tooltip from '../ui/Tooltip'

// Hanya isi percakapan dan kode MITI. Kondisi klien dan informasi tersembunyi tidak pernah dikirim ke mahasiswa.
export function TranscriptTab({ sessionId, evaluation, turns, clientName, focusTurn, onOpenTurn }) {
  const labels = useContext(TurnLabels)
  const printing = usePrinting() // PDF: gelembung terang, tanpa chip suara/wajah dan tanpa alasan
  // Ekspresi wajah dan suara per giliran konselor; bila pengamatan tidak bisa dimuat, transkrip tetap tampil tanpa keduanya.
  const loadObserved = useCallback(
    () => getObservations(sessionId).then((o) => ({ face: expressionByTurn(o.face), voice: voiceByTurn(o.vocal) })).catch(() => ({ face: {}, voice: {} })),
    [sessionId],
  )
  const { data: observed } = useRequest(loadObserved)
  const [showCodes, setShowCodes] = useState(true)
  useEffect(() => {
    if (focusTurn) document.getElementById(`giliran-${focusTurn}`)?.scrollIntoView({ block: 'center' })
  }, [focusTurn])
  const codesByTurn = Object.fromEntries((evaluation?.codes_by_turn ?? []).map((t) => [t.turn_no, t.codes]))
  const notes = transcriptNotes(evaluation)
  if (turns.length === 0) {
    return (
      <Card>
        <EmptyState plain titleAs="h3" icon="speaker_notes_off" title="Tanpa percakapan">Belum ada giliran yang tersimpan pada sesi ini.</EmptyState>
      </Card>
    )
  }
  return (
    <Card
      title={`Transkrip percakapan · ${turns.length} giliran`}
      icon="forum"
      action={
        evaluation && !printing && (
          <label className="min-h-8 flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
            Tampilkan kode MITI
            <input type="checkbox" role="switch" checked={showCodes} onChange={(e) => setShowCodes(e.target.checked)} className="peer sr-only" />
            <span
              aria-hidden="true"
              className="relative w-9 h-5 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"
            />
          </label>
        )
      }
    >
      <ol className="flex flex-col gap-4">
        {turns.map((t, idx) => {
          const mine = t.speaker === 'counselor'
          const codes = codesByTurn[t.turn_no] || []
          const uncounted = notes.uncounted[t.turn_no] || []
          const head = notes.volleyHead[t.turn_no]
          const alternatives = notes.alternatives[t.turn_no] ?? []
          const face = observed?.face[t.turn_no]
          const voice = observed?.voice[t.turn_no]
          return (
            <li
              key={t.turn_no}
              id={`giliran-${t.turn_no}`}
              style={{ animationDelay: focusTurn ? '0ms' : `${Math.min(idx * 40, 600)}ms` }}
              className={`${focusTurn === t.turn_no ? 'ss-flash rounded-xl' : 'ss-fade-up'} break-inside-avoid flex flex-col gap-1 ${printing ? 'max-w-[96%]' : 'max-w-[85%] md:max-w-[70%]'} ${mine ? 'self-end items-end' : 'self-start items-start'}`}
            >
              <TurnMeta turn={t} label={labelFor(labels, t.turn_no)} name={mine ? 'Konselor' : clientName} />
              <div
                className={`rounded-2xl px-4 py-2.5 flex flex-col gap-2 ${
                  mine ? (printing ? 'border border-slate-300 bg-white text-ink rounded-tr-sm' : 'bg-brand-muted text-white rounded-tr-sm') : 'bg-brand-soft text-ink rounded-tl-sm'
                }`}
              >
                <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{t.content}</p>
                {mine && ((showCodes && (codes.length > 0 || uncounted.length > 0)) || (!printing && (face || voice))) && (
                  <hr className={`border-0 border-t ${printing ? 'border-slate-200' : 'border-white/25'}`} />
                )}
                {mine && showCodes && (codes.length > 0 || uncounted.length > 0) && (
                  <ul aria-label="Kode MITI" className="flex flex-wrap justify-end gap-1.5">
                    {codes.map((u) => (
                      <li
                        key={u.unit_no}
                        className={`text-[11px] font-semibold rounded-md px-2 py-0.5 ${MINA_CODES.includes(u.code) ? 'bg-rose-100 text-rose-800' : printing ? 'bg-brand-soft text-brand' : 'bg-white/15 text-white'}`}
                      >
                        <Term meaning={MITI_CODES[u.code].info}>{codeFullName(u.code)}</Term>
                      </li>
                    ))}
                    {uncounted.map((u) => (
                      <li key={`x${u.unit_no}`} className={`text-[11px] rounded-md px-2 py-0.5 border border-dashed ${printing ? 'border-slate-400 text-slate-600' : 'border-white/40 text-white/80'}`}>
                        <Term meaning={u.note}><s>{codeLabel(u.code)}</s> · tidak dihitung</Term>
                      </li>
                    ))}
                  </ul>
                )}
                {mine && !printing && (face || voice) && (
                  <ul aria-label="Pengamatan suara dan wajah" className="flex flex-wrap justify-end gap-1.5">
                    {face && (
                      <li className="text-[11px] rounded-md px-2 py-0.5 bg-white/15 text-white">
                        <ExpressionBadge expression={face.expression} tone="dark" />
                      </li>
                    )}
                    {voice?.map((v) => (
                      <li key={v.key}>
                        <Tooltip text={v.full} focusable={false} decorative className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-md px-2 py-0.5 bg-white/15 text-white">
                          <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">{v.icon}</span>
                          <span className="sr-only">{v.label}: </span>
                          {v.text}
                        </Tooltip>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {mine && showCodes && evaluation && (codes.length > 0 || uncounted.length > 0 ? (
                <Reason end>
                  <ul className="flex flex-col gap-1.5">
                    {codes.map((u) => (
                      <li key={u.unit_no}>
                        <b>{codeLabel(u.code)}</b> · <i>“{u.excerpt}”</i> — <TurnText text={u.reason} />
                        {u.uncertainty_note && <span className="block text-amber-800">Catatan: {u.uncertainty_note}</span>}
                      </li>
                    ))}
                    {uncounted.map((u) => (
                      <li key={`x${u.unit_no}`} className="text-slate-600">
                        <b><s>{codeLabel(u.code)}</s> tidak dihitung</b> · <i>“{u.excerpt}”</i> — {u.note}
                      </li>
                    ))}
                  </ul>
                </Reason>
              ) : head == null && (
                <span className="text-[11px] text-slate-600">Tidak diberi kode</span>
              ))}
              {mine && showCodes && evaluation && head != null && (
                <span className="text-[11px] text-slate-600">
                  Bagian dari volley giliran{' '}
                  <button type="button" onClick={() => onOpenTurn(head)} className="font-semibold text-brand underline hover:no-underline cursor-pointer">
                    {labelFor(labels, head)}
                  </button>
                  ; kode volley ini dihitung di sana.
                </span>
              )}
              {mine && alternatives.length > 0 && (
                <Reason end label="Contoh respons lain">
                  <ul className="flex flex-col gap-2">
                    {alternatives.map((f, i) => (
                      <li key={i} className="rounded-lg border border-accent/50 bg-amber-50 p-3 text-left">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Bisa dicoba</span>
                        <p className="mt-1 text-sm font-semibold text-ink">“{f.content}”</p>
                        {f.explanation && <p className="mt-1.5"><TurnText text={f.explanation} /></p>}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] text-slate-600">Contoh untuk belajar, bukan satu-satunya jawaban benar.</p>
                </Reason>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

// --- Tab Proses MI dan Suara & wajah (h, i) -----------------------------------------------------------------
