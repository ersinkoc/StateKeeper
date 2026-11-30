import { effectScope, nextTick, watch } from 'vue'
import { createHistory } from '../../../src/index'
import { useHistory } from '../../../src/adapters/vue'

describe('vue adapter', () => {
  it('exposes reactive state and actions', async () => {
    const history = createHistory({ initialState: { count: 0 } })
    const scope = effectScope()
    const api = scope.run(() => useHistory(history))!
    const seen: number[] = []
    scope.run(() => watch(api.state, (s) => seen.push(s.count)))

    api.push({ count: 1 })
    await nextTick()
    expect(api.state.value).toEqual({ count: 1 })
    expect(api.canUndo.value).toBe(true)
    expect(api.canRedo.value).toBe(false)
    expect(api.position.value).toBe(0)
    expect(api.length.value).toBe(1)

    api.undo()
    await nextTick()
    expect(api.state.value).toEqual({ count: 0 })
    expect(api.canRedo.value).toBe(true)
    api.redo()
    api.goTo(-1)
    api.clear()
    await nextTick()
    expect(api.length.value).toBe(0)
    expect(seen.length).toBeGreaterThan(0)
    scope.stop()
  })

  it('stops listening when the scope is disposed', () => {
    const history = createHistory({ initialState: 0 })
    const scope = effectScope()
    const api = scope.run(() => useHistory(history))!
    scope.stop()

    history.push(1)
    expect(api.state.value).toBe(0)
  })

  it('works outside a scope with a manual stop()', () => {
    const history = createHistory({ initialState: 0 })
    const api = useHistory(history)
    history.push(1)
    expect(api.state.value).toBe(1)
    api.stop()
    api.stop()
    history.push(2)
    expect(api.state.value).toBe(1)
    history.destroy()
  })
})
