import { deepClone } from '../../../src/utils/deep-clone'

describe('deepClone', () => {
  it('should clone primitives', () => {
    expect(deepClone(42)).toBe(42)
    expect(deepClone('hello')).toBe('hello')
    expect(deepClone(true)).toBe(true)
    expect(deepClone(null)).toBe(null)
    expect(deepClone(undefined)).toBe(undefined)
  })

  it('should clone plain objects', () => {
    const obj = { a: 1, b: { c: 2 } }
    const cloned = deepClone(obj)

    expect(cloned).toEqual(obj)
    expect(cloned).not.toBe(obj)
    expect(cloned.b).not.toBe(obj.b)
  })

  it('should clone Date objects', () => {
    const date = new Date('2025-12-28')
    const cloned = deepClone(date)

    expect(cloned).toEqual(date)
    expect(cloned).not.toBe(date)
    expect(cloned.getTime()).toBe(date.getTime())
  })

  it('should clone RegExp objects', () => {
    const regex = /test/gi
    const cloned = deepClone(regex)

    expect(cloned).toEqual(regex)
    expect(cloned).not.toBe(regex)
    expect(cloned.source).toBe(regex.source)
    expect(cloned.flags).toBe(regex.flags)
  })

  it('should clone Map objects', () => {
    const map = new Map([
      ['a', 1],
      ['b', 2],
    ])
    const cloned = deepClone(map)

    expect(cloned).toEqual(map)
    expect(cloned).not.toBe(map)
    expect(cloned.get('a')).toBe(1)
  })

  it('should clone Set objects', () => {
    const set = new Set([1, 2, 3])
    const cloned = deepClone(set)

    expect(cloned).toEqual(set)
    expect(cloned).not.toBe(set)
    expect(cloned.has(2)).toBe(true)
  })

  it('should clone ArrayBuffer', () => {
    const buffer = new ArrayBuffer(8)
    const view = new Uint8Array(buffer)
    view[0] = 255

    const cloned = deepClone(buffer)

    expect(cloned).not.toBe(buffer)
    expect(cloned.byteLength).toBe(buffer.byteLength)
    expect(new Uint8Array(cloned)[0]).toBe(255)
  })

  it('should clone TypedArrays', () => {
    const arr = new Uint8Array([1, 2, 3])
    const cloned = deepClone(arr)

    expect(cloned).toEqual(arr)
    expect(cloned).not.toBe(arr)
    expect(cloned[1]).toBe(2)
  })

  it('should clone arrays', () => {
    const arr = [1, 2, { a: 3 }]
    const cloned = deepClone(arr)

    expect(cloned).toEqual(arr)
    expect(cloned).not.toBe(arr)
    expect(cloned[2]).not.toBe(arr[2])
  })

  it('should clone nested objects', () => {
    const obj = {
      a: 1,
      b: {
        c: 2,
        d: {
          e: 3,
        },
      },
    }
    const cloned = deepClone(obj)

    expect(cloned).toEqual(obj)
    expect(cloned).not.toBe(obj)
    expect(cloned.b).not.toBe(obj.b)
    expect(cloned.b.d).not.toBe(obj.b.d)
  })

  it('should handle circular references', () => {
    const obj: any = { a: 1 }
    obj.self = obj

    const cloned = deepClone(obj)

    expect(cloned.a).toBe(1)
    expect(cloned.self).toBe(cloned)
  })

  it('keeps the prototype of class instances, nested or not', () => {
    class Point {
      constructor(public x: number) {}
      len(): number {
        return Math.abs(this.x)
      }
    }

    const point = new Point(-3)
    const cloned = deepClone(point)
    expect(cloned).toBeInstanceOf(Point)
    expect(cloned).not.toBe(point)
    expect(cloned.len()).toBe(3)

    const nested = deepClone({ points: [new Point(1)], byId: new Map([['a', new Point(2)]]) })
    expect(nested.points[0]).toBeInstanceOf(Point)
    expect(nested.byId.get('a')).toBeInstanceOf(Point)
  })

  it('keeps errors, subclasses of built-ins and null-prototype objects', () => {
    class AppError extends Error {
      code = 'E_APP'
    }
    class Registry extends Map<string, number> {}

    const original = new AppError('failed')
    // Non-enumerable, like the `cause` set by `new Error(message, { cause })`
    Object.defineProperty(original, 'cause', {
      value: { id: 1 },
      writable: true,
      configurable: true,
    })
    const error = deepClone(original)
    expect(error).toBeInstanceOf(AppError)
    expect(error.message).toBe('failed')
    expect(error.code).toBe('E_APP')
    expect((error as unknown as { cause: unknown }).cause).toEqual({ id: 1 })
    expect(Object.keys(error)).toEqual(['code'])

    const registry = deepClone(new Registry([['a', 1]]))
    expect(registry).toBeInstanceOf(Registry)
    expect(registry.get('a')).toBe(1)

    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { a: { b: 1 } })
    const clonedBare = deepClone(bare)
    expect(Object.getPrototypeOf(clonedBare)).toBeNull()
    expect(clonedBare['a']).toEqual({ b: 1 })
    expect(clonedBare['a']).not.toBe(bare['a'])
  })

  it('still clones what structuredClone handled: boxed primitives, shared buffers, holes, own __proto__ keys', () => {
    const buffer = new Uint8Array([1, 2, 3, 4]).buffer
    const source = {
      boxed: Object(5) as number,
      big: 10n,
      buffer,
      view: new Uint8Array(buffer, 1, 2),
      // eslint-disable-next-line no-sparse-arrays -- the hole is what is being tested
      sparse: [1, , 3],
      json: JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>,
    }
    const cloned = deepClone(source)
    expect(cloned.boxed).toBeInstanceOf(Number)
    expect(Number(cloned.boxed)).toBe(5)
    expect(cloned.big).toBe(10n)
    expect(cloned.view.buffer).toBe(cloned.buffer)
    expect(cloned.buffer).not.toBe(buffer)
    expect(Array.from(cloned.view)).toEqual([2, 3])
    expect(1 in cloned.sparse).toBe(false)
    expect(Object.getPrototypeOf(cloned.json)).toBe(Object.prototype)
    expect(Object.keys(cloned.json)).toEqual(['__proto__'])
  })

  it('should handle mixed types', () => {
    const obj = {
      num: 42,
      str: 'hello',
      bool: true,
      null: null,
      date: new Date(),
      regex: /test/,
      arr: [1, 2, 3],
      nested: { a: 1 },
    }

    const cloned = deepClone(obj)

    expect(cloned).toEqual(obj)
    expect(cloned).not.toBe(obj)
    expect(cloned.date).not.toBe(obj.date)
    expect(cloned.regex).not.toBe(obj.regex)
    expect(cloned.arr).not.toBe(obj.arr)
    expect(cloned.nested).not.toBe(obj.nested)
  })
})
