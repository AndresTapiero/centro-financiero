// ─── Tarjetas de crédito ────────────────────────────────────────────────────
// Crear una tarjeta y editar su cupo y día de pago. El saldo de una tarjeta es lo que se debe.

/** Cupo y día de pago escritos en un formulario; los dos son opcionales. Devuelve null (y avisa) si algo está mal. */
function leerDatosTarjeta(prefijo){
  const campoCupo=document.getElementById(prefijo+'-cupo'), campoDia=document.getElementById(prefijo+'-dia');
  const cupo=campoCupo.value.trim()?redondear3(parseMontoFormateado(campoCupo.value)):null;
  const dia=campoDia.value.trim()?Number(campoDia.value):null;
  if(cupo!==null&&!(cupo>0)){ toastError('El cupo debe ser mayor a 0'); marcarInvalido(campoCupo); return null; }
  if(dia!==null&&!(Number.isInteger(dia)&&dia>=1&&dia<=31)){ toastError('El día de pago va de 1 a 31'); marcarInvalido(campoDia); return null; }
  return {cupo,dia};
}

/** Muestra los campos de tarjeta solo cuando ese es el tipo elegido. */
function pintarCamposTarjeta(){
  const esTarjeta=document.getElementById('nueva-cuenta-tipo').value==='credito';
  document.getElementById('nueva-tarjeta-campos').hidden=!esTarjeta;
  const moneda=document.getElementById('nueva-cuenta-moneda').value;
  document.getElementById('nueva-cuenta-crear').textContent=esTarjeta?'Crear tarjeta':'Crear cuenta';
  ['nueva-tarjeta-cupo','nueva-tarjeta-deuda'].forEach(id=>{ document.getElementById(id).dataset.currency=moneda; });
}

let creandoTarjeta=false; // un segundo toque con mala señal no debe duplicar la deuda
async function crearTarjeta(nombre,moneda){
  if(creandoTarjeta)return false;
  creandoTarjeta=true;
  try{ return await insertarTarjeta(nombre,moneda); }finally{ creandoTarjeta=false; }
}

/** Crea la tarjeta en una sola escritura: o queda completa o no queda. Devuelve true si se creó. */
async function insertarTarjeta(nombre,moneda){
  if(modoDemo){ toastError('En el modo demo no se guardan cambios'); return false; }
  if(!exigirInternet('crear una tarjeta'))return false;
  if(cargaConFallos){ toastError('Tus datos no terminaron de cargar. Recarga e inténtalo otra vez.'); return false; }
  const error=errorNombreCuenta(null,nombre);
  if(error){ toastError('⚠ '+error); marcarInvalido(document.getElementById('nueva-cuenta-nombre')); return false; }
  const datos=leerDatosTarjeta('nueva-tarjeta');
  if(!datos)return false;
  const campoDeuda=document.getElementById('nueva-tarjeta-deuda');
  const deuda=campoDeuda.value.trim()?redondear3(parseMontoFormateado(campoDeuda.value)):0;
  if(!(deuda>=0)){ toastError('Escribe cuánto debes hoy, o 0'); marcarInvalido(campoDeuda); return false; }

  const key=slugify(nombre)+'_'+Date.now().toString(36).slice(-4);
  const fila={user_id:currentUserId,slug:key,label:nombre,currency:moneda,account_type:'credito',balance:deuda,is_dynamic:true,cupo:datos.cupo,dia_pago:datos.dia};
  try{
    const {data,error:e}=await sb.from('fin_accounts').insert(fila).select('id').single();
    if(e)throw e;
    accountIdBySlug[key]=data.id;
  }catch(e){ registrarErrorDiagnostico('fin_accounts (tarjeta nueva)',e); toastError('No se creó la tarjeta. Inténtalo otra vez.'); return false; }

  ponerCuenta(key,cuentaDesdeFila(fila));
  accounts[key]=deuda;
  dynamicAccounts[key]={label:nombre,currency:moneda};
  refreshAllAccountSelectors();
  pintarCuentas();
  fillAccountInputs();
  render();
  abrirSeccionDe(key);
  avisarGuardado(`✓ Tarjeta «${nombre}» creada`);
  return true;
}

async function guardarCupoYDia(slug,{cupo,dia}){
  const meta=ACCOUNTS_META[slug];
  if(cupo===meta.cupo&&dia===meta.diaPago)return;
  if(!exigirInternet('cambiar la tarjeta'))return;
  try{
    const {data,error}=await sb.from('fin_accounts').update({cupo,dia_pago:dia}).eq('user_id',currentUserId).eq('slug',slug).select('id');
    if(error)throw error;
    if(!data||!data.length)throw new Error('0 filas actualizadas');
  }catch(e){ registrarErrorDiagnostico('fin_accounts (cupo y día)',e); toastError('No se guardaron el cupo ni el día de pago.'); return; }
  meta.cupo=cupo; meta.diaPago=dia;
  // La barra de cupo se quita a mano cuando ya no hay cupo
  if(!cupo)document.getElementById('card-'+slug)?.querySelector('.acc-util')?.remove();
  fillAccountInputs();
  render();
  avisarGuardado('✓ Tarjeta actualizada');
}
