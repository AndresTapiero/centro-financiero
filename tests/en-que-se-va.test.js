// Tests: el gasto por familia de «En qué se te va la plata»
// node tests/en-que-se-va.test.js
import { cargarFuente } from './helpers/cargar-fuente.js';

const src = cargarFuente(['js/constantes.js','js/en-que-se-va.js']);
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const plano=x=>JSON.parse(JSON.stringify(x));

console.log('\nEn qué se va:');
test('agrupa por familia y ordena de mayor a menor', ()=>eq(
  plano(src.gastoPorFamilia({'Salud':50,'Vehículo · Taller':40,'Vehículo · Gasolina':30,'Ropa':0})),
  [{nombre:'Vehículo',cats:['Vehículo · Taller','Vehículo · Gasolina'],total:70},{nombre:'Salud',cats:['Salud'],total:50}]));
test('cuenta las filas que hacen la mitad', ()=>eq([src.filasHastaLaMitad([{total:60},{total:40}],100),src.filasHastaLaMitad([{total:30},{total:30},{total:40}],100)],[1,2]));
test('un gasto muy pequeño no sale como 0%', ()=>eq([src.porcentajeDe(1,1000),src.porcentajeDe(250,1000)],['<1%','25%']));

console.log(`\n  ${passed} passed  |  ${failed} failed`);
if(failed)process.exit(1);
