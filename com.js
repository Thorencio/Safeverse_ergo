/*
 * com.js — Centro de masa (CoM) 2D estimado con un modelo segmentario.
 *
 * Fracciones de masa y posición del centro de cada segmento según Winter (2009),
 * "Biomechanics and Motor Control of Human Movement", tabla 4.1 (datos de Dempster).
 * Cada segmento se ubica sobre la recta entre sus landmarks proximal y distal de MediaPipe.
 *
 * Es una estimación: MediaPipe entrega centros articulares aproximados, el modelo supone
 * proporciones promedio de adulto y la imagen es una proyección 2D. Sirve como índice
 * relativo (comparar ensayos, lados o sesiones con la misma captura), no como valor absoluto.
 *
 * Sin dependencias del navegador (se prueba con Node). Los índices se repiten aquí para no
 * crear una dependencia circular con analisis.js.
 */
export const VERSION_COM = "com-winter-2d 1.0";

const I = {
  NARIZ: 0, OJO_I: 2, OJO_D: 5, OREJA_I: 7, OREJA_D: 8,
  HOMBRO_I: 11, HOMBRO_D: 12, CODO_I: 13, CODO_D: 14, MUNECA_I: 15, MUNECA_D: 16,
  INDICE_I: 19, INDICE_D: 20, CADERA_I: 23, CADERA_D: 24, RODILLA_I: 25, RODILLA_D: 26,
  TOBILLO_I: 27, TOBILLO_D: 28, TALON_I: 29, TALON_D: 30, PUNTA_I: 31, PUNTA_D: 32,
};
const VIS = 0.5;

const LADO = {
  derecho: { H: I.HOMBRO_D, C: I.CODO_D, M: I.MUNECA_D, X: I.INDICE_D, K: I.CADERA_D, R: I.RODILLA_D, T: I.TOBILLO_D, TA: I.TALON_D, P: I.PUNTA_D, O: I.OREJA_D },
  izquierdo: { H: I.HOMBRO_I, C: I.CODO_I, M: I.MUNECA_I, X: I.INDICE_I, K: I.CADERA_I, R: I.RODILLA_I, T: I.TOBILLO_I, TA: I.TALON_I, P: I.PUNTA_I, O: I.OREJA_I },
};
const OTRO = { derecho: "izquierdo", izquierdo: "derecho" };

/** Segmentos por lado: [nombre, fracción de masa, proximal, distal, posición del CoM desde proximal]. */
export const SEGMENTOS_LADO = [
  ["brazo", 0.028, "H", "C", 0.436],
  ["antebrazo", 0.016, "C", "M", 0.430],
  ["mano", 0.006, "M", "X", 0.506],
  ["muslo", 0.100, "K", "R", 0.433],
  ["pierna", 0.0465, "R", "T", 0.433],
  ["pie", 0.0145, "TA", "P", 0.500],
];
export const MASA_CABEZA = 0.081;   // cabeza y cuello, CoM en el conducto auditivo (oreja)
export const MASA_TRONCO = 0.497;   // trocánter mayor – glenohumeral, CoM en el 50 %

/** Fracción mínima de la masa corporal que debe ubicarse para entregar un CoM. */
export const COBERTURA_MINIMA = 0.85;

const vale = (vis, ...idx) => idx.every((i) => vis[i] >= VIS);
const medio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const interp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/**
 * CoM 2D en píxeles.
 * P: puntos [x, y] por landmark; vis: visibilidad por landmark.
 * opciones.modo: "ambos" (vista frontal: cada lado con sus puntos; si un lado no se ve, se
 *   refleja el contralateral respecto de la línea media de la pelvis) o "cercano" (perfil:
 *   ambos lados se suponen superpuestos y se usa el lado más cercano a la cámara, opciones.lado).
 * Devuelve {com:[x, y], cobertura, faltantes:[], reflejados:[]} o null.
 */
export function centroDeMasa(P, vis, opciones = {}) {
  const modo = opciones.modo || "ambos";
  let sx = 0, sy = 0, masa = 0;
  const faltantes = [], reflejados = [];
  const sumar = (p, m) => { sx += p[0] * m; sy += p[1] * m; masa += m; };

  // Tronco: centro de hombros → centro de caderas (en perfil: lado cercano si el otro no se ve)
  let hombro = null, cadera = null;
  if (vale(vis, I.HOMBRO_D, I.HOMBRO_I)) hombro = medio(P[I.HOMBRO_D], P[I.HOMBRO_I]);
  if (vale(vis, I.CADERA_D, I.CADERA_I)) cadera = medio(P[I.CADERA_D], P[I.CADERA_I]);
  if (modo === "cercano" && opciones.lado) {
    const S = LADO[opciones.lado];
    if (vale(vis, S.H)) hombro = P[S.H];
    if (vale(vis, S.K)) cadera = P[S.K];
  }
  if (!hombro || !cadera) return null;
  sumar(interp(hombro, cadera, 0.5), MASA_TRONCO);

  // Cabeza y cuello: oreja(s); si no se ven, la nariz desplazada hacia la línea media
  let cabeza = null;
  if (modo === "cercano" && opciones.lado && vale(vis, LADO[opciones.lado].O)) cabeza = P[LADO[opciones.lado].O];
  else if (vale(vis, I.OREJA_D, I.OREJA_I)) cabeza = medio(P[I.OREJA_D], P[I.OREJA_I]);
  else if (vale(vis, I.OREJA_D)) cabeza = P[I.OREJA_D];
  else if (vale(vis, I.OREJA_I)) cabeza = P[I.OREJA_I];
  else if (vale(vis, I.NARIZ)) cabeza = P[I.NARIZ];
  if (cabeza) sumar(cabeza, MASA_CABEZA); else faltantes.push("cabeza");

  const ejeX = cadera[0];   // línea media para reflejar (vista frontal)
  for (const lado of ["derecho", "izquierdo"]) {
    for (const [nombre, m, a, b, f] of SEGMENTOS_LADO) {
      let fuente = lado;
      if (modo === "cercano" && opciones.lado) fuente = opciones.lado;
      let S = LADO[fuente];
      let reflejar = false;
      if (!vale(vis, S[a], S[b])) {
        const S2 = LADO[OTRO[fuente]];
        if (vale(vis, S2[a], S2[b])) { S = S2; reflejar = modo === "ambos"; reflejados.push(`${nombre} ${lado}`); }
        else { faltantes.push(`${nombre} ${lado}`); continue; }
      }
      let p = interp(P[S[a]], P[S[b]], f);
      if (reflejar) p = [2 * ejeX - p[0], p[1]];
      sumar(p, m);
    }
  }
  if (masa < COBERTURA_MINIMA) return null;
  return { com: [sx / masa, sy / masa], cobertura: Math.round(masa * 1000) / 1000, faltantes, reflejados };
}

/** Y del suelo (píxeles): el punto más bajo visible de talones, puntas o tobillos. */
export function sueloY(P, vis) {
  let idx = [I.TALON_D, I.TALON_I, I.PUNTA_D, I.PUNTA_I].filter((i) => vis[i] >= VIS);
  if (!idx.length) idx = [I.TOBILLO_D, I.TOBILLO_I].filter((i) => vis[i] >= VIS);
  return idx.length ? Math.max(...idx.map((i) => P[i][1])) : NaN;
}

/** Y de los ojos (o de la nariz si los ojos no se ven). */
export function ojosY(P, vis) {
  const ojos = [I.OJO_D, I.OJO_I].filter((i) => vis[i] >= VIS);
  if (ojos.length) return ojos.reduce((s, i) => s + P[i][1], 0) / ojos.length;
  return vis[I.NARIZ] >= VIS ? P[I.NARIZ][1] : NaN;
}

/** Altura de los ojos sobre el suelo como fracción de la estatura (Drillis y Contini, 1966). */
export const OJOS_FRACCION_ESTATURA = 0.936;

/** Estatura aparente en píxeles a partir de la distancia suelo–ojos. */
export function estaturaPx(P, vis) {
  const s = sueloY(P, vis), o = ojosY(P, vis);
  return Number.isFinite(s) && Number.isFinite(o) && s > o ? (s - o) / OJOS_FRACCION_ESTATURA : NaN;
}
