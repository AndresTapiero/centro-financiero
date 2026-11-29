// Tests: pendientes repetidos por mes y borrado de la serie
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/modales.js','js/movimientos.js','js/cuentas-carga.js','js/metas.js','js/balances-formato.js','js/filtros-busqueda.js','js/movimiento-list-renderer.js','js/pendiente-list-renderer.js','js/render-metricas.js','js/pendientes-transferencias.js']);
const { sumarMesesFecha, fechasRepeticion, pendientesSiguientes, conDiaDelMes, mesesEntreCiclos, sumarMesesCiclo, fechaHermano } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }

test('suma meses cruzando año', ()=>eq(sumarMesesFecha('2026-11-15',2),'2027-01-15'));
test('31 de enero + 1 mes cae en el último día de febrero', ()=>eq(sumarMesesFecha('2027-01-31',1),'2027-02-28'));
test('repetición cuenta siempre desde la original (31 ene → 31 mar)', ()=>eq(fechasRepeticion('2027-01-31',3),['2027-01-31','2027-02-28','2027-03-31']));
test('pendientesSiguientes solo trae la misma serie en otros ciclos', ()=>{
  const base={id:'a',name:'Netflix',amount:30000,date:'2026-12-05',acc:'debito',cat:'Suscripciones',isIncome:false};
  src.__fijarTmp=[base,
    {...base,id:'b',date:'2027-01-05'},
    {...base,id:'c',date:'2027-02-05'},
    {...base,id:'d',date:'2027-02-05',name:'Otro'},
    {...base,id:'e',date:'2026-12-20'}];
  src.__eval('pendientes = globalThis.__fijarTmp');
  eq(pendientesSiguientes(base).map(x=>x.id),['b','c']);
});
test('cambiar el día en un mes corto cae en el último día', ()=>eq(conDiaDelMes('2027-02-05',31),'2027-02-28'));
test('cambiar el día conserva año y mes', ()=>eq(conDiaDelMes('2026-12-05',15),'2026-12-15'));
test('meses entre ciclos cruza el año', ()=>eq(mesesEntreCiclos('2026-11','2027-02'),3));
test('sumar ciclos cruza el año', ()=>eq(sumarMesesCiclo('2026-11',3),'2027-02'));
test('restar ciclos', ()=>eq(sumarMesesCiclo('2027-01',-2),'2026-11'));
test('hermano: cambia solo el día dentro de su ciclo', ()=>eq(fechaHermano('2026-12-03',10,0),'2026-12-10'));
test('hermano: día >= 26 cae en el mes anterior del ciclo', ()=>eq(fechaHermano('2026-12-03',27,0),'2026-11-27'));
test('hermano: si la fecha cambió de ciclo, se mueve los mismos ciclos', ()=>eq(fechaHermano('2027-01-03',10,1),'2027-02-10'));
test('hermano: día 31 en mes corto cae al último día', ()=>eq(fechaHermano('2026-12-03',31,0),'2026-11-30'));
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
