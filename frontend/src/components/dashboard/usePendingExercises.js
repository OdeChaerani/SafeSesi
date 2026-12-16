import { useCallback, useMemo } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getClassScenarios } from '../../services/classes'
import { pendingByDue } from '../../utils/dueDate'

const waiting = () => new Promise(() => {}) // daftar kelas belum ada: tetap berstatus memuat

/**
 * Latihan belum selesai dari semua kelas, diurutkan menurut tenggat. Kelas dimuat paralel,
 * sehingga kegagalan satu kelas tidak menghilangkan latihan kelas lain.
 * `allClasses` = data getClasses. Hasil: useRequest({ items, failed }) + pendingClasses.
 */
export function usePendingExercises(allClasses) {
  // useMemo: daftar ini menjadi dependensi pemuatan latihan, jadi referensinya harus stabil.
  const pendingClasses = useMemo(() => allClasses?.filter((c) => c.scenario_count > 0 && c.completed_count < c.scenario_count), [allClasses])
  const load = useCallback(async () => {
    if (!pendingClasses) return waiting()
    const results = await Promise.allSettled(pendingClasses.map((klass) => getClassScenarios(klass.id)))
    return {
      items: pendingByDue(results.flatMap((r, i) => (r.value?.items ?? []).map((item) => ({ ...item, classId: pendingClasses[i].id, classTitle: pendingClasses[i].name })))),
      failed: pendingClasses.filter((_, i) => results[i].status === 'rejected').map((klass) => klass.name),
    }
  }, [pendingClasses])
  return { ...useRequest(load), pendingClasses }
}
