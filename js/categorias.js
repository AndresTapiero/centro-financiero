// ─── Categorías que usas ────────────────────────────────────────────────────
// Cada quien esconde las que no le sirven (sin vehículo, sin equipo de cámara…). Solo cambia lo que
// se ofrece al registrar: los movimientos que ya existen conservan su categoría y siguen contando.
// La lista de escondidas vive en el perfil (user_metadata), sin tabla aparte.

// Siempre a la vista: la app las usa o son el cajón de lo que no encaja en otra
const CATEGORIAS_FIJAS=new Set(['Otro','Pago Deuda','Ingreso · Otro','TAM']);
let categoriasOcultas=new Set();

function cargarCategoriasOcultas(lista){
  categoriasOcultas=new Set((Array.isArray(lista)?lista:[]).filter(c=>typeof c==='string'&&!CATEGORIAS_FIJAS.has(c)));
}
function categoriaOculta(cat){ return !(typeof modoDemo!=='undefined'&&modoDemo)&&categoriasOcultas.has(cat); }

/** Quita de un <select> las escondidas, menos la que ya tiene puesta el movimiento que se edita. */
function quitarCategoriasOcultas(sel,actual){
  [...sel.querySelectorAll('option')].forEach(o=>{ if(o.value!==actual&&categoriaOculta(o.value))o.remove(); });
  [...sel.querySelectorAll('optgroup')].forEach(g=>{ if(!g.querySelector('option'))g.remove(); });
}

// ─── Elegir cuáles ves (Mis ajustes) ────────────────────────────────────────
let _ocultasEnEdicion=new Set();

function pintarAjusteCategorias(){
  const grupos=[...document.getElementById('inp-cat').querySelectorAll('optgroup')].filter(g=>!g.id);
  document.getElementById('ajuste-categorias').innerHTML=grupos.map((g,i)=>{
    const cats=[...g.querySelectorAll('option')].map(o=>o.value).filter(v=>!CATEGORIAS_FIJAS.has(v));
    if(!cats.length)return '';
    const nombre=g.label.replace(/^[^\p{L}\p{N}]+/u,'').trim();
    const todasOcultas=cats.every(c=>_ocultasEnEdicion.has(c));
    return `<div class="cat-ajuste" data-grupo="${i}"><div class="cat-ajuste-cabeza"><span>${esc(nombre)}</span><button type="button" data-todo>${todasOcultas?'Mostrar todas':'Ocultar todas'}</button></div>`
      +`<div class="cp-chips">${cats.map(c=>`<button type="button" class="cp-chip${_ocultasEnEdicion.has(c)?' oculta':' activo'}" data-cat="${esc(c)}" aria-pressed="${!_ocultasEnEdicion.has(c)}">${esc(scat(c))}${_ocultasEnEdicion.has(c)?'':'<span class="cp-check">✓</span>'}</button>`).join('')}</div></div>`;
  }).join('');
}
function abrirAjusteCategorias(){ _ocultasEnEdicion=new Set(categoriasOcultas); pintarAjusteCategorias(); }

document.getElementById('ajuste-categorias')?.addEventListener('click',ev=>{
  const chip=ev.target.closest('[data-cat]'), todo=ev.target.closest('[data-todo]');
  if(chip){
    const c=chip.dataset.cat;
    _ocultasEnEdicion.has(c)?_ocultasEnEdicion.delete(c):_ocultasEnEdicion.add(c);
  }else if(todo){
    const cats=[...todo.closest('.cat-ajuste').querySelectorAll('[data-cat]')].map(b=>b.dataset.cat);
    const mostrar=cats.every(c=>_ocultasEnEdicion.has(c));
    cats.forEach(c=>mostrar?_ocultasEnEdicion.delete(c):_ocultasEnEdicion.add(c));
  }else return;
  pintarAjusteCategorias();
});

async function guardarCategorias(){
  if(!_listoParaAjustar())return;
  const lista=[..._ocultasEnEdicion];
  try{
    const {error}=await sb.auth.updateUser({data:{cats_ocultas:lista}});
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('cuenta (categorías)',e); toastError('No se guardaron las categorías'); return; }
  cargarCategoriasOcultas(lista);
  avisarGuardado('✓ Categorías guardadas');
}
