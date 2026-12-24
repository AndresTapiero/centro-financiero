// Huella del contenido de css/ y js/: cambia si cambia cualquier archivo
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const raiz = new URL('../../', import.meta.url);
export function versionActual() {
  const h = createHash('sha256');
  for (const d of ['css/', 'js/', 'js/vendor/'])
    for (const f of readdirSync(new URL(d, raiz)).filter(x => /\.(css|js)$/.test(x)).sort())
      h.update(d + f).update(readFileSync(new URL(d + f, raiz)));
  return h.digest('hex').slice(0, 10);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(versionActual());
