// Variable global que registra la moneda activa de cada input de monto.
// Es la fuente de verdad para formatearInputMonto — más fiable que atributos DOM.
const _monedaInput={'inp-amount':'COP','pend-amount':'COP'};

// Formatea como miles (COP) o deja pasar decimales (USD).
function formatearInputMonto(el){
  const moneda=_monedaInput[el.id]||el.getAttribute('data-currency')||'COP';
  el.value=formatearTextoMonto(el.value,moneda==='USD'||(el.dataset&&el.dataset.decimales)==='1');
}

/** El saldo escrito en una tarjeta de cuenta: miles mientras se escribe, sin perder el signo ni el cursor. */
function formatearSaldo(el,slug){
  const texto=el.value;
  const digitosDespues=texto.slice(el.selectionStart??texto.length).replace(/\D/g,'').length;
  const out=(/[-−]/.test(texto)?'−':'')+formatearTextoMonto(texto,(ACCOUNTS_META[slug]||{}).currency==='USD');
  el.value=out;
  let pos=out.length;
  for(let faltan=digitosDespues;faltan>0&&pos>0;pos--){ if(/\d/.test(out[pos-1]))faltan--; }
  el.setSelectionRange?.(pos,pos);
}

/**
 * Formato de un monto mientras se escribe. Pesos: enteros con punto de miles (1.234.567).
 * Dólares y TRM: miles con coma y decimales con punto (1,234.50), como se escriben los dólares.
 * Antes los dólares se dejaban sin formato, así que 12500.5 se veía sin ningún separador.
 */
function formatearTextoMonto(txt,conDecimales){
  const crudo=String(txt).replace(/[^\d.,]/g,'');
  if(!conDecimales){
    const digitos=crudo.replace(/\D/g,'');
    return digitos?Number(digitos).toLocaleString('es-CO'):'';
  }
  // Una coma al final con 1-2 dígitos (y sin punto) es un decimal escrito a la colombiana: 12,5
  let t=crudo;
  if(!t.includes('.')&&/,\d{0,2}$/.test(t)&&t.includes(','))t=t.replace(/,(\d{0,2})$/,'.$1');
  const hayPunto=t.includes('.');
  const[entero,...resto]=t.split('.');
  const dig=entero.replace(/\D/g,'');
  let out=dig?Number(dig).toLocaleString('en-US'):'';
  if(hayPunto)out=(out||'0')+'.'+resto.join('').replace(/\D/g,'').slice(0,2);
  return out;
}

/** Número → texto de un campo de monto ('1234.5' → '1,234.5' en dólares, '1.235' en pesos). */
function textoMonto(n,conDecimales){
  if(n==null||isNaN(n))return '';
  return conDecimales
    ? Number(n).toLocaleString('en-US',{maximumFractionDigits:2})
    : Math.round(n).toLocaleString('es-CO');
}

// Actualiza la moneda activa (variable global + atributo DOM) y el placeholder.
// Si cambia de moneda y ya había un monto escrito, lo CONVIERTE con la TRM en vez de borrarlo
// — cambiar de cuenta a mitad de escribir un gasto no debería obligar a escribirlo de nuevo.
function setAmountInputMode(inp, isUSD, placeholderCOP){
  if(!inp) return;
  const next=isUSD?'USD':'COP';
  const prev=_monedaInput[inp.id]||inp.getAttribute('data-currency')||'COP';
  if(prev!==next){
    const valorPrevio=parseMontoFormateado(inp.value);
    const trm=(typeof accounts!=='undefined'&&accounts.trm>0)?accounts.trm:0;
    if(valorPrevio>0&&trm>0){
      const convertido=next==='USD'?redondear3(valorPrevio/trm):redondear3(valorPrevio*trm);
      inp.value=textoMonto(convertido,next==='USD');
    }else{
      inp.value='';
    }
  }
  _monedaInput[inp.id]=next;
  inp.setAttribute('data-currency',next);
  inp.placeholder=isUSD?'0.00':(placeholderCOP||'Monto');
}

function parseMontoFormateado(str){
  let s=String(str).trim();
  // Con coma: si también hay punto, el último de los dos es el decimal (1,234.50 en dólares o
  // 1.234,50 a la colombiana). Con coma sola, 1-2 dígitos al final es decimal (12,5); si no, miles.
  if(s.includes(',')){
    if(s.includes('.')){
      if(s.lastIndexOf(',')>s.lastIndexOf('.'))s=s.replace(/\./g,'').replace(',','.');
      else s=s.replace(/,/g,'');
    }else if(/,\d{1,2}$/.test(s))s=s.replace(',','.');
    else s=s.replace(/,/g,'');
  }
  // Valor de type=number o decimal con punto: termina en .X o .XX sin ser separador de miles (.XXX)
  if(/\.\d{1,2}$/.test(s)&&!/\.\d{3}/.test(s)) return parseFloat(s)||0;
  // Formato COP con puntos de miles: removerlos y parsear
  return parseFloat(s.replace(/\./g,''))||0;
}

/** Abre el registro en blanco, con la cuenta y la categoría de tu último gasto. */
function abrirModalNuevoMovimiento(){
  const ultimo=entries.find(e=>e.txType==='gasto');
  const poner=(id,valor)=>{ const sel=document.getElementById(id); if(valor&&[...sel.options].some(o=>o.value===valor))sel.value=valor; };
  document.getElementById('inp-amount').value='';
  document.getElementById('inp-name').value='';
  document.getElementById('suggest-badge').style.display='none';
  document.getElementById('inp-type').value='gasto';
  if(ultimo){ poner('inp-account',ultimo.acc); poner('inp-cat',ultimo.cat); }
  ajustarCategoriaAlTipo('inp-cat','gasto');
  document.getElementById('inp-date').value=todayStr();
  document.getElementById('inp-date').hidden=true;
  onCategoryChange(); // botón de categoría, fila de vehículo, pestañas y aviso de la cuenta
  pintarFechasMov();
  document.getElementById('nuevo-movimiento-modal').style.display='flex';
  document.body.style.overflow='hidden'; // evita que el fondo se desplace/asome detrás del modal en móvil
  setTimeout(()=>document.getElementById('inp-amount').focus(),80);
}

/** Hoy, Ayer u otra fecha, sin abrir el calendario para lo de siempre. */
function opcionesFechaMov(hoy){
  const [y,m,d]=hoy.split('-').map(Number);
  return [['Hoy',hoy],['Ayer',new Date(Date.UTC(y,m-1,d-1)).toISOString().slice(0,10)]];
}
function pintarFechasMov(){
  const cont=document.getElementById('mov-fechas'), campo=document.getElementById('inp-date');
  const opciones=opcionesFechaMov(todayStr());
  const otra=!campo.hidden||!opciones.some(([,f])=>f===campo.value);
  campo.hidden=!otra;
  cont.innerHTML=opciones.map(([t,f])=>`<button type="button" data-fecha="${f}" aria-pressed="${!otra&&campo.value===f}">${t}</button>`).join('')
    +`<button type="button" data-fecha="" aria-pressed="${otra}">Otra fecha</button>`;
}
document.getElementById('mov-fechas')?.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-fecha]'); if(!b)return;
  const campo=document.getElementById('inp-date');
  campo.hidden=!!b.dataset.fecha;
  if(b.dataset.fecha)campo.value=b.dataset.fecha;
  pintarFechasMov();
});

function cerrarModalNuevoMovimiento(){
  if(typeof bandejaSoltar==='function')bandejaSoltar();
  document.getElementById('nuevo-movimiento-modal').style.display='none';
  document.body.style.overflow='';
}

/**
 * Registra el movimiento del formulario. Devuelve true solo si quedó guardado, para que quien
 * llama no cierre la ventana (y pierda lo escrito) cuando falla.
 * alGuardar(movimiento): se llama apenas la base lo acepta.
 */
async function addEntry(seguirAgregando,alGuardar){
  const name=document.getElementById('inp-name').value.trim();
  const amount=redondear3(parseMontoFormateado(document.getElementById('inp-amount').value));
  const cat=document.getElementById('inp-cat').value;
  const date=document.getElementById('inp-date').value||todayStr();
  const acc=document.getElementById('inp-account').value;
  const type=document.getElementById('inp-type').value;
  if(!name){ toastError('⚠ Escribe una descripción'); marcarInvalido(document.getElementById('inp-name')); return false; }
  if(isNaN(amount)||amount<=0){ toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(document.getElementById('inp-amount')); return false; }

  const meta=ACCOUNTS_META[acc];
  const sign=type==='gasto'?1:-1;
  const curOverride=meta.currency==='USD'?document.getElementById('inp-currency').value:null;
  let entryCurrency=curOverride&&curOverride!==meta.currency?curOverride:undefined;

  // Cuenta en dólares + monto que solo tiene sentido en pesos (ej. 270.000): casi siempre se
  // escribió en pesos. Guardado como USD se multiplica por la TRM y aparece un gasto de cientos
  // de millones que descuadra todo el ciclo. Se pregunta antes de guardar.
  if(meta.currency==='USD'&&!entryCurrency&&amount>=UMBRAL_USD_SOSPECHOSO){
    const eranPesos=await customConfirm(
      `Escribiste ${fmtUSD(amount)} en ${meta.label} (≈ ${fmtCOP(amount*accounts.trm)} pesos).\n\n¿Ese monto era en pesos?`,
      {textoSi:'Sí, eran pesos',textoNo:'No, son dólares'});
    if(eranPesos)entryCurrency='COP';
  }

  let nativeAmount=amount;
  if(meta.currency==='USD'&&entryCurrency==='COP'){
    nativeAmount=amount/accounts.trm; // el monto se escribió en COP pero la cuenta guarda USD
  }

  let vehiculoTag=null;
  if(cat.startsWith('Vehículo')){
    const selVeh=document.getElementById('inp-vehiculo').value;
    if(selVeh==='__nuevo__'){
      const nuevoVeh=document.getElementById('inp-vehiculo-nuevo').value.trim();
      if(nuevoVeh){
        vehiculoTag=nuevoVeh;
        if(!vehiculos.includes(nuevoVeh)){
          vehiculos.push(nuevoVeh);
          populateVehiculoSelect();
          if(hayInternet())await saveConfiguracion();
        }
        document.getElementById('inp-vehiculo-nuevo').value='';
      }
    }else{
      vehiculoTag=selVeh;
    }
  }

  // Primero se guarda el movimiento (en la base o, sin internet, en la cola de este dispositivo);
  // solo si queda guardado se toca el saldo — así nunca hay un saldo sin su movimiento, ni al revés.
  const fila={
    user_id:currentUserId,fecha:date,nombre:name,monto:amount,moneda_override:entryCurrency||null,
    categoria:cat,account_id:accountIdBySlug[acc],tx_type:type,vehiculo:vehiculoTag||null,
  };
  const uid=nuevoUid();
  const metaGoal=goals.find(g=>g.type==='categoria'&&g.cat===cat);
  const montoCOP=entryCurrency==='COP'?amount:(meta.currency==='USD'?amount*accounts.trm:amount);
  const efectoMeta=type==='gasto'?montoCOP:-montoCOP;
  // En demo nada va a la cola: al volver la red se subiría a tu base real
  const sinBase=!modoDemo&&(!hayInternet()||cargaConFallos);
  let nuevoId=null, porSubir=false;
  try{
    if(!sinBase){
      const r=await insertarMovimiento(fila,uid);
      if(!r.error)nuevoId=r.id;
      // Con ids numéricos no se puede saber si alcanzó a entrar: reintentarlo podría duplicarlo
      else if(modoDemo||!esErrorDeRed(r.error)||(hayInternet()&&!_aceptaIdPropio()))throw r.error;
    }
    if(nuevoId===null){
      await encolarMovimiento({...fila,uid,slug:acc,
        efecto:redondear3((meta.type==='credito'?1:-1)*sign*nativeAmount),
        ...(metaGoal?{metaId:metaGoal.id,efectoMeta}:{})});
      nuevoId=uid; porSubir=true;
    }
  }catch(e){
    registrarErrorDiagnostico('fin_movimientos (crear)',e);
    toastError(esErrorDeRed(e)?'No se guardó: falló la conexión. Inténtalo otra vez.':'No se guardó. Inténtalo otra vez; si se repite, mira Diagnóstico.');
    return false;
  }

  if(meta.type==='credito'){
    accounts[acc]=redondear3(accounts[acc]+(sign*nativeAmount));
  }else{
    accounts[acc]=redondear3(accounts[acc]-(sign*nativeAmount));
  }

  entries.unshift({id:nuevoId,date,name,amount,cat,acc,txType:type,...(entryCurrency?{currency:entryCurrency}:{}),...(vehiculoTag?{vehiculo:vehiculoTag}:{}),...(porSubir?{porSubir:true}:{})});
  if(typeof alGuardar==='function')alGuardar(entries[0]);
  if(typeof bandejaGuardada==='function')bandejaGuardada();

  if(metaGoal){
    metaGoal.accumulated=(metaGoal.accumulated||0)+efectoMeta;
    if(!porSubir)await actualizarAcumuladoMeta(metaGoal);
  }

  document.getElementById('inp-name').value='';
  document.getElementById('inp-amount').value='';
  populateMonthSelector();
  currentMonth=cicloDe(date);
  document.getElementById('month-select').value=currentMonth;
  fillAccountInputs();
  render();
  if(porSubir)pintarRed(); // el saldo de la nube se actualiza cuando el movimiento suba
  else try{ await saveAccountsData(); }catch(e){}
  if(seguirAgregando){
    // Deja cuenta/categoría/fecha tal como están (lo normal es seguir registrando cosas parecidas) y solo enfoca el nombre
    document.getElementById('inp-name').focus();
    const statusEl=document.getElementById('sync-status');
    statusEl.style.display='block'; statusEl.style.opacity='1';
    statusEl.textContent='✓ Guardado. Escribe el siguiente.';
    statusEl.className='sync-status ok';
    setTimeout(()=>{statusEl.style.opacity='0.35'},1200);
  }else{
    cerrarModalNuevoMovimiento();
  }
  if(typeof avisarMovimientoGuardado==='function')avisarMovimientoGuardado(nuevoId,porSubir);
  return true;
}

/**
 * Guarda cambios de un movimiento en Supabase y CONFIRMA que la base los aceptó.
 *
 * Un update que las políticas de seguridad (RLS) no dejan pasar no devuelve error: simplemente
 * actualiza 0 filas. La app cambiaba el dato en pantalla, el cambio nunca llegaba a la base y al
 * recargar volvía todo como estaba — parecía que editar "no tenía impacto". Ahora se pide de
 * vuelta la fila actualizada y, si no vuelve ninguna, se avisa.
 */
async function guardarCambioMovimiento(ids,campos){
  const lista=Array.isArray(ids)?ids:[ids];
  const consulta=sb.from('fin_movimientos').update(campos);
  const {data,error}=await (lista.length===1?consulta.eq('id',lista[0]):consulta.in('id',lista)).select('id');
  if(error)throw error;
  const guardadas=(data||[]).length;
  if(guardadas<lista.length)throw new Error(`La base solo aceptó ${guardadas} de ${lista.length} cambios (revisa las políticas RLS de fin_movimientos)`);
}

function avisarGuardado(msg){
  const el=document.getElementById('save-toast');
  if(!el)return;
  clearTimeout(el._hideTimer);
  el.textContent=msg;
  el.style.cssText='display:block;opacity:1;background:rgba(11,138,95,.12);color:var(--safe);border:1px solid rgba(11,138,95,.35)';
  el._hideTimer=setTimeout(()=>{ el.style.opacity='0'; setTimeout(()=>{ el.style.display='none'; },300); },2000);
}

// Montos a partir de los cuales un movimiento casi seguro está mal registrado.
const UMBRAL_USD_SOSPECHOSO=10000;      // 10.000 USD de un solo golpe: lo normal es que fueran pesos
const UMBRAL_COP_SOSPECHOSO=50000000;   // 50 millones en un solo movimiento

/** Un movimiento cuyo monto en pesos es absurdo para esta app (casi siempre: pesos guardados como dólares). */
function montoSospechoso(e){
  if(e.cat==='[Ajuste de saldo]'||esPrestamo(e))return false; // un préstamo grande en dólares es legítimo
  const meta=ACCOUNTS_META[e.acc];
  if(!meta)return false;
  if((e.currency||meta.currency)==='USD')return e.amount>=UMBRAL_USD_SOSPECHOSO;
  return e.amount>=UMBRAL_COP_SOSPECHOSO;
}

/** Cuánto movió el movimiento en la moneda de SU cuenta (lo que tocó el saldo). */
function montoNativo(e,meta){
  const cur=e.currency||meta.currency;
  if(cur===meta.currency)return e.amount;
  return meta.currency==='USD'?e.amount/accounts.trm:e.amount*accounts.trm;
}

/**
 * Cambia la moneda de un movimiento (USD ↔ COP). Antes solo cambiaba la etiqueta: el saldo de la
 * cuenta seguía descontado con el monto equivocado (ej. 270.000 USD en vez de 270.000 pesos).
 * Ahora ofrece también deshacer ese descuento, mostrando cómo queda el saldo — no se hace sin
 * preguntar porque, si ya ajustaste el saldo a mano, corregirlo otra vez lo descuadraría.
 */
async function fixCurrency(id){
  const e=entries.find(x=>x.id===id);
  if(!e)return;
  if(esPrestamo(e)&&prestamoDeMovimiento(e)){ await avisarMovimientoDePrestamo(); return; }
  const meta=ACCOUNTS_META[e.acc];
  if(!meta)return;
  const antes=montoNativo(e,meta);
  const actual=e.currency||meta.currency;
  e.currency=actual==='USD'?'COP':'USD';
  const despues=montoNativo(e,meta);

  // Mismo signo que addEntry: un gasto baja el saldo (o sube la deuda de una tarjeta)
  const sign=e.txType==='gasto'?1:-1;
  const delta=sign*(despues-antes);
  const saldoNuevo=redondear3(meta.type==='credito'?accounts[e.acc]+delta:accounts[e.acc]-delta);
  const fmt=n=>meta.currency==='USD'?fmtUSD(n):fmtCOP(n);
  const corregirSaldo=Math.abs(delta)>0.005&&await customConfirm(
    `"${e.name}" ahora queda en ${e.currency==='COP'?fmtCOP(e.amount):fmtUSD(e.amount)}.\n\n`+
    `¿Corregir también el saldo de ${meta.label}?\nHoy: ${fmt(accounts[e.acc])}\nQuedaría: ${fmt(saldoNuevo)}\n\n`+
    `Si ya habías ajustado ese saldo a mano, elige "Solo el movimiento".`,
    {textoSi:'Sí, corregir saldo',textoNo:'Solo el movimiento'});
  if(corregirSaldo)accounts[e.acc]=saldoNuevo;

  fillAccountInputs();
  render();
  try{
    await guardarCambioMovimiento(id,{moneda_override:e.currency});
    avisarGuardado('✓ Moneda corregida');
  }catch(err){
    registrarErrorDiagnostico('fin_movimientos (corregir moneda)',err);
    toastError('No se guardó el cambio. Al recargar verás el dato anterior.');
  }
  if(corregirSaldo){ try{ await saveAccountsData(); }catch(err){} }
}

/** Aviso arriba de todo con los movimientos de monto absurdo, para corregirlos con un toque. */
function renderAlertaMontos(){
  const el=document.getElementById('alerta-montos');
  if(!el)return;
  const sospechosos=entries.filter(e=>!cuentaArchivada(e.acc)&&montoSospechoso(e)).sort((a,b)=>b.date.localeCompare(a.date));
  if(!sospechosos.length){ el.style.display='none'; el.innerHTML=''; return; }
  el.style.display='block';
  const enUSD=sospechosos.filter(e=>(e.currency||ACCOUNTS_META[e.acc].currency)==='USD');
  el.innerHTML=`<div class="alerta-montos-titulo">⚠ ${sospechosos.length===1?'Hay un movimiento':'Hay '+sospechosos.length+' movimientos'} con un monto que no cuadra — por eso los totales salen gigantes</div>`+
    `<div class="alerta-montos-acciones">`+
      (enUSD.length>1?`<button class="alerta-montos-btn is-solid" onclick="fixCurrencyTodos()">Todos eran pesos (${enUSD.length})</button>`:'')+
      `<button class="alerta-montos-btn" onclick="verMontosSospechosos()">Verlos en Movimientos</button>`+
    `</div><div class="alerta-montos-lista">`+
    sospechosos.map(e=>{
      const meta=ACCOUNTS_META[e.acc];
      const usd=(e.currency||meta.currency)==='USD';
      const monto=usd?fmtUSD(e.amount):fmtCOP(e.amount);
      const accion=usd
        ?`<button class="alerta-montos-btn" onclick="fixCurrency('${e.id}')">Eran pesos</button>`
        :`<button class="alerta-montos-btn" onclick="openEditEntryModal('${e.id}')">Revisar</button>`;
      return `<div class="alerta-montos-fila"><div><strong>${esc(e.name)}</strong> · ${monto}${usd?` <span class="alerta-montos-cop">(≈ ${fmtCOP(entryCOP(e))})</span>`:''}<div class="alerta-montos-sub">${fmtDate(e.date)} · ${esc(meta.label)}</div></div>${accion}</div>`;
    }).join('')+`</div>`;
}

/**
 * Corrige de una vez todos los movimientos en dólares de monto absurdo (los marca como pesos).
 * Igual que fixCurrency, el saldo se corrige solo si confirmas, mostrando cómo queda cada cuenta.
 */
async function fixCurrencyTodos(){
  const lista=entries.filter(e=>!cuentaArchivada(e.acc)&&montoSospechoso(e)&&(e.currency||ACCOUNTS_META[e.acc].currency)==='USD');
  if(!lista.length)return;
  const ok=await customConfirm(`Se van a marcar ${lista.length} movimientos como pesos:\n\n`+
    lista.slice(0,8).map(e=>`• ${e.name}: ${fmtCOP(e.amount)}`).join('\n')+(lista.length>8?`\n… y ${lista.length-8} más`:''),
    {textoSi:'Sí, eran pesos',textoNo:'Cancelar'});
  if(!ok)return;

  // Cuánto hay que devolverle a cada cuenta: lo que se descontó en USD menos lo que debió descontarse
  const deltas={};
  lista.forEach(e=>{
    const meta=ACCOUNTS_META[e.acc];
    const antes=montoNativo(e,meta);
    e.currency='COP';
    const despues=montoNativo(e,meta);
    const sign=e.txType==='gasto'?1:-1;
    deltas[e.acc]=(deltas[e.acc]||0)+sign*(despues-antes);
  });
  const nuevos={};
  Object.keys(deltas).forEach(acc=>{
    const meta=ACCOUNTS_META[acc];
    nuevos[acc]=redondear3(meta.type==='credito'?accounts[acc]+deltas[acc]:accounts[acc]-deltas[acc]);
  });
  const fmtAcc=(acc,n)=>ACCOUNTS_META[acc].currency==='USD'?fmtUSD(n):fmtCOP(n);
  const corregirSaldo=await customConfirm('¿Corregir también los saldos?\n\n'+
    Object.keys(nuevos).map(acc=>`${ACCOUNTS_META[acc].label}: ${fmtAcc(acc,accounts[acc])} → ${fmtAcc(acc,nuevos[acc])}`).join('\n')+
    '\n\nSi ya ajustaste esos saldos a mano, elige "Solo los movimientos".',
    {textoSi:'Sí, corregir saldos',textoNo:'Solo los movimientos'});
  if(corregirSaldo)Object.assign(accounts,nuevos);

  fillAccountInputs();
  render();
  try{
    await guardarCambioMovimiento(lista.map(e=>e.id),{moneda_override:'COP'});
    avisarGuardado(`✓ ${lista.length} movimientos corregidos`);
  }catch(err){
    registrarErrorDiagnostico('fin_movimientos (corregir moneda en lote)',err);
    toastError('Algunas correcciones no se guardaron. Revisa la lista e inténtalo otra vez.');
  }
  if(corregirSaldo){ try{ await saveAccountsData(); }catch(err){} }
}

let _editEntryId=null;
function openEditEntryModal(id){
  const e=entries.find(x=>x.id===id);
  if(!e)return;
  if(esPrestamo(e)&&prestamoDeMovimiento(e)){ avisarMovimientoDePrestamo(); return; }
  if(cuentaArchivada(e.acc)){ avisarCuentaArchivada(); return; }
  _editEntryId=id;
  const meta=ACCOUNTS_META[e.acc];
  const curDisplay=e.currency||meta.currency;
  const amtStr=curDisplay==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);
  const esIngreso=e.txType==='ingreso';
  document.getElementById('edit-entry-modal-text').textContent=`${e.name} — actualmente ${amtStr} en ${meta.label} · ${scat(e.cat)}`;
  const badge=document.getElementById('edit-entry-tipo-badge');
  badge.textContent=esIngreso?'Ingreso':'Gasto';
  badge.className='tipo-tab '+(esIngreso?'tipo-tab-ingreso active':'tipo-tab-gasto active');
  badge.style.padding='5px 12px';
  badge.style.cursor='default';

  const accSel=document.getElementById('edit-entry-account');
  const liquidas=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type!=='credito'&&ACCOUNTS_META[k].currency==='COP'&&!dynamicAccounts[k]);
  const tarjetas=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type==='credito');
  const dolares=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].currency==='USD'&&!dynamicAccounts[k]);
  const dinamicas=Object.keys(dynamicAccounts);
  const opt=k=>`<option value="${k}">${ACCOUNTS_META[k].label}</option>`;
  accSel.innerHTML=
    (liquidas.length?`<optgroup label="Cuentas en pesos (COP)">${liquidas.map(opt).join('')}</optgroup>`:'')+
    (tarjetas.length?`<optgroup label="Tarjetas de crédito">${tarjetas.map(opt).join('')}</optgroup>`:'')+
    (dolares.length?`<optgroup label="Dólares (USD)">${dolares.map(opt).join('')}</optgroup>`:'')+
    (dinamicas.length?`<optgroup label="Otras cuentas">${dinamicas.map(opt).join('')}</optgroup>`:'');
  accSel.value=e.acc;

  const catSel=document.getElementById('edit-entry-category');
  catSel.innerHTML=document.getElementById('inp-cat').innerHTML; // mismas opciones/optgroups, incluye metas por categoría
  quitarCategoriasOcultas(catSel,e.cat);
  catSel.value=e.cat;

  const amtInp=document.getElementById('edit-entry-amount');
  amtInp.type='text'; amtInp.inputMode='decimal'; amtInp.oninput=()=>formatearInputMonto(amtInp);
  amtInp.setAttribute('data-currency',curDisplay==='USD'?'USD':'COP');
  amtInp.value=textoMonto(e.amount,curDisplay==='USD');
  document.getElementById('edit-entry-amount-label').textContent=`Monto (${curDisplay})`;

  onEditEntryAccountChange();
  const cop=entryCOP(e);
  const fixBtn=document.getElementById('edit-entry-fix-currency-btn');
  if(fixBtn) fixBtn.style.display=(montoSospechoso(e)&&(e.currency||meta.currency)==='USD')?'block':'none';
  document.getElementById('edit-entry-modal').style.display='flex';
}

function fixCurrencyDesdeModal(){
  const id=_editEntryId;
  resolverEditEntryModal(false);
  fixCurrency(id);
}

function onEditEntryAccountChange(){
  const acc=document.getElementById('edit-entry-account').value;
  const meta=ACCOUNTS_META[acc];
  const row=document.getElementById('edit-entry-currency-row');
  row.style.display=meta.currency==='USD'?'block':'none';
  if(meta.currency==='USD')document.getElementById('edit-entry-currency').value='USD';
  const label=document.getElementById('edit-entry-amount-label');
  const currencyChoice=meta.currency==='USD'?document.getElementById('edit-entry-currency').value:meta.currency;
  label.textContent=`Monto (${currencyChoice})`;
  const amtInpChg=document.getElementById('edit-entry-amount');
  const currentVal=amtInpChg.value;
  // El valor se interpreta con el formato que TENÍA el campo, y se convierte antes de cambiar
  // el type. Antes se asignaba type='number' y en la línea siguiente se preguntaba si el type
  // era 'text' — nunca lo era, así que la conversión no ocurría y un monto COP de "36.000"
  // acababa leyéndose como 36 en el input numérico.
  const valorNumerico=parseMontoFormateado(currentVal);
  amtInpChg.type='text'; amtInpChg.inputMode='decimal'; amtInpChg.oninput=()=>formatearInputMonto(amtInpChg);
  amtInpChg.setAttribute('data-currency',currencyChoice==='USD'?'USD':'COP');
  amtInpChg.value=valorNumerico?textoMonto(valorNumerico,currencyChoice==='USD'):'';
}
document.getElementById('edit-entry-currency')?.addEventListener('change',onEditEntryAccountChange);

async function resolverEditEntryModal(confirmado){
  const id=_editEntryId;
  // Cancelar sí cierra de inmediato; confirmar solo cierra si el monto es válido.
  // Antes se cerraba y se anulaba _editEntryId ANTES de validar, así que un monto inválido
  // descartaba la edición en silencio: el aviso salía sobre la pantalla de fondo y el campo
  // que marcarInvalido() intentaba resaltar ya no estaba a la vista.
  if(!confirmado||!id){
    document.getElementById('edit-entry-modal').style.display='none';
    _editEntryId=null;
    return;
  }
  const e=entries.find(x=>x.id===id);
  if(!e){
    document.getElementById('edit-entry-modal').style.display='none';
    _editEntryId=null;
    return;
  }

  const newAcc=document.getElementById('edit-entry-account').value;
  const newMeta=ACCOUNTS_META[newAcc];
  const newCurrencyChoice=newMeta.currency==='USD'?document.getElementById('edit-entry-currency').value:newMeta.currency;
  const newCat=document.getElementById('edit-entry-category').value;
  const _amtInp=document.getElementById('edit-entry-amount');
  const montoEscrito=redondear3(parseMontoFormateado(_amtInp.value));
  if(isNaN(montoEscrito)||montoEscrito<=0){ toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(_amtInp); return; }

  // Validado: ya se puede cerrar y soltar el id.
  document.getElementById('edit-entry-modal').style.display='none';
  _editEntryId=null;

  const oldAcc=e.acc;
  const oldMeta=ACCOUNTS_META[oldAcc];
  const oldCurrency=e.currency||oldMeta.currency; // moneda REAL en la que ocurrió el gasto originalmente
  const oldAmount=e.amount;
  const oldCat=e.cat;
  const sign=e.txType==='gasto'?1:-1;

  // 1. Revertir el impacto en la cuenta anterior con lo que REALMENTE movió en su moneda.
  // Antes se usaba el monto escrito tal cual: un gasto de 45.000 pesos en una cuenta en dólares
  // devolvía 45.000 USD al saldo al editarlo.
  const viejoNativo=montoNativo(e,oldMeta);
  if(oldMeta.type==='credito'){ accounts[oldAcc]=redondear3(accounts[oldAcc]-(sign*viejoNativo)); }
  else{ accounts[oldAcc]=redondear3(accounts[oldAcc]+(sign*viejoNativo)); }

  // 2. El monto escrito está en la moneda elegida (newCurrencyChoice); se guarda tal cual
  const nuevoAmountNativo=montoEscrito;
  const nuevoEnSuCuenta=newCurrencyChoice===newMeta.currency?montoEscrito
    :(newMeta.currency==='USD'?montoEscrito/accounts.trm:montoEscrito*accounts.trm);

  // 3. Aplicar el impacto en la cuenta nueva, en la moneda de esa cuenta
  if(newMeta.type==='credito'){ accounts[newAcc]=redondear3(accounts[newAcc]+(sign*nuevoEnSuCuenta)); }
  else{ accounts[newAcc]=redondear3(accounts[newAcc]-(sign*nuevoEnSuCuenta)); }

  // 4. Ajustar metas acumuladas por categoría (considerando que categoría y/o monto pudieron cambiar)
  const montoViejoCOP=oldCurrency==='USD'?oldAmount*accounts.trm:oldAmount;
  const montoNuevoCOP=newCurrencyChoice==='USD'?nuevoAmountNativo*accounts.trm:nuevoAmountNativo;
  const oldGoal=goals.find(g=>g.type==='categoria'&&g.cat===oldCat);
  const newGoal=goals.find(g=>g.type==='categoria'&&g.cat===newCat);
  let goalsChanged=false;
  if(oldGoal){
    oldGoal.accumulated=(oldGoal.accumulated||0)-(e.txType==='gasto'?montoViejoCOP:-montoViejoCOP);
    goalsChanged=true;
  }
  if(newGoal){
    newGoal.accumulated=(newGoal.accumulated||0)+(e.txType==='gasto'?montoNuevoCOP:-montoNuevoCOP);
    goalsChanged=true;
  }

  // 5. Actualizar la entrada
  e.acc=newAcc;
  e.cat=newCat;
  e.amount=nuevoAmountNativo;
  if(newMeta.currency==='USD'&&newCurrencyChoice==='COP'){ e.currency='COP'; }
  else{ delete e.currency; }
  if(!newCat.startsWith('Vehículo')&&e.vehiculo)delete e.vehiculo;

  fillAccountInputs();
  render();
  try{
    await guardarCambioMovimiento(id,{
      categoria:e.cat,
      account_id:accountIdBySlug[e.acc],
      monto:e.amount,
      moneda_override:e.currency||null,
      vehiculo:e.vehiculo||null,
    });
    avisarGuardado('✓ Cambios guardados');
    await saveAccountsData();
    if(goalsChanged){
      if(oldGoal)await actualizarAcumuladoMeta(oldGoal);
      if(newGoal&&newGoal!==oldGoal)await actualizarAcumuladoMeta(newGoal);
    }
  }catch(err){
    registrarErrorDiagnostico('fin_movimientos (editar)',err);
    toastError('No se guardó el cambio. Al recargar verás el dato anterior.');
  }
}

// ─── Mover un movimiento de categoría (desde Presupuesto) ───────────────────
let _moverCatId=null;

/** Abre el selector de categorías para mover este movimiento a otra. */
function abrirMoverCategoria(id){
  const e=entries.find(x=>x.id===id);
  if(!e)return;
  if(esPrestamo(e)&&prestamoDeMovimiento(e)){ avisarMovimientoDePrestamo(); return; }
  _moverCatId=id;
  const sel=document.getElementById('mover-cat-select');
  sel.innerHTML=document.getElementById('inp-cat').innerHTML;
  sel.value=e.cat;
  abrirCatPicker('mover-cat-select');
  document.getElementById('cat-picker-titulo').textContent=`Mover «${e.name}» a…`;
}

document.getElementById('mover-cat-select')?.addEventListener('change',ev=>{
  const id=_moverCatId;
  _moverCatId=null;
  if(id)moverMovimientoACategoria(id,ev.target.value);
});

/** Cambia la categoría de un movimiento (solo eso: no toca montos ni saldos) y la guarda verificada. */
async function moverMovimientoACategoria(id,nuevaCat){
  const e=entries.find(x=>x.id===id);
  if(!e||!nuevaCat||e.cat===nuevaCat)return;
  const anterior=e.cat;
  const montoCOP=entryCOP(e)*(e.txType==='gasto'?1:-1);
  e.cat=nuevaCat;
  if(!nuevaCat.startsWith('Vehículo')&&e.vehiculo)delete e.vehiculo;
  // Las metas por categoría llevan su propio acumulado: sale de una y entra en la otra
  const metaVieja=goals.find(g=>g.type==='categoria'&&g.cat===anterior);
  const metaNueva=goals.find(g=>g.type==='categoria'&&g.cat===nuevaCat);
  if(metaVieja)metaVieja.accumulated=(metaVieja.accumulated||0)-montoCOP;
  if(metaNueva)metaNueva.accumulated=(metaNueva.accumulated||0)+montoCOP;
  render();
  try{
    await guardarCambioMovimiento(id,{categoria:nuevaCat,vehiculo:e.vehiculo||null});
    avisarGuardado(`✓ «${e.name}» movido a ${scat(nuevaCat)}`);
    if(metaVieja)await actualizarAcumuladoMeta(metaVieja);
    if(metaNueva)await actualizarAcumuladoMeta(metaNueva);
  }catch(err){
    // No quedó en la base: se deshace en pantalla para no mostrar algo que no es real
    e.cat=anterior;
    if(metaVieja)metaVieja.accumulated=(metaVieja.accumulated||0)+montoCOP;
    if(metaNueva)metaNueva.accumulated=(metaNueva.accumulated||0)-montoCOP;
    render();
    registrarErrorDiagnostico('fin_movimientos (mover categoría)',err);
    toastError('No se pudo cambiar la categoría. Sigue como estaba.');
  }
}


async function eliminarDesdeModalEdicion(){
  const id=_editEntryId;
  if(!id)return;
  document.getElementById('edit-entry-modal').style.display='none';
  await deleteEntry(id);
}

/**
 * La otra pata de una transferencia: mismo nombre y fecha, tipo opuesto (una es gasto en el
 * origen, la otra ingreso en el destino). Las dos se insertan juntas en doTransfer(), así que
 * comparten nombre exacto a propósito — es la única forma de encontrarlas de vuelta, porque no
 * hay una columna que las vincule (el esquema no está versionado, ver sql/README.md).
 * Transferencias de antes de este cambio solo tienen una pata y no encuentran pareja aquí.
 */
function parejaDeTransferencia(e){
  if(e.cat!=='Transferencia')return null;
  return entries.find(o=>o.id!==e.id&&o.cat==='Transferencia'&&o.date===e.date&&o.name===e.name&&o.txType!==e.txType)||null;
}

function _revertirSaldoDeEntry(e){
  const meta=ACCOUNTS_META[e.acc];
  const sign=e.txType==='gasto'?1:-1;
  // En la moneda de la cuenta: 45.000 pesos gastados desde una cuenta en dólares devuelven ~11 USD, no 45.000 USD
  const movido=montoNativo(e,meta);
  if(meta.type==='credito'){ accounts[e.acc]=redondear3(accounts[e.acc]-(sign*movido)); }
  else{ accounts[e.acc]=redondear3(accounts[e.acc]+(sign*movido)); }
}

/** Borra un movimiento que aún no ha subido: solo existe en este dispositivo, así que no necesita internet. */
async function quitarMovimientoPorSubir(e,sinPreguntar){
  const item=colaMovs.find(m=>m.uid===e.id||m.cloudId===e.id);
  if(!item||subiendoCola||item.status==='subido'){ toastError('Este movimiento se está subiendo. Inténtalo en unos segundos.'); return false; }
  if(sinPreguntar!==true&&!await customConfirm(`¿Eliminar "${e.name}"?\n\nAún no se ha subido. El saldo vuelve a como estaba.`,{textoSi:'Sí, eliminar'}))return false;
  if(subiendoCola||!colaMovs.includes(item)){ toastError('Este movimiento acaba de subirse. Inténtalo otra vez.'); return false; }
  await sacarDeCola(item);
  accounts[item.slug]=redondear3(accounts[item.slug]-item.efecto);
  const g=item.metaId!=null&&goals.find(x=>String(x.id)===String(item.metaId));
  if(g)g.accumulated=(g.accumulated||0)-item.efectoMeta;
  entries=entries.filter(x=>x!==e);
  fillAccountInputs(); render(); pintarRed();
  return true;
}

async function deleteEntry(id,sinPreguntar=false){
  const e=entries.find(x=>x.id===id);
  if(!e)return false;
  if(esPrestamo(e)&&typeof prestamoDeMovimiento==='function'&&prestamoDeMovimiento(e)){ await avisarMovimientoDePrestamo(); return false; }
  if(e.porSubir)return quitarMovimientoPorSubir(e,sinPreguntar);
  const otraPata=parejaDeTransferencia(e);
  if(cuentaArchivada(e.acc)||(otraPata&&cuentaArchivada(otraPata.acc))){ await avisarCuentaArchivada(); return false; }
  if(typeof exigirInternet==='function'&&!exigirInternet('eliminar'))return false;
  const meta=ACCOUNTS_META[e.acc];
  const montoStr=(e.currency||meta.currency)==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);

  // Si es una transferencia con las dos patas registradas, hay que borrar y revertir ambas:
  // borrar solo el origen dejaría el destino con un saldo que ya no tiene ningún movimiento
  // detrás — plata duplicada de forma permanente.
  const pareja=parejaDeTransferencia(e);
  const metaPareja=pareja?ACCOUNTS_META[pareja.acc]:null;
  const mensaje=pareja
    ? `¿Eliminar esta transferencia?\n\n"${e.name}"\n${fmtDate(e.date)}\n\nLos saldos de ${meta.label} y ${metaPareja.label} vuelven a como estaban.`
    : `¿Eliminar este movimiento?\n\n"${e.name}"\n${montoStr} — ${meta.label}\n${fmtDate(e.date)}\n\nEl saldo de la cuenta vuelve a como estaba.`;
  const confirmado=sinPreguntar===true||await customConfirm(mensaje);
  if(!confirmado)return false;

  _revertirSaldoDeEntry(e);
  if(pareja)_revertirSaldoDeEntry(pareja);

  const metaGoal=goals.find(g=>g.type==='categoria'&&g.cat===e.cat);
  if(metaGoal){
    const montoCOP=e.currency==='COP'?e.amount:(meta.currency==='USD'?e.amount*accounts.trm:e.amount);
    metaGoal.accumulated=(metaGoal.accumulated||0)-(e.txType==='gasto'?montoCOP:-montoCOP);
    await actualizarAcumuladoMeta(metaGoal);
  }

  entries=entries.filter(x=>x.id!==id&&(!pareja||x.id!==pareja.id));
  fillAccountInputs();
  render();
  try{
    const ids=pareja?[id,pareja.id]:[id];
    const {error}=await sb.from('fin_movimientos').delete().in('id',ids);
    if(error)throw error;
    await saveAccountsData();
  }catch(err){ registrarErrorDiagnostico('fin_movimientos (borrar)',err); }
  return true;
}

function toggleFiltrosMovimientos(abrir){
  const h=document.querySelector('#tab-movimientos .entries-header');
  const abierto=h.classList.toggle('filtros-abiertos',abrir);
  document.getElementById('filtros-toggle').setAttribute('aria-expanded',abierto);
  // El display en línea es lo que modales.js mira para cerrar con Escape y retener el foco
  document.getElementById('fbar-filtros').style.display=abierto?'flex':'';
  document.body.style.overflow=abierto?'hidden':'';
}

function switchTab(tab,btn){
  document.body.dataset.tab=tab;
  document.querySelectorAll('.tab-content').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(t=>t.classList.remove('active'));
  document.getElementById('tab-'+tab).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(t=>t.removeAttribute('aria-current'));
  if(btn){ btn.classList.add('active'); btn.setAttribute('aria-current','page'); } // Diagnóstico ya no tiene botón visible en la barra principal — se abre desde el menú de usuario, sin marcar ningún ítem de nav como activo
  if(tab==='metricas')renderMetrics();
  if(tab==='metas')renderGoals();
  if(tab==='diagnostico')renderDiagnostico();
  const fab=document.getElementById('fab-nuevo-movimiento');
  if(fab){
    const visible=tab==='cuentas'||tab==='movimientos';
    fab.classList.toggle('fab-hidden',!visible);
  }
}

function entryCOP(e){
  const meta=ACCOUNTS_META[e.acc];
  if(!meta)return e.amount; // cuenta eliminada — devuelve el monto sin convertir
  const currency=e.currency||meta.currency;
  return currency==='USD'?e.amount*accounts.trm:e.amount;
}

