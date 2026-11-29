// Tests: TAM (gasto corporativo reembolsable) no cuenta como gasto ni ingreso propio
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/modales.js','js/movimientos.js','js/cuentas-carga.js','js/metas.js','js/balances-formato.js','js/filtros-busqueda.js']);
const { esGastoReal, esIngresoReal, tamPorReembolsar, esTAM } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const acc='debito';
const G={cat:'TAM',txType:'gasto',amount:500000,acc}, R={cat:'TAM',txType:'ingreso',amount:200000,acc}, N={cat:'Mercado',txType:'gasto',amount:1000,acc};
test('un gasto TAM no es gasto propio', ()=>eq(esGastoReal(G),false));
test('un reembolso TAM no es ingreso propio', ()=>eq(esIngresoReal(R),false));
test('un gasto normal sigue contando', ()=>eq(esGastoReal(N),true));
test('esTAM distingue la categoría', ()=>{ eq(esTAM(G),true); eq(esTAM(N),false); });
test('por reembolsar = pagado - reembolsado', ()=>eq(tamPorReembolsar([G,R,N]),300000));
test('sin TAM no hay nada por reembolsar', ()=>eq(tamPorReembolsar([N]),0));
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
