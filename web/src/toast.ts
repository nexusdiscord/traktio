import { toast } from 'sonner'

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function notify(message: string) {
  return toast(message)
}

export function notifyError(error: unknown, fallback: string) {
  return toast.error(errorMessage(error, fallback))
}
