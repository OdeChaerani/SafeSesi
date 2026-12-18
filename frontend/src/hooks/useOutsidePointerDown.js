import { useEffect, useEffectEvent } from 'react'

/** Memanggil `onOutside` saat pointer ditekan di luar semua elemen `refs`, selama `active` bernilai true. */
export function useOutsidePointerDown(active, refs, onOutside) {
  const onPointerDown = useEffectEvent((e) => {
    if (!refs.some((ref) => ref.current?.contains(e.target))) onOutside(e)
  })
  useEffect(() => {
    if (!active) return undefined
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [active])
}
