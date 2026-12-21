import { cp, mkdir, writeFile } from 'node:fs/promises';
const backend = new URL(process.argv[2] || '');
if (backend.protocol !== 'https:' || backend.pathname !== '/' || backend.search || backend.hash) throw new Error('Provide the HTTPS API origin.');
const destination = new URL('../docs/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const name of ['index.html', 'app.js', 'api-client.js', 'styles.css', 'brand']) {
  await cp(new URL(`./public/${name}`, import.meta.url), new URL(name, destination), { recursive: true });
}
await writeFile(new URL('api-config.js', destination), `export const apiOrigin = ${JSON.stringify(backend.origin)};\n`);
await writeFile(new URL('.nojekyll', destination), '');
console.log('Built GitHub Pages frontend without internal flow documents.');
