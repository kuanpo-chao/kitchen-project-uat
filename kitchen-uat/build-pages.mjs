import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const backend = new URL(process.argv[2] || '');
if (backend.protocol !== 'https:' || backend.pathname !== '/' || backend.search || backend.hash) throw new Error('Provide the HTTPS API origin.');
const destination = new URL('../docs/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const name of ['index.html', 'app.js', 'api-client.js', 'image-export.js', 'styles.css', 'brand']) {
  await cp(new URL(`./public/${name}`, import.meta.url), new URL(name, destination), { recursive: true });
}
await writeFile(new URL('api-config.js', destination), `export const apiOrigin = ${JSON.stringify(backend.origin)};\n`);
const version = async name => createHash('sha256').update(await readFile(new URL(name, destination))).digest('hex').slice(0, 12);
let app = await readFile(new URL('app.js', destination), 'utf8');
for (const dependency of ['api-config.js', 'api-client.js', 'image-export.js']) app = app.replace(`'./${dependency}'`, `'./${dependency}?v=${await version(dependency)}'`);
await writeFile(new URL('app.js', destination), app);
let html = await readFile(new URL('index.html', destination), 'utf8');
html = html.replace('src="./app.js"', `src="./app.js?v=${await version('app.js')}"`);
html = html.replace('href="./styles.css"', `href="./styles.css?v=${await version('styles.css')}"`);
await writeFile(new URL('index.html', destination), html);
await writeFile(new URL('.nojekyll', destination), '');
console.log('Built GitHub Pages frontend without internal flow documents.');
