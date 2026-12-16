/**
 * Tabel daftar: judul kolom berlatar ungu muda, baris bergaris. children = baris <tr>.
 * `actions` menambah kolom tombol tanpa judul terlihat. Lebar minimum dan kolom diatur pemanggil. `sticky`: judul kolom
 * tetap saat wadahnya di-scroll. Judul boleh berupa elemen (mis. kotak centang).
 */
export default function Table({ caption, headers, actions = false, cell = 'px-4', cols, sticky = false, className = '', children, ...props }) {
  const th = `${cell} h-9 font-bold ${sticky ? 'sticky top-0 z-10 bg-brand-soft' : ''}`
  return (
    <table className={`w-full text-left text-xs ${className}`} {...props}>
      <caption className="sr-only">{caption}</caption>
      {cols && <colgroup>{cols.map((width, i) => <col key={i} className={width} />)}</colgroup>}
      <thead>
        <tr className="bg-brand-soft text-brand">
          {headers.map((h, i) => <th key={i} scope="col" className={th}>{h}</th>)}
          {actions && <th scope="col" className={th}><span className="sr-only">Aksi</span></th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">{children}</tbody>
    </table>
  )
}
