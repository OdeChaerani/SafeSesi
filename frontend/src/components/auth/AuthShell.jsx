import TopBar from '../layout/TopBar'

/** Bingkai halaman tanpa login: bilah atas aplikasi dan isi di tengah. `full` = isi memenuhi sisa layar. */
export default function AuthShell({ full = false, children }) {
  return (
    <div className="ss-app ss-light min-h-screen flex flex-col font-body">
      <TopBar />
      <main className={`relative flex-1 flex ${full ? '' : 'items-center justify-center p-4 md:p-8'}`}>{children}</main>
    </div>
  )
}
