/** Lo que escribes (o llega de fuera) nunca puede convertirse en código en la página. */
import fs from 'node:fs';
import assert from 'node:assert';

let fallos = 0;
function prueba(nombre, fn) {
  try { fn(); console.log('✓ ' + nombre); } catch (e) { fallos++; console.log('✗ ' + nombre + '\n  Error: ' + e.message); }
}
const leer = a => fs.readFileSync(new URL('../' + a, import.meta.url), 'utf8');
const js = fs.readdirSync(new URL('../js/', import.meta.url)).filter(a => a.endsWith('.js')).map(a => ['js/' + a, leer('js/' + a)]);
const buscar = re => js.flatMap(([a, t]) => (t.match(re) || []).map(m => a + ': ' + m));

prueba('ninguna categoría entra sin escapar en el HTML', () => assert.deepStrictEqual(buscar(/>\$\{scat\([^}]*\}</g), []));
prueba('ningún nombre de cuenta entra sin escapar en una lista', () => assert.deepStrictEqual(buscar(/>\$\{ACCOUNTS_META\[\w+\]\.label\}/g), []));
prueba('la página tiene política de contenido y no permite cargar código ajeno', () => {
  const csp = (leer('index.html').match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  assert(/script-src 'self' 'unsafe-inline';/.test(csp), csp);
  assert(/object-src 'none'/.test(csp) && /base-uri 'none'/.test(csp) && /connect-src 'self' https:\/\/\w+\.supabase\.co/.test(csp), csp);
});
prueba('el script de correo compara la dirección exacta de quien envía', () => assert(leer('tools/correo-a-bandeja.gs').includes('direccion !== f.remitente')));
process.exit(fallos);
