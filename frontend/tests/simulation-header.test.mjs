// Tes saran akhiri sesi pada SimulationHeader: JSX dimuat lewat Vite (mode SSR), dirender ke HTML statis.
// Klik tombol dan logika "sekali per sesi" di SimulationPage tidak tercakup di sini (diuji manual).
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let SimulationHeader, renderFace
before(async () => {
  // ThemeToggle di TopBar membaca document saat render; cukup tiruan minimal untuk perender server.
  globalThis.document = { documentElement: { classList: { contains: () => false, toggle() {} } } }
  server = await createServer({ root: process.cwd(), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'silent' })
  ;({ renderFace } = await server.ssrLoadModule('/tests/render-helper.mjs'))
  SimulationHeader = (await server.ssrLoadModule('/src/components/simulation/SimulationHeader.jsx')).default
})
after(() => server.close())

const render = (props) => renderFace(SimulationHeader, { elapsedSeconds: 0, ...props })

test('tanpa saran: tidak ada balon dan tombol tidak berdenyut', () => {
  const html = render({})
  assert.doesNotMatch(html, /menuju akhir/)
  assert.doesNotMatch(html, /animate-pulse/)
  assert.match(html, /Akhiri sesi/)
})

test('dengan saran: tombol berdenyut dan balon memuat pesan serta dua tombol', () => {
  const html = render({ endHint: true })
  assert.match(html, /animate-pulse/)
  assert.match(html, /Percakapan ini sepertinya sudah menuju akhir\./)
  assert.match(html, /Lanjutkan/)
  assert.equal((html.match(/Akhiri sesi/g) || []).length, 2) // tombol navbar dan tombol di balon
})

test('pesan saran tidak memakai kata ganti', () => {
  const text = render({ endHint: true }).replace(/<[^>]+>/g, ' ')
  const balon = text.slice(text.indexOf('Percakapan ini'))
  assert.doesNotMatch(balon, /\b(kamu|anda|saya|aku|kita|kami|dia|mereka|engkau)\b/i)
})

test('saran tidak tampil saat sesi sedang diakhiri atau sudah berakhir', () => {
  assert.doesNotMatch(render({ endHint: true, isEnding: true }), /menuju akhir/)
  assert.doesNotMatch(render({ endHint: true, ended: true }), /menuju akhir/)
})
