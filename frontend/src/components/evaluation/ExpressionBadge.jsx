import { LABEL_OF } from '../../services/face/labels'
import { EXPRESSION_COLOR, EXPRESSION_ICON, capitalize } from '../../utils/observationView'
import Tooltip from '../ui/Tooltip'

/**
 * Ikon ekspresi + nama ekspresinya ("Senang"). tone 'light' untuk latar terang (ikon di lingkaran berwarna ekspresi),
 * 'dark' untuk di dalam balon ungu transkrip (ikon putih). iconOnly: ikon saja (namanya ada di kalimat di sebelahnya). Perkiraan tampilan wajah, bukan emosi yang dirasakan.
 */
export default function ExpressionBadge({ expression, tone = 'light', iconOnly = false }) {
  const label = capitalize(LABEL_OF[expression])
  return (
    <Tooltip text="Perkiraan tampilan wajah saat giliran ini, bukan emosi yang dirasakan." ><span className="inline-flex items-center gap-1.5 font-semibold">
      {tone === 'light' ? (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: `${EXPRESSION_COLOR[expression]}33` }}>
          <span className="material-symbols-outlined !text-[18px] text-ink" aria-hidden="true">{EXPRESSION_ICON[expression]}</span>
        </span>
      ) : (
        <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">{EXPRESSION_ICON[expression]}</span>
      )}
      {iconOnly ? <span className="sr-only">Ekspresi wajah: {label}</span> : (
        <span>
          <span className="sr-only">Ekspresi wajah: </span>
          {label}
        </span>
      )}
    </span></Tooltip>
  )
}
