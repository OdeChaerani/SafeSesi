import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import DashboardLayout from '../components/layout/DashboardLayout'
import LecturerClassCard from '../components/lecturer/LecturerClassCard'
import ReviewList from '../components/lecturer/ReviewList'
import StatCards from '../components/ui/StatCards'
import { useRequest } from '../hooks/useRequest'
import { getLecturerSummary, listLecturerClasses, listReviewSessions } from '../services/lecturer'
import { weekDelta } from '../utils/lecturer'

const loadPending = () => listReviewSessions('review=pending&per_page=10')

function Section({ source, label, children }) {
  if (source.data !== undefined) return children(source.data)
  if (source.error) return <ErrorState message={`${label} belum bisa dimuat. ${source.error.message}`} onRetry={source.reload} />
  return <p role="status" className="text-sm text-[#e6deff]">Memuat {label.toLowerCase()}...</p>
}

export default function LecturerPage({ user, onLogout }) {
  const summary = useRequest(getLecturerSummary)
  const classes = useRequest(listLecturerClasses)
  const pending = useRequest(loadPending)
  const s = summary.data
  const stat = (id, title, icon, value, subtitle, barColor) => ({
    id, title, icon, value, subtitle, barColor, source: summary, progressPercent: value > 0 ? 100 : 0,
  })
  const stats = [
    stat('kelas', 'Kelas diampu', 'school', s?.class_count, 'Kelas aktif', '#352f55'),
    stat('mahasiswa', 'Mahasiswa terdaftar', 'group', s?.student_count, 'Di semua kelasmu', '#f5b51b'),
    stat('selesai', 'Sesi selesai', 'check_circle', s?.completed_last_7_days,
      s ? `7 hari, ${weekDelta(s.completed_last_7_days, s.completed_previous_7_days)}` : '7 hari terakhir', '#352f55'),
    stat('tinjauan', 'Perlu tinjauan', 'rate_review', s?.pending_review_count, 'Belum kamu tandai', '#f5b51b'),
  ]

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <div className="text-white">
          <h1 className="text-xl font-bold font-display">Beranda</h1>
          <p className="text-xs text-[#e6deff]">Hasil praktik mahasiswa di kelas yang kamu ampu.</p>
        </div>

        <StatCards stats={stats} />

        <h2 className="text-base text-white font-bold mt-1">Kelas</h2>
        <Section source={classes} label="Kelas">
          {(items) =>
            items.length === 0 ? (
              <EmptyState icon="school" title="Belum ada kelas">Admin belum memasukkanmu ke kelas mana pun.</EmptyState>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {items.map((c, i) => <LecturerClassCard key={c.id} klass={c} index={i} />)}
              </ul>
            )
          }
        </Section>

        <h2 className="text-base text-white font-bold mt-1">Perlu tinjauan</h2>
        <Section source={pending} label="Sesi">
          {({ items, total }) =>
            items.length === 0 ? (
              <EmptyState icon="task_alt" title="Tidak ada sesi yang menunggu tinjauanmu" />
            ) : (
              <div className="flex flex-col gap-2">
                <ReviewList items={items} />
                {total > items.length && (
                  <p className="text-xs text-[#e6deff]">
                    Menampilkan {items.length} terbaru dari {total}. Sisanya ada di daftar latihan tiap kelas.
                  </p>
                )}
              </div>
            )
          }
        </Section>
      </div>
    </DashboardLayout>
  )
}
