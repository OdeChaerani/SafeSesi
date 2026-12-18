import ConfirmProvider from './context/ConfirmProvider'
import ToastProvider from './context/ToastProvider'
import AppRoutes from './routes/AppRoutes'

function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AppRoutes />
      </ConfirmProvider>
    </ToastProvider>
  )
}

export default App
