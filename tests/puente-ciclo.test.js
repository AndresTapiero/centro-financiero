// Tests: el resumen cuadra, los pagos de tarjeta no son gasto, y revertir respeta la moneda
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/modales.js','js/guardado-core.js','js/movimientos.js','js/cuentas-carga.js','js/metas.js','js/balances-formato.js','js/filtros-busqueda.js']);
const { __eval, puenteDelCiclo, esGastoReal, cicloActual, todayStr } = src;
let passed=0, failed=0;
async function test(n,f){ try{ await f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const d=todayStr();
const estado=(entries,extra='')=>{ src.__E=entries; __eval(`entries=globalThis.__E; goals=[]; accounts={nequi:0,debito:3000000,nu:0,lulo:0,arq:100,ontop:0,trm:4000,davtc:0,rappitc:0}; ${extra}`); };

await test('pagar la tarjeta no es gasto; la compra sí', ()=>{
  eq(esGastoReal({cat:'Pago Deuda',txType:'gasto',acc:'debito'}),false);
  eq(esGastoReal({cat:'Ropa',txType:'gasto',acc:'davtc'}),true);
});
await test('el puente suma exacto y separa cada concepto', ()=>{
  const m=(cat,amount,txType='gasto',acc='debito')=>({date:d,name:'x',cat,amount,txType,acc});
  estado([m('Ingreso · Salario',5000000,'ingreso'),m('Arriendo',1600000),m('Ropa',200000,'gasto','davtc'),m('Pago Deuda',800000),
    {...m('Transferencia',500000),name:'T a'},{...m('Transferencia',500000,'ingreso','lulo'),name:'T a'},m('TAM',100000)]);
  const p=puenteDelCiclo(cicloActual());
  eq([p.ingresos,p.gastos,p.tarjetas,p.ahorro,p.otros],[5000000,-1600000,-800000,-500000,-100000]);
  eq(p.saldo,3400000);
  eq(p.inicio+p.ingresos+p.gastos+p.tarjetas+p.ahorro+p.otros,p.saldo);
  eq(p.inicio,1400000);
});
await test('borrar un gasto en pesos hecho desde ARQ devuelve dólares, no pesos', ()=>{
  estado([]); src._revertirSaldoDeEntry({acc:'arq',txType:'gasto',amount:40000,currency:'COP'});
  eq(__eval('accounts.arq'),110);
});
await test('lee más de 1.000 movimientos, sin cortar en la primera página', async ()=>{
  const filas=Array.from({length:2300},(_,i)=>({id:i}));
  const q={select:()=>q,order:()=>q,range:(a,b)=>Promise.resolve({data:filas.slice(a,b+1),error:null})};
  src.sb={from:()=>q};
  const {data}=await src.leerTodosLosMovimientos(); eq(data.length,2300);
});
await test('también completa si el servidor entrega páginas de 500', async ()=>{
  const filas=Array.from({length:1200},(_,i)=>({id:i}));
  const q={select:()=>q,order:()=>q,range:(a,b)=>Promise.resolve({data:filas.slice(a,Math.min(b+1,a+500)),error:null})};
  src.sb={from:()=>q};
  eq((await src.leerTodosLosMovimientos()).data.length,1200);
});
await test('si una página falla no entrega datos a medias', async ()=>{
  let n=0; const q={select:()=>q,order:()=>q,range:()=>Promise.resolve(n++?{data:null,error:{message:'red'}}:{data:Array(1000).fill({}),error:null})};
  src.sb={from:()=>q};
  eq((await src.leerTodosLosMovimientos()).data,null);
});
await test('lo que muestra un campo se vuelve a leer igual (negativos y TRM)', ()=>{
  for(const n of [-50000,-1234567,3039260,0]) eq(src.parseNum(src.fmtCOP(n)),n);
  for(const n of [4280,4280.5,4123.57]) eq(src.parseNum(src.textoTRM(n)),n);
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
