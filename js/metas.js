let goals=[]; // metas dinámicas: [{id,name,type,target,acc?,cat?,accumulated?}]

function onGoalTypeChange(){
  const tipo=document.getElementById('goal-type').value;
  document.getElementById('goal-cuenta-row').style.display=tipo==='cuenta'?'grid':'none';
  document.getElementById('goal-categoria-row').style.display=tipo==='categoria'?'grid':'none';
  if(tipo==='cuenta')populateGoalAccountOptions();
}

function onGoalAccountChange(){
  const val=document.getElementById('goal-account').value;
  document.getElementById('goal-newaccount-row').style.display=val==='__nueva__'?'grid':'none';
}

function populateGoalAccountOptions(){
  const copGroup=document.getElementById('goal-acc-cop');
  const usdGroup=document.getElementById('goal-acc-usd');
  if(!copGroup||!usdGroup)return;
  copGroup.innerHTML='';
  usdGroup.innerHTML='';
  Object.keys(ACCOUNTS_META).forEach(key=>{
    const meta=ACCOUNTS_META[key];
    if(meta.type==='credito')return; // las metas de ahorro no aplican a tarjetas de crédito
    const opt=document.createElement('option');
    opt.value=key;
    opt.textContent=meta.label;
    (meta.currency==='USD'?usdGroup:copGroup).appendChild(opt);
  });
}

let dynamicAccounts={}; // registro de cuentas creadas por el usuario: {key:{label,currency}}

function slugify(text){
  return 'acc_'+text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');
}

function abrirNuevaCuentaModal(){
  document.getElementById('nueva-cuenta-texto').textContent='Crear cuenta nueva';
  document.getElementById('nueva-cuenta-nombre').value='';
  document.getElementById('nueva-cuenta-moneda').value='COP';
  document.getElementById('nueva-cuenta-tipo').value='liquida';
  ['nueva-tarjeta-deuda','nueva-tarjeta-cupo','nueva-tarjeta-dia'].forEach(id=>{ document.getElementById(id).value=''; });
  pintarCamposTarjeta();
  document.getElementById('nueva-cuenta-modal').style.display='flex';
}

/** La misma ventana de cuenta nueva, lista para un bolsillo de ahorro (con el nombre ya escrito si se sabe). */
function abrirNuevoBolsillo(nombre=''){
  abrirNuevaCuentaModal();
  document.getElementById('nueva-cuenta-texto').textContent='Nuevo bolsillo de ahorro';
  document.getElementById('nueva-cuenta-tipo').value='cajita';
  pintarCamposTarjeta();
  document.getElementById('nueva-cuenta-nombre').value=nombre;
}

const ES_MEDIA=/\bmedia\b|c[aá]mara|\blentes?\b|fotograf|\bvideo/i;
/** La idea del bolsillo de Media se muestra hasta que exista uno (o una meta parecida) o la descartes. */
function mostrarIdeaBolsilloMedia(){
  let descartada=false;
  try{ descartada=localStorage.getItem(claveUsuario('cf_sin_bolsillo_media'))==='1'; }catch(e){}
  return entries.some(e=>String(e.cat).startsWith('Media'))&&!descartada&&!goals.some(g=>ES_MEDIA.test(g.name))&&!Object.values(dynamicAccounts).some(a=>ES_MEDIA.test(a.label));
}
function pintarIdeaBolsillo(){
  const el=document.getElementById('bolsillo-media');
  if(el)el.hidden=!mostrarIdeaBolsilloMedia();
}
function descartarBolsilloMedia(){
  try{ localStorage.setItem(claveUsuario('cf_sin_bolsillo_media'),'1'); }catch(e){}
  document.getElementById('bolsillo-media').hidden=true;
}

async function resolverNuevaCuentaModal(confirmado){
  const modal=document.getElementById('nueva-cuenta-modal');
  if(!confirmado){ modal.style.display='none'; return; }
  const nombre=document.getElementById('nueva-cuenta-nombre').value.trim();
  const moneda=document.getElementById('nueva-cuenta-moneda').value;
  if(document.getElementById('nueva-cuenta-tipo').value==='credito'){
    if(await crearTarjeta(nombre,moneda))modal.style.display='none'; // si algo falta, la ventana sigue abierta
    return;
  }
  modal.style.display='none';
  if(!nombre)return;
  const esCajita=document.getElementById('nueva-cuenta-tipo').value==='cajita';
  const key=await createDynamicAccount(nombre,moneda);
  // Una cajita de rendimiento es una cuenta de ahorro: se reconoce como tal porque está
  // vinculada a una meta (sin monto objetivo). Así no hace falta un campo nuevo en la base.
  if(esCajita&&await crearMetaVinculada(nombre,key)&&pendingSaves===0)avisarGuardado(`✓ Bolsillo «${nombre}» creado. Pásale plata con Transferir.`);
}

/** Crea y guarda una meta de ahorro (sin monto objetivo) vinculada a una cuenta. */
async function crearMetaVinculada(nombre,accSlug){
  const goal={name:nombre,type:'cuenta',target:0,acc:accSlug};
  try{
    const {data:fila,error}=await sb.from('fin_metas').insert({
      user_id:currentUserId,nombre:goal.name,tipo:'cuenta',account_id:accountIdBySlug[accSlug],
      categoria:null,monto_objetivo:0,acumulado:0,color:null,
    }).select().single();
    if(error)throw error;
    goal.id=fila.id;
  }catch(e){
    registrarErrorDiagnostico('fin_metas (cajita)',e);
    toastError('⚠ La cuenta se creó, pero quedó en «Para gastar» y no en «Ahorro».');
    return null;
  }
  goals.push(goal);
  reubicarTarjetasDinamicas();
  renderGoals();
  fillAccountInputs(); // el disponible cambia: ya no cuenta como plata para gastar
  return goal;
}

async function createDynamicAccount(name,currency){
  const key=slugify(name)+'_'+Date.now().toString(36).slice(-4);
  ACCOUNTS_META[key]=cuentaDesdeFila({label:name,currency,account_type:'debito',is_dynamic:true});
  accounts[key]=0;
  dynamicAccounts[key]={label:name,currency};
  refreshAllAccountSelectors();
  pintarCuentas();
  await saveAccountsData(); // ya escribe esta cuenta nueva (y todas las demás) en Supabase, incluida esta
  abrirSeccionDe(key);
  return key;
}

function refreshAllAccountSelectors(){
  populateGoalAccountOptions();
  poblarFiltroCuentaBusqueda();
  if(typeof pintarSelectores==='function')pintarSelectores();
}

/** Abre la sección donde quedó una cuenta, para que no parezca que desapareció. */
function abrirSeccionDe(key){
  const tarjeta=document.getElementById('card-'+key);
  const seccion=tarjeta&&tarjeta.closest&&tarjeta.closest('.card.plegada');
  if(!seccion)return;
  seccion.classList.remove('plegada');
  seccion.querySelector('.card-title')?.setAttribute('aria-expanded','true');
}

/** Dónde va la tarjeta: las de ahorro con las metas, las demás con las cuentas líquidas. */
function gridDeTarjeta(key){
  const meta=ACCOUNTS_META[key]||{};
  const id=meta.type==='credito'?'tarjetas-grid':meta.rol==='emergencia'?'emergencia-grid'
    :cuentasDeAhorro().has(key)?'metas-accounts-grid':'liquid-accounts-grid';
  return document.getElementById(id);
}

/** Mueve las tarjetas ya dibujadas a su sección si cambió su clasificación (ej. al vincularlas a una meta). */
function reubicarTarjetasDinamicas(){
  Object.keys(dynamicAccounts).forEach(key=>{
    renderDynamicAccountCard(key);
  });
}

function actualizarBotonMover(key){
  const btn=document.getElementById('move-'+key);
  if(btn)btn.textContent=cuentasDeAhorro().has(key)?'Mover a «Para gastar»':'Mover a «Ahorro»';
}

/**
 * Cambia una cuenta creada por ti entre "líquidas" y "ahorro para metas". Ahorro = estar vinculada
 * a una meta, así que moverla a ahorro crea esa meta (sin monto objetivo) y moverla de vuelta la borra.
 */
async function moverCuentaDeSeccion(key){
  const meta=ACCOUNTS_META[key];
  if(!meta)return;
  if(!cuentasDeAhorro().has(key)){
    await crearMetaVinculada(meta.label,key);
    abrirSeccionDe(key);
    return;
  }
  const vinculadas=goals.filter(g=>g.type==='cuenta'&&g.acc===key);
  if(vinculadas.some(g=>g.target>0)){
    toastError('Esta cuenta tiene una meta con monto objetivo: elimínala en Metas para pasar la cuenta a «Para gastar».');
    return;
  }
  for(const g of vinculadas){
    goals=goals.filter(x=>x.id!==g.id);
    try{
      const {error}=await sb.from('fin_metas').delete().eq('id',g.id);
      if(error)throw error;
    }catch(e){ registrarErrorDiagnostico('fin_metas (borrar)',e); }
  }
  reubicarTarjetasDinamicas();
  renderGoals();
  fillAccountInputs();
}

function renderDynamicAccountCard(key){
  // Sirve para cualquier cuenta: de gasto, de ahorro, fondo de emergencia o tarjeta de crédito.
  const grid=gridDeTarjeta(key);
  if(!grid)return;
  const meta=ACCOUNTS_META[key];
  const esTarjeta=meta.type==='credito';
  const insignia=esTarjeta?'Crédito':meta.currency==='USD'?'Dólares':'Pesos';
  const color=meta.color||(esTarjeta?'#DC2626':'#2563EB');
  const movible=!esTarjeta&&meta.dinamica&&meta.rol!=='emergencia';
  const firma=[meta.label,insignia,color,movible].join('|');
  let card=document.getElementById('card-'+key);
  if(!card){ card=document.createElement('div'); card.id='card-'+key; card.dataset.cuenta=key; card.dataset.firma=''; }
  if(card.dataset.firma!==firma){
    card.dataset.firma=firma;
    card.className=esTarjeta?'acc-card debt':'acc-card';
    if(esTarjeta)card.dataset.abono=key;
    // meta.label lo escribes tú al crear la cuenta, así que va escapado antes de entrar a innerHTML.
    card.innerHTML=`<div class="acc-label"><span class="avatar-square" style="background:${esc(color)}">${esc(meta.label.charAt(0).toUpperCase())}</span><span>${esc(meta.label)}</span><span class="currency-badge">${insignia}</span></div>`
      +`<input class="acc-value${esTarjeta?' debt':''}" id="acc-${key}" inputmode="decimal" autocomplete="off" oninput="formatearSaldo(this,'${key}')" onblur="handleAccountFieldBlur('${key}')">`
      +(esTarjeta?`<div id="due-${key}" style="font-size:12px;color:var(--text3);margin-top:4px"></div><button type="button" class="move-acc-btn editar-tarjeta" onclick="abrirRenombrarCuenta('${key}')">Editar tarjeta</button>`:'')
      +(movible?`<button type="button" class="move-acc-btn" id="move-${key}" onclick="moverCuentaDeSeccion('${key}')"></button>`:'');
  }
  if(card.parentElement!==grid){
    const trm=grid.querySelector&&grid.querySelector('#card-trm');
    if(trm)grid.insertBefore(card,trm); else grid.appendChild(card);
  }
  actualizarBotonMover(key);
  const inp=document.getElementById('acc-'+key);
  if(inp)inp.value=meta.currency==='USD'?fmtUSD(accounts[key]||0):fmtCOP(accounts[key]||0);
}


function showSaveToast(state){
  const el=document.getElementById('save-toast');
  if(!el)return;
  clearTimeout(el._hideTimer);
  if(state==='saving'){
    el.textContent='Guardando…';
    el.style.background='var(--surface2)';
    el.style.color='var(--text2)';
    el.style.border='1px solid var(--border2)';
    el.style.display='block';
    el.style.opacity='1';
  }else if(state==='saved'){
    el.textContent='✓ Guardado';
    el.style.background='rgba(11,138,95,.15)';
    el.style.color='var(--accent)';
    el.style.border='1px solid rgba(11,138,95,.4)';
    el.style.display='block';
    el.style.opacity='1';
    el._hideTimer=setTimeout(()=>{ el.style.opacity='0'; setTimeout(()=>el.style.display='none',300); },1200);
  }else if(state==='error'){
    el.textContent='No se guardó tu último cambio. Mira Diagnóstico en tu menú.';
    el.style.background='rgba(255,107,107,.15)';
    el.style.color='var(--danger)';
    el.style.border='1px solid rgba(255,107,107,.4)';
    el.style.display='block';
    el.style.opacity='1';
    // A propósito NO se autooculta: un fallo de guardado real (ej. en una transferencia)
    // no debe desaparecer solo en 3 segundos si cambiaste de pestaña justo después.
    // Se queda visible hasta el próximo guardado exitoso.
  }
}

let currentUserId=null; // se fija al iniciar sesión — necesario para escribir en Supabase

async function guardarCuentasSupabase(){
  if(typeof modoDemo!=='undefined'&&modoDemo)return true; // en demo no se guarda nada, y no es un error
  if(!currentUserId)return false;
  // Si la carga falló, 'accounts' puede venir de la copia de este dispositivo y no de tus saldos
  // reales: guardar ahora los escribiría encima de las filas buenas. guardarConVerificacion() ya
  // respetaba esta guardia, pero addEntry/doTransfer/confirmAdjustment/payPendiente llegan por acá.
  if(cargaConFallos){
    registrarErrorDiagnostico('fin_accounts (guardado bloqueado)','La carga de datos falló; no se guarda para no pisar tus saldos reales.');
    return false;
  }
  try{
    const filas=Object.keys(ACCOUNTS_META).map(slug=>({
      user_id:currentUserId,
      slug,
      label:ACCOUNTS_META[slug].label,
      currency:ACCOUNTS_META[slug].currency,
      account_type:ACCOUNTS_META[slug].type,
      balance:redondear3((accounts[slug]||0)-(typeof efectoCola==='function'?efectoCola(slug):0)), // sin lo que aún no ha subido
      is_dynamic:!!ACCOUNTS_META[slug].dinamica,
    }));
    const {data:filasGuardadas,error}=await sb.from('fin_accounts').upsert(filas,{onConflict:'user_id,slug'}).select('id,slug');
    if(error)throw error;
    (filasGuardadas||[]).forEach(f=>{ accountIdBySlug[f.slug]=f.id; });
    return true;
  }catch(e){
    registrarErrorDiagnostico('fin_accounts (guardado)',e);
    return false;
  }
}

async function saveAccountsData(){
  pendingSaves++;
  showSaveToast('saving');
  const ok=await guardarCuentasSupabase();
  showSaveToast(ok?'saved':'error');
  pendingSaves--;
}

async function saveConfiguracion(){
  if(!currentUserId)return;
  pendingSaves++;
  showSaveToast('saving');
  try{
    const {error}=await sb.from('fin_configuracion').upsert(
      {user_id:currentUserId,trm:accounts.trm,vehiculos},
      {onConflict:'user_id'}
    );
    if(error)throw error;
    showSaveToast('saved');
  }catch(e){
    registrarErrorDiagnostico('fin_configuracion',e);
    showSaveToast('error');
  }finally{
    pendingSaves--;
  }
}

async function actualizarAcumuladoMeta(goal){
  if(!goal||!currentUserId)return;
  try{
    const {error}=await sb.from('fin_metas').update({acumulado:goal.accumulated-(typeof efectoColaMeta==='function'?efectoColaMeta(goal.id):0)}).eq('id',goal.id);
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('fin_metas (acumulado)',e); }
}

let addingGoal=false;

async function addGoal(){
  if(addingGoal)return;
  addingGoal=true;
  const btn=document.getElementById('goal-add-btn');
  if(btn){
    btn.disabled=true;
    btn.style.opacity='0.5';
  }

  const name=document.getElementById('goal-name').value.trim();
  const type=document.getElementById('goal-type').value;
  const target=parseMontoFormateado(document.getElementById('goal-target').value)||0;
  if(!name){
    toastError('⚠ Escribe un nombre para la meta');
    marcarInvalido(document.getElementById('goal-name'));
    addingGoal=false;
    if(btn){ btn.disabled=false; btn.style.opacity='1'; }
    return;
  }

  const goal={name,type,target};
  if(type==='cuenta'){
    let accSeleccionada=document.getElementById('goal-account').value;
    if(accSeleccionada==='__nueva__'){
      const nuevoNombre=document.getElementById('goal-newacc-name').value.trim();
      const nuevaMoneda=document.getElementById('goal-newacc-currency').value;
      if(!nuevoNombre){
        toastError('⚠ Escribe un nombre para la cuenta nueva');
        marcarInvalido(document.getElementById('goal-newacc-name'));
        addingGoal=false;
        if(btn){ btn.disabled=false; btn.style.opacity='1'; }
        return;
      }
      accSeleccionada=await createDynamicAccount(nuevoNombre,nuevaMoneda);
      document.getElementById('goal-newacc-name').value='';
    }
    goal.acc=accSeleccionada;
  }else{
    const catname=document.getElementById('goal-catname').value.trim();
    if(!catname){
      toastError('⚠ Escribe un nombre de categoría para la meta');
      marcarInvalido(document.getElementById('goal-catname'));
      addingGoal=false;
      if(btn){ btn.disabled=false; btn.style.opacity='1'; }
      return;
    }
    goal.cat=catname;
    goal.accumulated=0;
    const paleta=['#00D68F','#FFD54F','#5B8DEF','#F06292','#FFB347','#9B7FEA','#5EEAC8'];
    goal.color=paleta[goals.filter(g=>g.type==='categoria').length%paleta.length];
    COLORS[catname]=goal.color;
  }

  try{
    const {data:nuevaFila,error}=await sb.from('fin_metas').insert({
      user_id:currentUserId,
      nombre:goal.name,
      tipo:goal.type,
      account_id:goal.type==='cuenta'?accountIdBySlug[goal.acc]:null,
      categoria:goal.type==='categoria'?goal.cat:null,
      monto_objetivo:goal.target,
      acumulado:goal.accumulated||0,
      color:goal.color||null,
    }).select().single();
    if(error)throw error;
    goal.id=nuevaFila.id;
  }catch(e){
    registrarErrorDiagnostico('fin_metas (crear)',e);
    addingGoal=false;
    if(btn){
      btn.disabled=false;
      btn.style.opacity='1';
    }
    return;
  }

  goals.push(goal);
  const fechaLimite=document.getElementById('goal-deadline').value||null;
  if(fechaLimite&&goal.target>0){ goal.deadline=fechaLimite; await guardarFechaMeta(goal); }
  document.getElementById('goal-deadline').value='';
  document.getElementById('goal-name').value='';
  document.getElementById('goal-target').value='';
  document.getElementById('goal-catname').value='';
  refreshGoalCategoryOptions();
  renderGoals();
  fillAccountInputs(); // vincular una cuenta a una meta la saca del disponible

  addingGoal=false;
  if(btn){
    btn.disabled=false;
    btn.style.opacity='1';
  }
}

async function deleteGoal(id){
  // Antes bastaba un toque en la × para borrarla de memoria y de la nube, sin vuelta atrás
  // — deleteEntry y deletePendiente sí preguntaban.
  const g=goals.find(x=>x.id===id);
  if(!g)return;
  const confirmado=await customConfirm(`¿Eliminar la meta "${g.name}"?\n\nNo se borra ningún movimiento ni saldo: solo dejas de hacerle seguimiento.`);
  if(!confirmado)return;
  goals=goals.filter(g=>g.id!==id);
  refreshGoalCategoryOptions();
  renderGoals();
  fillAccountInputs(); // desvincular una cuenta de su meta la devuelve al disponible
  try{
    const {error}=await sb.from('fin_metas').delete().eq('id',id);
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('fin_metas (borrar)',e); }
}

function refreshGoalCategoryOptions(){
  const catGoals=goals.filter(g=>g.type==='categoria');
  ['inp-cat','pend-cat'].forEach(selectId=>{
    const sel=document.getElementById(selectId);
    if(!sel)return;
    let optgroup=sel.querySelector('#goal-cats-optgroup-'+selectId);
    if(optgroup)optgroup.remove();
    if(catGoals.length===0)return;
    optgroup=document.createElement('optgroup');
    optgroup.id='goal-cats-optgroup-'+selectId;
    optgroup.label='Metas';
    catGoals.forEach(g=>{
      const opt=document.createElement('option');
      opt.value=g.cat;
      opt.textContent=g.name;
      optgroup.appendChild(opt);
    });
    sel.appendChild(optgroup);
  });
}

/** Ritmo real de ahorro hacia una meta: promedio de los últimos 3 meses calendario
 *  con movimientos relevantes (no 3 meses fijos si hay huecos, sino los 3 más recientes con datos).
 *  - Metas por categoría: mismo criterio que actualiza "accumulated" (gasto suma, ingreso resta).
 *  - Metas por cuenta: mismo criterio que el saldo de la cuenta (ingreso suma, gasto resta). */
function calcularRitmoMeta(goal){
  const relevantes=goal.type==='categoria'
    ?entries.filter(e=>e.cat===goal.cat)
    :entries.filter(e=>e.acc===goal.acc);
  if(relevantes.length===0)return null;
  const porMes={};
  relevantes.forEach(e=>{
    const m=cicloDe(e.date);
    const monto=entryCOP(e);
    const delta=goal.type==='categoria'
      ?(e.txType==='gasto'?monto:-monto)
      :(e.txType==='ingreso'?monto:-monto);
    porMes[m]=(porMes[m]||0)+delta;
  });
  const meses=Object.keys(porMes).sort().slice(-3);
  if(meses.length===0)return null;
  const promedioMensual=meses.reduce((s,m)=>s+porMes[m],0)/meses.length;
  return {promedioMensual,mesesConsiderados:meses.length};
}

/** Avance de una meta, en COP: lo que llevas, el objetivo, el porcentaje y si ya se cumplió. */
function datosMeta(g){
  let actual,moneda='COP';
  if(g.type==='cuenta'){
    const meta=ACCOUNTS_META[g.acc]||{label:'Cuenta eliminada',currency:'COP'};
    actual=accounts[g.acc]||0;
    moneda=meta.currency;
  }else actual=g.accumulated||0;
  const actualCOP=moneda==='USD'?actual*accounts.trm:actual;
  const targetCOP=g.target||0;
  const conObjetivo=targetCOP>0;
  return{actual,moneda,actualCOP,targetCOP,conObjetivo,
    pct:conObjetivo?Math.min(100,Math.round(actualCOP/targetCOP*100)):null,
    cumplida:conObjetivo&&actualCOP>=targetCOP,
    faltaCOP:conObjetivo?Math.max(0,targetCOP-actualCOP):0};
}

// ─── Fecha límite y consejo de aporte ────────────────────────────────────────
const CLAVE_FECHAS_META='cf_fechas_meta';
function fechasMetaLocales(){ try{ return JSON.parse(localStorage.getItem(CLAVE_FECHAS_META)||'{}')||{}; }catch(e){ return {}; } }

/** Guarda la fecha límite. La columna puede no existir aún: en ese caso queda en el dispositivo y se avisa. */
async function guardarFechaMeta(g){
  if(typeof modoDemo!=='undefined'&&modoDemo)return true;
  const m=fechasMetaLocales();
  if(g.deadline)m[g.id]=g.deadline; else delete m[g.id];
  try{ localStorage.setItem(CLAVE_FECHAS_META,JSON.stringify(m)); }catch(e){}
  try{
    const {data,error}=await sb.from('fin_metas').update({fecha_objetivo:g.deadline||null}).eq('id',g.id).select('id');
    if(error)throw error;
    if(!data||data.length===0)throw new Error('La base no guardó la fecha (0 filas actualizadas)');
    return true;
  }catch(e){
    registrarErrorDiagnostico('fin_metas (fecha límite)',e);
    toastError('La fecha quedó solo en este celular: falta correr sql/meta-fecha-limite.sql en Supabase.');
    return false;
  }
}

/** Ciclos de pago que quedan hasta la fecha límite, contando el ciclo actual (0 o negativo = ya pasó). */
function ciclosHasta(fechaISO,hoyISO){
  const a=cicloDe(hoyISO||todayStr()).split('-').map(Number), b=cicloDe(fechaISO).split('-').map(Number);
  return (b[0]-a[0])*12+(b[1]-a[1])+1;
}

/** Lo que entró (o salió) de la meta durante este ciclo: transferencias e ingresos suman, retiros restan. Los ajustes de saldo no cuentan. */
function aportadoEnCiclo(g,ciclo){
  return entries.filter(e=>cicloDe(e.date)===ciclo&&e.cat!=='[Ajuste de saldo]'&&(g.type==='categoria'?e.cat===g.cat:e.acc===g.acc))
    .reduce((s,e)=>{
      const monto=entryCOP(e);
      return s+(g.type==='categoria'?(e.txType==='gasto'?monto:-monto):(e.txType==='ingreso'?monto:-monto));
    },0);
}

/**
 * Cuánto aportar este ciclo para llegar a tiempo. Se reparte lo que falta (más lo ya aportado este ciclo)
 * en partes iguales entre los ciclos que quedan, incluido el actual. Devuelve null si la meta no tiene
 * objetivo ni fecha.
 */
function consejoMeta(g,hoyISO){
  const d=datosMeta(g);
  if(!d.conObjetivo||!g.deadline)return null;
  hoyISO=hoyISO||todayStr();
  if(d.cumplida)return{tipo:'cumplida'};
  const ciclos=ciclosHasta(g.deadline,hoyISO);
  if(ciclos<1||g.deadline<hoyISO)return{tipo:'vencida',falta:d.faltaCOP};
  const aportado=Math.max(0,aportadoEnCiclo(g,cicloDe(hoyISO)));
  const cuota=(d.faltaCOP+aportado)/ciclos;
  const porAportar=Math.max(0,Math.round(cuota-aportado));
  const ritmo=typeof calcularRitmoMeta==='function'?calcularRitmoMeta(g):null;
  return{tipo:'plan',ciclos,cuota:Math.round(cuota),aportado:Math.round(aportado),porAportar,falta:d.faltaCOP,
    alDia:porAportar===0,ritmoMensual:ritmo?Math.round(ritmo.promedioMensual):null,
    ritmoAlcanza:ritmo?ritmo.promedioMensual>=cuota:null};
}

const MESES_CORTOS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function fechaLegible(iso){ const [y,m,d]=iso.split('-').map(Number); return `${d} ${MESES_CORTOS[m-1]} ${y}`; }

function htmlConsejoMeta(g){
  const c=consejoMeta(g);
  if(!c||c.tipo==='cumplida')return '';
  const fecha=`<div class="meta-fecha">Fecha límite: ${fechaLegible(g.deadline)}${c.tipo==='plan'?` · ${c.ciclos} ciclo${c.ciclos===1?'':'s'} de pago`:''}</div>`;
  if(c.tipo==='vencida')return fecha+`<div class="meta-consejo alerta"><strong>La fecha límite ya pasó.</strong> Faltan ${fmtCOP(c.falta)}. Usa «Ajustar» para mover la fecha o el objetivo.</div>`;
  const ritmo=c.ritmoMensual===null?'':c.ritmoAlcanza
    ?` Tu ritmo reciente (~${fmtCOP(c.ritmoMensual)}/ciclo) alcanza.`
    :` Tu ritmo reciente (~${fmtCOP(Math.max(0,c.ritmoMensual))}/ciclo) no alcanza para esta cuota.`;
  if(c.alDia)return fecha+`<div class="meta-consejo ok"><strong>Cuota de este ciclo cubierta.</strong> Aportaste ${fmtCOP(c.aportado)} de ${fmtCOP(c.cuota)}.${ritmo}</div>`;
  return fecha+`<div class="meta-consejo${c.ritmoAlcanza===false?' alerta':''}">Para llegar a tiempo, este ciclo aporta
    <span class="meta-consejo-cifra">${fmtCOP(c.porAportar)}</span>
    ${c.aportado>0?`Cuota ${fmtCOP(c.cuota)} · ya aportaste ${fmtCOP(c.aportado)}.`:''}${ritmo}</div>`;
}

/** Totales de todas las metas: cuánto suman los objetivos, cuánto llevas y cuántas están cumplidas. */
function calcularResumenMetas(lista){
  const datos=(lista||goals).map(g=>({g,d:datosMeta(g)}));
  const conObj=datos.filter(x=>x.d.conObjetivo);
  const sinObj=datos.filter(x=>!x.d.conObjetivo);
  const totalObjetivo=conObj.reduce((s,x)=>s+x.d.targetCOP,0);
  // Cada meta aporta como máximo su objetivo: un fondo que ya pasó la meta no debe tapar lo que falta en otra
  const ahorradoEnObjetivo=conObj.reduce((s,x)=>s+Math.min(Math.max(x.d.actualCOP,0),x.d.targetCOP),0);
  const cumplidas=conObj.filter(x=>x.d.cumplida);
  const enCurso=conObj.filter(x=>!x.d.cumplida).sort((a,b)=>b.d.pct-a.d.pct);
  return{
    total:datos.length,conObjetivo:conObj.length,sinObjetivo:sinObj.length,
    totalObjetivo,ahorradoEnObjetivo,faltaTotal:Math.max(0,totalObjetivo-ahorradoEnObjetivo),
    pct:totalObjetivo>0?Math.min(100,Math.round(ahorradoEnObjetivo/totalObjetivo*100)):null,
    cumplidas:cumplidas.length,enCurso:enCurso.length,
    masCerca:enCurso[0]||null,
    ahorradoSinObjetivo:sinObj.reduce((s,x)=>s+Math.max(x.d.actualCOP,0),0),
    ...resumenPlanes(lista||goals),
  };
}

/** Suma de lo que conviene aportar este ciclo en las metas que tienen fecha límite. */
function resumenPlanes(lista){
  const planes=lista.map(g=>({g,c:consejoMeta(g)})).filter(x=>x.c&&x.c.tipo==='plan');
  const vencidas=lista.filter(g=>{ const c=consejoMeta(g); return c&&c.tipo==='vencida'; }).length;
  return{conFecha:planes.length,aportarEsteCiclo:planes.reduce((s,x)=>s+x.c.porAportar,0),vencidas,
    proxima:planes.sort((a,b)=>a.g.deadline.localeCompare(b.g.deadline))[0]||null};
}

function renderResumenMetas(){
  const el=document.getElementById('metas-resumen');
  if(!el)return;
  if(goals.length===0){ el.innerHTML=''; return; }
  const r=calcularResumenMetas();
  if(r.conObjetivo===0){
    el.innerHTML=`<div class="card metas-resumen"><div class="card-title"><span class="ct-main">${ico('target')}Resumen de metas</span></div>
      <div class="metas-resumen-vacio">Tienes ${r.total} meta${r.total===1?'':'s'} sin monto objetivo. Usa «Ajustar» en cada una para ponerle una cifra y seguir su avance.</div></div>`;
    return;
  }
  const completo=r.cumplidas===r.conObjetivo;
  const color=completo?'var(--safe)':'var(--accent)';
  const cerca=r.masCerca?`<div class="metas-resumen-linea">Más cerca de cumplirse: <strong>${esc(r.masCerca.g.name)}</strong> (${r.masCerca.d.pct} %, faltan ${fmtCOP(r.masCerca.d.faltaCOP)})</div>`:'';
  el.innerHTML=`<div class="card metas-resumen${completo?' completo':''}">
    <div class="card-title"><span class="ct-main">${ico(completo?'check':'target')}Resumen de metas</span><span>${r.total} meta${r.total===1?'':'s'}</span></div>
    <div class="metas-resumen-cifra"><span class="metas-resumen-grande" style="color:${color}">${fmtCOP(r.ahorradoEnObjetivo)}</span><span class="metas-resumen-de">de ${fmtCOP(r.totalObjetivo)}</span></div>
    <div class="debt-track"><div class="debt-fill" style="width:${r.pct}%;background:${color}"></div></div>
    <div class="metas-resumen-pie"><span>${completo?'Todas las metas con objetivo están cumplidas':`Faltan ${fmtCOP(r.faltaTotal)} en total`}</span><span>${r.pct} %</span></div>
    <div class="metas-resumen-chips">
      <span class="meta-chip ${r.cumplidas?'ok':''}">${r.cumplidas} cumplida${r.cumplidas===1?'':'s'}</span>
      <span class="meta-chip">${r.enCurso} en curso</span>
      ${r.sinObjetivo?`<span class="meta-chip">${r.sinObjetivo} sin objetivo · ${fmtCOP(r.ahorradoSinObjetivo)}</span>`:''}
    </div>
    ${cerca}
    ${r.conFecha?`<div class="meta-consejo${r.vencidas?' alerta':''}">Para ir al día con las fechas límite, este ciclo aporta en total <span class="meta-consejo-cifra">${fmtCOP(r.aportarEsteCiclo)}</span>${r.proxima?`La más próxima es <strong>${esc(r.proxima.g.name)}</strong> (${fechaLegible(r.proxima.g.deadline)}).`:''}${r.vencidas?` ${r.vencidas} meta${r.vencidas===1?'':'s'} con la fecha vencida.`:''}</div>`:''}
  </div>`;
}

/**
 * En Cuentas, una cuenta ligada a una meta con monto objetivo muestra su avance en la propia
 * tarjeta, para no tener que ir a Metas. (Nu ya tiene su barra en «Fondo de emergencia».)
 */
function actualizarProgresoCuentas(){
  const conMeta=new Map();
  goals.forEach(g=>{ if(g.type==='cuenta'&&g.target>0&&g.acc&&(ACCOUNTS_META[g.acc]||{}).rol!=='emergencia'&&!conMeta.has(g.acc))conMeta.set(g.acc,g); });
  document.querySelectorAll('.acc-meta').forEach(n=>{ const k=n.dataset.acc; if(!conMeta.has(k))n.remove(); });
  conMeta.forEach((g,acc)=>{
    const card=document.getElementById('card-'+acc);
    if(!card)return;
    const d=datosMeta(g);
    let box=card.querySelector('.acc-meta');
    if(!box){ box=document.createElement('div'); box.className='acc-meta'; box.dataset.acc=acc; card.appendChild(box); }
    const color=d.cumplida?'var(--safe)':d.pct>=50?'var(--safe)':d.pct>=25?'var(--brand)':'var(--text2)';
    box.innerHTML=`<div class="debt-track"><div class="debt-fill" style="width:${d.pct}%;background:${color}"></div></div>
      <div class="acc-meta-texto"><span>${d.cumplida?'Meta cumplida':esc(g.name)}</span><span>${d.pct} % de ${fmtCOP(d.targetCOP)}</span></div>`;
  });
}

/** Anillo SVG de progreso (0–100 %). Solo presentación: el % sale de datosMeta, igual que antes. */
function anilloProgreso(pct,color){
  const p=Math.max(0,Math.min(100,pct)),r=26,c=2*Math.PI*r;
  return `<svg class="anillo" viewBox="0 0 64 64" role="img" aria-label="${p}% de la meta"><circle cx="32" cy="32" r="${r}" class="anillo-fondo"/><circle cx="32" cy="32" r="${r}" class="anillo-valor" style="stroke:${color};stroke-dasharray:${(c*p/100).toFixed(1)} ${c.toFixed(1)}"/><text x="32" y="37" text-anchor="middle" class="anillo-texto">${p}%</text></svg>`;
}

/** Barra de utilización del cupo en cada tarjeta de crédito de Cuentas (mismo cálculo y semáforo que Métricas). */
function actualizarUtilizacionTarjetas(){
  cuentasDeCredito().forEach(acc=>{
    const card=document.querySelector(`[data-abono="${acc}"]`);
    if(!card)return;
    const cupo=ACCOUNTS_META[acc].cupo||0;
    if(cupo<=0)return;
    const pct=Math.min(100,Math.round((accounts[acc]||0)/cupo*100));
    const color=pct>70?'var(--danger)':pct>30?'var(--warn)':'var(--safe)';
    let box=card.querySelector('.acc-util');
    if(!box){ box=document.createElement('div'); box.className='acc-util'; card.appendChild(box); }
    box.innerHTML=`<div class="debt-track"><div class="debt-fill" style="width:${pct}%;background:${color}"></div></div><div class="acc-meta-texto"><span>Cupo usado</span><span style="color:${color};font-weight:600">${pct} %</span></div>`;
  });
}

/** Ilustración según de qué es la meta; sin una que le corresponda, no lleva. */
function renderDeMeta(g){
  const n=g.name.toLowerCase();
  const img=ES_MEDIA.test(n)?'camara':/viaj|vacacion|dólar f/.test(n)?'maleta':/emergencia|fondo|colch/.test(n)?'escudo':null;
  return img?`<img class="render-mini" src="img/${img}.webp" alt="">`:'';
}

function renderGoals(){
  pintarIdeaBolsillo();
  renderResumenMetas();
  actualizarProgresoCuentas();
  const formMeta=document.getElementById('nueva-meta-card');
  if(formMeta&&goals.length===0)formMeta.classList.remove('plegada'); // sin metas, el formulario va abierto
  reubicarTarjetasDinamicas();
  const list=document.getElementById('goals-list');
  if(!list)return;
  if(goals.length===0){
    list.innerHTML='<div class="card"><div class="empty"><img class="render" src="img/alcancia.webp" alt="">Aún no tienes metas.<br>Crea la primera arriba: un viaje, tu fondo o lo que quieras lograr.</div></div>';
    return;
  }
  // El fondo completo y el dólar físico ya tienen su propia tarjeta en Metas: no se repiten en la lista
  const conTarjetaPropia=g=>g.type==='cuenta'&&((emergenciaCompleta()&&cuentasDeEmergencia().includes(g.acc))||(!g.target&&g.acc===cuentaDolarFisico()));
  // Primero las que siguen en curso (de la más avanzada a la menos), luego las sin objetivo y al final las cumplidas
  const orden=g=>{ const d=datosMeta(g); return d.cumplida?2:d.conObjetivo?0:1; };
  const ordenadas=goals.filter(g=>!conTarjetaPropia(g)).sort((a,b)=>orden(a)-orden(b)||(datosMeta(b).pct||0)-(datosMeta(a).pct||0));
  list.innerHTML=ordenadas.map(g=>{
    const {actual,moneda,actualCOP,targetCOP,pct,cumplida}=datosMeta(g);
    const actualStr=moneda==='USD'?fmtUSD(actual):fmtCOP(actual);
    const {color:colorMeta,mensaje:mensajeMeta}=pct!==null?colorYMensajeProgreso(pct):{color:null,mensaje:null};

    let proyeccionHTML='';
    if(g.target){
      const faltanteCOP=targetCOP-actualCOP;
      if(faltanteCOP<=0){
        proyeccionHTML=`<div style="font-size:12px;color:var(--safe);margin-top:8px;font-weight:600">Meta alcanzada.</div>`;
      }else{
        const ritmo=calcularRitmoMeta(g);
        if(!ritmo||ritmo.promedioMensual<=0){
          proyeccionHTML=`<div style="font-size:12px;color:var(--text3);margin-top:8px">Aún no hay aportes suficientes para calcular cuándo la cumples.</div>`;
        }else{
          const mesesRestantes=Math.ceil(faltanteCOP/ritmo.promedioMensual);
          const fechaProyectada=new Date();
          fechaProyectada.setMonth(fechaProyectada.getMonth()+mesesRestantes);
          const monthNamesLower=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
          const fechaTexto=`${monthNamesLower[fechaProyectada.getMonth()]} ${fechaProyectada.getFullYear()}`;
          proyeccionHTML=`<div style="font-size:12px;color:var(--text2);margin-top:8px">A tu ritmo de los últimos ${ritmo.mesesConsiderados} mes(es) (~${fmtCOP(ritmo.promedioMensual)}/mes), llegarías en <strong style="color:var(--text)">~${mesesRestantes} mes(es) (${fechaTexto})</strong>.</div>`;
        }
      }
    }

    return `<div class="card">
      <div class="card-title"><span class="ct-main">${ico(cumplida?'check':g.type==='cuenta'?'wallet':'tag')}${esc(g.name)}${cumplida?'<span class="meta-chip ok" style="margin-left:8px">Cumplida</span>':''}</span> <button class="btn-del" onclick="deleteGoal('${g.id}')" style="float:right">×</button></div>
      <div class="meta-fila">
        ${pct!==null?anilloProgreso(pct,colorMeta):''}
        <div class="meta-datos">
          <span class="meta-actual">${actualStr}</span>
          <span class="meta-objetivo">${g.target?`de ${fmtCOP(g.target)}`:'sin meta fija'} · <button type="button" class="btn-link-sm" onclick="abrirAjusteMeta('${g.id}')">Ajustar</button></span>
          ${pct!==null?`<span class="meta-estado" style="color:${colorMeta}">${mensajeMeta}</span>`:''}
        </div>
        ${renderDeMeta(g)}
      </div>
      <div style="font-size:12px;color:var(--text3);margin-top:8px">${g.type==='cuenta'?'Vinculada a: '+esc((ACCOUNTS_META[g.acc]||{}).label||'Cuenta eliminada'):'Acumula movimientos categorizados como "'+esc(g.name)+'"'}</div>
      ${g.deadline&&g.target?htmlConsejoMeta(g):proyeccionHTML}
    </div>`;
  }).join('');
}



// ─── Ajustar el monto objetivo de una meta ──────────────────────────────────
// Antes la meta quedaba fija desde que se creaba: si querías subirla o bajarla había que borrarla
// y crearla de nuevo. El nombre, el tipo y la cuenta/categoría vinculada no se tocan: solo el objetivo.

let _ajusteMetaId=null;
function abrirAjusteMeta(id){
  const g=goals.find(x=>String(x.id)===String(id));
  if(!g)return;
  _ajusteMetaId=g.id;
  const actual=g.type==='cuenta'?((accounts[g.acc]||0)*((ACCOUNTS_META[g.acc]||{}).currency==='USD'?accounts.trm:1)):(g.accumulated||0);
  document.getElementById('edit-meta-title').textContent=`Ajustar meta · ${g.name}`;
  document.getElementById('edit-meta-hint').textContent=`Llevas ${fmtCOP(actual)}. Meta actual: ${g.target?fmtCOP(g.target):'sin meta fija'}.`;
  document.getElementById('edit-meta-target').value=g.target?textoMonto(g.target,false):'';
  document.getElementById('edit-meta-fecha').value=g.deadline||'';
  // El nombre de una meta por categoría ES la categoría: renombrarla dejaría sin sumar lo ya acumulado.
  const nom=document.getElementById('edit-meta-nombre');
  nom.value=g.name;
  nom.disabled=g.type!=='cuenta';
  nom.title=g.type!=='cuenta'?'El nombre de esta meta es el de su categoría':'';
  document.getElementById('edit-meta-modal').style.display='flex';
  setTimeout(()=>document.getElementById('edit-meta-target').focus(),80);
}

/** Sube o baja el objetivo un porcentaje (sobre lo que haya escrito, o la meta actual). */
function ajustarMetaPorcentaje(pct){
  const g=goals.find(x=>String(x.id)===String(_ajusteMetaId));
  if(!g)return;
  const inp=document.getElementById('edit-meta-target');
  const base=parseMontoFormateado(inp.value)||g.target||0;
  if(base<=0){ toastError('⚠ Escribe primero un monto base'); return; }
  inp.value=textoMonto(Math.round(base*(1+pct/100)),false);
}

async function resolverAjusteMeta(confirmado){
  const id=_ajusteMetaId;
  const cerrar=()=>{ document.getElementById('edit-meta-modal').style.display='none'; _ajusteMetaId=null; };
  if(!confirmado||id==null){ cerrar(); return; }
  const g=goals.find(x=>String(x.id)===String(id));
  if(!g){ cerrar(); return; }
  const inp=document.getElementById('edit-meta-target');
  const nuevo=Math.round(parseMontoFormateado(inp.value))||0; // vacío = sin meta fija
  if(nuevo<0){ toastError('⚠ El monto no puede ser negativo'); marcarInvalido(inp); return; }
  const nomInp=document.getElementById('edit-meta-nombre');
  const nuevoNombre=g.type==='cuenta'?String(nomInp.value).trim():g.name;
  if(!nuevoNombre){ toastError('⚠ La meta necesita un nombre'); marcarInvalido(nomInp); return; }
  const fechaNueva=document.getElementById('edit-meta-fecha').value||null;
  if(fechaNueva&&fechaNueva<todayStr()&&fechaNueva!==g.deadline){ toastError('⚠ La fecha límite debe ser de hoy en adelante'); marcarInvalido(document.getElementById('edit-meta-fecha')); return; }
  if(fechaNueva&&!(nuevo>0)){ toastError('⚠ Para usar una fecha límite, la meta necesita un monto objetivo'); marcarInvalido(inp); return; }
  cerrar();
  const anterior=g.target||0, nombreAnterior=g.name;
  const fechaCambio=(fechaNueva||null)!==(g.deadline||null);
  if(fechaCambio){ g.deadline=fechaNueva; renderGoals(); await guardarFechaMeta(g); }
  if(nuevo===anterior&&nuevoNombre===nombreAnterior)return;
  g.target=nuevo; g.name=nuevoNombre;
  renderGoals();
  try{
    const {data,error}=await sb.from('fin_metas').update({monto_objetivo:nuevo,nombre:nuevoNombre}).eq('id',id).select('id');
    if(error)throw error;
    // Una política (RLS) que bloquea el UPDATE no da error: devuelve cero filas.
    if(!data||data.length===0)throw new Error('La base no guardó el cambio (0 filas actualizadas)');
  }catch(e){
    g.target=anterior; g.name=nombreAnterior;
    renderGoals();
    registrarErrorDiagnostico('fin_metas (ajustar objetivo)',e);
    toastError('No se guardó el cambio. La meta sigue como estaba.');
  }
}


// ─── Renombrar una cuenta ───────────────────────────────────────────────────
// Solo cambia el nombre que ves: el saldo, los movimientos y las metas siguen apuntando a la cuenta
// por su identificador interno, no por el nombre. Las transferencias VIEJAS de una sola pata se
// reconocían por el nombre; las nuevas guardan las dos patas y no dependen de él.

/** Pinta el nombre nuevo en la tarjeta y en todos los selectores, sin recargar. */
function aplicarNombreCuentaEnPantalla(slug){
  const meta=ACCOUNTS_META[slug];
  if(!meta)return;
  if(dynamicAccounts[slug])dynamicAccounts[slug].label=meta.label;
  const card=document.getElementById('card-'+slug);
  const spans=card?card.querySelectorAll('.acc-label > span'):[];
  if(spans.length>=2){ spans[0].textContent=meta.label.charAt(0).toUpperCase(); spans[1].textContent=meta.label; }
  document.querySelectorAll(`select option[value="${slug}"]`).forEach(o=>{ o.textContent=meta.label; });
  if(typeof poblarFiltroCuentaBusqueda==='function')poblarFiltroCuentaBusqueda();
}

let _renombrarSlug=null;
let _saldoInicialTexto='';
function abrirRenombrarCuenta(slug){
  const meta=ACCOUNTS_META[slug];
  if(!meta)return;
  _renombrarSlug=slug;
  const esTarjeta=meta.type==='credito';
  document.getElementById('renombrar-cuenta-title').textContent=esTarjeta?'Editar tarjeta':'Editar cuenta';
  document.getElementById('renombrar-saldo-etq').textContent=esTarjeta?'Cuánto debes hoy':'Saldo';
  document.getElementById('editar-tarjeta-campos').hidden=!esTarjeta;
  const cupo=document.getElementById('editar-tarjeta-cupo');
  cupo.dataset.currency=meta.currency;
  cupo.value=esTarjeta&&meta.cupo?(meta.currency==='USD'?String(meta.cupo):meta.cupo.toLocaleString('es-CO')):'';
  document.getElementById('editar-tarjeta-dia').value=esTarjeta&&meta.diaPago?meta.diaPago:'';
  const inp=document.getElementById('renombrar-cuenta-nombre');
  inp.value=meta.label;
  inp.readOnly=esTarjeta; // los pagos pendientes encuentran su tarjeta por el nombre
  inp.style.opacity=esTarjeta?'.6':'';
  const saldoInp=document.getElementById('renombrar-cuenta-saldo');
  saldoInp.dataset.currency=meta.currency;
  saldoInp.value=(document.getElementById('acc-'+slug)||{}).value||'';
  _saldoInicialTexto=saldoInp.value;
  document.getElementById('renombrar-cuenta-modal').style.display='flex';
  setTimeout(()=>{ inp.focus(); inp.select(); },80);
}

/** Valida un nombre de cuenta: devuelve el texto de error, o null si está bien. */
function errorNombreCuenta(slug,nombre){
  if(!nombre)return 'Escribe un nombre para la cuenta';
  if(nombre.length>40)return 'El nombre es muy largo (máximo 40 caracteres)';
  const repetido=todasLasCuentas().find(k=>k!==slug&&ACCOUNTS_META[k].label.trim().toLowerCase()===nombre.toLowerCase());
  if(repetido)return 'Ya tienes una cuenta con ese nombre';
  return null;
}

async function resolverRenombrarCuenta(confirmado){
  const slug=_renombrarSlug;
  const cerrar=()=>{ document.getElementById('renombrar-cuenta-modal').style.display='none'; _renombrarSlug=null; };
  if(!confirmado||!slug){ cerrar(); return; }
  const inp=document.getElementById('renombrar-cuenta-nombre');
  const meta=ACCOUNTS_META[slug];
  if(!meta){ cerrar(); return; }
  const nombre=meta.type==='credito'?meta.label:String(inp.value).trim();
  const err=meta.type==='credito'?null:errorNombreCuenta(slug,nombre);
  if(err){ toastError('⚠ '+err); marcarInvalido(inp); return; }
  const datos=meta.type==='credito'?leerDatosTarjeta('editar-tarjeta'):null;
  if(meta.type==='credito'&&!datos)return;
  const saldoInp=document.getElementById('renombrar-cuenta-saldo');
  const saldoTexto=saldoInp.value;
  const nuevoSaldo=redondear3(parseNum(saldoTexto));
  const cambioSaldo=saldoTexto.trim()!==''&&saldoTexto!==_saldoInicialTexto&&!isNaN(nuevoSaldo)&&nuevoSaldo!==accounts[slug];
  cerrar();
  // El saldo pasa por el mismo aviso de ajuste que al editarlo en la tarjeta: queda un movimiento que lo explica
  if(cambioSaldo){
    const campo=document.getElementById('acc-'+slug);
    if(campo){ campo.value=saldoTexto; handleAccountFieldBlur(slug); }
  }
  if(datos)await guardarCupoYDia(slug,datos);
  const anterior=meta.label;
  if(nombre===anterior)return;

  // La meta vinculada que se llamaba igual que la cuenta (caso típico de una cajita) cambia con ella
  const metasConMismoNombre=goals.filter(g=>g.type==='cuenta'&&g.acc===slug&&g.name===anterior);
  meta.label=nombre;
  metasConMismoNombre.forEach(g=>{ g.name=nombre; });
  aplicarNombreCuentaEnPantalla(slug);
  render();
  renderGoals();

  // Escritura puntual: solo el nombre. guardarCuentasSupabase() reescribe TODOS los saldos desde
  // memoria y, con otra pestaña abierta, podría pisar saldos corregidos.
  try{
    const {data,error}=await sb.from('fin_accounts').update({label:nombre}).eq('user_id',currentUserId).eq('slug',slug).select('id');
    if(error)throw error;
    if(!data||data.length===0)throw new Error('La base no guardó el nombre (0 filas actualizadas)');
    for(const g of metasConMismoNombre){
      const {error:e2}=await sb.from('fin_metas').update({nombre}).eq('id',g.id);
      if(e2)throw e2;
    }
    avisarGuardado(`✓ Ahora se llama «${nombre}»`);
  }catch(e){
    meta.label=anterior;
    metasConMismoNombre.forEach(g=>{ g.name=anterior; });
    aplicarNombreCuentaEnPantalla(slug);
    render();
    renderGoals();
    registrarErrorDiagnostico('fin_accounts (renombrar)',e);
    toastError('No se guardó el nombre. Sigue como estaba.');
  }
}

/**
 * Renombrar una cuenta: mantener presionada su tarjeta (o clic derecho en escritorio).
 * Se delega en el documento para cubrir también las cuentas que se crean después.
 * Las tarjetas de crédito usan ese mismo gesto para el abono a capital, así que se excluyen.
 */
function iniciarGestoRenombrar(){
  const MS=450, TOLERANCIA=10;
  let timer=null,x0=0,y0=0,disparado=false,cardActiva=null;
  const slugDe=card=>{
    if(!card||card.dataset.abono!==undefined&&card.dataset.abono!=='')return null;
    const slug=(card.id||'').replace(/^card-/,'');
    const meta=ACCOUNTS_META[slug];
    return meta&&meta.type!=='credito'?slug:null;
  };
  const cancelar=()=>{ clearTimeout(timer); timer=null; if(cardActiva)cardActiva.classList.remove('abono-presionando'); cardActiva=null; };
  document.addEventListener('pointerdown',ev=>{
    if(ev.button>0)return;
    const card=ev.target.closest&&ev.target.closest('.acc-card');
    const slug=slugDe(card);
    if(!slug)return;
    disparado=false; x0=ev.clientX; y0=ev.clientY; cardActiva=card;
    card.classList.add('abono-presionando');
    timer=setTimeout(()=>{ disparado=true; cancelar(); if(document.activeElement)document.activeElement.blur(); abrirRenombrarCuenta(slug); },MS);
  });
  document.addEventListener('pointermove',ev=>{ if(timer&&Math.hypot(ev.clientX-x0,ev.clientY-y0)>TOLERANCIA)cancelar(); });
  ['pointerup','pointercancel'].forEach(t=>document.addEventListener(t,cancelar));
  // Tras el gesto, el "clic" de soltar no debe enfocar el campo de saldo
  document.addEventListener('click',ev=>{ if(disparado){ ev.preventDefault(); ev.stopPropagation(); disparado=false; if(document.activeElement)document.activeElement.blur(); } },true);
  document.addEventListener('contextmenu',ev=>{
    const card=ev.target.closest&&ev.target.closest('.acc-card'); const slug=slugDe(card);
    if(slug){ ev.preventDefault(); if(!disparado)abrirRenombrarCuenta(slug); }
  });
}
