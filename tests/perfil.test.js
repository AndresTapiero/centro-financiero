// Tests: cada usuario ve solo lo suyo. Nada de cuentas, montos ni fechas escritas en la app.
// node tests/perfil.test.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarFuente } from './helpers/cargar-fuente.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = cargarFuente(['js/constantes.js'], [], { sinEjemplo: true });
const ev = c => src.__eval(c);
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
const copia = c => JSON.parse(ev(`JSON.stringify(${c})`));

console.log('\nUsuario nuevo:');
test('arranca sin cuentas, topes ni pagos fijos', ()=>eq(copia('[Object.keys(ACCOUNTS_META),Object.keys(CAPS),RECURRENTES]'), [[],[],[]]));
test('sin configuración: mes calendario, sin reembolsos ni meta de emergencia', ()=>{
  ev('aplicarConfiguracion(null)');
  eq(copia('[CONFIG.diaCorte,CONFIG.usaReembolsos,CONFIG.metaEmergencia,esquemaPendiente]'), [1,false,null,false]);
});
test('una fila sin las columnas nuevas se reconoce como base sin actualizar', ()=>{ ev('aplicarConfiguracion({trm:4000})'); eq(ev('esquemaPendiente'), true); });
test('registrar cuentas reemplaza las anteriores y respeta su orden', ()=>{
  ev(`registrarCuentas([{slug:'a',label:'A',currency:'COP',account_type:'debito'}])`);
  ev(`registrarCuentas([{slug:'c',label:'C',currency:'COP',account_type:'debito',orden:2},{slug:'b',label:'B',currency:'COP',account_type:'debito',orden:1}])`);
  eq(copia('Object.keys(ACCOUNTS_META)'), ['b','c']);
});

console.log('\nDía en que empieza el mes:');
const ciclo = (corte, fecha) => { ev(`usarConfig({diaCorte:${corte}})`); return ev(`cicloDe('${fecha}')`); };
const rango = (corte, c) => { ev(`usarConfig({diaCorte:${corte}})`); return copia(`rangoDelCiclo('${c}')`); };
test('1: el mes calendario', ()=>{ eq(ciclo(1,'2026-12-01'), '2026-12'); eq(ciclo(1,'2026-12-31'), '2026-12'); eq(rango(1,'2026-02'), {desde:'2026-02-01',hasta:'2026-02-28'}); });
test('15: desde el 15 ya es el mes siguiente', ()=>{ eq(ciclo(15,'2026-12-14'), '2026-12'); eq(ciclo(15,'2026-12-15'), '2027-01'); eq(rango(15,'2027-01'), {desde:'2026-12-15',hasta:'2027-01-14'}); });
test('31: en meses cortos corta el último día, sin huecos ni fechas inexistentes', ()=>{
  eq(ciclo(31,'2026-02-28'), '2026-03'); eq(ciclo(31,'2026-02-27'), '2026-02');
  eq(rango(31,'2026-03'), {desde:'2026-02-28',hasta:'2026-03-30'});
  eq(ev(`fechaEnCiclo('2026-03',31)`), '2026-02-28');
});
test('cada día pertenece a un ciclo cuyo rango lo contiene', ()=>{
  for (const corte of [1,2,15,26,29,30,31]) {
    ev(`usarConfig({diaCorte:${corte}})`);
    for (let d = new Date(Date.UTC(2027,0,1)); d < new Date(Date.UTC(2029,0,1)); d.setUTCDate(d.getUTCDate()+1)) {
      const iso = d.toISOString().slice(0,10);
      const r = copia(`rangoDelCiclo(cicloDe('${iso}'))`);
      if (iso < r.desde || iso > r.hasta) throw new Error(`corte ${corte}: ${iso} fuera de ${r.desde}..${r.hasta}`);
    }
  }
});

test('fechaEnCiclo siempre devuelve una fecha que pertenece a ese ciclo', ()=>{
  for (let corte=1; corte<=31; corte++) {
    ev(`usarConfig({diaCorte:${corte}})`);
    for (const c of ['2027-01','2027-02','2027-03','2027-04','2028-02','2028-03']) for (let d=1; d<=31; d++) {
      const f = ev(`fechaEnCiclo('${c}',${d})`);
      if (ev(`cicloDe('${f}')`) !== c) throw new Error(`corte ${corte}, ciclo ${c}, día ${d}: ${f}`);
      if (new Date(f+'T12:00:00Z').toISOString().slice(0,10) !== f) throw new Error(`fecha inexistente ${f}`);
    }
  }
});

const assert=(ok,msg)=>{ if(!ok)throw new Error(msg); };
console.log('\nCuentas archivadas:');

test('siguen consultables para el historial, pero no se listan', ()=>{
  ev(`registrarCuentas([
    {slug:'a',label:'Activa',currency:'COP',account_type:'debito'},
    {slug:'v',label:'Vieja',currency:'USD',account_type:'debito',archived:true}])`);
  assert(ev('Object.keys(ACCOUNTS_META).join()')==='a', 'la archivada se enumera');
  assert(ev("ACCOUNTS_META.v.currency")==='USD', 'el historial perdió la moneda');
  assert(ev("cuentaArchivada('v') && !cuentaArchivada('a')"), 'marca de archivada');
  assert(ev('todasLasCuentas().length')===2, 'todasLasCuentas');
});

test('al registrar otras cuentas no queda la archivada anterior', ()=>{
  ev("registrarCuentas([{slug:'b',label:'B',currency:'COP',account_type:'debito'}])");
  assert(ev("todasLasCuentas().join()")==='b', ev('todasLasCuentas().join()'));
});

console.log('\nNada personal en la app:');
// bandeja.js queda por fuera: ahí los nombres de bancos identifican el formato de sus correos, no las cuentas de alguien.
const archivos = ['index.html', ...fs.readdirSync(path.join(RAIZ,'js')).filter(f=>f.endsWith('.js')&&f!=='bandeja.js').map(f=>'js/'+f)];
// Cuentas, tarjetas y pagos que antes venían escritos. («rappi food» es el servicio de domicilios.)
const PROHIBIDO = /davivienda|davtc|rappitc|rappi card|nequi|ontop|lulo|nu cajitas/i;
test('index.html y js/ no nombran las cuentas de nadie', ()=>{
  const hallazgos = archivos.flatMap(a => fs.readFileSync(path.join(RAIZ,a),'utf8').split('\n')
    .map((l,i)=>PROHIBIDO.test(l)?`${a}:${i+1}`:null).filter(Boolean));
  eq(hallazgos, []);
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
