// Tests: el resumen de inversiones que sale de los reportes
// node tests/inversiones.test.js
import { cargarFuente } from './helpers/cargar-fuente.js';

const src = cargarFuente(['js/constantes.js','js/inversiones.js']);
const { resumenInversiones } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const fila=(report_date,c,s,cash,pnl)=>({report_date,portfolio_snapshot:{totalCrypto:c,totalStocks:s,cash,pnl,costBase:100}});

console.log('\nInversiones:');
test('sin reportes no hay resumen', ()=>eq([resumenInversiones([]),resumenInversiones([{report_date:'2026-01-01',portfolio_snapshot:null}])],[null,null]));
test('el total es la suma de las partes y los porcentajes salen de ella', ()=>{
  const r=resumenInversiones([fila('2026-11-29',60,30,10,5)]);
  eq([r.total,r.partes.map(p=>p.pct),r.ganancia],[100,[60,30,10],5]);
});
test('de cada mes cuenta el último reporte; los meses sin reporte quedan a la vista', ()=>{
  const r=resumenInversiones([fila('2026-11-29',50,0,0,7),fila('2026-09-30',40,0,0,10),fila('2026-09-02',30,0,0,2),fila('2026-08-15',20,0,0,1)]);
  eq(r.meses.map(m=>[m.mes,m.valor,m.cambio]),[['2026-11',50,-3],['2026-10',null,null],['2026-09',40,9],['2026-08',20,null]]);
});
test('un reporte viejo sin ganancia no inventa el cambio', ()=>{
  const r=resumenInversiones([fila('2026-11-01',50,0,0,7),fila('2026-10-01',40,0,0,undefined)]);
  eq(r.meses[0].cambio,null);
});
test('cruza de año', ()=>eq(resumenInversiones([fila('2027-01-05',1,1,1,1),fila('2026-12-05',1,1,1,1)]).meses.map(m=>m.mes),['2027-01','2026-12']));

console.log(`\n  ${passed} passed  |  ${failed} failed`);
if(failed)process.exit(1);
