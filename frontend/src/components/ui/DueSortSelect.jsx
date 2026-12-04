import Select from './Select'

/** Pilihan urutan menurut tenggat ('dekat' bawaan). `children` = <option> tambahan milik halaman. */
export default function DueSortSelect({ value, onChange, label, children }) {
  return (
    <Select className="!h-11 !rounded-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      <option value="dekat">Tenggat terdekat</option>
      <option value="jauh">Tenggat terjauh</option>
      {children}
    </Select>
  )
}
