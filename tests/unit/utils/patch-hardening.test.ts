import { applyPatch, createInversePatches } from '../../../src/utils/patch'
import { diff } from '../../../src/utils/diff'
import { deepEqual } from '../../../src/utils/deep-equal'
import { createHistory } from '../../../src/index'
import type { Patch } from '../../../src/types'

describe('applyPatch prototype pollution', () => {
  afterEach(() => {
    delete (Object.prototype as Record<string, unknown>)['polluted']
  })

  it.each<Patch>([
    { op: 'add', path: '/__proto__/polluted', value: 'yes' },
    { op: 'replace', path: '/__proto__/polluted', value: 'yes' },
    { op: 'add', path: '/constructor/prototype/polluted', value: 'yes' },
    { op: 'replace', path: '/a/__proto__/polluted', value: 'yes' },
    { op: 'copy', from: '/a', path: '/__proto__/polluted' },
    { op: 'move', from: '/a', path: '/constructor/prototype/polluted' },
  ])('rejects %o', (patch) => {
    expect(() => applyPatch({ a: {} }, [patch])).toThrow(/Refusing to access/)
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })

  it('stores a "__proto__" key as an own data property instead of changing the prototype', () => {
    const result = applyPatch<Record<string, unknown>>({}, [
      { op: 'add', path: '/__proto__', value: { polluted: 'yes' } },
    ])
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
    expect(Object.prototype.hasOwnProperty.call(result, '__proto__')).toBe(true)
    expect(result['polluted']).toBeUndefined()
  })

  it('keeps data keys named "constructor" usable', () => {
    const prev = { a: 1 }
    const next = { a: 1, constructor: 'value' }
    const patches = diff(prev, next)
    expect(applyPatch(prev, patches)).toEqual(next)
    expect(applyPatch(next, [{ op: 'replace', path: '/constructor', value: 'x' }])).toEqual({
      a: 1,
      constructor: 'x',
    })
  })

  it('does not follow inherited properties when reading', () => {
    expect(() =>
      applyPatch({ a: 1 }, [{ op: 'test', path: '/constructor', value: Object }])
    ).toThrow(/Refusing to access/)
  })
})

describe('applyPatch array indices', () => {
  it.each(['foo', '01', '-1', '1.5', ''])('rejects index %j instead of guessing', (index) => {
    expect(() =>
      applyPatch({ items: [1, 2] }, [{ op: 'remove', path: `/items/${index}` }])
    ).toThrow(/Invalid array index/)
  })

  it('rejects out-of-bounds indices', () => {
    expect(() => applyPatch([1], [{ op: 'add', path: '/5', value: 2 }])).toThrow(/out of bounds/)
    expect(() => applyPatch([1], [{ op: 'remove', path: '/1' }])).toThrow(/out of bounds/)
    expect(() => applyPatch([1], [{ op: 'replace', path: '/1', value: 2 }])).toThrow(
      /out of bounds/
    )
  })

  it('accepts appending at length and with "-"', () => {
    expect(applyPatch([1], [{ op: 'add', path: '/1', value: 2 }])).toEqual([1, 2])
    expect(applyPatch([1], [{ op: 'add', path: '/-', value: 2 }])).toEqual([1, 2])
  })

  it('requires "from" for move and copy', () => {
    expect(() => applyPatch({ a: 1 }, [{ op: 'move', path: '/b' }])).toThrow(/requires a "from"/)
    expect(() => applyPatch({ a: 1 }, [{ op: 'copy', path: '/b' }])).toThrow(/requires a "from"/)
  })

  it('reports traversal through primitives', () => {
    expect(() => applyPatch({ a: 1 }, [{ op: 'add', path: '/a/b/c', value: 1 }])).toThrow(
      /cannot traverse/
    )
  })
})

describe('applyPatch does not alias patch values', () => {
  it('copies inserted values', () => {
    const value = { deep: { n: 1 } }
    const result = applyPatch<{ v?: typeof value }>({}, [{ op: 'add', path: '/v', value }])
    result.v!.deep.n = 2
    expect(value.deep.n).toBe(1)
  })

  it('does not modify the target', () => {
    const target = { list: [1, 2, 3] }
    applyPatch(target, [
      { op: 'remove', path: '/list/0' },
      { op: 'add', path: '/list/-', value: 4 },
    ])
    expect(target).toEqual({ list: [1, 2, 3] })
  })
})

describe('diff', () => {
  it.each([
    [
      [1, 2, 3, 4],
      [1, 2],
    ],
    [[1, 2, 3, 4, 5], []],
    [{ a: [1, 2, 3] }, { a: [9] }],
    [[{ x: 1 }, { x: 2 }, { x: 3 }], [{ x: 5 }]],
  ])('produces patches that turn %j into %j', (prev, next) => {
    const patches = diff(prev, next)
    expect(applyPatch(prev, patches)).toEqual(next)
    expect(applyPatch(next, createInversePatches(patches, prev))).toEqual(prev)
  })

  it('replaces Date, Map, Set and RegExp values instead of reporting no change', () => {
    const cases: [unknown, unknown][] = [
      [{ d: new Date(1) }, { d: new Date(2) }],
      [{ m: new Map([['a', 1]]) }, { m: new Map([['a', 2]]) }],
      [{ s: new Set([1]) }, { s: new Set([2]) }],
      [{ r: /a/ }, { r: /b/ }],
      [{ v: {} }, { v: new Date(0) }],
    ]
    for (const [prev, next] of cases) {
      const patches = diff(prev, next)
      expect(patches).toHaveLength(1)
      expect(patches[0]!.op).toBe('replace')
      expect(applyPatch(prev, patches)).toEqual(next)
    }
  })

  it('ignores inherited members when comparing keys', () => {
    expect(diff<object>({}, { toString: 'x' })).toEqual([
      { op: 'add', path: '/toString', value: 'x' },
    ])
    expect(diff<object>({ toString: 'x' }, {})).toEqual([{ op: 'remove', path: '/toString' }])
  })

  it('patch strategy keeps Date updates across undo/redo', () => {
    const history = createHistory({ initialState: { d: new Date(1) }, strategy: 'patch' })
    history.push({ d: new Date(2) })
    history.undo()
    expect(history.getState().d.getTime()).toBe(1)
    history.redo()
    expect(history.getState().d.getTime()).toBe(2)
  })

  it('patch strategy restores arrays that shrank by several items', () => {
    const history = createHistory({ initialState: { a: [1, 2, 3, 4] }, strategy: 'patch' })
    history.push({ a: [1] })
    history.undo()
    expect(history.getState()).toEqual({ a: [1, 2, 3, 4] })
    history.redo()
    expect(history.getState()).toEqual({ a: [1] })
  })
})

describe('deepEqual with built-ins', () => {
  it.each([
    [new Date(5), {}],
    [new Map(), {}],
    [new Set(), {}],
    [/a/, {}],
    [new Uint8Array(0), {}],
    [new ArrayBuffer(0), {}],
  ])('does not treat %o as equal to a plain object', (a, b) => {
    expect(deepEqual(a, b)).toBe(false)
    expect(deepEqual(b, a)).toBe(false)
  })
})

describe('patch performance', () => {
  it('pushes and replays a 20k-item array in linear time', () => {
    const items = Array.from({ length: 20_000 }, (_, i) => ({ id: i, label: `item ${i}` }))
    const history = createHistory({
      initialState: { items: [] as typeof items },
      strategy: 'patch',
    })

    const start = performance.now()
    history.push({ items })
    history.undo()
    history.redo()
    const elapsed = performance.now() - start

    expect(history.getState().items).toHaveLength(20_000)
    // Quadratic cloning took ~4s for 4k items in 1.0.0; linear work is well under 2s here.
    expect(elapsed).toBeLessThan(2000)
  })
})
