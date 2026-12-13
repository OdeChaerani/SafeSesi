/** Kontak admin dari VITE_ADMIN_CONTACT: jadi tautan mailto bila isinya alamat email. */
export default function AdminContact({ value }) {
  if (!/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(value)) return value
  return (
    <a href={`mailto:${value}`} className="font-semibold text-primary underline hover:text-brand-deep transition">
      {value}
    </a>
  )
}
