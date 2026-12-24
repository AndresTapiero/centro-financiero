// selectores.js — hoja para elegir en una lista (cuenta, moneda, ciclo…) en vez del menú del sistema.
// El <select> sigue siendo el dueño del valor: la hoja solo lo cambia y dispara 'change', así que el resto
// del código no se entera. Si este archivo no carga, queda el selector del navegador.
// Con teclado o lector de pantalla se sigue usando el selector nativo.

let _selActivo=null;

/** Las opciones de un <select> en filas, con el título de su grupo cuando cambia. */
function filasDeSelect(sel){
  let grupo=null;
  return [...sel.options].filter(o=>!o.hidden&&!o.disabled).map(o=>{
    const g=o.parentElement&&o.parentElement.tagName==='OPTGROUP'?o.parentElement.label:'';
    const fila={valor:o.value,texto:o.textContent.trim(),titulo:g!==grupo?g:'',activa:o.value===sel.value};
    grupo=g;
    return fila;
  });
}

/** Avatar y saldo de una cuenta; null si la opción no es una cuenta. */
function datosCuentaOpcion(slug){
  const meta=typeof ACCOUNTS_META!=='undefined'&&ACCOUNTS_META[slug];
  if(!meta)return null;
  const tarjeta=document.getElementById('acc-'+slug)?.closest('.acc-card');
  const color=tarjeta?.querySelector('.avatar-square')?.style.background||'#2563EB';
  const saldo=Number(accounts[slug])||0;
  const cifra=meta.currency==='USD'?fmtUSD(saldo):fmtCOP(saldo);
  return {color,letra:(meta.label||'?').trim().charAt(0).toUpperCase(),detalle:meta.type==='credito'?`Debes ${cifra}`:cifra};
}

function tituloDeSelect(sel){
  const lbl=sel.labels&&sel.labels[0];
  return (lbl&&lbl.textContent.trim())||sel.getAttribute('aria-label')||'Elige una opción';
}

function abrirHojaSelect(sel){
  if(sel.disabled||!sel.options.length)return;
  _selActivo=sel;
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur(); // esconde el teclado del celular
  document.getElementById('sel-sheet-titulo').textContent=tituloDeSelect(sel);
  const lista=document.getElementById('sel-sheet-lista');
  lista.innerHTML=filasDeSelect(sel).map((f,i)=>{
    const c=datosCuentaOpcion(f.valor);
    return `${f.titulo?`<div class="sel-grupo">${esc(f.titulo)}</div>`:''}<button type="button" class="sel-fila${f.activa?' activa':''}" data-valor="${esc(f.valor)}" aria-pressed="${f.activa}">
      ${c?`<span class="avatar-square" style="background:${c.color}">${esc(c.letra)}</span>`:''}
      <span class="sel-texto">${esc(f.texto)}${c?`<small>${c.detalle}</small>`:''}</span>
      <svg class="sel-chulo" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`;
  }).join('');
  document.getElementById('sel-sheet').style.display='flex';
  const activa=lista.querySelector('.activa');
  if(activa){ activa.scrollIntoView({block:'center'}); activa.focus({preventScroll:true}); }
}

function cerrarHojaSelect(){
  document.getElementById('sel-sheet').style.display='none';
  _selActivo=null;
}

function elegirEnHoja(valor){
  const sel=_selActivo;
  cerrarHojaSelect();
  if(!sel||sel.value===valor)return;
  sel.value=valor;
  sel.dispatchEvent(new Event('input',{bubbles:true}));
  sel.dispatchEvent(new Event('change',{bubbles:true}));
}

(function iniciarSelectores(){
  if(!document.getElementById('sel-sheet'))return;
  // Con esta clase el CSS le quita el toque al <select>: el clic llega al elemento que lo contiene
  document.documentElement.classList.add('con-hoja');
  document.addEventListener('click',ev=>{
    const fila=ev.target.closest&&ev.target.closest('#sel-sheet .sel-fila');
    if(fila){ elegirEnHoja(fila.dataset.valor); return; }
    if(!ev.target.querySelectorAll||!(ev.clientX||ev.clientY))return;
    const sel=[...ev.target.querySelectorAll('select.inp')].find(s=>{
      const r=s.getBoundingClientRect();
      return r.width&&ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom;
    });
    if(!sel)return;
    ev.preventDefault(); ev.stopPropagation();
    abrirHojaSelect(sel);
  },true);
})();
