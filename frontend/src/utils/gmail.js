export const isEmail = (value) => /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(value)

/** Tautan tulis email Gmail; dipakai karena mailto: diam saja di perangkat tanpa aplikasi email. */
export function gmailComposeUrl(to, subject, body) {
  const query = new URLSearchParams({ view: 'cm', fs: '1', to })
  if (subject) query.set('su', subject)
  if (body) query.set('body', body)
  return `https://mail.google.com/mail/?${query}`
}
