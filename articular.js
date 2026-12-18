/*
 * articular.js — Ángulos articulares 2D (goniometría sobre landmarks de MediaPipe).
 *
 * Cada ángulo se define como el ángulo firmado entre una LÍNEA DE REFERENCIA y un
 * RAYO que parten de un vértice, con el signo elegido para que coincida con la
 * convención clínica (flexión +, extensión −; abducción +; valgo +; etc.).
 *
 * Marco "arriba": x' = x · s, y' = −y  (s = +1 si la dirección anterior —perfil— o la
 * izquierda del sujeto —frontal— apunta a la derecha de la imagen).
 * Módulo sin dependencias del navegador (se prueba con Node).
 */
import { L } from "./analisis.js";

export const VIS_MIN = 0.5;
const deg = (r) => (r * 180) / Math.PI;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const norm = (v) => Math.hypot(v[0], v[1]);

/** Ángulo firmado de u a v en el marco "arriba" (antihorario +), en grados (−180, 180]. */
export function firmadoArriba(u, v, s) {
  const ux = u[0] * s, uy = -u[1], vx = v[0] * s, vy = -v[1];
  return deg(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
}
/** Rota un vector de imagen 90° hacia "anterior/izquierda" (horario en el marco arriba). */
function rotarHorario(v, s) {
  const x = v[0] * s, y = -v[1];          // a marco arriba
  const rx = y, ry = -x;                   // rotación horaria 90°
  return [rx * s, -ry];                    // de vuelta a imagen
}

/** Dirección anterior en perfil: +1 si la nariz está a la derecha de las orejas. */
export function direccionAnterior(P) {
  const oreja = mid(P[L.OREJA_D], P[L.OREJA_I]);
  return P[L.NARIZ][0] > oreja[0] ? 1 : -1;
}
/** +1 si vista anterior (la izquierda del sujeto queda a la derecha de la imagen). */
export function orientacionFrontal(P) {
  return P[L.HOMBRO_I][0] > P[L.HOMBRO_D][0] ? 1 : -1;
}

const LADOS = {
  der: { H: L.HOMBRO_D, C: L.CODO_D, M: L.MUNECA_D, K: L.CADERA_D, R: L.RODILLA_D, T: L.TOBILLO_D,
         TA: L.TALON_D, PP: L.PUNTA_PIE_D, O: L.OREJA_D, nombre: "derecho", corto: "D" },
  izq: { H: L.HOMBRO_I, C: L.CODO_I, M: L.MUNECA_I, K: L.CADERA_I, R: L.RODILLA_I, T: L.TOBILLO_I,
         TA: L.TALON_I, PP: L.PUNTA_PIE_I, O: L.OREJA_I, nombre: "izquierdo", corto: "I" },
};

/*
 * Definiciones. calc(P, s, lado) → {vertice, ref, rayo, valor}
 *   ref / rayo: puntos (para dibujar) que definen las dos semirrectas desde el vértice.
 */
const DEF = [];
function definir(d) { DEF.push(d); }

// ------------------------------------------------------------------ SAGITAL
for (const lk of ["der", "izq"]) {
  const S = LADOS[lk];
  definir({
    id: `cadera_flex_${lk}`, articulacion: "cadera", lado: S.nombre, vista: "sagital",
    nombre: `Flexión de cadera ${S.corto}`, signo: "+ flexión, − extensión",
    puntos: [S.H, S.K, S.R],
    descripcion: "Muslo respecto de la prolongación de la línea hombro–cadera.",
    calc: (P, s) => {
      const tronco = sub(P[S.K], P[S.H]), muslo = sub(P[S.R], P[S.K]);
      return { vertice: P[S.K], ref: add(P[S.K], tronco), rayo: P[S.R], valor: firmadoArriba(tronco, muslo, s) };
    },
  });
  definir({
    id: `rodilla_flex_${lk}`, articulacion: "rodilla", lado: S.nombre, vista: "sagital",
    nombre: `Flexión de rodilla ${S.corto}`, signo: "+ flexión, − hiperextensión",
    puntos: [S.K, S.R, S.T],
    descripcion: "Pierna respecto de la prolongación del muslo (0° = extensión completa).",
    calc: (P, s) => {
      const muslo = sub(P[S.R], P[S.K]), pierna = sub(P[S.T], P[S.R]);
      return { vertice: P[S.R], ref: add(P[S.R], muslo), rayo: P[S.T], valor: -firmadoArriba(muslo, pierna, s) };
    },
  });
  definir({
    id: `tobillo_flex_${lk}`, articulacion: "tobillo", lado: S.nombre, vista: "sagital",
    nombre: `Dorsiflexión de tobillo ${S.corto}`, signo: "+ dorsiflexión, − plantiflexión",
    puntos: [S.R, S.T, S.TA, S.PP],
    descripcion: "Línea talón–punta del pie respecto de la perpendicular a la pierna (0° = neutro).",
    calc: (P, s) => {
      const piernaArriba = sub(P[S.R], P[S.T]);
      const neutro = rotarHorario(piernaArriba, s);
      const pie = sub(P[S.PP], P[S.TA]);
      const largo = norm(pie) || 1;
      const ref = add(P[S.T], [neutro[0] / (norm(neutro) || 1) * largo, neutro[1] / (norm(neutro) || 1) * largo]);
      return { vertice: P[S.T], ref, rayo: add(P[S.T], pie), valor: firmadoArriba(neutro, pie, s) };
    },
  });
  definir({
    id: `hombro_flex_${lk}`, articulacion: "hombro", lado: S.nombre, vista: "sagital",
    nombre: `Flexión de hombro ${S.corto}`, signo: "+ flexión, − extensión",
    puntos: [S.H, S.C, S.K],
    descripcion: "Brazo respecto de la línea hombro–cadera.",
    calc: (P, s) => {
      const troncoAbajo = sub(P[S.K], P[S.H]), brazo = sub(P[S.C], P[S.H]);
      return { vertice: P[S.H], ref: P[S.K], rayo: P[S.C], valor: firmadoArriba(troncoAbajo, brazo, s) };
    },
  });
  definir({
    id: `codo_flex_${lk}`, articulacion: "codo", lado: S.nombre, vista: "ambas",
    nombre: `Flexión de codo ${S.corto}`, signo: "0° = extensión completa",
    puntos: [S.H, S.C, S.M],
    descripcion: "Antebrazo respecto de la prolongación del brazo (sin signo).",
    calc: (P, s) => {
      const brazo = sub(P[S.C], P[S.H]), ante = sub(P[S.M], P[S.C]);
      return { vertice: P[S.C], ref: add(P[S.C], brazo), rayo: P[S.M], valor: Math.abs(firmadoArriba(brazo, ante, s)) };
    },
  });
}
for (const lk of ["der", "izq"]) {
  const S = LADOS[lk];
  definir({
    id: `tronco_sag_${lk}`, articulacion: "tronco", lado: S.nombre, vista: "sagital",
    nombre: `Inclinación de tronco (lado ${S.corto})`, signo: "+ anterior, − posterior",
    puntos: [S.H, S.K],
    descripcion: "Línea cadera–hombro respecto de la vertical.",
    calc: (P, s) => {
      const v = sub(P[S.H], P[S.K]);
      return { vertice: P[S.K], ref: add(P[S.K], [0, -norm(v)]), rayo: P[S.H], valor: -firmadoArriba([0, -1], v, s) };
    },
  });
  definir({
    id: `cabeza_sag_${lk}`, articulacion: "cabeza", lado: S.nombre, vista: "sagital",
    nombre: `Ángulo oreja–hombro vs vertical (lado ${S.corto})`, signo: "+ cabeza anterior",
    puntos: [S.H, S.O],
    descripcion: "Proxy de anteposición de cabeza; no es el ángulo craneovertebral.",
    calc: (P, s) => {
      const v = sub(P[S.O], P[S.H]);
      return { vertice: P[S.H], ref: add(P[S.H], [0, -norm(v)]), rayo: P[S.O], valor: -firmadoArriba([0, -1], v, s) };
    },
  });
}

// ------------------------------------------------------------------ FRONTAL
for (const lk of ["der", "izq"]) {
  const S = LADOS[lk];
  const lat = lk === "der" ? -1 : 1;   // signo para que "hacia lateral" sea +
  definir({
    id: `hombro_abd_${lk}`, articulacion: "hombro", lado: S.nombre, vista: "frontal",
    nombre: `Abducción de hombro ${S.corto}`, signo: "+ abducción",
    puntos: [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I, S.C],
    descripcion: "Brazo respecto de la línea media del tronco (centro hombros → centro caderas).",
    calc: (P, s) => {
      const abajo = sub(mid(P[L.CADERA_D], P[L.CADERA_I]), mid(P[L.HOMBRO_D], P[L.HOMBRO_I]));
      const brazo = sub(P[S.C], P[S.H]);
      return { vertice: P[S.H], ref: add(P[S.H], abajo), rayo: P[S.C], valor: lat * firmadoArriba(abajo, brazo, s) };
    },
  });
  definir({
    id: `cadera_abd_${lk}`, articulacion: "cadera", lado: S.nombre, vista: "frontal",
    nombre: `Abducción de cadera ${S.corto}`, signo: "+ abducción, − aducción",
    puntos: [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I, S.R],
    descripcion: "Muslo respecto de la línea media del tronco.",
    calc: (P, s) => {
      const abajo = sub(mid(P[L.CADERA_D], P[L.CADERA_I]), mid(P[L.HOMBRO_D], P[L.HOMBRO_I]));
      const muslo = sub(P[S.R], P[S.K]);
      return { vertice: P[S.K], ref: add(P[S.K], abajo), rayo: P[S.R], valor: lat * firmadoArriba(abajo, muslo, s) };
    },
  });
  definir({
    id: `rodilla_fppa_${lk}`, articulacion: "rodilla", lado: S.nombre, vista: "frontal",
    nombre: `Ángulo frontal de rodilla ${S.corto}`, signo: "+ valgo, − varo",
    puntos: [S.K, S.R, S.T],
    descripcion: "Ángulo de proyección en el plano frontal (FPPA): pierna respecto de la prolongación del muslo.",
    calc: (P, s) => {
      const muslo = sub(P[S.R], P[S.K]), pierna = sub(P[S.T], P[S.R]);
      return { vertice: P[S.R], ref: add(P[S.R], muslo), rayo: P[S.T], valor: lat * firmadoArriba(muslo, pierna, s) };
    },
  });
}
definir({
  id: "tronco_lat", articulacion: "tronco", lado: null, vista: "frontal",
  nombre: "Inclinación lateral de tronco", signo: "+ hacia la izquierda del sujeto",
  puntos: [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I],
  descripcion: "Centro de caderas → centro de hombros respecto de la vertical.",
  calc: (P, s) => {
    const mc = mid(P[L.CADERA_D], P[L.CADERA_I]), mh = mid(P[L.HOMBRO_D], P[L.HOMBRO_I]);
    const v = sub(mh, mc);
    return { vertice: mc, ref: add(mc, [0, -norm(v)]), rayo: mh, valor: -firmadoArriba([0, -1], v, s) };
  },
});
for (const [id, nombre, d, i, signo] of [
  ["pelvis_obl", "Oblicuidad pélvica", L.CADERA_D, L.CADERA_I, "+ lado derecho más alto"],
  ["hombros_niv", "Desnivel de hombros", L.HOMBRO_D, L.HOMBRO_I, "+ hombro derecho más alto"]]) {
  definir({
    id, articulacion: id === "pelvis_obl" ? "pelvis" : "cintura escapular", lado: null, vista: "frontal",
    nombre, signo, puntos: [d, i],
    descripcion: "Línea entre ambos lados respecto de la horizontal.",
    calc: (P, s) => {
      const v = sub(P[i], P[d]), largo = norm(v);
      const ref = add(P[d], [s * largo, 0]);    // horizontal hacia el lado izquierdo del sujeto
      return { vertice: P[d], ref, rayo: P[i], valor: -firmadoArriba([s, 0], v, s) };
    },
  });
}

export const DEFINICIONES = DEF;
export const POR_ID = Object.fromEntries(DEF.map((d) => [d.id, d]));

/** Articulaciones disponibles por vista, para el análisis de video. */
export const ARTICULACIONES = {
  sagital: [
    ["cadera", "Cadera (flexión)", ["cadera_flex_der", "cadera_flex_izq"]],
    ["rodilla", "Rodilla (flexión)", ["rodilla_flex_der", "rodilla_flex_izq"]],
    ["tobillo", "Tobillo (dorsiflexión)", ["tobillo_flex_der", "tobillo_flex_izq"]],
    ["hombro", "Hombro (flexión)", ["hombro_flex_der", "hombro_flex_izq"]],
    ["codo", "Codo (flexión)", ["codo_flex_der", "codo_flex_izq"]],
    ["tronco", "Tronco (inclinación)", ["tronco_sag_der", "tronco_sag_izq"]],
  ],
  frontal: [
    ["rodilla", "Rodilla (valgo/varo)", ["rodilla_fppa_der", "rodilla_fppa_izq"]],
    ["cadera", "Cadera (abducción)", ["cadera_abd_der", "cadera_abd_izq"]],
    ["hombro", "Hombro (abducción)", ["hombro_abd_der", "hombro_abd_izq"]],
    ["codo", "Codo (flexión)", ["codo_flex_der", "codo_flex_izq"]],
    ["tronco", "Tronco (inclinación lateral)", ["tronco_lat"]],
    ["pelvis", "Pelvis (oblicuidad)", ["pelvis_obl"]],
  ],
};

/** Signo de orientación de la imagen para la vista. */
export function orientacion(vista, P) {
  return vista === "sagital" ? direccionAnterior(P) : orientacionFrontal(P);
}

/**
 * Calcula un ángulo. Devuelve {valor, confianza, vertice, ref, rayo} o null si algún
 * punto no es visible (vis < VIS_MIN) y no fue ajustado manualmente.
 */
export function calcular(def, P, vis, s, ajustados = null) {
  const visible = def.puntos.every((i) => vis[i] >= VIS_MIN || (ajustados && ajustados.has(i)));
  if (!visible) return null;
  const r = def.calc(P, s);
  if (!Number.isFinite(r.valor)) return null;
  const conf = def.puntos.reduce((a, i) => a + (ajustados && ajustados.has(i) ? 1 : vis[i]), 0) / def.puntos.length;
  return { ...r, confianza: conf };
}

/** Todos los ángulos de una vista. */
export function calcularTodos(vista, P, vis, ajustados = null, s = null) {
  const o = s ?? orientacion(vista, P);
  const res = {};
  for (const d of DEF) {
    if (d.vista !== vista && d.vista !== "ambas") continue;
    const r = calcular(d, P, vis, o, ajustados);
    if (r) res[d.id] = r;
  }
  return { orientacion: o, angulos: res };
}

/** Ángulo de 3 puntos sin signo (para ángulos manuales). */
export function angulo3(a, b, c) {
  const u = sub(a, b), v = sub(c, b);
  const cos = (u[0] * v[0] + u[1] * v[1]) / ((norm(u) * norm(v)) || 1e-9);
  return deg(Math.acos(Math.max(-1, Math.min(1, cos))));
}

/** Vista sugerida por la relación ancho de hombros / longitud de tronco. */
export function vistaSugerida(P, vis) {
  if (![L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I].every((i) => vis[i] >= VIS_MIN)) return null;
  const ancho = Math.abs(P[L.HOMBRO_D][0] - P[L.HOMBRO_I][0]);
  const tronco = norm(sub(mid(P[L.HOMBRO_D], P[L.HOMBRO_I]), mid(P[L.CADERA_D], P[L.CADERA_I]))) || 1;
  return ancho / tronco >= 0.45 ? "frontal" : "sagital";
}

/**
 * Vista mayoritaria de una serie de cuadros. Si en un cuadro solo se ve bien un lado del
 * cuerpo (hombro y cadera de un lado con visibilidad ≥ VIS_MIN y los del otro no), cuenta como perfil.
 */
export function vistaMayoritaria(lms) {
  let f = 0, s = 0;
  for (const l of lms) {
    if (!l) continue;
    const v = vistaSugerida(l.pts, l.vis);
    if (v === "frontal") f++;
    else if (v === "sagital") s++;
    else {
      const d = l.vis[L.HOMBRO_D] >= VIS_MIN && l.vis[L.CADERA_D] >= VIS_MIN;
      const i = l.vis[L.HOMBRO_I] >= VIS_MIN && l.vis[L.CADERA_I] >= VIS_MIN;
      if (d !== i) s++;
    }
  }
  if (!f && !s) return null;
  return f >= s ? "frontal" : "sagital";
}

export const fmtAng = (v) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const t = Math.abs(v) < 0.05 ? "0.0" : v.toFixed(1);
  return `${v >= 0.05 ? "+" : ""}${t}°`;
};
