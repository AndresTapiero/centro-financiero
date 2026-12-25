// Tests: préstamos (por cobrar), con pago en otra moneda que la del préstamo
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/balances-formato.js','js/render-metricas.js']);
const { aplicadoSugerido, saldoPrestamo, prestamoSaldado, totalPorCobrarCOP, esGastoReal, esIngresoReal, esPrestamo } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
test('misma moneda: lo recibido es lo que se descuenta', ()=>eq(aplicadoSugerido({recibido:500000,monedaPrestamo:'COP',monedaDestino:'COP',trm:4000}),500000));
test('prestado en USD, cobrado en pesos: se convierte con la TRM', ()=>eq(aplicadoSugerido({recibido:400000,monedaPrestamo:'USD',monedaDestino:'COP',trm:4000}),100));
test('prestado en pesos, cobrado en USD', ()=>eq(aplicadoSugerido({recibido:100,monedaPrestamo:'COP',monedaDestino:'USD',trm:4000}),400000));
test('sin TRM no inventa un valor', ()=>eq(aplicadoSugerido({recibido:100,monedaPrestamo:'USD',monedaDestino:'COP',trm:0}),0));
test('saldo = monto − lo aplicado', ()=>eq(saldoPrestamo({monto:200,moneda:'USD',abonos:[{aplicado:100},{aplicado:50.5}]}),49.5));
test('el saldo nunca es negativo', ()=>eq(saldoPrestamo({monto:100,moneda:'USD',abonos:[{aplicado:120}]}),0));
test('queda saldado con un resto de redondeo', ()=>eq(prestamoSaldado({monto:100,moneda:'USD',abonos:[{aplicado:99.995}]}),true));
test('no está saldado si aún falta', ()=>eq(prestamoSaldado({monto:100,moneda:'USD',abonos:[{aplicado:60}]}),false));
test('"dar por saldado" manual cierra el préstamo', ()=>eq(prestamoSaldado({monto:100,moneda:'USD',abonos:[],saldado:true}),true));
test('total por cobrar convierte USD y salta los saldados', ()=>{
  const l=[{monto:200,moneda:'USD',abonos:[{aplicado:100}]},{monto:300000,moneda:'COP',abonos:[]},{monto:50,moneda:'USD',abonos:[],saldado:true}];
  eq(totalPorCobrarCOP(l,4000),700000);
});
test('prestar y cobrar no son gasto ni ingreso tuyo', ()=>{
  const sale={cat:'Préstamo',txType:'gasto',amount:100,acc:'debito'}, entra={cat:'Préstamo',txType:'ingreso',amount:100,acc:'debito'};
  eq([esPrestamo(sale),esGastoReal(sale),esIngresoReal(entra)],[true,false,false]);
});
test('un gasto normal sigue contando', ()=>eq(esGastoReal({cat:'Servicios',txType:'gasto'}),true));
const t=cargarFuente(['js/constantes.js','js/cuentas-carga.js','js/balances-formato.js','js/prestamos.js']);
t.__eval('accounts.davtc=1620000; accounts.debito=500000;');
test('prestar con tarjeta sube la deuda; desde una cuenta baja el saldo', ()=>eq([t.saldoTrasPrestar('davtc',200000),t.saldoTrasPrestar('debito',200000)],[1820000,300000]));
test('con tarjeta no avisa de saldo negativo, solo si pasa el cupo', ()=>{
  eq(t.avisoPrestamo('davtc',5000000),null);
  eq(/cupo/.test(t.avisoPrestamo('davtc',20000000)),true);
  eq(/negativo/.test(t.avisoPrestamo('debito',600000)),true);
});
const P=(plan,aplicados=[],monto=100000)=>({monto,moneda:'COP',abonos:aplicados.map(a=>({aplicado:a})),plan});
const mensual={n:3,cada:'mes',primera:'2027-01-31',base:0};
test('cuotas mensuales desde un día 31', ()=>eq(src.cuotasDePrestamo(P(mensual)).map(c=>c.fecha),['2027-01-31','2027-02-28','2027-03-31']));
test('cada 15 días cruzando el año', ()=>eq(src.cuotasDePrestamo(P({...mensual,cada:'15',primera:'2026-12-20'})).map(c=>c.fecha),['2026-12-20','2027-01-04','2027-01-19']));
test('las cuotas suman la deuda', ()=>eq(src.cuotasDePrestamo(P(mensual)).map(c=>c.valor),[33333,33333,33334]));
test('pago parcial y adelanto llenan en orden', ()=>{
  eq(src.cuotasDePrestamo(P(mensual,[10000])).map(c=>c.falta),[23333,33333,33334]);
  eq(src.proximaCuota(P(mensual,[50000])).falta,16666);
  eq(src.proximaCuota(P(mensual,[100000])),null);
});
test('plan sobre un préstamo ya abonado, y deshacer ese abono', ()=>{
  const plan={...mensual,n:2,base:40000};
  eq(src.cuotasDePrestamo(P(plan,[40000])).map(c=>c.falta),[30000,30000]);
  eq(src.cuotasDePrestamo(P(plan,[])).map(c=>c.falta),[70000,30000]);
});
test('sin plan no hay cuotas', ()=>eq(src.proximaCuota(P(null)),null));
test('la nota dice qué pasa al pagar menos, más o justo', ()=>{
  const p={...P(mensual),persona:'X'};
  const n=v=>t.notaDeCuota(p,v);
  eq([/Quedan \$13\.333/.test(n(20000)),/adelanta \$16\.667/.test(n(50000)),/completa/.test(n(33333)),/más de lo que/.test(n(200000))],[true,true,true,true]);
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
