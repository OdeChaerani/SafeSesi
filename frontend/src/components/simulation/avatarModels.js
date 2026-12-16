// Avatar klien (file di public/avatar/; public/models/ berisi model pengamatan wajah). Dipisah dari ClientAvatar agar Three.js tetap lazy-loaded.
// avatarFile berasal dari persona (scenario_personas.avatar_file); bila kosong, dipilih menurut gender.
export const avatarUrl = (avatarFile, gender) => {
  if (avatarFile) return `/avatar/${avatarFile}`
  return /^(laki|pria|male)/i.test(gender || '') ? '/avatar/man1.glb' : '/avatar/girl1.glb'
}

/** Foto profil klien: potret PNG dari model yang sama (public/avatar/thumbs/). Kosong bila identitasnya belum ada. */
export const avatarThumb = (avatarFile, gender) =>
  avatarFile || gender ? avatarUrl(avatarFile, gender).replace('/avatar/', '/avatar/thumbs/').replace(/\.glb$/, '.png') : undefined
