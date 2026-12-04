import { vi } from 'vitest'
import { createHistory, createSnapshotStrategy, createCommandStrategy } from '../../src/index'
import { createKernel } from '../../src/kernel'
import type { Plugin, PluginHooks, Kernel, StrategyName } from '../../src/types'
import { applyPatch, createInversePatch } from '../../src/utils/patch'
import { deepEqual } from '../../src/utils/deep-equal'
import { compress, decompress } from '../../src/utils/compress'
import { diff } from '../../src/utils/diff'
import { createSnapshotReader, subscribeToHistory } from '../../src/adapters/shared'
import type { Patch } from '../../src/types'

type State = { count: number }

function hookPlugin(name: string, hooks: PluginHooks<State>): Plugin<State> {
  return { name, version: '1.0.0', type: 'core', install: () => {}, uninstall: () => {}, hooks }
}

describe('plugin hooks', () => {
  it('runs every hook in order with the right arguments', () => {
    const calls: string[] = []
    const plugin = hookPlugin('spy', {
      beforePush: (state, prev) => void calls.push(`beforePush ${prev.count}->${state.count}`),
      afterPush: (entry) => void calls.push(`afterPush ${entry.state.count}`),
      beforeUndo: () => void calls.push('beforeUndo'),
      afterUndo: (state) => void calls.push(`afterUndo ${state.count}`),
      beforeRedo: () => void calls.push('beforeRedo'),
      afterRedo: (state) => void calls.push(`afterRedo ${state.count}`),
      onStateChange: (state, prev) => void calls.push(`change ${prev.count}->${state.count}`),
      onClear: () => void calls.push('clear'),
    })
    const history = createHistory<State>({ initialState: { count: 0 }, plugins: [plugin] })

    history.push({ count: 1 })
    history.undo()
    history.redo()
    history.clear()

    expect(calls).toEqual([
      'beforePush 0->1',
      'afterPush 1',
      'change 0->1',
      'beforeUndo',
      'afterUndo 0',
      'change 1->0',
      'beforeRedo',
      'afterRedo 1',
      'change 0->1',
      'clear',
      'change 1->0',
    ])
  })

  it('lets beforePush replace or cancel the pushed state', () => {
    const history = createHistory<State>({
      initialState: { count: 0 },
      plugins: [
        hookPlugin('clamp', {
          beforePush: (state) => {
            if (state.count < 0) return false
            return state.count > 10 ? { count: 10 } : undefined
          },
        }),
      ],
    })

    history.push({ count: -1 })
    expect(history.getState()).toEqual({ count: 0 })
    expect(history.getLength()).toBe(0)

    history.push({ count: 50 })
    expect(history.getState()).toEqual({ count: 10 })
  })

  it('lets beforeUndo and beforeRedo cancel the operation', () => {
    let allow = false
    const history = createHistory<State>({
      initialState: { count: 0 },
      plugins: [hookPlugin('gate', { beforeUndo: () => allow, beforeRedo: () => allow })],
    })
    history.push({ count: 1 })

    expect(history.undo()).toBeNull()
    expect(history.getState()).toEqual({ count: 1 })

    allow = true
    expect(history.undo()).toEqual({ count: 0 })

    allow = false
    expect(history.redo()).toBeNull()
    expect(history.getState()).toEqual({ count: 0 })
  })

  it('reports errors thrown by after* hooks without breaking the history', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = () => {
      throw new Error('boom')
    }
    const history = createHistory<State>({
      initialState: { count: 0 },
      plugins: [
        hookPlugin('broken', {
          afterPush: boom,
          afterUndo: boom,
          afterRedo: boom,
          onStateChange: boom,
          onClear: boom,
        }),
      ],
    })

    history.push({ count: 1 })
    history.undo()
    history.redo()
    history.clear()

    expect(history.getState()).toEqual({ count: 0 })
    const hooks = error.mock.calls.map((call) => String(call[0]))
    for (const hook of ['afterPush', 'afterUndo', 'afterRedo', 'onStateChange', 'onClear']) {
      expect(hooks.some((message) => message.includes(`Error in ${hook} hook for broken`))).toBe(
        true
      )
    }
    error.mockRestore()
  })

  it('rejects duplicate and unknown plugin names', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    history.register(hookPlugin('one', {}))

    expect(() => history.register(hookPlugin('one', {}))).toThrow(
      'Plugin "one" is already registered'
    )
    expect(() => history.unregister('missing')).toThrow('Plugin "missing" is not registered')
    expect(history.getPlugin('one')?.name).toBe('one')
  })
})

describe('kernel edge cases', () => {
  it('returns null for undo/redo with nothing to do', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    expect(history.undo()).toBeNull()
    expect(history.redo()).toBeNull()
  })

  it('swaps strategies and updates options', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    const strategy = createSnapshotStrategy<State>()
    history.setStrategy(strategy)
    expect(history.getStrategy()).toBe(strategy)

    const plugins = [hookPlugin('noop', {})]
    history.configure({ strategy: 'patch', plugins })
    expect(history.getOptions()).toMatchObject({ strategy: 'patch', plugins, limit: 100 })
  })

  it('ignores emit() and destroy() after destroy and rejects other calls', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    history.destroy()

    expect(() => history.emit({ type: 'clear', timestamp: Date.now() })).not.toThrow()
    expect(() => history.destroy()).not.toThrow()
    expect(() => history.getOptions()).toThrow('Cannot use destroyed kernel')
    expect(() => history.setStrategy(createSnapshotStrategy<State>())).toThrow(
      'Cannot use destroyed kernel'
    )
  })

  it('createKernel() fills in default options', () => {
    const kernel: Kernel<State> = createKernel(createSnapshotStrategy<State>(), {
      initialState: { count: 0 },
    })
    expect(kernel.getOptions()).toMatchObject({ strategy: 'snapshot', limit: 100, plugins: [] })

    const plugins = [hookPlugin('noop', {})]
    const custom = createKernel(createSnapshotStrategy<State>(), {
      initialState: { count: 0 },
      strategy: 'patch',
      limit: 3,
      plugins,
    })
    expect(custom.getOptions()).toMatchObject({ strategy: 'patch', limit: 3, plugins })
  })

  it('createHistory() rejects an unknown strategy', () => {
    expect(() =>
      createHistory({ initialState: 0, strategy: 'nope' as unknown as StrategyName })
    ).toThrow('Unknown strategy: nope')
  })
})

describe('strategy edge cases', () => {
  it('shallow snapshot strategy copies arrays, objects and primitives', () => {
    const strategy = createSnapshotStrategy<unknown>({ deepClone: false })
    const array = [{ a: 1 }]
    const arrayEntry = strategy.createEntry(array, [])
    expect(arrayEntry.state).toEqual(array)
    expect(arrayEntry.state).not.toBe(array)
    expect((arrayEntry.state as unknown[])[0]).toBe(array[0])

    expect(strategy.createEntry(5, 4).state).toBe(5)
  })

  it('command strategy lists commands and keeps metadata on snapshot entries', () => {
    const strategy = createCommandStrategy<State>({ storeInitialState: false })
    strategy.registerCommand({
      name: 'inc',
      execute: (state: State) => ({ count: state.count + 1 }),
      undo: (state: State) => ({ count: state.count - 1 }),
    })
    expect(strategy.listCommands()).toEqual(['inc'])

    const entry = strategy.createEntry({ count: 1 }, { count: 0 }, { description: 'manual' })
    expect(entry.metadata).toEqual({ description: 'manual' })
  })

  it.each(['snapshot', 'command', 'patch'] as const)(
    'class-instance state keeps its prototype after undo/redo (%s strategy)',
    (strategy) => {
      class Point {
        constructor(public x: number) {}
        len(): number {
          return Math.abs(this.x)
        }
      }
      const history = createHistory({ initialState: new Point(0), strategy })
      history.push(new Point(-1))
      history.push(new Point(-2))

      history.undo()
      expect(history.getState()).toBeInstanceOf(Point)
      expect(history.getState().len()).toBe(1)

      history.redo()
      expect(history.getState()).toBeInstanceOf(Point)
      expect(history.getState().len()).toBe(2)
    }
  )
})

describe('JSON patch edge cases', () => {
  it('replaces the root with an add and rejects removing it', () => {
    expect(applyPatch({ a: 1 }, [{ op: 'add', path: '', value: 2 }])).toBe(2)
    expect(() => applyPatch({ a: 1 }, [{ op: 'remove', path: '' }])).toThrow('Cannot remove root')
  })

  it('rejects writes through primitives', () => {
    expect(() => applyPatch({ a: 1 }, [{ op: 'add', path: '/a/b', value: 1 }])).toThrow(
      'Cannot add to non-object/array'
    )
    expect(() => applyPatch({ a: 1 }, [{ op: 'remove', path: '/a/b' }])).toThrow(
      'Cannot remove from non-object/array'
    )
    expect(() => applyPatch({ a: 1 }, [{ op: 'replace', path: '/a/b', value: 1 }])).toThrow(
      'Cannot replace in non-object/array'
    )
  })

  it('rejects unknown operations', () => {
    const bad = { op: 'bogus', path: '/a' } as unknown as Patch
    expect(() => applyPatch({ a: 1 }, [bad])).toThrow('Unknown patch operation: bogus')
    expect(() => createInversePatch(bad, { a: 1 })).toThrow('Unknown patch operation: bogus')
  })

  it.each<[unknown, unknown, boolean]>([
    [{ x: [1, { y: 2 }] }, { x: [1, { y: 2 }] }, true],
    [null, null, true],
    [{ x: null }, { x: 1 }, false],
    [{ x: 1 }, { x: '1' }, false],
    [{ x: 1 }, { x: 2 }, false],
    [[1, 2], [1, 2, 3], false],
    [[1, 2], [1, 3], false],
    [[1], { 0: 1 }, false],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    [{ a: { b: 1 } }, { a: { b: 2 } }, false],
  ])('test op compares %j with %j', (actual, expected, equal) => {
    const run = () => applyPatch({ v: actual }, [{ op: 'test', path: '/v', value: expected }])
    if (equal) expect(run).not.toThrow()
    else expect(run).toThrow('Test failed at path /v')
  })

  it('test op treats missing keys as undefined', () => {
    expect(() => applyPatch({}, [{ op: 'test', path: '/missing', value: undefined }])).not.toThrow()
  })

  it('diff replaces the root when types differ', () => {
    expect(diff<unknown>(1, 'one')).toEqual([{ op: 'replace', path: '/', value: 'one' }])
  })
})

describe('deepEqual edge cases', () => {
  it('compares Maps, Sets and binary data by content', () => {
    expect(
      deepEqual(
        new Map([[1, 'a']]),
        new Map([
          [1, 'a'],
          [2, 'b'],
        ])
      )
    ).toBe(false)
    expect(deepEqual(new Map([[1, 'a']]), new Map([[2, 'a']]))).toBe(false)
    expect(deepEqual(new Set([1]), new Set([1, 2]))).toBe(false)
    expect(deepEqual(new Uint8Array([1, 2]).buffer, new Uint8Array([1, 3]).buffer)).toBe(false)
    expect(deepEqual(new Uint8Array([1]), new Int8Array([1]))).toBe(false)
    expect(deepEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false)
    expect(deepEqual({ a: 1, b: 2 }, { a: 1, c: 2 })).toBe(false)
  })

  it('handles a cycle that is only seen on one side', () => {
    const shared: Record<string, unknown> = {}
    const a = { x: {}, y: {} }
    const b = { x: shared, y: shared }
    expect(deepEqual(a, b)).toBe(false)
  })
})

describe('compress edge cases', () => {
  it.each(['€', 'a€', 'ab€€c€😀', 'é'.repeat(3) + '中文字符'.repeat(20), 'xyz'.repeat(200) + 'Ω'])(
    'round-trips %s',
    (input) => {
      expect(decompress(compress(input))).toBe(input)
    }
  )

  it('returns an empty string for truncated or invalid input', () => {
    expect(decompress('A')).toBe('')
  })
})

describe('adapter snapshot helpers', () => {
  it('keeps the last snapshot after destroy and throws without one', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    const read = createSnapshotReader(history)
    const snapshot = read()
    history.destroy()
    expect(read()).toBe(snapshot)

    const other = createHistory<State>({ initialState: { count: 0 } })
    const readOther = createSnapshotReader(other)
    other.destroy()
    expect(() => readOther()).toThrow('Cannot read a destroyed history')
  })

  it('subscribing to a destroyed history is a no-op', () => {
    const history = createHistory<State>({ initialState: { count: 0 } })
    history.destroy()
    const onChange = vi.fn()
    const unsubscribe = subscribeToHistory(history, onChange)
    expect(() => unsubscribe()).not.toThrow()
    expect(onChange).not.toHaveBeenCalled()
  })
})
