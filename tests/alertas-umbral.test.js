// Tests: avisos al acercarse (80%) o pasar (100%) el tope de una categoría
import { cargarFuente } from './helpers/cargar-fuente.js';
const src = cargarFuente(['js/constantes.js']);
const { nivelUmbral, calcularAlertasUmbral } = src;
let passed=0, failed=0;
function test(n,f){ try{ f(); console.log('  ✓ '+n); passed++; }catch(e){ console.log('  ✗ '+n+'\n    → '+e.message); failed++; } }
function eq(a,b){ if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
test('niveles: 79% no avisa, 80% cerca, 100% pasado', ()=>{ eq([nivelUmbral(79,100),nivelUmbral(80,100),nivelUmbral(100,100),nivelUmbral(150,100)],[0,1,2,2]); });
test('sin tope válido no hay nivel', ()=>eq(nivelUmbral(50,0),0));
test('avisa al cruzar a "cerca" y no repite', ()=>{
  const a=calcularAlertasUmbral({Mercado:85},{Mercado:100},{Mercado:0});
  eq(a.alertas.map(x=>[x.cat,x.nivel]),[['Mercado',1]]);
  eq(calcularAlertasUmbral({Mercado:90},{Mercado:100},a.nuevo).alertas,[]);
});
test('de "cerca" a "pasado" vuelve a avisar', ()=>{
  eq(calcularAlertasUmbral({Mercado:120},{Mercado:100},{Mercado:1}).alertas.map(x=>x.nivel),[2]);
});
test('un salto directo a pasado avisa solo una vez, como pasado', ()=>{
  eq(calcularAlertasUmbral({Mercado:130},{Mercado:100},{}).alertas.map(x=>x.nivel),[2]);
});
test('subir el tope baja el nivel guardado y permite avisar otra vez', ()=>{
  const s=calcularAlertasUmbral({Mercado:120},{Mercado:200},{Mercado:2});
  eq(s.alertas,[]); eq(s.nuevo,{Mercado:0});
  eq(calcularAlertasUmbral({Mercado:170},{Mercado:200},s.nuevo).alertas.map(x=>x.nivel),[1]);
});
console.log(`\n  ${passed} passed | ${failed} failed`);
if(failed) process.exit(1);
