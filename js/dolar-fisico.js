// ─── Dólar físico ───────────────────────────────────────────────────────────
// Los billetes en efectivo para viajar. Es una cuenta en dólares marcada como ahorro (así no
// entra al "Libre real"), que se llena y se vacía con las transferencias de siempre: la TRM
// o tasa de la casa de cambio entra como "TRM del envío". No hay tabla nueva: usa cuentas y metas.

const DOLAR_FISICO_NOMBRE='Dólar físico';
const DOLAR_FISICO_PREFIJO='acc_dolar_fisico';

/** La cuenta del dólar físico, si ya se activó (null si no). */
function cuentaDolarFisico(){
  return Object.keys(ACCOUNTS_META).find(k=>k.startsWith(DOLAR_FISICO_PREFIJO)&&ACCOUNTS_META[k].currency==='USD')||null;
}

function renderDolarFisico(){
  const card=document.getElementById('dolar-fisico-card');
  if(!card)return;
  const key=cuentaDolarFisico();
  const hint=document.getElementById('dolar-fisico-hint');
  const botones=document.getElementById('dolar-fisico-botones');
  const total=document.getElementById('dolar-fisico-total');
  if(!key){
    total.textContent='';
    hint.textContent='Guarda dólares en efectivo para tus viajes. Sale de una cuenta con su tasa de cambio y queda como ahorro: no cuenta en tu "libre real".';
    botones.innerHTML='<button class="btn-add is-ghost btn-wrap" style="margin:0;flex:1" onclick="activarDolarFisico()"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg> Activar dólar físico</button>';
    return;
  }
  const usd=accounts[key]||0;
  total.textContent=fmtUSD(usd);
  hint.textContent=`≈ ${fmtCOP(usd*accounts.trm)} a la TRM de hoy ($${Math.round(accounts.trm).toLocaleString('es-CO')}). En "TRM del envío" pon la tasa a la que compraste o vendiste.`;
  botones.innerHTML=
    `<button class="btn-add is-ghost btn-wrap" style="margin:0;flex:1" onclick="comprarDolarFisico()"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg> Comprar dólares</button>`+
    `<button class="btn-add is-ghost btn-wrap" style="margin:0;flex:1" onclick="venderDolarFisico()"><svg class="ico" aria-hidden="true"><use href="#i-repeat"/></svg> Vender dólares</button>`;
}

async function activarDolarFisico(){
  if(cuentaDolarFisico())return;
  const key=await createDynamicAccount(DOLAR_FISICO_NOMBRE,'USD');
  // Vinculada a una meta sin monto objetivo = cuenta de ahorro (misma regla que las cajitas)
  await crearMetaVinculada(DOLAR_FISICO_NOMBRE,key);
  renderDolarFisico();
  avisarGuardado('✓ Dólar físico activado — ya puedes comprar dólares');
}

/** Botón "Dólares" de Cuentas: la primera vez pregunta si lo activas y sigue directo a la compra. */
async function abrirDolares(){
  if(!cuentaDolarFisico()){
    const si=await customConfirm('¿Activar Dólar físico?\n\nCrea una cuenta en dólares para tus viajes. Queda como ahorro y no cuenta en tu libre real.',{textoSi:'Activar',textoNo:'Ahora no'});
    if(!si)return;
    await activarDolarFisico();
  }
  comprarDolarFisico();
}

/** Pesos → dólares: desde la primera cuenta de gasto en pesos. */
function comprarDolarFisico(){
  const key=cuentaDolarFisico();
  if(!key)return;
  const origen=cuentasDeGastoDiario().find(k=>ACCOUNTS_META[k].currency==='COP')||'debito';
  abrirTransferModal(origen,key);
}

/** Dólares → pesos. */
function venderDolarFisico(){
  const key=cuentaDolarFisico();
  if(!key)return;
  const destino=cuentasDeGastoDiario().find(k=>ACCOUNTS_META[k].currency==='COP')||'debito';
  abrirTransferModal(key,destino);
}
