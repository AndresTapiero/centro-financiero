const SUPABASE_URL = 'https://mfixkkqtjyjcigeqhlvz.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_l9nDbU6-a3lB6RKWEXA8UQ_ndrUICBx';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // Con mala señal una petición puede quedarse colgada: a los 15 s se da por fallida
  global: { fetch: (url, o = {}) => {
    const corte = !o.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(15000) } : {};
    return window.fetch(url, { ...o, ...corte });
  } },
});

let nombreUsuario='';
/** «Hola, Ana» a la izquierda del botón de cuenta. Cada quien escribe su nombre; queda en su cuenta. */
function pintarSaludo(nombre){
  nombreUsuario=String(nombre||'').trim();
  const primero=nombreUsuario.split(/\s+/)[0];
  const el=document.getElementById('saludo');
  if(el)el.textContent=primero?`Hola, ${primero}`:'Hola, ¿cómo te llamas?';
}

function poblarMenuUsuario(email){
  const btn=document.getElementById('user-menu-btn');
  const emailEl=document.getElementById('user-menu-email');
  if(btn)btn.textContent=(email||'?').charAt(0).toUpperCase();
  if(emailEl)emailEl.textContent=email||'';
}

function toggleUserMenu(){
  const menu=document.getElementById('user-menu');
  const abierto=menu.style.display==='block';
  menu.style.display=abierto?'none':'block';
  document.getElementById('user-menu-btn')?.setAttribute('aria-expanded',(!abierto).toString());
}
document.addEventListener('click',e=>{
  const menu=document.getElementById('user-menu');
  const btn=document.getElementById('user-menu-btn');
  if(menu&&menu.style.display==='block'&&!menu.contains(e.target)&&e.target!==btn){
    menu.style.display='none';
  }
});

// Traduce los mensajes de error crudos de Supabase Auth a español entendible.
// Si no reconocemos el error, mostramos un mensaje genérico en vez del texto técnico.
function traducirErrorLogin(error){
  const msg=(error?.message||'').toLowerCase();
  if(msg.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if(msg.includes('email not confirmed')) return 'Confirma tu correo antes de entrar. Te enviamos un mensaje.';
  if(msg.includes('network')||msg.includes('fetch')) return 'Sin internet. Conéctate para iniciar sesión.';
  if(msg.includes('rate limit')) return 'Demasiados intentos seguidos. Espera un minuto.';
  return 'No se pudo iniciar sesión. Inténtalo en unos segundos.';
}

async function intentarLogin(){
  const btn=document.getElementById('login-btn');
  const errEl=document.getElementById('login-error');
  const email=document.getElementById('login-email').value.trim();
  const password=document.getElementById('login-password').value;
  errEl.style.display='none';
  if(!email||!password){
    errEl.textContent='Escribe tu correo y tu contraseña.';
    errEl.style.display='block';
    return;
  }
  btn.disabled=true;
  btn.textContent='Conectando…';
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  btn.disabled=false;
  btn.textContent='Iniciar sesión';
  if(error){
    errEl.textContent=traducirErrorLogin(error);
    errEl.style.display='block';
    return;
  }
  entrar(data.user);
}

function entrar(user,sinRed){
  currentUserId=user.id;
  poblarMenuUsuario(user.email);
  pintarSaludo(user.user_metadata&&user.user_metadata.nombre);
  cargarAliasGastos(user.user_metadata&&user.user_metadata.alias_gastos);
  cargarCategoriasOcultas(user.user_metadata&&user.user_metadata.cats_ocultas);
  cargarBienes(user.user_metadata&&user.user_metadata.bienes);
  cargarNoHormiga(user.user_metadata&&user.user_metadata.no_hormiga);
  cargarCuentasBandeja(user.user_metadata&&user.user_metadata.bandeja_cuentas);
  document.getElementById('login-gate').style.display='none';
  mostrarCarga();
  loadData(sinRed);
}

/** Quién dejó la sesión abierta en este dispositivo. No confirma que siga vigente: eso lo dice la base al volver la red. */
const CLAVE_SESION=`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
function usuarioGuardado(){
  try{
    const s=JSON.parse(localStorage.getItem(CLAVE_SESION));
    return s&&s.user&&s.user.id?s.user:null;
  }catch(e){ return null; }
}

/** Si ya había sesión, entra directo. Sin internet entra con la copia de este dispositivo. */
async function arrancar(){
  const guardado=usuarioGuardado();
  if(!guardado)return; // nadie ha entrado aquí: queda la pantalla de inicio de sesión
  document.getElementById('login-gate').style.display='none';
  mostrarCarga();
  if(!hayInternet())return entrar(guardado,true);
  let r=null;
  try{ r=await conLimite(sb.auth.getSession(),8000); }catch(e){}
  if(r&&r.data&&r.data.session)return entrar(r.data.session.user);
  if(usuarioGuardado())return entrar(guardado,true); // la sesión sigue aquí: lo que falló fue la conexión
  pedirSesion();
}

/** La sesión venció: se pide entrar de nuevo, sin perder lo que falta por subir. */
function pedirSesion(){
  ocultarCarga();
  document.getElementById('login-gate').style.display='flex';
  const n=colaMovs.length, el=document.getElementById('login-error');
  el.textContent='Tu sesión venció. '+(n?`Entra para subir ${n===1?'el movimiento guardado':`los ${n} movimientos guardados`} en este celular.`:'Entra otra vez.');
  el.style.display='block';
}
arrancar();
document.getElementById('login-password')?.addEventListener('keydown',e=>{ if(e.key==='Enter')intentarLogin(); });

// Sincronización automática — un solo disparador (visibilitychange) para no duplicar llamadas
// con el evento 'focus', que en móvil suele activarse junto con visibilitychange y agotaba
// el límite de solicitudes por minuto de la API de almacenamiento.
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&pendingSaves===0)syncNow();
});
