import { gmailComposeUrl, isEmail } from '../../utils/gmail'

/** Kontak admin dari VITE_ADMIN_CONTACT: jadi tautan tulis email Gmail bila isinya alamat email. */
export default function AdminContact({ value, subject, body }) {
  if (!isEmail(value)) return value
  return (
    <a
      href={gmailComposeUrl(value, subject, body)}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-primary underline hover:text-brand-deep transition"
    >
      {value}
    </a>
  )
}
