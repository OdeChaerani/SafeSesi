import { useState } from 'react'
import AuthLanding from '../../components/auth/AuthLanding'
import ForgotPasswordForm from '../../components/auth/ForgotPasswordForm'
import LoginForm from '../../components/auth/LoginForm'
import { login } from '../../services/auth'

const ADMIN_CONTACT = (import.meta.env.VITE_ADMIN_CONTACT || '').trim()

export default function LoginPage({ onLoginSuccess }) {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [isForgot, setIsForgot] = useState(false)

  const handleLoginSubmit = async ({ email, password }) => {
    setIsLoading(true)
    setError('')
    try {
      const data = await login(email, password)
      if (onLoginSuccess) {
        onLoginSuccess(data.user)
      }
    } catch (err) {
      setError(err.message || 'Email atau kata sandi salah.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthLanding>
      {isForgot ? (
        <ForgotPasswordForm onBack={() => setIsForgot(false)} adminContact={ADMIN_CONTACT} />
      ) : (
        <LoginForm onSubmit={handleLoginSubmit} onForgot={() => setIsForgot(true)} adminContact={ADMIN_CONTACT} isLoading={isLoading} error={error} />
      )}
    </AuthLanding>
  )
}
