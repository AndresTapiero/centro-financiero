/**
 * Correo → bandeja «Por aprobar» del Centro Financiero.
 *
 * Va en TU cuenta de Google (script.google.com). Lee solo los correos de movimientos de
 * Davivienda, RappiCard y Payoneer, y los manda a tu bandeja. No borra ni marca nada.
 *
 * 1. script.google.com → Proyecto nuevo → pega este archivo.
 * 2. Configuración del proyecto → Propiedades del script → agrega CLAVE_BANDEJA con tu clave
 *    (sale de sql/bandeja.sql). No la escribas dentro del código.
 * 3. Ejecuta `probar`: solo muestra en el registro lo que mandaría. No envía nada.
 * 4. Ejecuta `instalar`: desde ahí revisa el correo cada 5 minutos.
 * Para detenerlo, ejecuta `desinstalar`.
 */

// Los dos son públicos (la app los trae en su código): solo identifican el proyecto.
const URL_BASE = 'https://mfixkkqtjyjcigeqhlvz.supabase.co';
const CLAVE_PUBLICA = 'sb_publishable_l9nDbU6-a3lB6RKWEXA8UQ_ndrUICBx';

// `dias`: cuánto hacia atrás se busca. Los extractos llegan una vez al mes, así que se recogen aunque sean
// de antes de instalar (`siempre`).
// `asunto` se revisa antes de leer el cuerpo, para no gastar la cuota de Gmail en correos que no sirven.
const FUENTES = [
  { origen: 'davivienda', remitente: 'banco_davivienda@davivienda.com', asunto: /./, cuerpo: /Clase de Movimiento/i },
  { origen: 'rappicard', remitente: 'noreply@rappicard.co', asunto: /resumen de transacci/i },
  { origen: 'payoneer', remitente: 'noreply@payoneer.com', asunto: /recibiste un pago|solicitud de retiro/i },
  { origen: 'davivienda', remitente: 'bancodavivienda@davivienda.com', asunto: /extracto tarjeta/i, dias: 20, siempre: true },
  { origen: 'rappicard', remitente: 'noreply@rappicard.co', asunto: /extracto de tu rappicard/i, dias: 20, siempre: true },
];

/** Quita enlaces y espacios de más: a la bandeja solo llega el texto que describe el movimiento. */
function limpiar(texto) {
  return texto.replace(/https?:\/\/\S+/g, ' ').replace(/[<>\[\]|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
}

/** `saltar` descarta por fecha o id ANTES de leer el cuerpo, para no gastar la cuota diaria de Gmail. */
function correosDeMovimientos(dias, saltar) {
  const salida = [];
  FUENTES.forEach(f => {
    GmailApp.search(`from:${f.remitente} newer_than:${f.dias || dias}d`, 0, 100).forEach(hilo => {
      // Gmail agrupa muchos avisos en un mismo hilo: se revisa correo por correo
      hilo.getMessages().forEach(m => {
        if (saltar && saltar(m, f)) return;
        // La dirección exacta: que aparezca en el NOMBRE de quien envía no cuenta
        const de = m.getFrom();
        const direccion = (de.match(/<([^<>]*)>\s*$/) || [null, de])[1].trim().toLowerCase();
        if (direccion !== f.remitente) return;
        const asunto = m.getSubject();
        if (!f.asunto.test(asunto)) return;
        const cuerpo = limpiar(m.getPlainBody());
        if (f.cuerpo && !f.cuerpo.test(cuerpo)) return;
        salida.push({ origen: f.origen, id: m.getId(), fecha: m.getDate(), asunto, cuerpo });
      });
    });
  });
  return salida.sort((a, b) => a.fecha - b.fecha);
}

function probar() {
  const correos = correosDeMovimientos(5);
  correos.forEach(c => Logger.log('[%s] %s · %s', c.origen, c.fecha, c.cuerpo.slice(0, 250)));
  Logger.log('%s correos de movimientos en los últimos 5 días. No se envió nada.', correos.length);
}

function revisarCorreo() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('CLAVE_BANDEJA');
  if (!clave) throw new Error('Falta la propiedad CLAVE_BANDEJA');
  const desde = Number(props.getProperty('DESDE') || 0);
  const enviados = JSON.parse(props.getProperty('ENVIADOS') || '[]');
  const yaEnviados = new Set(enviados);

  const saltar = (m, f) => yaEnviados.has(m.getId()) || (!f.siempre && m.getDate().getTime() < desde);
  correosDeMovimientos(4, saltar).forEach(c => {
    const r = UrlFetchApp.fetch(`${URL_BASE}/rest/v1/rpc/fin_bandeja_recibir`, {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: CLAVE_PUBLICA },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        p_clave: clave, p_origen: c.origen, p_id_correo: c.id,
        p_recibido: c.fecha.toISOString(), p_asunto: c.asunto, p_cuerpo: c.cuerpo,
      }),
    });
    if (r.getResponseCode() >= 300) throw new Error(`La base respondió ${r.getResponseCode()}: ${r.getContentText().slice(0, 200)}`);
    enviados.push(c.id);
    props.setProperty('ENVIADOS', JSON.stringify(enviados.slice(-300)));
  });
}

function instalar() {
  desinstalar();
  // Empieza por los de los últimos 2 días, para no llenar la bandeja con lo que ya registraste
  PropertiesService.getScriptProperties().setProperty('DESDE', String(Date.now() - 2 * 86400000));
  ScriptApp.newTrigger('revisarCorreo').timeBased().everyMinutes(5).create();
  revisarCorreo();
}

function desinstalar() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'revisarCorreo').forEach(t => ScriptApp.deleteTrigger(t));
}
