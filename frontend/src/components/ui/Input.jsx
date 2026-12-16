import { controlClass } from './controlClass'

export default function Input({ size = 'sm', className = '', ...props }) {
  return <input className={controlClass(size, className)} {...props} />
}
