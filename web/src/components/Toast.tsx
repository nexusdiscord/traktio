import { useEffect } from 'react'

interface ToastProps {
  message?: string
  onClose?: () => void
  duration?: number
}

export function Toast({ message, onClose, duration = 4000 }: ToastProps) {
  useEffect(() => {
    if (!message || !onClose) return
    const timer = setTimeout(onClose, duration)
    return () => clearTimeout(timer)
  }, [message, onClose, duration])

  if (!message) return null
  return (
    <div className="toast" role="alert">
      <span className="toast-message">{message}</span>
      {onClose && (
        <button className="toast-close" type="button" aria-label="Dismiss" onClick={onClose}>
          ×
        </button>
      )}
    </div>
  )
}
