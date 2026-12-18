/*
 * informe.js — Plantilla común para los reportes de ángulos, velocidad angular y salto.
 * Mismo estilo que el reporte postural; HTML autocontenido (imágenes y gráficos embebidos).
 */
export const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function nuevaSesion() {
  const a = new Uint8Array(6); crypto.getRandomValues(a);
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  return {
    id_sesion: [...a].map((b) => b.toString(16).padStart(2, "0")).join(""),
    fecha: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`,
  };
}

export function num(v, dec = 1, signo = false) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const t = Math.abs(v) < 0.5 * 10 ** -dec ? (0).toFixed(dec) : v.toFixed(dec);
  return (signo && v > 0 && t !== (0).toFixed(dec) ? "+" : "") + t.replace("-", "−");
}

const CSS = `
:root{--papel:#EEF4F5;--hoja:#fff;--tinta:#0E1B2B;--suave:#55636F;--borde:#D5DDDB;--ok:#1F8A57;--alerta:#C0392B;--na:#7D8792;--laton:#0FA58A}
*{box-sizing:border-box}
body{margin:0;background:var(--papel);color:var(--tinta);font:15px/1.5 "Atkinson Hyperlegible",system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1000px;margin:0 auto;padding:20px 16px 40px}
h1{font-size:24px;line-height:1.2;margin:0 0 4px} h2{font-size:19px;margin:0 0 12px} h3{font-size:16px;margin:16px 0 8px}
.meta{color:var(--suave);font-size:13px}
section,.nota{background:var(--hoja);border:1px solid var(--borde);border-radius:12px;padding:16px;margin:14px 0}
.nota{border-left:4px solid var(--laton)}
.tw{overflow-x:auto} table{border-collapse:collapse;width:100%;font-size:13.5px}
th,td{border-bottom:1px solid var(--borde);padding:7px 8px;text-align:left;vertical-align:top}
th{font-weight:700;background:#F6F8F8} .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.figs{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:12px} figure{margin:0;flex:1 1 260px;max-width:520px}
figure img{width:100%;border-radius:8px;border:1px solid var(--borde)} figcaption{font-size:12px;color:var(--suave)}
.cifras{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:8px 0 12px}
.cifras div{background:#F6F8F8;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.25;color:var(--suave)}
.cifras b{display:block;font-size:22px;color:var(--tinta);font-variant-numeric:tabular-nums;margin-bottom:2px}
.leyenda{display:flex;gap:16px;font-size:13px;color:var(--suave);margin:4px 0}
.leyenda i{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.graf{margin:4px 0 10px;max-width:720px!important}
.chico{font-size:12.5px;color:var(--suave)}
.marca-rep{margin:0 0 6px;font-weight:700;font-size:14px;color:#0FA58A}
.refs{list-style:none;padding:0;margin:6px 0 10px;display:flex;flex-direction:column;gap:6px}
.refs li{background:#F6F8F8;border-radius:10px;padding:8px 10px;font-size:13.5px;border-left:4px solid var(--na)}
.refs li.dentro{border-left-color:var(--ok)}.refs li.fuera{border-left-color:var(--alerta)}.refs b{display:block}
@media (max-width:640px){
.resp thead{display:none}
.resp tr{display:block;padding:10px 0;border-bottom:1px solid var(--borde)}
.resp td{display:flex;justify-content:space-between;gap:12px;border:0;padding:2px 0;text-align:right}
.resp td::before{content:attr(data-l);color:var(--suave);text-align:left}
.resp td:first-child{display:block;text-align:left;padding-bottom:4px}
.resp td:first-child::before{content:none}}
@media print{body{background:#fff}section,.nota{break-inside:avoid;border-color:#bbb}}
`;

/** Párrafo con el registro de la sesión. */
export function registroHTML(reg) {
  const partes = [
    reg.paciente && `Evaluado: ${esc(reg.paciente)}`,
    reg.evaluador && `Evaluador: ${esc(reg.evaluador)}`,
    `Consentimiento: ${reg.consentimiento ? "registrado" : "no registrado"}`,
    reg.observaciones && `Observaciones: ${esc(reg.observaciones)}`,
  ].filter(Boolean);
  return partes.join(". ") + ".";
}

/**
 * d: {titulo, sesion:{id_sesion, fecha}, modelo, registro, nota (html), secciones (html), advertencias[]}
 */
export function documento(d) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.titulo)} ${d.sesion.id_sesion}</title><style>${CSS}</style></head><body><main>
<p class=marca-rep>Safeverse</p><h1>${esc(d.titulo)}</h1>
<div class=meta>Sesión ${d.sesion.id_sesion}, ${d.sesion.fecha.replace("T", " ")}. ${esc(d.modelo)}, procesado en el dispositivo.<br>${registroHTML(d.registro)}</div>
<div class=nota>${d.nota}</div>
${d.secciones}
<section><h2>Advertencias del método</h2><ul>${d.advertencias.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></section>
</main></body></html>`;
}

/** CSV a partir de filas (arrays) con encabezado. */
export function csv(encabezado, filas) {
  const q = (v) => {
    if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return "";
    if (typeof v === "number") return String(Math.round(v * 1e4) / 1e4);
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [encabezado.map(q).join(","), ...filas.map((f) => f.map(q).join(","))].join("\n");
}

/** Tabla que en pantallas angostas se apila como fichas. filas: arrays de celdas HTML; num: índices numéricos. */
export function tabla(columnas, filas, num = []) {
  const cab = columnas.map((c) => `<th>${esc(c)}</th>`).join("");
  const cuerpo = filas.map((f) => `<tr>${f.map((c, i) => `<td${num.includes(i) ? " class=num" : ""} data-l="${esc(columnas[i])}">${c}</td>`).join("")}</tr>`).join("");
  return `<div class=tw><table class=resp><thead><tr>${cab}</tr></thead><tbody>${cuerpo || `<tr><td colspan=${columnas.length}>Sin datos.</td></tr>`}</tbody></table></div>`;
}
