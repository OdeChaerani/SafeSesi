// Kerangka pemuatan yang menyerupai isi halaman. Dirangkai per halaman dari potongan di bawah; semuanya memakai `ss-skeleton`
// (mode gelap dan prefers-reduced-motion sudah diatur di styles/index.css).

export function Bone({ className = '' }) {
  return <span aria-hidden="true" className={`ss-skeleton block ${className}`} />
}

/** Pembungkus kerangka: `label` dibacakan pembaca layar sebagai keadaan memuat. */
export function SkeletonShell({ label, children, className = 'flex flex-col gap-3 w-full' }) {
  return (
    <div role="status" className={`ss-fade-in ${className}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** Kepala halaman detail (kelas, latihan, evaluasi): pita warna besar; `stats` = jumlah keterangan di bawah pita; `children` = isi lain di bawah pita. */
export function HeroSkeleton({ stats = 0, band = 'h-[7.5rem]', children }) {
  return (
    <div aria-hidden="true" className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <Bone className={`${band} rounded-none`} />
      {children}
      {stats > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 p-5">
          {Array.from({ length: stats }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Bone className="h-3 w-1/3 rounded" />
              <Bone className="h-4 w-2/3 rounded" />
              <Bone className="h-3 w-1/2 rounded" />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Deretan kartu angka ringkasan: pita warna di atas, label dan nilai di bawahnya (tinggi sama dengan InfoCard). */
export function InfoCardsSkeleton({ count = 4, cols = 'sm:grid-cols-2 lg:grid-cols-4' }) {
  return (
    <div aria-hidden="true" className={`grid grid-cols-1 ${cols} gap-3`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden h-[7.5rem] flex flex-col">
          <Bone className="h-12 rounded-none" />
          <div className="p-4 flex flex-col gap-2">
            <Bone className="h-3.5 w-1/2 rounded" />
            <Bone className="h-3.5 w-1/4 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Kisi kartu. `tall`: kartu skenario (kepala klien, deskripsi, tombol); bawaannya kartu kelas (pita gambar, label tahun, nama, dosen, progres). */
export function CardGridSkeleton({ count = 6, tall = false }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {tall ? (
            <div className="p-4 flex flex-col gap-3 h-56">
              <Bone className="h-4 w-24 rounded-full" />
              <Bone className="h-4 w-3/4 rounded" />
              <Bone className="h-9 rounded" />
              <Bone className="h-8 w-2/3 rounded mt-auto" />
              <Bone className="h-9 rounded-lg" />
            </div>
          ) : (
            <div className="h-64 flex flex-col">
              <Bone className="h-24 rounded-none" />
              <div className="p-4 flex flex-col gap-3">
                <Bone className="h-6 w-24 rounded-full" />
                <Bone className="h-5 w-3/4 rounded" />
                <Bone className="h-3.5 w-1/3 rounded" />
                <Bone className="h-1.5 rounded-full" />
                <Bone className="h-3 w-1/2 rounded" />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/** Kolom cari berbentuk pil, dengan pilihan (`select`) dan tombol (`button`) di sampingnya. */
export function ToolbarSkeleton({ button = true, select = false }) {
  return (
    <div aria-hidden="true" className="flex gap-2">
      <Bone className="h-11 flex-1 rounded-full" />
      {select && <Bone className="h-11 w-44 rounded-full" />}
      {button && <Bone className="h-11 w-36 rounded-full" />}
    </div>
  )
}

/** Tabel atau daftar baris. `panel`: dibungkus kartu dengan baris judul kolom; tanpanya hanya baris (untuk di dalam kartu). */
export function RowsSkeleton({ rows = 8, panel = true }) {
  const list = (
    <div className="flex flex-col divide-y divide-slate-100">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-4">
          <Bone className="w-11 h-11 shrink-0 rounded-full" />
          <div className="flex-1 flex flex-col gap-2">
            <Bone className="h-3.5 w-1/3 rounded" />
            <Bone className="h-3 w-1/4 rounded" />
          </div>
          <Bone className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  )
  if (!panel) return <div aria-hidden="true">{list}</div>
  return (
    <div aria-hidden="true" className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <Bone className="h-10 rounded-none" />
      {list}
      <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-3">
        <Bone className="h-9 w-20 rounded-full" />
        <Bone className="h-9 w-24 rounded-full" />
      </div>
    </div>
  )
}

// Isi satu sel kerangka menurut jenisnya: identity = avatar + dua baris, lines = dua baris, tag = pil selebar tag asli,
// value = angka pendek di tengah, button = tombol kecil selebar kolomnya.
const SKELETON_CELLS = {
  identity: () => (
    <div className="flex min-w-0 items-center gap-3">
      <Bone className="w-11 h-11 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Bone className="h-3.5 w-2/3 rounded" />
        <Bone className="h-3 w-1/3 rounded" />
      </div>
    </div>
  ),
  lines: () => (
    <div className="flex flex-col gap-2">
      <Bone className="h-3 w-4/5 rounded" />
      <Bone className="h-3 w-1/2 rounded" />
    </div>
  ),
  tag: () => <Bone className="mx-auto h-6 w-36 max-w-full rounded-full" />,
  value: () => <Bone className="mx-auto h-4 w-10 rounded" />,
  button: () => <Bone className="h-8 w-full rounded-full" />,
}

/**
 * Tabel baris-daftar (gaya Riwayat, Progres mahasiswa, tab Mahasiswa): judul kolom, baris dengan sel sesuai `cells`,
 * dan paginasi. columns = grid-template-columns yang sama dengan tabel aslinya, supaya lebar kolom tidak melompat.
 */
export function TableSkeleton({ columns, cells, rows = 6 }) {
  const grid = 'md:grid md:[grid-template-columns:var(--cols)] md:items-center md:gap-3'
  return (
    <div aria-hidden="true" style={{ '--cols': columns }} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className={`hidden ${grid} h-11 bg-brand-soft px-5`}>
        {cells.map((type, i) => <Bone key={i} className={`h-3 w-16 rounded ${i === 0 ? '' : 'mx-auto'}`} />)}
      </div>
      <div className="flex flex-col gap-1 p-1">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className={`flex items-center rounded-2xl px-4 py-3 ${grid}`}>
            {cells.map((type, i) => (
              <div key={i} className={i === 0 ? 'min-w-0 flex-1' : 'hidden md:block'}>{SKELETON_CELLS[type]()}</div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-3">
        <Bone className="h-9 w-20 rounded-full" />
        <Bone className="h-9 w-24 rounded-full" />
        <Bone className="h-9 w-28 rounded-full" />
      </div>
    </div>
  )
}

/** Formulir panjang: kartu-kartu berisi kolom berlabel. */
export function FormSkeleton({ sections = 3 }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {Array.from({ length: sections }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4">
          <Bone className="h-4 w-1/4 rounded" />
          {[0, 1].map((j) => (
            <div key={j} className="flex flex-col gap-2">
              <Bone className="h-3 w-1/5 rounded" />
              <Bone className="h-11 rounded-xl" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
