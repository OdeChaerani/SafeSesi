import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/index.css'
import App from './App.jsx'

// Halaman uji pengembangan: hanya ada saat `vite` (DEV); di build produksi cabang ini dibuang. Dirender di luar App
// supaya tanpa login dan tanpa panggilan API (App memulihkan sesi lewat /auth/refresh).
const DEV_FACE_PATH = import.meta.env.DEV ? '/dev/face-test' : ''
// Berkasnya lokal (folder pages/dev di-gitignore, tidak ada di repo); glob tidak gagal bila berkasnya tidak ada.
const loadFacePage = import.meta.env.DEV ? Object.values(import.meta.glob('./pages/dev/FaceTestPage.jsx'))[0] : undefined
const FaceTestPage = import.meta.env.DEV && loadFacePage ? lazy(loadFacePage) : null
const onFaceTest = import.meta.env.DEV && Boolean(FaceTestPage) && window.location.pathname === DEV_FACE_PATH

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {onFaceTest ? (
      <Suspense fallback={null}>
        <FaceTestPage />
      </Suspense>
    ) : (
      <BrowserRouter>
        <App />
      </BrowserRouter>
    )}
    {import.meta.env.DEV && FaceTestPage && !onFaceTest && (
      <a data-noprint href={DEV_FACE_PATH} className="fixed bottom-1 left-1 z-[9999] rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white/80 hover:text-white">
        dev: uji wajah
      </a>
    )}
  </StrictMode>,
)
