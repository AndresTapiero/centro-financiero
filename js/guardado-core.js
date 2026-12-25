let entries=[];
let pendingSaves=0; // contador de guardados en curso — evita que la sincronización pise cambios recién hechos
const BUILD_VERSION='2026-12-25.prestar-tarjeta'; // súbelo cada vez que se publique una versión nueva — sirve para confirmar que celular y PC corren el mismo código

let ultimoErrorGuardado=null;

function registrarErrorDiagnostico(key,err,dataStr){
  ultimoErrorGuardado={
    key,
    mensaje:err?(err.message||String(err)):'Error desconocido',
    hora:new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date()),
    tamKB:dataStr!==undefined?(new Blob([dataStr]).size/1024).toFixed(1):'—'
  };
  console.error(`Error real en ${key}:`,err);
}

/**
 * Lee TODOS los movimientos. Supabase entrega como máximo 1.000 filas por consulta y no avisa
 * cuando corta: sin esto, al pasar de mil los más viejos dejaban de cargarse.
 * El segundo orden (id) es lo que evita que una fila se repita o se salte entre páginas.
 */
const FILAS_POR_PAGINA=1000;
async function leerTodosLosMovimientos(){
  const todos=[];
  for(;;){
    const {data,error}=await sb.from('fin_movimientos').select('*')
      .order('fecha',{ascending:false}).order('id',{ascending:false})
      .range(todos.length,todos.length+FILAS_POR_PAGINA-1);
    if(error)return{data:null,error};
    // Se para en la página vacía, no en la incompleta: el servidor puede tener un tope menor a 1.000
    if(!data||!data.length)return{data:todos,error:null};
    todos.push(...data);
  }
}

async function reintentarCarga(){
  mostrarCarga();
  await loadData();
  if(document.getElementById('carga-fallida').style.display==='none')
    datosDeCopia||cargaConFallos?toastError('Todavía no hay conexión con tus datos. Inténtalo en unos minutos.'):avisarGuardado('✓ Tus datos están al día');
}

async function cerrarSesion(){
  const n=colaPropia().length;
  const aviso=n?`Tienes ${n===1?'1 movimiento':`${n} movimientos`} sin subir. ${n===1?'Se queda':'Se quedan'} en este celular y ${n===1?'sube':'suben'} cuando vuelvas a entrar con esta cuenta.`
    :'Para volver a entrar necesitas tu correo, tu contraseña e internet.';
  if(!await customConfirm(`¿Cerrar sesión?\n\n${aviso}`,{textoSi:'Cerrar sesión'}))return;
  await borrarCopias(); // tus datos no se quedan en un dispositivo sin sesión
  try{ await conLimite(sb.auth.signOut(),5000); }catch(e){}
  localStorage.removeItem(CLAVE_SESION); // sin internet, Supabase no la borra: aquí se cierra igual
  location.reload();
}

async function renderDiagnostico(){
  const emailEl=document.getElementById('diagnostico-email');
  if(emailEl){
    const {data}=await sb.auth.getUser().catch(()=>({}));
    emailEl.textContent=data?.user?.email||'—';
  }

  const conteosEl=document.getElementById('diagnostico-conteos');
  if(conteosEl){
    conteosEl.innerHTML='Calculando…';
    const tablas=[
      {tabla:'fin_accounts',etiqueta:'Cuentas',local:Object.keys(ACCOUNTS_META).length},
      {tabla:'fin_movimientos',etiqueta:'Movimientos',local:entries.length},
      {tabla:'fin_pendientes',etiqueta:'Pendientes',local:pendientes.length},
      {tabla:'fin_metas',etiqueta:'Metas',local:goals.length},
      {tabla:'fin_presupuesto_topes',etiqueta:'Topes de presupuesto',local:Object.keys(CAPS).length},
      {tabla:'fin_prestamos',etiqueta:'Préstamos',local:prestamos.length},
    ];
    const filas=await Promise.all(tablas.map(async t=>{
      try{
        const {count,error}=await sb.from(t.tabla).select('*',{count:'exact',head:true});
        if(error){
          // HEAD no trae cuerpo de error: se repite con GET para ver el mensaje real de Supabase
          const r2=await sb.from(t.tabla).select('id').limit(1);
          throw r2.error||error;
        }
        const coincide=count===t.local;
        return `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">
          <span>${t.etiqueta}</span>
          <span style="color:${coincide?'var(--accent)':'var(--warn)'}">${count} en la nube${coincide?'':` (ves ${t.local})`}</span>
        </div>`;
      }catch(e){
        const previo=ultimoErrorGuardado; // el conteo no debe tapar el error de un guardado real
        registrarErrorDiagnostico(t.tabla+' (conteo)',e);
        if(previo)ultimoErrorGuardado=previo;
        return `<div style="padding:6px 0;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between"><span>${t.etiqueta}</span><span style="color:var(--danger)">error al consultar</span></div><div style="font-size:10px;color:var(--text3);margin-top:2px">${esc((e&&e.code?e.code+': ':'')+((e&&e.message)||String(e)))}</div></div>`;
      }
    }));
    conteosEl.innerHTML=filas.join('');
  }

  const errEl=document.getElementById('diagnostico-ultimo-error');
  if(errEl){
    errEl.textContent=ultimoErrorGuardado
      ? `Clave: ${ultimoErrorGuardado.key}\nMensaje: ${ultimoErrorGuardado.mensaje}\nHora: ${ultimoErrorGuardado.hora}`
      : 'Sin errores desde que abriste la app.';
  }
}

{ const el=document.getElementById('build-version'); if(el)el.textContent='build '+BUILD_VERSION; }
