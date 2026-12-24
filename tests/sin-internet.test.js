// Tests: registrar sin internet, subir después y que los saldos cuadren en la nube y en pantalla
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js','js/modales.js','js/guardado-core.js','js/metas.js','js/cuentas-carga.js','js/balances-formato.js','js/movimientos.js','js/filtros-busqueda.js','js/offline-sync.js']);
const ev = src.__eval;
let passed=0, failed=0;
async function test(n,f){ try{ await f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b,q=''){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`${q} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }

// Nube de mentira con lo que importa: movimientos (id único) y saldos
let rechazaId=false, rechazaTodo=false;
let nube, fallaCuentas, fallaInsert, disco;
src.sb={from:t=>({
  insert:f=>({select:()=>({single:async()=>{
    if(fallaInsert)return{data:null,error:{message:'TypeError: Failed to fetch',code:''}};
    if(nube.movs.some(m=>m.id===f.id))return{data:null,error:{code:'23505',message:'duplicate'}};
    if(rechazaId&&f.id)return{data:null,error:{code:'42501',message:'permission denied for column id'}};
    if(rechazaTodo)return{data:null,error:{code:'23503',message:'fk'}};
    nube.movs.push({id:f.id||'n'+nube.movs.length,...f}); return{data:nube.movs[nube.movs.length-1],error:null};
  }})}),
  upsert:filas=>({select:async()=>{ if(fallaCuentas)return{data:null,error:{message:'Failed to fetch',code:''}}; filas.forEach(f=>{ nube.saldos[f.slug]=f.balance; }); return{data:[],error:null}; }}),
  update:c=>({eq:async()=>{ nube.meta=c.acumulado; return{error:null}; }}),
})};
src._escribir=async(_,accion)=>accion({add:m=>{ const id=disco.length+1; disco.push({...m,localId:id}); return id; },put:m=>{ disco=disco.map(x=>x.localId===m.localId?{...m}:x); },delete:id=>{ disco=disco.filter(x=>x.localId!==id); }});
for(const f of ['render','pintarRed','avisarGuardado','showSaveToast','fillAccountInputs','toastError','registrarErrorDiagnostico'])src[f]=()=>{};
src.modoDemo=false;

function montar(){
  nube={movs:[],saldos:{debito:1000000,arq:100,davtc:0},meta:0}; fallaCuentas=fallaInsert=false; disco=[];
  ev(`currentUserId='u1'; colaMovs=[]; datosDeCopia=false; cargaConFallos=false; entries=[]; accountIdBySlug={debito:'a1',arq:'a2',davtc:'a3'}; goals=[{id:'g1',type:'categoria',cat:'Viaje',accumulated:0}]; accounts={nequi:0,debito:1000000,nu:0,lulo:0,arq:100,ontop:0,trm:4000,davtc:0,rappitc:0};`);
}
/** Lo que hace addEntry sin internet: cola + saldo local. */
async function registrar(o){
  await src.encolarMovimiento({user_id:'u1',fecha:'2026-12-24',nombre:'x',categoria:'Mercado',tx_type:'gasto',uid:src.nuevoUid(),...o});
  ev(`accounts['${o.slug}']=redondear3(accounts['${o.slug}']+(${o.efecto}))`);
}
/** Cerrar y abrir la app con internet: todo se lee de la nube y del disco. */
function reabrir(){
  src.__N=nube; src.__D=disco;
  ev(`colaMovs=globalThis.__D.map(m=>({...m})); Object.assign(accounts,globalThis.__N.saldos); goals[0].accumulated=globalThis.__N.meta; entries=globalThis.__N.movs.map(m=>({id:m.id,date:m.fecha,name:m.nombre,amount:m.monto,cat:m.categoria,acc:'debito',txType:m.tx_type})); ['cuentas','movimientos','metas'].forEach(aplicarCola);`);
}

await test('sobrevive a cerrar la app: se ve, sube una vez y el saldo queda en la nube', async()=>{
  montar(); await registrar({slug:'debito',monto:50000,efecto:-50000}); reabrir();
  eq([ev('accounts.debito'),ev('entries.length'),ev('entries[0].porSubir')],[950000,1,true]);
  await src.subirCola();
  eq([nube.movs.length,nube.saldos.debito,ev('accounts.debito'),disco.length,!!ev('entries[0].porSubir')],[1,950000,950000,0,false]);
  reabrir(); eq([ev('accounts.debito'),ev('entries.length')],[950000,1]);
});
await test('guardar otra cosa con la cola pendiente no mete en la nube lo que aún no sube', async()=>{
  montar(); await registrar({slug:'debito',monto:50000,efecto:-50000});
  ev('accounts.debito-=10000'); await src.guardarCuentasSupabase();
  eq(nube.saldos.debito,990000);
  await src.subirCola(); eq([nube.saldos.debito,ev('accounts.debito')],[940000,940000]);
});
await test('si entró el movimiento pero falló el saldo, al reintentar no se duplica ni se pierde', async()=>{
  montar(); await registrar({slug:'debito',monto:50000,efecto:-50000}); fallaCuentas=true;
  await src.subirCola(); eq([nube.movs.length,nube.saldos.debito,disco.length],[1,1000000,1]);
  fallaCuentas=false; reabrir(); eq([ev('accounts.debito'),ev('entries.length')],[950000,1]);
  await src.subirCola(); eq([nube.movs.length,nube.saldos.debito,disco.length],[1,950000,0]);
});
await test('si la base lo recibió pero la respuesta se perdió, no se registra dos veces', async()=>{
  montar(); await registrar({slug:'debito',monto:50000,efecto:-50000,uid:'fijo'}); nube.movs.push({id:'fijo'});
  await src.subirCola(); eq([nube.movs.length,nube.saldos.debito],[1,950000]);
});
await test('sin red a mitad de camino: lo que falta sigue en la cola', async()=>{
  montar(); await registrar({slug:'debito',monto:1000,efecto:-1000}); await registrar({slug:'debito',monto:2000,efecto:-2000}); fallaInsert=true;
  await src.subirCola(); eq([nube.movs.length,disco.length,nube.saldos.debito],[0,2,1000000]);
  fallaInsert=false; await src.subirCola(); eq([nube.movs.length,disco.length,nube.saldos.debito],[2,0,997000]);
});
await test('gasto en pesos desde ARQ y meta por categoría', async()=>{
  montar(); await registrar({slug:'arq',monto:40000,moneda_override:'COP',efecto:-10,metaId:'g1',efectoMeta:40000}); ev('goals[0].accumulated+=40000');
  await src.subirCola(); eq([nube.saldos.arq,nube.meta],[90,40000]);
});
await test('si la base no deja elegir el id, igual guarda', async()=>{
  montar(); rechazaId=true; const r=await src.insertarMovimiento({nombre:'x'},'mi-id'); rechazaId=false;
  eq([r.id,nube.movs.length],['n0',1]);
});
await test('un rechazo de la base deja el movimiento guardado y lo dice', async()=>{
  montar(); await registrar({slug:'debito',monto:1000,efecto:-1000}); rechazaTodo=true; await src.subirCola(); rechazaTodo=false;
  eq([disco.length,nube.saldos.debito,src.textoRed()],[1,1000000,'La base no aceptó 1 movimiento. Sigue guardado en este celular.']);
});
await test('cerrar la app justo al terminar de guardar el saldo no lo cuenta dos veces', async()=>{
  montar(); await registrar({slug:'debito',monto:40000,efecto:-40000,metaId:'g1',efectoMeta:40000});
  const orig=src.actualizarAcumuladoMeta; let enDisco; src.actualizarAcumuladoMeta=async()=>{ enDisco=disco.length; };
  await src.subirCola(); src.actualizarAcumuladoMeta=orig; eq(enDisco,0);
});
await test('la cola de otra cuenta no se toca', async()=>{
  montar(); await registrar({slug:'debito',monto:1000,efecto:-1000,user_id:'otro'}); await src.subirCola(); eq([nube.movs.length,disco.length],[0,1]);
});
await test('distingue la falta de red de un rechazo de la base', ()=>{
  eq(src.esErrorDeRed({message:'TypeError: Load failed',code:''}),true); eq(src.esErrorDeRed({message:'TimeoutError: signal timed out',code:'23'}),true);
  eq(src.esErrorDeRed({message:'permission denied for table',code:'42501'}),false); eq(src.esErrorDeRed({message:'network',code:'PGRST301'}),false);
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
