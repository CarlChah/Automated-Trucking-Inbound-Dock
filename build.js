// Bundles src/ into one self-contained index.html that opens with a double click. No packages needed.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), read = f => readFileSync(join(root, f), 'utf8');
const modules = new Map();   // file → code, in dependency order

// Each module becomes a function that returns its exports, so names in different files cannot clash.
function add(file) {
  if (modules.has(file)) return;
  let code = read(file); const names = [];
  code = code.replace(/^import \{([^}]+)\} from '([^']+)';$/gm, (_, list, from) => {
    const dep = relative(root, join(root, dirname(file), from)).replaceAll('\\', '/'); add(dep);
    return `const {${list}} = modules['${dep}'];`;
  });
  code = code.replace(/^export (const|function|class) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  if (/^(import|export) /m.test(code)) throw new Error(`${file}: only named one-line imports and inline exports are supported`);
  modules.set(file, `modules['${file}'] = (() => {\n${code}return { ${names.join(', ')} };\n})();`);
}
add('src/ui/app.js');

const script = `'use strict';\nconst modules = {};\n${[...modules.values()].join('\n')}`;
const html = read('src/ui/page.html').replace('/*@@STYLES@@*/', () => read('src/ui/styles.css')).replace('/*@@SCRIPT@@*/', () => script);
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html: ${Math.round(html.length / 1024)} KB from ${modules.size} modules`);
