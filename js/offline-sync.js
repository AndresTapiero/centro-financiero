// offline-sync.js — usar la app sin internet
//
// Dos cosas se guardan en este dispositivo (IndexedDB):
//  · copia: tus últimos datos, para poder abrir la app sin conexión. Se borra al cerrar sesión.
//  · cola: los movimientos registrados sin conexión, hasta que la base los acepta.
//
// Regla que mantiene los saldos cuadrados: lo que hay en `accounts` ya incluye la cola, y lo que
// se guarda en la nube NUNCA la incluye (guardarCuentasSupabase la resta con efectoCola). Cuando un
// movimiento sube, sale de la cola y su efecto pasa al saldo de la nube en ese mismo paso.

const DB_NAME='centro-financiero-db';
const DB_VERSION=2; // v2: agrega 'copia'
const COLA='pendingMovimientos', COPIA='copia';
let db=null;
let colaMovs=[];          // la cola en memoria; IndexedDB es su respaldo
let datosDeCopia=false;   // true: lo que ves viene de este dispositivo, no de la nube
let fechaCopia=null;
let subiendoCola=false;
let cargaRechazada=false; // la base respondió, pero con un error: reintentar solo no lo arregla

// ─── IndexedDB ──────────────────────────────────────────────────────────────

function _pedir(req){ return new Promise((ok,mal)=>{ req.onsuccess=()=>ok(req.result); req.onerror=()=>mal(req.error); }); }
/** Espera a que la transacción termine: solo ahí el dato quedó escrito de verdad. */
function _escribir(tienda,accion){
  return new Promise((ok,mal)=>{
    if(!db)return mal(new Error('Almacenamiento del dispositivo no disponible'));
    const tx=db.transaction([tienda],'readwrite');
    const req=accion(tx.objectStore(tienda));
    tx.oncomplete=()=>ok(req&&req.result);
    tx.onerror=tx.onabort=()=>mal(tx.error);
  });
}

async function initOfflineDB(){
  if(typeof indexedDB==='undefined'||!indexedDB)return;
  try{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{
      const d=req.result;
      if(!d.objectStoreNames.contains(COLA)){
        const s=d.createObjectStore(COLA,{keyPath:'localId',autoIncrement:true});
        s.createIndex('status','status',{unique:false});
      }
      if(!d.objectStoreNames.contains(COPIA))d.createObjectStore(COPIA);
    };
    db=await _pedir(req);
    db.onversionchange=()=>db.close();
    const todos=await _pedir(db.transaction([COLA],'readonly').objectStore(COLA).getAll());
    colaMovs=todos.filter(m=>m.status!=='synced');
  }catch(e){ registrarErrorDiagnostico('almacenamiento del dispositivo',e); }
}
const colaLista=initOfflineDB();

// ─── Conexión ───────────────────────────────────────────────────────────────

// El navegador a veces dice «sin conexión» teniendo internet: si la base acaba de contestar, se le cree a la base
let redComprobada=false;
function hayInternet(){ return redComprobada||typeof navigator==='undefined'||navigator.onLine!==false; }

let _ultimaPrueba=0;
/** El navegador dice «sin conexión»: en vez de creerle, se le pregunta a la base. Cualquier respuesta vale. */
async function comprobarRed(){
  if(hayInternet()||modoDemo||!currentUserId||Date.now()-_ultimaPrueba<20000)return;
  _ultimaPrueba=Date.now();
  try{ await conLimite(fetch(`${SUPABASE_URL}/auth/v1/health`,{headers:{apikey:SUPABASE_PUBLISHABLE_KEY},cache:'no-store'}),8000); }
  catch(e){ return; } // no contesta: sí estamos sin conexión
  redComprobada=true;
  if(datosDeCopia||colaPropia().length)await reconectar(); else pintarRed();
}

/** ¿Falló por la conexión (y no porque la base rechazó el dato)? */
function esErrorDeRed(e){
  if(!hayInternet())return true;
  if(!e||/^(PGRST\d+|[0-9A-Z]{5})$/.test(String(e.code||'')))return false;
  return /fetch|network|load failed|timeout|timed out|abort|conexi/i.test(String(e.message||e));
}

/** Lo que solo funciona con la base a mano. Avisa y devuelve false si ahora no se puede. */
function exigirInternet(accion){
  if(modoDemo||(hayInternet()&&!datosDeCopia))return true;
  toastError(`Sin internet no se puede ${accion}. No cambió nada.`);
  return false;
}

// ─── Cola ───────────────────────────────────────────────────────────────────

function nuevoUid(){
  if(typeof crypto!=='undefined'&&crypto.randomUUID)return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,()=>Math.floor(Math.random()*16).toString(16));
}
function colaPropia(){ return colaMovs.filter(m=>!m.user_id||m.user_id===currentUserId); }
function efectoCola(slug){ return colaPropia().filter(m=>m.slug===slug).reduce((s,m)=>s+m.efecto,0); }
function efectoColaMeta(id){ return colaPropia().filter(m=>m.metaId!=null&&String(m.metaId)===String(id)).reduce((s,m)=>s+m.efectoMeta,0); }

async function encolarMovimiento(item){
  item.status='pending'; item.createdAt=new Date().toISOString();
  item.localId=await _escribir(COLA,s=>s.add(item));
  colaMovs.push(item);
}
async function sacarDeCola(item){
  colaMovs=colaMovs.filter(m=>m!==item);
  await _escribir(COLA,s=>s.delete(item.localId));
}

/** Movimientos guardados por la versión anterior: les faltan el identificador y el efecto en el saldo. */
function _completarItem(m){
  if(!m.slug)m.slug=Object.keys(accountIdBySlug).find(k=>accountIdBySlug[k]===m.account_id);
  if(!m.uid)m.uid=nuevoUid();
  if(m.efecto===undefined&&ACCOUNTS_META[m.slug]){
    const meta=ACCOUNTS_META[m.slug];
    const v=montoNativo({amount:m.monto,currency:m.moneda_override||undefined},meta)*(m.tx_type==='gasto'?1:-1);
    m.efecto=redondear3(meta.type==='credito'?v:-v);
  }
  return m.efecto!==undefined;
}

/** Suma la cola a datos recién leídos (de la nube o de la copia). `que`: qué parte se acaba de leer. */
function aplicarCola(que){
  colaPropia().forEach(m=>{
    if(!_completarItem(m))return;
    if(que==='cuentas'&&accounts[m.slug]!==undefined)accounts[m.slug]=redondear3(accounts[m.slug]+m.efecto);
    if(que==='metas'&&m.metaId!=null){
      const g=goals.find(x=>String(x.id)===String(m.metaId));
      if(g)g.accumulated=(g.accumulated||0)+m.efectoMeta;
    }
    if(que==='movimientos'){
      const id=m.cloudId||m.uid;
      if(entries.some(e=>String(e.id)===String(id)))return;
      const e={id,date:m.fecha,name:m.nombre,amount:m.monto,cat:m.categoria,acc:m.slug,txType:m.tx_type,porSubir:true,
        ...(m.moneda_override?{currency:m.moneda_override}:{}),...(m.vehiculo?{vehiculo:m.vehiculo}:{})};
      const i=entries.findIndex(x=>x.date<=m.fecha);
      entries.splice(i<0?entries.length:i,0,e);
    }
  });
}

/** La base puede usar ids numéricos o uuid; con uuid lo ponemos nosotros y repetir el envío no duplica. */
function _aceptaIdPropio(){ return !entries.some(e=>typeof e.id==='number'); }

/** Inserta un movimiento. Devuelve {id} o {error}. Si ya estaba (mismo uid), cuenta como guardado. */
async function insertarMovimiento(fila,uid){
  const conId=uid&&_aceptaIdPropio();
  const {data,error}=await sb.from('fin_movimientos').insert(conId?{...fila,id:uid}:fila).select().single();
  if(!error)return{id:data.id};
  if(conId&&error.code==='23505')return{id:uid};
  if(conId&&!esErrorDeRed(error)){ // la base lo rechazó, así que no entró nada: se intenta sin id propio por si ese era el motivo
    const r=await sb.from('fin_movimientos').insert(fila).select().single();
    return r.error?{error:r.error}:{id:r.data.id};
  }
  return{error};
}

/** Sube la cola, uno por uno y en orden. Solo corre con datos recién leídos de la nube. */
async function subirCola(){
  if(subiendoCola||modoDemo||!currentUserId||cargaConFallos||datosDeCopia||!hayInternet())return;
  const lista=colaPropia().filter(_completarItem);
  if(!lista.length){ pintarRed(); return; }
  subiendoCola=true; pendingSaves++; pintarRed();
  let subidos=0;
  try{
    for(const m of lista){
      if(!colaMovs.includes(m))continue;
      if(m.status!=='subido'){
        const r=await insertarMovimiento({
          user_id:currentUserId,fecha:m.fecha,nombre:m.nombre,monto:m.monto,moneda_override:m.moneda_override||null,
          categoria:m.categoria,account_id:accountIdBySlug[m.slug],tx_type:m.tx_type,vehiculo:m.vehiculo||null,
        },m.uid);
        if(r.error){
          m.rechazado=!esErrorDeRed(r.error);
          registrarErrorDiagnostico('fin_movimientos (subir guardado sin internet)',r.error);
          if(esErrorDeRed(r.error))break;
          continue;
        }
        m.status='subido'; m.cloudId=r.id;
        try{ await _escribir(COLA,s=>s.put(m)); }catch(e){ registrarErrorDiagnostico('almacenamiento del dispositivo',e); }
      }
      // El movimiento ya está arriba: ahora su efecto pasa al saldo de la nube
      colaMovs=colaMovs.filter(x=>x!==m);
      if(!await guardarCuentasSupabase()){ colaMovs.push(m); break; }
      // Enseguida, sin otra espera en medio: si la app se cierra aquí, el efecto no se debe volver a sumar
      await _escribir(COLA,s=>s.delete(m.localId));
      const g=m.metaId!=null&&goals.find(x=>String(x.id)===String(m.metaId));
      if(g)await actualizarAcumuladoMeta(g);
      const e=entries.find(x=>String(x.id)===String(m.uid)||String(x.id)===String(m.cloudId));
      if(e){ e.id=m.cloudId; delete e.porSubir; }
      subidos++;
    }
  }catch(e){ registrarErrorDiagnostico('subir lo guardado sin internet',e); }
  finally{ subiendoCola=false; pendingSaves--; }
  render();
  pintarRed();
  if(subidos)avisarGuardado(subidos===1?'✓ Se subió 1 movimiento':`✓ Se subieron ${subidos} movimientos`);
}

// ─── Copia de tus datos en este dispositivo ─────────────────────────────────

let _copiaTimer=null;
function guardarCopiaPronto(){
  if(modoDemo||cargaConFallos||datosDeCopia||!currentUserId||!db)return;
  clearTimeout(_copiaTimer);
  _copiaTimer=setTimeout(guardarCopia,800);
}
async function guardarCopia(){
  if(modoDemo||cargaConFallos||datosDeCopia||!currentUserId||!db)return;
  if(pendingSaves>0)return guardarCopiaPronto();
  const cuentas={};
  Object.keys(accounts).forEach(k=>{ cuentas[k]=k==='trm'?accounts[k]:redondear3(accounts[k]-efectoCola(k)); });
  const copia={
    fecha:new Date().toISOString(),accounts:cuentas,accountIdBySlug,meta:Object.fromEntries(todasLasCuentas().map(k=>[k,ACCOUNTS_META[k]])),dynamicAccounts,
    entries:entries.filter(e=>!e.porSubir),pendientes,prestamos,vehiculos,caps:CAPS,config:CONFIG,recurrentes:RECURRENTES,
    goals:goals.map(g=>g.accumulated===undefined?g:{...g,accumulated:g.accumulated-efectoColaMeta(g.id)}),
  };
  try{ await _escribir(COPIA,s=>s.put(JSON.parse(JSON.stringify(copia)),currentUserId)); }
  catch(e){ registrarErrorDiagnostico('copia en el dispositivo',e); }
}
async function borrarCopias(){
  clearTimeout(_copiaTimer);
  try{ await _escribir(COPIA,s=>s.clear()); }catch(e){}
}
/** Pone en pantalla la copia de este dispositivo. false si no hay ninguna. */
async function tieneCopia(){
  if(!db||!currentUserId)return false;
  try{ const c=await _pedir(db.transaction([COPIA],'readonly').objectStore(COPIA).get(currentUserId)); return !!(c&&c.config); }catch(e){ return false; }
}

async function usarCopia(){
  if(!db||!currentUserId)return false;
  let c;
  try{ c=await _pedir(db.transaction([COPIA],'readonly').objectStore(COPIA).get(currentUserId)); }catch(e){ return false; }
  if(!c||!c.config)return false; // una copia de una versión anterior no trae la configuración
  accounts=c.accounts; accountIdBySlug=c.accountIdBySlug; entries=c.entries; pendientes=c.pendientes;
  goals=c.goals; prestamos=c.prestamos||[]; vehiculos=c.vehiculos||[]; RECURRENTES=c.recurrentes||[];
  usarConfig(c.config);
  vaciarCuentas(); Object.entries(c.meta).forEach(([k,m])=>ponerCuenta(k,m));
  Object.keys(dynamicAccounts).forEach(k=>delete dynamicAccounts[k]); Object.assign(dynamicAccounts,c.dynamicAccounts);
  reiniciarTopes(); Object.assign(CAPS,c.caps);
  goals.filter(g=>g.type==='categoria'&&g.color).forEach(g=>{ COLORS[g.cat]=g.color; });
  ['cuentas','movimientos','metas'].forEach(aplicarCola);
  datosDeCopia=true; fechaCopia=c.fecha;
  return true;
}

// ─── Aviso de conexión ──────────────────────────────────────────────────────

function textoRed(){
  const n=colaPropia().length;
  const cuantos=n===1?'1 movimiento':`${n} movimientos`;
  if(subiendoCola)return`Subiendo ${cuantos}…`;
  if(!hayInternet()||datosDeCopia){
    const cuando=datosDeCopia&&fechaCopia
      ?` Datos del ${new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}).format(new Date(fechaCopia)).replace(/\.$/,'')}.`:'';
    const estado=!hayInternet()?'Sin internet.':cargaRechazada?'No pudimos cargar tus datos.':'No pudimos conectar.';
    return n?`${estado} ${cuantos} por subir: se ${n===1?'sube solo':'suben solos'} al reconectar.${cuando}`
      :`${estado} Puedes registrar gastos e ingresos: se suben solos al reconectar.${cuando}`;
  }
  if(!n)return'';
  return colaPropia().every(m=>m.rechazado)?`La base no aceptó ${cuantos}. ${n===1?'Sigue guardado':'Siguen guardados'} en este celular.`:`${cuantos} por subir.`;
}
function pintarRed(){
  const el=document.getElementById('red-aviso');
  if(!el)return;
  const t=modoDemo?'':textoRed();
  el.style.display=t?'flex':'none';
  if(t&&(!hayInternet()||datosDeCopia))document.getElementById('sync-status').style.display='none'; // no decir «Al día» sin conexión
  document.getElementById('red-aviso-texto').textContent=t;
  document.getElementById('red-aviso-btn').style.display=t&&hayInternet()&&!subiendoCola?'block':'none';
}

let _reconectando=false;
/** Vuelve a leer la nube y sube lo pendiente. Se llama al recuperar la conexión, al volver a la app y con "Reintentar". */
async function reconectar(){
  if(_reconectando||modoDemo||!currentUserId||!hayInternet())return pintarRed();
  if(!datosDeCopia&&!colaPropia().length)return pintarRed();
  _reconectando=true;
  try{ await loadData(); }finally{ _reconectando=false; }
  if(datosDeCopia&&!usuarioGuardado())pedirSesion();
}
if(typeof window!=='undefined'&&window.addEventListener){
  window.addEventListener('online',()=>setTimeout(reconectar,800)); // la red tarda un instante en servir de verdad
  window.addEventListener('offline',()=>{ redComprobada=false; pintarRed(); });
  setInterval(()=>{
    if(document.visibilityState==='visible')comprobarRed();
    // Solo se insiste cuando el problema es la conexión; un rechazo de la base se reintenta a mano
    const vale=datosDeCopia?!cargaRechazada:colaPropia().some(m=>!m.rechazado);
    if(vale&&document.visibilityState==='visible'&&!subiendoCola&&pendingSaves===0)reconectar();
  },30000);
}
