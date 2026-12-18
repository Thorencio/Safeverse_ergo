/*
 * analisis.js — Motor de medición postural (port 1:1 de analisis_postural.py v2.0)
 * Implementa el "Protocolo de análisis postural automatizado" v1.0.
 *
 * Coordenadas de entrada: píxeles de imagen (x a la derecha, y hacia abajo).
 * Internamente se usan ángulos con y = arriba y lados anatómicos del sujeto.
 * Este módulo no depende del navegador: se puede probar con Node.
 */

import { centroDeMasa } from "./com.js";

export const VERSION_ALGORITMO = "2.1.0-web";

// ---------------------------------------------------------------- Parámetros
export const P = {
  VIS_MINIMA: 0.5,          // visibilidad mínima de un landmark para usarlo
  CONF_MINIMA: 0.6,         // confianza mediana mínima para "evaluable"
  MIN_MUESTRAS_VIDEO: 5,    // muestras válidas mínimas si la captura es video/ráfaga
  UMBRAL_ROTACION: 25.0,    // grados de rotación del tronco (frontal)
  RATIO_FRONTAL_MIN: 0.45,  // ancho hombros / long. tronco mínimo en frontal
  RATIO_SAGITAL_MAX: 0.45,  // máximo en perfil
  MOVIMIENTO_MAX: 0.10,     // desplazamiento de pelvis entre muestras (fracción tronco)
  ROTACION_CABEZA: 0.25,    // desvío nariz vs centro de orejas (fracción dist. orejas)
  MARGEN_IMAGEN: 0.01,
};

// Índices MediaPipe Pose (izq/der = anatómicos del sujeto)
export const L = {
  NARIZ: 0, OJO_I: 2, OJO_D: 5, OREJA_I: 7, OREJA_D: 8,
  HOMBRO_I: 11, HOMBRO_D: 12, CODO_I: 13, CODO_D: 14, MUNECA_I: 15, MUNECA_D: 16,
  MENIQUE_I: 17, MENIQUE_D: 18, INDICE_I: 19, INDICE_D: 20, PULGAR_I: 21, PULGAR_D: 22,
  CADERA_I: 23, CADERA_D: 24, RODILLA_I: 25, RODILLA_D: 26, TOBILLO_I: 27, TOBILLO_D: 28,
  TALON_I: 29, TALON_D: 30, PUNTA_PIE_I: 31, PUNTA_PIE_D: 32,
};

export const LADOS_SAGITAL = {
  derecho: [L.OREJA_D, L.HOMBRO_D, L.CADERA_D, L.RODILLA_D, L.TOBILLO_D],
  izquierdo: [L.OREJA_I, L.HOMBRO_I, L.CADERA_I, L.RODILLA_I, L.TOBILLO_I],
};

// "referencia" = referencia PROVISIONAL de tamizaje (no punto de corte diagnóstico).
export const VARIABLES = {
  // ----- FRONTAL -----
  desnivel_hombros: {
    vista: "frontal", nombre: "Desnivel de hombros", unidad: "grados", referencia: 2.5,
    signo: "+ = hombro derecho más alto",
    dir: ["hombro derecho más alto", "hombro izquierdo más alto"],
    puntos: ["hombro_der", "hombro_izq"],
    obs: "Landmark de hombro aproximado; no corresponde al acromion exacto."},
  oblicuidad_pelvica: {
    vista: "frontal", nombre: "Oblicuidad pélvica aparente", unidad: "grados", referencia: 2.5,
    signo: "+ = lado derecho de la pelvis más alto",
    dir: ["lado derecho de la pelvis más alto", "lado izquierdo de la pelvis más alto"],
    puntos: ["cadera_der", "cadera_izq"],
    obs: "Estimada con centros articulares de cadera; no equivale a crestas ilíacas ni EIAS y no diagnostica basculación ósea."},
  inclinacion_cabeza_lateral: {
    vista: "frontal", nombre: "Inclinación lateral de cabeza", unidad: "grados", referencia: 3.0,
    signo: "+ = oreja derecha más alta",
    dir: ["inclinada hacia la izquierda (oreja derecha más alta)",
          "inclinada hacia la derecha (oreja izquierda más alta)"],
    puntos: ["oreja_der", "oreja_izq (u ojos si no son visibles)"],
    obs: "Puede alterarse por rotación de la cabeza."},
  inclinacion_tronco_lateral: {
    vista: "frontal", nombre: "Inclinación lateral de tronco", unidad: "grados", referencia: 2.0,
    signo: "+ = hacia la izquierda del sujeto",
    dir: ["inclinado hacia la izquierda del sujeto", "inclinado hacia la derecha del sujeto"],
    puntos: ["centro_pelvis", "centro_hombros"],
    obs: "Vector centro de pelvis → centro de hombros respecto de la vertical."},
  desplazamiento_lateral_global: {
    vista: "frontal", nombre: "Desplazamiento lateral global", unidad: "% ancho de hombros",
    referencia: 5.0, signo: "+ = centro de hombros hacia la izquierda del sujeto",
    dir: ["centro de hombros desplazado a la izquierda del sujeto",
          "centro de hombros desplazado a la derecha del sujeto"],
    puntos: ["centro_hombros", "centro_pelvis", "ancho_biacromial (aprox.)"],
    obs: "Índice adimensional: distancia horizontal / ancho de hombros."},
  alineacion_rodilla_der_frontal: {
    vista: "frontal", nombre: "Alineación frontal rodilla derecha", unidad: "grados",
    referencia: 5.0, signo: "+ = valgo, − = varo",
    dir: ["tendencia a valgo", "tendencia a varo"],
    puntos: ["cadera_der", "rodilla_der", "tobillo_der"],
    obs: "Complementaria. Sensible a perspectiva, rotación de MMII y posición de los pies."},
  alineacion_rodilla_izq_frontal: {
    vista: "frontal", nombre: "Alineación frontal rodilla izquierda", unidad: "grados",
    referencia: 5.0, signo: "+ = valgo, − = varo",
    dir: ["tendencia a valgo", "tendencia a varo"],
    puntos: ["cadera_izq", "rodilla_izq", "tobillo_izq"],
    obs: "Complementaria. Sensible a perspectiva, rotación de MMII y posición de los pies."},
  // ----- FRONTAL (v5) -----
  com_lateral: {
    vista: "frontal", nombre: "Centro de masa vs centro de los pies", unidad: "% ancho de hombros",
    referencia: 5.0, signo: "+ = CoM hacia la izquierda del sujeto",
    dir: ["CoM desplazado a la izquierda del sujeto", "CoM desplazado a la derecha del sujeto"],
    puntos: ["modelo segmentario (14 segmentos, Winter 2009)", "tobillos"],
    obs: "CoM estimado con un modelo segmentario sobre landmarks 2D; índice relativo, no medición de fuerza ni de presiones."},
  triangulo_talle_asimetria: {
    vista: "frontal", nombre: "Asimetría de triángulos del talle", unidad: "% ancho de hombros",
    referencia: 8.0, signo: "+ = espacio brazo–tronco mayor a la derecha",
    dir: ["espacio brazo–tronco mayor a la derecha", "espacio brazo–tronco mayor a la izquierda"],
    puntos: ["codos", "línea hombro–cadera de cada lado"],
    obs: "Separación horizontal codo–tronco a la altura del codo, derecha menos izquierda. Depende de la posición de los brazos; tamizaje de asimetría de tronco, no diagnostica escoliosis."},
  base_sustentacion: {
    vista: "frontal", nombre: "Base de sustentación", unidad: "% ancho de caderas",
    referencia: null, signo: "sin signo (separación entre tobillos / separación entre caderas)",
    dir: null,
    puntos: ["tobillos", "caderas"],
    obs: "Descriptiva: documenta la posición de los pies, que influye en las demás variables."},
  indice_intercondileo: {
    vista: "frontal", nombre: "Índice intercondíleo / intermaleolar", unidad: "% longitud de pierna",
    referencia: 5.0, signo: "+ = rodillas más juntas que los tobillos (patrón valgo), − = más separadas (patrón varo)",
    dir: ["rodillas más juntas que los tobillos (patrón valgo)", "rodillas más separadas que los tobillos (patrón varo)"],
    puntos: ["rodillas", "tobillos", "cadera–tobillo (normalización)"],
    obs: "(Separación entre tobillos − separación entre rodillas) / longitud de pierna. Complementa el ángulo frontal; depende de la posición de los pies."},
  asimetria_longitud_mmii: {
    vista: "frontal", nombre: "Asimetría de longitud aparente de MMII", unidad: "% longitud de pierna",
    referencia: 3.0, signo: "+ = miembro inferior derecho aparentemente más largo",
    dir: ["MMII derecho aparentemente más largo", "MMII izquierdo aparentemente más largo"],
    puntos: ["cadera_der", "tobillo_der", "cadera_izq", "tobillo_izq"],
    obs: "Distancia 2D centro de cadera–tobillo. NO mide dismetría real: la alteran la flexión de rodilla, la rotación y la perspectiva."},
  // ----- SAGITAL -----
  anteposicion_cabeza: {
    vista: "sagital", nombre: "Anteposición de cabeza (oreja–hombro)",
    unidad: "% longitud de tronco", referencia: 15.0,
    signo: "+ = oreja anterior al hombro",
    dir: ["cabeza adelantada respecto del hombro", "cabeza retrasada respecto del hombro"],
    puntos: ["oreja", "hombro", "cadera (normalización)"],
    obs: "Proxy oreja–hombro normalizado por longitud de tronco; NO es el ángulo craneovertebral (requiere C7 marcado)."},
  angulo_hombro_oreja: {
    vista: "sagital", nombre: "Ángulo hombro–oreja vs vertical", unidad: "grados",
    referencia: 15.0, signo: "+ = oreja anterior al hombro",
    dir: ["cabeza adelantada", "cabeza retrasada"],
    puntos: ["hombro", "oreja"],
    obs: "Proxy angular de anteposición de cabeza; no es el ángulo craneovertebral."},
  anteposicion_hombros: {
    vista: "sagital", nombre: "Anteposición de hombros (vs plomada)", unidad: "% altura",
    referencia: 5.0, signo: "+ = hombro anterior a la línea de plomada (tobillo)",
    dir: ["hombro anterior a la línea de plomada", "hombro posterior a la línea de plomada"],
    puntos: ["hombro", "tobillo", "oreja (altura)"],
    obs: "Posición global del hombro; no permite inferir protracción escapular aislada."},
  inclinacion_tronco_sagital: {
    vista: "sagital", nombre: "Inclinación sagital de tronco", unidad: "grados",
    referencia: 5.0, signo: "+ = hacia anterior",
    dir: ["tronco inclinado hacia anterior", "tronco inclinado hacia posterior"],
    puntos: ["cadera", "hombro"],
    obs: "Vector cadera → hombro respecto de la vertical."},
  posicion_cadera_plomada: {
    vista: "sagital", nombre: "Posición de cadera (vs plomada)", unidad: "% altura",
    referencia: 5.0, signo: "+ = cadera anterior a la plomada",
    dir: ["cadera anterior a la plomada", "cadera posterior a la plomada"],
    puntos: ["cadera", "tobillo", "oreja (altura)"],
    obs: "Complementaria."},
  extension_rodilla: {
    vista: "sagital", nombre: "Alineación sagital de rodilla", unidad: "grados",
    referencia: 5.0, signo: "+ = hiperextensión (recurvatum), − = flexión",
    dir: ["tendencia a hiperextensión (recurvatum)", "tendencia a flexión"],
    puntos: ["cadera", "rodilla", "tobillo"],
    obs: "Extensión firmada (producto cruzado + orientación anterior). Hiperextensiones pequeñas pueden estar dentro del error de detección; verificar manualmente en perfil derecho e izquierdo."},
  // ----- SAGITAL (v5) -----
  com_plomada_sagital: {
    vista: "sagital", nombre: "Centro de masa vs plomada", unidad: "% altura",
    referencia: 5.0, signo: "+ = CoM anterior al tobillo",
    dir: ["CoM anterior a la línea de plomada", "CoM posterior a la línea de plomada"],
    puntos: ["modelo segmentario (lado cercano, Winter 2009)", "tobillo", "oreja (altura)"],
    obs: "CoM estimado suponiendo ambos lados superpuestos; en bipedestación normal suele quedar algo anterior al tobillo. Índice relativo."},
  com_en_pie: {
    vista: "sagital", nombre: "Proyección del CoM en el pie", unidad: "% longitud del pie",
    referencia: null, signo: "0 = talón, 100 = punta del pie",
    dir: null,
    puntos: ["CoM", "talón", "punta del pie"],
    obs: "Descriptiva. Los landmarks de talón y punta son aproximados; interpretar como tendencia (retropié / antepié)."},
  flexion_cabeza: {
    vista: "sagital", nombre: "Inclinación de la línea oreja–ojo", unidad: "grados",
    referencia: null, signo: "+ = ojo más bajo que la oreja (cabeza en flexión), − = extensión",
    dir: ["cabeza en flexión (mentón hacia abajo)", "cabeza en extensión (mentón hacia arriba)"],
    puntos: ["oreja", "ojo"],
    obs: "Descriptiva. Proxy del plano de Frankfort con landmarks de oreja y ojo: el valor neutro no es 0°; comparar entre sesiones con la misma consigna de mirada."},
  inclinacion_tibia: {
    vista: "sagital", nombre: "Inclinación de la pierna (tibia)", unidad: "grados",
    referencia: 5.0, signo: "+ = rodilla anterior al tobillo",
    dir: ["pierna inclinada hacia anterior", "pierna inclinada hacia posterior"],
    puntos: ["tobillo", "rodilla"],
    obs: "Vector tobillo → rodilla respecto de la vertical. Ayuda a interpretar la alineación sagital de rodilla."},
  inclinacion_muslo: {
    vista: "sagital", nombre: "Inclinación del muslo", unidad: "grados",
    referencia: 5.0, signo: "+ = cadera anterior a la rodilla",
    dir: ["muslo inclinado hacia anterior (cadera adelantada)", "muslo inclinado hacia posterior (cadera retrasada)"],
    puntos: ["rodilla", "cadera"],
    obs: "Vector rodilla → cadera respecto de la vertical."},
};

export const CURVATURAS = {
  hipercifosis_dorsal: ["Hipercifosis dorsal",
    "Requiere contorno dorsal segmentado o marcadores C7–T12."],
  hiperlordosis_lumbar: ["Hiperlordosis lumbar",
    "Requiere contorno lumbar o marcadores lumbares/pélvicos; no se infiere solo por anteversión pélvica."],
  rectificacion_lumbar: ["Rectificación lumbar",
    "Requiere contorno calibrado; depende de adiposidad, ropa y perspectiva."],
};

export const UNIDAD_CORTA = {
  "grados": "°", "% longitud de tronco": "% tronco",
  "% altura": "% altura", "% ancho de hombros": "% ancho hombros",
  "% ancho de caderas": "% ancho caderas", "% longitud de pierna": "% pierna",
  "% longitud del pie": "% pie",
};

// ---------------------------------------------------------------- Utilidades
const deg = (r) => r * 180 / Math.PI;
const rad = (d) => d * Math.PI / 180;
export const puntoMedio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const norma = (v) => Math.hypot(v[0], v[1]);
const resta = (a, b) => [a[0] - b[0], a[1] - b[1]];

export function angulo3Puntos(a, b, c) {
  const v1 = resta(a, b), v2 = resta(c, b);
  let cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (norma(v1) * norma(v2) + 1e-9);
  cos = Math.max(-1, Math.min(1, cos));
  return deg(Math.acos(cos));
}

function xEnLinea(a, c, y) {
  if (Math.abs(c[1] - a[1]) < 1e-9) return a[0];
  return a[0] + (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]);
}

export const ok = (vis, idxs) => idxs.every((i) => vis[i] >= P.VIS_MINIMA);
const conf = (vis, idxs) => idxs.reduce((s, i) => s + vis[i], 0) / idxs.length;

function mediana(arr) {
  const s = [...arr].sort((a, b) => a - b), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
// Percentil con interpolación lineal (igual a numpy.percentile por defecto)
function percentil(arr, q) {
  const s = [...arr].sort((a, b) => a - b);
  const pos = (s.length - 1) * q / 100, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
function desvEst(a) {          // ddof = 1
  if (a.length < 2) return 0;
  const m = media(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}
const r2 = (x) => Math.round(x * 100) / 100;

/** Convierte un resultado de MediaPipe en {pts (px), vis, world}. */
export function extraerLandmarks(resultado, w, h) {
  if (!resultado || !resultado.landmarks || !resultado.landmarks.length) return null;
  const lms = resultado.landmarks[0];
  const pts = lms.map((l) => [l.x * w, l.y * h]);
  const vis = lms.map((l) => (l.visibility ?? 0));
  let world = null;
  if (resultado.worldLandmarks && resultado.worldLandmarks.length) {
    world = resultado.worldLandmarks[0].map((l) => [l.x, l.y, l.z]);
  }
  return { pts, vis, world };
}

/** Rota coordenadas para compensar cámara inclinada (+ = antihorario). */
export function corregirHorizontal(pts, w, h, grados) {
  if (!grados) return pts;
  const a = rad(grados), c = Math.cos(a), s = Math.sin(a);
  return pts.map(([px, py]) => {
    const x = px - w / 2, y = -(py - h / 2);
    const xr = x * c - y * s, yr = x * s + y * c;
    return [xr + w / 2, -yr + h / 2];
  });
}

/** Lado más cercano a la cámara (mayor visibilidad media) en una captura. */
export function ladoSagital(listaVis) {
  const sumas = { derecho: [], izquierdo: [] };
  for (const vis of listaVis) {
    if (!vis) continue;
    for (const [lado, idxs] of Object.entries(LADOS_SAGITAL)) {
      sumas[lado].push(media(idxs.map((i) => vis[i])));
    }
  }
  if (!sumas.derecho.length) return "derecho";
  return media(sumas.derecho) >= media(sumas.izquierdo) ? "derecho" : "izquierdo";
}

// ---------------------------------------------------------------- Control de calidad
/** Devuelve {causa: string|null, info}. */
export function controlCalidad(vista, Pt, vis, world, w, h, lado = null) {
  const info = {};
  let nucleo = [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I];
  if (vista === "sagital") {
    const [, hm, c] = LADOS_SAGITAL[lado];
    nucleo = [hm, c];
  }
  if (!ok(vis, nucleo)) return { causa: "baja visibilidad de hombros/caderas", info };

  const mx = P.MARGEN_IMAGEN * w, my = P.MARGEN_IMAGEN * h;
  const dentro = (p) => mx <= p[0] && p[0] <= w - mx && my <= p[1] && p[1] <= h - my;
  const tobillos = [L.TOBILLO_D, L.TOBILLO_I].filter((i) => vis[i] >= P.VIS_MINIMA && dentro(Pt[i]));
  if (vis[L.NARIZ] < P.VIS_MINIMA || !dentro(Pt[L.NARIZ]) || !tobillos.length) {
    return { causa: "cuerpo incompleto en el encuadre", info };
  }

  const ancho = Math.abs(Pt[L.HOMBRO_D][0] - Pt[L.HOMBRO_I][0]);
  const tronco = norma(resta(puntoMedio(Pt[L.HOMBRO_D], Pt[L.HOMBRO_I]),
                             puntoMedio(Pt[L.CADERA_D], Pt[L.CADERA_I]))) + 1e-9;
  info.ratio_vista = ancho / tronco;
  if (vista === "frontal" && info.ratio_vista < P.RATIO_FRONTAL_MIN) {
    return { causa: "no corresponde a vista frontal (rotación o perfil)", info };
  }
  if (vista === "sagital" && info.ratio_vista > P.RATIO_SAGITAL_MAX) {
    return { causa: "no corresponde a vista de perfil", info };
  }

  if (vista === "frontal" && world) {
    const dz = world[L.HOMBRO_D][2] - world[L.HOMBRO_I][2];
    const dx = Math.abs(world[L.HOMBRO_D][0] - world[L.HOMBRO_I][0]) + 1e-9;
    info.rotacion_tronco = deg(Math.atan2(dz, dx));
    if (Math.abs(info.rotacion_tronco) > P.UMBRAL_ROTACION) {
      return { causa: "rotación significativa del tronco", info };
    }
  }
  return { causa: null, info };
}

// ---------------------------------------------------------------- Mediciones
/** Devuelve {medidas: {var: [valor, conf]}, avisos, orientacion}. */
export function medirFrontal(Pt, vis) {
  const m = {}, avisos = [];
  // +1 si vista anterior (la izquierda del sujeto queda a la derecha de la imagen)
  const lado = Pt[L.HOMBRO_I][0] > Pt[L.HOMBRO_D][0] ? 1 : -1;

  const desnivel = (d, i) => {
    const dy = Pt[i][1] - Pt[d][1];
    const dx = Math.abs(Pt[d][0] - Pt[i][0]) + 1e-9;
    return deg(Math.atan2(dy, dx));
  };
  const add = (clave, idxs, fn) => { if (ok(vis, idxs)) m[clave] = [fn(), conf(vis, idxs)]; };

  add("desnivel_hombros", [L.HOMBRO_D, L.HOMBRO_I], () => desnivel(L.HOMBRO_D, L.HOMBRO_I));
  add("oblicuidad_pelvica", [L.CADERA_D, L.CADERA_I], () => desnivel(L.CADERA_D, L.CADERA_I));

  const cab = ok(vis, [L.OREJA_D, L.OREJA_I]) ? [L.OREJA_D, L.OREJA_I] : [L.OJO_D, L.OJO_I];
  add("inclinacion_cabeza_lateral", cab, () => desnivel(cab[0], cab[1]));
  if (ok(vis, [L.NARIZ, ...cab])) {
    const dist = Math.abs(Pt[cab[0]][0] - Pt[cab[1]][0]) + 1e-9;
    const centro = (Pt[cab[0]][0] + Pt[cab[1]][0]) / 2;
    if (Math.abs(Pt[L.NARIZ][0] - centro) / dist > P.ROTACION_CABEZA) avisos.push("rotacion_cabeza");
  }

  const mc = puntoMedio(Pt[L.CADERA_D], Pt[L.CADERA_I]);
  const mh = puntoMedio(Pt[L.HOMBRO_D], Pt[L.HOMBRO_I]);
  const nucleo = [L.HOMBRO_D, L.HOMBRO_I, L.CADERA_D, L.CADERA_I];
  add("inclinacion_tronco_lateral", nucleo,
      () => deg(Math.atan2((mh[0] - mc[0]) * lado, mc[1] - mh[1])));
  const ancho = Math.abs(Pt[L.HOMBRO_I][0] - Pt[L.HOMBRO_D][0]) + 1e-9;
  add("desplazamiento_lateral_global", nucleo, () => (mh[0] - mc[0]) * lado / ancho * 100);

  for (const [clave, c, r, t, medial] of [
    ["alineacion_rodilla_der_frontal", L.CADERA_D, L.RODILLA_D, L.TOBILLO_D, 1],
    ["alineacion_rodilla_izq_frontal", L.CADERA_I, L.RODILLA_I, L.TOBILLO_I, -1]]) {
    add(clave, [c, r, t], () => {
      const ang = angulo3Puntos(Pt[c], Pt[r], Pt[t]);
      const off = (Pt[r][0] - xEnLinea(Pt[c], Pt[t], Pt[r][1])) * lado;
      return (180 - ang) * (off * medial > 0 ? 1 : -1);
    });
  }
  // ---- v5: centro de masa, triángulos del talle, base, índice intercondíleo, longitud de MMII
  const tob = [L.TOBILLO_D, L.TOBILLO_I];
  const cm = centroDeMasa(Pt, vis, { modo: "ambos" });
  if (cm && ok(vis, [...nucleo, ...tob])) {
    const pies = puntoMedio(Pt[L.TOBILLO_D], Pt[L.TOBILLO_I]);
    m.com_lateral = [(cm.com[0] - pies[0]) * lado / ancho * 100, conf(vis, [...nucleo, ...tob]) * cm.cobertura];
  }
  const talle = [L.CODO_D, L.CODO_I, ...nucleo];
  add("triangulo_talle_asimetria", talle, () => {
    // separación lateral codo–tronco: + hacia lateral de cada lado
    const sep = (h, c, k, haciaLateral) => (Pt[c][0] - xEnLinea(Pt[h], Pt[k], Pt[c][1])) * haciaLateral;
    const der = sep(L.HOMBRO_D, L.CODO_D, L.CADERA_D, -lado), izq = sep(L.HOMBRO_I, L.CODO_I, L.CADERA_I, lado);
    return (der - izq) / ancho * 100;
  });
  const mmii = [L.CADERA_D, L.CADERA_I, L.RODILLA_D, L.RODILLA_I, ...tob];
  const largoD = norma(resta(Pt[L.CADERA_D], Pt[L.TOBILLO_D])), largoI = norma(resta(Pt[L.CADERA_I], Pt[L.TOBILLO_I]));
  const pierna = (largoD + largoI) / 2 + 1e-9;
  add("base_sustentacion", [L.CADERA_D, L.CADERA_I, ...tob], () =>
    Math.abs(Pt[L.TOBILLO_D][0] - Pt[L.TOBILLO_I][0]) / (Math.abs(Pt[L.CADERA_D][0] - Pt[L.CADERA_I][0]) + 1e-9) * 100);
  add("indice_intercondileo", mmii, () =>
    (Math.abs(Pt[L.TOBILLO_D][0] - Pt[L.TOBILLO_I][0]) - Math.abs(Pt[L.RODILLA_D][0] - Pt[L.RODILLA_I][0])) / pierna * 100);
  add("asimetria_longitud_mmii", [L.CADERA_D, L.CADERA_I, ...tob], () => (largoD - largoI) / pierna * 100);

  return { medidas: m, avisos, orientacion: lado > 0 ? "anterior" : "posterior" };
}

export function medirSagital(Pt, vis, lado) {
  const m = {}, avisos = [];
  const [o, h, c, r, t] = LADOS_SAGITAL[lado];
  const ant = Pt[L.NARIZ][0] > Pt[o][0] ? 1 : -1;
  const tronco = norma(resta(Pt[h], Pt[c])) + 1e-9;
  const altura = Math.abs(Pt[t][1] - Pt[o][1]) + 1e-9;
  const angVertical = (inf, sup) =>
    deg(Math.atan2((Pt[sup][0] - Pt[inf][0]) * ant, Pt[inf][1] - Pt[sup][1]));
  const add = (clave, idxs, fn) => { if (ok(vis, idxs)) m[clave] = [fn(), conf(vis, idxs)]; };

  add("anteposicion_cabeza", [o, h, c, L.NARIZ], () => (Pt[o][0] - Pt[h][0]) * ant / tronco * 100);
  add("angulo_hombro_oreja", [o, h, L.NARIZ], () => angVertical(h, o));
  add("anteposicion_hombros", [o, h, t, L.NARIZ], () => (Pt[h][0] - Pt[t][0]) * ant / altura * 100);
  add("inclinacion_tronco_sagital", [h, c, L.NARIZ], () => angVertical(c, h));
  add("posicion_cadera_plomada", [o, c, t, L.NARIZ], () => (Pt[c][0] - Pt[t][0]) * ant / altura * 100);
  add("extension_rodilla", [c, r, t, L.NARIZ], () => {
    const a = resta(Pt[t], Pt[c]), b = resta(Pt[r], Pt[c]);
    const ax = a[0] * ant, ay = -a[1], bx = b[0] * ant, by = -b[1];
    const cruz = ax * by - ay * bx;   // > 0: rodilla anterior a la línea cadera-tobillo
    const ang = angulo3Puntos(Pt[c], Pt[r], Pt[t]);
    return (180 - ang) * (cruz < 0 ? 1 : -1);
  });

  // ---- v5: centro de masa, cabeza, pierna y muslo
  const cm = centroDeMasa(Pt, vis, { modo: "cercano", lado });
  if (cm && ok(vis, [o, h, c, t, L.NARIZ])) {
    m.com_plomada_sagital = [(cm.com[0] - Pt[t][0]) * ant / altura * 100, conf(vis, [o, h, c, t, L.NARIZ]) * cm.cobertura];
    const [ta, pp] = lado === "derecho" ? [L.TALON_D, L.PUNTA_PIE_D] : [L.TALON_I, L.PUNTA_PIE_I];
    const largoPie = (Pt[pp][0] - Pt[ta][0]) * ant;
    if (ok(vis, [ta, pp]) && largoPie > 0.05 * altura) {
      m.com_en_pie = [(cm.com[0] - Pt[ta][0]) * ant / largoPie * 100, conf(vis, [ta, pp, t]) * cm.cobertura];
    }
  }
  const ojo = lado === "derecho" ? L.OJO_D : L.OJO_I;
  add("flexion_cabeza", [o, ojo, L.NARIZ], () =>
    -deg(Math.atan2(-(Pt[ojo][1] - Pt[o][1]), (Pt[ojo][0] - Pt[o][0]) * ant)));
  add("inclinacion_tibia", [r, t, L.NARIZ], () => angVertical(t, r));
  add("inclinacion_muslo", [c, r, L.NARIZ], () => angVertical(r, c));
  return { medidas: m, avisos };
}

/** Mide una muestra con control de calidad. `previo` = pelvis de la muestra válida anterior. */
export function analizarMuestra(vista, lms, w, h, lado, opciones = {}) {
  if (!lms) return { valida: false, causa: "sin detección de persona" };
  const Pt = corregirHorizontal(lms.pts, w, h, opciones.correccionHorizontal || 0);
  const { causa, info } = controlCalidad(vista, Pt, lms.vis, lms.world, w, h, lado);
  if (causa) return { valida: false, causa, info };
  const pelvis = puntoMedio(Pt[L.CADERA_D], Pt[L.CADERA_I]);
  const tronco = norma(resta(puntoMedio(Pt[L.HOMBRO_D], Pt[L.HOMBRO_I]), pelvis)) + 1e-9;
  if (opciones.previo && norma(resta(pelvis, opciones.previo)) / tronco > P.MOVIMIENTO_MAX) {
    return { valida: false, causa: "movimiento (postura no estática)", info, pelvis };
  }
  const res = vista === "frontal" ? medirFrontal(Pt, lms.vis) : medirSagital(Pt, lms.vis, lado);
  return { valida: true, causa: null, info, pelvis, ...res };
}

// ---------------------------------------------------------------- Agregación (3 estados)
/** muestras: [[valor, confianza, idCaptura], ...] */
export function agregar(variable, muestras, minMuestras, lado = null, avisosExtra = []) {
  const spec = VARIABLES[variable];
  const base = { vista: spec.vista, variable, nombre: spec.nombre };
  if (lado) base.lado = lado;
  Object.assign(base, {
    unidad: spec.unidad, metodo: "landmarks_2d", convencion_signo: spec.signo,
    referencia_provisional: spec.referencia, puntos_utilizados: spec.puntos,
  });
  const n = muestras.length;
  if (n === 0 || n < minMuestras) {
    return { ...base, valor: null, direccion: null, confianza: null, estado: "no_evaluable",
      observacion: `Muestras válidas insuficientes (${n}/${minMuestras}).`,
      estadisticos: { n_muestras: n } };
  }
  const v = muestras.map((s) => s[0]);
  const cf = muestras.map((s) => s[1]);
  const med = mediana(v);
  const q1 = percentil(v, 25), q3 = percentil(v, 75);
  const est = { n_muestras: n, mediana: r2(med), p25: r2(q1), p75: r2(q3), iqr: r2(q3 - q1),
    media: r2(media(v)), desv_est: r2(desvEst(v)),
    min: r2(Math.min(...v)), max: r2(Math.max(...v)) };
  const porCaptura = {};
  for (const s of muestras) (porCaptura[s[2]] ||= []).push(s[0]);
  const ids = Object.keys(porCaptura);
  if (ids.length > 1) {
    const meds = Object.fromEntries(ids.map((k) => [k, r2(mediana(porCaptura[k]))]));
    est.mediana_por_captura = meds;
    est.desv_est_entre_capturas = r2(desvEst(Object.values(meds)));
  }
  const c = mediana(cf);
  const ref = spec.referencia;
  const descriptiva = ref === null || ref === undefined;
  const obs = [];
  let estado;
  if (c < P.CONF_MINIMA) {
    estado = "no_evaluable";
    obs.push("Confianza de landmarks insuficiente; requiere evaluación humana.");
  } else if (descriptiva) {
    estado = "medible";
    obs.push("Variable descriptiva, sin referencia provisional.");
  } else if (Math.abs(med) > ref) {
    estado = "sospecha";
    obs.push("Supera la referencia provisional: hallazgo a confirmar clínicamente.");
  } else {
    estado = "medible";
    obs.push("Dentro de la referencia provisional.");
  }
  if (!descriptiva && n > 1 && est.iqr > ref) obs.push("Baja consistencia entre muestras (IQR mayor que la referencia).");
  if (!descriptiva && (est.desv_est_entre_capturas || 0) > ref) obs.push("Baja consistencia entre capturas.");
  obs.push(...avisosExtra);
  obs.push(spec.obs);
  let direccion = null;
  if (spec.dir) {
    direccion = !descriptiva && Math.abs(med) < 0.05 * ref ? "sin desviación apreciable"
      : med > 0 ? spec.dir[0] : spec.dir[1];
  }
  return { ...base, valor: r2(med), direccion,
    confianza: r2(c), estado, observacion: obs.join(" "), estadisticos: est };
}

export function resultadosCurvaturas(lados) {
  const res = [];
  for (const lado of lados) {
    for (const [variable, [nombre, motivo]] of Object.entries(CURVATURAS)) {
      res.push({ vista: "sagital", variable, nombre, lado, valor: null, unidad: null,
        direccion: null, metodo: "no_disponible", confianza: null, estado: "no_evaluable",
        observacion: motivo + " No se emite etiqueta diagnóstica sin un método validado (fase 2 del protocolo)." });
    }
  }
  return res;
}

/**
 * Agrega las capturas seleccionadas de una vista.
 * capturas: [{id, vista, tipo:'foto'|'rafaga'|'video', lado, muestras:[{valida, medidas, avisos, ...}]}]
 * Devuelve {resultados, representativas:[{lado, captura, idxMuestra}]}
 */
export function agregarVista(vista, capturas) {
  const grupos = new Map();
  for (const cap of capturas) {
    const clave = vista === "sagital" ? cap.lado : null;
    if (!grupos.has(clave)) grupos.set(clave, { regs: [], hayVideo: false });
    const g = grupos.get(clave);
    if (cap.tipo !== "foto") g.hayVideo = true;
    cap.muestras.forEach((mu, idx) => {
      if (mu.valida) g.regs.push({ captura: cap.id, idx, medidas: mu.medidas, avisos: mu.avisos || [] });
    });
  }
  const vars = Object.keys(VARIABLES).filter((k) => VARIABLES[k].vista === vista);
  const resultados = [], representativas = [];
  for (const [lado, g] of grupos) {
    const minM = g.hayVideo ? P.MIN_MUESTRAS_VIDEO : 1;
    const resGrupo = vars.map((variable) => {
      const ms = g.regs.filter((r) => variable in r.medidas)
        .map((r) => [r.medidas[variable][0], r.medidas[variable][1], r.captura]);
      const extra = [];
      if (variable === "inclinacion_cabeza_lateral" && g.regs.length) {
        const nRot = g.regs.filter((r) => r.avisos.includes("rotacion_cabeza")).length;
        if (nRot / g.regs.length > 0.3) {
          extra.push(`Rotación de cabeza detectada en ${Math.round(100 * nRot / g.regs.length)}% de las muestras; interpretar con cautela.`);
        }
      }
      return agregar(variable, ms, minM, lado, extra);
    });
    resultados.push(...resGrupo);
    if (g.regs.length) {
      const distancia = (r) => {
        let d = 0;
        for (const res of resGrupo) {
          if (res.valor === null) continue;
          if (!(res.variable in r.medidas)) { d += 5; continue; }
          const ref = res.referencia_provisional ?? Math.max(1, Math.abs(res.valor) * 0.2);
          const escala = Math.max(res.estadisticos.iqr, 0.25 * ref, 1e-6);
          d += Math.abs(r.medidas[res.variable][0] - res.valor) / escala;
        }
        return d;
      };
      const rep = g.regs.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
      representativas.push({ vista, lado, captura: rep.captura, idxMuestra: rep.idx, resultados: resGrupo });
    }
  }
  if (vista === "sagital") resultados.push(...resultadosCurvaturas([...grupos.keys()].filter(Boolean)));
  return { resultados, representativas };
}
