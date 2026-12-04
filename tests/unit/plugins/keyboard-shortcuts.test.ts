import { createHistory } from '../../../src/index'
import { keyboardShortcuts } from '../../../src/plugins'

const press = (target: EventTarget, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

describe('keyboardShortcuts plugin', () => {
  it('undoes and redoes with the default shortcuts on window', () => {
    const history = createHistory({ initialState: 0, plugins: [keyboardShortcuts()] })
    history.push(1)
    history.push(2)

    const undo = press(window, { key: 'z', ctrlKey: true })
    expect(history.getState()).toBe(1)
    expect(undo.defaultPrevented).toBe(true)

    press(window, { key: 'z', metaKey: true })
    expect(history.getState()).toBe(0)

    press(window, { key: 'Z', ctrlKey: true, shiftKey: true })
    expect(history.getState()).toBe(1)
    press(window, { key: 'y', ctrlKey: true })
    expect(history.getState()).toBe(2)

    press(window, { key: 'x', ctrlKey: true })
    expect(history.getState()).toBe(2)
    history.destroy()
  })

  it('works on non-Latin keyboard layouts through the physical key (was: ignored)', () => {
    const history = createHistory({ initialState: 0, plugins: [keyboardShortcuts()] })
    history.push(1)
    history.push(2)

    // Russian layout: Ctrl+Z reports key 'я' with code 'KeyZ'
    const undo = press(window, { key: 'я', code: 'KeyZ', ctrlKey: true })
    expect(history.getState()).toBe(1)
    expect(undo.defaultPrevented).toBe(true)
    press(window, { key: 'н', code: 'KeyY', ctrlKey: true })
    expect(history.getState()).toBe(2)

    // Latin layouts still match by character: AZERTY types 'w' on the physical Z key
    press(window, { key: 'w', code: 'KeyZ', ctrlKey: true })
    expect(history.getState()).toBe(2)
    history.destroy()
  })

  it('ignores keystrokes in editable elements unless configured otherwise', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const history = createHistory({ initialState: 0, plugins: [keyboardShortcuts()] })
    history.push(1)

    press(input, { key: 'z', ctrlKey: true })
    expect(history.getState()).toBe(1)
    history.destroy()

    const eager = createHistory({
      initialState: 0,
      plugins: [keyboardShortcuts({ ignoreInputs: false, preventDefault: false })],
    })
    eager.push(1)
    const event = press(input, { key: 'z', ctrlKey: true })
    expect(eager.getState()).toBe(0)
    expect(event.defaultPrevented).toBe(false)
    eager.destroy()
    input.remove()
  })

  it('uses a custom target and custom shortcuts, and removes its listener on uninstall', () => {
    const target = document.createElement('div')
    const history = createHistory({
      initialState: 0,
      plugins: [keyboardShortcuts({ target, undo: ['alt+u'], redo: ['alt+r'] })],
    })
    history.push(1)

    press(window, { key: 'z', ctrlKey: true })
    expect(history.getState()).toBe(1)
    press(target, { key: 'u', altKey: true })
    expect(history.getState()).toBe(0)
    press(target, { key: 'r', altKey: true })
    expect(history.getState()).toBe(1)

    history.unregister('keyboard-shortcuts')
    press(target, { key: 'u', altKey: true })
    expect(history.getState()).toBe(1)
  })

  it('does nothing without a target (SSR)', () => {
    const plugin = keyboardShortcuts({ target: null })
    const history = createHistory({ initialState: 0, plugins: [plugin] })
    history.push(1)
    press(window, { key: 'z', ctrlKey: true })
    expect(history.getState()).toBe(1)
    history.destroy()
  })

  it('types against the history state when used inline', () => {
    const history = createHistory({
      initialState: { count: 0 },
      plugins: [keyboardShortcuts()],
    })
    expect(history.listPlugins().map((p) => p.name)).toEqual(['keyboard-shortcuts'])
  })
})

describe('keyboardShortcuts without a window', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('installs and uninstalls as a no-op', () => {
    vi.stubGlobal('window', undefined)
    const history = createHistory({ initialState: 0, plugins: [keyboardShortcuts()] })
    history.push(1)
    history.destroy()
    expect(history.isDestroyed()).toBe(true)
  })

  it('logs an error thrown during a shortcut instead of throwing from the listener', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const error = new Error('beforeUndo failed')
      const target = new EventTarget()
      const history = createHistory({
        initialState: 0,
        plugins: [
          keyboardShortcuts({ target }),
          {
            name: 'veto',
            version: '1.0.0',
            type: 'optional',
            install() {},
            uninstall() {},
            hooks: {
              beforeUndo: () => {
                throw error
              },
            },
          },
        ],
      })
      history.push(1)

      expect(() => press(target, { key: 'z', ctrlKey: true })).not.toThrow()
      expect(history.getState()).toBe(1)
      expect(errors).toHaveBeenCalledWith('[StateKeeper] Error in keyboard shortcut:', error)
    } finally {
      errors.mockRestore()
    }
  })
})
