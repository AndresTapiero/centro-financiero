// ─── Bienes ─────────────────────────────────────────────────────────────────
// Cosas que tienes y valen plata (vehículo, muebles, equipos). Son activos: suman al patrimonio,
// no al Libre real. La lista es corta y vive en tu perfil (user_metadata), sin tabla aparte.

const BIENES_MAXIMO=30; // el perfil viaja en cada petición: la lista tiene que ser pequeña
let bienes=[];

/** Solo entradas con nombre y valor válidos; lo demás se descarta. */
function sanearBienes(lista){
  return (Array.isArray(lista)?lista:[]).map(b=>({id:String(b&&b.id||''),nombre:String(b&&b.nombre||'').trim().slice(0,40),valor:Math.round(Number(b&&b.valor))}))
    .filter(b=>b.id&&b.nombre&&b.valor>0).slice(0,BIENES_MAXIMO);
}
function sumarBienes(lista){ return lista.reduce((s,b)=>s+b.valor,0); }
function cargarBienes(lista){ bienes=sanearBienes(lista); pintarBienes(); }

function pintarBienes(){
  const cont=document.getElementById('bienes-lista');
  if(!cont)return;
  cont.innerHTML=bienes.map(b=>`<button type="button" class="bien-fila" data-bien="${esc(b.id)}"><span>${esc(b.nombre)}</span><span>${fmtCOP(b.valor)}</span></button>`).join('');
}

let _bienId=null;
function abrirBien(id){
  const b=bienes.find(x=>x.id===id);
  _bienId=b?b.id:null;
  document.getElementById('bien-titulo').textContent=b?'Editar bien':'Agregar un bien';
  document.getElementById('bien-nombre').value=b?b.nombre:'';
  document.getElementById('bien-valor').value=b?b.valor.toLocaleString('es-CO'):'';
  document.getElementById('bien-borrar').hidden=!b;
  document.getElementById('bien-modal').style.display='flex';
  document.body.style.overflow='hidden';
  setTimeout(()=>document.getElementById('bien-nombre').focus(),80);
}
function cerrarBien(){
  document.getElementById('bien-modal').style.display='none';
  document.body.style.overflow='';
}

/** Aplica el cambio sobre la lista que hay AHORA en la cuenta, para no pisar lo hecho en otro equipo. */
async function guardarBienes(cambio){
  if(modoDemo){ toastError('En el modo demo no se guardan cambios'); return false; }
  if(typeof exigirInternet==='function'&&!exigirInternet('guardar tus bienes'))return false;
  try{
    const {data,error:e1}=await sb.auth.getUser();
    if(e1)throw e1;
    const actuales=sanearBienes(data&&data.user&&data.user.user_metadata&&data.user.user_metadata.bienes);
    const nueva=cambio(actuales);
    if(nueva.length>BIENES_MAXIMO){ toastError(`Puedes tener hasta ${BIENES_MAXIMO} bienes`); return false; }
    const {error}=await sb.auth.updateUser({data:{bienes:nueva}});
    if(error)throw error;
    cargarBienes(nueva);
  }catch(e){ registrarErrorDiagnostico('cuenta (bienes)',e); toastError('No se guardó. Inténtalo otra vez.'); return false; }
  pintarPatrimonio();
  return true;
}

async function confirmarBien(){
  const campo=document.getElementById('bien-nombre'), monto=document.getElementById('bien-valor');
  const nombre=campo.value.trim().slice(0,40), valor=Math.round(parseMontoFormateado(monto.value));
  if(!nombre){ toastError('Escribe qué es'); marcarInvalido(campo); return; }
  if(!(valor>0)){ toastError('Escribe cuánto vale hoy'); marcarInvalido(monto); return; }
  const id=_bienId||'b'+Date.now().toString(36);
  const nuevo={id,nombre,valor};
  if(await guardarBienes(l=>l.some(b=>b.id===id)?l.map(b=>b.id===id?nuevo:b):[...l,nuevo])){ cerrarBien(); avisarGuardado('✓ Guardado en tu patrimonio'); }
}
async function borrarBien(){
  const b=bienes.find(x=>x.id===_bienId);
  if(!b)return;
  cerrarBien();
  if(!await customConfirm(`¿Quitar «${b.nombre}» de tus bienes?`,{textoSi:'Sí, quitar'}))return;
  if(await guardarBienes(l=>l.filter(x=>x.id!==b.id)))avisarGuardado('✓ Quitado');
}
document.getElementById('bienes-lista')?.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-bien]'); if(b)abrirBien(b.dataset.bien);
});
