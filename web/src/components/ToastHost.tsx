import type { CSSProperties } from 'react'
import { Toaster, type ToasterProps } from 'sonner'

export const TOASTER_PROPS: ToasterProps = {
  theme: 'dark',
  position: 'bottom-right',
  richColors: true,
  closeButton: false,
  offset: 20,
  mobileOffset: 16,
  className: 'traktio-toaster',
  style: { '--width': '320px' } as CSSProperties,
  toastOptions: {
    className: 'traktio-toast',
  },
}

export function ToastHost() {
  return <Toaster {...TOASTER_PROPS} />
}
