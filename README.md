# Calendario de Hackviento — Ciberataques en España (Diciembre 2026)

Widget HTML interactivo, autocontenido y *responsive* diseñado para **Xataka** para seguir día a día los ciberataques y brechas de datos detectados en España durante diciembre de 2026.

Pensado para embeberse mediante `<iframe>` en **Content Foundry (Editor Alfa)** tanto en artículos (vista completa) como en la portada de Xataka (vista compacta).

---

## Estructura del repositorio

* `index.html`: Archivo único con el HTML, CSS y JavaScript del calendario interactivo (incluye buscador, filtros por estado, modales de detalle, autoajuste de altura por `postMessage` y copia de respaldo local de los datos).
* `hackviento-2026-12.json`: Base de datos en formato JSON que alimenta el calendario.
* `scripts/sync-brechas.mjs`: Script en Node.js que consulta el servidor público MCP de `brechas.es` (`https://brechas.es/mcp`) y fusiona los nuevos casos de diciembre de 2026 sin borrar los ya registrados.
* `.github/workflows/sync-brechas.yml`: Tarea programada con GitHub Actions que ejecuta el sincronizador automáticamente cada 30 minutos.

---

## Modos de visualización (parámetros URL)

El widget acepta parámetros en la URL del `<iframe>` para adaptarse al espacio editorial:

* **Vista Artículo (por defecto):** Muestra el calendario completo de 31 días (7 columnas en escritorio, 2 columnas en móvil).
  `https://TU-USUARIO.github.io/TU-REPO/index.html`
* **Vista Portada (compacta):** Muestra la cabecera y una tira horizontal con los últimos 6 días abiertos, con botón para desplegar el mes entero.
  `https://TU-USUARIO.github.io/TU-REPO/index.html?mode=compact`
* **Feed externo personalizado (opcional):** Permite apuntar a otra URL de JSON si fuera necesario.
  `https://TU-USUARIO.github.io/TU-REPO/index.html?feed=URL_DEL_JSON`

---

## Actualización de datos

### Automática
El flujo de GitHub Actions se ejecuta cada 30 minutos. También puede lanzarse en cualquier momento de forma manual desde la pestaña **Actions > Actualizar Calendario desde brechas.es > Run workflow**.

### Manual (últimas horas de redacción)
Si la redacción quiere añadir un incidente al instante antes de que entre por el flujo automático:
1. Abre el archivo `hackviento-2026-12.json` directamente en GitHub y pulsa el icono del lápiz (**Edit this file**).
2. Añade el caso dentro del array `cases` del día correspondiente respetando el formato JSON (`org`, `status`, `intl`, `color`, `initials`, `url`, `summary`, `tags`).
3. Guarda los cambios con **Commit changes**. En 1–2 minutos GitHub Pages publicará la actualización automáticamente.

---

## Fuentes y créditos

* **Datos públicos:** `brechas.es` e informes públicos de la AEPD.
* **Inspiración del formato:** Idea original de `@adri_sin_an`.
