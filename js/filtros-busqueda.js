async function archiveOldMonths(){
  // Desactivado desde la migración a Supabase: esta función existía para esquivar el límite de 5MB
  // por valor de window.storage, guardando meses viejos aparte y sacándolos de memoria. Postgres no
  // tiene ese límite — con cientos o miles de movimientos no hay ningún problema en tenerlos todos
  // cargados. Se deja la función vacía (en vez de borrarla) por si el proyecto de inversiones u otro
  // caso futuro sí necesita paginar/archivar por volumen real de datos.
  return;
}

let sortMode='fecha'; // 'fecha' o 'cuenta'
let filterAccounts=[]; // vacío = todas
let filterType='todos'; // 'todos' | 'gasto' | 'ingreso'
let filterCategories=[]; // vacío = todas
const pasaCuenta=a=>!filterAccounts.length||filterAccounts.includes(a);
const pasaCategoria=c=>!filterCategories.length||filterCategories.includes(c);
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
  filterAccounts=[]; filterType='todos'; filterCategories=[];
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

/** Un solo manejador para todos los chips de la barra de filtros. */
function clickChipFiltro(ev,grupo){
  const b=ev.target.closest('[data-v]');
  if(!b)return;
  const v=b.dataset.v;
  if(grupo==='rango')return setRango(v);
  if(grupo==='sospechosos'){ filterSospechosos=!filterSospechosos; if(!filterSospechosos){ actualizarBotonLimpiarFiltros(); return render(); } return verMontosSospechosos(); }
  if(grupo==='tipo')filterType=v;
  actualizarBotonLimpiarFiltros();
  render();
}

let _conteoCuentas={}, _conteoCats={};

/** Cuántos movimientos hay de cada cuenta y categoría, y qué dice cada fila de filtro. */
function renderFiltrosChips(visibles){
  _conteoCuentas={};
  todasLasCuentas().forEach(s=>{ _conteoCuentas[s]=0; });
  visibles.filter(e=>(filterType==='todos'||e.txType===filterType)&&pasaCategoria(e.cat)).forEach(e=>{ if(e.acc in _conteoCuentas)_conteoCuentas[e.acc]++; });
  _conteoCats={};
  visibles.filter(e=>(filterType==='todos'||e.txType===filterType)&&pasaCuenta(e.acc)).forEach(e=>{ _conteoCats[e.cat]=(_conteoCats[e.cat]||0)+1; });
  const vigentes=filterCategories.filter(c=>_conteoCats[c]); // ya no hay de esa categoría con estos filtros
  if(vigentes.length!==filterCategories.length){ filterCategories=vigentes; actualizarBotonLimpiarFiltros(); }
  pintarFilasFiltro();
  marcarChips('fchips-tipo',filterType);
  actualizarBotonTodosLosMeses();
}

const nombreCuentaFiltro=s=>(ACCOUNTS_META[s]||{}).label||'Cuenta';
function resumenElegidas(lista,nombre){ return !lista.length?'Todas':lista.length===1?nombre(lista[0]):`${lista.length} elegidas`; }
function pintarFilasFiltro(){
  const poner=(id,lista,nombre)=>{ const el=document.getElementById(id); if(el){ el.textContent=resumenElegidas(lista,nombre); el.classList.toggle('activo',lista.length>0); } };
  poner('ffila-cuenta',filterAccounts,nombreCuentaFiltro);
  poner('ffila-cat',filterCategories,scat);
}

// ─── Hoja para elegir varias cuentas o categorías, con buscador ─────────────
let _hojaFiltro=null;
const sinTildes=t=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

function abrirHojaFiltro(grupo){
  _hojaFiltro=grupo;
  document.getElementById('filtro-sheet-titulo').textContent=(grupo==='cuenta'?'Cuentas':'Categorías')+' · '+etiquetaPeriodo();
  document.getElementById('filtro-sheet-buscar').value='';
  renderHojaFiltro();
  document.getElementById('filtro-sheet').style.display='flex';
}
function cerrarHojaFiltro(){
  document.getElementById('filtro-sheet').style.display='none';
  _hojaFiltro=null;
}

/** Cuentas agrupadas por tipo, o categorías por familia: [{nombre, items:[{v,texto,n}]}]. */
function gruposDeFiltro(grupo,q){
  const grupos=new Map();
  const meter=(g,item)=>{ if(q&&!sinTildes(item.texto+' '+g).includes(q))return; if(!grupos.has(g))grupos.set(g,[]); grupos.get(g).push(item); };
  if(grupo==='cuenta'){
    const ahorro=cuentasDeAhorro();
    Object.keys(_conteoCuentas).filter(s=>_conteoCuentas[s]>0||!cuentaArchivada(s)).forEach(s=>{
      const m=ACCOUNTS_META[s];
      meter(cuentaArchivada(s)?'Archivadas':m.type==='credito'?'Tarjetas':ahorro.has(s)?'Ahorro':'Cuentas',{v:s,texto:m.label,n:_conteoCuentas[s]});
    });
  }else{
    Object.keys(_conteoCats).forEach(c=>meter(c.includes('·')?c.split('·')[0].trim():'Otras',{v:c,texto:scat(c),n:_conteoCats[c]}));
  }
  const orden=grupo==='cuenta'?['Cuentas','Tarjetas','Ahorro','Archivadas']:[...grupos.keys()].sort((a,b)=>a==='Otras'?1:b==='Otras'?-1:a.localeCompare(b));
  return orden.filter(g=>grupos.has(g)).map(g=>({nombre:g,items:grupos.get(g).sort((a,b)=>b.n-a.n||a.texto.localeCompare(b.texto))}));
}

function renderHojaFiltro(){
  const elegidas=_hojaFiltro==='cuenta'?filterAccounts:filterCategories;
  const fila=(attr,marcada,texto,n,clase='')=>`<button type="button" class="fopc${clase}" ${attr} aria-pressed="${marcada}"><span class="fcaja">${marcada?'✓':''}</span><span class="fopc-texto">${esc(texto)}</span><span class="fcount">${n}</span></button>`;
  const grupos=gruposDeFiltro(_hojaFiltro,sinTildes(document.getElementById('filtro-sheet-buscar').value.trim()));
  document.getElementById('filtro-sheet-lista').innerHTML=grupos.map((g,i)=>
    (g.items.length>1?fila(`data-grupo="${i}"`,g.items.every(x=>elegidas.includes(x.v)),g.nombre,g.items.reduce((s,x)=>s+x.n,0),' fopc-grupo'):`<div class="fgroup-label">${esc(g.nombre)}</div>`)
    +g.items.map(x=>fila(`data-v="${esc(x.v)}"`,elegidas.includes(x.v),x.texto,x.n)).join('')).join('')||'<span class="fvacio">Nada coincide</span>';
}

function clickHojaFiltro(ev){
  const b=ev.target.closest('[data-v],[data-grupo]');
  if(!b)return;
  const esCuenta=_hojaFiltro==='cuenta';
  const elegidas=new Set(esCuenta?filterAccounts:filterCategories);
  if(b.dataset.v!==undefined){
    elegidas.has(b.dataset.v)?elegidas.delete(b.dataset.v):elegidas.add(b.dataset.v);
  }else{
    const g=gruposDeFiltro(_hojaFiltro,sinTildes(document.getElementById('filtro-sheet-buscar').value.trim()))[Number(b.dataset.grupo)];
    const todas=g.items.every(x=>elegidas.has(x.v));
    g.items.forEach(x=>todas?elegidas.delete(x.v):elegidas.add(x.v));
  }
  if(esCuenta){ filterAccounts=[...elegidas]; updateFilterBalanceBanner(); } else filterCategories=[...elegidas];
  actualizarBotonLimpiarFiltros();
  render();
  renderHojaFiltro();
}
function quitarSeleccionFiltro(){
  if(_hojaFiltro==='cuenta'){ filterAccounts=[]; updateFilterBalanceBanner(); } else filterCategories=[];
  actualizarBotonLimpiarFiltros();
  render();
  renderHojaFiltro();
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
    todasLasCuentas().map(slug=>`<option value="${slug}">${esc(ACCOUNTS_META[slug].label)}</option>`).join('');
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
  matches=matches.filter(e=>pasaCuenta(e.acc));
  if(filterType!=='todos')matches=matches.filter(e=>e.txType===filterType);
  matches=matches.filter(e=>pasaCategoria(e.cat));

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
          <span class="entry-cat" style="background:${c}22;color:${c}">${esc(scat(e.cat))}</span>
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
  filterAccounts=[]; filterType='todos'; filterCategories=[]; filterAllMonths=false; filterRange='ciclo'; filterSospechosos=false;
  actualizarBotonTodosLosMeses();
  updateFilterBalanceBanner();
  actualizarBotonLimpiarFiltros();
  render();
}

function actualizarBotonLimpiarFiltros(){
  const btn=document.getElementById('clear-filters-btn');
  if(!btn)return;
  const hayFiltros=filterAccounts.length>0||filterType!=='todos'||filterCategories.length>0||filterAllMonths||filterRange!=='ciclo'||filterSospechosos;
  btn.style.display=hayFiltros?'block':'none';
  pintarFiltrosActivos();
}

/** Los filtros puestos, a la vista y con un toque para quitar cada uno. */
function filtrosActivos(){
  const lista=[];
  if(filterSospechosos)lista.push(['sospechosos','Montos que no cuadran']);
  if(filterAllMonths||filterRange!=='ciclo')lista.push(['rango',{anterior:'Ciclo anterior','3m':'Últimos 3 ciclos',anio:'Este año'}[filterRange]||'Todo el historial']);
  if(filterType!=='todos')lista.push(['tipo',filterType==='gasto'?'Gastos':'Ingresos']);
  if(filterAccounts.length)lista.push(['cuenta',filterAccounts.length===1?nombreCuentaFiltro(filterAccounts[0]):`${filterAccounts.length} cuentas`]);
  if(filterCategories.length)lista.push(['cat',filterCategories.length===1?scat(filterCategories[0]):`${filterCategories.length} categorías`]);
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
  else if(clave==='cuenta'){ filterAccounts=[]; updateFilterBalanceBanner(); }
  else filterCategories=[];
  actualizarBotonTodosLosMeses();
  actualizarBotonLimpiarFiltros();
  render();
}

function updateFilterBalanceBanner(){
  const banner=document.getElementById('filter-balance-banner');
  if(!banner)return;
  if(filterAccounts.length!==1){
    banner.style.display='none';
    return;
  }
  const meta=ACCOUNTS_META[filterAccounts[0]];
  const saldo=accounts[filterAccounts[0]]||0;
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
  let filtroCuentas=monthEntries.filter(e=>pasaCuenta(e.acc));
  let filtrado=filterType==='todos'?filtroCuentas:filtroCuentas.filter(e=>e.txType===filterType);
  filtrado=filtrado.filter(e=>pasaCategoria(e.cat));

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

