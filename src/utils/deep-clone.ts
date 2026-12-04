/**
 * Deep clone a value, handling special types and circular references.
 *
 * Objects keep their prototype, so class instances stay instances of their class (own
 * enumerable string-keyed properties are copied; private `#fields` are not). Built-in and
 * host objects this function does not handle itself (boxed primitives, `Blob`, ...) are
 * copied with `structuredClone` when it is available and can clone them.
 *
 * @param value - The value to clone
 * @returns A deep clone of the value
 */
export function deepClone<T>(value: T): T {
  // Handle primitives and null
  if (value === null || typeof value !== 'object') {
    return value
  }

  return cloneWithCircularCheck(value, new WeakMap())
}

const STANDARD_ERROR_PROTOTYPES = new Set<unknown>(
  [
    Error,
    EvalError,
    RangeError,
    ReferenceError,
    SyntaxError,
    TypeError,
    URIError,
    (globalThis as { AggregateError?: { prototype: unknown } }).AggregateError,
  ].map((ctor) => ctor?.prototype)
)

/** Per prototype: whether `structuredClone` copies its instances as that kind of object. */
const hostPrototypes = new WeakMap<object, boolean>()

/**
 * Clone a built-in or host object this module does not handle itself (boxed primitives,
 * `Blob`, ...) with `structuredClone`. Returns `undefined` when `structuredClone` is missing,
 * rejects the value or would turn it into a plain object (class instances, which are copied
 * property by property instead) or a bare error (errors keep their own properties).
 */
function cloneHostObject(value: object, proto: object): object | undefined {
  if (hostPrototypes.get(proto) === false || typeof structuredClone !== 'function') {
    return undefined
  }
  let result: object
  try {
    result = structuredClone(value)
  } catch {
    hostPrototypes.set(proto, false)
    return undefined
  }
  const resultProto = Object.getPrototypeOf(result) as object | null
  const isHost =
    resultProto !== null &&
    resultProto !== Object.prototype &&
    !STANDARD_ERROR_PROTOTYPES.has(resultProto) &&
    Object.prototype.isPrototypeOf.call(resultProto, value)
  hostPrototypes.set(proto, isHost)
  return isHost ? result : undefined
}

/** Give `result` the prototype of `value` when it differs (subclasses of built-ins). */
function keepPrototype<R extends object>(result: R, value: object, standard: object): R {
  const proto = Object.getPrototypeOf(value) as object | null
  if (proto !== standard) {
    Object.setPrototypeOf(result, proto)
  }
  return result
}

function defineValue(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  })
}

/**
 * Clone with circular reference detection
 */
function cloneWithCircularCheck<T>(value: T, seen: WeakMap<object, unknown>): T {
  if (value === null || typeof value !== 'object') {
    return value
  }

  // Check for circular reference
  const cached = seen.get(value)
  if (cached !== undefined) {
    return cached as T
  }

  // Handle Array
  if (Array.isArray(value)) {
    const length = value.length
    const result: unknown[] = new Array(length)
    seen.set(value, result)
    for (let i = 0; i < length; i++) {
      if (i in value) {
        result[i] = cloneWithCircularCheck(value[i], seen)
      }
    }
    return keepPrototype(result, value, Array.prototype) as T
  }

  // Handle Date
  if (value instanceof Date) {
    const result = new Date(value.getTime())
    seen.set(value, result)
    return keepPrototype(result, value, Date.prototype) as T
  }

  // Handle RegExp
  if (value instanceof RegExp) {
    const result = new RegExp(value.source, value.flags)
    seen.set(value, result)
    return keepPrototype(result, value, RegExp.prototype) as T
  }

  // Handle Map
  if (value instanceof Map) {
    const result = new Map()
    seen.set(value, result)
    value.forEach((val, key) => {
      result.set(cloneWithCircularCheck(key, seen), cloneWithCircularCheck(val, seen))
    })
    return keepPrototype(result, value, Map.prototype) as T
  }

  // Handle Set
  if (value instanceof Set) {
    const result = new Set()
    seen.set(value, result)
    value.forEach((val) => {
      result.add(cloneWithCircularCheck(val, seen))
    })
    return keepPrototype(result, value, Set.prototype) as T
  }

  // Handle ArrayBuffer
  if (value instanceof ArrayBuffer) {
    const result = value.slice(0)
    seen.set(value, result)
    return keepPrototype(result, value, ArrayBuffer.prototype) as T
  }

  // Handle TypedArrays and DataView: the view keeps its offset and length over a copy of its
  // buffer, so views sharing a buffer (and the buffer itself) still share it in the clone
  if (ArrayBuffer.isView(value)) {
    const buffer = cloneWithCircularCheck(value.buffer, seen)
    let result: ArrayBufferView
    let standard: object
    if (value instanceof DataView) {
      result = new DataView(buffer, value.byteOffset, value.byteLength)
      standard = DataView.prototype
    } else {
      // The intrinsic constructor (Uint8Array for a Node Buffer); the prototype is restored below
      const name = Object.prototype.toString.call(value).slice(8, -1)
      const TypedArray = (globalThis as Record<string, unknown>)[name] as new (
        buffer: ArrayBufferLike,
        byteOffset: number,
        length: number
      ) => ArrayBufferView
      result = new TypedArray(buffer, value.byteOffset, (value as unknown as Uint8Array).length)
      standard = Object.getPrototypeOf(result) as object
    }
    seen.set(value, result)
    return keepPrototype(result, value, standard) as T
  }

  const proto = Object.getPrototypeOf(value) as object | null

  // Handle plain objects (fast path)
  if (proto === Object.prototype || proto === null) {
    const result = Object.create(proto) as Record<string, unknown>
    seen.set(value, result)
    const source = value as Record<string, unknown>
    for (const key of Object.keys(source)) {
      const cloned = cloneWithCircularCheck(source[key], seen)
      if (key === '__proto__') {
        defineValue(result, key, cloned)
      } else {
        result[key] = cloned
      }
    }
    return result as T
  }

  // Built-in or host objects with internal slots (boxed primitives, Blob, ...)
  const host = cloneHostObject(value, proto)
  if (host !== undefined) {
    seen.set(value, host)
    return keepPrototype(host, value, Object.getPrototypeOf(host) as object) as T
  }

  // Class instances and other objects: same prototype, own enumerable properties copied
  const result = Object.create(proto) as object
  seen.set(value, result)

  // Errors keep their non-enumerable own properties (message, stack, cause, errors)
  const isError = value instanceof Error
  const source = value as Record<string, unknown>
  for (const key of isError ? Object.getOwnPropertyNames(source) : Object.keys(source)) {
    Object.defineProperty(result, key, {
      value: cloneWithCircularCheck(source[key], seen),
      writable: true,
      enumerable: !isError || Object.prototype.propertyIsEnumerable.call(source, key),
      configurable: true,
    })
  }

  return result as T
}
