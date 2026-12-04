import { controlClass } from './controlClass'

export default function Select({ size = 'sm', className = '', ...props }) {
  return <select className={controlClass(size, `cursor-pointer ${className}`)} {...props} />
}
