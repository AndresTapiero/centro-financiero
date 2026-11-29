// Tests: cada categoría tiene ícono propio y el trazo contrasta con el fondo
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js']);
const COLORS = src.__eval('COLORS'), ICONO = src.__eval('ICONO_CATEGORIA'), colorSobre = src.__eval('colorSobre'), iconoCategoria = src.__eval('iconoCategoria');
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
test('toda categoría con color tiene ícono propio (no cae al genérico)', ()=>{
  const sin = Object.keys(COLORS).filter(c => !(ICONO[c] || ICONO[c.split(' · ')[0]]));
  if(sin.length) throw new Error('sin ícono: ' + sin.join(', '));
});
test('fondo claro → trazo oscuro; fondo oscuro → trazo blanco', ()=>{
  if(colorSobre('#A7F3D0') !== '#0F172A') throw new Error('menta debía llevar trazo oscuro');
  if(colorSobre('#B91C1C') !== '#fff') throw new Error('rojo oscuro debía llevar trazo blanco');
});
test('categoría desconocida usa el ícono genérico', ()=>{
  if(!iconoCategoria('Inventada', '#3B82F6').includes('#i-tag')) throw new Error('esperaba i-tag');
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
