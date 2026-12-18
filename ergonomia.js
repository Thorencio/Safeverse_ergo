/*
 * ergonomia.js — Motor de ergonomía laboral (sin dependencias del navegador; se prueba con Node).
 *
 * 1. medir():     ángulos 2D de la postura de trabajo a partir de los puntos de MediaPipe.
 * 2. reba():      método REBA (Hignett y McAtamney, 2000; tablas según NTP 601 del INSST).
 * 3. riesgos():   índice orientativo por zona del cuerpo y trastornos asociados a esa exposición.
 * 4. sugerencias(): medidas de control según zona, factor y tarea.
 *
 * El índice por zona (3) es PROPIO de Safeverse y NO está validado: ordena prioridades a partir de
 * factores con respaldo epidemiológico (NIOSH 97-141, 1997; rodilla: Wang y cols., 2020). No estima
 * la probabilidad de que una persona enferme ni diagnostica.
 */
import { L } from "./analisis.js";
import { calcularTodos, firmadoArriba } from "./articular.js";

export const VERSION_ERGO = "ergonomia-reba-2d 0.1";
const VIS = 0.5;
const LADO = {
  derecho: { c: "der", H: L.HOMBRO_D, C: L.CODO_D, M: L.MUNECA_D, X: L.INDICE_D, K: L.CADERA_D, R: L.RODILLA_D, T: L.TOBILLO_D, O: L.OREJA_D },
  izquierdo: { c: "izq", H: L.HOMBRO_I, C: L.CODO_I, M: L.MUNECA_I, X: L.INDICE_I, K: L.CADERA_I, R: L.RODILLA_I, T: L.TOBILLO_I, O: L.OREJA_I },
};
export const PUNTOS_LADO = LADO;
const resta = (a, b) => [a[0] - b[0], a[1] - b[1]];

// ------------------------------------------------------------------ 1. Medición
/**
 * Hacia dónde mira la persona en perfil (+1 derecha de la imagen). La cabeza no basta: al trabajar
 * agachada, la nariz puede quedar a cualquier lado de la oreja. Se suman pies, inclinación y cabeza.
 */
export function direccion(P, vis, aj = null) {
  const ve = (...i) => i.every((k) => vis[k] >= VIS || aj?.has(k));
  let voto = 0;
  for (const [t, p] of [[L.TALON_D, L.PUNTA_PIE_D], [L.TALON_I, L.PUNTA_PIE_I]]) {
    if (!ve(t, p)) continue;
    const v = resta(P[p], P[t]); voto += 2 * v[0] / (Math.hypot(...v) || 1);
  }
  for (const S of Object.values(LADO)) {
    if (!ve(S.H, S.K)) continue;
    const v = resta(P[S.H], P[S.K]), f = v[0] / (Math.hypot(...v) || 1);
    if (Math.abs(f) > 0.5) { voto += 3 * Math.sign(f); break; }   // más de 30°: se asume flexión
  }
  const oreja = (P[L.OREJA_D][0] + P[L.OREJA_I][0]) / 2;
  voto += 0.8 * Math.sign(P[L.NARIZ][0] - oreja);
  return voto >= 0 ? 1 : -1;
}

/** Ángulos de la postura. Cada uno: {valor, confianza, vertice, ref, rayo} o ausente si no se puede medir. */
export function medir({ vista, lado, pts: P, vis, ajustados = null }) {
  const S = LADO[lado], m = {};
  const ve = (...i) => i.every((k) => vis[k] >= VIS || ajustados?.has(k));
  const cf = (...i) => i.reduce((a, k) => a + (ajustados?.has(k) ? 1 : vis[k]), 0) / i.length;
  if (vista === "sagital") {
    const s = direccion(P, vis, ajustados);
    const { angulos: a } = calcularTodos("sagital", P, vis, ajustados, s);
    const poner = (k, id) => { if (a[`${id}_${S.c}`]) m[k] = { ...a[`${id}_${S.c}`] }; };
    poner("tronco", "tronco_sag"); poner("brazo", "hombro_flex"); poner("antebrazo", "codo_flex"); poner("rodilla", "rodilla_flex");
    if (m.brazo && m.brazo.valor < -90) m.brazo.valor += 360;       // brazo sobre la cabeza
    if (m.rodilla) m.rodilla.valor = Math.abs(m.rodilla.valor);
    if (ve(S.K, S.H, S.O)) {
      const tr = resta(P[S.H], P[S.K]), ca = resta(P[S.O], P[S.H]), k = Math.hypot(...ca) / (Math.hypot(...tr) || 1);
      m.cuello = { valor: -firmadoArriba(tr, ca, s), confianza: cf(S.K, S.H, S.O), vertice: P[S.H], ref: [P[S.H][0] + tr[0] * k, P[S.H][1] + tr[1] * k], rayo: P[S.O] };
    }
  } else {
    const { angulos: a } = calcularTodos("frontal", P, vis, ajustados);
    if (a[`hombro_abd_${S.c}`]) { m.brazo = { ...a[`hombro_abd_${S.c}`] }; m.brazo.valor = Math.abs(m.brazo.valor); }
    if (a.tronco_lat) m.tronco_lateral = { ...a.tronco_lat };
  }
  if (ve(S.C, S.M, S.X)) {
    const an = resta(P[S.M], P[S.C]), ma = resta(P[S.X], P[S.M]);
    m.muneca = { valor: Math.abs(firmadoArriba(an, ma, 1)), confianza: cf(S.C, S.M, S.X), vertice: P[S.M], ref: P[S.M], rayo: P[S.X] };
  }
  return m;
}

// ------------------------------------------------------------------ 2. REBA
export const SEGMENTOS = {
  tronco: { nombre: "Tronco", cortes: [-20, -5, 5, 20, 60], opciones: [[1, "Erguido"], [2, "Hasta 20° adelante o atrás"], [3, "20° a 60° adelante, o más de 20° atrás"], [4, "Más de 60° adelante"]],
    de: (v) => (Math.abs(v) <= 5 ? 1 : Math.abs(v) <= 20 ? 2 : v > 60 ? 4 : 3), mods: [["tronco_giro", "Gira o se inclina de lado"]] },
  cuello: { nombre: "Cuello", cortes: [-5, 20], opciones: [[1, "Hasta 20° adelante"], [2, "Más de 20° adelante, o hacia atrás"]],
    de: (v) => (v >= -5 && v <= 20 ? 1 : 2), mods: [["cuello_giro", "Gira o se inclina de lado"]] },
  apoyo: { nombre: "Apoyo de piernas", cortes: [], opciones: [[1, "En ambos pies, caminando o sentada"], [2, "En un solo pie, o inestable"]], mods: [] },
  rodilla: { nombre: "Rodillas", cortes: [30, 60], opciones: [[0, "Casi estiradas (menos de 30°)"], [1, "Dobladas 30° a 60°"], [2, "Dobladas más de 60° (no sentada)"]],
    de: (v) => (v < 30 ? 0 : v <= 60 ? 1 : 2), mods: [["arrodillada", "Apoya las rodillas en el suelo"]] },
  brazo: { nombre: "Brazo", cortes: [-20, 20, 45, 90], opciones: [[1, "Junto al cuerpo (hasta 20°)"], [2, "20° a 45° adelante, o más de 20° atrás"], [3, "45° a 90°"], [4, "Más de 90° (sobre el hombro)"]],
    de: (v) => (v >= -20 && v <= 20 ? 1 : v < -20 || v <= 45 ? 2 : v <= 90 ? 3 : 4),
    mods: [["brazo_abd", "Separado del cuerpo o rotado"], ["hombro_alto", "Hombro encogido"], ["brazo_apoyo", "Brazo apoyado"]] },
  antebrazo: { nombre: "Antebrazo", cortes: [60, 100], opciones: [[1, "Codo entre 60° y 100°"], [2, "Codo menos de 60° o más de 100°"]], de: (v) => (v >= 60 && v <= 100 ? 1 : 2), mods: [] },
  muneca: { nombre: "Muñeca", cortes: [15], opciones: [[1, "Recta (hasta 15°)"], [2, "Doblada más de 15°"]], de: (v) => (v <= 15 ? 1 : 2), mods: [["muneca_giro", "Torcida o desviada de lado"]] },
};
/** ¿El ángulo está tan cerca de un corte que el error de la foto puede cambiar la categoría? */
export const cercaDelCorte = (seg, v, margen = 5) => SEGMENTOS[seg].cortes.some((c) => Math.abs(v - c) < margen && !(seg === "tronco" && Math.abs(c) === 5));

// Tabla A: [cuello-1][tronco-1][piernas-1]
const TA = [
  [[1, 2, 3, 4], [2, 3, 4, 5], [2, 4, 5, 6], [3, 5, 6, 7], [4, 6, 7, 8]],
  [[1, 2, 3, 4], [3, 4, 5, 6], [4, 5, 6, 7], [5, 6, 7, 8], [6, 7, 8, 9]],
  [[3, 3, 5, 6], [4, 5, 6, 7], [5, 6, 7, 8], [6, 7, 8, 9], [7, 8, 9, 9]],
];
// Tabla B: [antebrazo-1][brazo-1][muñeca-1]
const TB = [
  [[1, 2, 2], [1, 2, 3], [3, 4, 5], [4, 5, 5], [6, 7, 8], [7, 8, 8]],
  [[1, 2, 3], [2, 3, 4], [4, 5, 5], [5, 6, 7], [7, 8, 8], [8, 9, 9]],
];
const TC = [
  [1, 1, 1, 2, 3, 3, 4, 5, 6, 7, 7, 7], [1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 7, 8], [2, 3, 3, 3, 4, 5, 6, 7, 7, 8, 8, 8],
  [3, 4, 4, 4, 5, 6, 7, 8, 8, 9, 9, 9], [4, 4, 4, 5, 6, 7, 8, 8, 9, 9, 9, 9], [6, 6, 6, 7, 8, 8, 9, 9, 10, 10, 10, 10],
  [7, 7, 7, 8, 9, 9, 9, 10, 10, 11, 11, 11], [8, 8, 8, 9, 10, 10, 10, 10, 10, 11, 11, 11], [9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12],
  [10, 10, 10, 11, 11, 11, 11, 12, 12, 12, 12, 12], [11, 11, 11, 11, 12, 12, 12, 12, 12, 12, 12, 12], Array(12).fill(12),
];
const lim = (v, a, b) => Math.max(a, Math.min(b, v));

/** REBA con todos los datos definidos. */
export function rebaCompleto(seg, mods, c) {
  const tronco = lim(seg.tronco + (mods.tronco_giro ? 1 : 0), 1, 5);
  const cuello = lim(seg.cuello + (mods.cuello_giro ? 1 : 0), 1, 3);
  const piernas = lim(seg.apoyo + seg.rodilla, 1, 4);
  const brazo = lim(seg.brazo + (mods.brazo_abd ? 1 : 0) + (mods.hombro_alto ? 1 : 0) - (mods.brazo_apoyo ? 1 : 0), 1, 6);
  const antebrazo = seg.antebrazo, muneca = lim(seg.muneca + (mods.muneca_giro ? 1 : 0), 1, 3);
  const tablaA = TA[cuello - 1][tronco - 1][piernas - 1], tablaB = TB[antebrazo - 1][brazo - 1][muneca - 1];
  const A = lim(tablaA + c.carga + c.sacudida, 1, 12), B = lim(tablaB + c.agarre, 1, 12);
  const C = TC[A - 1][B - 1], actividad = c.estatica + c.repetitiva + c.brusca;
  return { total: C + actividad, A, B, C, tablaA, tablaB, actividad, partes: { tronco, cuello, piernas, brazo, antebrazo, muneca } };
}

export function nivelReba(n) {
  if (n <= 1) return { clave: "inapreciable", nombre: "Inapreciable", accion: "No requiere cambios.", color: 0 };
  if (n <= 3) return { clave: "bajo", nombre: "Bajo", accion: "Puede requerir cambios.", color: 0 };
  if (n <= 7) return { clave: "medio", nombre: "Medio", accion: "Requiere cambios en la tarea.", color: 1 };
  if (n <= 10) return { clave: "alto", nombre: "Alto", accion: "Requiere cambios pronto.", color: 2 };
  return { clave: "muy_alto", nombre: "Muy alto", accion: "Requiere cambios de inmediato.", color: 2 };
}

/** Condiciones de la tarea → puntos REBA. Devuelve null en lo que no se ha respondido. */
export function puntosCondiciones(c) {
  const sn = (v) => (v === "si" ? 1 : v === "no" ? 0 : null);
  const kg = c.kg === "" || c.kg == null ? null : Number(c.kg);
  return {
    carga: kg === null || !Number.isFinite(kg) ? null : kg < 5 ? 0 : kg <= 10 ? 1 : 2,
    sacudida: c.sacudida ? 1 : 0,
    agarre: c.agarre === "" || c.agarre == null ? null : Number(c.agarre),
    estatica: sn(c.estatica), repetitiva: sn(c.repetitiva), brusca: c.brusca ? 1 : 0,
  };
}
const NOMBRE_COND = { carga: "peso que manipula", agarre: "agarre", estatica: "postura mantenida", repetitiva: "repetición" };

/** REBA con datos faltantes: entrega el rango posible y qué falta. */
export function reba(seg, mods, cond) {
  const c = puntosCondiciones(cond), faltan = [], s0 = {}, s1 = {}, c0 = { ...c }, c1 = { ...c };
  for (const [k, d] of Object.entries(SEGMENTOS)) {
    const vs = d.opciones.map((o) => o[0]);
    if (seg[k] == null) { faltan.push(d.nombre.toLowerCase()); s0[k] = vs[0]; s1[k] = vs.at(-1); } else s0[k] = s1[k] = seg[k];
  }
  for (const [k, max] of [["carga", 2], ["agarre", 3], ["estatica", 1], ["repetitiva", 1]]) {
    if (c[k] === null) { faltan.push(NOMBRE_COND[k]); c0[k] = 0; c1[k] = max; }
  }
  const min = rebaCompleto(s0, mods, c0), max = rebaCompleto(s1, mods, c1);
  return { min: min.total, max: max.total, completo: !faltan.length, faltan, detalle: faltan.length ? null : min };
}

// ------------------------------------------------------------------ 3. Riesgo por zona
export const ZONAS = {
  cuello: { nombre: "Cuello", trastornos: ["síndrome de tensión cervical", "cervicalgia mecánica"] },
  hombro: { nombre: "Hombro", trastornos: ["tendinopatía del manguito rotador", "bursitis subacromial"] },
  codo: { nombre: "Codo", trastornos: ["epicondilitis (tendinopatía lateral)", "epitrocleítis (tendinopatía medial)"] },
  muneca: { nombre: "Muñeca y mano", trastornos: ["tenosinovitis de De Quervain", "tendinitis de flexores o extensores", "dedo en gatillo", "síndrome del túnel carpiano"] },
  lumbar: { nombre: "Zona lumbar", trastornos: ["lumbago mecánico", "lesión discal lumbar"] },
  rodilla: { nombre: "Rodilla", trastornos: ["bursitis prerrotuliana", "tendinopatía rotuliana", "artrosis de rodilla (exposición de años)"] },
};
export const NIVELES = ["Bajo", "Medio", "Alto"];

/**
 * Índice orientativo: suma puntos por factor presente. Bajo 0–1, medio 2–3, alto 4 o más y al menos
 * dos factores distintos (la combinación de factores tiene el respaldo epidemiológico más fuerte).
 */
export function riesgos(seg, mods, cond) {
  const c = puntosCondiciones(cond);
  const est = c.estatica === 1, rep = c.repetitiva === 1, carga = c.carga || 0, kg = Number(cond.kg) || 0;
  const mano = { "": 0, no: 0, moderada: 1, intensa: 2 }[cond.mano ?? ""] || 0;
  const F = {
    cuello: [["postura del cuello", seg.cuello == null ? 0 : seg.cuello - 1 + (mods.cuello_giro ? 1 : 0)], ["postura mantenida", est ? 1 : 0], ["trabajo repetitivo de brazos", rep && seg.cuello === 2 ? 1 : 0]],
    hombro: [["brazo elevado o separado", seg.brazo == null ? 0 : lim(seg.brazo - 1 + (mods.brazo_abd ? 1 : 0) + (mods.hombro_alto ? 1 : 0) - (mods.brazo_apoyo ? 1 : 0), 0, 3)], ["repetición", rep ? 1 : 0], ["postura mantenida", est && (seg.brazo || 0) > 1 ? 1 : 0], ["carga", carga ? 1 : 0]],
    codo: [["fuerza de mano", mano], ["repetición", rep ? 1 : 0], ["codo fuera de rango cómodo", seg.antebrazo === 2 && (rep || mano) ? 1 : 0], ["vibración", cond.vibracion ? 1 : 0]],
    muneca: [["muñeca doblada o desviada", seg.muneca == null ? 0 : seg.muneca - 1 + (mods.muneca_giro ? 1 : 0)], ["repetición", rep ? 1 : 0], ["fuerza de mano", mano], ["vibración", cond.vibracion ? 1 : 0]],
    lumbar: [["tronco inclinado o girado", seg.tronco == null ? 0 : Math.max(0, seg.tronco - 2) + (seg.tronco === 3 ? 1 : 0) + (seg.tronco === 4 ? 1 : 0) + (mods.tronco_giro ? 1 : 0)], ["peso de la carga", carga + (kg > 20 ? 1 : 0)], ["postura mantenida", est && (seg.tronco || 0) > 1 ? 1 : 0], ["repetición", rep && ((seg.tronco || 0) > 2 || carga) ? 1 : 0]],
    rodilla: [["rodillas dobladas", seg.rodilla || 0], ["rodillas apoyadas en el suelo", mods.arrodillada ? 2 : 0], ["postura mantenida", est && (seg.rodilla || mods.arrodillada) ? 1 : 0], ["peso de la carga", carga === 2 && seg.rodilla ? 1 : 0]],
  };
  const SEG = { cuello: "cuello", hombro: "brazo", codo: "antebrazo", muneca: "muneca", lumbar: "tronco", rodilla: "rodilla" };
  const USA = { cuello: ["estatica", "repetitiva"], hombro: ["estatica", "repetitiva", "carga"], codo: ["repetitiva", "mano"], muneca: ["repetitiva", "mano"], lumbar: ["estatica", "repetitiva", "carga"], rodilla: ["estatica", "carga"] };
  const out = {};
  for (const [z, d] of Object.entries(ZONAS)) {
    const act = F[z].filter((f) => f[1] > 0);
    let pts = act.reduce((a, f) => a + f[1], 0), n = act.length;
    const factores = act.map((f) => f[0]);
    if (pts && cond.horas === "mas4") { pts += 1; n += 1; factores.push("más de 4 horas al día"); }
    if (pts && cond.horas === "menos2") pts -= 1;
    const nivel = pts >= 4 && n >= 2 ? 2 : pts >= 2 ? 1 : 0;
    const provisional = seg[SEG[z]] == null || !cond.horas || USA[z].some((k) => (k === "mano" ? !cond.mano : c[k] === null));
    out[z] = { zona: z, nombre: d.nombre, trastornos: d.trastornos, puntos: pts, nivel, factores, provisional };
  }
  return out;
}

// ------------------------------------------------------------------ 4. Tareas y sugerencias
export const TAREAS = {
  cosecha_altura: "Cosecha en altura (cereza, uva, palta)",
  cosecha_media: "Cosecha a media altura (arándano, pimentón)",
  cosecha_suelo: "Cosecha a ras de suelo (frutilla, hortaliza)",
  invernadero: "Invernadero: amarre, deshoje, conducción",
  poda: "Poda o raleo con tijera",
  packing: "Packing: selección y embalaje",
  carga: "Carga y traslado de bandejas o capachos",
  desmalezado: "Desmalezado o azadón",
  otra: "Otra tarea",
};
const I = "Equipo y puesto", O = "Organización", P_ = "Técnica de trabajo";
// [zona, tipo, texto, condición (seg, mods, cond, tarea)]. Orden de tipos: primero se cambia el puesto, al final la técnica.
const BASE = [
  ["lumbar", I, "Acercar el trabajo a la altura entre cadera y pecho: banquillo con ruedas o carro de cosecha para las plantas bajas, o subir el cultivo en mesas o camellones.", (s, m, c, t) => s.tronco >= 3 && ["cosecha_suelo", "cosecha_media", "invernadero", "desmalezado", "otra"].includes(t)],
  ["lumbar", I, "Dejar herramientas, amarras y bandejas sobre un carro o soporte a la altura de la cadera, no en el suelo.", (s) => s.tronco >= 3],
  ["lumbar", I, "Usar carro, transpaleta o cinta para trasladar bandejas, y apilar entre la altura de las rodillas y los hombros.", (s, m, c, t) => Number(c.kg) >= 5 || t === "carga"],
  ["lumbar", I, "Reducir el peso por viaje: bandejas más chicas o capachos llenos hasta la mitad.", (s, m, c) => Number(c.kg) > 10],
  ["lumbar", I, "Usar mango largo, ajustado a la estatura, para trabajar con el tronco más erguido.", (s, m, c, t) => t === "desmalezado"],
  ["lumbar", P_, "Mover los pies para quedar de frente a la planta o a la carga, en vez de girar la cintura.", (s, m) => !!m.tronco_giro],
  ["lumbar", P_, "Acercarse a la planta y apoyar una rodilla (con rodillera) o un antebrazo cuando haya que trabajar abajo.", (s) => s.tronco >= 3],
  ["hombro", I, "Usar plataforma, banquillo estable o escala de tres patas para trabajar con las manos bajo la altura del hombro.", (s, m, c, t) => s.brazo === 4 || (t === "cosecha_altura" && s.brazo >= 3)],
  ["hombro", I, "Usar tijera o gancho con extensión para la fruta alta.", (s, m, c, t) => s.brazo === 4 && ["cosecha_altura", "poda", "otra"].includes(t)],
  ["hombro", I, "Acercar el material a menos de un antebrazo de distancia y ajustar la altura de la mesa al codo.", (s, m, c, t) => s.brazo >= 2 && t === "packing"],
  ["hombro", I, "Repartir el peso del capacho en ambos hombros con arnés acolchado.", (s, m, c, t) => Number(c.kg) >= 5 && ["cosecha_altura", "cosecha_media", "carga"].includes(t)],
  ["hombro", P_, "Acercarse a la planta y trabajar con los codos cerca del cuerpo.", (s, m) => s.brazo >= 3 || !!m.brazo_abd],
  ["codo", I, "Si usa tijera, que esté afilada, lubricada y sea del tamaño de la mano, con resorte de apertura y mango acolchado.", (s, m, c, t) => ["moderada", "intensa"].includes(c.mano)],
  ["muneca", I, "Elegir tijeras de mango angulado para mantener la muñeca recta y cambiarlas cuando pierdan filo.", (s, m, c, t) => s.muneca === 2 && ["poda", "cosecha_altura", "cosecha_media", "invernadero"].includes(t)],
  ["muneca", I, "Reemplazar el amarre manual por clips o engrapadora de amarre.", (s, m, c, t) => t === "invernadero" && c.repetitiva === "si"],
  ["muneca", I, "Usar guantes de la talla correcta: los guantes sueltos obligan a apretar más.", (s, m, c) => ["moderada", "intensa"].includes(c.mano) || Number(c.agarre) >= 1],
  ["muneca", I, "Mejorar el agarre con bandejas que tengan asas.", (s, m, c) => Number(c.agarre) >= 2],
  ["muneca", P_, "Alternar las manos cuando la tarea lo permita.", (s, m, c) => c.repetitiva === "si"],
  ["cuello", I, "Ajustar la altura o inclinación del trabajo para no mantener la cabeza agachada ni echada hacia atrás.", (s, m, c, t) => s.cuello === 2 && ["packing", "invernadero", "otra"].includes(t)],
  ["cuello", P_, "Cambiar de altura o de hilera cada cierto tiempo para variar la posición de la cabeza.", (s) => s.cuello === 2],
  ["rodilla", I, "Entregar rodilleras o un cojín, y un banquillo bajo con ruedas para avanzar sin ponerse de pie y agacharse cada vez.", (s, m) => s.rodilla === 2 || !!m.arrodillada],
  ["rodilla", P_, "Alternar entre arrodillarse con apoyo, sentarse en banquillo y estar de pie.", (s, m) => s.rodilla === 2 || !!m.arrodillada],
  ["codo", I, "Reducir la vibración: herramientas con mantención al día, empuñadura antivibración y menos tiempo continuo de uso.", (s, m, c) => !!c.vibracion],
];
const GENERALES = [
  [O, "Agregar pausas breves y frecuentes, por ejemplo 5 minutos por hora, sin que reduzcan el pago a trato.", (s, m, c) => c.repetitiva === "si" || c.estatica === "si" || c.horas === "mas4"],
  [O, "Rotar durante la jornada hacia tareas que usen otras zonas del cuerpo.", (s, m, c) => c.horas === "mas4" || c.repetitiva === "si"],
];

/** Sugerencias ordenadas: primero las zonas con mayor índice; dentro de cada una, primero el puesto. */
export function sugerencias(seg, mods, cond, tarea, rz) {
  const orden = { [I]: 0, [O]: 1, [P_]: 2 }, out = [];
  for (const [zona, tipo, texto, si] of BASE) {
    if (rz[zona].nivel > 0 && si(seg, mods, cond, tarea)) out.push({ zona: ZONAS[zona].nombre, tipo, texto, peso: rz[zona].puntos * 10 - orden[tipo] * 4 });
  }
  const max = Math.max(...Object.values(rz).map((r) => r.puntos));
  if (max >= 2) for (const [tipo, texto, si] of GENERALES) if (si(seg, mods, cond)) out.push({ zona: "General", tipo, texto, peso: max * 10 - 5 });
  return out.sort((a, b) => b.peso - a.peso).map(({ peso, ...x }) => x);
}

/** Avisos sobre normas chilenas. */
export function avisosChile(cond, molestias = []) {
  const a = [], kg = Number(cond.kg) || 0;
  if (kg > 25) a.push({ grave: true, texto: `${kg} kg supera el máximo legal de 25 kg para manejo manual (Código del Trabajo, art. 211-H).` });
  else if (kg > 20) a.push({ grave: true, texto: `${kg} kg supera el máximo legal de 20 kg para mujeres y menores de 18 años (Código del Trabajo, art. 211-J).` });
  if (kg >= 3) a.push({ grave: false, texto: "Las embarazadas no pueden hacer carga y descarga manual (Código del Trabajo, art. 211-I)." });
  const f = [];
  if (cond.repetitiva === "si") f.push("trabajo repetitivo de extremidades superiores");
  if (cond.estatica === "si") f.push("postura de trabajo estática");
  if (kg >= 3) f.push(   // bajo 3 kg no se considera manejo manual de carga (ISO 11228-1)
    "manejo manual de carga");
  if (cond.vibracion) f.push("vibración mano-brazo");
  if (f.length) a.push({ grave: false, texto: `Hay indicios de estos factores del Protocolo TMERT (MINSAL, versión 3): ${f.join(", ")}. Corresponde hacer la identificación que pide el protocolo con el organismo administrador.` });
  if (molestias.length) a.push({ grave: true, texto: `Refiere molestias en: ${molestias.join(", ")}. Si pueden tener relación con el trabajo, corresponde la denuncia (DIEP) ante el organismo administrador (ACHS, Mutual, IST o ISL). La puede presentar el empleador o la propia trabajadora.` });
  return a;
}
