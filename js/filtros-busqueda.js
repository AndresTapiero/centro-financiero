async function archiveOldMonths(){
  // Desactivado desde la migración a Supabase: esta función existía para esquivar el límite de 5MB
  // por valor de window.storage, guardando meses viejos aparte y sacándolos de memoria. Postgres no
  // tiene ese límite — con cientos o miles de movimientos no hay ningún problema en tenerlos todos
  // cargados. Se deja la función vacía (en vez de borrarla) por si el proyecto de inversiones u otro
  // caso futuro sí necesita paginar/archivar por volumen real de datos.
  return;
}

let sortMode='fecha'; // 'fecha' o 'cuenta'
let filterAccount='todas';
let filterType='todos'; // 'todos' | 'gasto' | 'ingreso'
let filterCategory='todas';
let filterAllMonths=false; // true: la lista y el resumen de Movimientos ignoran el ciclo seleccionado
let filterRange='ciclo'; // 'ciclo' | 'anterior' | '3m' | 'anio' | 'todo' (relativo al ciclo seleccionado)

/** Ciclo "YYYY-MM" que queda n ciclos antes del dado. */
function restarCiclos(ciclo,n){
  const [y,m]=ciclo.split('-').map(Number);
  const d=new Date(y,m-1-n,1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}

let filterSospechosos=false; // true: solo los movimientos de monto absurdo, de todo el historial

/** Movimientos que alimentan la lista y su resumen, según el periodo elegido. */
function movimientosVisibles(){
  if(filterSospechosos)return entries.filter(montoSospechoso);
  if(filterAllMonths)return entries;
  let dentro;
  if(filterRange==='anterior'){ const ant=restarCiclos(currentMonth,1); dentro=c=>c===ant; }
  else if(filterRange==='3m'){ const desde=restarCiclos(currentMonth,2); dentro=c=>c>=desde&&c<=currentMonth; }
  else if(filterRange==='anio'){ const y=currentMonth.slice(0,4); dentro=c=>c.slice(0,4)===y; }
  else dentro=c=>c===currentMonth;
  return entries.filter(e=>dentro(cicloDe(e.date)));
}

function toggleTodosLosMeses(){
  setRango(filterAllMonths?'ciclo':'todo');
}

function setRango(r){
  filterSospechosos=false;
  filterRange=r;
  filterAllMonths=r==='todo';
  actualizarBotonTodosLosMeses();
  actualizarBotonLimpiarFiltros();
  render();
}

/** Texto que dice exactamente qué periodo se está mirando (ej. "Oct 2026 · 26 sep – 25 oct"). */
function etiquetaPeriodo(){
  if(filterSospechosos)return 'Todo el historial · solo montos que no cuadran';
  if(filterAllMonths)return 'Todo el historial';
  if(!currentMonth)return '';
  if(filterRange==='anterior')return etiquetaCiclo(restarCiclos(currentMonth,1));
  if(filterRange==='3m')return `${etiquetaCiclo(restarCiclos(currentMonth,2)).split(' · ')[0]} → ${etiquetaCiclo(currentMonth).split(' · ')[0]}`;
  if(filterRange==='anio')return `Año ${currentMonth.slice(0,4)}`;
  return etiquetaCiclo(currentMonth);
}

/** Muestra solo los movimientos de monto absurdo (para corregirlos sin hacer scroll por todo el historial). */
function verMontosSospechosos(){
  filterSospechosos=true;
  filterAccount='todas'; filterType='todos'; filterCategory='todas';
  const btn=[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Movimientos'));
  switchTab('movimientos',btn);
  actualizarBotonLimpiarFiltros();
  render();
  document.querySelector('#tab-movimientos .entries-wrap')?.scrollIntoView({behavior:'smooth',block:'start'});
}

const TITULOS_RANGO={ciclo:'Movimientos del mes',anterior:'Movimientos · ciclo anterior','3m':'Movimientos · últimos 3 ciclos',anio:'Movimientos · este año',todo:'Movimientos · todos los meses'};
function actualizarBotonTodosLosMeses(){
  if(filterAllMonths)filterRange='todo';
  else if(filterRange==='todo')filterRange='ciclo';
  marcarChips('fchips-rango',filterRange);
  if(filterSospechosos)document.querySelectorAll('#fchips-rango [data-v]').forEach(b=>b.classList.remove('active'));
  const titulo=document.getElementById('entries-title');
  if(titulo)titulo.textContent=filterSospechosos?'Movimientos · montos que no cuadran':TITULOS_RANGO[filterRange];
  const periodo=document.getElementById('fperiodo-texto');
  if(periodo)periodo.textContent=''+etiquetaPeriodo();
  const alto=document.getElementById('fchip-sospechosos');
  if(alto){
    const n=entries.filter(montoSospechoso).length;
    alto.style.display=n?'inline-flex':'none';
    alto.textContent=`⚠ Montos que no cuadran (${n})`;
    alto.classList.toggle('active',filterSospechosos);
  }
}

function marcarChips(id,valor){
  const cont=document.getElementById(id);
  if(!cont)return;
  cont.querySelectorAll('[data-v]').forEach(b=>b.classList.toggle('active',b.dataset.v===valor));
}

/** Un solo manejador para todos los chips de la barra de filtros. Tocar el activo lo desactiva. */
function clickChipFiltro(ev,grupo){
  const mas=ev.target.closest('[data-mas]');
  if(mas)return abrirHojaFiltro(mas.dataset.mas);
  const b=ev.target.closest('[data-v]');
  if(!b)return;
  const v=b.dataset.v;
  if(grupo==='rango')return setRango(v);
  if(grupo==='sospechosos'){ filterSospechosos=!filterSospechosos; if(!filterSospechosos){ actualizarBotonLimpiarFiltros(); return render(); } return verMontosSospechosos(); }
  if(grupo==='tipo')filterType=v;
  else if(grupo==='cuenta')filterAccount=filterAccount===v?'todas':v;
  else if(grupo==='cat')filterCategory=filterCategory===v?'todas':v;
  if(grupo==='cuenta')updateFilterBalanceBanner();
  actualizarBotonLimpiarFiltros();
  render();
}

const CHIPS_VISIBLES=5; // el resto se elige desde la hoja "Ver todas", con buscador

function chipCuenta(slug,conteo){
  const m=ACCOUNTS_META[slug];
  const act=filterAccount===slug?' active':'';
  return `<button class="fchip${act}" data-v="${esc(slug)}"><span class="fdot" style="background:${esc(m.color||'#6B7280')}">${esc(m.label.charAt(0).toUpperCase())}</span>${esc(m.label)}${conteo?` <span class="fcount">${conteo}</span>`:''}</button>`;
}
function chipCategoria(cat,conteo){
  const act=filterCategory===cat?' active':'';
  return `<button class="fchip${act}" data-v="${esc(cat)}">${esc(scat(cat))} <span class="fcount">${conteo}</span></button>`;
}

/**
 * Las opciones ordenadas por uso en el periodo, recortadas a las CHIPS_VISIBLES más usadas.
 * La elegida siempre se ve aunque no esté en el top, y el resto queda detrás de "Ver todas".
 */
function topConSeleccion(lista,elegida){
  const top=lista.slice(0,CHIPS_VISIBLES);
  if(elegida!=='todas'&&!top.includes(elegida)&&lista.includes(elegida))top.push(elegida);
  return top;
}

let _conteoCuentas={}, _conteoCats={};

/** Dibuja los chips de cuenta y categoría (los más usados del periodo) con su conteo. */
function renderFiltrosChips(visibles){
  const cuentas=document.getElementById('fchips-cuenta');
  if(cuentas){
    const base=visibles.filter(e=>(filterType==='todos'||e.txType===filterType)&&(filterCategory==='todas'||e.cat===filterCategory));
    _conteoCuentas={};
    todasLasCuentas().forEach(s=>{ _conteoCuentas[s]=0; });
    base.forEach(e=>{ if(e.acc in _conteoCuentas)_conteoCuentas[e.acc]++; });
    const lista=Object.keys(_conteoCuentas).sort((a,b)=>_conteoCuentas[b]-_conteoCuentas[a]);
    const top=topConSeleccion(lista.filter(s=>_conteoCuentas[s]>0||s===filterAccount),filterAccount);
    const resto=lista.length-top.length;
    cuentas.innerHTML=(top.length?top.map(s=>chipCuenta(s,_conteoCuentas[s])).join(''):'<span class="fvacio">Sin movimientos en este periodo</span>')+
      (resto>0?`<button class="fchip fchip-mas" data-mas="cuenta">Todas las cuentas (${lista.length}) ▾</button>`:'');
  }
  const cats=document.getElementById('fchips-cat');
  if(cats){
    const base=visibles.filter(e=>(filterAccount==='todas'||e.acc===filterAccount)&&(filterType==='todos'||e.txType===filterType));
    _conteoCats={};
    base.forEach(e=>{ _conteoCats[e.cat]=(_conteoCats[e.cat]||0)+1; });
    const lista=Object.keys(_conteoCats).sort((a,b)=>_conteoCats[b]-_conteoCats[a]||a.localeCompare(b));
    if(filterCategory!=='todas'&&!_conteoCats[filterCategory])filterCategory='todas'; // ya no hay de esa categoría con estos filtros
    const top=topConSeleccion(lista,filterCategory);
    cats.innerHTML=lista.length
      ?top.map(c=>chipCategoria(c,_conteoCats[c])).join('')+(lista.length>top.length?`<button class="fchip fchip-mas" data-mas="cat">Todas (${lista.length}) ▾</button>`:'')
      :'<span class="fvacio">Sin categorías en este periodo</span>';
  }
  marcarChips('fchips-tipo',filterType);
  actualizarBotonTodosLosMeses();
}

// ─── Hoja "Ver todas" (cuentas o categorías), con buscador ──────────────────
let _hojaFiltro=null;

function abrirHojaFiltro(grupo){
  _hojaFiltro=grupo;
  document.getElementById('filtro-sheet-titulo').textContent=(grupo==='cuenta'?'Cuentas':'Categorías')+' · '+etiquetaPeriodo();
  const buscar=document.getElementById('filtro-sheet-buscar');
  buscar.value='';
  renderHojaFiltro();
  document.getElementById('filtro-sheet').style.display='flex';
  setTimeout(()=>buscar.focus(),80);
}
function cerrarHojaFiltro(){
  document.getElementById('filtro-sheet').style.display='none';
  _hojaFiltro=null;
}
function renderHojaFiltro(){
  const q=document.getElementById('filtro-sheet-buscar').value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const norm=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const cont=document.getElementById('filtro-sheet-lista');
  if(_hojaFiltro==='cuenta'){
    const lista=Object.keys(_conteoCuentas).filter(s=>!q||norm(ACCOUNTS_META[s].label).includes(q)).sort((a,b)=>_conteoCuentas[b]-_conteoCuentas[a]);
    cont.innerHTML=lista.map(s=>chipCuenta(s,_conteoCuentas[s])).join('')||'<span class="fvacio">Nada coincide</span>';
    return;
  }
  // Categorías agrupadas por su categoría principal ("Alimentación · Mercado" → Alimentación)
  const grupos={};
  Object.keys(_conteoCats).filter(c=>!q||norm(c).includes(q)).forEach(c=>{
    const g=c.includes('·')?c.split('·')[0].trim():'Otras';
    (grupos[g]=grupos[g]||[]).push(c);
  });
  const nombres=Object.keys(grupos).sort((a,b)=>a==='Otras'?1:b==='Otras'?-1:a.localeCompare(b));
  cont.innerHTML=nombres.map(g=>`<div class="fgroup-label" style="width:100%">${esc(g)}</div>`+
    grupos[g].sort((a,b)=>_conteoCats[b]-_conteoCats[a]).map(c=>chipCategoria(c,_conteoCats[c])).join('')).join('')||'<span class="fvacio">Nada coincide</span>';
}
function clickHojaFiltro(ev){
  const b=ev.target.closest('[data-v]');
  if(!b)return;
  const grupo=_hojaFiltro==='cuenta'?'cuenta':'cat';
  cerrarHojaFiltro();
  clickChipFiltro({target:b},grupo);
}

function setSortMode(mode){
  sortMode=mode;
  document.getElementById('sort-fecha').classList.toggle('active',mode==='fecha');
  document.getElementById('sort-cuenta').classList.toggle('active',mode==='cuenta');
  render();
}
function poblarFiltroCuentaBusqueda(){
  const sel=document.getElementById('search-cuenta');
  if(!sel)return;
  const valorActual=sel.value;
  sel.innerHTML='<option value="todas">Toda cuenta</option>'+
    todasLasCuentas().map(slug=>`<option value="${slug}">${ACCOUNTS_META[slug].label}</option>`).join('');
  if([...sel.options].some(o=>o.value===valorActual))sel.value=valorActual;
}

let buscadorHistoricoAbierto=false;

function toggleBuscadorHistorico(){
  buscadorHistoricoAbierto=!buscadorHistoricoAbierto;
  document.getElementById('search-historico').style.display=buscadorHistoricoAbierto?'block':'none';
}

let _timerBuscador=null;
function actualizarBuscador(){
  const q=document.getElementById('quick-search').value.trim().toLowerCase();
  const btn=document.getElementById('search-historico-btn');

  // Si escriben algo, mostrar el botón de búsqueda histórica (esto sí es inmediato)
  btn.style.display=q.length>=2?'block':'none';

  // buscarEnMes puede acabar llamando a render(), que reconstruye lista, presupuesto,
  // pendientes y patrimonio: hacerlo en cada tecla se siente lento en móvil.
  clearTimeout(_timerBuscador);
  _timerBuscador=setTimeout(()=>{
    if(!buscadorHistoricoAbierto)buscarEnMes(q);
  },250);
}

function buscarEnMes(q){
  const monthEntries=movimientosVisibles();
  let matches=monthEntries;
  if(q.length>=2)matches=matches.filter(e=>e.name.toLowerCase().includes(q));

  // Aplicar filtros existentes
  if(filterAccount!=='todas')matches=matches.filter(e=>e.acc===filterAccount);
  if(filterType!=='todos')matches=matches.filter(e=>e.txType===filterType);
  if(filterCategory!=='todas')matches=matches.filter(e=>e.cat===filterCategory);

  renderQuickSearchResults(matches,q);
}

function renderQuickSearchResults(matches,q){
  // Si el buscador está vacío, render normal (render())
  if(q.length<2){
    render();
    return;
  }

  // Sino, mostrar solo los matches
  const list=document.getElementById('entries-list');
  if(matches.length===0){
    // Antes esto le pasaba 'YYYY-MM' a fechaLarga(), que espera 'YYYY-MM-DD', y salía
    // "undefined de septiembre de 2026" antes de recortarlo a mano.
    list.innerHTML=`<div class="empty">Sin resultados para "${esc(q)}" en ${etiquetaCiclo(currentMonth)}</div>`;
    document.getElementById('entries-summary').style.display='none';
  }else{
    const sorted=[...matches].sort((a,b)=>b.date.localeCompare(a.date));
    list.innerHTML=new MovimientoListRenderer(sorted).render();
    updateEntriesSummary();
  }
}

function limpiarBusqueda(){
  document.getElementById('search-text').value='';
  document.getElementById('quick-search').value='';
  document.getElementById('search-desde').value='';
  document.getElementById('search-hasta').value='';
  document.getElementById('search-tipo').value='todos';
  document.getElementById('search-cuenta').value='todas';
  buscadorHistoricoAbierto=false;
  document.getElementById('search-historico').style.display='none';
  buscarEnHistorial();
  render();
}

function buscarEnHistorial(){
  const q=document.getElementById('search-text').value.trim().toLowerCase();
  const desde=document.getElementById('search-desde').value;
  const hasta=document.getElementById('search-hasta').value;
  const tipo=document.getElementById('search-tipo').value;
  const cuenta=document.getElementById('search-cuenta').value;
  const resultsEl=document.getElementById('search-results');
  const limpiarBtn=document.getElementById('search-limpiar-btn');

  const hayFiltros=q.length>=2||desde||hasta||tipo!=='todos'||cuenta!=='todas';
  limpiarBtn.style.display=hayFiltros?'block':'none';
  if(!hayFiltros){ resultsEl.innerHTML=''; return; }

  let matches=entries;
  if(q.length>=2)matches=matches.filter(e=>e.name.toLowerCase().includes(q));
  if(desde)matches=matches.filter(e=>e.date>=desde);
  if(hasta)matches=matches.filter(e=>e.date<=hasta);
  if(tipo!=='todos')matches=matches.filter(e=>e.txType===tipo);
  if(cuenta!=='todas')matches=matches.filter(e=>e.acc===cuenta);

  renderSearchResults(matches,q);
}

const LIMITE_BUSQUEDA=100;
function renderSearchResults(matches,q){
  const resultsEl=document.getElementById('search-results');
  if(matches.length===0){
    resultsEl.innerHTML=`<div class="empty">Sin resultados${q?` para "${esc(q)}"`:''} con estos filtros</div>`;
    return;
  }
  const sorted=[...matches].sort((a,b)=>b.date.localeCompare(a.date));
  resultsEl.innerHTML=`<div style="font-size:12px;color:var(--text3);margin-bottom:6px">${sorted.length} resultado(s) en todo tu historial${sorted.length>LIMITE_BUSQUEDA?` · mostrando los ${LIMITE_BUSQUEDA} más recientes, afina la búsqueda para ver el resto`:''}</div>`+
    sorted.slice(0,LIMITE_BUSQUEDA).map(e=>{
      const meta=ACCOUNTS_META[e.acc]||{label:'Cuenta eliminada',currency:'COP'};
      const c=col(e.cat);
      const montoStr=(e.currency||meta.currency)==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);
      const mes=cicloDe(e.date);
      return `<div class="entry-row" style="cursor:pointer" onclick="irAMes('${mes}')">
        <div class="entry-row-top">
          <span class="entry-date">${fmtDate(e.date)}</span>
          <span class="avatar-square" style="background:${c};width:28px;height:28px;font-size:12px;border-radius:8px">${iconoCategoria(e.cat)}</span>
          <div class="entry-name">${esc(e.name)}</div>
          <span class="entry-amount">${montoStr}</span>
        </div>
        <div class="entry-row-bottom">
          <span class="entry-cat" style="background:${c}22;color:${c}">${scat(e.cat)}</span>
          <span class="entry-acc">${esc(meta.label)} · ${mes}</span>
        </div>
      </div>`;
    }).join('');
}

function irAMes(mes){
  currentMonth=mes;
  document.getElementById('month-select').value=mes;
  document.getElementById('search-text').value='';
  document.getElementById('search-results').innerHTML='';
  render();
}

const _detallesPresupuesto=new Set(); // los que están abiertos, por nombre: al repintar se vuelven a abrir
function reabrirDetallesPresupuesto(){
  const abiertos=[..._detallesPresupuesto]; _detallesPresupuesto.clear();
  abiertos.forEach(toggleBudgetDetail);
}
function toggleBudgetDetail(detailId){
  const el=document.getElementById(detailId);
  const arrow=document.getElementById(detailId+'-arrow');
  if(!el)return;
  const abierto=el.style.display==='block';
  el.style.display=abierto?'none':'block';
  _detallesPresupuesto[abierto?'delete':'add'](detailId);
  if(arrow)arrow.textContent=abierto?'▾':'▴';
}

async function updateCap(el){
  const cat=el.dataset.cat;
  const nuevoValor=Math.round(parseNum(el.value)); // los topes son pesos enteros: evita que "800,5" derive a 8005 en el siguiente blur
  const previo=()=>CAPS[cat]?CAPS[cat].toLocaleString('es-CO'):'';
  if(!nuevoValor||nuevoValor<=0){ el.value=previo(); return; }
  if(nuevoValor===CAPS[cat]){ el.value=nuevoValor.toLocaleString('es-CO'); return; }
  if(!exigirInternet('cambiar un tope')){ el.value=previo(); return; }
  CAPS[cat]=nuevoValor;
  el.value=nuevoValor.toLocaleString('es-CO');
  if(currentUserId){
    try{
      const {error}=await sb.from('fin_presupuesto_topes').upsert(
        {user_id:currentUserId,categoria:cat,tope:nuevoValor},
        {onConflict:'user_id,categoria'}
      );
      if(error)throw error;
    }catch(e){ registrarErrorDiagnostico('fin_presupuesto_topes (guardado)',e); }
  }
  render();
}

function limpiarFiltros(){
  filterAccount='todas'; filterType='todos'; filterCategory='todas'; filterAllMonths=false; filterRange='ciclo'; filterSospechosos=false;
  actualizarBotonTodosLosMeses();
  updateFilterBalanceBanner();
  actualizarBotonLimpiarFiltros();
  render();
}

function actualizarBotonLimpiarFiltros(){
  const btn=document.getElementById('clear-filters-btn');
  if(!btn)return;
  const hayFiltros=filterAccount!=='todas'||filterType!=='todos'||filterCategory!=='todas'||filterAllMonths||filterRange!=='ciclo'||filterSospechosos;
  btn.style.display=hayFiltros?'block':'none';
  pintarFiltrosActivos();
}

/** Los filtros puestos, a la vista y con un toque para quitar cada uno. */
function filtrosActivos(){
  const lista=[];
  if(filterSospechosos)lista.push(['sospechosos','Montos que no cuadran']);
  if(filterAllMonths||filterRange!=='ciclo')lista.push(['rango',{anterior:'Ciclo anterior','3m':'Últimos 3 ciclos',anio:'Este año'}[filterRange]||'Todo el historial']);
  if(filterType!=='todos')lista.push(['tipo',filterType==='gasto'?'Gastos':'Ingresos']);
  if(filterAccount!=='todas')lista.push(['cuenta',(ACCOUNTS_META[filterAccount]||{}).label||'Cuenta']);
  if(filterCategory!=='todas')lista.push(['cat',scat(filterCategory)]);
  return lista;
}
function pintarFiltrosActivos(){
  const lista=filtrosActivos();
  const estado=document.getElementById('ft-estado');
  if(estado)estado.textContent=lista.length?String(lista.length):'';
  const cont=document.getElementById('filtros-activos');
  if(cont)cont.innerHTML=lista.map(([clave,texto])=>`<button type="button" data-quitar="${clave}" aria-label="Quitar filtro ${esc(texto)}">${esc(texto)} ×</button>`).join('');
}
function quitarFiltro(ev){
  const b=ev.target.closest('[data-quitar]');
  if(!b)return;
  const clave=b.dataset.quitar;
  if(clave==='rango')return setRango('ciclo');
  if(clave==='sospechosos')filterSospechosos=false;
  else if(clave==='tipo'){ filterType='todos'; marcarChips('fchips-tipo','todos'); }
  else if(clave==='cuenta'){ filterAccount='todas'; updateFilterBalanceBanner(); }
  else filterCategory='todas';
  actualizarBotonTodosLosMeses();
  actualizarBotonLimpiarFiltros();
  render();
}

function updateFilterBalanceBanner(){
  const banner=document.getElementById('filter-balance-banner');
  if(!banner)return;
  if(filterAccount==='todas'){
    banner.style.display='none';
    return;
  }
  const meta=ACCOUNTS_META[filterAccount];
  const saldo=accounts[filterAccount]||0;
  const saldoStr=meta.currency==='USD'?fmtUSD(saldo):fmtCOP(saldo);
  const esDeuda=meta.type==='credito';
  banner.style.display='flex';
  document.getElementById('filter-balance-label').textContent=`Saldo actual de ${meta.label}`;
  const valEl=document.getElementById('filter-balance-value');
  valEl.textContent=saldoStr;
  valEl.style.color=esDeuda?'var(--danger)':'var(--accent)';
}

function updateEntriesSummary(){
  const summaryEl=document.getElementById('entries-summary');
  if(!summaryEl)return;

  const monthEntries=movimientosVisibles().filter(e=>e.cat!=='[Ajuste de saldo]');
  let filtroCuentas=filterAccount==='todas'?monthEntries:monthEntries.filter(e=>e.acc===filterAccount);
  let filtrado=filterType==='todos'?filtroCuentas:filtroCuentas.filter(e=>e.txType===filterType);
  if(filterCategory!=='todas')filtrado=filtrado.filter(e=>e.cat===filterCategory);

  const totalMovimientos=filtrado.length;
  const ingresos=filtrado.filter(esIngresoReal).reduce((s,e)=>s+entryCOP(e),0);
  const gastos=filtrado.filter(esGastoReal).reduce((s,e)=>s+entryCOP(e),0);
  const balance=ingresos-gastos;

  // Solo mostrar si hay movimientos
  summaryEl.style.display=totalMovimientos>0?'block':'none';

  document.getElementById('summary-count').textContent=totalMovimientos.toLocaleString('es-CO');
  const ver=document.getElementById('fbar-ver');
  if(ver)ver.textContent=totalMovimientos===1?'Ver 1 movimiento':`Ver ${totalMovimientos.toLocaleString('es-CO')} movimientos`;
  document.getElementById('summary-ingresos').textContent=fmtCOP(ingresos);
  document.getElementById('summary-gastos').textContent=fmtCOP(gastos);

  // Balance: ya se muestra en Ingresos y Gastos arriba, oculto por ahora
  // const balanceEl=document.getElementById('summary-balance');
  // balanceEl.textContent=fmtCOP(balance);
  // balanceEl.style.color=balance>=0?'var(--accent)':'var(--danger)';
}

