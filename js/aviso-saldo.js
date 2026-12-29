// ─── Aviso: la cuenta va a quedar en negativo ───────────────────────────────
// Mientras se escribe el monto. Solo avisa: se puede guardar igual (el saldo de la app puede ir atrasado).

/** Texto del aviso, o '' si no aplica. `monto` va en la moneda de la cuenta. Las tarjetas no quedan «en negativo»: suben su deuda. */
function textoSaldoNegativo(slug,monto){
  const meta=ACCOUNTS_META[slug];
  if(!meta||meta.type==='credito'||!(monto>0))return '';
  const hoy=accounts[slug]||0, queda=redondear3(hoy-monto);
  if(queda>=0)return '';
  const fmt=n=>meta.currency==='USD'?(n<0?'−':'')+fmtUSD(Math.abs(n)):fmtCOP(n);
  return `⚠ ${meta.label} va a quedar en negativo: ${fmt(queda)}. Hoy tiene ${fmt(hoy)}.`;
}

const _valor=id=>document.getElementById(id)?.value||'';
// Cada formulario por el que sale plata: tras qué elemento va el aviso y de dónde salen cuenta y monto
const FORMULARIOS_QUE_GASTAN=[
  {tras:'acc-hint',datos:()=>{
    if(_valor('inp-type')!=='gasto')return null;
    const slug=_valor('inp-account');
    let monto=parseMontoFormateado(_valor('inp-amount'));
    return [slug,monto];
  }},
  {tras:'tr-hint',datos:()=>[_valor('tr-origen'),leerCampoTransferencia(_valor('tr-monto'))]},
  {tras:'prestar-monto',datos:()=>[_valor('prestar-cuenta'),parseMontoFormateado(_valor('prestar-monto'))]},
  {tras:'abono-monto',datos:()=>[_valor('abono-origen'),parseMontoFormateado(_valor('abono-monto'))]},
  {tras:'pay-modal-account',datos:()=>[_valor('pay-modal-account'),Number(document.getElementById('pay-modal-account')?.dataset.sale)]},
];

/** Precaución ante un monto en dólares muy alto: lo normal es que se hayan escrito pesos. */
function textoDolaresAltos(moneda,monto){
  if(moneda!=='USD'||!(monto>=UMBRAL_USD_SOSPECHOSO))return '';
  return `⚠ Son ${fmtUSD(monto)} (≈ ${fmtCOP(monto*accounts.trm)}). Revisa que el monto esté en dólares.`;
}
const FORMULARIOS_EN_DOLARES=[
  {tras:'acc-hint',cuenta:'inp-account',monto:'inp-amount',moneda:slug=>ACCOUNTS_META[slug]?.currency},
  {tras:'edit-entry-amount',cuenta:'edit-entry-account',monto:'edit-entry-amount',moneda:slug=>ACCOUNTS_META[slug]&&monedaAlEditar(slug)},
  {tras:'tr-hint',cuenta:'tr-origen',monto:'tr-monto',moneda:slug=>ACCOUNTS_META[slug]?.currency},
];

function _ponerAviso(ancla,sufijo,texto){
  let aviso=document.getElementById(ancla.id+sufijo);
  if(!aviso){
    aviso=document.createElement('div');
    aviso.id=ancla.id+sufijo; aviso.className='aviso-negativo'; aviso.setAttribute('role','status');
    ancla.after(aviso);
  }
  if(aviso.textContent!==texto)aviso.textContent=texto;
}

function pintarAvisosDeSaldo(){
  FORMULARIOS_EN_DOLARES.forEach(f=>{
    const ancla=document.getElementById(f.tras);
    if(ancla)_ponerAviso(ancla,'-dolares',textoDolaresAltos(f.moneda(_valor(f.cuenta)),parseMontoFormateado(_valor(f.monto))));
  });
  FORMULARIOS_QUE_GASTAN.forEach(f=>{
    const ancla=document.getElementById(f.tras);
    if(!ancla)return;
    const d=f.datos();
    _ponerAviso(ancla,'-negativo',d?textoSaldoNegativo(d[0],d[1]):'');
  });
}
// Un solo punto de escucha: escribir, cambiar de cuenta, abrir un formulario o tocar un botón
if(typeof document!=='undefined'&&document.addEventListener){
  ['input','change','click'].forEach(t=>document.addEventListener(t,()=>setTimeout(pintarAvisosDeSaldo,0)));
}
