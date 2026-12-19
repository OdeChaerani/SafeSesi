import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import Button from '../ui/Button'
import { markAutoTourSeen } from './featureTourSteps'
import { PROGRESS_EVENT, readProgress, routeDone, writeProgress } from './onboardingProgress'
import { getOnboardingConfig } from './onboardingSteps'
import { clamp, computePopoverStyle, SPOTLIGHT_PAD, TOP_SAFE } from './placement'

const PAD = SPOTLIGHT_PAD
const EMPTY_STEP = { done: { type: 'manual' } }
const NO_STEPS = []
const block = 'fixed z-[70]' // penangkap klik transparan; redupnya digambar oleh bayangan sorotan

/**
 * Kotak elemen [data-tour=target], dipantau tiap 250 ms karena halamannya memuat data secara bertahap.
 * Kotak terakhir disimpan walau elemennya hilang, supaya sorotan bergeser dari tempat lama ke tempat baru. found = sedang tampil.
 */
function useTargetRect(target) {
  const [state, setState] = useState({ box: null, found: false, dialog: null })
  const key = [].concat(target ?? []).join(' ') // target boleh berupa daftar: yang disorot adalah gabungan kotaknya
  useEffect(() => {
    if (!key) return undefined
    let scrolled = false
    const measure = () => {
      const found = key.split(' ').flatMap((name) => {
        const els = [...document.querySelectorAll(`[data-tour="${name}"]`)]
        const el = els.find((n) => n.getBoundingClientRect().width > 0) ?? els[0]
        const r = el?.getBoundingClientRect()
        const ok = r && r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
        return ok ? [{ el, r }] : []
      })
      if (found.length === 0) return setState((prev) => (prev.found || prev.dialog ? { ...prev, found: false, dialog: null } : prev))
      const dialog = found[0].el.closest('dialog[open]')
      const rect = {
        top: Math.min(...found.map((f) => f.r.top)),
        left: Math.min(...found.map((f) => f.r.left)),
        right: Math.max(...found.map((f) => f.r.right)),
        bottom: Math.max(...found.map((f) => f.r.bottom)),
      }
      rect.width = rect.right - rect.left
      rect.height = rect.bottom - rect.top
      if (!scrolled && (rect.top < TOP_SAFE + 12 || rect.bottom > window.innerHeight - 24)) {
        scrolled = true
        found[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      const box = { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
      setState((prev) => (prev.found && prev.dialog === dialog && Object.keys(box).every((k) => prev.box[k] === box[k]) ? prev : { box, found: true, dialog }))
    }
    measure()
    const timer = setInterval(measure, 250)
    window.addEventListener('scroll', measure, true) // ikut bergulir tanpa menunggu pemantauan berikutnya
    window.addEventListener('resize', measure)
    window.addEventListener('animationend', measure, true) // ikut ukur ulang segera setelah panel geser selesai animasi
    return () => {
      clearInterval(timer)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
      window.removeEventListener('animationend', measure, true)
    }
  }, [key])
  return { box: state.box, found: Boolean(key) && state.found, dialog: state.dialog }
}

/**
 * Pengenalan bertugas untuk mahasiswa, dosen, dan admin: tiap langkah menyuruh pengguna benar-benar melakukannya (klik, ketik, pindah halaman).
 * Elemen yang disorot tetap bisa diklik; area di luarnya diredupkan dan diblokir selama elemen itu tampil. Bila elemen belum
 * tampil, tidak ada yang diblokir supaya pengguna tidak terjebak.
 */
export default function Onboarding({ user }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const userId = user.id
  const config = getOnboardingConfig(user.role)
  const STEPS = config?.steps ?? NO_STEPS
  const homePaths = config?.homePaths ?? []
  const homeUrl = config?.homeUrl ?? '/'
  const [progress, setProgress] = useState(() => readProgress(userId))
  useEffect(() => {
    const sync = () => setProgress(readProgress(userId))
    window.addEventListener(PROGRESS_EVENT, sync)
    return () => window.removeEventListener(PROGRESS_EVENT, sync)
  }, [userId])

  // Akun yang belum pernah memulai mendapat sambutan di beranda perannya; selanjutnya kartu mengikuti ke halaman mana pun.
  // Ruang simulasi sungguhan dikosongkan: kartu tidak boleh menutupi kotak respons.
  const live = config && (progress.status === 'active' || (progress.status === 'new' && homePaths.includes(pathname)))
  const visible = Boolean(live) && !pathname.startsWith('/simulasi/')
  const index = progress.status === 'new' ? 0 : Math.min(progress.step, Math.max(0, STEPS.length - 1))
  const step = STEPS[index] ?? EMPTY_STEP

  const firedRef = useRef(-1)
  useEffect(() => {
    firedRef.current = -1
  }, [index])
  const markToursSeen = useCallback(() => {
    markAutoTourSeen(userId, 'home') // pengenalan menggantikan panduan otomatis beranda dan ruang simulasi
    if (user.role === 'student') markAutoTourSeen(userId, 'sim')
  }, [userId, user.role])
  const goTo = useCallback(
    (to) => {
      markToursSeen()
      writeProgress(userId, to >= STEPS.length ? { status: 'done', step: STEPS.length } : { status: 'active', step: to })
    },
    [userId, STEPS.length, markToursSeen],
  )
  const next = useCallback(() => {
    if (firedRef.current === index) return // satu langkah hanya maju sekali walau beberapa kejadian datang bersamaan
    firedRef.current = index
    goTo(index + 1)
  }, [index, goTo])
  const { box, found, dialog } = useTargetRect(visible ? step.target : null)
  const avoid = useTargetRect(visible ? (step.avoid ?? null) : null)

  // Mundur satu langkah sekaligus ke halaman tempat langkah itu dikerjakan.
  const backFromRef = useRef(null) // halaman asal saat mundur: syarat 'pindah halaman' langkah sebelumnya belum boleh dianggap selesai di sana
  const goBack = () => {
    const prev = STEPS[index - 1]
    if (step.closeDialogOnBack && dialog?.open) dialog.close()
    backFromRef.current = pathname
    goTo(index - 1)
    if (!prev.at || prev.at(pathname)) return
    const dest = prev.backTo ?? prev.goTo
    if (dest === -1) navigate(-1)
    else if (dest) navigate(dest)
  }
  const stop = () => {
    if (dialog?.open) dialog.close()
    markToursSeen()
    writeProgress(userId, { status: 'skipped', step: index })
    navigate(homeUrl) // keluar dari alur, termasuk dari ruang latihan contoh
  }

  // Syarat selesai langkah yang sedang tampil.
  const done = step.done
  const empty = useTargetRect(visible ? step.empty?.target : null).found // mis. dosen tanpa kelas
  const [clickedAt, setClickedAt] = useState(-1) // langkah 'confirm' yang sudah diklik: tombol Lanjut baru muncul sesudahnya
  const clicked = Boolean(step.confirm) && clickedAt === index
  useEffect(() => {
    if (!visible || done.type === 'manual') return undefined
    if (backFromRef.current !== pathname) backFromRef.current = null
    if (routeDone(done, pathname) && backFromRef.current === null) {
      next()
      return undefined
    }
    const inside = (e) => e.target instanceof Element && e.target.closest(`[data-tour="${done.target}"]`)
    const onClick = (e) => inside(e) && (step.confirm ? setClickedAt(index) : setTimeout(next, 0))
    const onInput = (e) => inside(e) && e.target.value && next()
    const onEvent = () => {
      next()
      if (step.thenGoTo) navigate(step.thenGoTo)
    }
    if (done.type === 'click') document.addEventListener('click', onClick, true)
    const onIntercept = (e) => {
      if (!(e.target instanceof Element) || !e.target.closest(`[data-tour="${step.intercept.target}"]`)) return
      e.preventDefault()
      e.stopPropagation()
      navigate(step.intercept.to)
    }
    if (step.intercept) document.addEventListener('click', onIntercept, true)
    if (done.type === 'input') document.addEventListener('input', onInput, true)
    if (done.type === 'event') window.addEventListener(done.name, onEvent)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('click', onIntercept, true)
      document.removeEventListener('input', onInput, true)
      window.removeEventListener(done.name ?? '', onEvent)
    }
  }, [visible, done, step, index, pathname, next, navigate])
  useEffect(() => {
    const needs = step.needs
    if (!visible || !needs) return undefined
    // Diperiksa berkala, bukan seketika, supaya panel atau halaman yang baru dibuka sempat tampil.
    const timer = setInterval(() => {
      if (needs.path ? needs.path.test(pathname) : document.querySelector(`[data-tour="${needs.target}"]`)) return
      goTo(STEPS.findIndex((s) => s.id === needs.reopenAt))
    }, 500)
    return () => clearInterval(timer)
  }, [visible, step, pathname, STEPS, goTo])
  const [popEl, setPopEl] = useState(null)
  const [popSize, setPopSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!popEl) return undefined
    const measure = () => setPopSize({ width: popEl.offsetWidth, height: popEl.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(popEl)
    return () => observer.disconnect()
  }, [popEl, index])

  if (!visible) return null

  const elsewhere = step.at && !step.at(pathname) // pengguna sedang di halaman lain dari tempat langkah ini dikerjakan
  const blocking = found && !step.modal && !elsewhere
  let place
  let compact = false // keterangan disembunyikan agar kartu pendek saat tidak ada tempat yang bebas
  if (step.modal) place = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
  else if (!blocking) place = { bottom: 24, left: '50%', transform: 'translateX(-50%)' }
  else {
    place = computePopoverStyle(box, popSize)
    if (avoid.found) {
      const a = avoid.box
      const h = popSize.height || 180
      const w = Math.min(352, window.innerWidth - 32)
      if (a.left - 12 - w >= 16) {
        // Ada ruang di kiri kartu yang dihindari: kartu panduan sejajar dengan tombol, di sisi kirinya.
        place = { top: clamp(box.bottom - h, TOP_SAFE, Math.max(TOP_SAFE, window.innerHeight - h - 16)), left: a.left - 12 - w, width: w }
      }
      const top = place.top ?? 0
      const left = place.left ?? 0
      const width = place.width ?? popSize.width
      const overlaps = top < a.bottom && top + h > a.top && left < a.right && left + width > a.left
      if (overlaps) {
        // Taruh di atas kartu yang dihindari; bila tidak muat, pendekkan kartu dan tempel di bawah bilah atas.
        if (a.top - TOP_SAFE - 12 >= h) place = { ...place, top: a.top - 12 - h }
        else {
          compact = true
          place = { top: TOP_SAFE, left: place.left }
        }
      }
    }
  }
  const isManual = done.type === 'manual' || empty
  const skip = () => {
    if (step.closeDialogOnSkip && dialog?.open) dialog.close()
    if (step.skipTo) goTo(STEPS.findIndex((s) => s.id === step.skipTo))
    else next()
  }
  const total = STEPS.length - 2 // sambutan dan penutup tidak dihitung sebagai langkah

  const overlay = (
    // ss-app: agar mode gelap berlaku di luar kerangka halaman; latarnya dibuat transparan.
    <div className="ss-app !bg-transparent">
      {step.modal && <div className="fixed inset-0 z-[70] bg-ink/60" aria-hidden="true" />}
      {box && !step.modal && (
        <>
          {/* Sorotan tetap ada antar langkah (hanya pudar bila elemennya tidak tampil), jadi bergeser halus seperti Panduan Fitur. */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[70] rounded-2xl border-2 border-brand transition-all duration-200"
            style={{
              top: box.top - PAD,
              left: box.left - PAD,
              width: box.width + PAD * 2,
              height: box.height + PAD * 2,
              opacity: blocking ? 1 : 0,
              boxShadow: blocking ? '0 0 0 9999px rgba(20, 18, 31, 0.58)' : '0 0 0 0 rgba(20, 18, 31, 0)',
            }}
          />
          {blocking && (
            <>
              <div aria-hidden="true" className={block} style={{ top: 0, left: 0, right: 0, height: Math.max(0, box.top - PAD) }} />
              <div aria-hidden="true" className={block} style={{ top: box.top - PAD, left: 0, width: Math.max(0, box.left - PAD), height: box.height + PAD * 2 }} />
              <div aria-hidden="true" className={block} style={{ top: box.top - PAD, left: box.right + PAD, right: 0, height: box.height + PAD * 2 }} />
              <div aria-hidden="true" className={block} style={{ top: box.bottom + PAD, left: 0, right: 0, bottom: 0 }} />
              {/* readOnly: hanya untuk dilihat, supaya tombol simpan/keluarkan di dalam sorotan tidak tertekan */}
              {step.readOnly && <div aria-hidden="true" className={block} style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }} />}
            </>
          )}
        </>
      )}

      <div
        ref={setPopEl}
        role="dialog"
        aria-label="Pengenalan SafeSesi"
        className="ss-fade-in fixed z-[75] w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-white border border-slate-200 shadow-2xl p-4"
        style={place}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-brand-soft text-brand text-[11px] font-bold px-2.5 py-0.5">
            {step.modal ? 'Pengenalan' : `Pengenalan · ${index} / ${total}`}
          </span>
          {!step.modal && (
            <button type="button" onClick={stop} className="text-xs font-semibold text-slate-500 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer">
              Hentikan
            </button>
          )}
        </div>

        <h2 className="mt-2.5 text-sm font-bold font-display text-ink">{step.title}</h2>
        {step.task && !elsewhere && !empty && (
          <p className="mt-1.5 rounded-lg bg-brand-faint px-2.5 py-1.5 text-xs font-bold text-brand">
            <span className="material-symbols-outlined !text-[14px] align-[-2px] mr-1" aria-hidden="true">ads_click</span>
            {step.task}
          </p>
        )}
        {step.say && !elsewhere && <p className="mt-2 text-sm font-bold leading-relaxed text-ink">“{step.say}”</p>}
        {step.description && !compact && <p className="mt-1.5 whitespace-pre-line text-xs text-slate-600 leading-relaxed">{empty ? step.empty.text : step.description}</p>}
        {elsewhere && <p className="mt-1.5 text-xs font-semibold text-amber-800">Langkah ini dikerjakan di halaman lain.</p>}

        <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
          <div className="mr-auto flex items-center gap-1">
            {index >= 2 && !step.noBack && (
              <button type="button" onClick={goBack} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer">
                <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">arrow_back</span>
                Kembali
              </button>
            )}
            {step.modal && index === 0 && (
              <button type="button" onClick={stop} className="text-xs font-semibold text-slate-500 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer">
                Lewati
              </button>
            )}
            {!step.modal && !isManual && !clicked && !elsewhere && (
              <button type="button" onClick={skip} className="text-xs font-semibold text-slate-500 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer">
                Lewati langkah
              </button>
            )}
          </div>
          {elsewhere && (
            <Button size="sm" variant="secondary" icon="arrow_back" onClick={() => navigate(step.goTo)}>
              Ke halaman ini
            </Button>
          )}
          {!elsewhere && (isManual || clicked) && (
            <Button size="sm" variant="secondary" iconRight={index === STEPS.length - 1 ? 'check' : 'chevron_right'} onClick={() => {
              if (empty) skip()
              else next()
              if (index === STEPS.length - 1) navigate(homeUrl)
            }}>
              {step.startLabel ?? step.nextLabel ?? 'Lanjut'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
  // Saat sasaran berada di dalam <dialog> modal (top layer), kartu ikut di-portal agar tetap tampil & bisa diklik.
  return dialog ? createPortal(overlay, dialog) : overlay
}
