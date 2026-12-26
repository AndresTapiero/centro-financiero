// Tests: la lista de bienes del perfil
// node tests/bienes.test.js
import { cargarFuente } from './helpers/cargar-fuente.js';

const src = cargarFuente(['js/constantes.js','js/bienes.js']);
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }

console.log('\nBienes:');
test('descarta lo que no tiene nombre o valor', ()=>eq(
  JSON.parse(JSON.stringify(src.sanearBienes([{id:'a',nombre:' Sofá ',valor:'900000.4'},{id:'b',nombre:'',valor:5},{id:'c',nombre:'x',valor:-1},null]))),
  [{id:'a',nombre:'Sofá',valor:900000}]));
test('un perfil sin la lista da vacío', ()=>eq([src.sanearBienes(undefined).length,src.sanearBienes({}).length],[0,0]));
test('suma los valores', ()=>eq(src.sumarBienes([{valor:2},{valor:3}]),5));

console.log(`\n  ${passed} passed  |  ${failed} failed`);
if(failed)process.exit(1);
