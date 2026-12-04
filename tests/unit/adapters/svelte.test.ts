import { get } from 'svelte/store'
import { createHistory } from '../../../src/index'
import { createHistoryStore } from '../../../src/adapters/svelte'
import type { HistorySnapshot } from '../../../src/adapters/svelte'

describe('svelte adapter', () => {
  it('follows the store contract', () => {
    const history = createHistory({ initialState: { count: 0 } })
    const store = createHistoryStore(history)
    const values: HistorySnapshot<{ count: number }>[] = []

    const unsubscribe = store.subscribe((v) => values.push(v))
    expect(values).toHaveLength(1)
    expect(values[0]!.state).toEqual({ count: 0 })

    store.push({ count: 1 })
    expect(values.at(-1)).toMatchObject({ state: { count: 1 }, canUndo: true, canRedo: false })
    store.undo()
    expect(values.at(-1)).toMatchObject({ state: { count: 0 }, canUndo: false, canRedo: true })
    store.redo()
    store.goTo(-1)
    store.clear()
    expect(values.at(-1)).toMatchObject({ length: 0 })

    unsubscribe()
    const count = values.length
    history.push({ count: 5 })
    expect(values).toHaveLength(count)
    expect(get(store).state).toEqual({ count: 5 })
  })

  it('only listens to the history while subscribed and survives destroy', () => {
    const history = createHistory({ initialState: 0 })
    const store = createHistoryStore(history)
    const a: number[] = []
    const b: number[] = []
    const offA = store.subscribe((v) => a.push(v.state))
    const offB = store.subscribe((v) => {
      b.push(v.state)
      if (v.state === 1) offA() // unsubscribe another subscriber during notification
    })

    history.push(1)
    history.push(2)
    expect(a).toEqual([0, 1])
    expect(b).toEqual([0, 1, 2])

    history.destroy()
    offB()
    offB()
  })

  it('keeps notifying the other subscribers when one throws', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const error = new Error('subscriber failed')
      const history = createHistory({ initialState: 0 })
      const store = createHistoryStore(history)
      let initial = true
      store.subscribe(() => {
        if (!initial) throw error
        initial = false
      })
      const seen: number[] = []
      store.subscribe((v) => seen.push(v.state))
      history.push(1)
      history.push(2)

      expect(seen).toEqual([0, 1, 2])
      expect(errors).toHaveBeenCalledWith(
        '[StateKeeper] Error in a history store subscriber:',
        error
      )
    } finally {
      errors.mockRestore()
    }
  })
})
