import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { cargarFuente } from './helpers/cargar-fuente.js';

const ctx = cargarFuente(['js/bandeja.js']);
let fallos = 0;
const prueba = (nombre, f) => { try { f(); console.log('✓', nombre); } catch (e) { fallos = 1; console.log('✗', nombre, '\n ', e.message); } };
// Correos inventados con la misma forma que los reales
const fila = (origen, cuerpo, recibido = '2026-03-10T17:00:00Z') => ({ id: 'x', origen, cuerpo, recibido });
const davi = (producto, valor, clase, lugar, extra = ' ') => fila('davivienda',
  `DAVIVIENDA Apreciado(a) ANA: Le informamos que se ha registrado el siguiente movimiento de su ${producto} en ****1111: Fecha: 2026/03/09 Hora: 21:25:00 Valor Transacción: ${valor} Clase de Movimiento: ${clase}${extra}Lugar de Transacción: ${lugar} Atentamente, BANCO DAVIVIENDA S.A.`);
const leer = f => ctx.leerCorreo(f);

prueba('compra con tarjeta: monto, comercio, fecha del correo y producto', () => {
  const d = leer(davi('Tarjeta Crédito terminada', '12,300', 'Compra', 'Tienda Uno', ' . Respuesta: Aprobado(a) '));
  assert.deepStrictEqual([d.tipo, d.monto, d.comercio, d.fecha, d.ultimos4, d.esTarjeta], ['gasto', 12300, 'Tienda Uno', '2026-03-09', '1111', true]);
});
prueba('compra en ahorros', () => {
  const d = leer(davi('Cta de Ahorros terminada (o)', '$45,600', 'Compra en Establecimiento,', 'DROGUERIA'));
  assert.deepStrictEqual([d.tipo, d.monto, d.esTarjeta, d.ultimos4], ['gasto', 45600, false, '1111']);
});
prueba('abono es ingreso', () => assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$1,000,000', 'Abono Transferencia ACH,', '000000')).tipo, 'ingreso'));
prueba('pago de tarjeta no es un gasto nuevo', () => {
  assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$200,000', 'Descuento Pago Tarjeta de Credito,', 'App Davivienda')).tipo, 'pago-tarjeta');
  assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$200,000', 'Descuento en Internet,', 'PSE BANCO DAVIVIENDA SA')).tipo, 'pago-tarjeta');
});
prueba('transferencia sin comercio usa la clase', () => assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$78,000', 'Descuento Transferencia a una llave', 'App Davivienda')).comercio, 'Transferencia a una llave'));
prueba('compra rechazada se ignora', () => assert.strictEqual(leer(fila('davivienda', 'Compra rechazada Su tarjeta terminada en ****1111 está congelada')), null));
prueba('RappiCard, con punto de miles', () => {
  const d = leer(fila('rappicard', 'Detalle de tu transacción: Monto $23.450 Método de pago *2222 No. de autorización 1 Comercio Video Uno Fecha de la transacción 2026-03-09 08:00:00'));
  assert.deepStrictEqual([d.tipo, d.monto, d.comercio, d.fecha, d.ultimos4], ['gasto', 23450, 'Video Uno', '2026-03-09', '2222']);
});
const retiro = fila('payoneer', 'Detalles de la transferencia: Monto $1000.00 Número de referencia 1 Para (últimos 4 dígitos de la cuenta bancaria): 1111 Tasa de cambio 1 USD = 3400.5000 COP Desde: USD Balance Monto transferido a la cuenta bancaria 3400500.00 COP', '2026-03-09T03:00:00Z');
prueba('retiro de Payoneer: dólares, pesos, tasa y día de Bogotá', () => {
  const d = leer(retiro);
  assert.deepStrictEqual([d.tipo, d.monto, d.recibido, d.trm, d.destino4, d.fecha], ['retiro', 1000, 3400500, 3400.5, '1111', '2026-03-08']);
});
prueba('pago recibido en Payoneer', () => {
  const d = leer(fila('payoneer', 'Has recibido un nuevo pago: Monto $1500.00 Enviado por EMPRESA DEMO ID de pago 1'));
  assert.deepStrictEqual([d.tipo, d.monto, d.moneda, d.comercio], ['ingreso', 1500, 'USD', 'Pago de EMPRESA DEMO']);
});
prueba('el abono en el banco se reconoce como la llegada del retiro', () => {
  const abono = leer(davi('Cta de Ahorros terminada (o)', '$3,400,500', 'Abono Transferencia ACH,', '000000'));
  assert.strictEqual(ctx.retiroQueLlega(abono, [retiro]), true);
});
prueba('algo que no se entiende queda como ilegible', () => assert.strictEqual(leer(fila('davivienda', 'Clase de Movimiento: raro')).tipo, 'ilegible'));
prueba('avisa si ya hay un movimiento igual cerca de esa fecha', () => {
  const movs = [{ name: 'Café', amount: 12300, date: '2026-03-08' }];
  assert.strictEqual(ctx.posibleRepetido({ monto: 12300, fecha: '2026-03-09' }, movs).name, 'Café');
  assert.strictEqual(ctx.posibleRepetido({ monto: 12300, fecha: '2026-03-20' }, movs), null);
});
prueba('una clase que no conozco no se toma como gasto', () => assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$10,000', 'Nota Credito,', 'X')).tipo, 'duda'));
prueba('con respuesta distinta de aprobado se ignora', () => assert.strictEqual(leer(davi('Tarjeta Crédito terminada', '10,000', 'Compra', 'X', ' . Respuesta: Negado(a) ')), null));
prueba('una transferencia puede ser a una cuenta propia', () => assert.strictEqual(leer(davi('Cta de Ahorros terminada (o)', '$10,000', 'Descuento Transferencia', 'App Davivienda')).aCuenta, true));
prueba('el abono avisa aunque el retiro ya esté aprobado', () => {
  const abono = leer(davi('Cta de Ahorros terminada (o)', '$3,400,500', 'Abono Transferencia ACH,', '000000'));
  assert.ok(ctx.llegadaYaAnotada(abono, [{ cat: 'Transferencia', txType: 'ingreso', amount: 3400500, date: '2026-03-04' }]));
});
const extracto = (origen, asunto, cuerpo) => ({ ...fila(origen, cuerpo, '2026-03-26T18:00:00Z'), asunto });
prueba('extracto de Davivienda: pago mínimo, fecha límite y tarjeta', () => {
  const d = leer(extracto('davivienda', 'Extracto tarjeta de Crédito Banco Davivienda 20260324', 'su Tarjeta de Crédito *Visa,* terminada en *1111,* Pago mínimo $1,234,567 Fecha límite de pago 10/Abr/2026'));
  assert.deepStrictEqual([d.tipo, d.monto, d.limite, d.ultimos4], ['extracto', 1234567, '2026-04-10', '1111']);
});
prueba('extracto de RappiCard: toma el mínimo, no el alternativo ni el total', () => {
  const d = leer(extracto('rappicard', '¡Llegó el extracto de tu RappiCard!', 'Pago mínimo: *$ 765,432.10* Pago alternativo*: *$ 111,111.11* Pago total: *$ 999,999.99* Fecha límite de pago: *10 abr 2026*'));
  assert.deepStrictEqual([d.tipo, d.monto, d.limite], ['extracto', 765432.1, '2026-04-10']);
});
prueba('un extracto sin fecha queda como ilegible, nunca como gasto', () => assert.strictEqual(leer(extracto('davivienda', 'Extracto tarjeta', 'Pago mínimo $1,000')).tipo, 'ilegible'));
prueba('los archivos de la página no repiten nombres entre sí (uno repetido impide cargar el archivo entero)', () => {
  const raiz = new URL('../', import.meta.url);
  const archivos = [...fs.readFileSync(new URL('index.html', raiz), 'utf8').matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1]).filter(a => !a.includes('vendor'));
  new vm.Script(archivos.map(a => fs.readFileSync(new URL(a, raiz), 'utf8')).join('\n;\n'));
});
process.exit(fallos);
