/*
 * app.js — Base mínima para usar el módulo de ergonomía por separado.
 * Entrega el mismo objeto `api` que el app.js de Safeverse, así mod-ergonomia.js funciona sin cambios
 * en ambos lados. Al integrar el módulo en Safeverse, este archivo NO se copia.
 */
const $ = (s) => document.querySelector(s);
const INICIO = "ergo";
let reporte = null, tToast;

function toast(msg, ms = 3200) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove("on"), ms);
}
function mostrar(id) {
  if (!document.getElementById(id)) id = INICIO;
  document.querySelectorAll(".pantalla").forEach((p) => p.classList.toggle("activa", p.id === id));
  document.dispatchEvent(new CustomEvent("plomada:pantalla", { detail: id }));
}
const ir = (id) => { history.pushState({ p: id }, ""); mostrar(id); };
const reemplazar = (id) => { history.replaceState({ p: id }, ""); mostrar(id); };
window.addEventListener("popstate", (e) => mostrar(e.state?.p || INICIO));

function descargar(nombre, contenido, tipo) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo })); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function aJPEG(fuente, w, h) {
  const esc = Math.min(1, 1920 / Math.max(w, h)), cv = document.createElement("canvas");
  cv.width = Math.round(w * esc); cv.height = Math.round(h * esc);
  cv.getContext("2d").drawImage(fuente, 0, 0, cv.width, cv.height);
  return { blob: await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.92)), w: cv.width, h: cv.height };
}
function mostrarReporte(r) { reporte = r; $("#marco-reporte").srcdoc = r.html; $("#btn-csv").hidden = !r.csv; ir("reporte"); }

document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => history.back()));
$("#btn-compartir").addEventListener("click", async () => {
  if (!reporte) return;
  const files = [new File([reporte.html], `${reporte.base}.html`, { type: "text/html" })];
  try { if (navigator.canShare?.({ files })) { await navigator.share({ files, title: reporte.titulo }); return; } }
  catch (e) { if (e.name === "AbortError") return; }
  descargar(files[0].name, reporte.html, "text/html");
  toast("Tu navegador no comparte este tipo de archivo. Se descargó el informe.", 4000);
});
$("#btn-pdf").addEventListener("click", () => { const w = $("#marco-reporte").contentWindow; w.focus(); w.print(); });
$("#btn-html").addEventListener("click", () => reporte && descargar(`${reporte.base}.html`, reporte.html, "text/html"));
$("#btn-json").addEventListener("click", () => reporte && descargar(`${reporte.base}.json`, JSON.stringify(reporte.reporte, null, 2), "application/json"));
$("#btn-csv").addEventListener("click", () => reporte && descargar(`${reporte.base}.csv`, "\ufeff" + reporte.csv, "text/csv"));

const url = (m) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/latest/pose_landmarker_${m}.task`;
export const api = {
  MODELOS: { lite: url("lite"), full: url("full"), heavy: url("heavy") }, MEDIAPIPE_VERSION: "tasks-vision 1.1.0",
  ir, reemplazar, toast, descargar, aJPEG, mostrarReporte,
};
history.replaceState({ p: INICIO }, "");
