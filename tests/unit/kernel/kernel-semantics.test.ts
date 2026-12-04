import { createHistory, createPatchStrategy, defineCommand } from '../../../src/index'
import type { KernelEvent, Plugin } from '../../../src/types'

interface Counter {
  count: number
}

describe('subscriber semantics', () => {
  it('does not deliver an in-flight event to a handler subscribed during delivery', () => {
    const history = createHistory({ initialState: 0 })
    const seen: string[] = []
    history.on('push', (e) => {
      seen.push(`A${e.state}`)
      if (e.state === 1) history.on('push', (e2) => seen.push(`B${e2.state}`))
    })

    history.push(1)
    expect(seen).toEqual(['A1'])
    history.push(2)
    expect(seen).toEqual(['A1', 'A2', 'B2'])
  })

  it('does not loop when a handler re-subscribes itself during delivery', () => {
    const history = createHistory({ initialState: 0 })
    history.on('push', () => {})
    let calls = 0
    const subscribe = () => {
      const off = history.on('push', () => {
        calls++
        off()
        if (calls < 1000) subscribe()
      })
    }
    subscribe()

    history.push(1)
    expect(calls).toBe(1)
  })

  it('skips a handler unsubscribed by an earlier handler of the same event', () => {
    const history = createHistory({ initialState: 0 })
    const second = vi.fn()
    let offSecond = () => {}
    history.on('push', () => offSecond())
    offSecond = history.on('push', second)

    history.push(1)
    expect(second).not.toHaveBeenCalled()
  })

  it('keeps notifying other handlers and keeps state consistent when one throws', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const history = createHistory({ initialState: 0 })
    const after = vi.fn()
    history.on('state-change', () => {
      throw new Error('boom')
    })
    history.on('state-change', after)

    history.push(1)
    expect(after).toHaveBeenCalledTimes(1)
    expect(history.getState()).toBe(1)
    expect(history.canUndo()).toBe(true)
    expect(errors).toHaveBeenCalled()
    errors.mockRestore()
  })

  it('delivers events of a nested operation after the current ones', () => {
    const history = createHistory({ initialState: 0 })
    const log: string[] = []
    history.on('push', (e) => {
      log.push(`push:${e.state}`)
      if (e.state === 1) history.push(2)
    })
    history.on('state-change', (e) => log.push(`change:${e.state}`))

    history.push(1)
    expect(log).toEqual(['push:1', 'change:1', 'push:2', 'change:2'])
    expect(history.getState()).toBe(2)
  })

  it('last state-change seen by a subscriber matches getState() after nested updates', () => {
    const history = createHistory({ initialState: { count: 0 } })
    let last: Counter | undefined
    history.on('state-change', (e) => {
      last = e.state
      if (e.state.count === 1) history.undo()
    })

    history.push({ count: 1 })
    expect(history.getState()).toEqual({ count: 0 })
    expect(last).toEqual(history.getState())
  })

  it('types the event by its name', () => {
    const history = createHistory<Counter>({ initialState: { count: 0 } })
    const states: number[] = []
    history.on('state-change', (event) => states.push(event.state.count))
    history.on('undo', (event) => states.push(event.position))
    const handler = (event: KernelEvent<Counter>) => states.push(event.timestamp > 0 ? -1 : -2)
    history.on('clear', handler)
    history.off('clear', handler)

    history.push({ count: 4 })
    history.undo()
    history.clear()
    expect(states).toEqual([4, -1, 0, 0])
  })

  it('delivers destroy to listeners even when destroyed from inside a handler', () => {
    const history = createHistory({ initialState: 0 })
    const onDestroy = vi.fn()
    history.on('destroy', onDestroy)
    history.on('push', () => history.destroy())

    history.push(1)
    expect(onDestroy).toHaveBeenCalledTimes(1)
    expect(history.isDestroyed()).toBe(true)
  })
})

describe('immutability of recorded history', () => {
  it('snapshot: mutating the state returned after undo does not corrupt history', () => {
    const history = createHistory({ initialState: { n: 0 } })
    history.push({ n: 1 })
    history.push({ n: 2 })
    history.undo()

    history.getState().n = 999
    history.redo()
    history.undo()
    expect(history.getState()).toEqual({ n: 1 })
  })

  it('snapshot: mutating the state after undoing to the start does not touch the initial state', () => {
    const initialState = { n: 0 }
    const history = createHistory({ initialState })
    history.push({ n: 1 })
    history.undo()

    history.getState().n = 42
    expect(initialState).toEqual({ n: 0 })
    expect(history.getInitialState()).toEqual({ n: 0 })
    history.redo()
    history.undo()
    expect(history.getState()).toEqual({ n: 0 })
  })

  it('snapshot: clear() resets to a copy of the initial state', () => {
    const initialState = { n: 0 }
    const history = createHistory({ initialState })
    history.push({ n: 1 })
    history.clear()
    history.getState().n = 5
    expect(initialState.n).toBe(0)
  })

  it('getState() returns the same reference until the state changes', () => {
    const history = createHistory({ initialState: { n: 0 } })
    history.push({ n: 1 })
    history.undo()
    expect(history.getState()).toBe(history.getState())
  })

  it('patch: mutating a returned state does not rewrite recorded patches', () => {
    const history = createHistory({
      initialState: { items: [] as { a: number }[] },
      strategy: 'patch',
    })
    history.push({ items: [{ a: 1 }] })
    history.undo()
    history.redo()

    history.getState().items[0]!.a = 99
    history.undo()
    history.redo()
    expect(history.getState()).toEqual({ items: [{ a: 1 }] })
  })

  it('patch: mutating the pushed object afterwards does not rewrite recorded patches', () => {
    const history = createHistory({
      initialState: { items: [] as { a: number }[] },
      strategy: 'patch',
    })
    const next = { items: [{ a: 1 }] }
    history.push(next)
    next.items[0]!.a = 50

    history.undo()
    history.redo()
    expect(history.getState()).toEqual({ items: [{ a: 1 }] })
  })
})

describe('history limit', () => {
  it('snapshot: undoing everything stops at the oldest retained state', () => {
    const history = createHistory({ initialState: { n: 0 }, limit: 2 })
    history.push({ n: 1 })
    history.push({ n: 2 })
    history.push({ n: 3 })

    history.undo()
    history.undo()
    expect(history.canUndo()).toBe(false)
    expect(history.getState()).toEqual({ n: 1 })
    history.redo()
    expect(history.getState()).toEqual({ n: 2 })
    expect(history.getInitialState()).toEqual({ n: 0 })
  })

  it('patch: undo after entries were dropped replays from the right base', () => {
    const history = createHistory({
      initialState: { items: [] as string[] },
      limit: 2,
      strategy: 'patch',
    })
    history.push({ items: ['a'] })
    history.push({ items: ['a', 'b'] })
    history.push({ items: ['a', 'b', 'c'] })

    expect(history.undo()).toEqual({ items: ['a', 'b'] })
    expect(history.undo()).toEqual({ items: ['a'] })
    expect(history.redo()).toEqual({ items: ['a', 'b'] })
    expect(history.goTo(1)).toEqual({ items: ['a', 'b', 'c'] })
  })

  it('command: undo after entries were dropped replays from the right base', () => {
    const add = defineCommand<Counter, number>({
      name: 'add',
      execute: (s, n) => ({ count: s.count + n }),
      undo: (s, n) => ({ count: s.count - n }),
    })
    const history = createHistory({ initialState: { count: 0 }, limit: 2, strategy: 'command' })
    const strategy = history.getStrategy()
    for (const n of [1, 10, 100]) {
      history.push(strategy.execute(add, n, history.getState()))
    }

    expect(history.undo()).toEqual({ count: 11 })
    expect(history.undo()).toEqual({ count: 1 })
  })

  it('configure({ limit }) rebases dropped entries too', () => {
    const history = createHistory({ initialState: { items: [] as number[] }, strategy: 'patch' })
    for (const n of [1, 2, 3, 4]) {
      history.push({ items: [...history.getState().items, n] })
    }
    history.configure({ limit: 2 })

    expect(history.getLength()).toBe(2)
    history.goTo(-1)
    expect(history.getState()).toEqual({ items: [1, 2] })
    history.goTo(1)
    expect(history.getState()).toEqual({ items: [1, 2, 3, 4] })
  })

  it('configure({ limit }) after undo keeps the current state reachable', () => {
    for (const strategy of ['snapshot', 'patch', 'command'] as const) {
      const history = createHistory({ initialState: { list: [] as number[] }, strategy, limit: 3 })
      history.push({ list: [0] })
      history.push({ list: [1, 2] })
      history.undo()
      history.undo()
      history.configure({ limit: 1 })

      // The redo entry furthest away is discarded; the current state stays the start
      expect(history.getState()).toEqual({ list: [] })
      expect(history.getPosition()).toBe(-1)
      expect(history.getLength()).toBe(1)
      expect(history.redo()).toEqual({ list: [0] })
      expect(history.goTo(-1)).toEqual({ list: [] })
    }
  })

  it('configure({ limit }) in the middle drops the oldest entries up to the current one', () => {
    const history = createHistory({ initialState: 0 })
    for (const n of [1, 2, 3, 4, 5]) history.push(n)
    history.goTo(0) // state 1
    history.configure({ limit: 2 })

    expect(history.getState()).toBe(1)
    expect(history.getPosition()).toBe(-1)
    expect(history.getHistory().entries.map((entry) => entry.state)).toEqual([2, 3])
  })

  it('configure({ limit }) emits limit-reached for every dropped entry', () => {
    const history = createHistory({ initialState: 0 })
    for (const n of [1, 2, 3]) history.push(n)
    const dropped: unknown[] = []
    history.on('limit-reached', (e) => dropped.push(e.droppedEntry.state))

    history.configure({ limit: 10 })
    expect(dropped).toEqual([])
    history.configure({ limit: 1 })
    expect(dropped).toEqual([1, 2])
  })

  it('emits limit-reached with the dropped entry', () => {
    const history = createHistory({ initialState: 0, limit: 1 })
    const dropped: unknown[] = []
    history.on('limit-reached', (e) => dropped.push(e.droppedEntry.state))
    history.push(1)
    history.push(2)
    expect(dropped).toEqual([1])
  })

  it('clear() after rebasing returns to the real initial state', () => {
    const history = createHistory({ initialState: { n: 0 }, limit: 1 })
    history.push({ n: 1 })
    history.push({ n: 2 })
    history.clear()
    expect(history.getState()).toEqual({ n: 0 })
    history.push({ n: 5 })
    history.undo()
    expect(history.getState()).toEqual({ n: 0 })
  })
})

describe('command strategy through createHistory', () => {
  const increment = defineCommand<Counter, number>({
    name: 'increment',
    execute: (state, amount) => ({ ...state, count: state.count + amount }),
    undo: (state, amount) => ({ ...state, count: state.count - amount }),
  })

  it('runs the README example', () => {
    const history = createHistory({ initialState: { count: 0 }, strategy: 'command' })
    const commandStrategy = history.getStrategy()
    commandStrategy.registerCommand(increment)

    const newState = commandStrategy.execute(increment, 5, history.getState())
    history.push(newState)

    expect(history.getState()).toEqual({ count: 5 })
    const entry = history.getHistory().entries[0]!
    expect(entry.command).toMatchObject({ name: 'increment', payload: 5 })

    history.push(commandStrategy.execute(increment, 2, history.getState()))
    expect(history.undo()).toEqual({ count: 5 })
    expect(history.undo()).toEqual({ count: 0 })
    expect(history.redo()).toEqual({ count: 5 })
    expect(history.redo()).toEqual({ count: 7 })
  })

  it('records plain pushes as snapshots that undo/redo restore', () => {
    const history = createHistory({ initialState: { count: 0 }, strategy: 'command' })
    history.push({ count: 3 })
    history.push(history.getStrategy().execute(increment, 1, history.getState()))

    expect(history.undo()).toEqual({ count: 3 })
    expect(history.undo()).toEqual({ count: 0 })
    expect(history.redo()).toEqual({ count: 3 })
    expect(history.redo()).toEqual({ count: 4 })
  })
  it('records a command executed after setState() so that redo restores the pushed state', () => {
    const history = createHistory({ initialState: { count: 0 }, strategy: 'command' })
    const strategy = history.getStrategy()
    history.push(strategy.execute(increment, 1, history.getState()))
    history.setState({ count: 100 })
    history.push(strategy.execute(increment, 5, history.getState()))

    expect(history.getHistory().entries[1]!.command).toBeUndefined()
    expect(history.undo()).toEqual({ count: 1 })
    expect(history.redo()).toEqual({ count: 105 })
    expect(history.goTo(1)).toEqual({ count: 105 })
  })

  it('leaves position and state untouched when replay fails', () => {
    const history = createHistory({ initialState: { count: 0 }, strategy: 'command' })
    const strategy = history.getStrategy()
    let fail = false
    const flaky = defineCommand<Counter, number>({
      name: 'flaky',
      execute: (s, n) => {
        if (fail) throw new Error('replay failed')
        return { count: s.count + n }
      },
      undo: (s) => s,
    })
    history.push(strategy.execute(flaky, 1, history.getState()))
    history.push(strategy.execute(flaky, 1, history.getState()))
    fail = true

    expect(() => history.undo()).toThrow('replay failed')
    expect(history.getPosition()).toBe(1)
    expect(history.getState()).toEqual({ count: 2 })
    expect(() => history.goTo(0)).toThrow('replay failed')
    expect(history.getPosition()).toBe(1)
  })
})

describe('setState interplay', () => {
  it('patch: redo reproduces exactly the pushed state after setState()', () => {
    const history = createHistory({ initialState: { a: 0, b: 0 }, strategy: 'patch' })
    history.setState({ a: 0, b: 5 })
    history.push({ a: 1, b: 5 })

    history.undo()
    expect(history.getState()).toEqual({ a: 0, b: 0 })
    history.redo()
    expect(history.getState()).toEqual({ a: 1, b: 5 })
  })

  it('patch: redo after setState() restores the recorded next state', () => {
    const history = createHistory({ initialState: { a: 0, b: 0 }, strategy: 'patch' })
    history.push({ a: 1, b: 0 })
    history.undo()
    history.setState({ a: 0, b: 9 })

    expect(history.redo()).toEqual({ a: 1, b: 0 })
  })
})

describe('goTo validation', () => {
  it.each([NaN, 1.5, Infinity, -2, 3])('rejects position %s without moving', (position) => {
    const history = createHistory({ initialState: 0 })
    history.push(1)
    history.push(2)
    history.push(3)
    history.undo()

    expect(history.goTo(position)).toBeNull()
    expect(history.getPosition()).toBe(1)
    expect(history.canUndo()).toBe(true)
    expect(history.canRedo()).toBe(true)
  })

  it('goTo(-1) returns to the initial state', () => {
    const history = createHistory({ initialState: { n: 0 } })
    history.push({ n: 1 })
    expect(history.goTo(-1)).toEqual({ n: 0 })
    expect(history.getPosition()).toBe(-1)
  })
})

describe('plugins', () => {
  it('destroy() releases every plugin even if one uninstall throws', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const uninstalled: string[] = []
    const make = (name: string, fail = false): Plugin<number> => ({
      name,
      version: '1.0.0',
      type: 'optional',
      install() {},
      uninstall() {
        uninstalled.push(name)
        if (fail) throw new Error('uninstall failed')
      },
    })
    const history = createHistory({ initialState: 0, plugins: [make('a', true), make('b')] })

    history.destroy()
    expect(uninstalled).toEqual(['a', 'b'])
    expect(history.isDestroyed()).toBe(true)
    errors.mockRestore()
  })

  it('accepts plugins whose api is typed with an interface', () => {
    interface CounterApi {
      reset(): void
    }
    class ResetPlugin implements Plugin<Counter> {
      readonly name = 'reset'
      readonly version = '1.0.0'
      readonly type = 'optional' as const
      private kernel: { setState(s: Counter): void } | null = null
      api: CounterApi = {
        reset: () => this.kernel?.setState({ count: 0 }),
      }
      install(kernel: { setState(s: Counter): void }) {
        this.kernel = kernel
      }
      uninstall() {
        this.kernel = null
      }
    }
    const history = createHistory<Counter>({
      initialState: { count: 3 },
      plugins: [new ResetPlugin()],
    })
    history.getPlugin<ResetPlugin>('reset')?.api.reset()
    expect(history.getState()).toEqual({ count: 0 })
  })

  it('lets a beforePush hook observe without returning a state', () => {
    const seen: number[] = []
    const history = createHistory({
      initialState: 0,
      plugins: [
        {
          name: 'observer',
          version: '1.0.0',
          type: 'optional',
          install() {},
          uninstall() {},
          hooks: {
            beforePush(state) {
              seen.push(state)
            },
          },
        },
      ],
    })
    history.push(4)
    expect(seen).toEqual([4])
    expect(history.getState()).toBe(4)
  })
})

describe('errors from user callbacks', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('logs a promise rejected by an async handler or after-hook instead of leaving it unhandled', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    try {
      const listenerError = new Error('listener failed')
      const hookError = new Error('hook failed')
      const history = createHistory({
        initialState: 0,
        plugins: [
          {
            name: 'async',
            version: '1.0.0',
            type: 'optional',
            install() {},
            uninstall() {},
            hooks: { afterPush: () => Promise.reject(hookError) as unknown as void },
          },
        ],
      })
      const order: string[] = []
      history.on('push', () => Promise.reject(listenerError) as unknown as void)
      history.on('push', () => void order.push('next handler'))
      history.push(1)
      await tick()
      await tick()

      expect(order).toEqual(['next handler'])
      expect(errors).toHaveBeenCalledWith(
        '[StateKeeper] Error in event handler for push:',
        listenerError
      )
      expect(errors).toHaveBeenCalledWith(
        '[StateKeeper] Error in afterPush hook for async:',
        hookError
      )
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
      errors.mockRestore()
    }
  })

  it('unregister() removes a plugin whose uninstall throws, then rethrows', () => {
    const error = new Error('uninstall failed')
    let hookCalls = 0
    const history = createHistory({ initialState: 0 })
    const events: string[] = []
    history.on('plugin-unregistered', (event) => events.push(event.pluginName))
    history.register({
      name: 'broken',
      version: '1.0.0',
      type: 'optional',
      install() {},
      uninstall() {
        throw error
      },
      hooks: { afterPush: () => void hookCalls++ },
    })

    expect(() => history.unregister('broken')).toThrow(error)
    history.push(1)
    expect(hookCalls).toBe(0)
    expect(history.listPlugins()).toEqual([])
    expect(events).toEqual(['broken'])
  })
})

describe('switching strategy', () => {
  const add = defineCommand<{ list: number[] }, number>({
    name: 'add',
    execute: (state, n) => ({ list: [...state.list, n] }),
    undo: (state) => ({ list: state.list.slice(0, -1) }),
  })
  const strategies = ['snapshot', 'patch', 'command'] as const

  for (const from of strategies) {
    for (const to of strategies) {
      it(`configure({ strategy: '${to}' }) after '${from}' keeps undo/redo working`, () => {
        const history = createHistory({ initialState: { list: [] as number[] }, strategy: from })
        const strategy = history.getStrategy() as {
          execute?: (c: typeof add, n: number, s: { list: number[] }) => { list: number[] }
        }
        for (const n of [1, 2, 3]) {
          history.push(
            from === 'command'
              ? strategy.execute!(add, n, history.getState())
              : { list: [...history.getState().list, n] }
          )
        }
        history.undo()
        const ids = history.getHistory().entries.map((entry) => entry.id)

        history.configure({ strategy: to })

        expect(history.getStrategy().name).toBe(to)
        expect(history.getHistory().entries.map((entry) => entry.id)).toEqual(ids)
        expect(history.getState()).toEqual({ list: [1, 2] })
        expect(history.redo()).toEqual({ list: [1, 2, 3] })
        expect(history.goTo(-1)).toEqual({ list: [] })
        expect(history.goTo(0)).toEqual({ list: [1] })
      })
    }
  }

  it('setStrategy() converts the entries too', () => {
    const history = createHistory({ initialState: { list: [] as number[] } })
    history.push({ list: [1] })
    history.push({ list: [1, 2] })
    history.setStrategy(createPatchStrategy())

    expect(history.getOptions().strategy).toBe('patch')
    expect(history.undo()).toEqual({ list: [1] })
    expect(history.undo()).toEqual({ list: [] })
    expect(history.redo()).toEqual({ list: [1] })
  })

  it('rejects an unknown name and leaves everything unchanged when replay fails', () => {
    const history = createHistory({ initialState: { list: [] as number[] }, strategy: 'command' })
    expect(() => history.configure({ strategy: 'bogus' as never })).toThrow(
      'Unknown strategy: bogus'
    )

    let fail = false
    const flaky = defineCommand<{ list: number[] }, number>({
      name: 'flaky',
      execute: (state, n) => {
        if (fail) throw new Error('replay failed')
        return { list: [...state.list, n] }
      },
      undo: (state) => state,
    })
    history.push(history.getStrategy().execute(flaky, 1, history.getState()))
    fail = true

    expect(() => history.configure({ strategy: 'patch' })).toThrow('replay failed')
    expect(history.getStrategy().name).toBe('command')
    expect(history.getOptions().strategy).toBe('command')
  })
})
