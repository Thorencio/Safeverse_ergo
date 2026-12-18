// node pruebas.mjs — comprobaciones del motor (no se necesita para usar la app)
import assert from "node:assert/strict";
import { medir, reba, rebaCompleto, riesgos, sugerencias, avisosChile, nivelReba, direccion, SEGMENTOS, TAREAS } from "./ergonomia.js";
import { L } from "./analisis.js";
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const rad = (d) => d * Math.PI / 180;
// Esqueleto de perfil con ángulos conocidos; s = hacia dónde mira
function figura({ tronco = 0, cuello = 0, brazo = 0, codo = 0, rodilla = 0, muneca = 0, s = 1 }) {
  const P = Array.from({ length: 33 }, () => [500, 500]), vis = Array(33).fill(0.95);
  const arriba = (a, l) => [s * Math.sin(rad(a)) * l, -Math.cos(rad(a)) * l], mas = (p, v) => [p[0] + v[0], p[1] + v[1]];
  const K = [500, 500], H = mas(K, arriba(tronco, 200)), O = mas(H, arriba(tronco + cuello, 80));
  const dirB = 180 - brazo + tronco;                 // brazo colgando según el tronco, + adelante
  const C = mas(H, arriba(dirB, 110)), M = mas(C, arriba(dirB - codo, 100)), X = mas(M, arriba(dirB - codo + muneca, 40));
  const R = mas(K, arriba(180 - rodilla / 2, 150)), T = mas(R, arriba(180 + rodilla / 2, 150));
  const pon = (d, i, p) => { P[d] = p; P[i] = [...p]; };
  pon(L.CADERA_D, L.CADERA_I, K); pon(L.HOMBRO_D, L.HOMBRO_I, H); pon(L.OREJA_D, L.OREJA_I, O); pon(L.CODO_D, L.CODO_I, C); pon(L.MUNECA_D, L.MUNECA_I, M);
  pon(L.INDICE_D, L.INDICE_I, X); pon(L.RODILLA_D, L.RODILLA_I, R); pon(L.TOBILLO_D, L.TOBILLO_I, T); pon(L.TALON_D, L.TALON_I, mas(T, [-s * 15, 10])); pon(L.PUNTA_PIE_D, L.PUNTA_PIE_I, mas(T, [s * 45, 12]));
  P[L.NARIZ] = mas(O, [s * 20, 0]);
  return { P, vis };
}
for (const s of [1, -1]) for (const tronco of [-15, 0, 35, 75, 95]) for (const brazo of [-30, 10, 60, 120, 175]) for (const codo of [0, 80, 120]) for (const rodilla of [0, 45, 90]) {
  const { P, vis } = figura({ tronco, brazo, codo, rodilla, cuello: 25, muneca: 20, s });
  ok(direccion(P, vis) === s, "dirección");
  const m = medir({ vista: "sagital", lado: "derecho", pts: P, vis });
  for (const [k, v] of Object.entries({ tronco, brazo, antebrazo: codo, rodilla, cuello: 25, muneca: 20 })) ok(Math.abs(m[k].valor - v) < 0.01, `${k}: ${m[k].valor} ≠ ${v} (s=${s}, tronco ${tronco}, brazo ${brazo})`);
}
// Agachada mirando hacia las piernas (nariz detrás de la oreja): la dirección se mantiene
{ const { P, vis } = figura({ tronco: 80 }); P[L.NARIZ][0] = P[L.OREJA_D][0] - 20; ok(direccion(P, vis) === 1); }
// REBA: postura neutra = 1; peor caso = 15
const c0 = { carga: 0, sacudida: 0, agarre: 0, estatica: 0, repetitiva: 0, brusca: 0 };
const neutra = { tronco: 1, cuello: 1, apoyo: 1, rodilla: 0, brazo: 1, antebrazo: 1, muneca: 1 };
ok(rebaCompleto(neutra, {}, c0).total === 1);
ok(rebaCompleto({ tronco: 4, cuello: 2, apoyo: 2, rodilla: 2, brazo: 4, antebrazo: 2, muneca: 2 }, { tronco_giro: 1, cuello_giro: 1, brazo_abd: 1, hombro_alto: 1, muneca_giro: 1 }, { carga: 2, sacudida: 1, agarre: 3, estatica: 1, repetitiva: 1, brusca: 1 }).total === 15);
// Caso a mano: tronco 3, cuello 2, piernas 1 → A 4; brazo 3, antebrazo 2, muñeca 2 → B 5; C(4,5) = 5; +1 repetición = 6
{ const r = rebaCompleto({ tronco: 3, cuello: 2, apoyo: 1, rodilla: 0, brazo: 3, antebrazo: 2, muneca: 2 }, {}, { ...c0, repetitiva: 1 }); ok(r.A === 4 && r.B === 5 && r.C === 5 && r.total === 6); }
// Empeorar cualquier dato nunca baja el puntaje
const todas = (f) => { for (const t of [1,2,3,4]) for (const cu of [1,2]) for (const a of [1,2]) for (const r of [0,1,2]) for (const b of [1,2,3,4]) for (const an of [1,2]) for (const mu of [1,2]) f({ tronco: t, cuello: cu, apoyo: a, rodilla: r, brazo: b, antebrazo: an, muneca: mu }); };
todas((s) => { const b = rebaCompleto(s, {}, c0).total; for (const [k, d] of Object.entries(SEGMENTOS)) { if (s[k] < d.opciones.at(-1)[0]) ok(rebaCompleto({ ...s, [k]: s[k] + 1 }, {}, c0).total >= b, k); } });
// El rango con datos faltantes contiene el valor real
{ const cond = { kg: "8", agarre: "1", estatica: "no", repetitiva: "si" }; todas((s) => { const real = reba(s, {}, cond).min; const r = reba({ ...s, muneca: null, tronco: null }, {}, { ...cond, kg: "" }); ok(r.min <= real && real <= r.max && !r.completo); }); }
ok([1, 3, 7, 10, 11].map((x) => nivelReba(x).clave).join() === "inapreciable,bajo,medio,alto,muy_alto");
// Riesgos
ok(Object.values(riesgos(neutra, {}, { kg: "0", estatica: "no", repetitiva: "no", mano: "no", horas: "mas4", agarre: "0" })).every((r) => r.nivel === 0 && !r.provisional));
ok(riesgos({ ...neutra, brazo: 4 }, {}, { repetitiva: "si", horas: "mas4" }).hombro.nivel === 2);
ok(riesgos({ ...neutra, brazo: null }, {}, {}).hombro.provisional);
for (const t of Object.keys(TAREAS)) for (const b of [1, 4]) for (const tr of [1, 4]) {
  const s = { ...neutra, brazo: b, tronco: tr }, c = { repetitiva: "si", horas: "mas4", mano: "intensa", kg: "12", agarre: "2", estatica: "si" }, rz = riesgos(s, {}, c);
  ok(sugerencias(s, {}, c, t, rz).length >= 4, t);
}
ok(avisosChile({ kg: "22" })[0].texto.includes("20 kg")); ok(avisosChile({ kg: "26" })[0].texto.includes("25 kg")); ok(!avisosChile({ kg: "0" }).length);
console.log(`${n} comprobaciones correctas`);
