/**
 * Tabel daftar: judul kolom berlatar ungu muda, baris bergaris. children = baris <tr>.
 * `actions` menambah kolom tombol tanpa judul terlihat. Lebar minimum dan kolom diatur pemanggil.
 */
export default function Table({ caption, headers, actions = false, cell = 'px-4', cols, className = '', children }) {
  const th = `${cell} h-9 font-bold`
  return (
    <table className={`w-full text-left text-xs ${className}`}>
      <caption className="sr-only">{caption}</caption>
      {cols && <colgroup>{cols.map((width, i) => <col key={i} className={width} />)}</colgroup>}
      <thead>
        <tr className="bg-brand-soft text-brand">
          {headers.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
          {actions && <th scope="col" className={th}><span className="sr-only">Aksi</span></th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">{children}</tbody>
    </table>
  )
}
