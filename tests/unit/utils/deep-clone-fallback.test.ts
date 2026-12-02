import { deepClone } from '../../../src/utils/deep-clone'

// The manual clone runs when structuredClone is missing or rejects the value
// (for example a state that contains functions).
describe('deepClone fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is used when structuredClone throws, keeping functions by reference', () => {
    const fn = () => 1
    const value = { fn, nested: { n: 1 } }
    const cloned = deepClone(value)
    expect(cloned.fn).toBe(fn)
    expect(cloned.nested).toEqual({ n: 1 })
    expect(cloned.nested).not.toBe(value.nested)
  })

  it('clones built-ins, typed array views and cycles without structuredClone', () => {
    vi.stubGlobal('structuredClone', undefined)
    const buffer = new Uint8Array([1, 2, 3, 4, 5, 6]).buffer
    const view = new Uint8Array(buffer, 2, 2)
    const dataView = new DataView(buffer, 1, 3)
    class Point {
      constructor(public x: number) {}
    }
    const source: Record<string, unknown> = {
      date: new Date(5),
      regex: /a+/gi,
      map: new Map([['k', { v: 1 }]]),
      set: new Set([1, 2]),
      buffer,
      view,
      dataView,
      list: [1, { a: 2 }],
      point: new Point(3),
    }
    source['self'] = source

    const cloned = deepClone(source)
    expect(cloned['self']).toBe(cloned)
    expect(cloned['date']).toEqual(new Date(5))
    expect(cloned['date']).not.toBe(source['date'])
    expect(String(cloned['regex'])).toBe('/a+/gi')
    expect(cloned['map']).toEqual(new Map([['k', { v: 1 }]]))
    expect(cloned['set']).toEqual(new Set([1, 2]))
    expect(new Uint8Array(cloned['buffer'] as ArrayBuffer)).toEqual(
      new Uint8Array([1, 2, 3, 4, 5, 6])
    )
    expect(Array.from(cloned['view'] as Uint8Array)).toEqual([3, 4])
    expect((cloned['dataView'] as DataView).byteLength).toBe(3)
    expect((cloned['dataView'] as DataView).getUint8(0)).toBe(2)
    expect(cloned['list']).toEqual([1, { a: 2 }])
    expect(cloned['point']).toBeInstanceOf(Point)
    expect(deepClone(7)).toBe(7)
  })
})
