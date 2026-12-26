// ─── En qué se te va la plata ───────────────────────────────────────────────
// El gasto del ciclo por familia, de mayor a menor. Sale del mismo `bycat` que «Gastado», así que suma igual.

// Color por puesto en el ciclo: las que más gastan llevan color (--serie-1…8) y el resto va en gris.
const FILAS_A_LA_VISTA=8;
const colorDePuesto=i=>i<FILAS_A_LA_VISTA?`var(--serie-${i+1})`:'var(--serie-resto)';
let _verDemas=false;
let _filasGasto=[];

/** {categoría: monto} → [{nombre, cats, total}] agrupado por familia («Vehículo · Taller» va con «Vehículo»). */
function gastoPorFamilia(bycat){
  const mapa=new Map();
  Object.entries(bycat).forEach(([cat,v])=>{
    if(!(v>0))return;
    const nombre=cat.split(' · ')[0];
    const f=mapa.get(nombre)||{nombre,cats:[],total:0};
    f.cats.push(cat); f.total+=v; mapa.set(nombre,f);
  });
  return [...mapa.values()].sort((a,b)=>b.total-a.total);
}
/** Cuántas filas, desde la mayor, hacen falta para llegar a la mitad del total. */
function filasHastaLaMitad(filas,total){
  let suma=0;
  for(let i=0;i<filas.length;i++){ suma+=filas[i].total; if(suma*2>=total)return i+1; }
  return filas.length;
}
function porcentajeDe(v,total){ const p=v/total*100; return p>0&&p<1?'<1%':Math.round(p)+'%'; }

function pintarEnQueSeVa(bycat){
  const el=document.getElementById('gasto-familias');
  if(!el)return;
  _filasGasto=gastoPorFamilia(bycat);
  const total=_filasGasto.reduce((s,f)=>s+f.total,0);
  if(!total){ el.innerHTML='<p class="ajuste-nota">Aún no registras gastos en este ciclo.</p>'; return; }
  const fila=(f,i)=>`<button type="button" class="gf-fila" data-fila="${i}" aria-label="${esc(f.nombre)}: ${fmtCOP(f.total)}, ver movimientos">
    <span class="gf-linea"><span class="gf-nombre"><span class="gf-punto" style="background:${colorDePuesto(i)}"></span>${iconoCategoria(f.nombre,'#fff')}${esc(f.nombre)}</span><strong>${fmtCOP(f.total)}</strong><span class="gf-pct">${porcentajeDe(f.total,total)}</span></span></button>`;
  const n=filasHastaLaMitad(_filasGasto,total);
  const frase=_filasGasto.length<3?'':n===1?`${esc(_filasGasto[0].nombre)} es la mitad o más de tu gasto.`:`${n} categorías son la mitad de tu gasto.`;
  // Una sola fila sobrante no se pliega: ocuparía lo mismo que el botón
  const corte=_filasGasto.length>FILAS_A_LA_VISTA+1?FILAS_A_LA_VISTA:_filasGasto.length;
  const resto=_filasGasto.slice(corte);
  const otro=_filasGasto.find(f=>f.nombre==='Otro');
  // La barra es el total: un tramo por cada categoría con color y uno solo, gris, para las demás
  const sumaResto=resto.reduce((s,f)=>s+f.total,0);
  const tramo=(i,v,nombre)=>`<span data-${i<0?'demas':`fila="${i}"`} style="flex:${v} 1 0;background:${i<0?'var(--serie-resto)':colorDePuesto(i)}" title="${esc(nombre)} · ${porcentajeDe(v,total)}"></span>`;
  const barra=`<div class="gf-total" aria-hidden="true">${_filasGasto.slice(0,corte).map((f,i)=>tramo(i,f.total,f.nombre)).join('')}${sumaResto?tramo(-1,sumaResto,'Las demás'):''}</div>`;
  el.innerHTML=`<div class="gf-suma">${fmtCOP(total)}</div>`+(frase?`<p class="gf-frase">${frase}</p>`:'')+barra
    +_filasGasto.slice(0,_verDemas?_filasGasto.length:corte).map(fila).join('')
    +(resto.length?`<button type="button" class="gf-demas" data-demas aria-expanded="${_verDemas}">${_verDemas?'Ver menos':`Las demás (${resto.length}) · ${fmtCOP(sumaResto)}`}</button>`:'')
    +(otro&&otro.total>=total*0.1?`<button type="button" class="gf-aviso" data-fila="${_filasGasto.indexOf(otro)}">${porcentajeDe(otro.total,total)} está en «Otro». Revísalo y ponle categoría ›</button>`:'');
}

/** Los movimientos de una fila, en Movimientos y con el filtro puesto. */
function verGastosDe(i){
  const f=_filasGasto[i];
  if(!f)return;
  filterAccounts=[]; filterType='gasto'; filterCategories=[...f.cats]; filterSospechosos=false; filterRange='ciclo'; filterAllMonths=false;
  switchTab('movimientos',[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Movimientos')));
  actualizarBotonTodosLosMeses();
  updateFilterBalanceBanner();
  actualizarBotonLimpiarFiltros();
  render();
  document.querySelector('#tab-movimientos .entries-wrap')?.scrollIntoView({block:'start'});
}
document.getElementById('gasto-familias')?.addEventListener('click',ev=>{
  const f=ev.target.closest('[data-fila]');
  if(f)return verGastosDe(Number(f.dataset.fila));
  if(ev.target.closest('[data-demas]')){ _verDemas=!_verDemas; pintarEnQueSeVa(calcularResumenMes(currentMonth).bycat); }
});
