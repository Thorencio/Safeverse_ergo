# Safeverse Ergonomía (prueba 0.1)

Evalúa la postura de trabajo de temporeras agrícolas a partir de una foto: ángulos del cuerpo, puntaje REBA,
riesgo por zona, lesiones asociadas a esa exposición y sugerencias. La foto se procesa en el dispositivo.

## Publicar en Vercel
Es un sitio estático, sin compilación.
1. En Vercel: Add New → Project → elige el repositorio `Safeverse_ergo`.
2. Framework Preset: **Other**. Deja Root Directory, Build Command y Output Directory como vienen.
3. Deploy. Cada cambio en `main` se publica solo.

Para probar en el computador: `python3 -m http.server 8000` en esta carpeta y abre `http://localhost:8000`.
Esta versión no tiene login: cualquiera con el enlace puede usarla. Las evaluaciones se pierden al recargar; descarga el informe antes.

## Integrar en Safeverse
1. Copia `ergonomia.js`, `mod-ergonomia.js` y `ergonomia.css` a la carpeta de Safeverse (**no** copies `app.js` ni `index.html`).
2. En `main.js`, antes de `import "./cuenta.js";`, agrega `import "./mod-ergonomia.js";`.
3. En `index.html`, dentro de `<nav class="modulos">`, agrega un botón con `id="btn-mod-ergonomia"` y `class="modulo"`.

Pendiente al integrar: traducir los textos en `i18n-en.js` y agregar el módulo a `MODULOS` y `NOMBRE_MODULO` en `cuenta.js` para que aparezca en el Panel de uso.

## Cómo calcula
- **REBA** (Hignett y McAtamney, 2000; NTP 601 del INSST). Si faltan datos, muestra el rango posible en vez de suponerlos.
- **Índice por zona:** regla propia, **no validada**. Suma puntos por postura, repetición, fuerza, carga, postura mantenida,
  vibración y horas. Bajo 0–1, medio 2–3, alto 4 o más con al menos dos factores. Se edita en `riesgos()` de `ergonomia.js`.
- **Sugerencias:** tabla `BASE` de `ergonomia.js`; cada fila tiene zona, tipo, texto y condición.

## Límites
- No diagnostica ni predice enfermedad. No reemplaza el Protocolo TMERT del MINSAL ni la evaluación profesional.
- La muñeca y el cuello son estimaciones gruesas. Plantas, ropa suelta y fotos en diagonal aumentan el error.
- Falta comparar sus resultados con los de ergónomos o kinesiólogos en terreno antes de usarla para decidir.

`node pruebas.mjs` ejecuta las comprobaciones del motor.
