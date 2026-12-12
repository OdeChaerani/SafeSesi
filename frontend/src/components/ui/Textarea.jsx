import { controlClass } from './controlClass'

export default function Textarea({ className = '', ...props }) {
  return <textarea className={controlClass('area', `w-full ${className}`)} {...props} />
}
