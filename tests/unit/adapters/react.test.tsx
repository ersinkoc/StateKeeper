import { StrictMode } from 'react'
import { act, render, renderHook } from '@testing-library/react'
import { createHistory } from '../../../src/index'
import { useHistory, useHistoryState } from '../../../src/adapters/react'

describe('react adapter', () => {
  it('useHistory renders state and updates on push/undo/redo', () => {
    const history = createHistory({ initialState: { count: 0 } })
    const { result } = renderHook(() => useHistory(history))

    expect(result.current.state).toEqual({ count: 0 })
    expect(result.current.canUndo).toBe(false)

    act(() => result.current.push({ count: 1 }))
    expect(result.current.state).toEqual({ count: 1 })
    expect(result.current.canUndo).toBe(true)
    expect(result.current.position).toBe(0)
    expect(result.current.length).toBe(1)

    act(() => {
      result.current.undo()
    })
    expect(result.current.state).toEqual({ count: 0 })
    expect(result.current.canRedo).toBe(true)

    act(() => {
      result.current.redo()
    })
    expect(result.current.state).toEqual({ count: 1 })

    act(() => {
      result.current.goTo(-1)
    })
    expect(result.current.state).toEqual({ count: 0 })
    act(() => result.current.clear())
    expect(result.current.length).toBe(0)
  })

  it('picks up changes made between render and subscription', () => {
    const history = createHistory({ initialState: 0 })
    function Probe() {
      const state = useHistoryState(history)
      if (state === 0) history.push(1) // change during the first render
      return <span data-testid="value">{state}</span>
    }
    const { getByTestId } = render(<Probe />)
    expect(getByTestId('value').textContent).toBe('1')
  })

  it('useHistoryState does not re-render when only the position changes', () => {
    const history = createHistory({ initialState: { n: 0 } })
    const same = { n: 1 }
    history.push(same)
    let renders = 0
    renderHook(() => {
      renders++
      return useHistoryState(history)
    })
    const before = renders
    act(() => history.configure({ limit: 5 }))
    expect(renders).toBe(before)
  })

  it('unsubscribes on unmount, also under StrictMode double effects', () => {
    const history = createHistory({ initialState: 0 })
    const { unmount } = renderHook(() => useHistory(history), { wrapper: StrictMode })
    act(() => history.push(1))
    unmount()

    // No handlers left behind: pushing after unmount must not warn or throw
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    history.push(2)
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('keeps showing the last state after the history is destroyed', () => {
    const history = createHistory({ initialState: 3 })
    const { result, unmount } = renderHook(() => useHistoryState(history))
    act(() => history.destroy())
    expect(result.current).toBe(3)
    unmount()
  })

  it('returns stable actions for the same history', () => {
    const history = createHistory({ initialState: 0 })
    const { result, rerender } = renderHook(() => useHistory(history))
    const { undo } = result.current
    rerender()
    expect(result.current.undo).toBe(undo)
  })

  it('switches subscriptions when the history instance changes', () => {
    const a = createHistory({ initialState: 'a' })
    const b = createHistory({ initialState: 'b' })
    const { result, rerender } = renderHook(({ h }) => useHistoryState(h), {
      initialProps: { h: a },
    })
    expect(result.current).toBe('a')
    rerender({ h: b })
    expect(result.current).toBe('b')
    act(() => a.push('a2'))
    expect(result.current).toBe('b')
    act(() => b.push('b2'))
    expect(result.current).toBe('b2')
  })

  it('useHistory updates when configure({ limit }) drops entries', () => {
    const history = createHistory({ initialState: 0 })
    for (const n of [1, 2, 3]) history.push(n)
    const { result } = renderHook(() => useHistory(history))
    expect(result.current.length).toBe(3)

    act(() => history.configure({ limit: 1 }))
    expect(result.current.length).toBe(1)
    expect(result.current.position).toBe(0)
  })
})
