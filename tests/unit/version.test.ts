import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { VERSION } from '../../src/index'

describe('VERSION', () => {
  it('matches package.json', () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf8')) as {
      version: string
    }
    expect(VERSION).toBe(manifest.version)
  })
})
