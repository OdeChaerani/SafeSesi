import { postJson, request } from './api'

/** Daftar pengguna. `query` = query string hasil URLSearchParams. */
export const listUsers = (query) => request(`/admin/users?${query}`)

export const createUser = (data) => postJson('/admin/users', data)

/** Tautan hasil kedua panggilan ini hanya dikembalikan sekali. */
export const resendActivation = (id) => postJson(`/admin/users/${id}/resend-activation`)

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
