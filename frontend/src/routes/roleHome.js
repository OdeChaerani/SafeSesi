export function getRoleHome(role) {
  switch (role) {
    case 'lecturer':
      return '/dosen'
    case 'admin':
      return '/admin/pengguna'
    case 'student':
    default:
      return '/beranda'
  }
}
