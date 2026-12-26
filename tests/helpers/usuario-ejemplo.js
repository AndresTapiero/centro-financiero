// Usuario de ejemplo para las pruebas: lo que en la app llega de la base. Cifras inventadas.
(() => {
  const c = (slug, label, extra = {}) => ({ slug, label, currency: 'COP', account_type: 'debito', ...extra });
  registrarCuentas([
    c('nequi', 'Nequi', { saldo_minimo: 50000 }),
    c('debito', 'Davivienda', { saldo_minimo: 150000 }),
    c('nu', 'Nu cajitas', { rol: 'emergencia', saldo_minimo: 500000 }),
    c('lulo', 'Lulo (Ahorro Vivienda)', { rol: 'ahorro' }),
    c('arq', 'ARQ', { currency: 'USD' }),
    c('ontop', 'Ontop', { currency: 'USD' }),
    c('davtc', 'Davivienda TC', { account_type: 'credito', cupo: 10000000, deuda_pico: 5000000, dia_pago: 10 }),
    c('rappitc', 'Rappi Card', { account_type: 'credito', cupo: 8000000, deuda_pico: 5000000, dia_pago: 10 }),
  ]);
  // Sin orden en estas filas, se conserva el de la lista
  usarConfig({ diaCorte: 26, metaEmergencia: 7000000, usaReembolsos: true, etiquetaReembolso: 'TAM' });
  Object.assign(CAPS, {
    'Alimentación · Mercado': 800000, 'Alimentación · Comidas afuera · Entre semana': 200000,
    'Alimentación · Comidas afuera · Fin de semana': 300000, 'Deportes · Ciclismo': 150000, 'Servicios': 400000,
    'Salud': 1000000, 'Vehículo · Seguros': 600000, 'Vehículo · Gasolina': 150000, 'Vehículo · Taller': 200000,
    'Vehículo · Lavada': 50000, 'Vehículo · Parqueadero': 80000, 'Entretenimiento': 450000,
    'Suscripciones': 150000, 'Ropa': 200000, 'Tecnología': 200000, 'Hogar': 200000, 'Transporte': 150000,
    'Regalos': 100000, 'Arriendo': 1500000, 'Inversiones': 300000, 'Donación': 900000,
    'Turismo · Alojamiento': 300000, 'Turismo · Transporte': 200000, 'Turismo · Actividades': 150000,
    'Turismo · Alimentación': 150000, 'Turismo · Compras': 100000, 'Costos financieros · Intereses': 50000,
    'Costos financieros · Cuota de manejo': 60000, 'Costos financieros · Comisiones': 30000,
    'Costos financieros · 4x1000': 40000, 'Media · Cámaras': 300000, 'Media · Lentes': 300000,
    'Media · Iluminación': 200000, 'Media · Audio': 150000, 'Media · Accesorios': 150000,
  });
})();
