import practiceTimeStat from '../../components/dashboard/practiceTimeStat'
import { useNavigate } from 'react-router-dom'
import ClassActivities from '../../components/dashboard/ClassActivities'
import DueSchedule from '../../components/dashboard/DueSchedule'
import { usePendingExercises } from '../../components/dashboard/usePendingExercises'
import RecentHistory from '../../components/dashboard/RecentHistory'
import StatCards from '../../components/ui/StatCards'
import WelcomeBanner from '../../components/dashboard/WelcomeBanner'
import { useRequest } from '../../hooks/useRequest'
import { getClasses } from '../../services/classes'
import { getCatalog } from '../../services/scenarios'
import { listSessions } from '../../services/sessions'

const loadRecentSessions = () => listSessions({ limit: 3 })
const loadCatalog = () => getCatalog()

// Beranda mahasiswa: ringkasan latihan, kegiatan kelas, dan tiga sesi terakhir.
export default function DashboardPage({ user }) {
  const navigate = useNavigate()
  const sessions = useRequest(loadRecentSessions)
  const catalog = useRequest(loadCatalog)
  const classes = useRequest(getClasses)
  const pending = usePendingExercises(classes.data)

  const stats = [
    {
      id: 'selesai',
      title: 'Sesi selesai',
      icon: 'check_circle',
      subtitle: 'Sesi latihan yang diselesaikan',
      source: sessions,
      value: sessions.data?.completed_sessions,
    },
    {
      id: 'dicoba',
      title: 'Skenario dicoba',
      icon: 'explore',
      subtitle: 'Latihan mandiri dari katalog',
      source: catalog,
      value: catalog.data?.attempted_count,
      unit: catalog.data && `/ ${catalog.data.total}`,
    },
    practiceTimeStat(sessions),
    {
      id: 'kelas',
      title: 'Kelas aktif',
      icon: 'school',
      subtitle: 'Kelas praktikum aktif',
      source: classes,
      value: classes.data?.length,
    },
  ]

  // Briefing memuat datanya sendiri dari alamat, jadi aman dimuat ulang.
  const openBriefing = (item, classId) => navigate(`/latihan-mandiri/${item.id}/briefing?kelas=${classId}`)

  return (
    <>
      <WelcomeBanner
        userName={user?.name?.trim().split(/\s+/)[0]}
      />
      <div className="grid grid-cols-1 xl:grid-cols-[23rem_minmax(0,1fr)] gap-4">
        <div data-tour="beranda-statistik" className="min-w-0 grid">
          <StatCards stats={stats} className="grid grid-cols-2 gap-3.5" />
        </div>
        <div data-tour="beranda-agenda" className="min-w-0 grid">
          <DueSchedule items={pending.data?.items} onOpenBriefing={openBriefing} />
        </div>
      </div>
      <div data-tour="beranda-kelas">
        <ClassActivities classes={classes} pending={pending} onOpenBriefing={openBriefing} />
      </div>
      <div data-tour="beranda-riwayat">
        <RecentHistory
          sessions={sessions}
          onStartFirst={() => navigate('/latihan-mandiri')}
          onOpen={(id) => navigate(`/evaluasi/${id}`)}
          onSeeAll={() => navigate('/riwayat')}
        />
      </div>
    </>
  )
}
