// ─── Inversiones (solo lectura) ─────────────────────────────────────────────
// Muestra lo que dicen tus reportes de inversiones (tabla portfolio_history, de la otra app que
// comparte la base). Solo cifras: no escribe nada, no recomienda nada. Suman al patrimonio, no al Libre real.

let inversiones=null; // último reporte {total en USD, fecha}; null si no hay
function fmtFechaCorta(f){ return new Intl.DateTimeFormat('es-CO',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}).format(new Date(f+'T00:00:00Z')); }

/** Número de un campo del reporte, o null si no viene (los reportes viejos pueden no traerlo). */
function numeroDeReporte(v){
  if(v===null||v===undefined||v==='')return null;
  const n=Number(v);
  return Number.isFinite(n)?n:null;
}

/**
 * De las filas de reportes a lo que se muestra: el último, repartido en partes, y los últimos
 * `cuantos` meses con el cambio de ganancia frente al reporte mensual anterior. null si no hay nada.
 */
function resumenInversiones(filas,cuantos=6){
  const reportes=(filas||[]).map(f=>{
    const s=f&&f.portfolio_snapshot;
    if(!s||!f.report_date)return null;
    const partes=[['Cripto',numeroDeReporte(s.totalCrypto)],['Acciones y ETF',numeroDeReporte(s.totalStocks)],['Efectivo',numeroDeReporte(s.cash)]];
    if(partes[0][1]===null&&partes[1][1]===null)return null;
    const valor=partes.reduce((t,[,v])=>t+(v||0),0);
    return {fecha:f.report_date,valor,partes,costo:numeroDeReporte(s.costBase),ganancia:numeroDeReporte(s.pnl)};
  }).filter(Boolean).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  if(!reportes.length)return null;

  const porMes=new Map(reportes.map(r=>[r.fecha.slice(0,7),r])); // queda el último de cada mes
  const meses=[];
  let [y,m]=reportes[0].fecha.split('-').map(Number), anterior=null;
  const fin=reportes[reportes.length-1].fecha.slice(0,7);
  for(;;){
    const mes=`${y}-${String(m).padStart(2,'0')}`, r=porMes.get(mes);
    meses.push(r?{mes,valor:r.valor,cambio:anterior&&anterior.ganancia!==null&&r.ganancia!==null?r.ganancia-anterior.ganancia:null}:{mes,valor:null,cambio:null});
    if(r)anterior=r;
    if(mes>=fin)break;
    m++; if(m>12){ m=1; y++; }
  }
  const ultimo=reportes[reportes.length-1];
  const partes=ultimo.partes.filter(([,v])=>v>0).map(([nombre,v])=>({nombre,valor:v,pct:Math.round(v/ultimo.valor*100)}));
  return {fecha:ultimo.fecha,total:ultimo.valor,costo:ultimo.costo,ganancia:ultimo.ganancia,partes,meses:meses.slice(-cuantos).reverse()};
}

function htmlInversiones(r){
  const mes=c=>{ const t=new Intl.DateTimeFormat('es-CO',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(c+'-01T00:00:00Z')); return t.charAt(0).toUpperCase()+t.slice(1); };
  const conSigno=n=>`<span class="${n<0?'inv-pierde':'inv-gana'}">${n<0?'−':'+'}${fmtUSD(Math.abs(n))}</span>`;
  const fila=(a,b,clase='')=>`<div class="inv-fila ${clase}"><span>${a}</span><span>${b}</span></div>`;
  return `<div class="inv-nota">Reporte del ${fmtFechaCorta(r.fecha)} · ≈ ${fmtCOP(r.total*accounts.trm)}</div>`
    +(r.costo!==null?fila('Costo de lo invertido',fmtUSD(r.costo)):'')
    +(r.ganancia!==null?fila(r.ganancia<0?'Pérdida':'Ganancia',conSigno(r.ganancia)):'')
    +r.partes.map((p,i)=>fila(p.nombre,`${fmtUSD(p.valor)} · ${p.pct} %`,i?'':'inv-corte')).join('')
    +`<div class="inv-nota inv-corte">Mes a mes: cuánto ganó o perdió</div>`
    +r.meses.map(m=>fila(mes(m.mes),m.valor===null?'<span class="inv-nota">sin reporte</span>':m.cambio===null?'—':conSigno(m.cambio))).join('');
}

/** Carga aparte de lo demás: si falla o no hay reportes, la sección simplemente no aparece. */
async function cargarInversiones(){
  const card=document.getElementById('inversiones-card');
  if(!card)return;
  card.hidden=true; // al cambiar de usuario no puede quedar lo del anterior
  if(inversiones){ inversiones=null; pintarPatrimonio(); }
  if(modoDemo||!currentUserId)return;
  const usuario=currentUserId;
  try{
    const {data,error}=await sb.from('portfolio_history').select('report_date,portfolio_snapshot')
      .eq('user_id',usuario).order('report_date',{ascending:false}).limit(100);
    if(error)throw error;
    const r=resumenInversiones(data);
    if(!r||usuario!==currentUserId)return;
    document.getElementById('total-inversiones').textContent=fmtUSD(r.total);
    document.getElementById('inversiones-detalle').innerHTML=htmlInversiones(r);
    card.hidden=false;
    inversiones={total:r.total,fecha:r.fecha};
    pintarPatrimonio();
  }catch(e){ console.warn('Inversiones no disponibles:',e&&e.message); }
}
