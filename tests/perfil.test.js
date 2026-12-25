// Tests: un usuario nuevo arranca vacío; quien ya tiene las cuentas de fábrica no cambia
// node tests/perfil.test.js
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/cuentas-carga.js']);
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const estado=slugs=>JSON.parse(src.__eval(`aplicarPerfil(${JSON.stringify(slugs)}); ajustarTopes(); JSON.stringify([perfilPropio,Object.keys(ACCOUNTS_META).length,Object.keys(CAPS).length>0,accounts.arq])`));
test('usuario sin cuentas: sin cuentas de fábrica ni topes, y en cero', ()=>eq(estado([]),[false,0,false,0]));
test('usuario con una cuenta creada por él: sigue siendo nuevo', ()=>eq(estado(['acc_banco_1a2b']),[false,0,false,0]));
test('con alguna cuenta de fábrica: vuelven las 8 y sus topes', ()=>eq(estado(['debito','acc_media_x']).slice(0,3),[true,8,true]));
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
