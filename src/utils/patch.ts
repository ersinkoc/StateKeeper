import type { Patch } from '../types'
import { deepClone } from './deep-clone'
import { parsePath } from './diff'

/**
 * Path segments that would reach `Object.prototype` (or a constructor's prototype)
 * instead of the state itself. JSON Patch paths can come from persisted or remote data,
 * so they are rejected rather than followed.
 */
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

const hasOwn = (target: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(target, key)

/**
 * Apply JSON Patch operations to a value (RFC 6902)
 *
 * The target is cloned once and the operations are applied to that private copy, so the
 * cost is linear in the size of the target plus the number of operations.
 *
 * @param target - The target value to patch
 * @param patches - Array of patch operations
 * @returns New patched value (the target is not modified)
 * @throws If a path is invalid, points through a non-container, uses an invalid array
 *   index, or contains `__proto__` / `constructor` / `prototype` as an inherited segment
 */
export function applyPatch<T>(target: T, patches: Patch[]): T {
  let result = deepClone(target)

  for (const patch of patches) {
    result = applyOperation(result, patch)
  }

  return result
}

/**
 * Apply a single patch operation to `target` in place (the root may be replaced, so the
 * new root is returned). Callers must pass a value they own.
 */
function applyOperation<T>(target: T, patch: Patch): T {
  switch (patch.op) {
    case 'add':
      return applyAdd(target, patch.path, deepClone(patch.value))
    case 'remove':
      return applyRemove(target, patch.path)
    case 'replace':
      return applyReplace(target, patch.path, deepClone(patch.value))
    case 'move':
      return applyMove(target, requireFrom(patch), patch.path)
    case 'copy':
      return applyCopy(target, requireFrom(patch), patch.path)
    case 'test':
      applyTest(target, patch.path, patch.value)
      return target
    default:
      throw new Error(`Unknown patch operation: ${String((patch).op)}`)
  }
}

function requireFrom(patch: Patch): string {
  if (typeof patch.from !== 'string') {
    throw new Error(`Patch operation "${patch.op}" requires a "from" path`)
  }
  return patch.from
}

/**
 * Parse an array index segment. Only canonical non-negative integers are accepted
 * (`'-'` is handled by the caller for `add`).
 */
function parseIndex(segment: string, path: string, max: number): number {
  if (!/^(0|[1-9]\d*)$/.test(segment)) {
    throw new Error(`Invalid array index "${segment}" at path: ${path}`)
  }
  const index = Number(segment)
  if (index > max) {
    throw new Error(`Array index ${index} out of bounds at path: ${path}`)
  }
  return index
}

/**
 * Set an own property. `__proto__` is defined as a data property so it can never
 * replace the object's prototype.
 */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    })
  } else {
    target[key] = value
  }
}

function assertSafeKey(target: object, key: string, path: string): void {
  if (FORBIDDEN_SEGMENTS.has(key) && !hasOwn(target, key)) {
    throw new Error(`Refusing to access "${key}" at path: ${path}`)
  }
}

/**
 * Apply 'add' operation
 */
function applyAdd<T>(target: T, path: string, value: unknown): T {
  const segments = parsePath(path)

  if (segments.length === 0) {
    return value as T
  }

  const parent = getParent(target, segments, path)
  const key = segments[segments.length - 1]!

  if (Array.isArray(parent)) {
    const index = key === '-' ? parent.length : parseIndex(key, path, parent.length)
    parent.splice(index, 0, value)
  } else if (typeof parent === 'object' && parent !== null) {
    setOwn(parent as Record<string, unknown>, key, value)
  } else {
    throw new Error(`Cannot add to non-object/array at path: ${path}`)
  }

  return target
}

/**
 * Apply 'remove' operation
 */
function applyRemove<T>(target: T, path: string): T {
  const segments = parsePath(path)

  if (segments.length === 0) {
    throw new Error('Cannot remove root')
  }

  const parent = getParent(target, segments, path)
  const key = segments[segments.length - 1]!

  if (Array.isArray(parent)) {
    const index = parseIndex(key, path, parent.length - 1)
    parent.splice(index, 1)
  } else if (typeof parent === 'object' && parent !== null) {
    delete (parent as Record<string, unknown>)[key]
  } else {
    throw new Error(`Cannot remove from non-object/array at path: ${path}`)
  }

  return target
}

/**
 * Apply 'replace' operation
 */
function applyReplace<T>(target: T, path: string, value: unknown): T {
  const segments = parsePath(path)

  if (segments.length === 0) {
    return value as T
  }

  const parent = getParent(target, segments, path)
  const key = segments[segments.length - 1]!

  if (Array.isArray(parent)) {
    const index = parseIndex(key, path, parent.length - 1)
    parent[index] = value
  } else if (typeof parent === 'object' && parent !== null) {
    setOwn(parent as Record<string, unknown>, key, value)
  } else {
    throw new Error(`Cannot replace in non-object/array at path: ${path}`)
  }

  return target
}

/**
 * Apply 'move' operation
 */
function applyMove<T>(target: T, from: string, path: string): T {
  const value = getValue(target, from)
  const result = applyRemove(target, from)
  return applyAdd(result, path, value)
}

/**
 * Apply 'copy' operation
 */
function applyCopy<T>(target: T, from: string, path: string): T {
  const value = getValue(target, from)
  return applyAdd(target, path, deepClone(value))
}

/**
 * Apply 'test' operation
 */
function applyTest<T>(target: T, path: string, value: unknown): void {
  const actual = getValue(target, path)

  if (!deepEqual(actual, value)) {
    throw new Error(`Test failed at path ${path}`)
  }
}

/**
 * Step from a container to one of its children, following own properties only.
 */
function step(current: unknown, segment: string, path: string): unknown {
  if (Array.isArray(current)) {
    return current[parseIndex(segment, path, current.length - 1)]
  }
  if (typeof current === 'object' && current !== null) {
    assertSafeKey(current, segment, path)
    return hasOwn(current, segment) ? (current as Record<string, unknown>)[segment] : undefined
  }
  throw new Error(`Invalid path: cannot traverse through ${typeof current} at path: ${path}`)
}

/**
 * Get parent object/array for a path
 */
function getParent(target: unknown, segments: string[], path: string): unknown {
  let current = target

  for (let i = 0; i < segments.length - 1; i++) {
    current = step(current, segments[i]!, path)
  }

  // The last segment is written as an own property (see setOwn) or deleted (which never
  // touches inherited properties), so data keys named "constructor" stay usable.
  return current
}

/**
 * Get value at a path
 */
function getValue(target: unknown, path: string): unknown {
  const segments = parsePath(path)

  let current = target
  for (const segment of segments) {
    current = step(current, segment, path)
  }

  return current
}

/**
 * Deep equal check (imported from deep-equal, but inlined here to avoid circular deps during build)
 */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null) return a === b
  if (typeof a !== typeof b) return false
  if (typeof a !== 'object') return false

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false
    }
    return true
  }

  if (Array.isArray(a) !== Array.isArray(b)) return false

  const keysA = Object.keys(a)
  const keysB = Object.keys(b as object)
  if (keysA.length !== keysB.length) return false

  for (const key of keysA) {
    if (!deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) {
      return false
    }
  }

  return true
}

/**
 * Create an inverse patch for undo operations
 * @param patch - The original patch
 * @param originalTarget - The target before the patch was applied
 * @returns Inverse patch
 */
export function createInversePatch(patch: Patch, originalTarget: unknown): Patch {
  switch (patch.op) {
    case 'add':
      return { op: 'remove', path: patch.path }

    case 'remove': {
      const value = deepClone(getValue(originalTarget, patch.path))
      return { op: 'add', path: patch.path, value }
    }

    case 'replace': {
      const value = deepClone(getValue(originalTarget, patch.path))
      return { op: 'replace', path: patch.path, value }
    }

    case 'move':
      return { op: 'move', from: patch.path, path: requireFrom(patch) }

    case 'copy':
      return { op: 'remove', path: patch.path }

    case 'test':
      return patch

    default:
      throw new Error(`Unknown patch operation: ${String((patch).op)}`)
  }
}

/**
 * Create inverse patches for an array of patches
 * @param patches - Original patches
 * @param originalTarget - Target before patches were applied
 * @returns Array of inverse patches in reverse order
 */
export function createInversePatches(patches: Patch[], originalTarget: unknown): Patch[] {
  const inversePatches: Patch[] = []
  // One private copy, updated in place, keeps this linear in the number of patches.
  let currentTarget = deepClone(originalTarget)

  for (const patch of patches) {
    inversePatches.push(createInversePatch(patch, currentTarget))
    currentTarget = applyOperation(currentTarget, patch)
  }

  return inversePatches.reverse()
}
