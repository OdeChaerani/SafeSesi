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
    {
      id: 'waktu',
      title: 'Waktu latihan',
      icon: 'timer',
      subtitle: 'Akumulasi durasi sesi selesai',
      source: sessions,
      value: sessions.data?.total_duration_seconds,
      // Di bawah 1 jam: angka besar dengan satuan kecil, seperti kartu lain.
      // Singkat agar muat di kartu: "2j 27m".
      format: (s) => (s >= 3600 ? `${Math.floor(s / 3600)}j ${Math.floor((s % 3600) / 60)}m` : s > 0 && s < 60 ? '<1' : String(Math.floor(s / 60))),
      unit: sessions.data?.total_duration_seconds < 3600 ? 'menit' : undefined,
    },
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
        <StatCards stats={stats} className="grid grid-cols-2 gap-3.5" />
        <DueSchedule items={pending.data?.items} onOpenBriefing={openBriefing} />
      </div>
      <ClassActivities classes={classes} pending={pending} onOpenBriefing={openBriefing} />
      <RecentHistory
        sessions={sessions}
        onStartFirst={() => navigate('/latihan-mandiri')}
        onOpen={(id) => navigate(`/evaluasi/${id}`)}
        onSeeAll={() => navigate('/riwayat')}
      />
    </>
  )
}
