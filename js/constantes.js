
let CAPS={}; // topes del usuario (fin_presupuesto_topes)
const COLORS={
  // Alimentación e Ingresos comparten familia esmeralda (dinero que entra / sustento) — 3 tonos
  'Alimentación · Mercado':'#34D399','Alimentación · Comidas afuera · Entre semana':'#10B981','Alimentación · Comidas afuera · Fin de semana':'#059669',
  'Ingreso · Salario':'#10B981','Ingreso · Freelance/Media':'#34D399','Ingreso · Donación':'#6EE7B7','Ingreso · Otro':'#A7F3D0',
  // Vehículo y Hogar: familia ámbar (combustible/mantenimiento) — 5 tonos progresivos
  'Vehículo · Gasolina':'#F59E0B','Vehículo · Taller':'#D97706','Vehículo · Lavada':'#FBBF24','Vehículo · Seguros':'#B45309','Vehículo · Parqueadero':'#92400E',
  'Regalos':'#FCD34D','Arriendo':'#C2410C','Inversiones':'#0EA5E9','Donación':'#F97316',
  // Turismo: familia turquesa (viaje/descanso) — 5 tonos progresivos, mismo patrón que Vehículo
  'Turismo · Alojamiento':'#2DD4BF','Turismo · Transporte':'#14B8A6','Turismo · Actividades':'#0D9488',
  'Turismo · Alimentación':'#0F766E','Turismo · Compras':'#115E59',
  // Salud y Deportes: familia cian (bienestar)
  'Deportes · Ciclismo':'#06B6D4','Salud':'#0891B2',
  // Transporte y Tecnología: familia azul/violeta
  'Transporte':'#3B82F6','Tecnología':'#8B5CF6','Cuidado personal':'#A78BFA',
  // Entretenimiento y Ropa: familia rosa
  'Entretenimiento':'#EC4899','Ropa':'#F472B6','Cuidado personal · Skin Care':'#F9A8D4',
  // Deuda y costos financieros: familia roja (única con connotación de alerta)
  'Intereses':'#DC2626','Pago Deuda':'#B91C1C','Comisión':'#EF4444',
  // Costos financieros: familia rosa/granate (lo que te cobra el banco), distinta del rojo de "Pago Deuda"
  'Costos financieros · Intereses':'#BE123C','Costos financieros · Cuota de manejo':'#E11D48',
  'Costos financieros · Comisiones':'#F43F5E','Costos financieros · 4x1000':'#FB7185',
  // Media (equipo de cámara/video): familia índigo, distinta del violeta de Tecnología
  'Media · Cámaras':'#3730A3','Media · Lentes':'#4338CA','Media · Iluminación':'#4F46E5',
  'Media · Audio':'#6366F1','Media · Accesorios':'#818CF8',
  // Servicios/Suscripciones/Otro: familia neutra (gastos de fondo, sin urgencia visual)
  'Servicios':'#64748B','Suscripciones':'#94A3B8','Otro':'#475569',
  // TAM: gastos que pagas por la empresa y te reembolsan — no son tuyos (familia violeta, aparte de todo lo demás)
  'TAM':'#7C3AED',
  // Préstamo: plata que prestas y luego cobras — mueve saldos, pero no es gasto ni ingreso tuyo
  'Préstamo':'#0EA5E9',
  'Hogar':'#EAB308',
};

// Colores específicos para suscripciones por nombre
const SUBSCRIPTION_COLORS={
  'spotify':'#1DB954',
  'anthropic':'#3B82F6',
  'claude':'#3B82F6',
  'google one':'#EA4335',
  'capcut':'#000000',
  'adobe':'#FF0000',
  'netflix':'#E50914',
  'disney':'#113CCF',
  'hbo':'#542DBF',
};
// Obligaciones fijas y ahorro: tienen tope para poder seguirlas, pero no son gasto que
// puedas recortar este mes, así que no entran en "variable vs tope".
// Los costos financieros tampoco: la cuota de manejo y el 4x1000 llegan solos, y los intereses
// dependen de la deuda que ya tienes, no del gasto del mes.
const CATEGORIAS_NO_CONTROLABLES=new Set(['Arriendo','Salud','Inversiones','Donación',
  'Costos financieros · Intereses','Costos financieros · Cuota de manejo','Costos financieros · Comisiones','Costos financieros · 4x1000']);

/**
 * Categorías viejas que ahora viven dentro de "Costos financieros". Se traducen al cargar,
 * así los movimientos antiguos suman en el mismo grupo que los nuevos (y en el mismo tope).
 */
const CATEGORIAS_RENOMBRADAS={
  'Intereses':'Costos financieros · Intereses',
  'Comisión':'Costos financieros · Comisiones',
};
/** Ícono de cada familia de categorías (el mismo de los selectores). */
const EMOJI_GRUPO={'Alimentación':'🥦','Vehículo':'🏍️','Deportes':'🚴','Turismo':'🧳','Costos financieros':'🏦','Media':'🎬','Cuidado personal':'💆','Ingreso':'💰'};
function categoriaVigente(cat){ return CATEGORIAS_RENOMBRADAS[cat]||cat; }

/** Categorías con tope que sí dependen de tus decisiones del mes. */
function categoriasControlables(){
  return Object.keys(CAPS).filter(c=>!CATEGORIAS_NO_CONTROLABLES.has(c)&&!CATEGORIAS_IRREGULARES.has(c));
}

/**
 * Suma de los topes controlables — el denominador de "variable vs tope".
 *
 * Antes esto era BUDGET_TOTAL, una constante de $2.300.000 escrita a mano que cubría unas 6
 * categorías, mientras el numerador sumaba el gasto de las 20 que tienen tope. Comparar 20
 * contra 6 dejaba la métrica clavada en 100% casi siempre. Además, al ser constante, ignoraba
 * los topes que tú editaras. Ahora sale de CAPS, en el momento, y de la misma lista que el
 * numerador.
 */
function topeControlable(){
  return categoriasControlables().reduce((s,c)=>s+(CAPS[c]||0),0);
}
// Categorías irregulares: no ocurren cada mes (taller, seguros anuales) — se excluyen del "ritmo de gasto"
// para no distorsionar el semáforo cuando aparecen de forma puntual, pero siguen teniendo su propio tope visible.
// Turismo entra aquí también: un viaje no ocurre cada mes, así que no debe distorsionar
// el ritmo de gasto diario cuando aparece de forma puntual.
const CATEGORIAS_IRREGULARES=new Set(['Vehículo · Taller','Vehículo · Seguros','Turismo · Alojamiento','Turismo · Transporte','Turismo · Actividades','Turismo · Alimentación','Turismo · Compras',
  'Media · Cámaras','Media · Lentes','Media · Iluminación','Media · Audio','Media · Accesorios']);
// ─── Datos de cada usuario ──────────────────────────────────────────────────
// Aquí no hay cuentas, pagos fijos, topes ni fechas de nadie: todo se llena con las filas del
// usuario que entró. Lo único escrito en el código es lo que sirve a cualquiera (categorías).
const ACCOUNTS_META={}; // slug -> {label,currency,type,rol,cupo,diaPago,deudaPico,color,saldoMinimo,orden,dinamica}
const CONFIG_POR_DEFECTO={diaCorte:1,metaEmergencia:null,usaReembolsos:false,etiquetaReembolso:'Reembolsable'};
let CONFIG={...CONFIG_POR_DEFECTO};
let esquemaPendiente=false; // la base todavía no tiene las columnas de sql/configuracion-usuario.sql
let RECURRENTES=[]; // pagos fijos (fin_recurrentes): [{id,name,amount,acc,cat,day,isIncome}]

function cuentaDesdeFila(r){
  const num=v=>v===null||v===undefined||v===''?null:Number(v);
  return {label:r.label,currency:r.currency,type:r.account_type,rol:r.rol||'gasto',cupo:num(r.cupo),diaPago:num(r.dia_pago),
    deudaPico:num(r.deuda_pico),color:/^#[0-9a-f]{3,8}$/i.test(r.color||'')?r.color:null,saldoMinimo:num(r.saldo_minimo),orden:num(r.orden),dinamica:!!r.is_dynamic,archivada:!!r.archived};
}
/** Reemplaza las cuentas en memoria por las de estas filas, en el orden que el usuario tenga. */
function registrarCuentas(filas){
  vaciarCuentas();
  const pos=r=>r.orden===null||r.orden===undefined?999:Number(r.orden);
  [...filas].sort((a,b)=>pos(a)-pos(b)||String(a.created_at||'').localeCompare(String(b.created_at||'')))
    .forEach(r=>ponerCuenta(r.slug,cuentaDesdeFila(r)));
}
/**
 * Una cuenta archivada sigue en ACCOUNTS_META (el historial necesita su nombre y su moneda) pero no
 * se enumera: queda sola fuera de tarjetas, listas y alertas. Donde se recorre el historial o se
 * reconstruyen saldos pasados se usa todasLasCuentas().
 */
function ponerCuenta(slug,meta){
  Object.defineProperty(ACCOUNTS_META,slug,{value:meta,enumerable:!meta.archivada,configurable:true,writable:true});
}
function vaciarCuentas(){ Object.getOwnPropertyNames(ACCOUNTS_META).forEach(k=>delete ACCOUNTS_META[k]); }
function todasLasCuentas(){ return Object.getOwnPropertyNames(ACCOUNTS_META); }
function cuentaArchivada(slug){ return !!(ACCOUNTS_META[slug]&&ACCOUNTS_META[slug].archivada); }
/** Fila de fin_configuracion (o null si el usuario todavía no tiene) a ajustes en memoria. */
function aplicarConfiguracion(fila){
  esquemaPendiente=!!fila&&!('dia_corte' in fila);
  const c=fila||{};
  usarConfig({
    diaCorte:Number(c.dia_corte)||CONFIG_POR_DEFECTO.diaCorte,
    metaEmergencia:Number(c.meta_emergencia)||null,
    usaReembolsos:!!c.usa_reembolsos,
    etiquetaReembolso:c.etiqueta_reembolso||CONFIG_POR_DEFECTO.etiquetaReembolso,
  });
}
function usarConfig(c){ CONFIG={...CONFIG_POR_DEFECTO,...c}; DIA_CORTE_MES=CONFIG.diaCorte; }
function reiniciarTopes(){ Object.keys(CAPS).forEach(c=>delete CAPS[c]); }
/** Primera cuenta de gasto en pesos: la que se propone por defecto. */
function cuentaPrincipal(){
  const k=Object.keys(ACCOUNTS_META);
  return k.find(s=>ACCOUNTS_META[s].type!=='credito'&&ACCOUNTS_META[s].currency==='COP'&&(ACCOUNTS_META[s].rol||'gasto')==='gasto')||k[0]||'';
}
function cuentasDeCredito(){ return Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type==='credito'); }
/** Las preferencias guardadas en el dispositivo van por usuario: en un celular compartido no se mezclan. */
function claveUsuario(clave){ return `${clave}:${(typeof currentUserId!=='undefined'&&currentUserId)||''}`; }

// Categorías que cuentan como "necesidad básica" para la regla del 50% (definidas junto al usuario,
// no es una clasificación universal — ajusta esta lista si tu criterio cambia).
const NECESIDADES_BASICAS=['Arriendo','Servicios','Alimentación · Mercado','Salud','Vehículo · Gasolina','Transporte'];
let pendientes=[];
let currentMonth=null;

/**
 * ¿Este movimiento es plata que realmente saliste a gastar?
 *
 * Quedan fuera dos cosas que NO son gasto: las transferencias (mueven plata entre cuentas
 * tuyas, no la gastan) y los ajustes de saldo (correcciones contables cuando cuadras una
 * cuenta a mano). Antes cada métrica repetía este filtro por su cuenta y dos se quedaron sin
 * excluir los ajustes: un ajuste de $2.000.000 aparecía como un mes carísimo en la
 * comparativa y como una "categoría" propia en la tendencia.
 */
/** Ícono de línea del sprite que vive al inicio del <body> (reemplaza a los emojis decorativos). */
function ico(nombre){ return `<svg class="ico" aria-hidden="true"><use href="#i-${nombre}"/></svg>`; }

/** TAM: lo que pagas a nombre de la empresa y te reembolsan. Mueve el saldo de la cuenta, pero no es gasto ni ingreso tuyo. */
function esTAM(e){ return e.cat==='TAM'; }

/** Préstamo: lo que prestas sale de una cuenta y lo que te pagan vuelve a ella. Mueve saldos, pero no es gasto ni ingreso. */
const CAT_PRESTAMO='Préstamo';
function esPrestamo(e){ return e.cat===CAT_PRESTAMO; }

/** Pago a una tarjeta: baja la deuda con plata tuya. La compra YA contó como gasto cuando pasaste la tarjeta. */
const CAT_PAGO_TARJETA='Pago Deuda';
function esPagoTarjeta(e){ return e.cat===CAT_PAGO_TARJETA && e.txType!=='ingreso'; }

function esGastoReal(e){
  return e.txType!=='ingreso' && e.cat!=='Transferencia' && e.cat!=='[Ajuste de saldo]' && !esTAM(e) && !esPrestamo(e) && !esPagoTarjeta(e);
}

/** TAM pendiente de reembolso: lo pagado menos lo ya reembolsado (un ingreso con categoría TAM es el reembolso). */
function tamPorReembolsar(lista){
  return lista.filter(esTAM).reduce((s,e)=>s+(e.txType==='ingreso'?-entryCOP(e):entryCOP(e)),0);
}

/** Ídem para ingresos: un ajuste de saldo hacia arriba no es plata que hayas recibido. */
function esIngresoReal(e){
  // Una transferencia recibida (pata destino) es txType='ingreso' pero no es plata nueva —
  // ya venía de otra cuenta tuya. Sin esta exclusión, cada transferencia inflaría "Ingresos".
  return e.txType==='ingreso' && e.cat!=='[Ajuste de saldo]' && e.cat!=='Transferencia' && !esTAM(e) && !esPrestamo(e);
}

// ─── Ciclo de pago ──────────────────────────────────────────────────────────
// El sueldo cae unos días ANTES de que empiece el mes, y esa plata es la que financia el mes
// siguiente. Con meses de calendario, el 1 de septiembre los ingresos del mes arrancaban en
// cero (el pago había entrado el 26 de agosto) mientras los gastos ya corrían: el "%
// comprometido" mostraba 0% con dos millones gastados, y la tasa de ahorro decía "sin
// ingresos". Por eso el mes de la app no es el del calendario, sino el ciclo entre pagos.
//
// Un ciclo se identifica con el mes que financia: el que va del 26 de agosto al 25 de
// septiembre se llama '2026-09'. Así "septiembre" contiene el sueldo con el que pagas
// septiembre, y los dos lados de cada métrica hablan del mismo período.
let DIA_CORTE_MES=1; // día en que empieza el mes del usuario (el que le pagan). 1 = mes calendario.

const _isoFecha=(y,m,d)=>`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
const _diasDeMes=(y,m)=>new Date(y,m,0).getDate();
/** El día de corte dentro de un mes concreto: un corte el 31 en febrero es su último día. */
const _corteEn=(y,m)=>Math.min(DIA_CORTE_MES,_diasDeMes(y,m));
const _mesAnterior=(y,m)=>m===1?[y-1,12]:[y,m-1];

/** Ciclo ('YYYY-MM') al que pertenece una fecha ISO. */
function cicloDe(fechaISO){
  const [y,m,d]=fechaISO.split('-').map(Number);
  if(DIA_CORTE_MES<=1||d<_corteEn(y,m))return `${y}-${String(m).padStart(2,'0')}`;
  return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`; // desde el corte ya financia el mes que viene
}

/** El ciclo en el que estamos hoy. */
function cicloActual(){ return cicloDe(todayStr()); }

/** Primer y último día (ISO) de un ciclo, para mostrarlo y para contar cuánto lleva corrido. */
function rangoDelCiclo(ciclo){
  const [y,m]=ciclo.split('-').map(Number);
  if(DIA_CORTE_MES<=1)return {desde:_isoFecha(y,m,1),hasta:_isoFecha(y,m,_diasDeMes(y,m))};
  const [ya,ma]=_mesAnterior(y,m);
  const fin=new Date(y,m-1,_corteEn(y,m)-1);
  return {desde:_isoFecha(ya,ma,_corteEn(ya,ma)),hasta:_isoFecha(fin.getFullYear(),fin.getMonth()+1,fin.getDate())};
}

/**
 * Fecha real (ISO) del día `dia` dentro de un ciclo. Un ciclo cruza dos meses de calendario:
 * los días desde el corte caen en el primero y los anteriores en el segundo. Sin esto,
 * un recurrente del día de pago se guardaba en el ciclo siguiente.
 */
function fechaEnCiclo(ciclo,dia){
  const [y,m]=ciclo.split('-').map(Number);
  if(DIA_CORTE_MES>1){
    const [ya,ma]=_mesAnterior(y,m);
    if(dia>=_corteEn(ya,ma))return _isoFecha(ya,ma,Math.min(dia,_diasDeMes(ya,ma)));
  }
  const fecha=_isoFecha(y,m,Math.min(dia,_diasDeMes(y,m)));
  // Con corte 29 a 31, un día de febrero puede no existir dentro del ciclo: queda en su último día
  return cicloDe(fecha)===ciclo?fecha:rangoDelCiclo(ciclo).hasta;
}

/** Cuántos días dura un ciclo (varía: 28 a 31 según los meses que cruza). */
function diasDelCiclo(ciclo){
  const {desde,hasta}=rangoDelCiclo(ciclo);
  return Math.round((new Date(hasta+'T00:00:00')-new Date(desde+'T00:00:00'))/86400000)+1;
}

/** Cuántos días lleva corridos el ciclo. Si ya terminó, devuelve su duración completa. */
function diasCorridosDelCiclo(ciclo){
  const {desde}=rangoDelCiclo(ciclo);
  const total=diasDelCiclo(ciclo);
  if(ciclo!==cicloActual())return total;
  const corridos=Math.round((new Date(todayStr()+'T00:00:00')-new Date(desde+'T00:00:00'))/86400000)+1;
  return Math.max(1,Math.min(total,corridos));
}

/** Etiqueta corta del ciclo, ej. "Sep 2026 · 26 ago – 25 sep". */
function etiquetaCiclo(ciclo){
  const meses=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const [y,m]=ciclo.split('-').map(Number);
  const {desde,hasta}=rangoDelCiclo(ciclo);
  const dia=iso=>{ const [,mm,dd]=iso.split('-').map(Number); return `${dd} ${meses[mm-1].toLowerCase()}`; };
  return `${meses[m-1]} ${y} · ${dia(desde)} – ${dia(hasta)}`;
}

/** Color y mensaje de aliento según el % de avance de una meta o fondo de ahorro — mismo criterio en todos lados */
function colorYMensajeProgreso(pct){
  // Tono neutro: el avance se dice con datos, sin celebrar ni regañar. El rojo se reserva para
  // errores y deuda vencida; empezar una meta no es una alarma.
  if(pct>=100)return{color:'var(--safe)',mensaje:'Meta cumplida'};
  if(pct>=75)return{color:'var(--safe)',mensaje:'Falta poco'};
  if(pct>=50)return{color:'var(--safe)',mensaje:'Más de la mitad'};
  if(pct>=25)return{color:'var(--brand)',mensaje:'En progreso'};
  return{color:'var(--text2)',mensaje:'Recién empezando'};
}



// Ícono de línea por familia de categoría (la parte antes de " · "). Sustituye a la inicial del nombre
// en el avatar de cada movimiento: la categoría se reconoce de un vistazo sin leer.
const ICONO_CATEGORIA={
  'Alimentación':'c-comida','Deportes':'c-bici','Vehículo':'c-carro','Hogar':'c-casa','Arriendo':'c-casa',
  'Turismo':'c-avion','Salud':'c-salud','Tecnología':'c-tecno','Ropa':'c-ropa','Entretenimiento':'c-cine',
  'Regalos':'c-regalo','Donación':'c-regalo','Servicios':'c-recibo','Suscripciones':'c-recibo','Transporte':'c-bus',
  'Media':'c-camara','Ingreso':'c-ingreso','Cuidado personal':'c-brillo','Inversiones':'i-trend',
  'Pago Deuda':'i-card','Intereses':'i-card','Comisión':'i-bank','Costos financieros':'i-bank',
  'Transferencia':'i-repeat','[Ajuste de saldo]':'i-scale','Otro':'i-tag','TAM':'i-clipboard','Préstamo':'i-coins',
};
/** Blanco u oscuro según el fondo: sobre colores claros (menta, amarillo, rosa) un trazo blanco casi no se ve. */
function colorSobre(hex){
  const m=/^#([0-9a-f]{6})$/i.exec(hex||'');
  if(!m)return '#fff';
  const [r,g,b]=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4));
  return (.2126*r+.7152*g+.0722*b)>.4?'#0F172A':'#fff';
}
function iconoCategoria(cat,fondo){
  const familia=String(cat||'').split(' · ')[0];
  const id=ICONO_CATEGORIA[cat]||ICONO_CATEGORIA[familia]||'i-tag';
  return `<svg class="ico ico-cat" aria-hidden="true" style="color:${colorSobre(fondo||col(cat))}"><use href="#${id}"/></svg>`;
}

/** Umbrales de alerta por tope: 1 = cerca (≥80%), 2 = pasado (≥100%). */
const UMBRAL_CERCA=0.8;
function nivelUmbral(gastado,tope){
  if(!(tope>0))return 0;
  const r=gastado/tope;
  return r>=1?2:r>=UMBRAL_CERCA?1:0;
}
/**
 * Compara el consumo de cada categoría contra el último nivel avisado.
 * Devuelve las alertas nuevas (el nivel solo sube) y el estado actualizado: si subes un tope y
 * el nivel baja, se guarda el más bajo para poder avisarte de nuevo más adelante.
 */
function calcularAlertasUmbral(bycat,caps,previo){
  const alertas=[],nuevo={};
  Object.keys(caps).forEach(cat=>{
    const nivel=nivelUmbral(bycat[cat]||0,caps[cat]);
    nuevo[cat]=nivel;
    if(nivel>(previo[cat]||0))alertas.push({cat,nivel,gastado:bycat[cat]||0,tope:caps[cat]});
  });
  return {alertas,nuevo};
}

// ─── Préstamos (Por cobrar) ─────────────────────────────────────────────────
// La deuda se lleva en la moneda en que prestaste (prestas 200 USD → te deben 200 USD), aunque
// te paguen en pesos. Cada cobro guarda dos números: lo que llegó a tu cuenta y cuánto de la
// deuda cancela. Con la TRM de hoy es solo una sugerencia: si cobraste a otra tasa, la editas.
const _redondeo2=n=>Math.round(n*100)/100;

/** Cuánto de la deuda cancela un pago: igual si es la misma moneda; si no, se convierte con la TRM. */
function aplicadoSugerido({recibido,monedaPrestamo,monedaDestino,trm}){
  if(!(recibido>0))return 0;
  if(monedaPrestamo===monedaDestino)return _redondeo2(recibido);
  if(!(trm>0))return 0;
  return _redondeo2(monedaPrestamo==='USD'?recibido/trm:recibido*trm);
}
/** Lo que aún te deben, en la moneda del préstamo. */
function saldoPrestamo(p){
  const aplicado=(p.abonos||[]).reduce((s,a)=>s+(Number(a.aplicado)||0),0);
  return Math.max(0,_redondeo2(p.monto-aplicado));
}
/** Saldado: lo marcaste a mano, o lo que queda es menos que la unidad más pequeña (resto de redondeo). */
function prestamoSaldado(p){
  return !!p.saldado||saldoPrestamo(p)<(p.moneda==='USD'?0.01:1);
}
/** Total por cobrar en pesos (los préstamos en dólares se convierten con la TRM de referencia). */
function totalPorCobrarCOP(lista,trm){
  return lista.filter(p=>!prestamoSaldado(p)).reduce((s,p)=>s+(p.moneda==='USD'?saldoPrestamo(p)*trm:saldoPrestamo(p)),0);
}

// ─── Cuotas de un préstamo ──────────────────────────────────────────────────
// plan = {n, cada:'mes'|'15', primera:'YYYY-MM-DD', base}. `base` es lo que ya te habían pagado al
// armar el plan: las cuotas reparten solo lo que faltaba. No se guarda qué cuota está pagada: sale de
// comparar lo abonado con el calendario, así que los pagos parciales, adelantos y deshacer se acomodan solos.
function fechaDeCuota(plan,i){
  const [y,m,d]=plan.primera.split('-').map(Number);
  if(plan.cada==='15')return new Date(Date.UTC(y,m-1,d+15*i)).toISOString().slice(0,10);
  const ultimo=new Date(Date.UTC(y,m-1+i+1,0)).getUTCDate();
  return new Date(Date.UTC(y,m-1+i,Math.min(d,ultimo))).toISOString().slice(0,10);
}
/** Reparte un total en n partes (pesos enteros o centavos); la última absorbe la diferencia. */
function repartirEnCuotas(total,n,moneda){
  const u=moneda==='USD'?100:1, unidades=Math.round(total*u), parte=Math.floor(unidades/n);
  return Array.from({length:n},(_,i)=>(i<n-1?parte:unidades-parte*(n-1))/u);
}
function cuotasDePrestamo(p){
  const plan=p&&p.plan;
  if(!plan||!(plan.n>0)||!plan.primera)return[];
  const base=Number(plan.base)||0;
  const aplicado=(p.abonos||[]).reduce((s,a)=>s+(Number(a.aplicado)||0),0);
  let disponible=_redondeo2(aplicado-base); // negativo si se deshizo un cobro anterior al plan
  return repartirEnCuotas(_redondeo2(p.monto-base),plan.n,p.moneda).map((valor,i)=>{
    const cubierto=Math.min(valor,i?Math.max(0,disponible):disponible);
    disponible=_redondeo2(disponible-Math.max(0,cubierto));
    const falta=_redondeo2(valor-cubierto);
    return{num:i+1,de:plan.n,fecha:fechaDeCuota(plan,i),valor,falta,pagada:falta<(p.moneda==='USD'?0.01:1)};
  });
}
function proximaCuota(p){
  if(prestamoSaldado(p))return null;
  return cuotasDePrestamo(p).find(c=>!c.pagada)||null;
}
