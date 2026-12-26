// ─── Cuentas y pagos fijos: día de inicio del mes, pagos fijos y archivo de cuentas ─────────

let _pagoFijoId=null;

function avisarCuentaArchivada(){
  return customConfirm('Este movimiento es de una cuenta archivada. Para cambiarlo, primero restáurala en el menú de tu cuenta → «Mis ajustes».',{soloOk:true});
}

function _listoParaAjustar(){
  if(modoDemo){ toastError('En el modo demo no se cambian ajustes'); return false; }
  if(cargaConFallos||esquemaPendiente){ toastError('No cargaron todos tus datos. Reintenta antes de cambiar ajustes.'); return false; }
  return typeof exigirInternet!=='function'||exigirInternet('cambiar los ajustes');
}

function abrirAjustes(){
  if(!_listoParaAjustar())return;
  const dias=Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('');
  document.getElementById('ajuste-corte').innerHTML=dias;
  document.getElementById('pf-dia').innerHTML=dias;
  document.getElementById('ajuste-corte').value=String(CONFIG.diaCorte);
  document.getElementById('ajuste-nombre').value=nombreUsuario;
  cerrarPagoFijo();
  pintarAjustes();
  abrirAjusteCategorias();
  document.getElementById('ajustes-modal').style.display='flex';
}
function cerrarAjustes(){ document.getElementById('ajustes-modal').style.display='none'; }

const _fmtDeCuenta=(slug,n)=>ACCOUNTS_META[slug]&&ACCOUNTS_META[slug].currency==='USD'?fmtUSD(n):fmtCOP(n);

function pintarAjustes(){
  document.getElementById('ajuste-pagos').innerHTML=RECURRENTES.map(r=>`
    <div class="ajuste-item"><span>${esc(r.name)}<small>Día ${r.day} · ${esc((ACCOUNTS_META[r.acc]||{}).label||'Sin cuenta')} · ${r.isIncome?'+':''}${_fmtDeCuenta(r.acc,r.amount)}</small></span>
      <span class="ajuste-acciones"><button type="button" onclick="abrirPagoFijo('${r.id}')">Editar</button><button type="button" onclick="desactivarPagoFijo('${r.id}')">Quitar</button></span></div>`).join('')
    ||'<p class="ajuste-nota">No tienes pagos fijos.</p>';
  document.getElementById('ajuste-cuentas').innerHTML=todasLasCuentas().map(slug=>{
    const m=ACCOUNTS_META[slug];
    return `<div class="ajuste-item"><span>${esc(m.label)}<small>${m.archivada?'Archivada':_fmtDeCuenta(slug,accounts[slug]||0)}</small></span>
      <span class="ajuste-acciones"><button type="button" onclick="${m.archivada?'restaurarCuenta':'archivarCuenta'}('${slug}')">${m.archivada?'Restaurar':'Archivar'}</button></span></div>`;
  }).join('')||'<p class="ajuste-nota">Aún no tienes cuentas.</p>';
}

// ─── Nombre ─────────────────────────────────────────────────────────────────

async function guardarNombre(){
  const nombre=String(document.getElementById('ajuste-nombre').value).trim();
  if(!nombre){ toastError('Escribe tu nombre'); return; }
  if(!_listoParaAjustar())return;
  try{
    const {error}=await sb.auth.updateUser({data:{nombre}});
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('cuenta (nombre)',e); toastError('No se guardó el nombre'); return; }
  pintarSaludo(nombre);
  avisarGuardado('✓ Nombre guardado');
}

// ─── Día en que empieza el mes ──────────────────────────────────────────────

async function guardarDiaCorte(){
  const dia=Number(document.getElementById('ajuste-corte').value);
  if(!_listoParaAjustar()||dia===CONFIG.diaCorte)return;
  const ok=await customConfirm(`¿Tu mes empieza el día ${dia}?\n\nTambién se reorganizan los meses anteriores: cambian sus totales de ingresos, gastos y presupuesto. Los saldos y las deudas no cambian.`,{textoSi:'Sí, cambiar'});
  if(!ok)return;
  const anterior=CONFIG.diaCorte;
  try{
    const {data,error}=await sb.from('fin_configuracion').select('seeded_months').maybeSingle();
    if(error)throw error;
    usarConfig({...CONFIG,diaCorte:dia});
    // Los meses posteriores al actual, marcados con el corte viejo, se vuelven a llenar cuando lleguen
    // (lo que ya esté en Pendientes no se repite: la siembra compara por nombre dentro del mes)
    const sembrados=((data&&data.seeded_months)||[]).filter(m=>m<=cicloActual());
    const {error:e2}=await sb.from('fin_configuracion').upsert({user_id:currentUserId,dia_corte:dia,seeded_months:sembrados,trm:accounts.trm,vehiculos},{onConflict:'user_id'});
    if(e2)throw e2;
  }catch(e){
    usarConfig({...CONFIG,diaCorte:anterior});
    registrarErrorDiagnostico('fin_configuracion (día de corte)',e);
    toastError('No se guardó el día. Sigue como estaba.');
    return;
  }
  cerrarAjustes();
  currentMonth=null;
  await loadData();
  // El mes actual cambió de fechas: los pagos fijos que aún vienen y no están, se agregan
  if(!cargaConFallos&&await crearPendientesFijos(pendientesFijosQueFaltan(cicloActual()).filter(p=>p.date>=todayStr()))){
    renderPendientes(); render();
    if(typeof actualizarBadgePendientes==='function')actualizarBadgePendientes();
  }
  avisarGuardado(`✓ Tu mes ahora empieza el día ${dia}`);
}

// ─── Pagos fijos ────────────────────────────────────────────────────────────

function abrirPagoFijo(id){
  if(!Object.keys(ACCOUNTS_META).length){ toastError('Primero crea una cuenta'); return; }
  const r=RECURRENTES.find(x=>String(x.id)===String(id));
  _pagoFijoId=r?r.id:null;
  const sel=document.getElementById('pf-cuenta');
  sel.innerHTML=Object.keys(ACCOUNTS_META).map(k=>`<option value="${k}">${esc(ACCOUNTS_META[k].label)} · ${ACCOUNTS_META[k].currency}</option>`).join('');
  sel.value=r&&r.acc&&!cuentaArchivada(r.acc)?r.acc:cuentaPrincipal();
  document.getElementById('pf-nombre').value=r?r.name:'';
  document.getElementById('pf-tipo').value=r&&r.isIncome?'ingreso':'gasto';
  const cat=document.getElementById('pf-cat');
  if(!cat.options.length)cat.innerHTML=document.getElementById('pend-cat').innerHTML;
  cat.value=r?r.cat:'Otro';
  actualizarBtnCat('pf-cat');
  document.getElementById('pf-dia').value=String(r?r.day:CONFIG.diaCorte);
  pintarMonedaPagoFijo();
  document.getElementById('pf-monto').value=r?_fmtDeCuenta(sel.value,r.amount):'';
  const form=document.getElementById('pago-fijo-form');
  form.style.display='block';
  if(form.scrollIntoView)form.scrollIntoView({block:'nearest'});
}
/** Al pasar a «Por recibir» (o volver), la categoría se ajusta si era del otro tipo. */
function cambiarTipoPagoFijo(){
  const cat=document.getElementById('pf-cat'), ingreso=document.getElementById('pf-tipo').value==='ingreso';
  if(cat.value.startsWith('Ingreso')!==ingreso){ cat.value=ingreso?'Ingreso · Salario':'Otro'; actualizarBtnCat('pf-cat'); }
}
function cerrarPagoFijo(){ _pagoFijoId=null; document.getElementById('pago-fijo-form').style.display='none'; }
function pintarMonedaPagoFijo(){
  const m=ACCOUNTS_META[document.getElementById('pf-cuenta').value];
  document.getElementById('pf-monto').dataset.currency=m?m.currency:'COP';
}

async function guardarPagoFijo(){
  if(!_listoParaAjustar())return;
  const nombre=String(document.getElementById('pf-nombre').value).trim();
  const acc=document.getElementById('pf-cuenta').value;
  const monto=redondear3(parseNum(document.getElementById('pf-monto').value));
  const isIncome=document.getElementById('pf-tipo').value==='ingreso';
  const dia=Number(document.getElementById('pf-dia').value);
  if(!nombre){ toastError('Escribe un nombre'); return; }
  if(RECURRENTES.some(r=>r.id!==_pagoFijoId&&r.name.toLowerCase()===nombre.toLowerCase())){ toastError('Ya tienes un pago fijo con ese nombre'); return; }
  if(!(monto>0)){ toastError('Escribe el monto'); return; }
  const actual=RECURRENTES.find(r=>r.id===_pagoFijoId);
  const cat=document.getElementById('pf-cat').value||(isIncome?'Ingreso · Salario':'Otro');
  const fila={nombre,monto,account_id:accountIdBySlug[acc],categoria:cat,dia_del_mes:dia,is_income:isIncome};
  try{
    const consulta=actual
      ?sb.from('fin_recurrentes').update(fila).eq('id',actual.id).select('id')
      :sb.from('fin_recurrentes').insert({...fila,user_id:currentUserId,activo:true}).select('id');
    const {data,error}=await consulta;
    if(error)throw error;
    if(!data||!data.length)throw new Error('la base no guardó el pago fijo');
  }catch(e){
    registrarErrorDiagnostico('fin_recurrentes (guardar)',e);
    toastError('No se guardó el pago fijo');
    return;
  }
  await cargarRecurrentes();
  cerrarPagoFijo();
  pintarAjustes();
  avisarGuardado('✓ Pago fijo guardado');
}

/** Por qué este pendiente no puede volverse pago fijo, o '' si puede. */
function motivoParaNoRepetir(nombre,fecha){
  if(!fecha)return 'Elige la fecha del primero';
  if(RECURRENTES.some(r=>r.name.toLowerCase()===nombre.toLowerCase()))return 'Ya tienes un pago fijo con ese nombre';
  // Un pago fijo no tiene fecha de inicio: empezar más adelante crearía también los meses de en medio
  if(cicloDe(fecha)>sumarMesesCiclo(cicloActual(),1))return 'Para algo que empieza en dos meses o más, agrégalo cuando llegue ese mes';
  return '';
}

/** Deja un pendiente como pago fijo. false si no se guardó. */
async function crearPagoFijo(p){
  const eraElPrimero=!RECURRENTES.length;
  try{
    const {data,error}=await sb.from('fin_recurrentes').insert({user_id:currentUserId,activo:true,nombre:p.name,monto:p.amount,
      account_id:accountIdBySlug[p.acc],categoria:p.cat,dia_del_mes:Number(p.date.slice(8,10)),is_income:!!p.isIncome}).select('id');
    if(error)throw error;
    if(!data||!data.length)throw new Error('la base no guardó el pago fijo');
  }catch(e){ registrarErrorDiagnostico('fin_recurrentes (desde pendiente)',e); return false; }
  await cargarRecurrentes();
  // Sin pagos fijos previos este mes no estaba marcado: si empieza después, que no se cree también ahora
  if(eraElPrimero&&cicloDe(p.date)>cicloActual())await marcarMesSembrado(cicloActual());
  return true;
}

async function marcarMesSembrado(ciclo){
  try{
    const {data,error}=await sb.from('fin_configuracion').select('seeded_months').maybeSingle();
    if(error)throw error;
    const meses=(data&&data.seeded_months)||[];
    if(meses.includes(ciclo))return;
    const {error:e2}=await sb.from('fin_configuracion').upsert({user_id:currentUserId,seeded_months:[...meses,ciclo],trm:accounts.trm,vehiculos},{onConflict:'user_id'});
    if(e2)throw e2;
  }catch(e){ registrarErrorDiagnostico('fin_configuracion (mes sembrado)',e); }
}

async function desactivarPagoFijo(id){
  const r=RECURRENTES.find(x=>String(x.id)===String(id));
  if(!r||!_listoParaAjustar())return;
  if(!await customConfirm(`¿Quitar «${r.name}» de tus pagos fijos?\n\nDejará de aparecer en Pendientes en los próximos meses.`,{textoSi:'Sí, quitar'}))return;
  try{
    const {data,error}=await sb.from('fin_recurrentes').update({activo:false}).eq('id',r.id).select('id');
    if(error)throw error;
    if(!data||!data.length)throw new Error('la base no cambió el pago fijo');
  }catch(e){ registrarErrorDiagnostico('fin_recurrentes (quitar)',e); toastError('No se pudo quitar'); return; }
  await cargarRecurrentes();
  cerrarPagoFijo();
  pintarAjustes();
}

// ─── Archivar y restaurar cuentas ───────────────────────────────────────────

/** Por qué no se puede archivar todavía (una frase por motivo). Lista vacía: se puede. */
function motivosParaNoArchivar(slug){
  const motivos=[];
  const saldo=accounts[slug]||0;
  if(Math.abs(saldo)>=0.005){
    motivos.push(ACCOUNTS_META[slug].type==='credito'
      ?`Debes ${_fmtDeCuenta(slug,saldo)}: págala primero.`
      :`Tiene ${_fmtDeCuenta(slug,saldo)}: pásalo a otra cuenta con «Transferir».`);
  }
  const lista=l=>l.map(x=>`«${x.name}»`).join(', ');
  const pend=pendientes.filter(p=>p.acc===slug);
  if(pend.length)motivos.push(`Tiene pendientes (${lista(pend)}): cámbiales la cuenta o elimínalos.`);
  const fijos=RECURRENTES.filter(r=>r.acc===slug);
  if(fijos.length)motivos.push(`Tiene pagos fijos (${lista(fijos)}): cámbiales la cuenta o quítalos.`);
  const metas=goals.filter(g=>g.type==='cuenta'&&g.acc===slug);
  if(metas.length)motivos.push(`Tiene metas (${lista(metas)}): elimínalas primero.`);
  if(typeof colaPropia==='function'&&colaPropia().length)motivos.push('Hay movimientos sin subir: espera a que se suban.');
  return motivos;
}

async function _marcarArchivada(slug,archivada){
  try{
    const {data,error}=await sb.from('fin_accounts').update({archived:archivada}).eq('user_id',currentUserId).eq('slug',slug).select('id');
    if(error)throw error;
    if(!data||!data.length)throw new Error('la base no cambió la cuenta');
  }catch(e){
    registrarErrorDiagnostico('fin_accounts (archivar)',e);
    toastError(archivada?'No se pudo archivar':'No se pudo restaurar');
    return false;
  }
  cerrarAjustes();
  await loadData();
  abrirAjustes();
  return true;
}

async function archivarCuenta(slug){
  const m=ACCOUNTS_META[slug];
  if(!m||!_listoParaAjustar())return;
  const motivos=motivosParaNoArchivar(slug);
  if(motivos.length){ await customConfirm(`Todavía no se puede archivar «${m.label}».\n\n${motivos.join('\n\n')}`,{soloOk:true}); return; }
  if(!await customConfirm(`¿Archivar «${m.label}»?\n\nDeja de aparecer en tus cuentas y listas. Sus movimientos siguen en el historial.`,{textoSi:'Sí, archivar'}))return;
  if(await _marcarArchivada(slug,true))avisarGuardado(`✓ «${m.label}» archivada`);
}
async function restaurarCuenta(slug){
  const m=ACCOUNTS_META[slug];
  if(!m||!_listoParaAjustar())return;
  if(await _marcarArchivada(slug,false))avisarGuardado(`✓ «${m.label}» restaurada`);
}
