// Tests: las cuentas creadas por el usuario aparecen en TODOS los selectores de cuenta
// node tests/cuentas-dinamicas.test.js

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const metas = fs.readFileSync(path.join(RAIZ, 'js/metas.js'), 'utf8');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); passed++; }
  catch(e) { console.log(`  ✗ ${name}\n    → ${e.message}`); failed++; }
}
function ok(c, m) { if(!c) throw new Error(m||'falló'); }

// Todo <select> del HTML que lista cuentas reales (contiene la opción de Davivienda).
const selectoresDeCuentas = [...html.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)]
  .filter(m => m[2].includes('value="debito"') && m[2].includes('value="nequi"'))
  .map(m => m[1])
  // 'edit-entry-account' y 'pay-modal-account' se reconstruyen enteros al abrirse, con las dinámicas incluidas
  .filter(id => !['edit-entry-account','pay-modal-account'].includes(id));

console.log('\nSelectores de cuenta del HTML:');
test('se detectaron los selectores esperados', () => {
  for (const id of ['inp-account','express-account','pend-account','tr-origen','tr-destino'])
    ok(selectoresDeCuentas.includes(id), `no se detectó ${id}`);
});

console.log('\nrefreshAllAccountSelectors los cubre todos (regresión: express-account faltaba):');
const listaEnCodigo = (metas.match(/\[('inp-account'[^\]]*)\]\.forEach/) || [])[1] || '';
for (const id of selectoresDeCuentas) {
  test(`"${id}" está en la lista que se refresca`, () => ok(listaEnCodigo.includes(`'${id}'`), `falta '${id}' en refreshAllAccountSelectors`));
}

console.log('\nBolsillo de Media:');
{
  const { cargarFuente } = await import('./helpers/cargar-fuente.js');
  const src = cargarFuente(['js/constantes.js','js/modales.js','js/guardado-core.js','js/metas.js','js/cuentas-carga.js','js/balances-formato.js']);
  const con = (metas, cuentas) => { src.__eval(`goals=${JSON.stringify(metas)}; dynamicAccounts=${JSON.stringify(cuentas)};`); return src.mostrarIdeaBolsilloMedia(); };
  test('se sugiere solo mientras no exista uno', () => {
    ok(con([{name:'Fondo de viaje'}], {}) === true, 'debía sugerirse');
    ok(con([{name:'Media'}], {}) === false, 'ya hay meta');
    ok(con([], {a:{label:'Cámara nueva'}}) === false, 'ya hay cuenta');
  });
  test('la meta de Media lleva la cámara y no confunde otras palabras', () => {
    ok(src.renderDeMeta({name:'Media'}).includes('camara'), 'falta la cámara');
    ok(!src.renderDeMeta({name:'Intermedia'}).includes('camara'), 'confundió Intermedia');
  });
}

console.log(`\n${'─'.repeat(46)}`);
console.log(`  ${passed} passed  |  ${failed} failed`);
if(failed > 0) process.exit(1);
