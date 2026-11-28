import { build } from 'esbuild';

await build({
  entryPoints: ['src/lib/foods/catalog-worker.ts'],
  outfile: 'public/wasm/catalog-worker.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
});
