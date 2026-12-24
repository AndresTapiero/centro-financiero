// Tests: hoja de selección, fechas rápidas de pendientes, estado de los topes y comparación entre ciclos
import { cargarFuente } from './helpers/cargar-fuente.js';
const s = cargarFuente(['js/constantes.js','js/filtros-busqueda.js','js/balances-formato.js','js/render-metricas.js','js/pendientes-transferencias.js','js/selectores.js']);
let failed = 0;
function test(n, f) { try { f(); console.log('  ✓ ' + n); } catch (e) { console.log(`  ✗ ${n}\n    → ${e.message}`); failed++; } }
function eq(a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
test('las filas llevan el título de su grupo solo al empezar', () => {
  const g = { tagName: 'OPTGROUP', label: 'Pesos' }, u = { tagName: 'OPTGROUP', label: 'Dólares' };
  const op = (value, parentElement) => ({ value, textContent: ' ' + value + ' ', parentElement });
  const f = s.filasDeSelect({ value: 'b', options: [op('a', g), op('b', g), op('c', u)] });
  eq(f.map(x => [x.texto, x.titulo, x.activa]), [['a', 'Pesos', false], ['b', '', true], ['c', 'Dólares', false]]);
});
test('fechas rápidas: cruzan el mes y no repiten el mismo día', () => {
  eq(s.fechasRapidas('2026-12-30'), [['Hoy', '2026-12-30'], ['Mañana', '2026-12-31'], ['En 8 días', '2027-01-07'], ['Fin de ciclo', '2027-01-25']]);
  eq(s.fechasRapidas('2026-12-24').map(x => x[0]), ['Hoy', 'Mañana', 'En 8 días']);
});
test('estado del tope: 80 % avisa, 100 % justo no es pasarse', () => {
  eq([79, 80, 100, 101].map(g => s.estadoTope(g, 100).clase), ['ok', 'warn', 'warn', 'over']);
  eq(s.estadoTope(100, 100).texto, 'Llegaste al tope');
});
test('sin gastos en el ciclo anterior no se inventa una subida', () => {
  eq([s.hayCicloAnterior([0, 0, 500]), s.hayCicloAnterior([0, 300, 500]), s.hayCicloAnterior([500])], [false, true, false]);
  eq(s.fraseComparacion(['2026-01', '2026-02'], [0, 500]), 'No hay gastos en el ciclo anterior para comparar.');
});
if (failed) process.exit(1);
