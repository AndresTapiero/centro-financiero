// bandeja.js — «Por aprobar»: movimientos leídos de los correos del banco.
// Aquí nada se guarda solo: se abre el formulario de siempre ya lleno y tú confirmas.
// Los correos los deja en fin_bandeja el script de tools/correo-a-bandeja.gs.

let bandeja=[];            // filas pendientes de fin_bandeja, ya leídas
let _bandejaEnCurso=null;  // {id, clave} mientras el formulario abierto viene de la bandeja

const NOMBRE_ORIGEN={davivienda:'Davivienda',rappicard:'RappiCard',payoneer:'Payoneer'};

/** "$1,234,567" o "12,345" → pesos de Davivienda y dólares de Payoneer (coma de miles). */
function numeroConComas(t){ return Number(String(t||'').replace(/[,\s$]/g,'').replace(/\.$/,'')); }
/** "$ 12.345,67" → RappiCard (punto de miles, coma decimal). */
function numeroConPuntos(t){ return Number(String(t||'').replace(/[.\s$]/g,'').replace(',','.')); }

function fechaBogota(iso){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));
}

/**
 * Entiende un correo. Devuelve {tipo, monto, moneda, comercio, fecha, ultimos4, …},
 * null si no es un movimiento (rechazos, avisos) o {tipo:'ilegible'} si no se pudo leer.
 */
function leerCorreo(fila){
  const t=String(fila.cuerpo||'').replace(/[*|]/g,m=>m==='*'?'*':' ').replace(/\s+/g,' ');
  const base={fecha:fechaBogota(fila.recibido),moneda:'COP'};
  const ilegible={...base,tipo:'ilegible'};
  if(/rechazad|declinad/i.test(t))return null;

  // Extracto de tarjeta: no es un movimiento, avisa cuánto hay que pagar y hasta cuándo
  if(/extracto/i.test(fila.asunto||''))return leerExtracto(fila,t.replace(/\*/g,' '),base);

  if(fila.origen==='davivienda'){
    const clase=(t.match(/Clase de Movimiento:\s*(.+?)[\s.,]*(?:Respuesta:|Lugar de Transacci)/i)||[])[1];
    const monto=numeroConComas((t.match(/Valor Transacci\S+:\s*\$?\s*([\d.,]+)/i)||[])[1]);
    const fecha=(t.match(/Fecha:\s*(\d{4})\/(\d{2})\/(\d{2})/)||[]).slice(1).join('-');
    const comercio=((t.match(/Lugar de Transacci\S+:\s*(.*?)\s*(?:Atentamente|$)/i)||[])[1]||'').trim();
    const ultimos4=(t.match(/terminada[^*\d]*\**\s*(\d{4})/i)||[])[1]||'';
    if(!clase||!monto)return ilegible;
    const d={...base,fecha:fecha||base.fecha,monto,comercio,ultimos4,clase:clase.trim(),
      esTarjeta:/Tarjeta Cr/i.test(t.split(/Fecha:/)[0])};
    if(/pago tarjeta/i.test(clase)||/PSE BANCO DAVIVIENDA/i.test(comercio))return{...d,tipo:'pago-tarjeta'};
    if(/^abono/i.test(d.clase))return{...d,tipo:'ingreso',comercio:/^0*$/.test(comercio)?d.clase:comercio};
    if(/reversi|anulaci|devoluci/i.test(clase))return{...d,tipo:'ingreso'};
    const respuesta=(t.match(/Respuesta:\s*([A-Za-zÁÉÍÓÚáéíóú]+)/i)||[])[1];
    if(respuesta&&!/^aprobad/i.test(respuesta))return null;
    if(!/^(compra|descuento|retiro)/i.test(d.clase))return{...d,tipo:'duda',comercio:comercio||d.clase};
    return{...d,tipo:'gasto',aCuenta:/transferencia/i.test(d.clase),comercio:comercio&&!/^(app davivienda|www\.)/i.test(comercio)?comercio:d.clase.replace(/^Descuento\s+/i,'')};
  }

  if(fila.origen==='rappicard'){
    const monto=numeroConPuntos((t.match(/Monto\D{0,6}\$?\s*([\d.,]+)/i)||[])[1]);
    const comercio=((t.match(/Comercio\s+(.*?)\s*Fecha de la/i)||[])[1]||'').trim();
    const fecha=(t.match(/Fecha de la transacci\S+\s*(\d{4}-\d{2}-\d{2})/i)||[])[1];
    const ultimos4=(t.match(/todo de pago\D{0,8}(\d{4})/i)||[])[1]||'';
    if(!monto||!comercio)return ilegible;
    return{...base,fecha:fecha||base.fecha,tipo:'gasto',monto,comercio,ultimos4,esTarjeta:true};
  }

  if(fila.origen==='payoneer'){
    const monto=numeroConComas((t.match(/Monto\s*\$\s*([\d.,]+)/i)||[])[1]);
    if(!monto)return ilegible;
    const recibido=numeroConComas((t.match(/Monto transferido a la cuenta bancaria\s*([\d.,]+)\s*COP/i)||[])[1]);
    if(recibido){
      const trm=numeroConComas((t.match(/1 USD\s*=\s*([\d.,]+)\s*COP/i)||[])[1]);
      const destino4=(t.match(/d.gitos de la cuenta bancaria\)?:?\s*(\d{4})/i)||[])[1]||'';
      return{...base,tipo:'retiro',moneda:'USD',monto,recibido,trm,destino4,comercio:'Retiro a tu banco'};
    }
    const de=((t.match(/Enviado por\s+(.*?)\s*ID de pago/i)||[])[1]||'').trim();
    return{...base,tipo:'ingreso',moneda:'USD',monto,comercio:de?`Pago de ${de}`:'Pago recibido',ultimos4:''};
  }
  return ilegible;
}

const MESES_EXTRACTO=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
/** Los dos bancos escriben las cifras del extracto con coma de miles (distinto a los avisos de RappiCard). */
function leerExtracto(fila,t,base){
  const monto=numeroConComas((t.match(/Pago m.nimo:?\s*\$\s*([\d.,]+)/i)||[])[1]);
  const f=t.match(/Fecha l.mite de pago:?\s*(\d{1,2})[\s\/-]+([a-z]{3})[a-z]*[\s\/-]+(\d{4})/i);
  const mes=f?MESES_EXTRACTO.indexOf(f[2].toLowerCase())+1:0;
  if(!monto||!mes)return{...base,tipo:'ilegible'};
  const ultimos4=(t.match(/terminada en\s*(\d{4})/i)||[])[1]||'';
  return{...base,tipo:'extracto',monto,limite:`${f[3]}-${String(mes).padStart(2,'0')}-${f[1].padStart(2,'0')}`,ultimos4,esTarjeta:true,comercio:'Extracto de tarjeta'};
}

/** La tarjeta del extracto solo si no hay duda: la que ya elegiste, la única con el nombre del banco o la única que tienes. */
function tarjetaSegura(origen,ultimos4){
  const tarjetas=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type==='credito');
  const guardada=cuentasDeBandeja()[claveProducto(origen,ultimos4,true)];
  if(tarjetas.includes(guardada))return guardada;
  const marca=origen==='rappicard'?'rappi':origen;
  const porNombre=tarjetas.filter(k=>String(ACCOUNTS_META[k].label).toLowerCase().includes(marca));
  if(porNombre.length===1)return porNombre[0];
  return tarjetas.length===1?tarjetas[0]:null;
}

/** El pendiente de pago de esa tarjeta que corresponde a esa fecha límite, si ya existe. */
function pendienteDeExtracto(tarjeta,limite,lista){
  return lista.filter(p=>!p.isIncome&&p.cat==='Pago Deuda'&&tarjetaDePago(p.name)===tarjeta&&(!p.date||diasEntre(p.date,limite)<=20))
    .sort((a,b)=>diasEntre(a.date||limite,limite)-diasEntre(b.date||limite,limite))[0]||null;
}
/** ¿Ya pagaste ese valor después del extracto? */
function extractoPagado(d,movimientos){
  // Desde unos días antes: a veces pagas el mismo día y el correo llega después
  return movimientos.some(e=>e.cat==='Pago Deuda'&&Math.abs(e.amount-d.monto)<1&&(e.date>=d.fecha||diasEntre(e.date,d.fecha)<=5));
}

/** Deja en Pendientes el pago mínimo del extracto: actualiza el que haya o crea uno. */
async function pagoMinimoDeBandeja(id){
  const fila=bandeja.find(f=>f.id===id);
  const d=fila&&leerCorreo(fila);
  if(!d||d.tipo!=='extracto')return;
  let tarjeta=tarjetaSegura(fila.origen,d.ultimos4);
  if(!tarjeta){
    const primera=Object.keys(ACCOUNTS_META).find(k=>ACCOUNTS_META[k].type==='credito');
    if(!primera){ toastError('⚠ Primero crea en Cuentas la tarjeta de este extracto'); return; }
    tarjeta=await customAccountPrompt(`¿De qué tarjeta es este extracto de ${NOMBRE_ORIGEN[fila.origen]}?`,primera);
    if(!tarjeta)return;
    if(ACCOUNTS_META[tarjeta].type!=='credito'){ toastError('⚠ Elige una tarjeta de crédito'); return; }
  }
  const nombre=ACCOUNTS_META[tarjeta].label, actual=pendienteDeExtracto(tarjeta,d.limite,pendientes);
  const texto=`${nombre}: pago mínimo ${fmtCOP(d.monto)}, hasta el ${fmtDate(d.limite)}.\n\n`
    +(actual?`Se actualiza «${actual.name}», que hoy está en ${fmtCOP(actual.amount)}.`:'Se crea el pendiente en Pendientes.');
  if(!await customConfirm(texto,{textoSi:actual?'Sí, actualizar':'Sí, crear'}))return;
  if(actual){
    const {data,error}=await sb.from('fin_pendientes').update({monto:d.monto,fecha:d.limite}).eq('id',actual.id).select('id');
    if(error||!data||!data.length){ registrarErrorDiagnostico('fin_pendientes (extracto)',error||new Error('no se actualizó')); toastError('No se actualizó el pendiente. Inténtalo otra vez.'); return; }
    actual.amount=d.monto; actual.date=d.limite;
  }else{
    // Con el nombre del pago fijo, si lo hay, para que no se vuelva a sembrar ese mes
    const fijo=RECURRENTES.find(r=>r.cat==='Pago Deuda'&&tarjetaDePago(r.name)===tarjeta);
    const creados=await crearPendientesFijos([{name:fijo?fijo.name:`Pago mínimo ${nombre}`,amount:d.monto,date:d.limite,
      acc:fijo&&fijo.acc||cuentaPrincipal(),cat:'Pago Deuda',isIncome:false}]);
    if(!creados){ toastError('No se creó el pendiente. Inténtalo otra vez.'); return; }
  }
  renderPendientes(); updateNetWorth();
  avisarGuardado(`✓ Pago mínimo de ${nombre}: ${fmtCOP(d.monto)}`);
  recordarCuenta(claveProducto(fila.origen,d.ultimos4,true),tarjeta);
  resolverDeBandeja(id,'aprobado');
}

/** Clave para recordar a qué cuenta tuya corresponde un producto del banco. */
function claveProducto(origen,ultimos4,esTarjeta){ return `${origen}:${esTarjeta?'tc':'cta'}:${ultimos4||''}`; }

/** La cuenta que ya elegiste antes; si es la primera vez, la que más se parezca por nombre. */
function cuentaSugerida(origen,ultimos4,esTarjeta){
  const guardada=cuentasDeBandeja()[claveProducto(origen,ultimos4,esTarjeta)];
  if(guardada&&ACCOUNTS_META[guardada])return guardada;
  const slugs=Object.keys(ACCOUNTS_META);
  const nombre=k=>String(ACCOUNTS_META[k].label).toLowerCase();
  const marca=origen==='rappicard'?'rappi':origen;
  const delTipo=k=>(ACCOUNTS_META[k].type==='credito')===!!esTarjeta;
  return slugs.find(k=>delTipo(k)&&nombre(k).includes(marca))||slugs.find(delTipo)||slugs[0]||null;
}

let _cuentasBandeja={};
function cuentasDeBandeja(){ return _cuentasBandeja; }
function cargarCuentasBandeja(mapa){ _cuentasBandeja=mapa&&typeof mapa==='object'?{...mapa}:{}; }
async function recordarCuenta(clave,slug){
  if(!clave||!slug||_cuentasBandeja[clave]===slug)return;
  _cuentasBandeja={..._cuentasBandeja,[clave]:slug};
  try{ const {error}=await sb.auth.updateUser({data:{bandeja_cuentas:_cuentasBandeja}}); if(error)throw error; }
  catch(e){ registrarErrorDiagnostico('perfil (cuentas de la bandeja)',e); }
}

function diasEntre(a,b){ return Math.abs(new Date(a+'T00:00:00Z')-new Date(b+'T00:00:00Z'))/86400000; }

/** Un movimiento tuyo con el mismo valor y fecha cercana: probablemente ya lo registraste. */
function posibleRepetido(d,movimientos){
  if(!d||!d.monto)return null;
  const valores=[d.monto,d.recibido].filter(Boolean);
  return movimientos.find(e=>valores.some(v=>Math.abs(e.amount-v)<1&&(v>100||Math.abs(e.amount-v)<0.01))&&diasEntre(e.date,d.fecha)<=2)||null;
}

/** ¿Este abono ya quedó anotado como la llegada de una transferencia tuya? (el banco avisa días después) */
function llegadaYaAnotada(d,movimientos){
  if(!d||d.tipo!=='ingreso'||d.moneda!=='COP')return null;
  return movimientos.find(e=>e.cat==='Transferencia'&&e.txType==='ingreso'&&Math.abs(e.amount-d.monto)<2&&diasEntre(e.date,d.fecha)<=6)||null;
}

/** ¿Este abono en el banco es la llegada de un retiro de Payoneer que sigue en la bandeja? */
function retiroQueLlega(d,filas){
  if(!d||d.tipo!=='ingreso'||d.moneda!=='COP')return false;
  return filas.some(f=>{ const r=leerCorreo(f); return r&&r.tipo==='retiro'&&Math.abs(r.recibido-d.monto)<2&&diasEntre(r.fecha,d.fecha)<=6; });
}

/** Categoría: la que usaste la última vez con ese comercio; si no, la regla por palabras. */
function categoriaDeComercio(comercio){
  const limpio=String(comercio||'').toLowerCase();
  const previo=entries.find(e=>String(e.name).toLowerCase()===limpio);
  if(previo)return previo.cat;
  return typeof reglaSugerida==='function'?reglaSugerida(limpio)||null:null;
}

async function cargarBandeja(){
  if(modoDemo||!currentUserId){ bandeja=[]; pintarBandeja(); return; }
  try{
    const {data,error}=await sb.from('fin_bandeja').select('*').eq('estado','pendiente').order('recibido',{ascending:false});
    if(error)throw error;
    bandeja=data||[];
  }catch(e){
    // Quien no usa la bandeja puede no tener la tabla: no es un error que mostrarle
    if(e&&e.code!=='42P01'&&e.code!=='PGRST205')registrarErrorDiagnostico('fin_bandeja',e);
    return;
  }
  pintarBandeja();
}

function textoMontoBandeja(d){ return d.moneda==='USD'?fmtUSD(d.monto):fmtCOP(d.monto); }

function pintarBandeja(){
  const card=document.getElementById('bandeja-card');
  if(!card)return;
  const filas=bandeja.map(f=>({f,d:leerCorreo(f)})).filter(x=>x.d);
  card.hidden=!filas.length;
  document.getElementById('bandeja-total').textContent=filas.length||'';
  const boton=(accion,id,texto,clase='')=>`<button type="button" class="btn-add ${clase}" data-bandeja="${accion}" data-id="${esc(id)}">${texto}</button>`;
  document.getElementById('bandeja-lista').innerHTML=filas.map(({f,d})=>{
    const origen=`${NOMBRE_ORIGEN[f.origen]||f.origen}${d.ultimos4?` *${d.ultimos4}`:''}`;
    if(d.tipo==='ilegible')return `<div class="bandeja-fila"><div class="bandeja-dato"><strong>No pude leer este correo</strong><span>${esc(origen)} · ${fmtDate(d.fecha)} · ${esc(f.asunto||'')}</span></div>
      <div class="bandeja-botones">${boton('descartar',f.id,'Descartar','is-ghost')}</div></div>`;
    const rep=d.tipo==='extracto'?null:llegadaYaAnotada(d,entries)||posibleRepetido(d,entries);
    let aviso='',acciones=boton('revisar',f.id,'Revisar');
    if(d.tipo==='extracto'){
      const pagado=extractoPagado(d,entries);
      const vencido=!pagado&&d.limite<todayStr();
      aviso=pagado?'Ya registraste un pago por ese valor.':vencido?`Este extracto venció el ${fmtDate(d.limite)}.`:`Pago mínimo. Fecha límite: ${fmtDate(d.limite)}.`;
      acciones=pagado?boton('hecho',f.id,'Listo'):vencido?boton('descartar',f.id,'Descartar','is-ghost')
        :boton('minimo',f.id,'Poner en Pendientes')+boton('descartar',f.id,'Descartar','is-text');
    }else if(d.tipo==='pago-tarjeta'){
      aviso='Es el pago de una tarjeta, no un gasto nuevo. Regístralo en Pendientes o como abono a capital.';
      acciones=boton('pendientes',f.id,'Ir a Pendientes')+boton('hecho',f.id,'Ya lo registré','is-ghost');
    }else if(retiroQueLlega(d,bandeja)){
      aviso='Es la llegada de tu retiro de Payoneer. Regístralo una sola vez, desde el retiro.';
      acciones=boton('descartar',f.id,'Descartar','is-ghost');
    }else if(rep){
      aviso=`Ojo: ya tienes «${rep.name}» del ${fmtDate(rep.date)} por el mismo valor.`;
      acciones=boton('hecho',f.id,'Ya lo registré')+boton('revisar',f.id,'Es otro','is-ghost');
    }else if(d.tipo==='duda'){
      aviso=`No sé si «${d.clase}» es plata que entra o que sale. Regístralo tú y márcalo.`;
      acciones=boton('hecho',f.id,'Ya lo registré')+boton('descartar',f.id,'Descartar','is-ghost');
    }else if(d.aCuenta){
      acciones=boton('revisar',f.id,'Es un gasto')+boton('propia',f.id,'Es a una cuenta mía','is-ghost');
    }
    const signo=d.tipo==='ingreso'?'+':d.tipo==='retiro'?'⇄ ':d.tipo==='duda'||d.tipo==='extracto'?'':'−';
    return `<div class="bandeja-fila"><div class="bandeja-dato"><strong>${esc(d.comercio||d.clase||'Movimiento')}</strong><span>${esc(origen)} · ${fmtDate(d.fecha)}</span></div>
      <span class="bandeja-monto${d.tipo==='ingreso'?' es-ingreso':''}">${signo}${textoMontoBandeja(d)}</span>
      ${aviso?`<p class="bandeja-aviso">${esc(aviso)}</p>`:''}
      <div class="bandeja-botones">${acciones}${d.tipo!=='pago-tarjeta'&&!aviso?boton('descartar',f.id,'Descartar','is-text'):''}</div></div>`;
  }).join('');
}

async function resolverDeBandeja(id,estado){
  const {data,error}=await sb.from('fin_bandeja').update({estado}).eq('id',id).select('id');
  if(error||!data||!data.length){
    registrarErrorDiagnostico('fin_bandeja (resolver)',error||new Error('no se actualizó'));
    toastError('No se pudo quitar de «Por aprobar». Revisa tu conexión.');
    return false;
  }
  bandeja=bandeja.filter(f=>f.id!==id);
  pintarBandeja();
  return true;
}

/** La cuenta para ese correo, en su misma moneda. Sin una así, no se llena nada: se avisa. */
function cuentaParaMoneda(origen,ultimos4,esTarjeta,moneda){
  const slug=cuentaSugerida(origen,ultimos4,esTarjeta);
  if(moneda!=='USD'||(slug&&ACCOUNTS_META[slug].currency==='USD'))return slug;
  return Object.keys(ACCOUNTS_META).find(k=>ACCOUNTS_META[k].currency==='USD')||null;
}
function faltaCuenta(){ toastError('⚠ Primero crea en Cuentas la cuenta en dólares de este movimiento'); }

/** Transferencia entre cuentas tuyas: eliges a cuál llegó. */
function transferirDeBandeja(id){
  const fila=bandeja.find(f=>f.id===id);
  const d=fila&&leerCorreo(fila);
  if(!d||!d.monto)return;
  abrirTransferModal(cuentaSugerida(fila.origen,d.ultimos4,false));
  document.getElementById('tr-monto').value=textoMonto(d.monto,false);
  pintarAvisosDeSaldo();
  _bandejaEnCurso={id,fecha:d.fecha,clave:claveProducto(fila.origen,d.ultimos4,false),campo:'tr-origen'};
}

/** Abre el formulario que corresponde, lleno con lo que dice el correo. */
function revisarDeBandeja(id){
  const fila=bandeja.find(f=>f.id===id);
  const d=fila&&leerCorreo(fila);
  if(!d||!d.monto)return;
  if(d.tipo==='retiro'){
    const origen=cuentaParaMoneda('payoneer','',false,'USD');
    if(!origen){ faltaCuenta(); return; }
    const destino=cuentaSugerida('davivienda',d.destino4,false);
    abrirTransferModal(origen,destino);
    const poner=(campo,n,dec)=>{ const el=document.getElementById(campo); el.value=textoMonto(n,dec); };
    poner('tr-monto',d.monto,true);
    poner('tr-recibido',d.recibido,false);
    if(d.trm)poner('tr-trm',d.trm,true);
    pintarAvisosDeSaldo();
    _bandejaEnCurso={id,fecha:d.fecha,clave:claveProducto('davivienda',d.destino4,false),campo:'tr-destino'};
    return;
  }
  const slug=cuentaParaMoneda(fila.origen,d.ultimos4,d.esTarjeta,d.moneda);
  if(!slug){ faltaCuenta(); return; }
  abrirModalNuevoMovimiento();
  document.getElementById('inp-type').value=d.tipo;
  document.getElementById('inp-account').value=slug;
  ajustarCategoriaAlTipo('inp-cat',d.tipo);
  onAccountChange();
  const sel=document.getElementById('inp-cat'), cat=categoriaDeComercio(d.comercio);
  const sirve=[...sel.options].some(o=>o.value===cat)&&String(cat).startsWith('Ingreso')===(d.tipo==='ingreso');
  if(sirve)sel.value=cat;
  else if(d.tipo==='gasto'&&[...sel.options].some(o=>o.value==='Otro'))sel.value='Otro';
  onCategoryChange();
  document.getElementById('inp-amount').value=textoMonto(d.monto,d.moneda==='USD');
  document.getElementById('inp-name').value=d.comercio;
  document.getElementById('inp-date').value=d.fecha;
  document.getElementById('inp-date').hidden=true;
  pintarFechasMov();
  pintarAvisosDeSaldo();
  _bandejaEnCurso={id,clave:claveProducto(fila.origen,d.ultimos4,d.esTarjeta),campo:'inp-account'};
}

/** La llaman addEntry y doTransfer cuando lo abierto desde la bandeja ya quedó guardado. */
function bandejaGuardada(){
  const c=_bandejaEnCurso;
  if(!c)return;
  _bandejaEnCurso=null;
  recordarCuenta(c.clave,document.getElementById(c.campo)?.value);
  resolverDeBandeja(c.id,'aprobado');
}
/** Se cerró el formulario sin guardar: lo siguiente que se registre ya no es de la bandeja. */
function bandejaSoltar(){ _bandejaEnCurso=null; }
/** Fecha del correo para una transferencia que viene de la bandeja. */
function fechaDeBandeja(){ return _bandejaEnCurso&&_bandejaEnCurso.fecha||null; }

document.addEventListener('click',ev=>{
  const b=ev.target.closest&&ev.target.closest('[data-bandeja]');
  if(!b)return;
  const {bandeja:accion,id}=b.dataset;
  if(accion==='revisar')revisarDeBandeja(id);
  else if(accion==='minimo')pagoMinimoDeBandeja(id);
  else if(accion==='propia')transferirDeBandeja(id);
  else if(accion==='descartar')resolverDeBandeja(id,'descartado');
  else if(accion==='hecho')resolverDeBandeja(id,'aprobado');
  else if(accion==='pendientes')switchTab('pendientes',document.querySelectorAll('.nav-item')[2]);
});
// Al volver a la app, traer lo que haya llegado mientras estaba en segundo plano
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&typeof currentUserId!=='undefined'&&currentUserId)cargarBandeja(); });
