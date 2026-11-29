// Tests: paginación de movimientos (corte entre grupos) y nombres accesibles de campos
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/modales.js','js/movimientos.js','js/cuentas-carga.js','js/metas.js','js/balances-formato.js','js/filtros-busqueda.js','js/movimiento-list-renderer.js','js/pendiente-list-renderer.js','js/render-metricas.js','js/pendientes-transferencias.js','js/accesibilidad.js']);
const { nombreAccesibleDe } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }

const MOVS=[
  {id:1,date:'2026-12-05',name:'A',amount:100,cat:'Mercado',acc:'nequi',txType:'gasto'},
  {id:2,date:'2026-12-05',name:'B',amount:200,cat:'Mercado',acc:'nequi',txType:'gasto'},
  {id:3,date:'2026-12-04',name:'C',amount:50,cat:'Mercado',acc:'nequi',txType:'gasto'}];
test('subtotal del encabezado sale de todo el grupo aunque solo se pinte parte', ()=>{
  const html=new (src.__eval('MovimientoListRenderer'))(MOVS.slice(0,1),'fecha',MOVS).render();
  if(!html.includes(src.__eval('fmtCOP')(300)))throw new Error('el subtotal debía ser 300 (A+B), no solo 100');
});
test('sin lista completa, el subtotal es el de lo pintado', ()=>{
  const html=new (src.__eval('MovimientoListRenderer'))(MOVS.slice(0,1),'fecha').render();
  if(html.includes(src.__eval('fmtCOP')(300)))throw new Error('no debía sumar B');
});

const el = o => ({ id:'', classList:{contains:()=>false}, dataset:{}, placeholder:'', previousElementSibling:null, closest:()=>null, ...o });
test('campo conocido usa su etiqueta fija', ()=>eq(nombreAccesibleDe(el({id:'month-select'})),'Ciclo de pago'));
test('tope del presupuesto nombra la categoría', ()=>eq(nombreAccesibleDe(el({classList:{contains:c=>c==='cap-edit-input'},dataset:{cat:'Arriendo'}})),'Tope mensual de Arriendo'));
test('saldo de cuenta toma el nombre de su tarjeta', ()=>eq(nombreAccesibleDe(el({id:'acc-nequi',closest:()=>({querySelector:()=>({textContent:' Nequi '})})})),'Saldo de Nequi'));

console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
