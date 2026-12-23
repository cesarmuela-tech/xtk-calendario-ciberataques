import fs from "node:fs/promises";

const MCP_URL = "https://brechas.es/mcp";
const OUTPUT_FILE = "./hackviento-2026-12.json";
const TARGET_YEAR = 2026;
const TARGET_MONTH = 12;

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const PALETTE = ["#1d4ed8", "#0f766e", "#b91c1c", "#4338ca", "#0369a1", "#15803d", "#334155"];

function pickColor(name = "") {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function getInitials(name = "") {
  return name
    .replace(/[^a-zA-ZÀ-ÿ0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join("") || "BR";
}

function mapStatus(rawStatus = "") {
  const s = String(rawStatus).toLowerCase();
  if (s.includes("reclam") || s.includes("ransom") || s.includes("unverified")) return "reclamado";
  if (s.includes("inform") || s.includes("invest")) return "informado";
  return "confirmado";
}

async function fetchDecemberBreaches() {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "search_breaches",
        arguments: { year: TARGET_YEAR, limit: 200 }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Error al consultar brechas.es/mcp: HTTP ${response.status}`);
  }

  const rawText = await response.text();
  // Soporta respuesta JSON directa o formato SSE (event-stream)
  const jsonLine = rawText.includes("data:")
    ? rawText.split("\n").find(line => line.startsWith("data:"))?.slice(5).trim()
    : rawText;

  const payload = JSON.parse(jsonLine);
  const textContent = payload?.result?.content?.[0]?.text || "[]";

  try {
    const parsed = JSON.parse(textContent);
    return Array.isArray(parsed) ? parsed : (parsed.breaches || parsed.results || []);
  } catch {
    console.log("Respuesta recibida en formato texto, revisa estructura si cambia el MCP.");
    return [];
  }
}

async function main() {
  let existing = { updatedAt: "", year: TARGET_YEAR, month: TARGET_MONTH, days: [] };
  try {
    existing = JSON.parse(await fs.readFile(OUTPUT_FILE, "utf8"));
  } catch {
    // Si no existe aún, partimos de estructura vacía
  }

  // Mapa por día para conservar casos previos y añadir solo nuevos
  const dayMap = new Map();
  for (const d of existing.days || []) {
    dayMap.set(Number(d.day), d.cases || []);
  }

  const remoteItems = await fetchDecemberBreaches();

  for (const item of remoteItems) {
    const rawDate = item.date || item.publishedAt || item.discoveredAt || "";
    const match = String(rawDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) continue;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year !== TARGET_YEAR || month !== TARGET_MONTH) continue;

    const orgName = item.company || item.organization || item.title || item.name;
    if (!orgName) continue;

    const currentCases = dayMap.get(day) || [];
    const alreadyExists = currentCases.some(
      c => c.org.toLowerCase() === orgName.toLowerCase()
    );

    if (!alreadyExists) {
      currentCases.push({
        org: orgName,
        status: mapStatus(item.status || item.verificationStatus),
        intl: Boolean(item.international || (item.country && item.country !== "ES")),
        color: pickColor(orgName),
        initials: getInitials(orgName),
        url: item.url || (item.slug ? `https://brechas.es/brecha/${item.slug}/` : "https://brechas.es/"),
        summary: item.summary || item.description || "Incidente registrado en brechas.es.",
        tags: Array.isArray(item.dataTypes) ? item.dataTypes.slice(0, 4) : []
      });
      dayMap.set(day, currentCases);
    }
  }

  const mergedDays = Array.from(dayMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([day, cases]) => {
      const dateObj = new Date(Date.UTC(TARGET_YEAR, TARGET_MONTH - 1, day));
      return {
        day,
        weekday: WEEKDAYS[dateObj.getUTCDay()],
        cases
      };
    });

  const nowStr = new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Madrid"
  }).format(new Date());

  const output = {
    updatedAt: nowStr,
    year: TARGET_YEAR,
    month: TARGET_MONTH,
    days: mergedDays
  };

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), "utf8");
  console.log(`Actualizado ${OUTPUT_FILE} (${mergedDays.length} días con actividad).`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});


2.3. Programar la ejecución cada 30 minutos con GitHub Actions

Crea en tu repositorio el archivo .github/workflows/sync-brechas.yml:

name: Actualizar Calendario desde brechas.es

on:
  schedule:
    - cron: "*/30 * * * *" # Cada 30 minutos
  workflow_dispatch:       # Permite lanzarlo también a mano con un clic

permissions:
  contents: write

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - name: Descargar repositorio
        uses: actions/checkout@v4

      - name: Configurar Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Consultar brechas.es y actualizar JSON
        run: node scripts/sync-brechas.mjs

      - name: Guardar cambios si hay nuevos ciberataques
        run: |
          git config user.name "xtk-bot"
          git config user.email "actions@github.com"
          git add hackviento-2026-12.json
          git diff --staged --quiet || (git commit -m "chore: actualizar datos de diciembre" && git push)
