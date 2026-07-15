import { useEffect, useRef } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Modal-dialog behaviour for an overlay that is conditionally mounted while
 * open: on mount it moves focus into the dialog and remembers the previously
 * focused element; Tab/Shift-Tab are trapped inside; Escape calls `onClose`
 * (routing through the same dismiss path as the close button); on unmount focus
 * returns to the trigger. Attach the returned ref to the dialog container and
 * give it `tabIndex={-1}` + `aria-modal="true"`.
 *
 * Uses a hook rather than native <dialog> to avoid disturbing the existing
 * fixed-overlay z-index/backdrop styling (the frozen monitor renders behind).
 */
export function useModalDialog<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const previouslyFocused = document.activeElement as HTMLElement | null

    // Initial focus: an opt-in [data-autofocus] target, else the dialog
    // container itself (it carries tabIndex={-1} so it is focusable).
    const target = node.querySelector<HTMLElement>('[data-autofocus]') ?? node
    target.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusables = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter(el => el.offsetParent !== null || el === document.activeElement)
      if (focusables.length === 0) {
        event.preventDefault()
        return
      }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === node)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    node.addEventListener('keydown', onKeyDown)
    return () => {
      node.removeEventListener('keydown', onKeyDown)
      // Restore focus to whatever triggered the dialog.
      previouslyFocused?.focus?.()
    }
    // Mount-only: the overlay is unmounted when the dialog closes, so setup
    // (focus-in) and teardown (focus-restore) map to open/close. Escape reads
    // the latest onClose via onCloseRef, so it isn't a dependency here.
  }, [])

  return ref
}
