/** Kontak admin dari VITE_ADMIN_CONTACT: jadi tautan tulis email Gmail bila isinya alamat email. */
export default function AdminContact({ value, subject, body }) {
  if (!/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(value)) return value
  const query = new URLSearchParams({ view: 'cm', fs: '1', to: value })
  if (subject) query.set('su', subject)
  if (body) query.set('body', body)
  return (
    <a
      href={`https://mail.google.com/mail/?${query}`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-primary underline hover:text-brand-deep transition"
    >
      {value}
    </a>
  )
}
