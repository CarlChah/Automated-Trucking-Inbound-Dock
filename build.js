// Bundles src/ into one self-contained index.html that opens with a double click.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), read = f => readFileSync(join(root, f), 'utf8');
const { outputFiles } = await build({ entryPoints: [join(root, 'src/ui/app.js')], bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none', charset: 'utf8', write: false });
const script = outputFiles[0].text.trim().replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');   // neither may appear inside an inline script
const html = read('src/ui/page.html').replace('/*@@STYLES@@*/', () => read('src/ui/styles.css').trim()).replace('/*@@SCRIPT@@*/', () => script);
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html: ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
