/** Kartu putih dasar. round: 'xl' (isi halaman) atau '2xl' (wadah besar). */
export default function Panel({ as: Tag = 'div', round = 'xl', className = '', ...props }) {
  const radius = round === '2xl' ? 'rounded-2xl' : 'rounded-xl'
  return <Tag className={`bg-white border border-slate-200 shadow-xs ${radius} ${className}`} {...props} />
}
