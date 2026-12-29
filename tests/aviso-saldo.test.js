// Tests: el aviso de que una cuenta va a quedar en negativo
// node tests/aviso-saldo.test.js
import { cargarFuente } from './helpers/cargar-fuente.js';

const src = cargarFuente(['js/aviso-saldo.js'],[],{sinEjemplo:true});
Object.assign(src,{
  ACCOUNTS_META:{banco:{label:'Banco',type:'liquido',currency:'COP'},tc:{label:'Tarjeta',type:'credito',currency:'COP'}},
  accounts:{banco:30000,tc:0},
  redondear3:n=>Math.round(n*1000)/1000,
  fmtCOP:n=>(n<0?'−':'')+'$'+Math.abs(n),
});
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(a!==b) throw new Error(`esperado ${b}, obtenido ${a}`); }

console.log('\nAviso de saldo en negativo:');
test('avisa cuando el monto supera el saldo', ()=>eq(src.textoSaldoNegativo('banco',50000),'⚠ Banco va a quedar en negativo: −$20000. Hoy tiene $30000.'));
test('no avisa si alcanza, ni al dejarla en cero', ()=>eq(src.textoSaldoNegativo('banco',30000)+src.textoSaldoNegativo('banco',10),''));
test('no avisa en tarjetas ni sin monto', ()=>eq(src.textoSaldoNegativo('tc',5)+src.textoSaldoNegativo('banco',NaN),''));

Object.assign(src,{UMBRAL_USD_SOSPECHOSO:10000,fmtUSD:n=>'$'+n+' USD'});
src.accounts.trm=4000;
test('precaución con montos muy altos en dólares', ()=>eq(src.textoDolaresAltos('USD',20000),'⚠ Son $20000 USD (≈ $80000000). Revisa que el monto esté en dólares.'));
test('sin precaución en montos normales ni en pesos', ()=>eq(src.textoDolaresAltos('USD',9999)+src.textoDolaresAltos('COP',500000)+src.textoDolaresAltos('USD',NaN),''));

console.log(`\n  ${passed} passed  |  ${failed} failed`);
if(failed)process.exit(1);
