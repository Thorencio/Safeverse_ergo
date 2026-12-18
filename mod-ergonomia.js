/*
 * mod-ergonomia.js — Módulo "Ergonomía laboral": postura de trabajo en una foto, con REBA,
 * riesgo por zona del cuerpo y sugerencias para trabajo agrícola de temporada.
 * Agrega sus propias pantallas (#ergo y #ergo-eval) y usa la misma `api` que los demás módulos.
 */
import { api } from "./app.js";
import { FilesetResolver, PoseLandmarker } from "./vision_bundle.mjs";
import { L } from "./analisis.js";
import { vistaSugerida } from "./articular.js";
import { esqueleto, arco, grosorBase, PUNTOS_CUERPO } from "./dibujo-angulos.js";
import { documento, nuevaSesion, esc, num, csv, tabla } from "./informe.js";
import { medir, reba, riesgos, sugerencias, avisosChile, nivelReba, cercaDelCorte, SEGMENTOS, ZONAS, NIVELES, TAREAS, PUNTOS_LADO, VERSION_ERGO } from "./ergonomia.js";

const $ = (s) => document.querySelector(s);
const VOLVER = `<button class="icono volver" data-ergo-volver aria-label="Volver"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>`;
const ops = (nombre, lista, tipo = "radio") => lista.map(([v, t]) => `<label class="ergo-op"><input type="${tipo}" name="${nombre}" value="${v}"><span>${t}</span></label>`).join("");
const COLOR = ["#2FBF71", "#F2A93B", "#FF5A5F"];
const MOLESTIAS = Object.entries(ZONAS).map(([k, z]) => [k, z.nombre]);

// ------------------------------------------------------------------ Pantallas
document.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("ergonomia.css", import.meta.url).href}">`);
($("#reporte") || document.body.firstElementChild).insertAdjacentHTML("beforebegin", `
<section id="ergo" class="pantalla claro" aria-labelledby="t-ergo">
  <header class="cabecera">${VOLVER}<div class="ergo-marca"><img src="logo-safeverse.svg" alt="" width="22" height="31"><h2 id="t-ergo">Ergonomía laboral</h2></div><span></span></header>
  <div class="desplazable">
    <h3 class="ergo-tit">¿Qué tarea está haciendo la trabajadora?</h3>
    <p class="ayuda">Elige la tarea y agrega una foto tomada de costado, con el cuerpo completo. La foto no sale de este dispositivo.</p>
    <fieldset class="ergo-tareas" id="ergo-tareas"><legend hidden>Tarea</legend>${ops("ergo-tarea", Object.entries(TAREAS))}</fieldset>
    <div class="acciones-fuente">
      <label class="btn primario">Tomar foto<input id="ergo-in-foto" type="file" accept="image/*" capture="environment" hidden></label>
      <label class="btn">Elegir de la galería<input id="ergo-in-galeria" type="file" accept="image/*" multiple hidden></label>
    </div>
    <div id="ergo-lista" class="grid"></div>
    <details class="que-hace" id="ergo-registro"><summary>Datos para el informe</summary>
      <label class="campo">Código de la trabajadora (evita usar el nombre)<input id="er-codigo" autocomplete="off" placeholder="Ej.: T-014"></label>
      <label class="campo">Predio o empresa<input id="er-predio" autocomplete="off"></label>
      <label class="campo">Evaluador o evaluadora<input id="er-evaluador" autocomplete="name"></label>
      <label class="campo">Observaciones<input id="er-obs" autocomplete="off"></label>
      <label class="ergo-check"><input type="checkbox" id="er-consent">La trabajadora autorizó la foto y la evaluación</label>
    </details>
    <details class="que-hace"><summary>Cómo funciona y qué límites tiene</summary>
      <p class="que-hace-t">Qué hace</p><ul><li>Mide los ángulos del cuerpo en la foto y calcula el puntaje REBA, un método conocido para evaluar posturas de trabajo.</li><li>Ordena las zonas del cuerpo con mayor exposición, indica qué lesiones se asocian a ella y sugiere cambios.</li></ul>
      <p class="que-hace-t">Qué no hace</p><ul><li>No diagnostica ni predice si una persona se va a enfermar.</li><li>No reemplaza el Protocolo TMERT del MINSAL ni la evaluación de un profesional.</li><li>Una foto muestra un instante: evalúa la postura más exigente y también la más frecuente.</li></ul>
    </details>
  </div>
  <div class="pie-fijo" id="ergo-pie" hidden><button id="ergo-reporte" class="btn primario grande">Generar informe</button></div>
</section>
<section id="ergo-eval" class="pantalla claro" aria-labelledby="t-ergo-ev">
  <header class="cabecera">${VOLVER}<h2 id="t-ergo-ev">Evaluación</h2><button id="ergo-borrar" class="btn texto">Borrar</button></header>
  <div class="desplazable">
    <div class="ergo-foto">
      <div class="lienzo-caja" id="ergo-caja"><canvas id="ergo-canvas" role="img" aria-label="Foto con la postura marcada"></canvas></div>
      <div id="ergo-estado" role="status"></div>
      <div class="barra-herr">
        <button class="btn chico" data-modo="mover" aria-pressed="false">Mover puntos</button>
        <button class="btn chico" data-modo="recuadro" aria-pressed="false">Marcar persona</button>
        <button class="btn chico" data-modo="tapar" aria-pressed="false">Tapar un rostro</button>
      </div>
      <p id="ergo-ayuda" class="ayuda" hidden></p>
      <div class="barra-herr">
        <div class="selector" role="radiogroup" aria-label="Vista" id="ergo-vista"><button role="radio" data-v="sagital">De costado</button><button role="radio" data-v="frontal">De frente</button></div>
        <div class="selector" role="radiogroup" aria-label="Lado evaluado" id="ergo-lado"><button role="radio" data-v="izquierdo">Lado izq.</button><button role="radio" data-v="derecho">Lado der.</button></div>
      </div>
      <div id="ergo-resultado" aria-live="polite"></div>
    </div>
    <div>
      <h3 class="ergo-h" style="margin-top:12px">Postura</h3>
      <p class="ayuda" style="margin-left:0">Revisa lo que midió la app y corrígelo si no coincide con lo que ves.</p>
      <div id="ergo-segs"></div>
      <h3 class="ergo-h">Condiciones de la tarea</h3>
      <p class="ayuda" style="margin-left:0">La foto no las muestra. Pregunta u observa la tarea por unos minutos.</p>
      <form id="ergo-cond" onsubmit="return false">
        <fieldset class="ergo-campo"><legend>Horas al día en esta tarea</legend><div class="ergo-ops">${ops("horas", [["menos2", "Menos de 2"], ["2a4", "2 a 4"], ["mas4", "Más de 4"]])}</div></fieldset>
        <fieldset class="ergo-campo"><legend>¿Repite los mismos movimientos más de 4 veces por minuto?</legend><div class="ergo-ops">${ops("repetitiva", [["si", "Sí"], ["no", "No"]])}</div></fieldset>
        <fieldset class="ergo-campo"><legend>¿Mantiene la postura quieta más de 1 minuto?</legend><div class="ergo-ops">${ops("estatica", [["si", "Sí"], ["no", "No"]])}</div></fieldset>
        <fieldset class="ergo-campo"><legend>Peso que levanta o sostiene<small>Escribe 0 si no maneja carga.</small></legend><label class="ergo-kg"><input name="kg" inputmode="decimal" aria-label="Peso en kilos" maxlength="5">kg</label></fieldset>
        <fieldset class="ergo-campo"><legend>Agarre de la carga o herramienta</legend><div class="ergo-ops">${ops("agarre", [["0", "Bueno, con asa"], ["1", "Aceptable"], ["2", "Malo"], ["3", "Sin agarre seguro"]])}</div></fieldset>
        <fieldset class="ergo-campo"><legend>Fuerza de la mano al cortar, apretar o tirar</legend><div class="ergo-ops">${ops("mano", [["no", "Poca"], ["moderada", "Moderada"], ["intensa", "Mucha"]])}</div></fieldset>
        <fieldset class="ergo-campo"><legend>También ocurre</legend>
          <label class="ergo-check"><input type="checkbox" name="sacudida">Tirones o fuerza brusca</label>
          <label class="ergo-check"><input type="checkbox" name="brusca">Cambios rápidos y amplios de postura, o piso inestable</label>
          <label class="ergo-check"><input type="checkbox" name="vibracion">Herramienta que vibra</label></fieldset>
        <fieldset class="ergo-campo"><legend>¿Tiene dolor o molestias ahora?<small>Opcional. Es información de salud: regístrala solo si ella está de acuerdo.</small></legend><div class="ergo-ops">${ops("molestias", MOLESTIAS, "checkbox")}</div></fieldset>
      </form>
      <h3 class="ergo-h">Riesgo por zona del cuerpo</h3>
      <p class="ayuda" style="margin-left:0">Índice orientativo, no validado. Muestra lesiones asociadas a esta exposición; no es un diagnóstico.</p>
      <div id="ergo-zonas"></div>
      <h3 class="ergo-h">Sugerencias</h3>
      <div id="ergo-sug"></div>
    </div>
  </div>
  <div class="pie-fijo"><button id="ergo-listo" class="btn primario grande">Ver informe</button></div>
</section>`);

// ------------------------------------------------------------------ Estado
const evals = [];
let tarea = null, actual = null, modo = null, gesto = null, nEval = 0, detector = null;

async function obtenerDetector() {
  detector ||= (async () => {
    const fs = await FilesetResolver.forVisionTasks(new URL(".", import.meta.url).href.replace(/\/$/, ""));
    let ultimo;
    for (const modelo of ["heavy", "full"]) for (const delegate of ["GPU", "CPU"]) {
      try {
        const d = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: api.MODELOS[modelo], delegate }, runningMode: "IMAGE", numPoses: 6, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 });
        d.modelo = modelo; return d;
      } catch (e) { ultimo = e; }
    }
    throw ultimo;
  })();
  try { return await detector; } catch (e) { detector = null; throw e; }
}

const persona = (lm, f) => {
  const pts = lm.map(f), vis = lm.map((l) => l.visibility ?? 0);
  const v = vistaSugerida(pts, vis) || "sagital";
  const suma = (S) => [S.H, S.C, S.M, S.K, S.R].reduce((a, i) => a + vis[i], 0);
  return { pts, orig: pts.map((p) => [...p]), vis, ajustados: new Set(), vista: v, lado: suma(PUNTOS_LADO.derecho) >= suma(PUNTOS_LADO.izquierdo) ? "derecho" : "izquierdo", manual: {}, mods: {}, confirmada: true };
};
const caja = (p) => {
  const q = PUNTOS_CUERPO.map((i) => p.pts[i]), xs = q.map((a) => a[0]), ys = q.map((a) => a[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const alto = (p) => { const b = caja(p); return Math.hypot(b[2] - b[0], b[3] - b[1]); };

async function agregar(archivo) {
  const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const c = await api.aJPEG(bmp, bmp.width, bmp.height); bmp.close?.();
  const ev = { id: `ergo_${++nEval}`, ...c, tarea: tarea || "otra", url: URL.createObjectURL(c.blob), estado: "analizando", personas: [], sel: -1, cond: {}, molestias: [], tapados: [], imagen: await createImageBitmap(c.blob) };
  evals.push(ev); renderLista();
  return ev;
}
const media = (p) => [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I, L.CODO_D, L.CODO_I, L.RODILLA_D, L.RODILLA_I].reduce((a, i) => a + p.vis[i], 0);
const largoTronco = (p) => { const S = PUNTOS_LADO[p.lado]; return Math.hypot(p.pts[S.H][0] - p.pts[S.K][0], p.pts[S.H][1] - p.pts[S.K][1]); };
/** ¿Dos detecciones son la misma persona? Compara hombros, caderas y orejas, en largos de tronco. */
function misma(p, q) {
  const ids = [L.OREJA_D, L.OREJA_I, L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I];
  const d = ids.reduce((a, i) => a + Math.hypot(p.pts[i][0] - q.pts[i][0], p.pts[i][1] - q.pts[i][1]), 0) / ids.length;
  return d < 0.4 * Math.max(largoTronco(p), largoTronco(q));
}
function sinRepetir(lista) {
  const out = [];
  for (const p of lista.filter((x) => [L.HOMBRO_D, L.HOMBRO_I].some((i) => x.vis[i] >= 0.5)).sort((a, b) => media(b) - media(a))) if (!out.some((q) => misma(p, q))) out.push(p);
  return out.sort((a, b) => caja(a)[0] - caja(b)[0]);
}
function detectarEn(d, ev, [a, b, w, h]) {
  const k = Math.min(3, 1000 / Math.max(w, h)), cv = document.createElement("canvas");
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  cv.getContext("2d").drawImage(ev.imagen, a, b, w, h, 0, 0, cv.width, cv.height);
  return (d.detect(cv).landmarks || []).map((lm) => persona(lm, (l) => [a + l.x * w, b + l.y * h]));
}
async function analizar(ev) {
  try {
    const d = await obtenerDetector(); ev.modelo = d.modelo;
    // El modelo suele ver solo a la persona más erguida: se busca también por zonas de la imagen.
    const c = Math.min(ev.w, ev.h), largo = Math.max(ev.w, ev.h) - c, zonas = [[0, 0, ev.w, ev.h]];
    if (largo > c * 0.1) for (const f of [0, 0.5, 1]) zonas.push(ev.w > ev.h ? [largo * f, 0, c, c] : [0, largo * f, c, c]);
    let todas = [];
    for (const z of zonas) { todas = todas.concat(detectarEn(d, ev, z)); await new Promise((r) => setTimeout(r)); }
    ev.personas = sinRepetir(todas);
    ev.sel = ev.personas.length === 1 ? 0 : -1;      // con varias personas, elige quien evalúa
    ev.estado = ev.personas.length ? "listo" : "sin_persona";
  } catch (e) { console.error(e); ev.estado = "error"; }
  renderLista(); if (actual === ev) renderTodo();
}

/** Busca a la persona dentro de un recuadro; si no la encuentra, deja un esqueleto para ubicar a mano. */
async function buscarEn(ev, [x0, y0, x1, y1]) {
  // Primero el recuadro exacto (deja fuera a quien esté al lado); si no hay nadie, con más margen.
  const error = (p) => { const c = caja(p); return (Math.abs(c[0] - x0) + Math.abs(c[2] - x1)) / (x1 - x0) + (Math.abs(c[1] - y0) + Math.abs(c[3] - y1)) / (y1 - y0) - media(p) * 0.05; };
  let nueva = null;
  try {
    const d = await obtenerDetector(); ev.modelo = d.modelo;
    for (const m of [0, 0.15]) {
      const mx = (x1 - x0) * m, my = (y1 - y0) * m, a = Math.max(0, x0 - mx), b = Math.max(0, y0 - my);
      const cand = detectarEn(d, ev, [a, b, Math.min(ev.w, x1 + mx) - a, Math.min(ev.h, y1 + my) - b]).filter((p) => error(p) < 1.6);
      nueva = cand.sort((p, q) => error(p) - error(q))[0] || null;
      if (nueva) break;
    }
  } catch (e) { console.error(e); }
  if (nueva) {
    const j = ev.personas.findIndex((p) => misma(p, nueva));
    if (j >= 0) { ev.personas[j] = nueva; ev.sel = j; } else ev.sel = ev.personas.push(nueva) - 1;
    api.toast("Persona encontrada. Revisa los puntos.");
  } else { plantilla(ev, [x0, y0, x1, y1]); }
  ev.estado = "listo"; renderTodo(); renderLista();
}
function plantilla(ev, [x0, y0, x1, y1]) {
  const en = (x, y) => [x0 + (x1 - x0) * x, y0 + (y1 - y0) * y], pts = Array.from({ length: 33 }, () => en(0.5, 0.06)), T = [];
  const pon = (i, x, y) => { pts[i] = en(x, y); T.push(i); };
  const S = PUNTOS_LADO.derecho;      // solo el lado que se evalúa: menos puntos que ubicar
  for (const [i, x, y] of [[S.O, .5, .08], [S.H, .48, .22], [S.C, .5, .36], [S.M, .62, .46], [S.X, .68, .5], [S.K, .48, .52], [S.R, .5, .74], [S.T, .47, .94], [L.TALON_D, .44, .97], [L.PUNTA_PIE_D, .6, .99]]) pon(i, x, y);
  const vis = Array(33).fill(0); T.forEach((i) => { vis[i] = 1; });
  ev.sel = ev.personas.push({ pts, orig: pts.map((p) => [...p]), vis, ajustados: new Set(T), vista: "sagital", lado: "derecho", manual: {}, mods: {}, confirmada: false, aMano: true }) - 1;
  ponerModo("mover");
}

// ------------------------------------------------------------------ Cálculo
function evaluar(ev) {
  const p = ev.personas[ev.sel] || (ev.vacia ||= { manual: {}, mods: {}, vacia: true });
  const m = p.pts && p.confirmada ? medir(p) : {}, seg = {}, origen = {};
  for (const [k, d] of Object.entries(SEGMENTOS)) {
    if (p.manual[k] != null) { seg[k] = p.manual[k]; origen[k] = "evaluador"; }
    else if (m[k] && d.de) { seg[k] = d.de(m[k].valor); origen[k] = "foto"; }
    else seg[k] = null;
  }
  const mods = { ...p.mods };
  if (mods.tronco_giro === undefined && m.tronco_lateral && Math.abs(m.tronco_lateral.valor) > 10) mods.tronco_giro = true;
  if (mods.brazo_abd === undefined && p.vista === "frontal" && m.brazo?.valor > 20) mods.brazo_abd = true;
  const r = reba(seg, mods, ev.cond), rz = riesgos(seg, mods, ev.cond);
  const molestias = ev.molestias.map((k) => ZONAS[k].nombre.toLowerCase());
  return { p, m, seg, mods, origen, reba: r, rz, sug: sugerencias(seg, mods, ev.cond, ev.tarea, rz), avisos: avisosChile(ev.cond, molestias), molestias };
}
const textoReba = (r) => (r.min === r.max ? String(r.min) : `${r.min} a ${r.max}`);
function nivelTexto(r) {
  const a = nivelReba(r.min), b = nivelReba(r.max);
  return a.clave === b.clave ? a.nombre : `${a.nombre} a ${b.nombre.toLowerCase()}`;
}

// ------------------------------------------------------------------ Dibujo
const canvas = $("#ergo-canvas");
function rostros(ev) {
  const c = ev.personas.filter((p) => !p.aMano || p.confirmada).map((p) => {
    const ids = p.aMano ? [L.OREJA_D] : [L.NARIZ, L.OREJA_D, L.OREJA_I, L.OJO_D, L.OJO_I], q = ids.map((i) => p.pts[i]);
    const x = q.reduce((s, a) => s + a[0], 0) / q.length, y = q.reduce((s, a) => s + a[1], 0) / q.length;
    const tr = largoTronco(p);
    return [x, y, Math.max(1.5 * Math.max(...q.map((a) => Math.hypot(a[0] - x, a[1] - y))), tr * 0.28, ev.w * 0.02)];
  });
  return c.concat(ev.tapados);
}
function tapar(g, ev, k) {
  for (const [x, y, r] of rostros(ev)) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 5;
    const c = cv.getContext("2d"); c.drawImage(ev.imagen, x - r, y - r, 2 * r, 2 * r, 0, 0, 5, 5);
    g.save(); g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7); g.clip();
    g.fillStyle = "#8a929a"; g.fill(); g.imageSmoothingEnabled = false;
    g.drawImage(cv, (x - r) * k, (y - r) * k, 2 * r * k, 2 * r * k); g.restore();
  }
}
function pintar(cv, ev, k = 1, conUI = true) {
  const g = cv.getContext("2d"), w = cv.width;
  g.drawImage(ev.imagen, 0, 0, cv.width, cv.height);
  tapar(g, ev, k);
  const p = ev.personas[ev.sel];
  if (conUI && ev.personas.length > 1) ev.personas.forEach((q, i) => {
    if (i === ev.sel) return;
    const b = caja(q).map((v) => v * k);
    g.save(); g.strokeStyle = "#fff"; g.lineWidth = grosorBase(w); g.setLineDash([w / 60, w / 90]); g.shadowColor = "#000"; g.shadowBlur = 4; g.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.restore();
  });
  if (!p) return;
  const E = evaluar(ev), P = p.pts.map(([x, y]) => [x * k, y * k]), S = PUNTOS_LADO[p.lado], G = grosorBase(w);
  const visibles = p.vis.map((v, i) => (PUNTOS_CUERPO.includes(i) ? v : 0));
  esqueleto(g, P, visibles, w, { ajustados: p.ajustados, puntos: modo === "mover" && conUI });
  const ve = (i) => p.vis[i] >= 0.5 || p.ajustados.has(i);
  const hueso = (a, b, z) => {
    if (!ve(a) || !ve(b)) return;
    for (const [c, l] of [["rgba(0,0,0,.55)", G * 3.4], [COLOR[E.rz[z].nivel], G * 2.2]]) { g.save(); g.strokeStyle = c; g.lineWidth = l; g.lineCap = "round"; g.beginPath(); g.moveTo(...P[a]); g.lineTo(...P[b]); g.stroke(); g.restore(); }
  };
  if (p.confirmada) {
    hueso(S.H, S.O, "cuello"); hueso(S.K, S.H, "lumbar"); hueso(S.H, S.C, "hombro"); hueso(S.C, S.M, "codo"); hueso(S.M, S.X, "muneca"); hueso(S.K, S.R, "rodilla"); hueso(S.R, S.T, "rodilla");
    const oc = [], esc2 = (q) => [q[0] * k, q[1] * k];
    for (const [s, z] of [["tronco", "lumbar"], ["brazo", "hombro"], ["rodilla", "rodilla"]]) {
      const a = E.m[s]; if (!a || Math.abs(a.valor) < 5) continue;
      const c = COLOR[E.rz[z].nivel];
      arco(g, { vertice: esc2(a.vertice), ref: esc2(a.ref), rayo: esc2(a.rayo), valor: a.valor }, w, { color: c, relleno: "rgba(255,255,255,.2)", ocupados: oc, texto: `${Math.round(Math.abs(a.valor))}°` });
    }
  }
  if (conUI && gesto?.tipo === "recuadro") { const [a, b, c, d] = gesto.r; g.save(); g.strokeStyle = "#25DE9C"; g.lineWidth = G * 1.5; g.strokeRect(a, b, c - a, d - b); g.restore(); }
}
let pend = false;
const dibujar = () => { if (!pend && actual) { pend = true; requestAnimationFrame(() => { pend = false; if (actual) pintar(canvas, actual); }); } };

// ------------------------------------------------------------------ Render
function renderLista() {
  $("#ergo-lista").innerHTML = evals.map((ev, i) => {
    let info;
    if (ev.estado === "analizando") info = `<div class="linea-qc">Analizando…</div>`;
    else if (ev.personas.length > 1 && ev.sel < 0) info = `<div class="linea-qc mal">Elige a la trabajadora</div>`;
    else { const r = evaluar(ev).reba; info = `<span class="niv ${r.completo ? `n${nivelReba(r.min).color}` : "nx"}">REBA ${textoReba(r)}</span>${r.completo ? "" : `<div class="causa">Faltan ${r.faltan.length} datos</div>`}`; }
    return `<article class="tarjeta" data-id="${ev.id}"><button class="foto" aria-label="Abrir evaluación ${i + 1}"><img src="${ev.url}" alt=""></button><div class="info"><b>${i + 1}. ${esc(TAREAS[ev.tarea].split(/[:(]/)[0])}</b>${info}</div></article>`;
  }).join("");
  $("#ergo-pie").hidden = !evals.length;
}
function renderSegs(ev) {
  const E = evaluar(ev);
  $("#ergo-segs").innerHTML = Object.entries(SEGMENTOS).map(([k, d]) => {
    const a = E.m[k], v = E.seg[k];
    const notas = [a && cercaDelCorte(k, a.valor) && E.origen[k] === "foto" ? "Está cerca del límite entre dos opciones: confírmala mirando la foto." : "",
      a && a.confianza < 0.7 ? "El punto se ve poco; confirma." : "", k === "muneca" && a ? "La medida de la muñeca es la menos precisa." : "", E.origen[k] === "evaluador" && a ? "Corregido a mano." : ""].filter(Boolean).join(" ");
    return `<div class="seg"><b id="sg-${k}">${d.nombre}</b><span class="ang${a ? "" : " no"}">${a ? `${Math.round(a.valor)}°` : d.de ? "no se ve en la foto" : ""}</span>
      <select data-seg="${k}" aria-labelledby="sg-${k}" class="${v == null ? "falta" : ""}"><option value="" ${v == null ? "selected" : ""} ${a ? "" : "disabled"}>${a ? "Usar lo medido" : "Elige lo que ves"}</option>${d.opciones.map(([n, t]) => `<option value="${n}" ${v === n ? "selected" : ""}>${t}</option>`).join("")}</select>
      ${notas ? `<p class="nota">${notas}</p>` : ""}${d.mods.length ? `<div class="mods">${d.mods.map(([id, t]) => `<label class="ergo-check"><input type="checkbox" data-mod="${id}" ${E.mods[id] ? "checked" : ""}>${t}</label>`).join("")}</div>` : ""}</div>`;
  }).join("");
}
function renderResultado(ev) {
  const E = evaluar(ev), r = E.reba, nv = nivelReba(r.min), mismo = nv.clave === nivelReba(r.max).clave;
  $("#ergo-resultado").innerHTML = `<div class="ergo-res ${mismo ? `n${nv.color}` : ""}"><span class="n">${textoReba(r)}</span><div><b>Riesgo ${nivelTexto(r).toLowerCase()} (REBA)</b><p>${r.completo || mismo ? nv.accion : "Rango posible con lo que falta."}</p></div></div>
    ${r.completo ? "" : `<p class="ayuda" style="margin-left:0">Falta: ${r.faltan.join(", ")}.</p>`}`;
  const zs = Object.values(E.rz).sort((a, b) => b.puntos - a.puntos);
  $("#ergo-zonas").innerHTML = zs.map((z) => `<div class="zona"><div class="zona-cab"><b>${z.nombre}</b><span class="niv ${z.provisional && !z.nivel ? "nx" : `n${z.nivel}`}">${z.provisional ? (z.nivel ? `Al menos ${NIVELES[z.nivel].toLowerCase()}` : "Faltan datos") : NIVELES[z.nivel]}</span></div>
    ${z.factores.length ? `<p class="por">Por: ${z.factores.join(", ")}.</p>` : ""}${z.nivel ? `<p>Se asocia a ${z.trastornos.join(", ")}.</p>` : ""}</div>`).join("");
  $("#ergo-sug").innerHTML = E.avisos.map((a) => `<div class="ergo-aviso${a.grave ? " grave" : " neutro"}">${esc(a.texto)}</div>`).join("") +
    (E.sug.length ? `<ul class="sug">${E.sug.slice(0, 7).map((s) => `<li>${esc(s.texto)}<small>${s.zona}, ${s.tipo.toLowerCase()}</small></li>`).join("")}</ul>${E.sug.length > 7 ? `<p class="ayuda" style="margin-left:0">El informe incluye ${E.sug.length - 7} más.</p>` : ""}` : `<p class="ayuda" style="margin-left:0">Completa la postura y las condiciones para ver sugerencias.</p>`);
}
function renderEstado(ev) {
  const p = ev.personas[ev.sel]; let h = "";
  if (ev.estado === "analizando") h = `<div class="ergo-aviso neutro">Analizando la postura. La primera vez se descarga el modelo y puede tardar.</div>`;
  else if (ev.estado === "error") h = `<div class="ergo-aviso">No se pudo cargar el modelo. Revisa la conexión, o usa Marcar persona para ubicar los puntos a mano.<button class="btn chico" data-reintentar>Reintentar</button></div>`;
  else if (ev.estado === "sin_persona") h = `<div class="ergo-aviso">No se detectó a nadie. Toca Marcar persona y encierra a la trabajadora.</div>`;
  else if (p && !p.confirmada) h = `<div class="ergo-aviso">No se detectó el cuerpo en ese recuadro. Arrastra cada punto a su articulación.<button class="btn chico" data-confirmar>Los puntos están listos</button></div>`;
  else if (!p) h = `<div class="ergo-aviso"><b>Se detectaron ${ev.personas.length} personas.</b> Toca en la foto el recuadro de la trabajadora que vas a evaluar. Si no tiene recuadro, usa Marcar persona.</div>`;
  else h = `<div class="ergo-aviso neutro">Revisa que las líneas de color estén sobre la trabajadora correcta y sigan su cuerpo. ${ev.personas.length > 1 ? "Para cambiar, toca otro recuadro." : "Si no, usa Marcar persona."} Si queda un rostro visible, usa Tapar un rostro.</div>`;
  if (p?.confirmada && p.vista === "frontal") h += `<div class="ergo-aviso">De frente no se pueden medir la inclinación del tronco, el cuello ni las rodillas. Elígelas a mano o agrega una foto de costado.</div>`;
  $("#ergo-estado").innerHTML = h;
}
function renderTodo() {
  const ev = actual; if (!ev) return;
  const p = ev.personas[ev.sel];
  $("#t-ergo-ev").textContent = TAREAS[ev.tarea].split(/[:(]/)[0];
  if (canvas.width !== ev.w || canvas.height !== ev.h) { canvas.width = ev.w; canvas.height = ev.h; }
  canvas.classList.toggle("toca", ev.personas.length > 1);
  for (const [id, v] of [["#ergo-vista", p?.vista], ["#ergo-lado", p?.lado]]) { $(id).hidden = !p || !!p.aMano; $(id).querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.v === v))); }
  renderEstado(ev); renderSegs(ev); renderResultado(ev); dibujar();
}
function abrir(ev) {
  actual = ev; ponerModo(null);
  const f = $("#ergo-cond"); f.reset();
  for (const [k, v] of Object.entries(ev.cond)) { const el = f.elements[k]; if (!el) continue; if (el.type === "checkbox") el.checked = !!v; else el.value = v; }
  f.querySelectorAll("[name=molestias]").forEach((c) => { c.checked = ev.molestias.includes(c.value); });
  renderTodo();
}

// ------------------------------------------------------------------ Eventos
$("#ergo-tareas").addEventListener("change", (e) => { tarea = e.target.value; });
for (const id of ["#ergo-in-foto", "#ergo-in-galeria"]) {
  $(id).addEventListener("click", (e) => { if (!tarea) { e.preventDefault(); api.toast("Primero elige la tarea."); $("#ergo-tareas").scrollIntoView({ block: "center" }); } });
  $(id).addEventListener("change", async (e) => {
    const fs = [...e.target.files], nuevas = []; e.target.value = "";
    for (const f of fs) { try { nuevas.push(await agregar(f)); } catch (err) { console.error(err); api.toast(`No se pudo leer ${f.name}.`); } }
    if (nuevas.length === 1) { abrir(nuevas[0]); api.ir("ergo-eval"); }
    for (const ev of nuevas) { await new Promise((r) => setTimeout(r, 60)); await analizar(ev); }
  });
}
$("#ergo-lista").addEventListener("click", (e) => { const ev = evals.find((x) => x.id === e.target.closest(".tarjeta")?.dataset.id); if (ev) { abrir(ev); api.ir("ergo-eval"); } });
document.querySelectorAll("[data-ergo-volver]").forEach((b) => b.addEventListener("click", () => history.back()));
$("#ergo-borrar").addEventListener("click", () => {
  if (!actual || !confirm("¿Borrar esta evaluación?")) return;
  evals.splice(evals.indexOf(actual), 1); URL.revokeObjectURL(actual.url); actual = null; history.back();
});
$("#ergo-estado").addEventListener("click", (e) => {
  if (e.target.closest("[data-reintentar]")) { const ev = actual; ev.estado = "analizando"; renderTodo(); analizar(ev); }
  if (e.target.closest("[data-confirmar]")) { actual.personas[actual.sel].confirmada = true; ponerModo(null); renderTodo(); }
});
for (const [id, k] of [["#ergo-vista", "vista"], ["#ergo-lado", "lado"]]) $(id).addEventListener("click", (e) => {
  const b = e.target.closest("button"), p = actual?.personas[actual.sel]; if (b && p) { p[k] = b.dataset.v; renderTodo(); }
});
$("#ergo-segs").addEventListener("change", (e) => {
  const p = evaluar(actual).p, { seg, mod } = e.target.dataset, foco = seg ? `[data-seg="${seg}"]` : `[data-mod="${mod}"]`;
  if (seg) { if (e.target.value === "") delete p.manual[seg]; else p.manual[seg] = Number(e.target.value); }
  if (mod) p.mods[mod] = e.target.checked;
  renderSegs(actual); renderResultado(actual); dibujar(); $(`#ergo-segs ${foco}`)?.focus({ preventScroll: true });
});
$("#ergo-cond").addEventListener("input", (e) => {
  const t = e.target;
  if (t.name === "molestias") actual.molestias = [...document.querySelectorAll("#ergo-cond [name=molestias]:checked")].map((c) => c.value);
  else if (t.name === "kg") { const v = t.value.replace(",", ".").trim(); actual.cond.kg = v !== "" && Number(v) >= 0 ? v : ""; }
  else actual.cond[t.name] = t.type === "checkbox" ? t.checked : t.value;
  renderResultado(actual); dibujar();
});

const AYUDA = { mover: "Arrastra un punto hasta su articulación. Los corregidos quedan en celeste.", recuadro: "Arrastra el dedo para encerrar a la trabajadora, de la cabeza a los pies.", tapar: "Toca cada rostro que siga visible. Toca de nuevo para quitar el círculo." };
function ponerModo(m) {
  modo = m; gesto = null;
  document.querySelectorAll("[data-modo]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === m)));
  canvas.classList.toggle("editando", m === "mover" || m === "recuadro");
  $("#ergo-ayuda").hidden = !m; $("#ergo-ayuda").textContent = AYUDA[m] || ""; dibujar();
}
document.querySelectorAll("[data-modo]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.modo === "mover" && !actual?.personas[actual.sel]) return api.toast("Primero marca a la persona.");
  ponerModo(modo === b.dataset.modo ? null : b.dataset.modo);
}));
const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * canvas.width, (e.clientY - r.top) / r.height * canvas.height, canvas.width / r.width]; };
canvas.addEventListener("pointerdown", (e) => {
  if (!actual) return;
  const [x, y, k] = pos(e), p = actual.personas[actual.sel];
  if (modo === "mover" && p) {
    let i = -1, d = 34 * k;
    // primero los puntos del lado evaluado, que suelen quedar encima de los del otro lado
    const S = Object.values(PUNTOS_LADO[p.lado]);
    for (const j of PUNTOS_CUERPO.concat([PUNTOS_LADO[p.lado].X])) { const q = Math.hypot(p.pts[j][0] - x, p.pts[j][1] - y) + (S.includes(j) ? 0 : 8 * k); if (q < d) { d = q; i = j; } }
    if (i >= 0) { gesto = { tipo: "mover", i }; canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
  } else if (modo === "recuadro") { gesto = { tipo: "recuadro", r: [x, y, x, y] }; canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
});
canvas.addEventListener("pointermove", (e) => {
  if (!gesto) return;
  const [x0, y0] = pos(e), x = Math.max(0, Math.min(canvas.width, x0)), y = Math.max(0, Math.min(canvas.height, y0));
  if (gesto.tipo === "mover") { const p = actual.personas[actual.sel]; p.pts[gesto.i] = [x, y]; p.ajustados.add(gesto.i); } else { gesto.r[2] = x; gesto.r[3] = y; }
  dibujar();
});
canvas.addEventListener("pointerup", async () => {
  const g = gesto; gesto = null; if (!g) return;
  if (g.tipo === "mover") { renderSegs(actual); renderResultado(actual); dibujar(); return; }
  const r = [Math.min(g.r[0], g.r[2]), Math.min(g.r[1], g.r[3]), Math.max(g.r[0], g.r[2]), Math.max(g.r[1], g.r[3])];
  if (r[2] - r[0] < canvas.width * 0.04 || r[3] - r[1] < canvas.height * 0.06) { dibujar(); return; }
  const ev = actual; ponerModo(null);
  $("#ergo-estado").innerHTML = `<div class="ergo-aviso neutro">Buscando a la persona en el recuadro.</div>`;
  await new Promise((s) => setTimeout(s, 40)); await buscarEn(ev, r);
});
canvas.addEventListener("pointercancel", () => { gesto = null; dibujar(); });
canvas.addEventListener("click", (e) => {
  if (!actual || modo === "mover" || modo === "recuadro") return;
  const [x, y] = pos(e);
  if (modo === "tapar") {
    const j = actual.tapados.findIndex((c) => Math.hypot(c[0] - x, c[1] - y) < c[2]);
    if (j >= 0) actual.tapados.splice(j, 1); else actual.tapados.push([x, y, Math.max(canvas.width, canvas.height) * 0.04]);
    return dibujar();
  }
  const dentro = actual.personas.map((p, i) => [i, caja(p), alto(p)]).filter(([, b]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
  // entre las que contienen el toque, la de centro más cercano
  dentro.sort((a, b) => Math.hypot((a[1][0] + a[1][2]) / 2 - x, (a[1][1] + a[1][3]) / 2 - y) / a[2] - Math.hypot((b[1][0] + b[1][2]) / 2 - x, (b[1][1] + b[1][3]) / 2 - y) / b[2]);
  if (dentro.length && dentro[0][0] !== actual.sel) { actual.sel = dentro[0][0]; renderTodo(); }
});

// ------------------------------------------------------------------ Informe
async function informe(lista) {
  const sesion = nuevaSesion(), v = (id) => $(id).value.trim() || null;
  const registro = { paciente: v("#er-codigo"), evaluador: v("#er-evaluador"), consentimiento: $("#er-consent").checked, observaciones: v("#er-obs") };
  const predio = v("#er-predio"), datos = [], filas = []; let secciones = "";
  if (lista.length > 1) secciones += `<section><h2>Resumen</h2>${tabla(["Evaluación", "REBA", "Nivel", "Zonas en nivel alto"], lista.map((ev, i) => { const E = evaluar(ev); return [`<b>${i + 1}. ${esc(TAREAS[ev.tarea])}</b>`, textoReba(E.reba), nivelTexto(E.reba), Object.values(E.rz).filter((z) => z.nivel === 2).map((z) => z.nombre).join(", ") || "Ninguna"]; }), [1])}</section>`;
  for (const [i, ev] of lista.entries()) {
    const E = evaluar(ev), r = E.reba, k = Math.min(1, 1000 / ev.w), cv = document.createElement("canvas");
    cv.width = Math.round(ev.w * k); cv.height = Math.round(ev.h * k); pintar(cv, ev, k, false);
    const segs = Object.entries(SEGMENTOS).map(([s, d]) => ({ segmento: d.nombre, angulo_grados: E.m[s] ? Math.round(E.m[s].valor * 10) / 10 : null, categoria: E.seg[s] == null ? null : d.opciones.find((o) => o[0] === E.seg[s])[1], puntos: E.seg[s], origen: E.origen[s] || null, agravantes: d.mods.filter(([m]) => E.mods[m]).map(([, t]) => t) }));
    const zs = Object.values(E.rz).sort((a, b) => b.puntos - a.puntos), nz = (z) => `${z.provisional ? "Al menos " + NIVELES[z.nivel].toLowerCase() : NIVELES[z.nivel]}`;
    const c = ev.cond, sn = { si: "Sí", no: "No" };
    const cond = [["Horas al día", { menos2: "Menos de 2", "2a4": "2 a 4", mas4: "Más de 4" }[c.horas]], ["Movimiento repetido más de 4 veces por minuto", sn[c.repetitiva]], ["Postura quieta más de 1 minuto", sn[c.estatica]], ["Peso", c.kg ? `${c.kg} kg` : null], ["Agarre", ["Bueno", "Aceptable", "Malo", "Sin agarre seguro"][c.agarre]], ["Fuerza de la mano", { no: "Poca", moderada: "Moderada", intensa: "Mucha" }[c.mano]],
      ["También ocurre", [c.sacudida && "fuerza brusca", c.brusca && "cambios amplios de postura o piso inestable", c.vibracion && "vibración"].filter(Boolean).join(", ") || "nada marcado"]];
    datos.push({ tarea: TAREAS[ev.tarea], vista: E.p.vista || null, lado: E.p.lado || null, modelo: ev.modelo || null, reba: { minimo: r.min, maximo: r.max, completo: r.completo, faltan: r.faltan, detalle: r.detalle }, segmentos: segs, condiciones: c, molestias: E.molestias, zonas: zs.map(({ zona, nombre, nivel, puntos, factores, provisional, trastornos }) => ({ zona, nombre, nivel: NIVELES[nivel], puntos, factores, provisional, trastornos_asociados: trastornos })), sugerencias: E.sug });
    for (const s of segs) filas.push([i + 1, TAREAS[ev.tarea], "postura", s.segmento, s.angulo_grados, s.categoria, s.puntos, s.origen]);
    for (const z of zs) filas.push([i + 1, TAREAS[ev.tarea], "zona", z.nombre, null, nz(z), z.puntos, "calculado"]);
    filas.push([i + 1, TAREAS[ev.tarea], "REBA", "Puntaje", null, nivelTexto(r), textoReba(r), r.completo ? "completo" : "faltan datos"]);
    secciones += `<section><h2>${i + 1}. ${esc(TAREAS[ev.tarea])}</h2>
      <div class=figs><figure><img src="${cv.toDataURL("image/jpeg", .86)}" alt="Postura evaluada"><figcaption>El color de cada zona indica su índice: verde bajo, naranjo medio, rojo alto.</figcaption></figure>
      <div style="flex:1 1 260px"><div class=cifras><div><b>${textoReba(r)}</b>REBA, riesgo ${nivelTexto(r).toLowerCase()}</div></div><p>${nivelReba(r.min).clave === nivelReba(r.max).clave ? nivelReba(r.min).accion : "Rango posible: faltan datos para cerrar el puntaje."}</p>${r.completo ? `<p class=chico>Puntaje A ${r.detalle.A}, puntaje B ${r.detalle.B}, tabla C ${r.detalle.C}, actividad +${r.detalle.actividad}.</p>` : `<p class=chico>Falta: ${r.faltan.join(", ")}.</p>`}</div></div>
      <h3>Riesgo por zona del cuerpo</h3>${tabla(["Zona", "Índice", "Factores presentes", "Lesiones asociadas a esta exposición"], zs.map((z) => [`<b>${z.nombre}</b>`, nz(z), z.factores.join(", ") || "Ninguno", z.nivel ? z.trastornos.join(", ") : "No aplica"]))}
      <h3>Medidas sugeridas</h3>${E.avisos.map((a) => `<p>${a.grave ? "<b>Importante.</b> " : ""}${esc(a.texto)}</p>`).join("")}${E.sug.length ? `<ol>${E.sug.map((s) => `<li>${esc(s.texto)} <span class=chico>(${s.zona}, ${s.tipo.toLowerCase()})</span></li>`).join("")}</ol>` : "<p>Sin sugerencias con los datos ingresados.</p>"}
      <h3>Postura observada</h3>${tabla(["Segmento", "Ángulo", "Categoría", "Origen"], segs.map((s) => [`<b>${s.segmento}</b>`, s.angulo_grados == null ? "No medido" : `${num(s.angulo_grados, 0)}°`, (s.categoria || "Sin dato") + (s.agravantes.length ? `. ${s.agravantes.join(", ")}` : ""), { foto: "Medido en la foto", evaluador: "Elegido por quien evalúa" }[s.origen] || "Falta"]), [1])}
      <h3>Condiciones de la tarea</h3>${tabla(["Condición", "Respuesta"], cond.map(([a, b]) => [a, esc(b || "Sin responder")]))}</section>`;
  }
  const advertencias = [
    "No es un diagnóstico ni predice si una persona se enfermará. Las lesiones listadas son las que la literatura asocia a este tipo de exposición.",
    "El índice por zona es propio de Safeverse y no está validado; sirve para ordenar prioridades. El puntaje REBA usa las tablas del método original (Hignett y McAtamney, 2000; NTP 601 del INSST).",
    "Los ángulos son una proyección en dos dimensiones. Si la persona no está justo de costado a la cámara, o la ropa y las plantas tapan el cuerpo, el error aumenta.",
    "Una foto muestra un instante. Evalúa la postura más exigente y la más frecuente de cada tarea.",
    "No reemplaza el Protocolo TMERT del MINSAL (versión 3, Resolución Exenta 1.697 de 2025) ni la evaluación de un profesional.",
    "Los rostros detectados se ocultan de forma automática. Revisa que no quede ninguno visible antes de compartir.",
    "Factores por zona: NIOSH 97-141 (1997); rodilla: Wang y cols., Arthritis Care & Research (2020).",
  ];
  if (!registro.consentimiento) advertencias.unshift("No se registró la autorización de la trabajadora.");
  const modelos = [...new Set(lista.map((e) => e.modelo).filter(Boolean))];
  const reporte = { tipo: "ergonomia", ...sesion, version_algoritmo: VERSION_ERGO, registro: { ...registro, predio }, evaluaciones: datos, advertencias };
  const html = documento({ titulo: "Informe ergonómico", sesion, registro, modelo: modelos.length ? `MediaPipe ${api.MEDIAPIPE_VERSION} (pose_landmarker_${modelos.join("+")})` : "Puntos ubicados a mano",
    nota: `${predio ? `<b>Predio o empresa:</b> ${esc(predio)}.<br>` : ""}<b>Evaluación orientativa</b> de la postura de trabajo y sus condiciones, para decidir qué corregir primero.`, secciones, advertencias });
  api.mostrarReporte({ html, reporte, titulo: "Informe ergonómico", base: `informe_ergonomico_${sesion.fecha.slice(0, 10)}_${sesion.id_sesion}`, csv: csv(["evaluacion", "tarea", "tipo", "elemento", "angulo_grados", "resultado", "puntos", "origen"], filas) });
}
$("#ergo-reporte").addEventListener("click", () => {
  const listas = evals.filter((e) => e.estado !== "analizando" && !(e.personas.length > 1 && e.sel < 0));
  if (!listas.length) return api.toast("Abre la foto y elige a la trabajadora.");
  if (listas.length < evals.length) api.toast(`Quedaron fuera ${evals.length - listas.length} fotos sin trabajadora elegida.`, 5000);
  informe(listas);
});
$("#ergo-listo").addEventListener("click", () => { if (actual.estado === "analizando") return api.toast("Espera a que termine el análisis.");
  if (actual.personas.length > 1 && actual.sel < 0) { $("#ergo-eval .desplazable").scrollTop = 0; return api.toast("Primero toca en la foto a la trabajadora que evalúas."); } informe([actual]); });
$("#btn-mod-ergonomia")?.addEventListener("click", () => api.ir("ergo"));
document.addEventListener("plomada:pantalla", (e) => { if (e.detail === "ergo") renderLista(); if (e.detail === "ergo-eval") { if (!actual) history.back(); else $("#ergo-eval .desplazable").scrollTop = 0; } });

if (document.body.classList.contains("solo-ergo")) { api.reemplazar("ergo"); obtenerDetector().catch(() => {}); }
window.__ergo = { evals, evaluar, obtenerDetector };
