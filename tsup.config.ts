import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'plugins/index': 'src/plugins/index.ts',
    'react/index': 'src/adapters/react/index.ts',
    'vue/index': 'src/adapters/vue/index.ts',
    'svelte/index': 'src/adapters/svelte/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  // Entries share one copy of common code (utils, adapter helpers) instead of bundling
  // their own, so module state and instanceof checks agree across subpath imports.
  splitting: true,
  treeshake: true,
  minify: false,
  external: ['react', 'react-dom', 'vue', 'svelte', 'svelte/store'],
})
