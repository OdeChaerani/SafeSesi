import { formatClock } from '../../utils/format'
import { codeFullName } from '../../utils/mitiCodes'
import { voiceSentence } from '../../utils/observationView'
import Card from './Card'
import ExpressionBadge from './ExpressionBadge'
import { TurnChips } from './Evidence'
import { LABEL_OF } from '../../services/face/labels'

/** Kode MITI unik pada satu giliran dari hasil evaluasi ([] bila evaluasi belum ada). */
const codesOf = (evaluation, turnNo) => [...new Set((evaluation?.codes_by_turn ?? []).find((t) => t.turn_no === turnNo)?.codes.map((u) => u.code) ?? [])]

/**
 * "Momen yang menonjol": giliran konselor yang suara atau ekspresinya menonjol dibanding pola dirinya sendiri,
 * ditulis sebagai kalimat deskriptif seperti ilustrasi BRD dan Rubrik 2.6. Bukan penilaian benar atau salah.
 */
export default function StandoutMoments({ items, evaluation }) {
  if (items.length === 0) return null
  return (
    <Card title="Momen yang menonjol" subtitle="Dibanding rata-rata sesi" icon="flag" tone="bg-cream">
      <ul className="flex flex-col gap-2.5">
        {items.map(({ turn, voice, expression, differs, dominant }, index) => {
          const codes = codesOf(evaluation, turn.turn_no)
          const voiceText = voice ? voiceSentence(voice) : null
                    return (
            <li key={turn.turn_no} style={{ animationDelay: `${index * 70}ms` }} className="ss-fade-up ss-lift flex flex-col gap-2 rounded-xl bg-surface-container-low p-3">
              <div className="flex flex-wrap items-center gap-2">
                <TurnChips turnNos={[turn.turn_no]} />
                <span className="text-[11px] tabular-nums text-slate-600">{formatClock(turn.start_ms ?? 0)}</span>
                {codes.map((c) => (
                  <span key={c} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-brand">{codeFullName(c)}</span>
                ))}
              </div>
              {voiceText && <p className="text-sm text-ink">{voiceText}</p>}
              {expression && (
                <p className="flex items-start gap-2 text-sm text-ink">
                  <ExpressionBadge expression={expression} iconOnly />
                  <span className="pt-0.5">
                    Ekspresi konselor tampak <b>{LABEL_OF[expression]}</b> pada giliran ini
                    {differs && <>, berbeda dari ekspresi yang paling sering di sesi ini (<b>{LABEL_OF[dominant]}</b>)</>}.
                  </span>
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
