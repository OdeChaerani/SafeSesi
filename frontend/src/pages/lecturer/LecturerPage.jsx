import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import LecturerClassCard from '../../components/lecturer/LecturerClassCard'
import ReviewList from '../../components/lecturer/ReviewList'
import StatCards from '../../components/ui/StatCards'
import { useRequest } from '../../hooks/useRequest'
import { getLecturerSummary, listLecturerClasses, listReviewSessions } from '../../services/lecturer'
import { weekDelta } from '../../utils/lecturer'
import WelcomeBanner from '../../components/dashboard/WelcomeBanner'
import { CardGridSkeleton, RowsSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
const loadPending = () => listReviewSessions('review=pending&per_page=10')

function Section({ source, label, placeholder, children }) {
  if (source.data !== undefined) return children(source.data)
  if (source.error) return <ErrorState message={`${label} belum bisa dimuat. ${source.error.message}`} onRetry={source.reload} compact />
  return <SkeletonShell label={`Memuat ${label.toLowerCase()}`}>{placeholder}</SkeletonShell>
}

export default function LecturerPage({ user }) {
  const summary = useRequest(getLecturerSummary)
  const classes = useRequest(listLecturerClasses)
  const pending = useRequest(loadPending)
  const s = summary.data
  const stat = (id, title, icon, value, subtitle) => ({ id, title, icon, value, subtitle, source: summary })
  const stats = [
    stat('kelas', 'Kelas diampu', 'school', s?.class_count, 'Kelas aktif'),
    stat('mahasiswa', 'Mahasiswa terdaftar', 'group', s?.student_count, 'Di semua kelas diampu'),
    stat('selesai', 'Sesi selesai', 'check_circle', s?.completed_last_7_days,
      s ? `7 hari, ${weekDelta(s.completed_last_7_days, s.completed_previous_7_days)}` : '7 hari terakhir'),
    stat('tinjauan', 'Perlu tinjauan', 'rate_review', s?.pending_review_count, 'Belum ditandai'),
  ]

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <WelcomeBanner userName={user?.name?.trim()} subtitle="Hasil praktik mahasiswa di kelas yang diampu." />

      <div data-tour="dosen-statistik">
        <StatCards stats={stats} />
      </div>

      <div data-tour="dosen-kelas" className="flex flex-col gap-3">
      <h2 className="text-lg text-onpage font-bold font-display mt-1">Kelas</h2>
      <p className="-mt-3 text-xs text-onpage-muted">Pilih kelas untuk mengatur latihan dan melihat mahasiswa.</p>
      <Section source={classes} label="Kelas" placeholder={<CardGridSkeleton count={3} />}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState icon="school" title="Belum ada kelas">Admin belum memasukkan akun ini ke kelas mana pun.</EmptyState>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {items.map((c, i) => <LecturerClassCard key={c.id} klass={c} index={i} />)}
            </ul>
          )
        }
      </Section>
      </div>

      <div className="flex flex-col gap-3">
      <h2 data-tour="dosen-tinjauan" className="text-lg text-onpage font-bold font-display mt-1">Perlu tinjauan</h2>
      <p className="-mt-3 text-xs text-onpage-muted">Sesi mahasiswa yang selesai dan belum ditandai.</p>
      <Section source={pending} label="Sesi" placeholder={<RowsSkeleton rows={3} />}>
        {({ items, total }) =>
          items.length === 0 ? (
            <EmptyState icon="task_alt" title="Tidak ada sesi yang menunggu tinjauan" />
          ) : (
            <div className="flex flex-col gap-2">
              <ReviewList items={items} />
              {total > items.length && (
                <p className="text-xs text-onpage-muted">
                  Menampilkan {items.length} terbaru dari {total}. Sisanya ada di daftar latihan tiap kelas.
                </p>
              )}
            </div>
          )
        }
      </Section>
      </div>
    </div>
  )
}
