import { useNavigate } from 'react-router-dom'

/** Ada halaman aplikasi sebelum ini? `idx` diisi React Router; 0 = halaman pertama yang dibuka di tab ini. */
export const hasPreviousPage = () => window.history.state?.idx > 0

/** Tombol "Kembali": ke halaman sebelumnya, atau ke `fallback` bila halaman ini dibuka langsung. */
export default function useBack(fallback) {
  const navigate = useNavigate()
  return () => (hasPreviousPage() ? navigate(-1) : navigate(fallback))
}
