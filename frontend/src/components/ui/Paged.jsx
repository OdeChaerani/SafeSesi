import { useState } from 'react'
import Pagination from './Pagination'

/**
 * Paginasi di browser untuk daftar yang sudah dimuat penuh. children(barisHalamanIni) merender daftarnya.
 * resetKey (mis. teks pencarian): berganti berarti kembali ke halaman 1.
 */
export default function Paged({ items, noun, resetKey = '', children }) {
  const [pageSize, setPageSize] = useState(10)
  const [state, setState] = useState({ key: resetKey, page: 1 })
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = state.key === resetKey ? Math.min(state.page, pages) : 1
  const goTo = (next) => setState({ key: resetKey, page: next })

  return (
    <>
      {children(items.slice((page - 1) * pageSize, page * pageSize))}
      {items.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-100 text-slate-600">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={items.length}
            noun={noun}
            onPage={goTo}
            onPageSize={(size) => {
              setPageSize(size)
              goTo(1)
            }}
          />
        </div>
      )}
    </>
  )
}
