/** Pita kepala ungu muda di dalam Panel: gambar, judul beserta keterangan (`children`), dan `action` di kanan. */
export default function HeroBand({ media, children, action }) {
  return (
    <div className="p-5 flex flex-wrap items-center gap-4 bg-brand-line">
      {media}
      <div className="flex-1 min-w-[12rem]">{children}</div>
      {action}
    </div>
  )
}
