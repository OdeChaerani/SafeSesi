import ScenarioCard from './ScenarioCard'
import { CardGridSkeleton, SkeletonShell } from '../ui/Skeleton'

const gridClass = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'

export function ScenarioGridSkeleton() {
  return (
    <SkeletonShell label="Memuat katalog skenario">
      <CardGridSkeleton tall />
    </SkeletonShell>
  )
}

/** isStale: hasil lama sedang diperbarui; tetap tampil, hanya diredupkan. */
export default function ScenarioGrid({ scenarios, isStale, onStart }) {
  return (
    <ul aria-busy={isStale} className={`${gridClass} transition-opacity duration-200 ${isStale ? 'opacity-60' : ''}`}>
      {scenarios.map((scenario, index) => (
        <ScenarioCard key={scenario.id} scenario={scenario} index={index} onStart={onStart} />
      ))}
    </ul>
  )
}
