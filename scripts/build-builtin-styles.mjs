/**
 * Generate markpage's built-in styles with the style editor's own compiler
 * (STYLE-ALIGNMENT, « Les styles par défaut », variant B): no browser, the
 * editor's model (src/style-editor/model.ts) runs in Node.
 *
 *   archetypes (src/style-editor/builtins.ts) ──▶ archetypes/<name>.mpstyle-src.json
 *                                            └─▶ src/assets/builtin-styles.json
 *
 * The TypeScript modules are bundled on the fly by esbuild (already a
 * dependency of the build), then imported.
 *
 * Run: npm run build:styles
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

const out = join(tmpdir(), `markpage-builtins-${process.pid}.mjs`);
await build({
  entryPoints: [join(root, 'src', 'style-editor', 'builtins.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'warning',
});
let built;
try {
  built = (await import(pathToFileURL(out).href)).buildBuiltins(version);
} finally {
  rmSync(out, { force: true });
}
const { sources, builtins } = built;

mkdirSync(join(root, 'archetypes'), { recursive: true });
for (const { file, source } of sources) {
  writeFileSync(join(root, 'archetypes', file), JSON.stringify(source, null, 2) + '\n');
}
writeFileSync(join(root, 'src', 'assets', 'builtin-styles.json'), JSON.stringify(builtins, null, 2) + '\n');

console.log(`✓ ${sources.length} sources → archetypes/`);
console.log(`✓ ${builtins.length} built-ins → src/assets/builtin-styles.json`);
for (const b of builtins) console.log(`  · ${b.key.padEnd(20)} ${b.name}`);
