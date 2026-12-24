// experiencia.js — la respuesta de la app a lo que tocas: evitar dobles registros, avisos con
// "Deshacer", cifras que cuentan, secciones de Métricas y celebración de metas.
// Se carga después de todas las funciones que envuelve y antes de auth-arranque.js.

const sinMovimiento=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion:reduce)').matches;

/** Vibración corta. En iPhone no existe y simplemente no pasa nada. */
function vibrar(patron=12){ if(navigator.vibrate)try{ navigator.vibrate(patron); }catch(e){} }

// ─── Un toque, un registro ──────────────────────────────────────────────────

/** Mientras fn sigue guardando, los toques siguientes se ignoran y el botón muestra que está ocupado. */
function unaVez(fn){
  let ocupado=false;
  return async function(...args){
    if(ocupado)return;
    ocupado=true;
    const ev=typeof window!=='undefined'?window.event:null;
    const btn=ev&&ev.target&&ev.target.closest?ev.target.closest('button'):null;
    if(btn){ btn.classList.add('ocupado'); btn.setAttribute('aria-busy','true'); }
    try{ return await fn.apply(this,args); }
    finally{
      ocupado=false;
      if(btn){ btn.classList.remove('ocupado'); btn.removeAttribute('aria-busy'); }
    }
  };
}
/* Las funciones se llaman desde onclick="…" por su nombre global: reasignarlas las cubre a todas. */
addEntry=unaVez(addEntry);
addEntryExpress=unaVez(addEntryExpress);
doTransfer=unaVez(doTransfer);
payPendiente=unaVez(payPendiente);
addPendiente=unaVez(addPendiente);
confirmAdjustment=unaVez(confirmAdjustment);
confirmarPrestar=unaVez(confirmarPrestar);
confirmarCobrar=unaVez(confirmarCobrar);
addGoal=unaVez(addGoal);
activarDolarFisico=unaVez(activarDolarFisico);

// ─── Aviso de guardado con "Deshacer" ───────────────────────────────────────

const CHULO='<svg class="chulo" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';

function avisarMovimientoGuardado(id,sinConexion){
  const e=entries.find(x=>x.id===id);
  const el=document.getElementById('save-toast');
  if(!e||!el)return;
  vibrar();
  clearTimeout(el._hideTimer);
  const meta=ACCOUNTS_META[e.acc]||{currency:'COP'};
  const monto=(e.currency||meta.currency)==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);
  el.style.cssText='display:flex;opacity:1;background:var(--toast-bg);color:var(--toast-text);border:1px solid transparent';
  el.innerHTML=`${CHULO}<span class="toast-texto">${sinConexion?'Guardado sin conexión':(e.txType==='ingreso'?'Entró ':'Gastaste ')+monto}</span>`;
  // Sin conexión el movimiento aún no está en la base: no hay nada que borrar allá todavía
  if(!sinConexion){
    const b=document.createElement('button');
    b.type='button'; b.className='toast-deshacer'; b.textContent='Deshacer';
    b.onclick=async()=>{ b.disabled=true; if(await deleteEntry(id,true))avisarGuardado('Listo, lo quité'); };
    el.appendChild(b);
  }
  el._hideTimer=setTimeout(()=>{ el.style.opacity='0'; setTimeout(()=>{ el.style.display='none'; },300); },5000);
}

// ─── Cifras que cuentan ─────────────────────────────────────────────────────

/** Lleva el número del valor anterior al nuevo. La primera vez cuenta desde cero. */
function animarCifra(el,valor,formato){
  if(!el)return;
  const desde=el._valor===undefined?0:el._valor;
  el._valor=valor;
  cancelAnimationFrame(el._cuadro);
  clearTimeout(el._fin);
  if(desde===valor||sinMovimiento()||document.hidden){ el.textContent=formato(valor); return; }
  const t0=performance.now(), dura=650;
  const paso=t=>{
    const p=Math.min(1,Math.max(0,(t-t0)/dura)), suave=1-Math.pow(1-p,3);
    el.textContent=formato(p<1?desde+(valor-desde)*suave:valor);
    if(p<1)el._cuadro=requestAnimationFrame(paso);
  };
  el._cuadro=requestAnimationFrame(paso);
  // Si el teléfono pausa la animación a mitad, la cifra NUNCA puede quedar en un valor intermedio
  el._fin=setTimeout(()=>{ cancelAnimationFrame(el._cuadro); el.textContent=formato(valor); },dura+250);
}

// ─── Resumen: de dónde sale el saldo ────────────────────────────────────────

function alternarDetalleHero(btn){
  const caja=document.getElementById('ats-puente');
  const abrir=caja.hidden;
  caja.hidden=!abrir;
  btn.setAttribute('aria-expanded',abrir);
  btn.textContent=abrir?'Ocultar detalle':'Ver de dónde sale';
}

// ─── Métricas por secciones ─────────────────────────────────────────────────

function verSeccionMetricas(sec){
  document.querySelectorAll('#metricas-secciones button').forEach(b=>{
    const activa=b.dataset.sec===sec;
    b.classList.toggle('active',activa);
    b.setAttribute('aria-pressed',activa);
  });
  document.querySelectorAll('#tab-metricas [data-seccion]').forEach(c=>{ c.hidden=c.dataset.seccion!==sec; });
}

// ─── Celebrar una meta cumplida (una sola vez por meta) ─────────────────────

const CLAVE_CELEBRADAS='cf_metas_celebradas';
let _metasCargadas=false;
/** recienCargado: lo pasa loadData al terminar. Antes de eso `goals` está vacío y no dice nada. */
function revisarMetasCumplidas(recienCargado){
  if(modoDemo||cargaConFallos)return;
  if(recienCargado===true)_metasCargadas=true;
  if(!_metasCargadas)return;
  const cumplidas=goals.filter(g=>g.id&&datosMeta(g).cumplida).map(g=>String(g.id));
  let previas=null;
  try{ previas=JSON.parse(localStorage.getItem(CLAVE_CELEBRADAS)); }catch(e){}
  // Se acumulan: una meta que baja del objetivo y vuelve a subir no se celebra otra vez
  const vistas=[...new Set([...(Array.isArray(previas)?previas:[]),...cumplidas])];
  try{ localStorage.setItem(CLAVE_CELEBRADAS,JSON.stringify(vistas)); }catch(e){}
  if(!Array.isArray(previas))return; // primera vez en este dispositivo: no celebrar lo viejo
  const nueva=cumplidas.find(id=>!previas.includes(id));
  if(nueva)celebrarMeta(goals.find(g=>String(g.id)===nueva));
}

function celebrarMeta(g){
  vibrar([20,60,20]);
  const capa=document.createElement('div');
  capa.className='celebra'; capa.setAttribute('role','status');
  const colores=['#FF6B57','#2B59FF','#2FBF8A','#FCD34D','#7C9BFF'];
  const papeles=sinMovimiento()?'':Array.from({length:36},(_,i)=>
    `<i style="left:${Math.random()*100}%;background:${colores[i%5]};animation-delay:${(Math.random()*.5).toFixed(2)}s;--giro:${Math.round(Math.random()*720)}deg"></i>`).join('');
  capa.innerHTML=`${papeles}<div class="celebra-caja">${CHULO}<strong>¡Meta cumplida!</strong><span>${esc(g.name)}</span></div>`;
  capa.onclick=()=>capa.remove();
  document.body.appendChild(capa);
  setTimeout(()=>capa.remove(),3800);
}
