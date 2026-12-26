// Tests: las cuentas creadas por el usuario aparecen en TODOS los selectores de cuenta
// node tests/cuentas-dinamicas.test.js

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const carga = fs.readFileSync(path.join(RAIZ, 'js/cuentas-carga.js'), 'utf8');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); passed++; }
  catch(e) { console.log(`  ✗ ${name}\n    → ${e.message}`); failed++; }
}
function ok(c, m) { if(!c) throw new Error(m||'falló'); }

// Las listas de cuentas no traen opciones escritas: se llenan con las cuentas del usuario.
const IDS = ['inp-account','express-account','pend-account','tr-origen','tr-destino'];
console.log('\nSelectores de cuenta:');
for (const id of IDS) {
  test(`"${id}" está vacío en el HTML y se llena desde las cuentas`, () => {
    const m = html.match(new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`));
    ok(m && !m[1].includes('<option'), 'trae opciones escritas');
    const lista = carga.slice(carga.indexOf('const SELECTORES_CUENTA'), carga.indexOf('function pintarSelectores'));
    ok(lista.includes(`'${id}'`), 'no está en SELECTORES_CUENTA');
  });
}

console.log('\nBolsillo de Media:');
{
  const { cargarFuente } = await import('./helpers/cargar-fuente.js');
  const src = cargarFuente(['js/constantes.js','js/modales.js','js/guardado-core.js','js/metas.js','js/cuentas-carga.js','js/balances-formato.js']);
  const con = (metas, cuentas) => { src.__eval(`goals=${JSON.stringify(metas)}; dynamicAccounts=${JSON.stringify(cuentas)}; entries=[{cat:'Media · Lentes'}];`); return src.mostrarIdeaBolsilloMedia(); };
  test('se sugiere solo mientras no exista uno', () => {
    ok(con([{name:'Fondo de viaje'}], {}) === true, 'debía sugerirse');
    ok(con([{name:'Media'}], {}) === false, 'ya hay meta');
    ok(con([], {a:{label:'Cámara nueva'}}) === false, 'ya hay cuenta');
    src.__eval(`goals=[]; dynamicAccounts={}; entries=[];`);
    ok(src.mostrarIdeaBolsilloMedia() === false, 'sin gastos de Media no se sugiere');
  });
  test('la meta de Media lleva la cámara y no confunde otras palabras', () => {
    ok(src.renderDeMeta({name:'Media'}).includes('camara'), 'falta la cámara');
    ok(!src.renderDeMeta({name:'Intermedia'}).includes('camara'), 'confundió Intermedia');
  });
}

console.log(`\n${'─'.repeat(46)}`);
console.log(`  ${passed} passed  |  ${failed} failed`);
if(failed > 0) process.exit(1);
