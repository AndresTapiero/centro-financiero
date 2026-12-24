// Tests: la página nunca se mezcla con estilos o código de otra versión
import { existsSync, readFileSync } from 'node:fs';
import { versionActual } from './helpers/version.js';
const raiz = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', raiz), 'utf8'), sw = readFileSync(new URL('service-worker.js', raiz), 'utf8');
const V = versionActual();
let failed = 0;
function test(n, ok, detalle) { console.log(`  ${ok ? '✓' : '✗'} ${n}${ok ? '' : '\n    → ' + detalle}`); if (!ok) failed++; }
const refs = [...html.matchAll(/(?:href|src)="((?:css|js)\/[^"]+)"/g)].map(m => m[1]);
const mal = refs.filter(r => !r.endsWith('?v=' + V));
test('index.html pide css y js con la versión actual', refs.length > 20 && !mal.length, 'corre ./version.sh — ' + mal.slice(0, 3));
test('el service worker usa la misma versión', sw.includes(`const VERSION = '${V}'`), 'corre ./version.sh');
const lista = [...sw.matchAll(/'\/centro-financiero\/((?:css|js)\/[^']+)'/g)].map(m => m[1]);
const faltan = refs.map(r => r.split('?')[0]).filter(r => !lista.includes(r));
test('todo lo que pide la página queda disponible sin internet', !faltan.length, String(faltan));
const imagenes = [...sw.slice(sw.indexOf('const IMAGENES'), sw.indexOf('.map(n')).matchAll(/'(\w+)'/g)].map(m => `img/${m[1]}.webp`);
const rotos = [...lista, ...imagenes, ...JSON.parse(readFileSync(new URL('manifest.json', raiz), 'utf8')).icons.map(i => i.src)].filter(f => !existsSync(new URL(f, raiz)));
test('no se guarda ningún archivo que no exista', !rotos.length, String(rotos));
if (failed) process.exit(1);
