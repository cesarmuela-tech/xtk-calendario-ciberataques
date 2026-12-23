import fs from "node:fs";
import path from "node:path";

const OUTPUT_FILE = path.resolve("hackviento-2026-12.json");
const XATAKA_LINKS_FILE = path.resolve("xataka-links.json");

const MCP_URL = "https://brechas.es/mcp";
const BRECHAS_RSS_URLS = [
  "https://brechas.es/rss.xml",
  "https://brechas.es/feed.xml"
];
const XATAKA_RSS_URLS = [
  "https://www.xataka.com/feedburner.xml",
  "https://www.xataka.com/index.xml"
];

const YEAR = 2026;
const MONTH = 12;

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const PALETTE = ["#1d4ed8", "#0284c7", "#0d9488", "#15803d", "#dc2626", "#ea580c", "#7e22ce", "#334155"];

// Palabras clave para asegurar que una noticia del RSS de Xataka trata de ciberseguridad
const CYBER_KEYWORDS = [
  "ciberataque", "ciberataques", "hackeo", "hackeado", "hackeada", "hackers",
  "brecha", "filtracion", "filtraciones", "ransomware", "ciberseguridad",
  "robo de datos", "datos personales", "fuga de datos", "vulnerabilidad",
  "acceso no autorizado", "aepd", "shinyhunters", "exfiltracion"
];

const COMMON_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; XatakaHackvientoBot/1.0; +https://www.xataka.com)",
  "Accept-Language": "es-ES,es;q=0.9"
};

function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function colorForOrg(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function initialsForOrg(name) {
  const words = name.replace(/[^a-zA-Z0-9ÁÉÍÓÚáéíóúÑñ ]/g, "").trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function formatTodayEs() {
  const now = new Date();
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
}

function decodeXml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function parseMcpResponseText(rawText) {
  const trimmed = rawText.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }
  const dataLines = trimmed
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.replace(/^data:\s*/, "").trim())
    .filter(Boolean);

  for (let i = dataLines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(dataLines[i]);
    } catch (_) {
      // seguir buscando línea JSON válida
    }
  }
  throw new Error("La respuesta MCP no contenía JSON interpretable.");
}

async function fetchViaMcp() {
  console.log("Consultando brechas.es vía MCP...");
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      ...COMMON_HEADERS,
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "search_breaches",
        arguments: { year: YEAR }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`MCP devolvió HTTP ${response.status}`);
  }

  const rawText = await response.text();
  const payload = parseMcpResponseText(rawText);
  const contentBlocks = payload?.result?.content || [];
  let items = [];

  for (const block of contentBlocks) {
    if (block.type === "text" && block.text) {
      try {
        const parsed = JSON.parse(block.text);
        if (Array.isArray(parsed)) items = items.concat(parsed);
        else if (Array.isArray(parsed.breaches)) items = items.concat(parsed.breaches);
        else if (Array.isArray(parsed.results)) items = items.concat(parsed.results);
      } catch (_) {
        // Ignorar bloques de texto plano
      }
    }
  }

  return items;
}

async function fetchViaBrechasRss() {
  let lastErr = null;
  for (const rssUrl of BRECHAS_RSS_URLS) {
    console.log(`Consultando respaldo RSS de brechas.es: ${rssUrl}`);
    const response = await fetch(rssUrl, {
      headers: {
        ...COMMON_HEADERS,
        "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
      }
    });

    if (!response.ok) {
      lastErr = new Error(`RSS ${rssUrl} devolvió HTTP ${response.status}`);
      continue;
    }

    const xml = await response.text();
    const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
    return itemMatches.map((block) => {
      const title = extractTag(block, "title");
      const link = extractTag(block, "link");
      const pubDate = extractTag(block, "pubDate");
      const description = extractTag(block, "description");
      const parsedDate = pubDate ? new Date(pubDate) : null;
      const isoDate =
        parsedDate && !Number.isNaN(parsedDate.getTime())
          ? parsedDate.toISOString().slice(0, 10)
          : "";

      const org = title.split(/\s+[—–-]\s+|\s*:\s*/)[0].trim() || title;

      return {
        company: org,
        date: isoDate,
        url: link || "https://brechas.es/",
        summary: description || title,
        status: "confirmado",
        data_types: ["Registro brechas.es"]
      };
    });
  }

  throw lastErr || new Error("No se pudo leer ningún feed RSS de brechas.es.");
}

async function fetchDecemberBreaches() {
  const errors = [];

  try {
    const mcpItems = await fetchViaMcp();
    if (mcpItems.length > 0) {
      console.log(`Obtenidos ${mcpItems.length} registros desde MCP.`);
      return mcpItems;
    }
    errors.push("MCP respondió 200 sin registros parseables.");
  } catch (err) {
    console.warn(`Aviso MCP: ${err.message}`);
    errors.push(err.message);
  }

  try {
    const rssItems = await fetchViaBrechasRss();
    console.log(`Obtenidos ${rssItems.length} registros desde RSS de brechas.es.`);
    return rssItems;
  } catch (err) {
    console.warn(`Aviso RSS brechas.es: ${err.message}`);
    errors.push(err.message);
  }

  throw new Error(`Todas las fuentes de brechas.es fallaron (${errors.join(" | ")})`);
}

async function fetchXatakaCyberArticles() {
  for (const rssUrl of XATAKA_RSS_URLS) {
    try {
      console.log(`Consultando RSS de Xataka: ${rssUrl}`);
      const response = await fetch(rssUrl, {
        headers: {
          ...COMMON_HEADERS,
          "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
        }
      });
      if (!response.ok) continue;

      const xml = await response.text();
      const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
      const articles = [];

      for (const block of itemMatches) {
        const title = extractTag(block, "title");
        const link = extractTag(block, "link");
        const description = extractTag(block, "description");
        if (!title || !link) continue;

        const normFull = normalizeText(`${title} ${description}`);
        const isCyber = CYBER_KEYWORDS.some((kw) => normFull.includes(kw));
        if (!isCyber) continue;

        articles.push({
          title,
          normTitle: normalizeText(title),
          normFull,
          url: link
        });
      }

      console.log(`Artículos de ciberseguridad detectados en RSS de Xataka: ${articles.length}`);
      return articles;
    } catch (err) {
      console.warn(`Aviso RSS Xataka (${rssUrl}): ${err.message}`);
    }
  }
  return [];
}

function loadManualXatakaLinks() {
  if (!fs.existsSync(XATAKA_LINKS_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(XATAKA_LINKS_FILE, "utf8"));
    return Object.entries(raw)
      .filter(([, url]) => typeof url === "string" && url.trim().startsWith("http"))
      .map(([orgKey, url]) => ({
        normKey: normalizeText(orgKey),
        url: url.trim()
      }))
      .filter((entry) => entry.normKey.length >= 2);
  } catch (err) {
    console.warn(`Aviso leyendo xataka-links.json: ${err.message}`);
    return [];
  }
}

function findManualLink(orgName, manualLinks) {
  const normOrg = normalizeText(orgName);
  const exact = manualLinks.find((m) => m.normKey === normOrg);
  if (exact) return exact.url;
  const partial = manualLinks.find(
    (m) => normOrg.includes(m.normKey) || m.normKey.includes(normOrg)
  );
  return partial ? partial.url : "";
}

function findRssLink(orgName, xatakaArticles) {
  // Tomamos el nombre base antes de paréntesis (ej. "DGT (Dirección General...)" -> "dgt")
  const baseName = orgName.split("(")[0].trim();
  const normBase = normalizeText(baseName);
  if (normBase.length < 3) return "";

  const wordRegex = new RegExp(`\\b${normBase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  const titleMatch = xatakaArticles.find((a) => wordRegex.test(a.normTitle));
  if (titleMatch) return titleMatch.url;

  // Para nombres suficientemente específicos (>= 5 caracteres), permitimos coincidencia en entradilla
  if (normBase.length >= 5) {
    const bodyMatch = xatakaArticles.find((a) => wordRegex.test(a.normFull));
    if (bodyMatch) return bodyMatch.url;
  }
  return "";
}

function loadExisting() {
  if (!fs.existsSync(OUTPUT_FILE)) {
    return { updatedAt: formatTodayEs(), year: YEAR, month: MONTH, days: [] };
  }
  return JSON.parse(fs.readFileSync(OUTPUT_FILE, "utf8"));
}

async function main() {
  const existing = loadExisting();
  const byDay = new Map();

  for (const d of existing.days || []) {
    byDay.set(Number(d.day), d);
  }

  const [remoteItems, xatakaArticles] = await Promise.all([
    fetchDecemberBreaches(),
    fetchXatakaCyberArticles()
  ]);
  const manualLinks = loadManualXatakaLinks();

  let addedCount = 0;

  for (const item of remoteItems) {
    const rawDate = item.date || item.notice_date || item.fecha || "";
    const match = String(rawDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) continue;

    const y = Number(match[1]);
    const m = Number(match[2]);
    const dayNum = Number(match[3]);
    if (y !== YEAR || m !== MONTH || dayNum < 1 || dayNum > 31) continue;

    const orgName = (item.company || item.organization || item.empresa || item.name || "").trim();
    if (!orgName) continue;

    if (!byDay.has(dayNum)) {
      const wd = WEEKDAYS[new Date(YEAR, MONTH - 1, dayNum).getDay()];
      byDay.set(dayNum, { day: dayNum, weekday: wd, cases: [] });
    }

    const dayEntry = byDay.get(dayNum);
    const alreadyExists = dayEntry.cases.some(
      (c) => normalizeText(c.org) === normalizeText(orgName)
    );
    if (alreadyExists) continue;

    const tags = Array.isArray(item.data_types || item.affected_data || item.datos)
      ? (item.data_types || item.affected_data || item.datos).slice(0, 4)
      : ["Datos personales"];

    dayEntry.cases.push({
      org: orgName,
      status: (item.status || "confirmado").toLowerCase(),
      intl: Boolean(item.international || item.intl),
      color: colorForOrg(orgName),
      initials: initialsForOrg(orgName),
      url: item.url || (item.slug ? `https://brechas.es/brecha/${item.slug}/` : "https://brechas.es/"),
      summary: item.summary || item.description || item.resumen || "Incidente registrado en brechas.es.",
      tags
    });
    addedCount++;
  }

  // Enriquecer todos los casos con enlaces de Xataka (prioridad: xataka-links.json > ya guardado > RSS)
  let linkedCount = 0;
  for (const dayEntry of byDay.values()) {
    for (const c of dayEntry.cases) {
      const manualUrl = findManualLink(c.org, manualLinks);
      if (manualUrl) {
        c.xatakaUrl = manualUrl;
        linkedCount++;
      } else if (!c.xatakaUrl) {
        const rssUrl = findRssLink(c.org, xatakaArticles);
        if (rssUrl) {
          c.xatakaUrl = rssUrl;
          linkedCount++;
        }
      } else {
        linkedCount++;
      }
    }
  }

  const sortedDays = Array.from(byDay.values()).sort((a, b) => a.day - b.day);
  const finalJson = {
    updatedAt: formatTodayEs(),
    year: YEAR,
    month: MONTH,
    days: sortedDays
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(finalJson, null, 2) + "\n", "utf8");
  console.log(`Sincronización completada. Nuevos casos: ${addedCount} | Casos con enlace a Xataka: ${linkedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
