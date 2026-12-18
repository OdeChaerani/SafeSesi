const SIZES = { sm: 16, md: 28, lg: 40 }

/** Pemutar pemuatan; warnanya mengikuti warna teks (currentColor). */
export default function Spinner({ size = 'sm', className = '' }) {
  const px = SIZES[size] ?? SIZES.sm
  return <span className={`ss-spinner ${className}`} style={{ width: px, height: px, borderWidth: size === 'lg' ? 3 : 2 }} aria-hidden="true" />
}
