// Production build: bundles the API (and the shared workspace package, which is TypeScript
// source) into a single ESM file, dist/server.js. Every npm dependency stays external and is
// installed normally in the runtime image, so native modules such as sharp keep working.
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((name) => !name.startsWith('@vetnexa/'));

await build({
  // The server, the photo migration script (storage:migrate), the demo photo script
  // (demo:photos) and the demo wound-check script (demo:assessments), as separate files in dist/.
  entryPoints: {
    server: 'src/server.ts',
    'migrate-uploads': 'src/scripts/migrate-uploads.ts',
    'add-demo-photos': 'src/scripts/add-demo-photos.ts',
    'add-demo-assessments': 'src/scripts/add-demo-assessments.ts',
    'set-password': 'src/scripts/set-password.ts',
  },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  external,
  // Some bundled CommonJS code calls require(); give ESM output a working require.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
