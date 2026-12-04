import type { Kernel, Plugin } from '../types'
import { matchAnyShortcut } from '../utils/keyboard'

/**
 * Options for {@link keyboardShortcuts}
 */
export interface KeyboardShortcutsOptions {
  /** Shortcuts that trigger undo (default: `['ctrl+z', 'meta+z']`) */
  undo?: string[]
  /** Shortcuts that trigger redo (default: `['ctrl+y', 'ctrl+shift+z', 'meta+shift+z']`) */
  redo?: string[]
  /**
   * Element (or window/document) to listen on. Defaults to `window` when it exists;
   * without one (SSR, workers) the plugin does nothing.
   */
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null
  /** Ignore keystrokes typed into inputs, textareas, selects and contenteditable elements (default: true) */
  ignoreInputs?: boolean
  /** Call `preventDefault()` on handled events (default: true) */
  preventDefault?: boolean
}

const DEFAULT_UNDO = ['ctrl+z', 'meta+z']
const DEFAULT_REDO = ['ctrl+y', 'ctrl+shift+z', 'meta+shift+z']

function isEditable(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const element = target as { tagName?: unknown; isContentEditable?: unknown }
  if (element.isContentEditable === true) return true
  const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : ''
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Plugin that binds undo/redo to keyboard shortcuts.
 *
 * @example
 * ```ts
 * import { createHistory } from '@oxog/statekeeper'
 * import { keyboardShortcuts } from '@oxog/statekeeper/plugins'
 *
 * const history = createHistory({ initialState: { count: 0 }, plugins: [keyboardShortcuts()] })
 * ```
 */
export function keyboardShortcuts<T = unknown>(options: KeyboardShortcutsOptions = {}): Plugin<T> {
  const undoKeys = options.undo ?? DEFAULT_UNDO
  const redoKeys = options.redo ?? DEFAULT_REDO
  const ignoreInputs = options.ignoreInputs ?? true
  const preventDefault = options.preventDefault ?? true

  let kernel: Kernel<T> | null = null
  let target: KeyboardShortcutsOptions['target'] = null

  const onKeyDown = (event: Event) => {
    const keyEvent = event as KeyboardEvent
    if (!kernel || kernel.isDestroyed() || typeof keyEvent.key !== 'string') return
    if (ignoreInputs && isEditable(keyEvent.target)) return

    // Redo is checked first: "ctrl+shift+z" must not be taken as undo.
    // Nobody can catch an error thrown here (e.g. by a plugin hook), so it is logged.
    try {
      if (matchAnyShortcut(keyEvent, redoKeys)) {
        if (preventDefault) keyEvent.preventDefault()
        kernel.redo()
      } else if (matchAnyShortcut(keyEvent, undoKeys)) {
        if (preventDefault) keyEvent.preventDefault()
        kernel.undo()
      }
    } catch (error) {
      console.error('[StateKeeper] Error in keyboard shortcut:', error)
    }
  }

  return {
    name: 'keyboard-shortcuts',
    version: '1.1.0',
    type: 'optional',
    install(k) {
      kernel = k
      target =
        options.target !== undefined
          ? options.target
          : typeof window !== 'undefined'
            ? window
            : null
      target?.addEventListener('keydown', onKeyDown)
    },
    uninstall() {
      target?.removeEventListener('keydown', onKeyDown)
      target = null
      kernel = null
    },
  }
}
