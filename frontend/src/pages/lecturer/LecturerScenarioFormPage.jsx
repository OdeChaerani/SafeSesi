import { useCallback, useEffect, useId, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import ScenarioReview from '../../components/lecturer/ScenarioReview'
import { avatarThumb } from '../../utils/avatarModels'
import Avatar from '../../components/ui/Avatar'
import BackLink from '../../components/ui/BackLink'
import Button from '../../components/ui/Button'
import { useConfirm } from '../../hooks/useConfirm'
import useBack from '../../hooks/useBack'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { deleteOwnScenario, getOwnScenario, publishOwnScenario, saveOwnScenario } from '../../services/lecturer'
import { AVATAR_FIELD, cleanContent, countSentences, emptyFact, emptyScenario, FACT_FIELDS, firstProblem, MAX_FACTS, STEPS, stepProblem, visibleFields } from '../../utils/scenarioForm'
import FieldLabel from '../../components/ui/FieldLabel'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'
import { FormSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
const cardClass = 'bg-white rounded-2xl border border-slate-100 shadow-xs p-4 md:p-5'

/** Teks bantu di bawah label, plus tanda bila isian tidak pernah ditampilkan ke mahasiswa. */
function Help({ id, help, hidden }) {
  return (
    <span id={id} className="block text-[11px] font-normal leading-snug text-slate-600 break-words">
      {help}
      {hidden && (
        <span className="flex items-center gap-1 mt-0.5 font-semibold text-slate-500">
          <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">visibility_off</span>
          Tidak ditampilkan ke mahasiswa
        </span>
      )}
    </span>
  )
}

function Field({ field, value, onChange, group, quiet }) {
  const id = useId()
  const helpId = `${id}-help`
  const { name, label, type, options, help, wide, example, counter, optionHelp, ...rest } = field
  const { public: isPublic, ...attrs } = rest
  const span = wide || type === 'textarea' ? 'md:col-span-2' : ''
  const note = <Help id={helpId} help={help} hidden={!isPublic && !quiet} />

  if (type === 'checkbox') {
    return (
      <div className="flex flex-col gap-1 md:col-span-2">
        <label className="flex items-start gap-2 text-xs font-semibold text-ink">
          <input type="checkbox" aria-describedby={helpId} className="accent-brand w-4 h-4 shrink-0" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          {label}
        </label>
        {note}
      </div>
    )
  }
  if (type === 'avatar') {
    // Nilai lama di luar daftar tetap ditampilkan agar tidak hilang saat disimpan.
    const all = value && !options.some(([v]) => v === value) ? [...options, [value, value]] : options
    return (
      <fieldset aria-describedby={helpId} className={`flex flex-col gap-2 min-w-0 ${span}`}>
        <legend className="w-full mb-1"><FieldLabel label={label} required={attrs.required} /></legend>
        {note}
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {all.map(([v, text]) => (
            <label key={v} className={`flex flex-col items-center gap-1 min-w-0 rounded-xl border-2 p-1.5 cursor-pointer transition focus-within:ring-2 focus-within:ring-brand ${value === v ? 'border-brand bg-brand-soft' : 'border-transparent bg-brand-faint hover:bg-brand-soft'}`}>
              <input type="radio" name={`${group}-${name}`} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
              <Avatar name={text} src={avatarThumb(v)} className="w-14 h-14 text-base" />
              <span className="text-[11px] font-semibold text-ink">{text}</span>
            </label>
          ))}
        </div>
      </fieldset>
    )
  }
  if (type === 'points') {
    // Selalu minimal dua kotak; yang kosong dibuang saat disimpan.
    const items = String(value ?? '').split('\n')
    while (items.length < 2) items.push('')
    const room = (item) => attrs.maxLength - (items.join('\n').length - item.length)
    const save = (next) => onChange(next.join('\n'))
    return (
      <div className={`flex flex-col gap-1.5 min-w-0 ${span}`}>
        <label htmlFor={id}><FieldLabel label={label} required={attrs.required} /></label>
        <div className={wide ? '' : 'md:min-h-8'}>{note}</div>
        <ul className="flex flex-col gap-2">
          {items.map((item, i) => (
            <li key={i} className="relative min-w-0">
              <Input
                id={i === 0 ? id : undefined}
                size="md"
                aria-label={`${label}, poin ${i + 1}`}
                aria-describedby={helpId}
                className={`w-full ${items.length > 2 ? '!pr-9' : ''}`}
                value={item}
                maxLength={room(item)}
                placeholder={i === 0 ? attrs.placeholder : 'Poin lain'}
                onChange={(e) => save(items.map((v, j) => (j === i ? e.target.value : v)))}
              />
              {items.length > 2 && (
                <button type="button" aria-label={`Hapus ${label}, poin ${i + 1}`} onClick={() => save(items.filter((_, j) => j !== i))} className="absolute right-1.5 top-1.5 w-7 h-7 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 hover:text-ink cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">close</span>
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" aria-label={`Tambah poin ${label}`} title="Tambah poin" onClick={() => save([...items, ''])} className="w-9 h-9 flex items-center justify-center rounded-full bg-brand-soft text-brand hover:bg-brand-line cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">add</span>
        </button>
        {example && (
          <details className="text-[11px]">
            <summary className="w-fit cursor-pointer font-semibold text-brand underline">Lihat contoh</summary>
            <p className="mt-1 rounded-lg bg-brand-faint p-2.5 leading-relaxed text-slate-700 break-words">{example}</p>
          </details>
        )}
      </div>
    )
  }
  const common = { ...attrs, id, name, value: value ?? '', 'aria-describedby': optionHelp ? `${helpId} ${id}-option` : helpId, onChange: (e) => onChange(e.target.value) }
  // Nilai lama di luar daftar tetap ditampilkan agar tidak hilang saat disimpan.
  const choices = type === 'select' && value && !options.some(([v]) => v === value) ? [...options, [value, value]] : options
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${span}`}>
      <label htmlFor={id}><FieldLabel label={label} required={attrs.required} /></label>
      {note}
      {type === 'textarea' ? (
        <Textarea {...common} rows={3} className="mt-auto" />
      ) : type === 'select' ? (
        <Select {...common} size="md" className="w-full mt-auto">
          {choices.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </Select>
      ) : (
        <Input {...common} type={type} size="md" className="w-full mt-auto" />
      )}
      {optionHelp && (
        <p id={`${id}-option`} aria-live="polite" className="text-[11px] leading-relaxed text-slate-700">{optionHelp[value]}</p>
      )}
      {counter && (
        <span className="text-[11px] text-slate-500 text-right">
          {countSentences(value)} kalimat · {String(value ?? '').length} karakter
        </span>
      )}
      {example && (
        <details className="text-[11px]">
          <summary className="w-fit cursor-pointer font-semibold text-brand underline">Lihat contoh</summary>
          <p className="mt-1 rounded-lg bg-brand-faint p-2.5 leading-relaxed text-slate-700 break-words">{example}</p>
        </details>
      )}
    </div>
  )
}

function Stepper({ content, current, onGo }) {
  return (
    <Panel as="nav" round="2xl" aria-label="Langkah pengisian" className="p-2">
      <ol className="flex gap-1">
        {STEPS.map((step, i) => {
          const done = step.id !== 'tinjau' && !stepProblem(content, i)
          return (
            <li key={step.id} className="flex-1 min-w-0">
              <button
                type="button"
                data-tour={step.id === 'tersembunyi' ? 'dosen-form-tab-tersembunyi' : undefined}
                onClick={() => onGo(i)}
                aria-current={i === current ? 'step' : undefined}
                className={`w-full flex items-center justify-center md:justify-start gap-2 rounded-full px-1 md:px-2.5 py-2 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand ${i === current ? 'bg-brand-soft' : 'hover:bg-slate-50'}`}
              >
                <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${i === current ? 'bg-brand text-white' : done ? 'bg-emerald-100 text-emerald-800' : 'bg-brand-faint text-brand'}`}>
                  {done && i !== current ? <span className="material-symbols-outlined text-[16px]" aria-label="Lengkap">check</span> : i + 1}
                </span>
                <span className="sr-only md:not-sr-only md:flex md:flex-col md:min-w-0 leading-tight">
                  <span className="block text-[10px] font-semibold uppercase text-slate-500">Langkah {i + 1}</span>
                  <span className="block text-xs font-semibold text-ink break-words">{step.label}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}

/** Cuplikan yang akan dilihat mahasiswa; tidak memuat informasi tersembunyi. */
function Preview({ content }) {
  const { persona } = content
  const details = [persona.age && `${persona.age} tahun`, persona.occupation || persona.education].filter(Boolean).join(' · ')
  return (
    <aside aria-label="Pratinjau" data-tour="dosen-form-pratinjau" className={`${cardClass} flex flex-col gap-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto`}>
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 shrink-0 rounded-full bg-brand-line text-ink flex items-center justify-center">
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">visibility</span>
        </span>
        <div>
          <h2 className="text-base font-bold font-display text-ink">Pratinjau</h2>
          <p className="text-xs text-slate-600">Yang dilihat mahasiswa</p>
        </div>
      </div>
      <div className="rounded-2xl bg-brand-line text-ink p-4 flex items-center gap-3">
        <Avatar name={persona.name || '?'} src={persona.avatar_file ? avatarThumb(persona.avatar_file) : undefined} className="w-16 h-16 text-base" />
        <div className="min-w-0">
          <p className="text-sm font-bold break-words">{persona.name || 'Nama klien'}</p>
          <p className="text-[11px] text-slate-700 break-words">{details || 'Usia dan kegiatan'}</p>
        </div>
      </div>
      <p className="text-sm font-bold text-ink break-words">{content.title || 'Judul skenario'}</p>
      <p className="text-xs text-slate-600 leading-relaxed break-words">{content.case.initial_summary || 'Ringkasan informasi awal akan tampil di sini.'}</p>
      {content.change_target && (
        <p className="rounded-2xl bg-cream p-3 text-xs text-ink break-words">
          <span className="block text-[11px] font-bold text-brand">Target perubahan</span>
          {content.change_target}
        </p>
      )}
    </aside>
  )
}

function ScenarioForm({ id, initial, classId, onDirtyChange }) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { addToast } = useToasts()
  const [content, setContent] = useState(() => initial?.content ?? emptyScenario())
  const [meta, setMeta] = useState(initial)
  const [step, setStep] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  // Form panjang: peringatkan sebelum tab ditutup atau dimuat ulang.
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])

  const change = (update) => {
    setContent(update)
    setDirty(true)
    setError('')
  }
  const setField = (part, name, value) =>
    change((c) => {
      if (!part) return { ...c, [name]: value }
      // Ganti jenis kelamin: avatar yang sudah dipilih tidak lagi cocok.
      const reset = name === 'gender' && value !== c[part].gender ? { avatar_file: '' } : {}
      return { ...c, [part]: { ...c[part], ...reset, [name]: value } }
    })
  const setFacts = (facts) => change((c) => ({ ...c, hidden_facts: facts }))
  const facts = content.hidden_facts
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  const go = (index) => {
    setStep(index)
    setError('')
    window.scrollTo({ top: 0 })
  }
  const next = () => {
    const message = stepProblem(content, step)
    if (message) setError(message)
    else go(step + 1)
  }

  const run = async (name, action) => {
    setBusy(name)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
      addToast('error', err.message)
    }
    setBusy('')
  }

  const submit = (e) => {
    e.preventDefault()
    // Enter di tengah pengisian skenario baru berarti lanjut, bukan simpan.
    if (!id && !last) return next()
    const problem = firstProblem(content)
    if (problem) {
      go(problem.step)
      return setError(problem.message)
    }
    return run('save', async () => {
      const saved = await saveOwnScenario(id, cleanContent(content))
      setDirty(false)
      addToast('success', id ? 'Perubahan skenario disimpan.' : 'Skenario berhasil dibuat.')
      // Dibuat dari "Tambah latihan": kembali ke kelas dengan skenario ini sudah terpilih.
      navigate(classId ? `/dosen/kelas/${classId}?tambah=${saved.id}` : '/dosen/skenario', { replace: true })
    })
  }

  const publish = async () => {
    if (!(await confirm({ title: 'Tambahkan ke katalog?', message: 'Semua mahasiswa bisa memakainya untuk latihan mandiri.', confirmLabel: 'Tambahkan' }))) return
    run('publish', async () => {
      setMeta(await publishOwnScenario(id))
      addToast('success', 'Skenario ditambahkan ke katalog.')
    })
  }
  const remove = async () => {
    if (!(await confirm({ title: 'Hapus skenario?', message: 'Riwayat sesi yang sudah ada tidak ikut terhapus.', confirmLabel: 'Hapus', danger: true }))) return
    run('delete', async () => {
      await deleteOwnScenario(id)
      setDirty(false)
      addToast('success', 'Skenario dihapus.')
      navigate('/dosen/skenario', { replace: true })
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      {meta && (
        <p className="text-xs text-onpage-muted">
          {meta.visibility === 'catalog' ? 'Ada di katalog' : 'Khusus kelas'}
          {meta.class_count > 0 && ` · dipakai ${meta.class_count} kelas`}. Perubahan hanya berlaku untuk sesi baru.
        </p>
      )}

      <div data-tour="dosen-form-stepper">
        <Stepper content={content} current={step} onGo={go} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_18rem] gap-3 items-start">
        <div className="flex flex-col gap-3">
          <div data-tour="dosen-form-intro" className={`${cardClass} flex items-center gap-3`}>
            <span className="w-11 h-11 shrink-0 rounded-full bg-brand-line text-ink flex items-center justify-center">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">{current.icon}</span>
            </span>
            <div>
              <h2 className="text-base font-bold font-display text-ink">{current.label}</h2>
              <p className="text-xs text-slate-600">{current.intro}</p>
            </div>
          </div>

          <div data-tour="dosen-form-isian" className="flex flex-col gap-3">
          {current.sections.map((section) => {
            // Satu langkah tersembunyi seluruhnya sudah disebut di pengantarnya; satu bagian saja cukup ditandai sekali.
            const sectionHidden = section.fields.every((f) => !f.public)
            const stepHidden = current.sections.every((x) => x.fields.every((f) => !f.public))
            return (
            <section key={section.title} aria-label={section.title} className={cardClass}>
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink mb-3">
                <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">{section.icon}</span>
                {section.title}
              </h3>
              {sectionHidden && !stepHidden && <div className="-mt-2 mb-3"><Help hidden /></div>}
              {/* columns: 3 dipakai Identitas dasar agar pas dua baris. */}
              <div className={`grid gap-x-3 gap-y-4 ${section.fields.some((f) => f.optionHelp) ? 'items-start' : ''} ${section.columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 md:grid-cols-2'}`}>
                {visibleFields(section.fields, section.part ? content[section.part] : content).map((field) => (
                  <Field key={field.name} field={field} quiet={sectionHidden} group={section.part} value={(section.part ? content[section.part] : content)[field.name]} onChange={(v) => setField(section.part, field.name, v)} />
                ))}
                {section.columns === 3 && (
                  <div className="sm:col-span-3">
                    {content.persona.gender === 'Laki-laki' ? (
                      <p className="text-[11px] text-amber-800">Avatar laki-laki belum tersedia.</p>
                    ) : (
                      <Field field={AVATAR_FIELD} group="persona" value={content.persona.avatar_file} onChange={(v) => setField('persona', 'avatar_file', v)} />
                    )}
                  </div>
                )}
              </div>
            </section>
            )
          })}

          {current.id === 'tersembunyi' && (
            <>
              <ol className="flex flex-col gap-3">
                {facts.map((fact, i) => (
                  <li key={i} className={cardClass}>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-bold text-ink">Informasi {i + 1}</h3>
                      <Button variant="ghost" size="sm" icon="delete" disabled={facts.length === 1} aria-label={`Hapus informasi ${i + 1}`} onClick={() => setFacts(facts.filter((_, j) => j !== i))}>
                        Hapus
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-4">
                      {FACT_FIELDS.map((field) => (
                        <Field key={field.name} field={field} quiet value={fact[field.name]} onChange={(v) => setFacts(facts.map((f, j) => (j === i ? { ...f, [field.name]: v } : f)))} />
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
              <Button variant="outline" size="sm" icon="add" className="min-h-10" disabled={facts.length >= MAX_FACTS} onClick={() => setFacts([...facts, emptyFact()])}>
                Tambah informasi ({facts.length}/{MAX_FACTS})
              </Button>
            </>
          )}

          {last && <ScenarioReview content={content} onEdit={go} />}

          {last && id && (
            <div className={`${cardClass} flex flex-wrap items-center gap-2`}>
              {meta?.visibility === 'class' && (
                <Button variant="outline" icon="public" loading={busy === 'publish'} disabled={Boolean(busy) || dirty || !meta.can_publish} onClick={publish} className="min-h-10">
                  Tambahkan ke katalog
                </Button>
              )}
              <Button variant="danger" icon="delete" loading={busy === 'delete'} disabled={Boolean(busy) || meta?.class_count > 0} onClick={remove} className="min-h-10 ml-auto">
                Hapus
              </Button>
              <p className="basis-full text-[11px] text-slate-600">
                {meta?.visibility === 'class' && !meta.can_publish && 'Katalog bisa ditambah setelah semua tenggat penugasannya lewat. '}
                {meta?.visibility === 'class' && meta.can_publish && dirty && 'Simpan perubahan dulu sebelum menambahkan ke katalog. '}
                {meta?.class_count > 0 && 'Skenario yang masih dipakai kelas tidak bisa dihapus.'}
              </p>
            </div>
          )}
          </div>
        </div>

        <Preview content={content} />
      </div>

      <div data-tour="dosen-form-aksi" className="sticky bottom-2 z-10 bg-white rounded-2xl border border-slate-200 shadow-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" icon="arrow_back" disabled={step === 0} onClick={() => go(step - 1)} className="min-h-10">Sebelumnya</Button>
        <p aria-live="polite" className={`order-last md:order-none basis-full md:basis-auto md:flex-1 text-center text-xs ${error ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>
          {error || `Langkah ${step + 1} dari ${STEPS.length}: ${current.label}`}
        </p>
        <div className="flex gap-2">
          {(id || last) && (
            <Button key="simpan" type="submit" variant={last ? 'primary' : 'outline'} icon="check" loading={busy === 'save'} disabled={Boolean(busy)} className="min-h-10">
              {id ? 'Simpan perubahan' : 'Simpan skenario'}
            </Button>
          )}
          {!last && (
            <Button key="lanjut" iconRight="arrow_forward" onClick={next} className="min-h-10">
              Lanjut: {STEPS[step + 1].label}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}

export default function LecturerScenarioFormPage() {
  const { scenarioId } = useParams()
  const [params] = useSearchParams()
  const classId = !scenarioId && /^\d+$/.test(params.get('kelas') ?? '') ? params.get('kelas') : null
  const [dirty, setDirty] = useState(false)
  const confirm = useConfirm()
  const back = useBack(classId ? `/dosen/kelas/${classId}` : '/dosen/skenario')
  const load = useCallback(() => (scenarioId ? getOwnScenario(scenarioId) : Promise.resolve(null)), [scenarioId])
  const { data, error, reload } = useRequest(load)
  // shortcut: konfirmasi hanya pada tautan kembali dan penutupan tab; klik menu samping belum dicegat.
  const confirmLeave = (e) => {
    if (!dirty) return
    // Dialog bersifat async: batalkan navigasi sekarang, lalu kembali bila disetujui.
    e.preventDefault()
    confirm({ title: 'Keluar tanpa menyimpan?', message: 'Perubahan belum disimpan dan akan hilang.', confirmLabel: 'Keluar', danger: true }).then((ok) => ok && back())
  }

  return (
    <div className="flex flex-col gap-3 w-full max-w-6xl mx-auto -my-2">
      <BackLink to={classId ? `/dosen/kelas/${classId}` : '/dosen/skenario'} onClick={confirmLeave} />
      <PageHeader title={scenarioId ? 'Ubah skenario' : 'Buat skenario'}>Susun klien virtual: persona, kasus, informasi tersembunyi, dan kondisi awal.</PageHeader>
      {data === undefined ? (
        error ? (
          error.status === 404 ? (
            <EmptyState icon="description" title="Skenario tidak ditemukan">Skenario ini tidak ada atau milik akun lain.</EmptyState>
          ) : (
            <ErrorState message={`Skenario belum bisa dimuat. ${error.message}`} onRetry={reload} />
          )
        ) : (
          <SkeletonShell label="Memuat skenario"><FormSkeleton /></SkeletonShell>
        )
      ) : (
        <ScenarioForm key={scenarioId ?? 'baru'} id={scenarioId} initial={data} classId={classId} onDirtyChange={setDirty} />
      )}
    </div>
  )
}
