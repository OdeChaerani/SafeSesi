import { usePhoto } from '../../hooks/usePhoto'
import Avatar from './Avatar'

/** Avatar milik seorang pengguna: fotonya bila ada (`photo_v` terisi), kalau tidak inisial. user = { id, name, photo_v }. */
export default function UserAvatar({ user, className }) {
  return <Avatar name={user.name} src={usePhoto(user.id, user.photo_v)} className={className} />
}
