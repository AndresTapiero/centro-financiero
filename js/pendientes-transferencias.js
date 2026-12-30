let _pendTipo='gasto';
function setTipoPend(tipo){
  _pendTipo=tipo;
  ['gasto','ingreso'].forEach(t=>{
    const b=document.getElementById('pend-tab-'+t);
    b.classList.toggle('active',t===tipo);
    b.setAttribute('aria-pressed',t===tipo);
  });
  document.getElementById('pend-cuenta-lbl').textContent=tipo==='ingreso'?'Entra a':'Sale de';
  if(typeof ajustarCategoriaAlTipo==='function')ajustarCategoriaAlTipo('pend-cat',tipo);
  pintarResumenPend();
}

function abrirNuevoPendiente(){
  document.getElementById('pend-date').value=todayStr();
  setTipoPend(_pendTipo);
  onPendAccountChange();
  actualizarBtnCat('pend-cat');
  document.getElementById('pend-modal').style.display='flex';
  document.body.style.overflow='hidden';
  setTimeout(()=>document.getElementById('pend-amount').focus(),80);
}
function cerrarNuevoPendiente(){
  document.getElementById('pend-modal').style.display='none';
  document.body.style.overflow='';
}

/** Fechas de un toque: hoy, mañana, en 8 días y el último día del ciclo (sin repetir las que coincidan). */
function fechasRapidas(hoy){
  const mas=n=>{ const [y,m,d]=hoy.split('-').map(Number); return new Date(Date.UTC(y,m-1,d+n)).toISOString().slice(0,10); };
  const lista=[['Hoy',hoy],['Mañana',mas(1)],['En 8 días',mas(8)],['Fin de ciclo',rangoDelCiclo(cicloDe(hoy)).hasta]];
  return lista.filter(([,f],i)=>lista.findIndex(x=>x[1]===f)===i);
}
const REPETICIONES=[['1','No'],['mes','Cada mes'],['2','2 cuotas'],['3','3 cuotas'],['6','6 cuotas'],['12','12 cuotas']];

/** Marca las opciones elegidas y dice en una frase qué se va a guardar. */
function pintarResumenPend(){
  const el=document.getElementById('pend-final');
  if(!el)return;
  const fecha=document.getElementById('pend-date').value, rep=document.getElementById('pend-repetir').value||'1';
  const boton=([texto,valor],actual)=>`<button type="button" data-valor="${valor}" aria-pressed="${valor===actual}">${texto}</button>`;
  document.getElementById('pend-fechas').innerHTML=fechasRapidas(todayStr()).map(o=>boton(o,fecha)).join('');
  document.getElementById('pend-reps').innerHTML=REPETICIONES.map(([v,t])=>boton([t,v],rep)).join('');
  const dia=f=>new Intl.DateTimeFormat('es-CO',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}).format(new Date(f+'T00:00:00Z'));
  const n=Number(rep);
  el.textContent=!fecha?(n>1||rep==='mes'?'Elige la fecha del primero.':'Queda sin fecha.')
    :rep==='mes'?`Pago fijo: se agrega solo cada mes, el día ${Number(fecha.slice(8,10))}. Verás uno a la vez.`
    :n>1?`Se guardan ${n}: uno por mes, del ${dia(fecha)} al ${dia(sumarMesesFecha(fecha,n-1))}.`:'';
}
document.getElementById('pend-fechas')?.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-valor]'); if(!b)return;
  document.getElementById('pend-date').value=b.dataset.valor; pintarResumenPend();
});
document.getElementById('pend-reps')?.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-valor]'); if(!b)return;
  document.getElementById('pend-repetir').value=b.dataset.valor; pintarResumenPend();
});

function renderPendientes(){
  const list=document.getElementById('pendientes-list');
  if(!list)return;
  const cuotas=typeof htmlCuotasPorRecibir==='function'?htmlCuotasPorRecibir():'';
  list.innerHTML=cuotas+new PendienteListRenderer(pendientes, todayStr()).render();
  // Resumen de un vistazo: cuántos vencidos y cuántos vencen en 3 días; 
  const r=new PendienteListRenderer(pendientes, todayStr());
  const venc=pendientes.filter(p=>r.estadoDe(p)==='vencido').length, prox=pendientes.filter(p=>r.estadoDe(p)==='proximo').length;
  const resumen=document.getElementById('pend-resumen');
  if(resumen)resumen.innerHTML=[venc?`<span class="chip-estado vencido">${venc} vencido${venc===1?'':'s'}</span>`:'',prox?`<span class="chip-estado proximo">${prox} próximo${prox===1?'':'s'}</span>`:''].join('');
  if(typeof actualizarBadgePendientes==='function') actualizarBadgePendientes();
}

// Suma n meses a una fecha YYYY-MM-DD; si el día no existe en el mes destino (31 → feb) usa el último día.
/** Fecha de un pendiente hermano tras editar el día: se queda en su propio ciclo (o se mueve `desfase` ciclos) y cambia solo el día. */
function fechaHermano(fechaISO,dia,desfase){
  const ciclo=desfase?sumarMesesCiclo(cicloDe(fechaISO),desfase):cicloDe(fechaISO);
  return conDiaDelMes(fechaEnCiclo(ciclo,dia),dia);
}
// Meses (ciclos) entre dos ciclos 'YYYY-MM'
function mesesEntreCiclos(a,b){
  const [ya,ma]=a.split('-').map(Number),[yb,mb]=b.split('-').map(Number);
  return (yb-ya)*12+(mb-ma);
}
function sumarMesesCiclo(ciclo,n){
  const [y,m]=ciclo.split('-').map(Number), idx=(m-1)+n;
  return `${y+Math.floor(idx/12)}-${String(((idx%12)+12)%12+1).padStart(2,'0')}`;
}
// Misma fecha pero con otro día del mes (31 en un mes de 30 días cae en el último día).
function conDiaDelMes(iso,dia){
  const [y,m]=iso.split('-').map(Number);
  const ultimo=new Date(Date.UTC(y,m,0)).getUTCDate();
  return `${y}-${String(m).padStart(2,'0')}-${String(Math.min(dia,ultimo)).padStart(2,'0')}`;
}
function sumarMesesFecha(iso,n){
  const [y,m,d]=iso.split('-').map(Number);
  const idx=(m-1)+n, yy=y+Math.floor(idx/12), mm=((idx%12)+12)%12;
  const ultimo=new Date(Date.UTC(yy,mm+1,0)).getUTCDate();
  return `${yy}-${String(mm+1).padStart(2,'0')}-${String(Math.min(d,ultimo)).padStart(2,'0')}`;
}
// Fechas de una repetición mensual: la original y las n-1 siguientes (siempre contando desde la original).
function fechasRepeticion(iso,n){
  const out=[]; for(let i=0;i<n;i++) out.push(sumarMesesFecha(iso,i)); return out;
}
// Pendientes de los meses siguientes que parecen la misma serie (mismo nombre, cuenta, categoría y tipo).
function pendientesSiguientes(p){
  if(!p||!p.date) return [];
  return pendientes.filter(x=>x.id!==p.id&&x.date&&x.date>p.date&&cicloDe(x.date)!==cicloDe(p.date)
    &&x.name===p.name&&x.acc===p.acc&&x.cat===p.cat&&!!x.isIncome===!!p.isIncome);
}

async function addPendiente(){
  const name=document.getElementById('pend-name').value.trim();
  const amount=redondear3(parseMontoFormateado(document.getElementById('pend-amount').value));
  const date=document.getElementById('pend-date').value;
  const acc=document.getElementById('pend-account').value;
  const cat=document.getElementById('pend-cat').value;
  const isIncome=_pendTipo==='ingreso';
  const repetirEl=document.getElementById('pend-repetir');
  const veces=Math.max(1,Math.min(24,parseInt(repetirEl&&repetirEl.value,10)||1));
  if(!name){ toastError('Escribe qué es el pendiente'); marcarInvalido(document.getElementById('pend-name')); return; }
  if(isNaN(amount)||amount<=0){ toastError('Escribe un monto mayor a 0'); marcarInvalido(document.getElementById('pend-amount')); return; }
  const cadaMes=!!repetirEl&&repetirEl.value==='mes';
  if(cadaMes){
    const motivo=motivoParaNoRepetir(name,date);
    if(motivo){ toastError(motivo); return; }
    if(!_listoParaAjustar())return;
  }
  if(veces>1&&!date){ toastError('Elige la fecha del primero para repetirlo'); marcarInvalido(document.getElementById('pend-date')); return; }
  const fechas=veces>1?fechasRepeticion(date,veces):[date];
  const nuevos=fechas.map(f=>({name,amount,date:f,acc,cat,isIncome}));
  try{
    const {data:filas,error}=await sb.from('fin_pendientes').insert(nuevos.map(n=>({
      user_id:currentUserId,
      nombre:n.name,
      monto:n.amount,
      fecha:n.date||null,
      account_id:accountIdBySlug[acc],
      categoria:n.cat,
      is_income:n.isIncome,
    }))).select();
    if(error)throw error;
    if(!filas||filas.length!==nuevos.length) throw new Error('La base no confirmó todos los pendientes');
    filas.forEach((fila,i)=>{ nuevos[i].id=fila.id; });
  }catch(e){
    registrarErrorDiagnostico('fin_pendientes (crear)',e);
    toastError('No se guardó el pendiente. Lo que escribiste sigue aquí: inténtalo otra vez.');
    return; // no lo agregamos localmente si no se pudo guardar en la nube
  }
  nuevos.forEach(n=>pendientes.push(n));
  const fijoGuardado=!cadaMes||await crearPagoFijo(nuevos[0]);
  document.getElementById('pend-name').value='';
  document.getElementById('pend-amount').value='';
  if(repetirEl) repetirEl.value='1';
  const suggestEl=document.getElementById('pend-suggest');
  if(suggestEl) suggestEl.style.display='none';
  setTipoPend('gasto');
  cerrarNuevoPendiente();
  renderPendientes();
  updateNetWorth();
  if(!fijoGuardado)toastError('El pendiente quedó guardado, pero no como pago fijo. Ábrelo y toca «Convertir en pago fijo».');
  else avisarGuardado(cadaMes?'✓ Guardado. Llegará cada mes':nuevos.length>1?`✓ ${nuevos.length} pendientes guardados`:'✓ Pendiente guardado');
}

async function deletePendiente(id){
  const p=pendientes.find(x=>x.id===id);
  if(!p)return false;
  const meta=ACCOUNTS_META[p.acc];
  const montoStr=meta.currency==='USD'?fmtUSD(p.amount):fmtCOP(p.amount);
  const fijo=RECURRENTES.some(r=>r.name===p.name)?'\n\nEs un pago fijo: volverá el próximo mes. Para que no llegue más, quítalo en «Mis ajustes».':'';
  const confirmado=await customConfirm(`¿Eliminar este pendiente?\n\n"${p.name}"\n${montoStr} — ${meta.label}\n${p.date?fmtDate(p.date):'Sin fecha'}${fijo}`);
  if(!confirmado)return false;

  // Si el mismo pendiente existe en meses siguientes, se ofrece quitarlos de una vez.
  let ids=[id];
  const siguientes=pendientesSiguientes(p);
  if(siguientes.length){
    const todos=await customConfirm(`Este pendiente también está en ${siguientes.length} ${siguientes.length===1?'mes siguiente':'meses siguientes'}.\n\n¿Eliminarlos también?`,{textoSi:'Sí, eliminar todos',textoNo:'Solo este'});
    if(todos) ids=ids.concat(siguientes.map(x=>x.id));
  }

  const respaldo=pendientes.slice();
  pendientes=pendientes.filter(x=>!ids.includes(x.id));
  renderPendientes();
  updateNetWorth();
  try{
    const {error}=await sb.from('fin_pendientes').delete().in('id',ids);
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('fin_pendientes (borrar)',e); }
  return true;
}

function onPendAccountChange(){
  const acc=document.getElementById('pend-account').value;
  const meta=ACCOUNTS_META[acc];
  if(!meta)return;
  const amountInp=document.getElementById('pend-amount');
  setAmountInputMode(amountInp,meta.currency==='USD','0');
  const nota=document.getElementById('pend-monto-nota');
  const sugerido=meta.type==='credito'&&!amountInp.value;
  nota.textContent=sugerido?'Es lo que debes hoy en la tarjeta. Cámbialo si vas a pagar otro monto.':meta.currency==='USD'?'Monto en dólares':'';
  nota.style.display=nota.textContent?'block':'none';
  // Sugerencia de conveniencia: si eliges una tarjeta y el campo está vacío, sugerimos el saldo actual
  // — pero lo puedes cambiar antes de guardar (ej. para poner el pago mínimo en vez del total).
  if(meta&&meta.type==='credito'&&!amountInp.value){
    amountInp.value=Math.round(accounts[acc]).toLocaleString('es-CO');
  }
}

let _editPendienteId=null;
function editPendiente(id){
  const p=pendientes.find(x=>x.id===id);
  if(!p)return;
  _editPendienteId=id;
  const meta=ACCOUNTS_META[p.acc];
  const editAmtInp=document.getElementById('edit-pendiente-amount');
  editAmtInp.dataset.currency=meta.currency;
  editAmtInp.value=meta.currency==='USD'
    ? String(p.amount)
    : Math.round(p.amount).toLocaleString('es-CO');
  const hintEl=document.getElementById('edit-pendiente-hint');
  const btnSaldo=document.getElementById('edit-pendiente-usar-saldo');
  if(meta.type==='credito'){
    const saldoStr=meta.currency==='USD'?fmtUSD(accounts[p.acc]):fmtCOP(accounts[p.acc]);
    hintEl.textContent=`"${p.name}" — saldo actual de ${meta.label}: ${saldoStr}. Puedes dejar un monto distinto (ej. pago mínimo).`;
    btnSaldo.style.display='block';
  }else{
    hintEl.textContent=`"${p.name}" — ${meta.label}`;
    btnSaldo.style.display='none';
  }
  // Si es un pago que se repite cada ciclo, se puede dejar el monto nuevo para los próximos meses
  // (antes cada ciclo volvía a llegar con el valor fijo de fábrica, aunque el pago cambie).
  // Fecha, y una sola casilla para "aplicar a los meses siguientes" (monto + día): sirve tanto para
  // pagos fijos de fábrica (se siembran cada ciclo) como para una serie creada con "Repetir".
  document.getElementById('edit-pendiente-fecha').value=p.date||'';
  // Las opciones se copian del selector de "Nuevo pendiente" (ya trae las cuentas que creaste tú)
  const selCta=document.getElementById('edit-pendiente-cuenta');
  selCta.innerHTML=document.getElementById('pend-account').innerHTML;
  selCta.value=p.acc;
  const siguientes=pendientesSiguientes(p);
  const rec=RECURRENTES.find(r=>r.name===p.name);
  const fila=document.getElementById('edit-pendiente-recordar-fila');
  if(rec||siguientes.length){
    document.getElementById('edit-pendiente-recordar').checked=false;
    document.getElementById('edit-pendiente-recordar-texto').textContent=siguientes.length&&!rec
      ?`Aplicar también a los ${siguientes.length} ${siguientes.length===1?'mes siguiente':'meses siguientes'}`
      :'Aplicar también a los meses siguientes';
    fila.style.display='flex';
  }else fila.style.display='none';
  document.getElementById('edit-pendiente-fijo').style.display=p.date&&!rec?'block':'none';
  document.getElementById('edit-pendiente-modal').style.display='flex';
}

/** De una serie de meses guardados uno por uno a un pago fijo: queda el más próximo y los demás llegan solos. */
async function convertirEnPagoFijo(){
  const p=pendientes.find(x=>x.id===_editPendienteId);
  if(!p||!_listoParaAjustar())return;
  const serie=pendientes.filter(x=>x.date&&x.name===p.name&&x.acc===p.acc&&x.cat===p.cat&&!!x.isIncome===!!p.isIncome)
    .sort((a,b)=>a.date.localeCompare(b.date));
  // Lo atrasado sin pagar se conserva: la referencia es el primero de este ciclo en adelante
  const ancla=serie.find(x=>cicloDe(x.date)>=cicloActual())||serie[serie.length-1];
  const sobran=serie.filter(x=>x.date>ancla.date&&cicloDe(x.date)!==cicloDe(ancla.date));
  const motivo=motivoParaNoRepetir(ancla.name,ancla.date);
  if(motivo){ toastError(motivo); return; }
  document.getElementById('edit-pendiente-modal').style.display='none';
  const quita=sobran.length?`\n\nSe quitan los ${sobran.length} de los meses siguientes: llegarán solos, uno cada mes.`:'';
  if(!await customConfirm(`¿«${ancla.name}» es un pago de cada mes, el día ${Number(ancla.date.slice(8,10))}?${quita}`,{textoSi:'Sí, convertir'}))return;
  if(!await crearPagoFijo(ancla)){ toastError('No se guardó el pago fijo. Tus pendientes siguen igual.'); return; }
  if(sobran.length){
    const ids=sobran.map(x=>x.id);
    try{
      const {error}=await sb.from('fin_pendientes').delete().in('id',ids);
      if(error)throw error;
      pendientes=pendientes.filter(x=>!ids.includes(x.id));
    }catch(e){
      registrarErrorDiagnostico('fin_pendientes (convertir)',e);
      toastError('Quedó como pago fijo, pero no se quitaron los de los meses siguientes.');
    }
  }
  renderPendientes();
  updateNetWorth();
  render();
  avisarGuardado(`✓ «${ancla.name}» es ahora un pago fijo`);
}

function usarSaldoActualEnEdicion(){
  const p=pendientes.find(x=>x.id===_editPendienteId);
  if(!p)return;
  document.getElementById('edit-pendiente-amount').value=Math.round(accounts[p.acc]).toLocaleString('es-CO');
}

async function resolverEditPendienteModal(confirmado){
  const id=_editPendienteId;
  const cerrar=()=>{ document.getElementById('edit-pendiente-modal').style.display='none'; _editPendienteId=null; };
  // Igual que en el modal de movimientos: validar antes de cerrar, para que un monto inválido
  // no descarte la edición con el modal ya fuera de pantalla.
  if(!confirmado||!id){ cerrar(); return; }
  const p=pendientes.find(x=>x.id===id);
  if(!p){ cerrar(); return; }
  const amtInp=document.getElementById('edit-pendiente-amount');
  const nuevoMonto=redondear3(parseMontoFormateado(amtInp.value));
  if(isNaN(nuevoMonto)||nuevoMonto<=0){ toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(amtInp); return; }
  const fechaInp=document.getElementById('edit-pendiente-fecha');
  const nuevaFecha=fechaInp.value; // vacío = sin fecha (los pendientes sin fecha existen y se agrupan aparte)
  const nuevaCuenta=document.getElementById('edit-pendiente-cuenta').value||p.acc;
  const rec=RECURRENTES.find(r=>r.name===p.name);
  const aplicar=document.getElementById('edit-pendiente-recordar').checked&&(!!rec||pendientesSiguientes(p).length>0);
  // Los de la misma serie se buscan ANTES de mover la fecha de este
  const hermanos=aplicar?pendientesSiguientes(p):[];
  const fechaAntes=p.date;
  const cuentaAntes=p.acc;
  const dia=nuevaFecha?Number(nuevaFecha.slice(8,10)):null;
  const desfaseCiclos=(nuevaFecha&&fechaAntes)?mesesEntreCiclos(cicloDe(fechaAntes),cicloDe(nuevaFecha)):0;
  const respaldo=[p,...hermanos].map(x=>({x,amount:x.amount,date:x.date,acc:x.acc}));
  cerrar();
  p.amount=nuevoMonto; p.date=nuevaFecha||null; p.acc=nuevaCuenta;
  // Cada hermano se queda en SU ciclo (si cambió de ciclo, se mueve los mismos ciclos); solo cambia el día
  hermanos.forEach(h=>{ h.amount=nuevoMonto; h.acc=nuevaCuenta; if(dia)h.date=fechaHermano(h.date,dia,desfaseCiclos); });
  renderPendientes();
  updateNetWorth();
  try{
    const resultados=await Promise.all([p,...hermanos].map(x=>sb.from('fin_pendientes').update({monto:x.amount,fecha:x.date||null,account_id:accountIdBySlug[x.acc]}).eq('id',x.id)));
    const fallo=resultados.find(r=>r.error);
    if(fallo)throw fallo.error;
    if(hermanos.length)avisarGuardado(`✓ Actualizados ${hermanos.length+1} pendientes`);
  }catch(e){
    // Nada a medias: se devuelve todo a como estaba y se avisa
    respaldo.forEach(({x,amount,date,acc})=>{ x.amount=amount; x.date=date; x.acc=acc; });
    renderPendientes(); updateNetWorth();
    registrarErrorDiagnostico('fin_pendientes (editar)',e);
    toastError('No se guardó el cambio. El pendiente sigue como estaba.');
    return;
  }
  // Para los ciclos que vienen: se actualiza el pago fijo
  if(rec&&aplicar){
    const cambios={monto:nuevoMonto};
    // Día y cuenta solo si los cambiaste en esta edición
    if(dia&&fechaAntes&&dia!==Number(fechaAntes.slice(8,10)))cambios.dia_del_mes=dia;
    if(nuevaCuenta!==cuentaAntes)cambios.account_id=accountIdBySlug[nuevaCuenta];
    try{
      const {error}=await sb.from('fin_recurrentes').update(cambios).eq('id',rec.id);
      if(error)throw error;
      rec.amount=nuevoMonto;
      if(cambios.dia_del_mes)rec.day=cambios.dia_del_mes;
      if(cambios.account_id)rec.acc=nuevaCuenta;
      const fmtR=ACCOUNTS_META[p.acc]&&ACCOUNTS_META[p.acc].currency==='USD'?fmtUSD:fmtCOP;
      avisarGuardado(`✓ Los próximos meses: ${fmtR(nuevoMonto)}${dia?`, día ${dia}`:''}`);
    }catch(e){
      registrarErrorDiagnostico('fin_recurrentes (editar)',e);
      toastError('Cambió solo este mes: no se pudo guardar para los siguientes.');
    }
  }
}

async function payPendiente(id){
  const p=pendientes.find(x=>x.id===id);
  if(!p)return;
  const metaOrigen=ACCOUNTS_META[p.acc];
  const montoVigente=p.amount; // el monto que tú definiste al crear/editar el pendiente — ya no se fuerza al saldo total de la tarjeta
  const accion=p.isIncome?'Recibir':'Pagar';
  const montoStr=metaOrigen.currency==='USD'?fmtUSD(montoVigente):fmtCOP(montoVigente);
  const accFinal=await customAccountPrompt(`${accion} "${p.name}" — ${montoStr}`,p.acc,p.isIncome?0:montoVigente);
  if(accFinal===null)return; // cancelado
  const meta=ACCOUNTS_META[accFinal];
  const txType=p.isIncome?'ingreso':'gasto';
  const sign=p.isIncome?-1:1; // misma convención que addEntry: gasto=+resta, ingreso=+suma

  // Igual que addEntry(): primero guardamos el movimiento en la nube y solo si funciona tocamos
  // saldos y borramos el pendiente. Antes el saldo se movía y el pendiente se borraba pase lo que
  // pase, así que un insert fallido dejaba la cuenta descuadrada sin ningún movimiento que lo explique.
  let filaNueva;
  try{
    const {data:fila,error}=await sb.from('fin_movimientos').insert({
      user_id:currentUserId,
      fecha:todayStr(),
      nombre:p.name,
      monto:montoVigente,
      categoria:p.cat,
      account_id:accountIdBySlug[accFinal],
      tx_type:txType,
    }).select().single();
    if(error)throw error;
    filaNueva=fila;
  }catch(e){
    registrarErrorDiagnostico('fin_movimientos (pagar pendiente)',e);
    const statusEl=document.getElementById('sync-status');
    statusEl.style.display='block'; statusEl.style.opacity='1';
    statusEl.textContent='No se registró el pago. El pendiente y tus saldos siguen igual.';
    statusEl.className='sync-status error';
    return;
  }

  if(meta.type==='credito'){ accounts[accFinal]=redondear3(accounts[accFinal]+(sign*montoVigente)); }
  else{ accounts[accFinal]=redondear3(accounts[accFinal]-(sign*montoVigente)); }

  // "Pago Deuda" paga UNA tarjeta usando el dinero de OTRA cuenta (una cuenta de gasto) — son dos
  // cuentas distintas. Lo de arriba ya descontó de dónde sale el dinero; esto además baja la deuda
  // de la tarjeta específica, detectada por el nombre del pendiente (sin agregar un campo nuevo).
  if(p.cat==='Pago Deuda'&&!p.isIncome){
    const tarjeta=tarjetaDePago(p.name);
    if(tarjeta&&tarjeta!==accFinal){
      accounts[tarjeta]=redondear3(accounts[tarjeta]-montoVigente);
    }
  }

  entries.unshift({id:filaNueva.id,date:todayStr(),name:p.name,amount:montoVigente,cat:p.cat,acc:accFinal,txType});
  pendientes=pendientes.filter(x=>x.id!==id);
  fillAccountInputs();
  populateMonthSelector();
  document.getElementById('month-select').value=currentMonth;
  render();
  try{
    await saveAccountsData();
    const {error}=await sb.from('fin_pendientes').delete().eq('id',id);
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('fin_pendientes (pagar/borrar)',e); }
}

function onTransferAccChange(){
  const origenSel=document.getElementById('tr-origen');
  const destinoSel=document.getElementById('tr-destino');
  const origen=origenSel.value;
  const destino=destinoSel.value;

  // Solo se deshabilita en el destino la cuenta que ya es origen. Antes también se deshabilitaba
  // en el origen la cuenta elegida como destino, y para cambiar de origen a esa cuenta había que
  // primero cambiar el destino. Ahora el origen se elige libre y el destino se acomoda solo.
  [...destinoSel.options].forEach(opt=>{ opt.disabled=opt.value===origen; });
  [...origenSel.options].forEach(opt=>{ opt.disabled=false; });

  // Si quedaron iguales (ej. carga inicial), auto-seleccionar la primera disponible en destino
  if(origen===destino){
    const otro=[...destinoSel.options].find(o=>o.value!==origen&&!o.disabled);
    if(otro) destinoSel.value=otro.value;
  }

  const metaO=ACCOUNTS_META[origenSel.value];
  const metaD=ACCOUNTS_META[destinoSel.value];
  // Monto de origen y recibido: pesos sin decimales, dólares con hasta 2.
  ajustarDecimalesCampo(document.getElementById('tr-monto'),metaO&&metaO.currency==='USD');
  ajustarDecimalesCampo(document.getElementById('tr-recibido'),metaD&&metaD.currency==='USD');
  const mismaMoneda=metaO&&metaD&&metaO.currency===metaD.currency;
  const trmInp=document.getElementById('tr-trm');
  const hint=document.getElementById('tr-hint');
  if(mismaMoneda){
    trmInp.style.display='none';
    trmInp.value='';
    hint.textContent='Las dos cuentas usan la misma moneda: llega el monto exacto.';
  }else{
    trmInp.style.display='block';
    hint.textContent='Si dejas vacío «Monto recibido», lo calculamos con la TRM.';
  }
}

/**
 * Toda la aritmética de una transferencia, sin tocar cuentas ni DOM — para poder mostrar la
 * confirmación con los números ya calculados, y para probarla sin simular la pantalla.
 * Devuelve {error} si algo no es válido, o el desglose completo si es válida.
 */
function calcularTransferencia({origen,destino,monto,trm,recibidoManual}){
  if(!monto||monto<=0)return{error:'monto'};
  if(origen===destino)return{error:'mismaCuenta'};
  const metaO=ACCOUNTS_META[origen],metaD=ACCOUNTS_META[destino];
  const mismaMoneda=metaO.currency===metaD.currency;
  // Entre monedas distintas se divide o multiplica por la TRM: sin este control, una TRM de 0
  // convertiría el saldo destino en Infinity.
  if(!mismaMoneda&&(!trm||trm<=0||isNaN(trm)))return{error:'trm'};

  let recibidoTeorico;
  if(mismaMoneda){ recibidoTeorico=monto; }
  else if(metaO.currency==='USD'){ recibidoTeorico=redondear3(monto*trm); }
  else{ recibidoTeorico=redondear3(monto/trm); }

  const huboMontoManual=!isNaN(recibidoManual);
  const recibido=huboMontoManual?recibidoManual:recibidoTeorico;
  const comision=redondear3(recibidoTeorico-recibido);
  const huboComision=huboMontoManual&&comision>0.009;

  return{error:null,origen,destino,metaO,metaD,mismaMoneda,monto,trm,recibidoTeorico,recibido,comision,huboComision};
}

/** El texto de confirmación antes de ejecutar — con la conversión ya hecha, no solo la TRM. */
function mensajeConfirmacionTransferencia(c){
  const fmt=(monto,moneda)=>moneda==='USD'?fmtUSD(monto):fmtCOP(monto);
  if(c.mismaMoneda){
    return`¿Transferir ${fmt(c.monto,c.metaO.currency)} de ${c.metaO.label} a ${c.metaD.label}?`;
  }
  const direccion=c.metaO.currency==='USD'?'Dólares → Pesos':'Pesos → Dólares';
  let msg=`${direccion}\n\nEnvías ${fmt(c.monto,c.metaO.currency)} desde ${c.metaO.label}\n`+
    `Llegan ${fmt(c.recibidoTeorico,c.metaD.currency)} a ${c.metaD.label}\n\nTRM usada: $${c.trm.toLocaleString('es-CO')}`;
  if(c.huboComision){
    msg+=`\n\n⚠ Con el monto recibido que escribiste, en realidad llegan ${fmt(c.recibido,c.metaD.currency)} — `+
      `${fmt(c.comision,c.metaD.currency)} menos por comisión.`;
  }
  return msg;
}

function abrirTransferModal(origen,destino){
  if(typeof origen==='string'&&ACCOUNTS_META[origen])document.getElementById('tr-origen').value=origen;
  if(typeof destino==='string'&&ACCOUNTS_META[destino])document.getElementById('tr-destino').value=destino;
  onTransferAccChange();
  document.getElementById('transfer-modal').style.display='flex';
}
function cerrarTransferModal(){
  document.getElementById('transfer-modal').style.display='none';
  if(typeof bandejaSoltar==='function')bandejaSoltar();
}

async function doTransfer(){
  const origen=document.getElementById('tr-origen').value;
  const destino=document.getElementById('tr-destino').value;
  const monto=redondear3(leerCampoTransferencia(document.getElementById('tr-monto').value));
  const trm=leerCampoTransferencia(document.getElementById('tr-trm').value)||accounts.trm;
  const recibidoManual=redondear3(leerCampoTransferencia(document.getElementById('tr-recibido').value));

  const calc=calcularTransferencia({origen,destino,monto,trm,recibidoManual});
  if(calc.error==='monto'){ toastError('⚠ El monto a transferir debe ser mayor a 0'); marcarInvalido(document.getElementById('tr-monto')); return; }
  if(calc.error==='mismaCuenta'){ toastError('⚠ La cuenta de origen y destino deben ser distintas'); return; }
  if(calc.error==='trm'){
    toastError('⚠ Necesitas una TRM mayor a 0 para transferir entre monedas distintas');
    marcarInvalido(document.getElementById('tr-trm'));
    return;
  }

  // Antes de mover nada: mostrar exactamente cuánto sale, cuánto llega y con qué TRM, sobre
  // todo cuando hay conversión de moneda — para que no sea una sorpresa después de guardado.
  const confirmado=await customConfirm(mensajeConfirmacionTransferencia(calc),{textoSi:'Sí, transferir'});
  if(!confirmado)return;

  const{metaO,metaD,recibidoTeorico,huboComision,comision}=calc;
  let recibido=calc.recibido;

  accounts[origen]=redondear3(accounts[origen]-monto);
  accounts[destino]=redondear3(accounts[destino]+recibido);
  accounts.trm=trm;

  // Las dos patas comparten el mismo nombre: es lo que permite encontrarlas como pareja después
  // (por ejemplo al borrar una, para revertir también la otra). El monto de cada pata es el que
  // realmente se movió en SU cuenta — origen pierde `monto`, destino recibe `recibido`, que
  // puede ser distinto por la TRM o una comisión.
  const nombreTransferencia=`Transferencia ${metaO.label} → ${metaD.label}`;
  const fechaTr=(typeof fechaDeBandeja==='function'&&fechaDeBandeja())||todayStr();
  const filasNuevas=[
    {fecha:fechaTr,nombre:nombreTransferencia,monto,categoria:'Transferencia',acc:origen,txType:'gasto'},
    {fecha:fechaTr,nombre:nombreTransferencia,monto:recibido,categoria:'Transferencia',acc:destino,txType:'ingreso'},
  ];

  // Comisión detectada: si lo recibido es menor a lo teórico, se registra como movimiento visible (sin volver a tocar saldos, solo para trazabilidad)
  if(huboComision){
    filasNuevas.push({
      fecha:fechaTr,nombre:`Comisión transferencia ${metaO.label} → ${metaD.label}`,
      monto:comision,categoria:'Costos financieros · Comisiones',acc:destino,txType:'gasto',currency:metaD.currency,
    });
  }

  document.getElementById('transfer-modal').style.display='none'; // sin soltar la bandeja: falta guardar
  document.getElementById('tr-monto').value='';
  document.getElementById('tr-recibido').value='';
  fillAccountInputs();
  populateMonthSelector();
  document.getElementById('month-select').value=currentMonth;
  render();

  // Una transferencia mueve dinero entre DOS cuentas: si una escritura se guarda y la otra no,
  // queda un estado inconsistente en la nube (el movimiento existe pero el saldo no cuadra, o viceversa).
  // Por eso aquí escribimos ambas de inmediato y confirmamos las dos, en vez del guardado diferido normal.
  const statusEl=document.getElementById('sync-status');
  statusEl.style.display='block';
  statusEl.style.opacity='1';
  statusEl.textContent='Guardando transferencia…';
  statusEl.className='sync-status';

  let okEntries=false;
  try{
    const {data:filasGuardadas,error}=await sb.from('fin_movimientos').insert(filasNuevas.map(f=>({
      user_id:currentUserId,
      fecha:f.fecha,
      nombre:f.nombre,
      monto:f.monto,
      moneda_override:f.currency||null,
      categoria:f.categoria,
      account_id:accountIdBySlug[f.acc],
      tx_type:f.txType,
    }))).select();
    if(error)throw error;
    // Genérico en vez de índices fijos [0]/[1]: filasNuevas ya no tiene un tamaño constante
    // (origen + destino siempre, comisión solo a veces).
    filasNuevas.forEach((f,i)=>{
      entries.unshift({id:filasGuardadas[i].id,date:f.fecha,name:f.nombre,amount:f.monto,cat:f.categoria,acc:f.acc,txType:f.txType,...(f.currency?{currency:f.currency}:{})});
    });
    okEntries=true;
    if(typeof bandejaGuardada==='function')bandejaGuardada();
    render();
  }catch(e){ registrarErrorDiagnostico('fin_movimientos (transferencia)',e); }
  if(!okEntries&&typeof bandejaSoltar==='function')bandejaSoltar(); // si falló, lo siguiente ya no es de la bandeja

  const okAccounts=await guardarCuentasSupabase();
  // La TRM vive en fin_configuracion, no en fin_accounts: guardarCuentasSupabase() solo recorre
  // ACCOUNTS_META, así que sin esto la TRM que escribiste aquí se perdía al recargar y los saldos
  // en dólares volvían a calcularse con el valor viejo.
  let okTrm=true;
  try{
    const {error}=await sb.from('fin_configuracion').upsert(
      {user_id:currentUserId,trm:accounts.trm,vehiculos},
      {onConflict:'user_id'}
    );
    if(error)throw error;
  }catch(e){ okTrm=false; registrarErrorDiagnostico('fin_configuracion (TRM de transferencia)',e); }

  if(okEntries&&okAccounts&&okTrm){
    statusEl.textContent='✓ Transferencia guardada';
    statusEl.className='sync-status ok';
    setTimeout(()=>{statusEl.style.opacity='0.35'},1500);
  }else{
    const faltante=[!okEntries&&'el movimiento',!okAccounts&&'el saldo',!okTrm&&'la TRM'].filter(Boolean).join(' y ');
    statusEl.textContent=`No se guardó ${faltante}. No cierres la app: abre Diagnóstico en tu menú y toca «Guardar y verificar».`;
    statusEl.className='sync-status error';
  }
}



// ─── Abono a capital de una tarjeta ─────────────────────────────────────────
// El "pago mínimo" y "pagar el total" ya salían por Pendientes, pero no había forma de adelantar
// plata a la deuda por fuera de eso. Un abono es lo mismo que un pago de deuda: sale de una
// cuenta tuya (gasto, categoría "Pago Deuda") y baja el saldo de la tarjeta. No pasa por
// "Transferencia" porque una tarjeta es deuda: transferirle sumaría deuda en vez de restarla.

/** Valida un abono sin tocar cuentas ni pantalla. */
function calcularAbono({tarjeta,origen,monto}){
  const metaT=ACCOUNTS_META[tarjeta],metaO=ACCOUNTS_META[origen];
  if(!metaT||metaT.type!=='credito')return{error:'tarjeta'};
  if(!metaO||metaO.type==='credito'||metaO.currency!=='COP')return{error:'origen'};
  if(!monto||isNaN(monto)||monto<=0)return{error:'monto'};
  const deuda=accounts[tarjeta]||0;
  if(deuda<=0)return{error:'sinDeuda'};
  if(monto>deuda+0.5)return{error:'excede',deuda};
  return{error:null,metaT,metaO,monto,deuda,deudaNueva:redondear3(deuda-monto)};
}

/** Qué tarjeta paga un pago por su nombre ("Pago mínimo Visa Oro TC" → la tarjeta «Visa Oro TC»). */
function tarjetaDePago(nombre){
  const limpio=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const n=limpio(nombre);
  const tarjetas=cuentasDeCredito();
  const clave=k=>limpio(ACCOUNTS_META[k].label).replace(/\b(tc|card|tarjeta|credito|de)\b/g,' ').replace(/\s+/g,' ').trim();
  return tarjetas.find(k=>n.includes(limpio(ACCOUNTS_META[k].label)))
    ||tarjetas.find(k=>clave(k)&&n.includes(clave(k)))||null;
}

/**
 * ¿Ya se hizo el pago mínimo de esta tarjeta en el ciclo? Es la condición para abonar a capital:
 * adelantar plata a la deuda sin haber cubierto el mínimo deja la tarjeta en mora.
 * Cuenta un "Pago Deuda" del ciclo que no sea un abono, y exige que no quede ningún pendiente de
 * pago de esa tarjeta sin pagar (si el pendiente sigue ahí, el mínimo todavía no salió).
 */
function estadoPagoMinimo(tarjeta,ciclo){
  ciclo=ciclo||cicloActual();
  const pagos=entries.filter(e=>cicloDe(e.date)===ciclo&&e.cat==='Pago Deuda'&&e.txType!=='ingreso'
    &&!/^Abono a capital/.test(e.name)&&(e.acc===tarjeta||tarjetaDePago(e.name)===tarjeta));
  const sinPagar=pendientes.filter(p=>p.cat==='Pago Deuda'&&!p.isIncome&&tarjetaDePago(p.name)===tarjeta);
  return{pagado:pagos.length>0,pendienteSinPagar:sinPagar[0]||null,hecho:pagos.length>0&&sinPagar.length===0};
}

let _abonoTarjeta=null;
function abrirAbono(tarjeta){
  const meta=ACCOUNTS_META[tarjeta];
  if(!meta)return;
  _abonoTarjeta=tarjeta;
  const deuda=accounts[tarjeta]||0;
  const estado=estadoPagoMinimo(tarjeta);
  document.getElementById('abono-title').textContent=`Abonar a capital · ${meta.label}`;
  document.getElementById('abono-hint').textContent=`Deuda actual: ${fmtCOP(deuda)}. El abono baja el saldo de la tarjeta y sale de la cuenta que elijas.`;

  // Bloqueado hasta que el pago mínimo del ciclo esté hecho, o si no hay deuda que abonar.
  let bloqueo='';
  if(deuda<=0)bloqueo='Esta tarjeta no tiene deuda.';
  else if(estado.pendienteSinPagar)bloqueo=`Primero paga «${estado.pendienteSinPagar.name}» (queda pendiente en Pendientes). Después podrás abonar a capital.`;
  else if(!estado.pagado)bloqueo='Primero registra el pago mínimo de este ciclo. Después podrás abonar a capital.';
  const bloqueoEl=document.getElementById('abono-bloqueo');
  bloqueoEl.textContent=bloqueo;
  bloqueoEl.style.display=bloqueo?'block':'none';
  document.getElementById('abono-campos').style.display=bloqueo?'none':'block';
  const btn=document.getElementById('abono-confirmar');
  btn.disabled=!!bloqueo; btn.style.opacity=bloqueo?'.4':'1';

  const sel=document.getElementById('abono-origen');
  const origenes=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type!=='credito'&&ACCOUNTS_META[k].currency==='COP');
  sel.innerHTML=origenes.map(k=>`<option value="${k}">${esc(ACCOUNTS_META[k].label)} · ${fmtCOP(accounts[k]||0)}</option>`).join('');
  sel.value=origenes.includes(cuentaPrincipal())?cuentaPrincipal():origenes[0];
  document.getElementById('abono-monto').value='';
  document.getElementById('abono-modal').style.display='flex';
  if(navigator.vibrate)try{ navigator.vibrate(12); }catch(e){}
}

function abonoUsarTotal(){
  if(!_abonoTarjeta)return;
  document.getElementById('abono-monto').value=Math.round(accounts[_abonoTarjeta]||0).toLocaleString('es-CO');
}

/**
 * Mantener presionada una tarjeta de deuda abre el abono (clic derecho en computador).
 * No hay botón visible a propósito: es una acción poco frecuente y solo aplica después del pago mínimo.
 */
function iniciarGestoAbono(){
  const MS=450, TOLERANCIA=10;
  let timer=null,x0=0,y0=0,disparado=false,activa=null;
  const tarjetaDe=ev=>ev.target.closest&&ev.target.closest('.acc-card[data-abono]');
  const cancelar=()=>{ clearTimeout(timer); timer=null; if(activa)activa.classList.remove('abono-presionando'); activa=null; };
  document.addEventListener('pointerdown',ev=>{
    const card=tarjetaDe(ev);
    if(ev.button>0||!card)return;
    disparado=false; x0=ev.clientX; y0=ev.clientY; activa=card;
    card.classList.add('abono-presionando');
    timer=setTimeout(()=>{ disparado=true; cancelar(); if(document.activeElement)document.activeElement.blur(); abrirAbono(card.dataset.abono); },MS);
  });
  document.addEventListener('pointermove',ev=>{ if(timer&&Math.hypot(ev.clientX-x0,ev.clientY-y0)>TOLERANCIA)cancelar(); });
  ['pointerup','pointercancel'].forEach(t=>document.addEventListener(t,cancelar));
  // Si el gesto abrió la hoja, el "clic" que sigue al soltar no debe enfocar el campo de saldo
  document.addEventListener('click',ev=>{ if(disparado&&tarjetaDe(ev)){ ev.preventDefault(); ev.stopPropagation(); disparado=false; if(document.activeElement)document.activeElement.blur(); } },true);
  document.addEventListener('contextmenu',ev=>{ const card=tarjetaDe(ev); if(!card)return; ev.preventDefault(); if(!disparado)abrirAbono(card.dataset.abono); });
}

async function resolverAbono(confirmado){
  const tarjeta=_abonoTarjeta;
  const cerrar=()=>{ document.getElementById('abono-modal').style.display='none'; _abonoTarjeta=null; };
  if(!confirmado||!tarjeta){ cerrar(); return; }
  // La hoja deshabilita el botón, pero la regla vive aquí también: no depende de la pantalla.
  if(!estadoPagoMinimo(tarjeta).hecho){ toastError('⚠ Primero registra el pago mínimo de este ciclo'); return; }
  const montoInp=document.getElementById('abono-monto');
  const origen=document.getElementById('abono-origen').value;
  const calc=calcularAbono({tarjeta,origen,monto:redondear3(parseMontoFormateado(montoInp.value))});
  if(calc.error==='monto'){ toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(montoInp); return; }
  if(calc.error==='excede'){ toastError(`⚠ El abono no puede superar la deuda (${fmtCOP(calc.deuda)})`); marcarInvalido(montoInp); return; }
  if(calc.error){ toastError('⚠ No se puede abonar a esa tarjeta'); return; }
  cerrar();

  const{metaT,metaO,monto}=calc;
  const nombre=`Abono a capital ${metaT.label}`;
  // Igual que payPendiente: primero el movimiento en la nube, y solo si se guarda se tocan saldos.
  let fila;
  try{
    const {data,error}=await sb.from('fin_movimientos').insert({
      user_id:currentUserId,fecha:todayStr(),nombre,monto,categoria:'Pago Deuda',
      account_id:accountIdBySlug[origen],tx_type:'gasto',
    }).select().single();
    if(error)throw error;
    fila=data;
  }catch(e){
    registrarErrorDiagnostico('fin_movimientos (abono a capital)',e);
    toastError('No se registró el abono. Tus saldos no cambiaron.');
    return;
  }
  accounts[origen]=redondear3(accounts[origen]-monto);
  accounts[tarjeta]=redondear3(accounts[tarjeta]-monto);
  entries.unshift({id:fila.id,date:todayStr(),name:nombre,amount:monto,cat:'Pago Deuda',acc:origen,txType:'gasto'});
  fillAccountInputs();
  populateMonthSelector();
  document.getElementById('month-select').value=currentMonth;
  render();
  try{ await saveAccountsData(); }
  catch(e){ registrarErrorDiagnostico('fin_accounts (abono a capital)',e); }
}


// ─── Campos de monto de la transferencia con separador de miles ─────────────
// Eran type=number: sin puntos de miles, y en dólares tampoco. Ahora son texto con el mismo
// formato del resto de la app: pesos 1.234.567; dólares y TRM 1,234.50 (ver formatearTextoMonto).

function formatearCampoTransferencia(el){
  el.value=formatearTextoMonto(el.value,el.dataset.decimales==='1');
}

/** Valor numérico de un campo formateado. Vacío → NaN (así "sin monto recibido" sigue distinguiéndose de 0). */
function leerCampoTransferencia(txt){
  return String(txt).trim()?parseMontoFormateado(txt):NaN;
}

function textoCampoTransferencia(n,decimales){ return textoMonto(n,decimales); }

/** Cambia un campo entre modo dólares (decimales) y pesos (enteros), reformateando lo escrito. */
function ajustarDecimalesCampo(inp,conDecimales){
  if(!inp)return;
  const antes=inp.dataset.decimales==='1';
  // Al pasar de dólares a pesos, el texto "1,234.5" se lee como número y se reescribe entero
  if(inp.value&&antes!==conDecimales){
    const n=parseMontoFormateado(inp.value);
    inp.dataset.decimales=conDecimales?'1':'0';
    inp.value=textoMonto(n,conDecimales);
    return;
  }
  inp.dataset.decimales=conDecimales?'1':'0';
}
