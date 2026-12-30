import { Component } from 'react'

// Gagal memuat avatar 3D tidak boleh mematikan simulasi; percakapan tetap bisa dilanjutkan.
// Dicoba ulang otomatis sekali, setelah itu lewat tombol.
export default class AvatarErrorBoundary extends Component {
  state = { error: null }
  autoRetried = false

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error('Avatar gagal dimuat:', error)
    if (this.autoRetried || error.isChunkError) return
    this.autoRetried = true
    this.timer = setTimeout(this.retry, 2000)
  }

  componentWillUnmount() {
    clearTimeout(this.timer)
  }

  retry = async () => {
    clearTimeout(this.timer)
    // Potongan JS yang gagal diunduh tetap tersimpan gagal di React.lazy dan browser: hanya muat ulang yang menolong.
    if (this.state.error.isChunkError) return window.location.reload()
    const { default: ClientAvatar } = await import('./ClientAvatar')
    ClientAvatar.clearCache(this.props.url) // useGLTF menyimpan kegagalan; tanpa ini percobaan ulang langsung gagal lagi
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2" role="alert">
        <p className="text-xs text-slate-600 bg-white/85 px-3 py-2 rounded-xl shadow">
          Avatar klien tidak dapat dimuat. Simulasi tetap bisa dilanjutkan.
        </p>
        <button type="button" onClick={this.retry} className="min-h-10 rounded-full bg-accent px-4 text-xs font-bold text-brand shadow cursor-pointer hover:bg-accent-light">
          Coba lagi
        </button>
      </div>
    )
  }
}
