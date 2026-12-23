import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useOutsidePointerDown } from '../../hooks/useOutsidePointerDown'
import { menuClass, menuItemClass, menuTone } from '../ui/menuClass'
import Button from '../ui/Button'
import { isOnboardingPending, writeProgress } from './onboardingProgress'
import { getOnboardingConfig } from './onboardingSteps'
import { getRoleHome } from '../../routes/roleHome'
import { computePopoverStyle, SPOTLIGHT_PAD, TOP_SAFE } from './placement'
import {
  consumeAutoTourEligibility,
  getTourForPath,
  isHomeTourPath,
  isSimTourPath,
  markAutoTourSeen,
} from './featureTourSteps'

function isVisibleElement(el) {
  if (!el) return false
  const rect = el.getBoundingClientRect()
  const style = window.getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
}

// target boleh berupa daftar: yang disorot adalah gabungan kotak elemen-elemennya yang tampil.
function targetElements(step) {
  return [].concat(step.target).map((name) => document.querySelector(`[data-tour="${name}"]`)).filter(isVisibleElement)
}

function unionRect(els) {
  const rects = els.map((el) => el.getBoundingClientRect())
  const top = Math.min(...rects.map((r) => r.top))
  const left = Math.min(...rects.map((r) => r.left))
  const bottom = Math.max(...rects.map((r) => r.bottom))
  const right = Math.max(...rects.map((r) => r.right))
  return { top, left, bottom, right, width: right - left, height: bottom - top }
}

function measureSteps(tour) {
  if (!tour) return []
  return tour.steps.filter((step) => targetElements(step).length > 0)
}

function FeatureGuideInner({ tour, userId, userRole, pathname, params }) {
  const [isOpen, setIsOpen] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [steps, setSteps] = useState([])
  const [rect, setRect] = useState(null)
  const [popSize, setPopSize] = useState({ width: 0, height: 0 })
  const [popoverEl, setPopoverEl] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)
  const navigate = useNavigate()
  const hasOnboarding = Boolean(getOnboardingConfig(userRole))
  useOutsidePointerDown(menuOpen, [menuRef], () => setMenuOpen(false))

  const close = useCallback(() => {
    setIsOpen(false)
    setStepIndex(0)
    setRect(null)
  }, [])

  // Jalankan otomatis satu kali di halaman beranda saat akun baru aktivasi atau pertama kali masuk.
  useEffect(() => {
    const kind = isHomeTourPath(pathname, userRole) ? 'home' : isSimTourPath(pathname) ? 'sim' : null
    if (!kind || isOnboardingPending(userId, userRole)) return undefined // pengenalan bertugas berjalan lebih dulu
    if (!consumeAutoTourEligibility(userId, kind)) return undefined

    const timer = setTimeout(() => {
      const available = measureSteps(tour)
      if (available.length === 0) return
      markAutoTourSeen(userId, kind)
      setSteps(available)
      setStepIndex(0)
      setIsOpen(true)
    }, 450)

    return () => clearTimeout(timer)
  }, [pathname, userId, userRole, tour])

  const currentStep = isOpen ? steps[stepIndex] : null

  const syncStepTarget = useCallback((step, shouldScroll = false) => {
    if (!step) {
      setRect(null)
      return
    }
    const els = targetElements(step)
    if (els.length === 0) {
      setRect(null)
      return
    }
    const box = unionRect(els)
    if (shouldScroll && (box.top < TOP_SAFE + 12 || box.bottom > window.innerHeight - 24)) {
      els[0].scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    setRect(box)
  }, [])

  // Ikuti perubahan ukuran layar dan scroll selama tur aktif.
  useEffect(() => {
    if (!isOpen || !currentStep) return
    const raf = requestAnimationFrame(() => syncStepTarget(currentStep, true))
    const sync = () => syncStepTarget(currentStep, false)
    window.addEventListener('resize', sync)
    window.addEventListener('scroll', sync, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', sync)
      window.removeEventListener('scroll', sync, true)
    }
  }, [isOpen, currentStep, syncStepTarget])

  // Ukur tinggi & lebar popover agar tidak pernah keluar layar.
  useLayoutEffect(() => {
    if (!popoverEl) return
    const measure = () => {
      const box = popoverEl.getBoundingClientRect()
      setPopSize({ width: box.width, height: box.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(popoverEl)
    return () => observer.disconnect()
  }, [popoverEl, stepIndex, isOpen])

  // Pintasan keyboard saat tur terbuka: Esc tutup, panah kiri/kanan pindah langkah.
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        close()
      } else if (e.key === 'ArrowRight') {
        setStepIndex((i) => (i + 1 < steps.length ? i + 1 : i))
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((i) => (i > 0 ? i - 1 : i))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, steps.length, close])

  const restartOnboarding = () => {
    setMenuOpen(false)
    writeProgress(userId, { status: 'active', step: 0 })
    navigate(getRoleHome(userRole))
  }

  const startTour = () => {
    setMenuOpen(false)
    const available = measureSteps(tour)
    if (available.length === 0) return
    if (isHomeTourPath(pathname, userRole)) markAutoTourSeen(userId)
    else if (isSimTourPath(pathname)) markAutoTourSeen(userId, 'sim')
    setSteps(available)
    setStepIndex(0)
    setIsOpen(true)
  }

  const next = () => {
    if (stepIndex + 1 < steps.length) {
      setStepIndex(stepIndex + 1)
    } else {
      close()
    }
  }

  const prev = () => {
    if (stepIndex > 0) setStepIndex(stepIndex - 1)
  }

  const popoverPos = rect ? computePopoverStyle(rect, popSize) : null

  return (
    <>
      {!isOpen && (
        <div ref={menuRef} data-tour="tombol-bantuan" className="fixed bottom-5 right-5 z-40">
        {menuOpen && (
          <div role="menu" className={`${menuClass} absolute bottom-full right-0 mb-2`}>
            <button type="button" role="menuitem" onClick={startTour} className={`${menuItemClass} ${menuTone.default}`}>
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">help</span>
              Panduan halaman ini
            </button>
            <button type="button" role="menuitem" onClick={restartOnboarding} className={`${menuItemClass} ${menuTone.default}`}>
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">replay</span>
              Ulangi pengenalan
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={hasOnboarding ? () => setMenuOpen((o) => !o) : startTour}
          aria-haspopup={hasOnboarding ? 'menu' : undefined}
          aria-expanded={hasOnboarding ? menuOpen : undefined}
          aria-label={`Buka panduan fitur halaman ${tour.label}`}
          className="group inline-flex items-center rounded-full bg-white border border-slate-200 p-2 shadow-lg hover:shadow-xl hover:border-brand/40 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className="material-symbols-outlined !text-[22px] text-brand" aria-hidden="true">help</span>
          {/* Tulisan muncul saat disorot atau difokus; ikon saja di keadaan biasa. */}
          <span className="max-w-0 overflow-hidden whitespace-nowrap text-xs font-bold text-ink opacity-0 transition-all duration-200 group-hover:max-w-[8rem] group-hover:pl-2 group-hover:pr-1 group-hover:opacity-100 group-focus-visible:max-w-[8rem] group-focus-visible:pl-2 group-focus-visible:pr-1 group-focus-visible:opacity-100">Panduan Fitur</span>
        </button>
        </div>
      )}

      {isOpen && currentStep && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Panduan ${tour.label}`}
          className="fixed inset-0 z-[70]"
        >
          {/* Penangkap klik di luar kartu tur */}
          <div className="absolute inset-0" onClick={close} aria-hidden="true" />

          {/* Sorotan elemen target atau latar gelap penuh jika elemen tidak terukur */}
          {rect ? (
            <div
              aria-hidden="true"
              className={`pointer-events-none fixed border-2 border-brand transition-all duration-200 ${currentStep?.round ? 'rounded-full' : 'rounded-2xl'}`}
              style={{
                top: rect.top - SPOTLIGHT_PAD,
                left: rect.left - SPOTLIGHT_PAD,
                width: rect.width + SPOTLIGHT_PAD * 2,
                height: rect.height + SPOTLIGHT_PAD * 2,
                boxShadow: '0 0 0 9999px rgba(20, 18, 31, 0.58)',
              }}
            />
          ) : (
            <div className="pointer-events-none fixed inset-0 bg-ink/60" aria-hidden="true" />
          )}

          {/* Kartu panduan mengambang */}
          <div
            ref={setPopoverEl}
            className="ss-fade-in fixed z-[75] w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-white border border-slate-200 shadow-2xl p-4"
            style={
              popoverPos
                ? { top: popoverPos.top, left: popoverPos.left, width: popoverPos.width }
                : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
            }
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded-full bg-brand-soft text-brand text-[11px] font-bold px-2.5 py-0.5 truncate">
                  Panduan {tour.label}
                </span>
                <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                  {stepIndex + 1} / {steps.length}
                </span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Tutup panduan"
                className="h-7 w-7 flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-ink transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">close</span>
              </button>
            </div>

            <h2 className="mt-2.5 text-sm font-bold font-display text-ink">{currentStep.title}</h2>
            <p className="mt-1 whitespace-pre-line text-xs text-slate-600 leading-relaxed">{currentStep.description.replace('{menit}', params?.menit ?? 'beberapa')}</p>

            <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" aria-label="Progres langkah">
                {steps.map((s, idx) => (
                  <button
                    key={s.target}
                    type="button"
                    aria-label={`Langkah ${idx + 1}: ${s.title}`}
                    onClick={() => setStepIndex(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === stepIndex ? 'w-4 bg-brand' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                {stepIndex === 0 ? (
                  <button
                    type="button"
                    onClick={close}
                    className="text-xs font-semibold text-slate-500 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer"
                  >
                    Lewati
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={prev}
                    className="text-xs font-semibold text-slate-600 hover:text-ink px-2 py-1 rounded-full transition cursor-pointer"
                  >
                    Kembali
                  </button>
                )}

                <Button
                  variant="secondary"
                  size="sm"
                  iconRight={stepIndex + 1 < steps.length ? 'chevron_right' : 'check'}
                  onClick={next}
                >
                  {stepIndex + 1 < steps.length ? 'Lanjut' : 'Selesai'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/**
 * Tombol mengambang di ujung kanan bawah dan tur sorotan (spotlight) interaktif per halaman.
 */
export default function FeatureGuide({ userId, userRole, params }) {
  const { pathname } = useLocation()
  const tour = getTourForPath(pathname)
  if (!tour) return null
  return <FeatureGuideInner key={pathname} params={params} tour={tour} userId={userId} userRole={userRole} pathname={pathname} />
}
