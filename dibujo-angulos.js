/*
 * dibujo-angulos.js — Esqueleto completo y arcos de ángulos sobre canvas.
 */
import { L } from "./analisis.js";
import { VIS_MIN, fmtAng } from "./articular.js";

const CONEXIONES = [
  [L.HOMBRO_D, L.HOMBRO_I], [L.CADERA_D, L.CADERA_I], [L.HOMBRO_D, L.CADERA_D], [L.HOMBRO_I, L.CADERA_I],
  [L.HOMBRO_D, L.CODO_D], [L.CODO_D, L.MUNECA_D], [L.HOMBRO_I, L.CODO_I], [L.CODO_I, L.MUNECA_I],
  [L.CADERA_D, L.RODILLA_D], [L.RODILLA_D, L.TOBILLO_D], [L.CADERA_I, L.RODILLA_I], [L.RODILLA_I, L.TOBILLO_I],
  [L.TOBILLO_D, L.TALON_D], [L.TALON_D, L.PUNTA_PIE_D], [L.TOBILLO_D, L.PUNTA_PIE_D],
  [L.TOBILLO_I, L.TALON_I], [L.TALON_I, L.PUNTA_PIE_I], [L.TOBILLO_I, L.PUNTA_PIE_I],
  [L.OREJA_D, L.HOMBRO_D], [L.OREJA_I, L.HOMBRO_I],
];
export const PUNTOS_CUERPO = [L.NARIZ, L.OREJA_D, L.OREJA_I, L.HOMBRO_D, L.HOMBRO_I, L.CODO_D, L.CODO_I, L.MUNECA_D, L.MUNECA_I,
  L.CADERA_D, L.CADERA_I, L.RODILLA_D, L.RODILLA_I, L.TOBILLO_D, L.TOBILLO_I, L.TALON_D, L.TALON_I, L.PUNTA_PIE_D, L.PUNTA_PIE_I];

export const COLORES = { hueso: "rgba(255,255,255,.75)", sombra: "rgba(0,0,0,.45)", medido: "#F2C230", arco: "rgba(242,194,48,.28)",
  punto: "#E5484D", ajustado: "#3FC1D9", manual: "#3FC1D9", etiqueta: "rgba(15,22,30,.82)" };

export const grosorBase = (w) => Math.max(2, Math.round(w / 320));

export function esqueleto(ctx, P, vis, w, opciones = {}) {
  const g = opciones.grosor || grosorBase(w);
  const ok = (i) => vis[i] >= VIS_MIN || opciones.ajustados?.has(i);
  ctx.save();
  ctx.lineCap = "round";
  for (const [a, b] of CONEXIONES) {
    if (!ok(a) || !ok(b)) continue;
    ctx.strokeStyle = COLORES.sombra; ctx.lineWidth = g + 2;
    ctx.beginPath(); ctx.moveTo(...P[a]); ctx.lineTo(...P[b]); ctx.stroke();
    ctx.strokeStyle = COLORES.hueso; ctx.lineWidth = g;
    ctx.beginPath(); ctx.moveTo(...P[a]); ctx.lineTo(...P[b]); ctx.stroke();
  }
  if (opciones.puntos !== false) {
    for (const i of PUNTOS_CUERPO) {
      if (!ok(i)) continue;
      ctx.fillStyle = opciones.ajustados?.has(i) ? COLORES.ajustado : COLORES.punto;
      ctx.beginPath(); ctx.arc(P[i][0], P[i][1], g * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = COLORES.sombra; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  ctx.restore();
}

function linea(ctx, a, b, color, g, dash) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = g; ctx.lineCap = "round";
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
}

/** Etiqueta con fondo oscuro. Devuelve el rectángulo ocupado. */
export function etiqueta(ctx, texto, x, y, w, ocupados = []) {
  const fs = Math.max(12, Math.round(w / 38));
  ctx.save();
  ctx.font = `700 ${fs}px "Atkinson Hyperlegible", system-ui, sans-serif`;
  const tw = ctx.measureText(texto).width, pad = fs * 0.35, hh = fs * 1.35;
  let rx = x - tw / 2 - pad, ry = y - hh / 2;
  // evita superposiciones simples desplazando hacia abajo
  for (let k = 0; k < 6 && ocupados.some((o) => rx < o.x + o.w && rx + tw + 2 * pad > o.x && ry < o.y + o.h && ry + hh > o.y); k++) ry += hh + 2;
  rx = Math.max(2, Math.min(rx, ctx.canvas.width - tw - 2 * pad - 2));
  ctx.fillStyle = COLORES.etiqueta;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(rx, ry, tw + 2 * pad, hh, hh / 3) : ctx.rect(rx, ry, tw + 2 * pad, hh); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textBaseline = "middle";
  ctx.fillText(texto, rx + pad, ry + hh / 2 + 1);
  ctx.restore();
  const r = { x: rx, y: ry, w: tw + 2 * pad, h: hh };
  ocupados.push(r);
  return r;
}

/**
 * Dibuja un ángulo: semirrecta de referencia punteada, semirrecta medida, arco y valor.
 * r: {vertice, ref, rayo, valor}
 */
export function arco(ctx, r, w, opciones = {}) {
  const g = opciones.grosor || grosorBase(w);
  const color = opciones.color || COLORES.medido;
  const V = r.vertice;
  const lr = Math.hypot(r.ref[0] - V[0], r.ref[1] - V[1]), la = Math.hypot(r.rayo[0] - V[0], r.rayo[1] - V[1]);
  linea(ctx, V, r.ref, "rgba(255,255,255,.9)", Math.max(1.5, g * 0.6), [g * 3, g * 2.5]);
  linea(ctx, V, r.rayo, color, g);
  const a0 = Math.atan2(r.ref[1] - V[1], r.ref[0] - V[0]);
  const a1 = Math.atan2(r.rayo[1] - V[1], r.rayo[0] - V[0]);
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const rad = Math.max(12, Math.min(0.45 * Math.min(lr, la), w * 0.09));
  ctx.save();
  ctx.fillStyle = opciones.relleno || COLORES.arco;
  ctx.beginPath(); ctx.moveTo(V[0], V[1]); ctx.arc(V[0], V[1], rad, a0, a1, d < 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, g * 0.7);
  ctx.beginPath(); ctx.arc(V[0], V[1], rad, a0, a1, d < 0); ctx.stroke();
  ctx.restore();
  if (opciones.texto !== false) {
    const am = a0 + d / 2;
    const lx = V[0] + Math.cos(am) * (rad + w * 0.045), ly = V[1] + Math.sin(am) * (rad + w * 0.045);
    etiqueta(ctx, opciones.texto || fmtAng(r.valor), lx, ly, w, opciones.ocupados);
  }
}

/** Ángulo manual de 3 puntos (A, vértice B, C). */
export function arcoManual(ctx, pts, valor, w, ocupados, nombre) {
  const g = grosorBase(w);
  const [A, B, C] = pts;
  for (const p of pts.filter(Boolean)) {
    ctx.fillStyle = COLORES.manual; ctx.beginPath(); ctx.arc(p[0], p[1], g * 2, 0, Math.PI * 2); ctx.fill();
  }
  if (A && B) linea(ctx, B, A, COLORES.manual, g);
  if (B && C) {
    linea(ctx, B, C, COLORES.manual, g);
    arco(ctx, { vertice: B, ref: A, rayo: C, valor }, w, {
      color: COLORES.manual, relleno: "rgba(63,193,217,.25)", ocupados,
      texto: `${nombre ? nombre + " " : ""}${valor.toFixed(1)}°`,
    });
  }
}
