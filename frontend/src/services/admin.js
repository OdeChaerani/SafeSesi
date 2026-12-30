import { postJson, request } from './api'

/** Daftar pengguna. `query` = query string hasil URLSearchParams. */
export const listUsers = (query) => request(`/admin/users?${query}`)

export const createUser = (data) => postJson('/admin/users', data)

/** Ubah akun: hanya isian yang dikirim yang berubah. */
export const updateUser = (id, data) => request(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
/** Nonaktifkan: akun tidak bisa masuk dan hilang dari daftar kelas; riwayat sesi tetap ada. */
export const deactivateUser = (id) => postJson(`/admin/users/${id}/deactivate`)
export const reactivateUser = (id) => postJson(`/admin/users/${id}/reactivate`)
/** Foto: isi permintaan = byte gambar (hasil utils/photo.js). Mengembalikan { photo_v }. */
export const uploadUserPhoto = (id, blob) => request(`/admin/users/${id}/photo`, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type } })
export const deleteUserPhoto = (id) => request(`/admin/users/${id}/photo`, { method: 'DELETE' })

/** Banyak akun sekaligus; hasilnya { created: [...tautan], failed: [{ row, field, detail }] }. */
export const createUsersBulk = (users) => postJson('/admin/users/bulk', { users })

/** Baris yang email/NPM/NIP-nya sudah dipakai, tanpa membuat akun: { taken: [{ row, field, detail }] }. */
export const checkUsersBulk = (users) => postJson('/admin/users/bulk/check', { users })

/** Tautan hasil kedua panggilan ini hanya dikembalikan sekali. */
export const resendActivation = (id) => postJson(`/admin/users/${id}/resend-activation`)

/** Permintaan atur ulang kata sandi yang belum ditangani: { items, total }. */
export const listResetRequests = () => request('/admin/reset-requests')
export const dismissResetRequest = (id) => postJson(`/admin/reset-requests/${id}/dismiss`)

export const resetPassword = (id) => postJson(`/admin/users/${id}/reset-password`)

// Kelas (admin). Kelas tidak dihapus, hanya dinonaktifkan.
export const listClasses = (includeInactive) => request(`/admin/classes?include_inactive=${includeInactive ? 'true' : 'false'}`)
export const createClass = (data) => postJson('/admin/classes', data)
export const updateClass = (id, data) => request(`/admin/classes/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
export const deactivateClass = (id) => postJson(`/admin/classes/${id}/deactivate`)
export const activateClass = (id) => postJson(`/admin/classes/${id}/activate`)
export const listClassMembers = (id) => request(`/admin/classes/${id}/members`)
/** Pratinjau tempel-NPM; tidak menyimpan apa pun. */
export const lookupNpm = (id, npms) => postJson(`/admin/classes/${id}/members/lookup-npm`, { npms })
export const addClassMembers = (id, userIds) => postJson(`/admin/classes/${id}/members`, { user_ids: userIds })
export const removeClassMember = (id, userId) => request(`/admin/classes/${id}/members/${userId}`, { method: 'DELETE' })
