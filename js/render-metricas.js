/**
 * Totales del mes seleccionado. Antes cada tarjeta de Métricas los leía de window._total,
 * window._bycat, etc., que solo existían si render() había corrido antes: la pestaña
 * dependía de que otra pantalla la hubiera preparado, y bastaba con que ese orden cambiara
 * para que las tarjetas mostraran $0. Ahora se calculan aquí, a partir de los movimientos.
 */
function calcularResumenMes(mes){
  const delMes=entries.filter(e=>cicloDe(e.date)===mes);
  const gastos=delMes.filter(esGastoReal);
  const bycat={};
  gastos.forEach(e=>{ bycat[e.cat]=(bycat[e.cat]||0)+entryCOP(e); });
  const total=gastos.reduce((s,e)=>s+entryCOP(e),0);
  const today=gastos.filter(e=>e.date===todayStr()).reduce((s,e)=>s+entryCOP(e),0);
  // Numerador y denominador salen de la MISMA lista de categorías controlables.
  const controlables=new Set(categoriasControlables());
  const varSpent=gastos.reduce((s,e)=>controlables.has(e.cat)?s+entryCOP(e):s,0);
  const topeVar=topeControlable();
  const pct=topeVar>0?Math.min(Math.round(varSpent/topeVar*100),100):0;
  return {gastos,bycat,total,today,pct,conteo:gastos.length};
}

/** Cómo va un tope: 'over' si se pasó, 'warn' desde el 80 % (igual que los avisos) y 'ok'. El estado nunca va solo en color. */
function estadoTope(gastado,tope){
  if(gastado>tope)return {clase:'over',texto:`Te pasaste por ${fmtCOP(gastado-tope)}`};
  if(gastado===tope)return {clase:'warn',texto:'Llegaste al tope'};
  return {clase:nivelUmbral(gastado,tope)>=1?'warn':'ok',texto:`Quedan ${fmtCOP(tope-gastado)}`};
}
/** Id estable y seguro para atributos: el mismo aunque cambie el orden de la lista. */
function idDeCategoria(cat){ return [...String(cat)].map(c=>/[a-z0-9]/i.test(c)?c:'_'+c.codePointAt(0).toString(36)).join(''); }
function barraTope(gastado,tope){
  const p=tope>0?Math.min(100,gastado/tope*100):100;
  return `<div class="budget-track"><div class="budget-fill ${estadoTope(gastado,tope).clase}" style="width:${gastado>0?Math.max(p,1.5):0}%"></div></div>`;
}
/** Encabezado de una categoría o familia: nombre, cuánto queda, barra y gastado de tope. */
function cabezaTope(id,icono,nombre,gastado,tope){
  const e=estadoTope(gastado,tope);
  return `<button type="button" class="pre-fila" onclick="toggleBudgetDetail('${id}')">
      <span class="pre-linea"><span class="budget-name">${icono}${esc(nombre)} <span id="${id}-arrow" class="pre-flecha">▾</span></span><strong class="${e.clase}">${e.texto}</strong></span>
      ${barraTope(gastado,tope)}
      <span class="pre-pie"><span>${fmtCOP(gastado)} de ${fmtCOP(tope)}</span><span>${tope>0?Math.round(gastado/tope*100):100}%</span></span></button>`;
}

const TANDA_MOVIMIENTOS=100;
let limiteMovimientos=TANDA_MOVIMIENTOS;
let firmaListaMovimientos='';

function mostrarMasMovimientos(){
  limiteMovimientos+=TANDA_MOVIMIENTOS;
  render();
}

function render(){
  if(typeof revisarUmbrales==='function')revisarUmbrales(); // avisa si algún tope cambió de nivel (no hace nada hasta que se inicializa tras la carga)
  const r=_render();
  if(typeof renderPrestamos==='function')renderPrestamos();
  if(typeof renderDolarFisico==='function')renderDolarFisico();
  if(typeof revisarMetasCumplidas==='function')revisarMetasCumplidas();
  if(typeof guardarCopiaPronto==='function')guardarCopiaPronto();
  return r;
}
function _render(){
  const monthEntries=movimientosVisibles(); // el ciclo seleccionado, o todo si "Todos los meses" está activo
  const {gastos,bycat}=calcularResumenMes(currentMonth); // misma fuente que la pestaña Métricas

  let monthEntriesFiltradas=filterAccount==='todas'?monthEntries:monthEntries.filter(e=>e.acc===filterAccount);
  if(filterType!=='todos')monthEntriesFiltradas=monthEntriesFiltradas.filter(e=>e.txType===filterType);
  if(filterCategory!=='todas')monthEntriesFiltradas=monthEntriesFiltradas.filter(e=>e.cat===filterCategory);
  renderFiltrosChips(monthEntries);
  if(typeof renderAlertaMontos==='function')renderAlertaMontos();
  if(typeof actualizarUtilizacionTarjetas==='function')actualizarUtilizacionTarjetas();
  updateEntriesSummary();
  // El orden por cuenta sale de ACCOUNTS_META, no de una lista fija de 7 slugs: con una lista
  // fija, cualquier cuenta creada por el usuario daba undefined, la resta daba NaN y el
  // comparador dejaba de ser consistente (el orden resultante quedaba al azar).
  const ordenCuentas=todasLasCuentas();
  const posicionCuenta=acc=>{
    const i=ordenCuentas.indexOf(acc);
    return i===-1?Number.MAX_SAFE_INTEGER:i; // cuentas eliminadas, al final
  };
  let sorted;
  if(sortMode==='cuenta'){
    sorted=[...monthEntriesFiltradas].sort((a,b)=>{
      const diff=posicionCuenta(a.acc)-posicionCuenta(b.acc);
      return diff!==0?diff:b.date.localeCompare(a.date);
    });
  }else{
    sorted=[...monthEntriesFiltradas].sort((a,b)=>b.date.localeCompare(a.date));
  }
  // Una sola plantilla de fila para los dos modos: antes el modo "cuenta" usaba una copia
  // inline con otro diseño (avatar de 28px, fecha y saldo), así que cambiar el orden
  // cambiaba también el aspecto de la lista.
  // Paginación: con miles de movimientos pintar todo tarda segundos y pesa en teléfonos.
  // Se muestran por tandas; el subtotal de cada encabezado sigue saliendo de todo el grupo.
  const firma=[currentMonth,filterAccount,filterType,filterCategory,filterRange,filterAllMonths,sortMode].join('|');
  if(firma!==firmaListaMovimientos){ firmaListaMovimientos=firma; limiteMovimientos=TANDA_MOVIMIENTOS; }
  const corte=Math.min(limiteMovimientos,sorted.length);
  const restantes=sorted.length-corte;
  document.getElementById('entries-list').innerHTML=
    new MovimientoListRenderer(sorted.slice(0,corte), sortMode==='cuenta'?'cuenta':'fecha', restantes>0?sorted:null).render()
    +(restantes>0?`<button type="button" class="btn-mas-movimientos" onclick="mostrarMasMovimientos()">Mostrar más · ${restantes} restantes</button>`:'');


  const CAPS_TOTAL=Object.values(CAPS).reduce((s,v)=>s+v,0);
  const totalConsumidoCaps=Object.keys(CAPS).reduce((s,cat)=>s+(bycat[cat]||0),0);
  const pctTotal=CAPS_TOTAL>0?Math.round(totalConsumidoCaps/CAPS_TOTAL*100):0;
  const estadoTotal=estadoTope(totalConsumidoCaps,CAPS_TOTAL);
  const enCurso=currentMonth===cicloActual();
  const diaHoy=enCurso?diasCorridosDelCiclo(currentMonth):0, diasTotal=enCurso?diasDelCiclo(currentMonth):0;
  const pctHoy=enCurso?Math.min(100,Math.round(diaHoy/diasTotal*100)):0;
  const resumenHTML=`<div class="pre-total">
    <div class="pre-etq">${estadoTotal.clase==='over'?'Te pasaste de tus topes por':enCurso?'Te queda de tus topes':'Te sobró de tus topes'}</div>
    <div class="pre-cifra ${estadoTotal.clase}">${fmtCOP(Math.abs(CAPS_TOTAL-totalConsumidoCaps))}</div>
    <div class="pre-barra">${barraTope(totalConsumidoCaps,CAPS_TOTAL)}${enCurso?`<i class="pre-hoy" style="left:${pctHoy}%"></i>`:''}</div>
    <div class="pre-pie"><span>${fmtCOP(totalConsumidoCaps)} de ${fmtCOP(CAPS_TOTAL)}</span><span>${pctTotal}%</span></div>
    ${enCurso?`<div class="pre-pie"><span>La línea marca hoy: día ${diaHoy} de ${diasTotal}.</span></div>`:''}
  </div>`;

  // Agrupar categorías por familia (ej. "Vehículo · Gasolina" → padre "Vehículo", hijo "Gasolina").
  // Las categorías sin " · " se muestran solas, sin encabezado de grupo.
  const grupos={}; // { 'Vehículo': ['Vehículo · Gasolina', ...], null: ['Servicios', ...] }
  const ordenGrupos=[];
  Object.keys(CAPS).forEach(cat=>{
    const partes=cat.split(' · ');
    const padre=partes.length>1?partes[0]:null;
    const llave=padre||cat;
    if(!grupos[llave]){ grupos[llave]=[]; ordenGrupos.push(llave); }
    grupos[llave].push(cat);
  });

  function renderFilaCategoria(cat,indentado){
    const spent=bycat[cat]||0;const cap=CAPS[cat];
    const comprasCat=gastos.filter(e=>e.cat===cat).sort((a,b)=>b.date.localeCompare(a.date));
    const detailId='budget-detail-'+idDeCategoria(cat);
    const comprasHTML=comprasCat.length?comprasCat.map(e=>{
      const meta=ACCOUNTS_META[e.acc]||{label:'Cuenta eliminada',currency:'COP',type:'debito'};
      const displayCurrency=e.currency||meta.currency;
      const amtStr=displayCurrency==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);
      return `<div class="pre-gasto"><span>${esc(e.name)}<small>${fmtDate(e.date)} · ${esc(meta.label)}</small></span><strong>${amtStr}</strong><button type="button" class="mover-cat-btn" onclick="event.stopPropagation();abrirMoverCategoria('${e.id}')">Mover</button></div>`;
    }).join(''):'<div style="font-size:12px;color:var(--text3);padding:8px 0">Sin gastos en este ciclo.</div>';
    const nombreVisible=indentado?cat.split(' · ').slice(1).join(' · '):cat;
    return`<div class="budget-row${indentado?' sub':''}">
      ${cabezaTope(detailId,indentado?'':iconoCategoria(cat,'#fff'),nombreVisible,spent,cap)}
      <div id="${detailId}" class="pre-detalle" style="display:none">
        <label class="pre-tope">Tope mensual <span>$ <input type="text" inputmode="numeric" class="cap-edit-input" data-cat="${cat.replace(/"/g,'&quot;')}" value="${cap.toLocaleString('es-CO')}" oninput="formatearInputMonto(this)" onblur="updateCap(this)"></span></label>
        ${comprasHTML}</div>
    </div>`;
  }

  // Grupos/categorías sin ningún consumo este mes se sacan de la lista principal
  // y se listan aparte, colapsadas, para no ensuciar la vista con topes en 0%.
  const gruposActivos=[];
  const gruposSinConsumo=[];
  ordenGrupos.forEach(llave=>{
    const cats=grupos[llave];
    const spentTotal=cats.reduce((s,c)=>s+(bycat[c]||0),0);
    (spentTotal>0?gruposActivos:gruposSinConsumo).push(llave);
  });

  // Primero lo que ya se pasó del tope, luego lo que está cerca (>=75 %); el resto conserva su orden de siempre.
  const urgencia=llave=>{
    const cats=grupos[llave];
    const gastado=cats.reduce((t,c)=>t+(bycat[c]||0),0), tope=cats.reduce((t,c)=>t+CAPS[c],0);
    return {over:0,warn:1,ok:2}[estadoTope(gastado,tope).clase];
  };
  gruposActivos.sort((a,b)=>urgencia(a)-urgencia(b)); // Array.sort es estable: dentro de cada nivel no cambia el orden

  const listaActivaHTML=gruposActivos.map(llave=>{
    const cats=grupos[llave];
    if(cats.length===1&&!cats[0].includes(' · ')){
      // Categoría suelta, sin familia — se muestra igual que antes
      return renderFilaCategoria(cats[0],false);
    }
    // Grupo con padre: encabezado con progreso combinado + hijos indentados
    const capTotal=cats.reduce((s,c)=>s+CAPS[c],0);
    const spentTotal=cats.reduce((s,c)=>s+(bycat[c]||0),0);
    const groupId='budget-group-'+idDeCategoria(llave);
    const encabezado=`<div class="budget-row">${cabezaTope(groupId,iconoCategoria(llave,'#fff'),llave,spentTotal,capTotal)}</div>`;
    const hijosHTML=`<div id="${groupId}" style="display:none">${cats.map(c=>renderFilaCategoria(c,true)).join('')}</div>`;
    return encabezado+hijosHTML;
  }).join('');

  let sinConsumoHTML='';
  if(gruposSinConsumo.length){
    const detalleHTML=gruposSinConsumo.map(llave=>{
      const cats=grupos[llave];
      const capTotal=cats.reduce((s,c)=>s+CAPS[c],0);
      const nombre=cats.length===1&&!cats[0].includes(' · ')?cats[0]:llave;
      return `<div style="display:flex;justify-content:space-between;padding:5px 0;font-size:12px;color:var(--text3)">
        <span>${nombre}</span><span style="font-family:var(--mono)">tope ${fmtCOP(capTotal)}</span>
      </div>`;
    }).join('');
    const n=gruposSinConsumo.length;
    sinConsumoHTML=`<div class="budget-row">
      <button type="button" class="pre-mas" onclick="toggleBudgetDetail('budget-sin-consumo')">${n===1?'1 categoría sin gastos':`${n} categorías sin gastos`} <span id="budget-sin-consumo-arrow">▾</span></button>
      <div id="budget-sin-consumo" style="display:none">${detalleHTML}</div>
    </div>`;
  }

  // Gasto en categorías SIN tope (Otro, Pago Deuda, Comisiones viejas…): antes no salía en ningún
  // lado del Presupuesto, así que mover un movimiento hacia una de ellas lo "desaparecía".
  const catsSinTope=Object.keys(bycat).filter(c=>bycat[c]>0&&!(c in CAPS)).sort((a,b)=>bycat[b]-bycat[a]);
  let sinTopeHTML='';
  if(catsSinTope.length){
    const filas=catsSinTope.map(cat=>{
      const compras=gastos.filter(e=>e.cat===cat).sort((a,b)=>b.date.localeCompare(a.date));
      const detailId='budget-sintope-'+idDeCategoria(cat);
      const comprasHTML=compras.map(e=>{
        const meta=ACCOUNTS_META[e.acc]||{label:'Cuenta eliminada',currency:'COP'};
        const amtStr=(e.currency||meta.currency)==='USD'?fmtUSD(e.amount):fmtCOP(e.amount);
        return `<div class="pre-gasto"><span>${esc(e.name)}<small>${fmtDate(e.date)} · ${esc(meta.label)}</small></span><strong>${amtStr}</strong><button type="button" class="mover-cat-btn" onclick="event.stopPropagation();abrirMoverCategoria('${e.id}')">Mover</button></div>`;
      }).join('');
      return `<div class="budget-row">
        <button type="button" class="pre-fila" onclick="toggleBudgetDetail('${detailId}')"><span class="pre-linea"><span class="budget-name">${iconoCategoria(cat,'#fff')}${esc(cat)} <span id="${detailId}-arrow" class="pre-flecha">▾</span></span><strong>${fmtCOP(bycat[cat])}</strong></span></button>
        <div id="${detailId}" class="pre-detalle" style="display:none"><label class="pre-tope">Ponle un tope mensual <span>$ <input type="text" inputmode="numeric" class="cap-edit-input" data-cat="${cat.replace(/"/g,'&quot;')}" value="" oninput="formatearInputMonto(this)" onblur="updateCap(this)"></span></label>${comprasHTML}</div>
      </div>`;
    }).join('');
    sinTopeHTML=`<div class="budget-row" style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--border)">
      <div class="budget-name" style="font-weight:700">Sin tope asignado</div>
      <div style="font-size:12px;color:var(--text3);margin-top:2px">Si alguno está mal clasificado, ábrelo y toca «Mover».</div>
    </div>${filas}`;
  }

  document.getElementById('budget-list').innerHTML=resumenHTML+listaActivaHTML+sinTopeHTML+sinConsumoHTML;
  reabrirDetallesPresupuesto();
  renderComparacionCiclos();


  const monthNames=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  if(currentMonth){
    const [y,mo]=currentMonth.split('-');
    document.getElementById('budget-month-label').textContent=monthNames[parseInt(mo)-1]+' '+y;
  }
  renderPendientes();
  updateNetWorth();
  if(window.reattachSwipeDelete)window.reattachSwipeDelete();
}

function renderMetrics(){
  const {bycat,total,today,pct,conteo}=calcularResumenMes(currentMonth);
  document.getElementById('m-total').textContent=fmtCOP(total);
  document.getElementById('m-total-sub').textContent=`en ${conteo} movimientos`;
  document.getElementById('m-today').textContent=fmtCOP(today);
  document.getElementById('m-today-sub').textContent=`promedio ${fmtCOP(total/diasCorridosDelCiclo(currentMonth))}/día`;
  document.getElementById('m-pct').textContent=pct+'%';
  document.getElementById('m-pct').style.color=pct>85?'var(--danger)':pct>65?'var(--warn)':'var(--accent)';
  const debtTotal=calcularDeudaTotal();
  document.getElementById('m-debt').textContent=fmtCOP(debtTotal);
  const debtSub=document.getElementById('m-debt-sub');
  if(debtSub)debtSub.textContent=cuentasDeCredito().map(k=>ACCOUNTS_META[k].label).join(' + ')||'Sin tarjetas';

  const sorted=Object.entries(bycat).sort((a,b)=>b[1]-a[1]).filter(([c,v])=>v>0);
  const sum=sorted.reduce((s,[c,v])=>s+v,0)||1;
  let acc=0;
  const stops=sorted.map(([cat,val])=>{
    const start=acc/sum*360;
    acc+=val;
    const end=acc/sum*360;
    return `${col(cat)} ${start}deg ${end}deg`;
  }).join(',');
  document.getElementById('pie-chart').style.background=sorted.length?`conic-gradient(${stops})`:'var(--surface2)';
  const centerTotalEl=document.getElementById('pie-center-total');
  if(centerTotalEl)centerTotalEl.textContent=fmtCOP(sum===1&&sorted.length===0?0:sum);
  document.getElementById('pie-legend').innerHTML=sorted.slice(0,8).map(([cat,val])=>{
    const pct=Math.round(val/sum*100);
    return `<div class="legend-row"><div class="legend-dot" style="background:${col(cat)}"></div><span class="legend-name">${esc(scat(cat))}${cat.includes(' · ')?` <span class="legend-grupo">${esc(cat.split(' · ')[0])}</span>`:''}</span><span class="legend-val">${pct}% · ${fmtCOP(val)}</span></div>`;
  }).join('')||'<div style="color:var(--text3);font-size:13px">Sin datos aún</div>';

  renderDeudaPagada();

  renderCostosFinancieros();
  renderMonthComparison();
  renderPatrimonioHistorico();
  renderGastoHormiga();
  renderCategoryTrend();
  renderEmergencyGrowth();
  renderDebtProjection();
  renderGastoTarjetasCategoria();
  renderCreditoVsLiquidoPorCategoria();
  renderUtilizacionCupo();
  renderRegla503020();
}

/** Regla del 50%: % de tus ingresos que se va en NECESIDADES_BASICAS (constantes.js),
 *  con el período agrupado en ventanas de `periodo` meses (1=mensual, 3=trimestral, etc.),
 *  terminando siempre en el mes actual. La meta declarada por el usuario es no superar el 50%. */
function renderRegla503020(){
  const selEl=document.getElementById('regla-periodo');
  const pctEl=document.getElementById('regla-pct-actual');
  const msgEl=document.getElementById('regla-mensaje');
  const chart=document.getElementById('regla-chart');
  const legend=document.getElementById('regla-legend');
  const desgloseEl=document.getElementById('regla-desglose');
  if(!selEl||!chart)return;

  const periodo=parseInt(selEl.value)||1;
  const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

  // Hasta 6 ventanas de `periodo` meses cada una, terminando en el mes actual
  const totalMeses=Math.min(periodo*6,24);
  const meses=ultimosMeses(totalMeses);
  const ventanas=[];
  for(let i=0;i<meses.length;i+=periodo){
    ventanas.push(meses.slice(i,i+periodo));
  }

  function calcularVentana(mesesVentana){
    const ventEntries=entries.filter(e=>mesesVentana.includes(cicloDe(e.date)));
    const ingresos=ventEntries.filter(esIngresoReal).reduce((s,e)=>s+entryCOP(e),0);
    const basicasEntries=ventEntries.filter(e=>esGastoReal(e)&&NECESIDADES_BASICAS.includes(e.cat));
    const basicas=basicasEntries.reduce((s,e)=>s+entryCOP(e),0);
    const pct=ingresos>0?Math.round(basicas/ingresos*100):null;
    return {ingresos,basicas,basicasEntries,pct};
  }

  const datos=ventanas.map(mesesVentana=>({mesesVentana,...calcularVentana(mesesVentana)}));
  const ultimaConDatos=[...datos].reverse().find(d=>d.pct!==null)||datos[datos.length-1];

  const colorRegla=pct=>pct===null?'var(--text3)':pct>60?'var(--danger)':pct>50?'var(--warn)':'var(--safe)';

  if(pctEl){
    pctEl.textContent=ultimaConDatos.pct===null?'—':ultimaConDatos.pct+'%';
    pctEl.style.color=colorRegla(ultimaConDatos.pct);
  }
  if(msgEl){
    msgEl.textContent=ultimaConDatos.pct===null
      ?'Sin ingresos registrados en este período para calcular el %.'
      :ultimaConDatos.pct<=50
      ?`✓ Dentro de la meta — te quedan ${fmtCOP((ultimaConDatos.ingresos*0.5)-ultimaConDatos.basicas)} de margen antes del 50%.`
      :`⚠ Superaste la meta por ${fmtCOP(ultimaConDatos.basicas-(ultimaConDatos.ingresos*0.5))} en este período.`;
    msgEl.style.color=colorRegla(ultimaConDatos.pct);
  }

  if(chart){
    chart.innerHTML=datos.map(d=>{
      const h=d.pct===null?4:Math.max(4,Math.min(100,d.pct));
      const color=colorRegla(d.pct);
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%">
        <div style="font-size:12px;font-family:var(--mono);color:var(--text2)">${d.pct===null?'—':d.pct+'%'}</div>
        <div style="width:100%;max-width:36px;height:${h}px;background:${color};border-radius:4px 4px 0 0;transition:height .5s"></div>
      </div>`;
    }).join('');
  }
  if(legend){
    legend.innerHTML=datos.map(d=>{
      const primero=d.mesesVentana[0],ultimo=d.mesesVentana[d.mesesVentana.length-1];
      const [,moIni]=primero.split('-');
      const [,moFin]=ultimo.split('-');
      const etiqueta=periodo===1?monthNames[parseInt(moIni)-1]:`${monthNames[parseInt(moIni)-1]}-${monthNames[parseInt(moFin)-1]}`;
      return `<span>${etiqueta}</span>`;
    }).join('');
  }

  if(desgloseEl){
    if(ultimaConDatos.basicasEntries.length===0){
      desgloseEl.innerHTML='<div style="color:var(--text3);font-size:13px">Sin gastos en categorías básicas en este período.</div>';
    }else{
      const porCat={};
      ultimaConDatos.basicasEntries.forEach(e=>{ porCat[e.cat]=(porCat[e.cat]||0)+entryCOP(e); });
      desgloseEl.innerHTML=Object.entries(porCat).sort((a,b)=>b[1]-a[1]).map(([cat,val])=>{
        const c=col(cat);
        return `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0"><span style="color:${c}">${scat(cat)}</span><span style="font-family:var(--mono)">${fmtCOP(val)}</span></div>`;
      }).join('');
    }
  }
}

/** Cuánto se ha bajado cada tarjeta respecto a su deuda más alta. */
function renderDeudaPagada(){
  const el=document.getElementById('deuda-pagada-lista');
  if(!el)return;
  el.innerHTML=cuentasDeCredito().filter(k=>ACCOUNTS_META[k].deudaPico>0).map(k=>{
    const m=ACCOUNTS_META[k], deuda=accounts[k]||0;
    const pct=Math.max(0,Math.min(100,Math.round((1-deuda/m.deudaPico)*100)));
    return `<div class="debt-progress"><div class="debt-top"><span class="debt-name">${esc(m.label)}</span><span>${pct}% pagado</span></div>
      <div class="debt-track"><div class="debt-fill" style="width:${pct}%"></div></div>
      <div class="debt-nums"><span>Actual: ${fmtCOP(deuda)}</span><span>Pico: ${fmtCOP(m.deudaPico)}</span></div></div>`;
  }).join('');
}

/** % del cupo aprobado usado en cada tarjeta, con semáforo: <30% sano, 30-70% vigilar,
 *  >70% afecta el historial crediticio (regla estándar de utilización de crédito). */
function renderUtilizacionCupo(){
  const el=document.getElementById('util-lista');
  if(!el)return;
  const color=pct=>pct>70?'var(--danger)':pct>30?'var(--warn)':'var(--safe)';
  const conCupo=cuentasDeCredito().filter(k=>ACCOUNTS_META[k].cupo>0);
  let deudaTotal=0,cupoTotal=0;
  el.innerHTML=conCupo.map(k=>{
    const m=ACCOUNTS_META[k], deuda=accounts[k]||0;
    const pct=Math.min(100,Math.round(deuda/m.cupo*100));
    deudaTotal+=deuda; cupoTotal+=m.cupo;
    return `<div class="debt-progress"><div class="debt-top"><span class="debt-name">${esc(m.label)}</span><span style="color:${color(pct)}">${pct}%</span></div>
      <div class="debt-track"><div class="debt-fill" style="width:${pct}%;background:${color(pct)}"></div></div>
      <div class="debt-nums"><span>${fmtCOP(deuda)}</span><span>Cupo: ${fmtCOP(m.cupo)}</span></div></div>`;
  }).join('')||'<div style="color:var(--text3);font-size:13px">Aún no registras el cupo de tus tarjetas.</div>';
  const pctTotal=cupoTotal>0?Math.min(100,Math.round(deudaTotal/cupoTotal*100)):0;
  const totalEl=document.getElementById('util-total-pct');
  if(totalEl){
    totalEl.textContent=pctTotal+'%';
    totalEl.style.color=color(pctTotal);
  }
}

/** Cargos nuevos (txType='gasto') a tarjetas de crédito este mes, agrupados por categoría.
 *  Ojo: solo new charges — los pagos de deuda son txType='ingreso' en la tarjeta, no entran acá. */
function renderGastoTarjetasCategoria(){
  const el=document.getElementById('credit-cat-list');
  const labelEl=document.getElementById('credit-cat-month-label');
  if(!el)return;

  const monthNames=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  if(labelEl&&currentMonth){
    const [y,mo]=currentMonth.split('-');
    labelEl.textContent=monthNames[parseInt(mo)-1]+' '+y;
  }

  const nombres=document.getElementById('credit-cat-nombres');
  if(nombres)nombres.textContent=cuentasDeCredito().map(k=>ACCOUNTS_META[k].label).join(' y ');
  const monthEntries=entries.filter(e=>cicloDe(e.date)===currentMonth);
  const cargos=monthEntries.filter(e=>e.txType==='gasto'&&cuentasDeCredito().includes(e.acc)&&e.cat!=='Transferencia'&&e.cat!=='[Ajuste de saldo]'&&e.cat!=='Pago Deuda');

  if(cargos.length===0){
    el.innerHTML='<div class="empty" style="padding:1.5rem">No has comprado con tarjeta en este ciclo.</div>';
    return;
  }

  const bycat={};
  cargos.forEach(e=>{ bycat[e.cat]=(bycat[e.cat]||0)+entryCOP(e); });
  const total=Object.values(bycat).reduce((s,v)=>s+v,0)||1;
  const sorted=Object.entries(bycat).sort((a,b)=>b[1]-a[1]);

  el.innerHTML=sorted.map(([cat,val])=>{
    const c=col(cat);
    const pct=Math.round(val/total*100);
    return `<div style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
        <span style="color:${c}">${scat(cat)}</span>
        <span style="font-family:var(--mono)">${fmtCOP(val)} · ${pct}%</span>
      </div>
      <div class="budget-track"><div class="budget-fill" style="width:${pct}%;background:${c}"></div></div>
    </div>`;
  }).join('')+`<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:13px;font-weight:700"><span>Total cargado este mes</span><span style="font-family:var(--mono)">${fmtCOP(total)}</span></div>`;
}

/** Para cada categoría con gasto este mes, qué porción se pagó con tarjeta de crédito
 *  vs efectivo/débito — para detectar dónde se está financiando con crédito lo que
 *  podría pagarse de contado. Solo muestra categorías con algo de crédito (evita llenar
 *  la lista de categorías en 0%). */
function renderCreditoVsLiquidoPorCategoria(){
  const el=document.getElementById('credit-vs-liquido-list');
  if(!el)return;

  const monthEntries=entries.filter(e=>cicloDe(e.date)===currentMonth);
  const gastos=monthEntries.filter(esGastoReal);

  if(gastos.length===0){
    el.innerHTML='<div class="empty" style="padding:1.5rem">Aún no hay gastos en este ciclo.</div>';
    return;
  }

  const porCategoria={};
  gastos.forEach(e=>{
    const esCredito=ACCOUNTS_META[e.acc]&&ACCOUNTS_META[e.acc].type==='credito';
    if(!porCategoria[e.cat])porCategoria[e.cat]={credito:0,liquido:0};
    porCategoria[e.cat][esCredito?'credito':'liquido']+=entryCOP(e);
  });

  const filas=Object.entries(porCategoria)
    .map(([cat,v])=>({cat,...v,total:v.credito+v.liquido}))
    .filter(f=>f.credito>0)
    .sort((a,b)=>b.total-a.total)
    .slice(0,10);

  if(filas.length===0){
    el.innerHTML='<div class="empty" style="padding:1.5rem">No has comprado con tarjeta en este ciclo.</div>';
    return;
  }

  el.innerHTML=filas.map(f=>{
    const c=col(f.cat);
    const pctCredito=Math.round(f.credito/f.total*100);
    return `<div style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
        <span style="color:${c}">${scat(f.cat)}</span>
        <span style="font-family:var(--mono);color:var(--text2)">${pctCredito}% en tarjeta</span>
      </div>
      <div style="display:flex;height:8px;border-radius:99px;overflow:hidden;background:var(--surface2)">
        <div style="width:${pctCredito}%;background:#FF8C42"></div>
        <div style="width:${100-pctCredito}%;background:var(--safe)"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text3);margin-top:3px;font-family:var(--mono)">
        <span>Crédito ${fmtCOP(f.credito)}</span>
        <span>Líquido ${fmtCOP(f.liquido)}</span>
      </div>
    </div>`;
  }).join('');
}

/**
 * Los últimos n ciclos de pago, terminando en el ciclo en curso.
 *
 * Iba anclada al mes de CALENDARIO, así que el 26 de agosto (que ya es el ciclo de septiembre)
 * la serie terminaba en agosto y el ciclo en curso no salía en ninguna gráfica.
 */
function ultimosMeses(n){
  const [y,m]=cicloActual().split('-').map(Number);
  const meses=[];
  for(let i=n-1;i>=0;i--){
    const d=new Date(y,m-1-i,1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  }
  return meses;
}

function renderPatrimonioHistorico(){
  const chart=document.getElementById('networth-history-chart');
  const legend=document.getElementById('networth-history-legend');
  const savingsList=document.getElementById('savings-rate-list');
  if(!chart||!legend||!savingsList)return;

  const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const hoy=cicloActual();
  const liquidCOPActual=calcularLiquidezTotal();
  const debtCOPActual=calcularDeudaTotal();

  // Solo desde tu primer movimiento. Reconstruir un mes anterior a que empezaras a registrar
  // da siempre el mismo número (no hay nada que deshacer), y la gráfica salía con media
  // docena de barras idénticas y planas antes de que empezara el historial de verdad.
  const primerMes=entries.length?cicloDe(entries.reduce((min,e)=>e.date<min?e.date:min,entries[0].date)):hoy;

  const datos=ultimosMeses(12).filter(m=>m>=primerMes).map(m=>{
    if(m===hoy)return {mes:m,neto:liquidCOPActual-debtCOPActual};
    const p=calcularPatrimonioMes(m);
    return p?{mes:m,neto:p.neto}:null;
  }).filter(Boolean);

  if(datos.length<2){
    chart.innerHTML='<div style="color:var(--text3);font-size:13px;margin:auto">Necesitas al menos 2 meses de historial para ver la tendencia</div>';
    legend.innerHTML='';
    savingsList.innerHTML='';
    return;
  }

  // En pantallas angostas, 12 columnas con su valor no caben: se muestran los últimos 6 meses
  const visibles=window.innerWidth<520?datos.slice(-6):datos;
  const maxAbs=Math.max(...visibles.map(d=>Math.abs(d.neto)),1);
  chart.innerHTML=visibles.map(d=>{
    const h=Math.max(4,Math.round(Math.abs(d.neto)/maxAbs*100));
    const color=d.neto>=0?'var(--safe)':'var(--danger)';
    const [,mo]=d.mes.split('-');
    return `<div class="barra-col" title="${etiquetaCiclo(d.mes)}: ${fmtCOP(d.neto)}">
      <div class="barra-valor">${fmtMillones(d.neto)}</div>
      <div class="barra" style="height:${h}px;background:${color}"></div>
      <div class="barra-mes">${monthNames[parseInt(mo)-1]}</div>
    </div>`;
  }).join('');
  legend.innerHTML='';

  // Tasa de ahorro: (ingresos − gastos) / ingresos, mismos filtros que usa el desglose del mes
  savingsList.innerHTML=datos.slice(-6).map(d=>{
    const [y,mo]=d.mes.split('-');
    const monthEntries=entries.filter(e=>cicloDe(e.date)===d.mes);
    const ingresos=monthEntries.filter(esIngresoReal).reduce((s,e)=>s+entryCOP(e),0);
    const gastos=monthEntries.filter(esGastoReal).reduce((s,e)=>s+entryCOP(e),0);
    const tasa=ingresos>0?Math.round((ingresos-gastos)/ingresos*100):null;
    const color=tasa===null?'var(--text3)':tasa>=20?'var(--safe)':tasa>=0?'var(--warn)':'var(--danger)';
    const texto=tasa===null?'sin ingresos registrados':`${tasa>=0?'+':''}${tasa}%`;
    return `<div style="display:flex;justify-content:space-between"><span>${monthNames[parseInt(mo)-1]} ${y}</span><span style="color:${color};font-family:var(--mono);font-weight:600">${texto}</span></div>`;
  }).join('');
}

/**
 * Un gasto hormiga es una FUGA: pequeña, repetida y evitable — el almuerzo de todos los días,
 * la suscripción que nadie usa, el parqueadero. Lo que la define no es que se repita, sino que
 * cada compra sea tan pequeña que no duele, y que al año sume una cifra que sí duele.
 *
 * Antes esta métrica solo pedía "el mismo nombre en 2+ meses", así que listaba el arriendo, la
 * EPS, el aporte a inversión y los intereses de la tarjeta como si fueran fugas. Son justo lo
 * contrario: decisiones grandes y deliberadas, que además dominaban la lista por monto y
 * tapaban las fugas de verdad.
 *
 * Ahora se piden las tres cosas a la vez:
 *   1. cada compra por debajo de TOPE_HORMIGA_UNITARIO
 *   2. el mismo gasto en 2 o más meses distintos
 *   3. que no sea una obligación fija, una necesidad básica ni ahorro/inversión
 */
const TOPE_HORMIGA_UNITARIO=120000; // COP por compra — súbelo o bájalo según lo que consideres "pequeño"

// Obligaciones fijas, necesidades básicas y movimientos de ahorro/deuda: se repiten cada mes,
// pero recortarlos no es "dejar de gastar de más", así que no son fugas.
const CATS_EXCLUIDAS_HORMIGA=new Set([
  'Arriendo','Salud','Servicios',            // obligaciones y necesidades
  'Alimentación · Mercado',                  // comida de casa, no gasto discrecional
  'Pago Deuda','Intereses','Comisión',       // costo financiero
  'Costos financieros · Intereses','Costos financieros · Cuota de manejo',
  'Costos financieros · Comisiones','Costos financieros · 4x1000',
  'Media · Cámaras','Media · Lentes','Media · Iluminación','Media · Audio','Media · Accesorios', // equipo de trabajo, no fuga
  'Inversiones',                             // es ahorro, no gasto
  'Vehículo · Seguros','Vehículo · Taller',  // irregulares y obligatorios
  'Donación',                                // decisión deliberada, no una fuga
]);
// Nombres que tampoco son fuga aunque caigan en una categoría genérica como "Otro".
const NOMBRES_EXCLUIDOS_HORMIGA=/donaci|aporte|diezmo|ofrenda|ahorro|arriendo|inversi/i;
/**
 * Alias para agrupar un mismo gasto que registras con nombres distintos.
 *
 * Registrar a veces en español y a veces en inglés partía una sola fuga en dos filas
 * ("Gasolina" y "Fuel" salían por separado, cada una con su proyección anual), lo que además
 * subestima el costo real de cada una. Se resuelven palabra por palabra sobre el nombre ya
 * normalizado, así que funciona tanto con "Fuel" como con "Fuel moto" — antes solo se
 * comparaba el nombre completo y bastaba una palabra extra para que no agrupara.
 */
const SINONIMOS_HORMIGA={
  fuel:'gasolina', combustible:'gasolina', tanqueada:'gasolina', tanqueo:'gasolina',
  groceries:'mercado', supermarket:'mercado', market:'mercado',
  lunch:'almuerzo', dinner:'cena', breakfast:'desayuno', food:'comida',
  parking:'parqueadero',
  coffee:'cafe',
  gym:'gimnasio',
  rent:'arriendo',
};

/** Nombre normalizado y con los alias ya resueltos — es la clave con la que se agrupa. */
function claveHormiga(nombre){
  return String(nombre).trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\s+/g,' ')
    .split(' ')
    .map(palabra=>SINONIMOS_HORMIGA[palabra]||palabra)
    .join(' ');
}

/**
 * Nombres que cada usuario marcó como el mismo gasto: {clave del otro nombre → nombre con el que
 * se muestran}. Solo afecta esta agrupación; los movimientos conservan su nombre.
 */
let aliasGastos={};
function cargarAliasGastos(mapa){ aliasGastos={...(mapa||{})}; }
function nombreUnido(nombre){
  const k=claveHormiga(nombre);
  return Object.prototype.hasOwnProperty.call(aliasGastos,k)?aliasGastos[k]:null;
}
const claveGasto=nombre=>claveHormiga(nombreUnido(nombre)??nombre);

/** El mapa que queda al unir el grupo `otro` con el grupo `destino` (lo que ya estaba unido a `otro` se mueve con él). */
function aliasTrasUnir(mapa,otro,destino){
  const nuevo={...mapa}, kOtro=claveHormiga(otro), kDestino=claveHormiga(destino);
  Object.keys(nuevo).forEach(k=>{ if(claveHormiga(nuevo[k])===kOtro)nuevo[k]=destino; });
  delete nuevo[kDestino];
  if(kOtro!==kDestino)nuevo[kOtro]=destino;
  return nuevo;
}

let _hormigas=[], _hormigaElegida=null;

/** Gastos que el usuario sacó de la lista porque para él no son una fuga (claves de grupo). */
let noHormiga=[];
function cargarNoHormiga(lista){ noHormiga=[...(lista||[])]; }

const HORMIGA_MESES_SIN_PAGAR=2; // más de esto sin pagarlo: ya no es un gasto que se te esté yendo
const HORMIGA_VENTANA=6;         // el ritmo se calcula con lo de estos últimos meses
const _numeroDeCiclo=c=>{ const [a,m]=c.split('-').map(Number); return a*12+m; };

async function guardarNoHormiga(nueva){
  if(modoDemo){ toastError('En el modo demo no se guardan cambios'); return false; }
  if(typeof exigirInternet==='function'&&!exigirInternet('cambiar la lista'))return false;
  try{
    const {error}=await sb.auth.updateUser({data:{no_hormiga:nueva}});
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('cuenta (no es hormiga)',e); toastError('No se guardó. Sigue como estaba.'); return false; }
  cargarNoHormiga(nueva);
  renderGastoHormiga();
  return true;
}
async function quitarHormiga(i){
  const g=_hormigas[i];
  if(!g)return;
  if(await guardarNoHormiga([...noHormiga,g.clave]))avisarGuardado(`✓ «${g.nombre}» ya no cuenta como gasto hormiga`);
}
async function volverHormiga(i){
  await guardarNoHormiga(noHormiga.filter((_,n)=>n!==i));
}

function abrirUnirGasto(i){
  _hormigaElegida=_hormigas[i];
  if(!_hormigaElegida)return;
  pintarUnirGasto();
  document.getElementById('unir-modal').style.display='flex';
}
function cerrarUnirGasto(){ document.getElementById('unir-modal').style.display='none'; }

function pintarUnirGasto(){
  const g=_hormigaElegida, miClave=claveGasto(g.nombre);
  const otros=new Map();
  entries.filter(esCandidatoHormiga).forEach(e=>{
    const clave=claveGasto(e.name);
    if(clave&&clave!==miClave&&!otros.has(clave))otros.set(clave,nombreUnido(e.name)??e.name);
  });
  g.otros=[...otros.values()].sort((a,b)=>a.localeCompare(b,'es'));
  g.unidos=Object.keys(aliasGastos).filter(k=>claveHormiga(aliasGastos[k])===miClave);
  document.getElementById('unir-titulo').textContent=`¿Qué es lo mismo que «${g.nombre}»?`;
  document.getElementById('unir-unidos').innerHTML=g.unidos.map((k,i)=>
    `<div class="ajuste-item"><span>${esc((entries.find(e=>claveHormiga(e.name)===k)||{}).name||k)}<small>Unido a este gasto</small></span><span class="ajuste-acciones"><button type="button" onclick="separarGasto(${i})">Separar</button></span></div>`).join('');
  document.getElementById('unir-lista').innerHTML=g.otros.map((n,i)=>
    `<div class="ajuste-item"><span>${esc(n)}</span><span class="ajuste-acciones"><button type="button" onclick="unirGasto(${i})">Unir</button></span></div>`).join('')
    ||'<p class="ajuste-nota">No hay más gastos para unir.</p>';
}

async function guardarAliasGastos(nuevo){
  if(modoDemo){ toastError('En el modo demo no se guardan cambios'); return false; }
  if(typeof exigirInternet==='function'&&!exigirInternet('unir gastos'))return false;
  try{
    const {error}=await sb.auth.updateUser({data:{alias_gastos:nuevo}});
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('cuenta (unir gastos)',e); toastError('No se guardó. Sigue como estaba.'); return false; }
  cargarAliasGastos(nuevo);
  renderGastoHormiga();
  return true;
}

async function unirGasto(i){
  const g=_hormigaElegida, otro=g&&g.otros[i];
  if(!otro)return;
  if(await guardarAliasGastos(aliasTrasUnir(aliasGastos,otro,g.nombre))){ cerrarUnirGasto(); avisarGuardado(`✓ «${otro}» ahora cuenta como «${g.nombre}»`); }
}
async function separarGasto(i){
  const clave=_hormigaElegida&&_hormigaElegida.unidos[i];
  if(!clave)return;
  const nuevo={...aliasGastos}; delete nuevo[clave];
  if(await guardarAliasGastos(nuevo)){ cerrarUnirGasto(); avisarGuardado('✓ Separado'); }
}

function esCandidatoHormiga(e){
  return esGastoReal(e)
    &&!CATS_EXCLUIDAS_HORMIGA.has(e.cat)
    &&!NOMBRES_EXCLUIDOS_HORMIGA.test(e.name)
    &&entryCOP(e)<=TOPE_HORMIGA_UNITARIO; // una compra grande nunca es hormiga, se repita o no
}

function renderGastoHormiga(){
  const el=document.getElementById('gasto-hormiga-list');
  if(!el)return;
  const gastos=entries.filter(esCandidatoHormiga);
  const grupos={};
  gastos.forEach(e=>{
    const clave=claveGasto(e.name);
    if(!clave)return;
    if(!grupos[clave])grupos[clave]={clave,meses:new Set(),total:0,compras:0,vecesPorNombre:{},vecesPorCat:{},ultimaFecha:e.date};
    const g=grupos[clave];
    g.meses.add(cicloDe(e.date)); // ciclo de pago, no mes de calendario
    (g.lista=g.lista||[]).push(e);
    // Cuando varios nombres se agrupan (ej. "Gasolina" y "Fuel"), la fila se rotula con el
    // que más veces usaste, no con el último: un nombre suelto no debería renombrar el grupo.
    // En empate gana el más reciente.
    g.unido=g.unido||nombreUnido(e.name);
    g.vecesPorNombre[e.name]=(g.vecesPorNombre[e.name]||0)+1;
    g.vecesPorCat[e.cat]=(g.vecesPorCat[e.cat]||0)+1;
    if(e.date>=g.ultimaFecha){ g.ultimaFecha=e.date; g.nombreReciente=e.name; g.catReciente=e.cat; }
  });
  /** El valor más usado; si hay empate, el del movimiento más reciente. */
  const masFrecuente=(conteo,recientePorDefecto)=>{
    let mejor=recientePorDefecto,max=0;
    for(const [valor,veces] of Object.entries(conteo)){
      if(veces>max||(veces===max&&valor===recientePorDefecto)){ max=veces; mejor=valor; }
    }
    return mejor;
  };

  const hoy=_numeroDeCiclo(cicloActual());
  const recurrentes=Object.values(grupos)
    .filter(g=>!noHormiga.includes(g.clave))
    .map(g=>{
      // Solo lo reciente: un gimnasio que dejaste de pagar no se proyecta a un año
      const recientes=g.lista.filter(e=>hoy-_numeroDeCiclo(cicloDe(e.date))<HORMIGA_VENTANA);
      const meses=new Set(recientes.map(e=>_numeroDeCiclo(cicloDe(e.date))));
      const ultimo=meses.size?Math.max(...meses):0;
      if(meses.size<2||hoy-ultimo>HORMIGA_MESES_SIN_PAGAR)return null;
      g.nombre=g.unido||masFrecuente(g.vecesPorNombre,g.nombreReciente);
      g.cat=masFrecuente(g.vecesPorCat,g.catReciente);
      const total=recientes.reduce((s,e)=>s+entryCOP(e),0);
      // Desde la primera compra hasta hoy, contando los meses sin compra. El mes en curso solo
      // cuenta si ya pagaste: el día 1 todavía no dice nada
      const hasta=ultimo===hoy?hoy:hoy-1;
      const promedioMensual=total/(hasta-Math.min(...meses)+1);
      return {...g,mesesCount:meses.size,compras:recientes.length,promedioMensual,anual:promedioMensual*12,
              promedioPorCompra:total/recientes.length};
    })
    .filter(Boolean)
    .sort((a,b)=>b.anual-a.anual)
    .slice(0,10);

  const ocultos=noHormiga.length
    ?`<div class="ajuste-nota">Marcados como «no es hormiga»:</div>`+noHormiga.map((k,i)=>
      `<div class="ajuste-item"><span>${esc((entries.find(e=>claveGasto(e.name)===k)||{}).name||k)}</span><span class="ajuste-acciones"><button type="button" onclick="volverHormiga(${i})">Volver a contar</button></span></div>`).join('')
    :'';

  if(recurrentes.length===0){
    el.innerHTML=`<div style="color:var(--text3);font-size:13px;padding:8px 0">Sin fugas detectadas. Se cuentan compras de menos de ${fmtCOP(TOPE_HORMIGA_UNITARIO)} que repites en 2 o más meses y que sigues pagando — el arriendo, la EPS o los aportes no cuentan, porque no son gastos que se te escapen.</div>`+ocultos;
    return;
  }

  _hormigas=recurrentes;
  el.innerHTML=recurrentes.map((g,i)=>{
    const c=col(g.cat);
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="min-width:0">
        <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(g.nombre)}</div>
        <div style="font-size:12px;color:var(--text3)"><span style="color:${c}">${scat(g.cat)}</span> · ${g.compras} compras de ~${fmtCOP(g.promedioPorCompra)} · ${g.mesesCount} meses · ~${fmtCOP(g.promedioMensual)}/mes</div>
        <button type="button" class="hormiga-unir" onclick="abrirUnirGasto(${i})">Unir con otro</button>
        <button type="button" class="hormiga-unir" onclick="quitarHormiga(${i})">No es hormiga</button>
      </div>
      <div style="text-align:right;flex-shrink:0;padding-left:10px">
        <div style="font-family:var(--mono);font-weight:700;font-size:13px">${fmtCOP(g.anual)}</div>
        <div style="font-size:12px;color:var(--text3);text-transform:uppercase">al año</div>
      </div>
    </div>`;
  }).join('')+ocultos;
}

function renderDebtProjection(){
  const el=document.getElementById('debt-projection');
  if(!el)return;
  const pagosDeuda=entries.filter(e=>e.cat==='Pago Deuda'&&e.txType!=='ingreso');
  const totalDeuda=calcularDeudaTotal();

  if(pagosDeuda.length===0||totalDeuda<=0){
    el.innerHTML=totalDeuda<=0
      ?'<strong style="color:var(--accent)">¡Deuda en cero!</strong> No hay pagos pendientes que proyectar.'
      :'Registra al menos un pago de deuda para calcular la proyección.';
    return;
  }
  const mesesConPago=new Set(pagosDeuda.map(e=>cicloDe(e.date))).size||1;
  const totalPagado=pagosDeuda.reduce((s,e)=>s+entryCOP(e),0);
  const promedioMensual=totalPagado/mesesConPago;
  const mesesRestantes=Math.ceil(totalDeuda/promedioMensual);
  const fechaProyectada=new Date();
  fechaProyectada.setMonth(fechaProyectada.getMonth()+mesesRestantes);
  const monthNames=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const fechaTexto=`${monthNames[fechaProyectada.getMonth()]} ${fechaProyectada.getFullYear()}`;

  el.innerHTML=`<strong>Proyección de pago:</strong> a tu ritmo promedio de ${fmtCOP(promedioMensual)}/mes, terminarías de pagar en <strong style="color:var(--accent)">~${mesesRestantes} mes(es) (${fechaTexto})</strong>.<br><span style="font-size:12px;color:var(--text3)">Basado en ${mesesConPago} mes(es) con pagos registrados. Si aumentas el pago mensual, esta fecha se acorta.</span>`;
}

function renderMonthComparison(){
  const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const byMonth={};
  // Ya no hay meses "archivados" — entries contiene todo el historial completo
  entries.filter(esGastoReal).forEach(e=>{
    const m=cicloDe(e.date);
    byMonth[m]=(byMonth[m]||0)+entryCOP(e);
  });
  const meses=Object.keys(byMonth).sort().slice(-6);
  const maxVal=Math.max(...meses.map(m=>byMonth[m]),1);
  const chart=document.getElementById('month-compare-chart');
  const legend=document.getElementById('month-compare-legend');
  if(meses.length===0){
    chart.innerHTML='<div style="color:var(--text3);font-size:13px;margin:auto">Sin datos suficientes aún</div>';
    legend.innerHTML='';
    return;
  }
  chart.innerHTML=meses.map((m,i)=>{
    const val=byMonth[m];
    const h=Math.max(6,Math.round(val/maxVal*120));
    const esMesActual=m===currentMonth;
    const color=esMesActual?'var(--accent)':'var(--brand)';
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
      <div style="font-size:12px;font-family:var(--mono);color:var(--text2)">${(val/1000000).toFixed(1)}M</div>
      <div style="width:100%;max-width:40px;height:${h}px;background:${color};border-radius:4px 4px 0 0;transition:height .5s"></div>
    </div>`;
  }).join('');
  legend.innerHTML=meses.map(m=>{
    const [y,mo]=m.split('-');
    return `<span>${monthNames[parseInt(mo)-1]}</span>`;
  }).join('');
}

function renderCategoryTrend(){
  const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const el=document.getElementById('category-trend-chart');
  if(!el)return;

  const gastosReales=entries.filter(esGastoReal);
  const todosLosMeses=[...new Set(gastosReales.map(e=>cicloDe(e.date)))].sort();
  const meses=todosLosMeses.slice(-6);
  if(meses.length===0){
    el.innerHTML='<div style="color:var(--text3);font-size:13px">Sin datos suficientes aún</div>';
    return;
  }

  // Total gastado por categoría dentro de esos 6 meses, para elegir cuáles mostrar
  const totalPorCategoria={};
  const porCategoriaYMes={};
  gastosReales.filter(e=>meses.includes(cicloDe(e.date))).forEach(e=>{
    const monto=entryCOP(e);
    totalPorCategoria[e.cat]=(totalPorCategoria[e.cat]||0)+monto;
    if(!porCategoriaYMes[e.cat])porCategoriaYMes[e.cat]={};
    const m=cicloDe(e.date);
    porCategoriaYMes[e.cat][m]=(porCategoriaYMes[e.cat][m]||0)+monto;
  });

  const topCategorias=Object.keys(totalPorCategoria).sort((a,b)=>totalPorCategoria[b]-totalPorCategoria[a]).slice(0,8);

  el.innerHTML=topCategorias.map(cat=>{
    const c=col(cat);
    const datosMes=porCategoriaYMes[cat];
    const maxDelPeriodo=Math.max(...meses.map(m=>datosMes[m]||0),1); // normalizado a su propio máximo, para ver el patrón aunque sea una categoría chica
    const barras=meses.map(m=>{
      const val=datosMes[m]||0;
      const h=Math.max(3,Math.round(val/maxDelPeriodo*36));
      const [y,mo]=m.split('-');
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px" title="${monthNames[parseInt(mo)-1]}: ${fmtCOP(val)}">
        <div style="width:100%;max-width:14px;height:${h}px;background:${c};border-radius:2px 2px 0 0;opacity:${val===0?'0.15':'1'}"></div>
      </div>`;
    }).join('');
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="width:110px;min-width:0;flex-shrink:0">
        <div style="font-size:12px;color:${c};line-height:1.25">${scat(cat)}</div>
        <div style="font-size:12px;color:var(--text3);font-family:var(--mono)">${fmtCOP(totalPorCategoria[cat])}</div>
      </div>
      <div style="flex:1;display:flex;align-items:flex-end;gap:3px;height:40px">${barras}</div>
    </div>`;
  }).join('');
}

function renderEmergencyGrowth(){
  const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const nuByMonth={};
  const fondo=cuentasDeEmergencia();
  const nombreFondo=fondo.map(k=>ACCOUNTS_META[k].label).join(' y ');
  const saldo=saldoEmergencia();
  entries.filter(e=>fondo.includes(e.acc)).forEach(e=>{
    const m=cicloDe(e.date);
    const signo=e.txType==='ingreso'?1:-1;
    nuByMonth[m]=(nuByMonth[m]||0)+(signo*e.amount);
  });
  const meses=Object.keys(nuByMonth).sort();
  const container=document.getElementById('emergency-growth');
  if(meses.length===0){
    container.innerHTML=`<div style="color:var(--text3);font-size:13px">Aún no hay movimientos registrados en ${esc(nombreFondo)} este período.</div>
      <div style="margin-top:10px"><strong>Saldo actual:</strong> ${fmtCOP(saldo)}</div>`;
    return;
  }
  const meta=CONFIG.metaEmergencia;
  const pct=meta?Math.min(100,Math.round(saldo/meta*100)):0;
  let html=meses.map(m=>{
    const [y,mo]=m.split('-');
    const val=nuByMonth[m];
    const signo=val>=0?'+':'';
    const color=val>=0?'var(--accent)':'var(--danger)';
    return `<div style="display:flex;justify-content:space-between"><span>${monthNames[parseInt(mo)-1]} ${y}</span><span style="color:${color};font-family:var(--mono)">${signo}${fmtCOP(val)}</span></div>`;
  }).join('');
  html+=`<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
    <div style="display:flex;justify-content:space-between;margin-bottom:6px"><strong>Saldo actual</strong><span style="font-family:var(--mono)">${fmtCOP(saldo)}</span></div>
    ${meta?`<div class="debt-track"><div class="debt-fill" style="width:${pct}%"></div></div>
    <div style="font-size:12px;color:var(--text3);margin-top:4px;text-align:right">${pct}% de la meta (${fmtCOP(meta)})</div>`:''}
  </div>`;
  container.innerHTML=html;
}


/**
 * Cuánto te cobran los bancos en el ciclo (intereses, cuota de manejo, comisiones, 4x1000),
 * comparado con el ciclo anterior y proyectado al año. No es deuda: es el costo de tenerla
 * y de usar tus cuentas, y suele ser plata que se puede recortar.
 */
function costosFinancierosDe(ciclo){
  const porSub={};
  entries.filter(e=>cicloDe(e.date)===ciclo&&esGastoReal(e)&&e.cat.startsWith('Costos financieros · '))
    .forEach(e=>{ porSub[e.cat]=(porSub[e.cat]||0)+entryCOP(e); });
  return {porSub,total:Object.values(porSub).reduce((s,v)=>s+v,0)};
}

function renderCostosFinancieros(){
  const el=document.getElementById('costos-financieros-body');
  if(!el)return;
  const actual=costosFinancierosDe(currentMonth);
  const anterior=costosFinancierosDe(restarCiclos(currentMonth,1));
  if(actual.total===0&&anterior.total===0){
    el.innerHTML='<div style="color:var(--text3);font-size:13px">Sin intereses, cuotas de manejo ni comisiones en este ciclo. </div>';
    return;
  }
  const diff=actual.total-anterior.total;
  const comparacion=anterior.total===0?'':
    `<span style="color:${diff>0?'var(--danger)':'var(--safe)'}">${diff>0?'▲':'▼'} ${fmtCOP(Math.abs(diff))} vs ciclo anterior</span>`;
  const filas=Object.entries(actual.porSub).sort((a,b)=>b[1]-a[1]).map(([cat,val])=>{
    const pct=Math.round(val/actual.total*100);
    return `<div class="cf-fila"><span class="legend-dot" style="background:${col(cat)}"></span><span class="cf-nombre">${esc(scat(cat))}</span>
      <div class="cf-barra"><div style="width:${pct}%;background:${col(cat)}"></div></div><span class="cf-valor">${fmtCOP(val)}</span></div>`;
  }).join('');
  const consejo=actual.porSub['Costos financieros · Cuota de manejo']
    ?'<div class="cf-consejo">La cuota de manejo suele poder exonerarse: pídelo al banco o cambia a una cuenta o tarjeta sin cuota.</div>'
    :actual.porSub['Costos financieros · Intereses']
    ?'<div class="cf-consejo">Los intereses desaparecen si pagas el total de la tarjeta antes de la fecha de corte.</div>':'';
  el.innerHTML=`<div class="cf-total"><span class="cf-total-valor">${fmtCOP(actual.total)}</span><span class="cf-total-sub">este ciclo · ≈ ${fmtCOP(actual.total*12)} al año</span></div>
    <div class="cf-comparacion">${comparacion}</div>${filas}${consejo}`;
}

/** Monto corto para etiquetas de gráficas: 1.521M, 984M, 2,5M, 850k. */
function fmtMillones(n){
  const a=Math.abs(n), s=n<0?'-':'';
  if(a>=100e6)return s+Math.round(a/1e6).toLocaleString('es-CO')+'M';
  if(a>=1e6)return s+(a/1e6).toLocaleString('es-CO',{maximumFractionDigits:1})+'M';
  if(a>=1e3)return s+Math.round(a/1e3)+'k';
  return s+Math.round(a);
}

// ─── Comparar ciclos (Presupuesto) ──────────────────────────────────────────
let compararN=3;
const _gruposComparacionAbiertos=new Set();

function clickCompararN(ev){
  const b=ev.target.closest('[data-v]');
  if(!b)return;
  compararN=Number(b.dataset.v);
  marcarChips('comparar-n',b.dataset.v);
  renderComparacionCiclos();
}

/**
 * Tabla categorías × ciclos con el gasto de cada una, agrupada por familia (Alimentación,
 * Vehículo, Costos financieros…). Las filas de grupo se abren para ver las subcategorías.
 * La última columna compara el último ciclo con el anterior.
 */
function datosComparacion(ciclos){
  const porCiclo=ciclos.map(c=>calcularResumenMes(c).bycat);
  const cats=[...new Set(porCiclo.flatMap(b=>Object.keys(b)))];
  const grupos={};
  cats.forEach(cat=>{
    const g=cat.includes(' · ')?cat.split(' · ')[0]:cat;
    (grupos[g]=grupos[g]||[]).push(cat);
  });
  const valores=cs=>ciclos.map((_,i)=>cs.reduce((s,c)=>s+(porCiclo[i][c]||0),0));
  const filas=Object.keys(grupos).map(g=>({grupo:g,cats:grupos[g].sort(),valores:valores(grupos[g])}))
    .sort((a,b)=>b.valores.reduce((s,v)=>s+v,0)-a.valores.reduce((s,v)=>s+v,0));
  return {filas,porCiclo,totales:valores(cats)};
}

/** Cambio del último ciclo frente al anterior (positivo = gastaste más). */
function cambioUltimoCiclo(valores){
  if(valores.length<2)return 0;
  return valores[valores.length-1]-valores[valores.length-2];
}
/** Mayor cambio (en valor absoluto) primero; a igualdad, el que más gastó este ciclo. */
function ordenarPorCambio(filas){
  return [...filas].sort((a,b)=>Math.abs(cambioUltimoCiclo(b.valores))-Math.abs(cambioUltimoCiclo(a.valores))||b.valores[b.valores.length-1]-a.valores[a.valores.length-1]);
}
/** ¿Hay con qué comparar? Sin gastos en el ciclo anterior, todo parecería una subida. */
function hayCicloAnterior(totales){ return totales.length>1&&totales[totales.length-2]>0; }


const MESES_CICLO=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

/** Gasto total por ciclo: una barra por ciclo, la del seleccionado resaltada. Los ciclos sin datos lo dicen. */
function graficaCiclos(ciclos,totales){
  const max=Math.max(...totales,1), n=ciclos.length;
  return `<div class="gc" role="img" aria-label="${ciclos.map((c,i)=>`${etiquetaCiclo(c)}: ${totales[i]?fmtCOP(totales[i]):'sin gastos'}`).join('. ')}">${ciclos.map((c,i)=>{
    const ult=i===n-1, v=totales[i];
    // Con 12 ciclos no caben todas las cifras: se rotulan el actual y el más alto
    const rotulo=v&&(n<=6||ult||(v===max&&i<n-3))?fmtMillones(v):'';
    return `<div class="gc-col${ult?' ult':''}" title="${etiquetaCiclo(c)} · ${v?fmtCOP(v):'sin gastos'}"><span class="gc-val">${rotulo}</span><span class="gc-zona"><i style="height:${v?Math.max(3,Math.round(v/max*100)):0}%"></i></span><span class="gc-mes">${MESES_CICLO[Number(c.split('-')[1])-1]}</span></div>`;
  }).join('')}</div>`;
}

/** La gráfica en una frase. */
function fraseComparacion(ciclos,totales){
  const ult=totales[totales.length-1], enCurso=ciclos[ciclos.length-1]===cicloActual();
  if(!hayCicloAnterior(totales))return 'No hay gastos en el ciclo anterior para comparar.';
  const d=cambioUltimoCiclo(totales);
  if(Math.abs(d)<1)return 'Gastaste lo mismo que en el ciclo anterior.';
  return enCurso?`Llevas ${fmtCOP(ult)}: ${fmtCOP(Math.abs(d))} ${d>0?'más':'menos'} que en todo el ciclo anterior.`
    :`Gastaste ${fmtCOP(Math.abs(d))} ${d>0?'más':'menos'} que en el ciclo anterior.`;
}

/** Una fila por categoría: gasto de este ciclo, barra para comparar entre categorías y cambio frente al anterior. */
function renderComparacionFilas(ciclos,filas,porCiclo,totales){
  const cont=document.getElementById('comparar-filas');
  if(!cont)return;
  document.getElementById('comparar-grafica').innerHTML=graficaCiclos(ciclos,totales)+`<p class="gc-frase">${fraseComparacion(ciclos,totales)}</p>`;
  const comparable=hayCicloAnterior(totales);
  document.getElementById('comparar-nota').style.display=comparable?'':'none';
  const cambio=v=>{
    if(!comparable)return '';
    const d=cambioUltimoCiclo(v);
    if(Math.abs(d)<1)return '<span class="cmp-delta igual">igual</span>';
    if(!v[v.length-2])return '<span class="cmp-delta igual">nuevo</span>';
    return `<span class="cmp-delta ${d>0?'sube':'baja'}">${d>0?'▲':'▼'} ${fmtMillones(Math.abs(d))}</span>`;
  };
  const max=Math.max(...filas.map(f=>f.valores[f.valores.length-1]),1);
  const filaHTML=(nombre,icono,valores,grupo,sub)=>{
    const v=valores[valores.length-1], tag=grupo?'button type="button"':'div';
    return `<${tag} class="cmp-fila${sub?' sub':''}"${grupo?` data-grupo="${esc(grupo)}"`:''}>
      <span class="cmp-nombre">${icono}${nombre}</span><strong>${fmtCOP(v)}</strong>
      <span class="cmp-barra"><i style="width:${v?Math.max(1.5,v/max*100):0}%"></i></span>${cambio(valores)}</${grupo?'button':'div'}>`;
  };
  const orden=comparable?ordenarPorCambio(filas):[...filas].sort((a,b)=>b.valores[b.valores.length-1]-a.valores[a.valores.length-1]);
  cont.innerHTML=orden.filter(f=>f.valores[f.valores.length-1]||(comparable&&f.valores[f.valores.length-2])).map(f=>{
    const tieneSubs=f.cats.length>1||f.cats[0]!==f.grupo;
    const abierto=_gruposComparacionAbiertos.has(f.grupo);
    const fila=filaHTML(esc(f.grupo)+(tieneSubs?` <span class="cmp-flecha">${abierto?'▴':'▾'}</span>`:''),iconoCategoria(f.grupo,'#fff'),f.valores,tieneSubs?f.grupo:'',false);
    if(!tieneSubs||!abierto)return fila;
    return fila+f.cats.map(cat=>filaHTML(esc(scat(cat)),'',porCiclo.map(b=>b[cat]||0),'',true)).join('');
  }).join('');
}

function renderComparacionCiclos(){
  const el=document.getElementById('comparar-tabla');
  if(!el||!currentMonth)return;
  const ciclos=[];
  for(let i=compararN-1;i>=0;i--)ciclos.push(restarCiclos(currentMonth,i));
  const {filas,porCiclo,totales}=datosComparacion(ciclos);
  if(!filas.length){ el.innerHTML=''; const g=document.getElementById('comparar-grafica'); if(g)g.innerHTML=''; const c=document.getElementById('comparar-filas'); if(c)c.innerHTML='<div class="empty">Sin gastos en estos ciclos</div>'; return; }
  renderComparacionFilas(ciclos,filas,porCiclo,totales);
  const meses=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const cab=c=>{ const [y,m]=c.split('-'); return `${meses[m-1]} ${y.slice(2)}`; };
  const celda=v=>v?`<td>${fmtCOP(v)}</td>`:'<td class="cero">—</td>';
  const delta=vals=>{
    const ult=vals[vals.length-1], ant=vals[vals.length-2];
    if(!hayCicloAnterior(totales)||(!ult&&!ant))return '<td class="cero">—</td>';
    const d=ult-ant;
    if(Math.abs(d)<1)return '<td class="cero">=</td>';
    return `<td class="${d>0?'sube':'baja'}">${d>0?'▲':'▼'} ${fmtMillones(Math.abs(d))}</td>`;
  };
  const filasHTML=filas.map(f=>{
    const tieneSubs=f.cats.length>1||f.cats[0]!==f.grupo;
    const abierto=_gruposComparacionAbiertos.has(f.grupo);
    const emoji=EMOJI_GRUPO[f.grupo]?iconoCategoria(f.grupo,'#fff'):'';
    const fila=`<tr class="${tieneSubs?'grupo'+(abierto?' abierto':''):''}" ${tieneSubs?`data-grupo="${esc(f.grupo)}"`:''}>
      <td title="${esc(f.grupo)}">${emoji}${esc(f.grupo)}</td>${f.valores.map(celda).join('')}${delta(f.valores)}</tr>`;
    if(!tieneSubs||!abierto)return fila;
    return fila+f.cats.map(cat=>{
      const vals=porCiclo.map(b=>b[cat]||0);
      return `<tr class="sub"><td title="${esc(cat)}">${esc(scat(cat))}</td>${vals.map(celda).join('')}${delta(vals)}</tr>`;
    }).join('');
  }).join('');
  el.innerHTML=`<table class="comparar-tabla">
    <thead><tr><th>Categoría</th>${ciclos.map(c=>`<th title="${etiquetaCiclo(c)}">${cab(c)}</th>`).join('')}<th>vs ant.</th></tr></thead>
    <tbody>${filasHTML}<tr class="total"><td>Total</td>${totales.map(celda).join('')}${delta(totales)}</tr></tbody>
  </table>`;
  // Scroll al final: lo más útil es ver los ciclos más recientes
  el.scrollLeft=el.scrollWidth;
  const nota=document.getElementById('comparar-hint');
  if(nota)nota.style.display=el.scrollWidth>el.clientWidth+2?'block':'none';
}

document.getElementById('comparar-filas')?.addEventListener('click',ev=>{
  const fila=ev.target.closest('[data-grupo]');
  if(!fila)return;
  const g=fila.dataset.grupo;
  _gruposComparacionAbiertos.has(g)?_gruposComparacionAbiertos.delete(g):_gruposComparacionAbiertos.add(g);
  renderComparacionCiclos();
});
// La tabla vive dentro de "Ver tabla": al abrirla se lleva al ciclo más reciente
document.getElementById('comparar-details')?.addEventListener('toggle',ev=>{
  const t=document.getElementById('comparar-tabla');
  if(ev.target.open&&t){ t.scrollLeft=t.scrollWidth; const n=document.getElementById('comparar-hint'); if(n)n.style.display=t.scrollWidth>t.clientWidth+2?'block':'none'; }
});
document.getElementById('comparar-tabla')?.addEventListener('click',ev=>{
  const tr=ev.target.closest('tr[data-grupo]');
  if(!tr)return;
  const g=tr.dataset.grupo;
  _gruposComparacionAbiertos.has(g)?_gruposComparacionAbiertos.delete(g):_gruposComparacionAbiertos.add(g);
  const x=document.getElementById('comparar-tabla').scrollLeft;
  renderComparacionCiclos();
  document.getElementById('comparar-tabla').scrollLeft=x;
});
