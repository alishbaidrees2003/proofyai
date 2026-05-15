const express = require("express");
const cors = require("cors");
const path = require("path");
const sharp = require("sharp");
const fs = require("fs");
const fsp = require("fs/promises");
const os = require("os");
const { randomUUID } = require("crypto");
const ffmpeg = require("fluent-ffmpeg");
const { GIFEncoder, quantize, applyPalette } = require("gifenc");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const BRAND_NAME = "Proofy.AI";
const UPLOADS_DIR = path.join(__dirname, "uploads");
const VALID_CATEGORIES = [
  "Crypto",
  "Finance",
  "News",
  "Technology",
  "Sports",
  "Health",
  "Education",
  "Social Media Trends",
  "General",
];
const CRYPTO_ALIASES = {
  bitcoin: { name: "Bitcoin", symbol: "BTC" },
  btc: { name: "Bitcoin", symbol: "BTC" },
  ethereum: { name: "Ethereum", symbol: "ETH" },
  eth: { name: "Ethereum", symbol: "ETH" },
  solana: { name: "Solana", symbol: "SOL" },
  sol: { name: "Solana", symbol: "SOL" },
  xrp: { name: "XRP", symbol: "XRP" },
  dogecoin: { name: "Dogecoin", symbol: "DOGE" },
  doge: { name: "Dogecoin", symbol: "DOGE" },
  cardano: { name: "Cardano", symbol: "ADA" },
  ada: { name: "Cardano", symbol: "ADA" },
};
const analyticsStore = {
  totalSearches: 0,
  sourcesFetched: 0,
  imagesGenerated: 0,
  articleImagesGenerated: 0,
  graphImagesGenerated: 0,
  proofCardsGenerated: 0,
  topicCounts: {},
  categoryCounts: {},
  strongestProofScore: 0,
};

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(UPLOADS_DIR));

if (process.env.NODE_ENV !== "production") {
  console.log("YouTube API key loaded:", Boolean(process.env.YOUTUBE_API_KEY));
}

function isApiKeyReady() {
  return (
    process.env.GEMINI_API_KEY &&
    !process.env.GEMINI_API_KEY.startsWith("your_")
  );
}

function isNewsApiKeyReady() {
  const key = process.env.NEWS_API_KEY?.trim();

  return Boolean(
    key &&
      key !== "your_news_api_key_here" &&
      !key.startsWith("your_")
  );
}

function isOptionalApiKeyReady(value) {
  const key = value?.trim();
  return Boolean(key && key !== "your_serpapi_key_here" && key !== "your_youtube_api_key_here" && !key.startsWith("your_"));
}

function isYouTubeApiKeyReady() {
  return isOptionalApiKeyReady(process.env.YOUTUBE_API_KEY);
}

function parseJsonFromText(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error("AI response was not valid JSON.");
    }
    return JSON.parse(match[0]);
  }
}

async function fetchJson(url, timeoutMs = 7000, headers = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": `${BRAND_NAME}/1.0`,
        ...headers,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Request failed with ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchText(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": `${BRAND_NAME}/1.0`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Request failed with ${response.status}`);
    }

    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function postJson(url, body, timeoutMs = 20000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": `${BRAND_NAME}/1.0`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = data.error?.message || `Request failed with ${response.status}`;
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function compactText(value, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function stripHtml(value = "") {
  return decodeXml(value)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html, property) {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${property}["'][^>]*>`, "i"),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return stripHtml(match[1]);
    }
  }

  return "";
}

function escapeXml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncateText(value = "", maxLength = 160) {
  const text = compactText(value);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 3).trim()}...`;
}

function uniqueStrings(values = []) {
  return [...new Set(values.map((value) => compactText(value)).filter(Boolean))];
}

function getCoreTopicText(claim = {}) {
  return compactText(
    claim.cryptoName || claim.cryptoSymbol || claim.topic,
    compactText(claim.claim || claim.searchQuery, "General")
      .split(/\s+/)
      .slice(0, 4)
      .join(" ")
  );
}

function simplifySearchQuery(claim = {}) {
  const coreTopic = getCoreTopicText(claim);
  const text = `${claim.searchQuery || ""} ${claim.claim || ""}`.toLowerCase();
  const mainKeyword =
    ["etf", "price", "market", "research", "study", "inflation", "ai", "funding", "summit", "tournament", "trend"].find(
      (keyword) => text.includes(keyword)
    ) || "news";

  return uniqueStrings([
    `${coreTopic} ${mainKeyword} news`,
    `${coreTopic} latest`,
    `${coreTopic} ${mainKeyword}`,
  ]);
}

function buildCategoryQueries(claim = {}, category = "General") {
  const coreTopic = getCoreTopicText(claim);
  const categoryQueries = {
    Crypto: [`${coreTopic} crypto news`, `${coreTopic} market news`, `${coreTopic} price latest`],
    Finance: [`finance news ${coreTopic}`, `${coreTopic} market news`, `${coreTopic} investor confidence`],
    News: [`latest news ${coreTopic}`, `${coreTopic} breaking news`, `${coreTopic} international news`],
    Technology: [`technology news ${coreTopic}`, `${coreTopic} tech industry news`, `${coreTopic} latest innovation`],
    Sports: [`sports news ${coreTopic}`, `${coreTopic} latest match performance`, `${coreTopic} tournament news`],
    Health: [`health research ${coreTopic}`, `${coreTopic} medical research`, `${coreTopic} health study`],
    Education: [`education news ${coreTopic}`, `${coreTopic} university research`, `${coreTopic} student performance`],
    "Social Media Trends": [`${coreTopic} social media trend`, `${coreTopic} TikTok trend`, `${coreTopic} creator trend`],
    General: [`${coreTopic} latest news`, `${coreTopic} analysis`, `${coreTopic} trend`],
  };

  return uniqueStrings(categoryQueries[category] || categoryQueries.General);
}

function buildYouTubeQueryAttempts(query, category = "General") {
  const topic = compactText(query, "latest trends");

  if (category === "Social Media Trends") {
    return uniqueStrings([
      `${topic} trending videos`,
      `${topic} viral videos`,
      `${topic} YouTube trends`,
      `${topic} shorts`,
      "TikTok AI video trend viral videos",
      "AI video transformation trend YouTube shorts",
      "viral AI video editing trend",
      topic,
    ]);
  }

  const categoryQueries = {
    Crypto: [`${topic} bitcoin market news`, `${topic} crypto trends`, "bitcoin market news", "crypto trends"],
    Finance: [`${topic} stock market news`, `${topic} finance trends`, "stock market news", "finance trends"],
    News: [`${topic} latest news`, `${topic} trending videos`],
    Technology: [`${topic} tech news latest`, `${topic} AI trends`, "tech news latest", "AI trends"],
    Sports: [`${topic} sports highlights`, `${topic} match analysis`, "sports highlights", "match analysis"],
    Health: [`${topic} health awareness tips`, `${topic} medical news`, "health awareness tips", "medical news"],
    Education: [`${topic} education trends`, `${topic} learning tips`, "education trends", "learning tips"],
    General: [topic, `${topic} trending videos`, `${topic} latest news`],
  };

  return uniqueStrings([...(categoryQueries[category] || categoryQueries.General), topic]);
}

function normalizeYouTubeItems(items = []) {
  return items
    .map((item) => {
      const videoId = compactText(item.id?.videoId);
      const snippet = item.snippet || {};

      if (!videoId) {
        return null;
      }

      return {
        title: compactText(snippet.title, "YouTube video"),
        description: compactText(snippet.description),
        channelTitle: compactText(snippet.channelTitle, "YouTube"),
        videoId,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail:
          compactText(snippet.thumbnails?.medium?.url) ||
          compactText(snippet.thumbnails?.default?.url),
        publishedAt: compactText(snippet.publishedAt),
      };
    })
    .filter(Boolean);
}

function logYouTubeApiError(error, data = {}) {
  console.error("YouTube API error:", error.message);

  if (data.error) {
    console.error("YouTube API error code:", data.error.code);
    console.error("YouTube API error message:", data.error.message);
    console.error("YouTube API error details:", data.error.errors);
  }
}

async function fetchYouTubeSearch(finalQuery) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const params = new URLSearchParams({
      part: "snippet",
      q: finalQuery,
      type: "video",
      maxResults: "5",
      order: "relevance",
      safeSearch: "moderate",
      key: process.env.YOUTUBE_API_KEY.trim(),
    });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, {
      headers: {
        "User-Agent": `${BRAND_NAME}/1.0`,
      },
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = data.error?.message || `Request failed with ${response.status}`;
      const reason = data.error?.errors?.[0]?.reason;
      const error = new Error(reason ? `${message} (${reason})` : message);
      error.status = response.status;
      error.youtubeError = data.error;
      logYouTubeApiError(error, data);
      throw error;
    }

    return normalizeYouTubeItems(data.items || []);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchYouTubeData(query, category = "General") {
  console.log("YouTube API Key exists:", !!process.env.YOUTUBE_API_KEY);

  if (!isYouTubeApiKeyReady()) {
    console.log("YouTube Results:", 0);
    return [];
  }

  const queryAttempts = buildYouTubeQueryAttempts(query, category);

  for (const finalQuery of queryAttempts) {
    console.log("YouTube Query:", finalQuery);

    try {
      const youtubeData = await fetchYouTubeSearch(finalQuery);
      console.log("YouTube Results:", youtubeData.length);

      if (youtubeData.length) {
        return youtubeData;
      }
    } catch (error) {
      console.error("YouTube API error:", error.message);
      return [];
    }
  }

  console.log("YouTube Results:", 0);
  return [];
}

function buildNewsQueryAttempts(claim = {}, category = "General") {
  return [
    {
      stepNumber: 1,
      stepName: "Original query",
      queries: uniqueStrings([
        claim.searchQuery,
        claim.claim,
        `${getCategorySearchPrefix(category)} ${claim.searchQuery || claim.claim || getCoreTopicText(claim)}`,
      ]),
    },
    {
      stepNumber: 2,
      stepName: "Broader query",
      queries: simplifySearchQuery(claim),
    },
    {
      stepNumber: 3,
      stepName: "Category + topic query",
      queries: buildCategoryQueries(claim, category),
    },
  ];
}

function normalizeCategory(category) {
  const requested = compactText(category, "General").toLowerCase();
  return VALID_CATEGORIES.find((item) => item.toLowerCase() === requested) || "General";
}

function getDomainFromUrl(url = "") {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function getArticleDomain(article = {}) {
  return getDomainFromUrl(article.url) || String(article.source || "").toLowerCase().replace(/^www\./, "");
}

function calculateSourceTrust(article = {}) {
  const domain = getArticleDomain(article);
  const source = String(article.source || domain).toLowerCase();
  const hasUrl = Boolean(article.url);
  const hasDate = Boolean(article.publishedAt);
  const hasDescription = Boolean(article.description);
  const officialDomains = [
    ".gov",
    ".edu",
    "sec.gov",
    "federalreserve.gov",
    "ecb.europa.eu",
    "who.int",
    "nih.gov",
    "cdc.gov",
    "coingecko.com",
    "coinmarketcap.com",
    "nasdaq.com",
    "nyse.com",
    "londonstockexchange.com",
    "investor.",
  ];
  const majorNews = [
    "reuters.com",
    "apnews.com",
    "bloomberg.com",
    "wsj.com",
    "ft.com",
    "cnbc.com",
    "bbc.com",
    "cnn.com",
    "nytimes.com",
    "washingtonpost.com",
    "theguardian.com",
    "aljazeera.com",
    "forbes.com",
  ];
  const industrySources = [
    "coindesk.com",
    "cointelegraph.com",
    "theblock.co",
    "decrypt.co",
    "techcrunch.com",
    "theverge.com",
    "wired.com",
    "arstechnica.com",
    "espn.com",
    "skysports.com",
    "healthline.com",
    "medicalnewstoday.com",
    "edutopia.org",
  ];

  let score = 38;
  let sourceTrustLabel = "Low";
  let sourceReason = "Limited source metadata available; review before using in final marketing.";

  if (officialDomains.some((item) => domain.includes(item) || source.includes(item))) {
    score = 92;
    sourceTrustLabel = "High";
    sourceReason = "Official, institutional, exchange, government, or primary data source with a source link.";
  } else if (majorNews.some((item) => domain.includes(item) || source.includes(item))) {
    score = 84;
    sourceTrustLabel = "High";
    sourceReason = "Known major news publisher with source link and recent article metadata when available.";
  } else if (industrySources.some((item) => domain.includes(item) || source.includes(item))) {
    score = 70;
    sourceTrustLabel = "Medium";
    sourceReason = "Recognized industry publication; useful support but should be cross-checked.";
  } else if (domain) {
    score = 55;
    sourceTrustLabel = "Medium";
    sourceReason = "Identifiable web source with a link, but not classified as an official or major publisher.";
  }

  if (!hasUrl) score -= 20;
  if (!hasDate) score -= 6;
  if (!hasDescription) score -= 4;
  score = Math.max(15, Math.min(98, score));

  if (score >= 80) sourceTrustLabel = "High";
  else if (score >= 60) sourceTrustLabel = "Medium";
  else sourceTrustLabel = "Low";

  return {
    sourceTrustScore: score,
    sourceTrustLabel,
    sourceReason,
  };
}

function articleSupportsClaim(claim, article = {}) {
  const claimTerms = `${claim.topic} ${claim.claim}`
    .toLowerCase()
    .split(/[^a-z0-9$]+/)
    .filter((term) => term.length > 3);
  const articleText = `${article.title || ""} ${article.description || ""}`.toLowerCase();
  const matches = claimTerms.filter((term) => articleText.includes(term));
  return matches.length >= Math.min(2, claimTerms.length);
}

function buildMultiSourceComparison(claim, sources = []) {
  return sources.slice(0, 5).map((source) => {
    const trust = calculateSourceTrust(source);
    const supportsClaim = source.type === "market" ? true : articleSupportsClaim(claim, source);

    return {
      sourceName: source.source || getArticleDomain(source) || "Data source",
      title: source.title || source.label || "Source title unavailable",
      url: source.url || source.sourceUrl || "",
      publishedAt: source.publishedAt || "Date unavailable",
      supportsClaim,
      confirmationSummary: supportsClaim
        ? truncateText(source.description || source.label || `${source.source || "This source"} provides supporting context for the claim.`, 180)
        : truncateText(source.description || "Related source returned; review manually before presenting as proof.", 180),
      trustScore: trust.sourceTrustScore,
      trustLabel: trust.sourceTrustLabel,
      sourceReason: trust.sourceReason,
    };
  });
}

function getCategorySearchPrefix(category) {
  const prefixes = {
    Crypto: "cryptocurrency market ETF institutional",
    Finance: "financial markets company report analyst",
    News: "latest verified news",
    Technology: "technology industry product research",
    Sports: "sports result stats official",
    Health: "health medical research official",
    Education: "education academic institution research",
    "Social Media Trends": "social media trend creator platform",
    General: "verified source",
  };
  return prefixes[category] || prefixes.General;
}

function createFallbackAnalysis(script, category = "General") {
  const topic = script.split(/[,.]/)[0]?.slice(0, 80) || category;
  const detectedCrypto = detectCrypto({ claim: script, topic });

  return {
    summary: `${category} intelligence pack generated from the submitted script.`,
    claims: normalizeClaims(
      {
        claims: [
          {
            claim: script,
      topic: detectedCrypto?.name || topic,
      searchQuery: simplifySearchQuery({ claim: script, topic: detectedCrypto?.name || topic })[0] || `${getCategorySearchPrefix(category)} ${topic}`,
      timeframe: "Recent",
      proofType: detectedCrypto ? "crypto" : category.toLowerCase(),
            cryptoName: detectedCrypto?.name || "",
            cryptoSymbol: detectedCrypto?.symbol || "",
            visualAngle: "Source-backed evidence angle",
            editorCaption: `Proof-backed context for ${detectedCrypto?.name || topic}`,
      brollIdeas: ["Source overlay", "Data card", "Headline proof"],
      fallback: true,
          },
        ],
      },
      script
    ),
  };
}

function wrapTextLines(value = "", maxChars = 54, maxLines = 3) {
  const words = compactText(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  words.forEach((word) => {
    const nextLine = line ? `${line} ${word}` : word;
    if (nextLine.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = nextLine;
    }
  });

  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);

  if (lines.length > maxLines && visible.length) {
    visible[visible.length - 1] = truncateText(visible[visible.length - 1], maxChars);
  }

  return visible.length ? visible : [""];
}

function getValidatedHttpUrl(value) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    const blockedHosts = ["localhost", "127.0.0.1", "0.0.0.0", "::1"];
    if (
      blockedHosts.includes(host) ||
      host.endsWith(".local") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function resolveUrl(baseUrl, value) {
  if (!value) return "";

  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return "";
  }
}

function extractLinkHref(html, relName) {
  const patterns = [
    new RegExp(`<link[^>]+rel=["'][^"']*${relName}[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*${relName}[^"']*["'][^>]*>`, "i"),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeXml(match[1]);
  }

  return "";
}

async function fetchSimpleArticleMetadata(article = {}) {
  const parsed = getValidatedHttpUrl(article.url);

  if (!parsed) {
    throw new Error("Only http and https article URLs are supported.");
  }

  let pageMetadata = {};

  try {
    const html = await fetchText(parsed.toString(), 7000);
    const canonicalUrl = resolveUrl(parsed.toString(), extractLinkHref(html, "canonical"));

    pageMetadata = {
      title:
        extractMetaContent(html, "og:title") ||
        extractMetaContent(html, "twitter:title") ||
        stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""),
      source:
        extractMetaContent(html, "og:site_name") ||
        extractMetaContent(html, "application-name"),
      author:
        extractMetaContent(html, "article:author") ||
        extractMetaContent(html, "author"),
      publishedAt:
        extractMetaContent(html, "article:published_time") ||
        extractMetaContent(html, "datePublished") ||
        extractMetaContent(html, "date"),
      description:
        extractMetaContent(html, "og:description") ||
        extractMetaContent(html, "twitter:description") ||
        extractMetaContent(html, "description"),
      url: canonicalUrl || parsed.toString(),
    };
  } catch (error) {
    console.log(`Article metadata fetch failed for ${parsed.hostname}: ${error.message}`);
  }

  const finalUrl = compactText(pageMetadata.url, parsed.toString());
  const finalParsed = getValidatedHttpUrl(finalUrl) || parsed;

  return {
    title: compactText(pageMetadata.title, article.title || "Article title not available"),
    source: compactText(pageMetadata.source, article.source || finalParsed.hostname.replace(/^www\./, "")),
    url: finalUrl,
    author: compactText(pageMetadata.author, "Author not available"),
    publishedAt: compactText(pageMetadata.publishedAt, article.publishedAt || "Date not available"),
    description: compactText(
      pageMetadata.description,
      article.description || "Description not available from the source metadata."
    ),
  };
}

function wrapText(text = "", maxChars = 56, maxLines = 3) {
  return wrapTextLines(text, maxChars, maxLines);
}

function svgSimpleText(lines, x, y, className, lineHeight) {
  return lines
    .map((line, index) => (
      `<text x="${x}" y="${y + index * lineHeight}" class="${className}">${escapeXml(line)}</text>`
    ))
    .join("");
}

function formatGraphMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "N/A";

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: number > 1000 ? 0 : number < 1 ? 3 : 2,
    maximumFractionDigits: number > 1000 ? 0 : number < 1 ? 3 : 2,
  }).format(number);
}

function formatGraphPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0.00%";
  return `${number >= 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function truncateGraphText(value = "", maxLength = 58) {
  const text = compactText(value);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 3)).trim()}...`;
}

function getTrendColor(changePct) {
  return Number(changePct) >= 0 ? "#22c55e" : "#ef4444";
}

function svgTextLines(text = "", maxChars = 34, maxLines = 2) {
  const words = compactText(text, "Market Movement").split(/\s+/);
  const lines = [];
  let line = "";

  words.forEach((word) => {
    const nextLine = line ? `${line} ${word}` : word;
    if (nextLine.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = nextLine;
    }
  });

  if (line) lines.push(line);

  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    trimmed[maxLines - 1] = `${trimmed[maxLines - 1].slice(0, Math.max(0, maxChars - 3)).trim()}...`;
    return trimmed;
  }

  return lines;
}

function validateGraphPayload(payload = {}) {
  const points = Array.isArray(payload.points)
    ? payload.points
        .map((point) => ({
          time: point.time || "",
          price: Number(point.price),
        }))
        .filter((point) => Number.isFinite(point.price))
    : [];

  if (points.length < 2) {
    throw new Error("Graph data unavailable. At least 2 valid price points are required.");
  }

  const sampledPoints = sampleGraphPoints(points, 160);
  const prices = sampledPoints.map((point) => point.price);
  const finalPrice = prices[prices.length - 1];
  const firstPrice = prices[0];
  const changePct = Number.isFinite(Number(payload.changePct))
    ? Number(payload.changePct)
    : firstPrice
      ? ((finalPrice - firstPrice) / firstPrice) * 100
      : 0;

  return {
    title: compactText(payload.title || payload.name, "Market Movement"),
    symbol: compactText(payload.symbol, "MARKET"),
    source: compactText(payload.source, "Data source"),
    sourceUrl: compactText(payload.sourceUrl),
    points: sampledPoints,
    changePct,
    finalPrice,
  };
}

function sampleGraphPoints(points = [], maxPoints = 160) {
  if (points.length <= maxPoints) return points;

  return Array.from({ length: maxPoints }, (_, index) => {
    const sourceIndex = Math.round((index / Math.max(maxPoints - 1, 1)) * (points.length - 1));
    return points[sourceIndex];
  });
}

function getGraphPolyline(points = [], width, height, reveal = 1) {
  const visibleCount = Math.max(2, Math.ceil(points.length * Math.max(0.04, Math.min(1, reveal))));
  const visiblePoints = points.slice(0, visibleCount);
  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  return visiblePoints
    .map((point, index) => {
      const sourceIndex = index;
      const x = (sourceIndex / Math.max(points.length - 1, 1)) * width;
      const y = height - ((point.price - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function getGraphFinalPoint(points = [], width, height, reveal = 1) {
  const visibleCount = Math.max(2, Math.ceil(points.length * Math.max(0.04, Math.min(1, reveal))));
  const index = Math.min(points.length - 1, visibleCount - 1);
  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;
  const point = points[index];

  return {
    x: (index / Math.max(points.length - 1, 1)) * width,
    y: height - ((point.price - min) / range) * height,
    price: point.price,
  };
}

function normalizeGraphPoints(points = [], width, height, minPrice, maxPrice) {
  const prices = points.map((point) => point.price);
  const min = Number.isFinite(minPrice) ? minPrice : Math.min(...prices);
  const max = Number.isFinite(maxPrice) ? maxPrice : Math.max(...prices);
  const range = max - min || Math.max(Math.abs(max), 1);

  return points.map((point, index) => ({
    ...point,
    x: (index / Math.max(points.length - 1, 1)) * width,
    y: height - ((point.price - min) / range) * height,
  }));
}

function getVisibleGraphPoints(points = [], reveal = 1) {
  if (reveal <= 0 || !points.length) return [];

  const exactIndex = Math.max(0, Math.min(1, reveal)) * (points.length - 1);
  const wholeIndex = Math.floor(exactIndex);
  const remainder = exactIndex - wholeIndex;
  const visible = points.slice(0, Math.max(1, wholeIndex + 1));
  const nextPoint = points[wholeIndex + 1];

  if (nextPoint && remainder > 0) {
    const current = points[wholeIndex];
    visible.push({
      ...nextPoint,
      x: current.x + (nextPoint.x - current.x) * remainder,
      y: current.y + (nextPoint.y - current.y) * remainder,
      price: current.price + (nextPoint.price - current.price) * remainder,
    });
  }

  return visible;
}

function graphPath(points = []) {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ");
}

function graphAreaPath(points = [], height) {
  if (!points.length) return "";
  const first = points[0];
  const last = points[points.length - 1];

  return `M ${first.x.toFixed(1)} ${height} ${graphPath(points).replace(/^M/, "L")} L ${last.x.toFixed(1)} ${height} Z`;
}

function formatGraphTimeLabel(value, fallback) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 8);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit" }).format(date);
}

function getGraphLabels(points = []) {
  const labelCount = Math.min(7, Math.max(2, points.length));
  return Array.from({ length: labelCount }, (_, index) => {
    const pointIndex = Math.round((index / Math.max(labelCount - 1, 1)) * (points.length - 1));
    return {
      x: points[pointIndex].x,
      label: formatGraphTimeLabel(points[pointIndex].time, `M${pointIndex + 1}`),
    };
  });
}

function getYAxisTicks(minPrice, maxPrice) {
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) return [];
  const range = maxPrice - minPrice || Math.max(Math.abs(maxPrice), 1);

  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((position) => minPrice + range * position);
}

function buildGraphSvg(payload, options = {}) {
  const width = options.width || 1200;
  const height = options.height || 675;
  const reveal = Number.isFinite(options.reveal) ? options.reveal : 1;
  const graph = validateGraphPayload(payload);
  const isUp = graph.changePct >= 0;
  const accent = isUp ? "#22c55e" : "#ef4444";
  const accentSoft = isUp ? "#dcfce7" : "#fee2e2";
  const chartX = 92;
  const chartY = 292;
  const chartW = width - 184;
  const chartH = 260;
  const polyline = getGraphPolyline(graph.points, chartW, chartH, reveal);
  const finalPoint = getGraphFinalPoint(graph.points, chartW, chartH, reveal);
  const finalVisible = reveal >= 0.96;
  const title = `${graph.title} 30-Day Market Movement`;

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="0.55" stop-color="#111827"/>
      <stop offset="1" stop-color="#0F172A"/>
    </linearGradient>
    <linearGradient id="lineGlow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.75"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="1"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#020617" flood-opacity="0.36"/>
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect x="44" y="38" width="${width - 88}" height="${height - 76}" rx="18" fill="#f8fafc" filter="url(#shadow)"/>
  <rect x="44" y="38" width="${width - 88}" height="8" fill="${accent}"/>
  <text x="92" y="104" font-family="Arial, sans-serif" font-size="23" font-weight="800" fill="#06B6D4">${BRAND_NAME} Market Graph</text>
  <text x="92" y="158" font-family="Arial, sans-serif" font-size="42" font-weight="900" fill="#0f172a">${escapeXml(title)}</text>
  <text x="92" y="198" font-family="Arial, sans-serif" font-size="24" font-weight="800" fill="#64748b">${escapeXml(graph.symbol)} · Source: ${escapeXml(graph.source)}</text>

  <rect x="${width - 370}" y="92" width="278" height="122" rx="14" fill="${accentSoft}" stroke="${accent}" stroke-opacity="0.28"/>
  <text x="${width - 340}" y="140" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#475569">Final price</text>
  <text x="${width - 340}" y="188" font-family="Arial, sans-serif" font-size="42" font-weight="900" fill="#0f172a">${escapeXml(formatGraphMoney(graph.finalPrice))}</text>
  <text x="${width - 370}" y="250" font-family="Arial, sans-serif" font-size="42" font-weight="900" fill="${accent}">${escapeXml(formatGraphPercent(graph.changePct))} 30D</text>

  <g transform="translate(${chartX} ${chartY})">
    <rect x="0" y="0" width="${chartW}" height="${chartH}" rx="14" fill="#ffffff" stroke="#e2e8f0"/>
    ${[0, 1, 2, 3].map((index) => `<line x1="0" y1="${(index + 1) * chartH / 5}" x2="${chartW}" y2="${(index + 1) * chartH / 5}" stroke="#e2e8f0" stroke-width="2"/>`).join("")}
    ${[0, 1, 2, 3].map((index) => `<line x1="${(index + 1) * chartW / 5}" y1="0" x2="${(index + 1) * chartW / 5}" y2="${chartH}" stroke="#f1f5f9" stroke-width="2"/>`).join("")}
    <polyline points="${polyline}" fill="none" stroke="#94a3b8" stroke-opacity="0.2" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="${polyline}" fill="none" stroke="url(#lineGlow)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${finalPoint.x.toFixed(1)}" cy="${finalPoint.y.toFixed(1)}" r="${finalVisible ? 11 : 7}" fill="${accent}" stroke="#ffffff" stroke-width="5"/>
    ${finalVisible ? `<text x="${Math.max(12, Math.min(chartW - 210, finalPoint.x - 190)).toFixed(1)}" y="${Math.max(30, finalPoint.y - 22).toFixed(1)}" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#0f172a">${escapeXml(formatGraphMoney(graph.finalPrice))}</text>` : ""}
  </g>
  <text x="92" y="${height - 72}" font-family="Arial, sans-serif" font-size="20" font-weight="800" fill="#64748b">Generated by ${BRAND_NAME}</text>
  <text x="${width - 92}" y="${height - 72}" text-anchor="end" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#94a3b8">${escapeXml(graph.sourceUrl || graph.source)}</text>
</svg>`;
}

function buildPremiumGraphSvg(payload, options = {}) {
  const width = options.width || 1200;
  const height = options.height || 675;
  const progress = Math.max(0, Math.min(1, Number.isFinite(options.reveal) ? options.reveal : 1));
  const graph = validateGraphPayload(payload);
  const prices = graph.points.map((point) => point.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const rawRange = maxPrice - minPrice;
  const padding = rawRange > 0 ? rawRange * 0.1 : Math.max(Math.abs(maxPrice) * 0.05, 1);
  const minAxis = Math.max(0, minPrice - padding);
  const maxAxis = maxPrice + padding;
  const axisRange = maxAxis - minAxis || 1;
  const trendColor = getTrendColor(graph.changePct);
  const card = { x: 70, y: 45, w: 1060, h: 585, r: 30 };
  const chart = { x: 150, y: 180, w: 880, h: 360 };
  const normalizedPoints = normalizeGraphPoints(graph.points, chart.w, chart.h, minAxis, maxAxis);
  const visiblePoints = getVisibleGraphPoints(normalizedPoints, progress);
  const visiblePoint = visiblePoints[visiblePoints.length - 1];
  const finalPoint = normalizedPoints[normalizedPoints.length - 1];
  const visiblePath = graphPath(visiblePoints);
  const visibleArea = graphAreaPath(visiblePoints, chart.h);
  const yTicks = getYAxisTicks(minAxis, maxAxis);
  const titleLines = svgTextLines(graph.title, 32, 2);
  const footerSource = truncateGraphText(graph.source || "CoinGecko", 42);
  const finalLabelVisible = progress >= 0.98;

  const yGrid = yTicks.map((tick) => {
    const y = chart.y + chart.h - ((tick - minAxis) / axisRange) * chart.h;
    return `
      <line x1="${chart.x}" y1="${y.toFixed(1)}" x2="${chart.x + chart.w}" y2="${y.toFixed(1)}" stroke="#334155" stroke-opacity="0.34" stroke-width="1.2"/>
      <text x="${chart.x - 18}" y="${(y + 5).toFixed(1)}" text-anchor="end" class="axis">${escapeXml(formatGraphMoney(tick))}</text>`;
  }).join("");

  const xGrid = getGraphLabels(normalizedPoints).map((item) => {
    const x = chart.x + item.x;
    return `
      <line x1="${x.toFixed(1)}" y1="${chart.y}" x2="${x.toFixed(1)}" y2="${chart.y + chart.h}" stroke="#334155" stroke-opacity="0.20" stroke-width="1"/>
      <text x="${x.toFixed(1)}" y="${chart.y + chart.h + 34}" text-anchor="middle" class="axis">${escapeXml(item.label)}</text>`;
  }).join("");

  const lineMarkup = visiblePoints.length >= 2
    ? `
      <path d="${visibleArea}" transform="translate(${chart.x} ${chart.y})" fill="url(#lineFill)"/>
      <path d="${visiblePath}" transform="translate(${chart.x} ${chart.y})" fill="none" stroke="${trendColor}" stroke-opacity="0.18" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${visiblePath}" transform="translate(${chart.x} ${chart.y})" fill="none" stroke="${trendColor}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : "";

  const tracker = visiblePoint && visiblePoints.length >= 2
    ? {
        x: chart.x + visiblePoint.x,
        y: chart.y + visiblePoint.y,
        labelX: Math.min(chart.x + chart.w - 132, Math.max(chart.x + 8, chart.x + visiblePoint.x + 14)),
        labelY: Math.min(chart.y + chart.h - 18, Math.max(chart.y + 30, chart.y + visiblePoint.y - 20)),
      }
    : null;

  const trackerMarkup = tracker
    ? `
      <line x1="${tracker.x.toFixed(1)}" y1="${chart.y}" x2="${tracker.x.toFixed(1)}" y2="${chart.y + chart.h}" stroke="${trendColor}" stroke-opacity="0.42" stroke-width="2" stroke-dasharray="7 7"/>
      <rect x="${tracker.labelX.toFixed(1)}" y="${(tracker.labelY - 26).toFixed(1)}" width="128" height="34" rx="17" fill="#0f172a" stroke="${trendColor}" stroke-width="1.5"/>
      <text x="${(tracker.labelX + 64).toFixed(1)}" y="${(tracker.labelY - 3).toFixed(1)}" text-anchor="middle" class="tracker">${escapeXml(formatGraphMoney(visiblePoint.price))}</text>`
    : "";

  const movingPoint = tracker
    ? `<circle cx="${tracker.x.toFixed(1)}" cy="${tracker.y.toFixed(1)}" r="7" fill="#ffffff" stroke="${trendColor}" stroke-width="4"/>`
    : "";
  const finalLabelX = Math.min(chart.x + chart.w - 172, Math.max(chart.x + 12, chart.x + finalPoint.x - 86));
  const finalLabelY = Math.min(chart.y + chart.h - 18, Math.max(chart.y + 32, chart.y + finalPoint.y - 22));

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#08111f"/>
      <stop offset="0.55" stop-color="#101827"/>
      <stop offset="1" stop-color="#e5eef8"/>
    </linearGradient>
    <linearGradient id="lineFill" x1="0" y1="${chart.y}" x2="0" y2="${chart.y + chart.h}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${trendColor}" stop-opacity="0.30"/>
      <stop offset="1" stop-color="${trendColor}" stop-opacity="0"/>
    </linearGradient>
    <filter id="cardShadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="#020617" flood-opacity="0.38"/>
    </filter>
    <clipPath id="chartClip">
      <rect x="${chart.x}" y="${chart.y}" width="${chart.w}" height="${chart.h}"/>
    </clipPath>
    <style>
      .kicker { font: 800 17px Arial, sans-serif; fill: #7dd3fc; letter-spacing: 0; }
      .title { font: 900 28px Arial, sans-serif; fill: #f8fafc; letter-spacing: 0; }
      .sub { font: 800 17px Arial, sans-serif; fill: #cbd5e1; letter-spacing: 0; }
      .stat-label { font: 800 15px Arial, sans-serif; fill: #94a3b8; letter-spacing: 0; }
      .stat { font: 900 25px Arial, sans-serif; fill: #f8fafc; letter-spacing: 0; }
      .change { font: 900 21px Arial, sans-serif; fill: ${trendColor}; letter-spacing: 0; }
      .axis { font: 800 15px Arial, sans-serif; fill: #e2e8f0; letter-spacing: 0; }
      .footer { font: 800 17px Arial, sans-serif; fill: #cbd5e1; letter-spacing: 0; }
      .tracker { font: 900 14px Arial, sans-serif; fill: #f8fafc; letter-spacing: 0; }
      .final { font: 900 15px Arial, sans-serif; fill: #ffffff; letter-spacing: 0; }
    </style>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="${card.r}" fill="#0f172a" stroke="#243447" stroke-width="1.5" filter="url(#cardShadow)"/>
  <rect x="${card.x + 20}" y="${card.y + 20}" width="${card.w - 40}" height="${card.h - 40}" rx="24" fill="#111827" stroke="#26364a"/>

  <text x="120" y="76" class="kicker">${BRAND_NAME} Market Graph</text>
  ${titleLines.map((line, index) => `<text x="120" y="${112 + index * 31}" class="title">${escapeXml(line)}</text>`).join("")}
  <text x="120" y="160" class="sub">${escapeXml(graph.symbol)} | Source: ${escapeXml(graph.source || "CoinGecko")}</text>

  <text x="838" y="88" class="stat-label">Final Price</text>
  <text x="838" y="122" class="stat">${escapeXml(formatGraphMoney(graph.finalPrice))}</text>
  <text x="838" y="154" class="stat-label">Change</text>
  <text x="912" y="154" class="change">${escapeXml(formatGraphPercent(graph.changePct))}</text>

  <rect x="${chart.x}" y="${chart.y}" width="${chart.w}" height="${chart.h}" rx="10" fill="#0b1220" stroke="#475569" stroke-width="1.8"/>
  ${xGrid}
  ${yGrid}
  <line x1="${chart.x}" y1="${chart.y + chart.h}" x2="${chart.x + chart.w}" y2="${chart.y + chart.h}" stroke="#e2e8f0" stroke-width="1.8"/>
  <line x1="${chart.x}" y1="${chart.y}" x2="${chart.x}" y2="${chart.y + chart.h}" stroke="#e2e8f0" stroke-width="1.8"/>

  <g clip-path="url(#chartClip)">
    ${lineMarkup}
    ${trackerMarkup}
  </g>
  ${movingPoint}
  ${finalLabelVisible ? `
    <circle cx="${(chart.x + finalPoint.x).toFixed(1)}" cy="${(chart.y + finalPoint.y).toFixed(1)}" r="9" fill="#ffffff" stroke="${trendColor}" stroke-width="5"/>
    <rect x="${finalLabelX.toFixed(1)}" y="${(finalLabelY - 28).toFixed(1)}" width="164" height="34" rx="17" fill="${trendColor}"/>
    <text x="${(finalLabelX + 82).toFixed(1)}" y="${(finalLabelY - 5).toFixed(1)}" text-anchor="middle" class="final">${escapeXml(formatGraphMoney(graph.finalPrice))}</text>
  ` : ""}

  <text x="120" y="595" class="footer">Generated by ${BRAND_NAME} | Source: ${escapeXml(footerSource)}</text>
</svg>`;
}

async function renderGraphPngBuffer(payload, options = {}) {
  const svg = buildPremiumGraphSvg(payload, options);
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function bufferDataUrl(mimeType, buffer) {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

async function renderGraphRawFrame(payload, options = {}) {
  const width = options.width || 1200;
  const height = options.height || 675;
  const svg = buildPremiumGraphSvg(payload, { ...options, width, height });
  const { data } = await sharp(Buffer.from(svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return new Uint8ClampedArray(data);
}

async function renderGraphGifBuffer(payload) {
  validateGraphPayload(payload);
  const width = 1200;
  const height = 675;
  const frameCount = 60;
  const encoder = GIFEncoder();

  for (let frame = 0; frame < frameCount; frame += 1) {
    const linearProgress = frame / (frameCount - 1);
    const reveal = 1 - Math.pow(1 - linearProgress, 3);
    const rawFrame = await renderGraphRawFrame(payload, { width, height, reveal });
    const palette = quantize(rawFrame, 192);
    const indexedFrame = applyPalette(rawFrame, palette);

    encoder.writeFrame(indexedFrame, width, height, {
      palette,
      delay: frame === frameCount - 1 ? 650 : 50,
    });
  }

  encoder.finish();
  return Buffer.from(encoder.bytes());
}

async function createTempGraphDir() {
  const tempRoot = path.join(os.tmpdir(), "proofy-ai-graph");
  await fsp.mkdir(tempRoot, { recursive: true });
  return fsp.mkdtemp(path.join(tempRoot, `${randomUUID()}-`));
}

async function renderGraphFrameFiles(payload, tempDir) {
  const frameCount = 60;
  const framePaths = [];

  for (let frame = 0; frame < frameCount; frame += 1) {
    const linearProgress = frame / (frameCount - 1);
    const reveal = 1 - Math.pow(1 - linearProgress, 3);
    const buffer = await sharp(Buffer.from(buildGraphSvg(payload, {
      width: 1200,
      height: 675,
      reveal,
    }))).png().toBuffer();
    const framePath = path.join(tempDir, `frame_${String(frame + 1).padStart(3, "0")}.png`);
    await fsp.writeFile(framePath, buffer);
    framePaths.push(framePath);
  }

  return framePaths;
}

function runFfmpeg(inputPattern, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPattern)
      .inputFPS(20)
      .outputOptions([
        "-pix_fmt yuv420p",
        "-movflags +faststart",
        "-vf scale=1200:675:force_original_aspect_ratio=decrease,pad=1200:675:(ow-iw)/2:(oh-ih)/2",
      ])
      .videoCodec("libx264")
      .duration(4)
      .save(outputPath)
      .on("end", resolve)
      .on("error", reject);
  });
}

async function renderGraphMp4Buffer(payload) {
  validateGraphPayload(payload);
  const tempDir = await createTempGraphDir();

  try {
    await renderGraphFrameFiles(payload, tempDir);
    const outputPath = path.join(tempDir, "animated-graph.mp4");
    await runFfmpeg(path.join(tempDir, "frame_%03d.png"), outputPath);
    return fsp.readFile(outputPath);
  } catch (error) {
    if (/ffmpeg/i.test(error.message || "")) {
      throw new Error("MP4 export requires ffmpeg. GIF export is available.");
    }
    throw error;
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function generateArticleCardImage(article) {
  const headline = wrapText(article.title, 38, 3);
  const description = wrapText(article.description, 78, 4);
  const url = wrapText(article.url, 96, 2);
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
  <style>
    .label { font: 800 24px Arial, sans-serif; fill: #06B6D4; letter-spacing: 0; }
    .headline { font: 900 46px Arial, sans-serif; fill: #111827; }
    .meta { font: 700 24px Arial, sans-serif; fill: #334155; }
    .body { font: 600 24px Arial, sans-serif; fill: #475569; }
    .link { font: 700 20px Arial, sans-serif; fill: #06B6D4; }
    .footer { font: 700 19px Arial, sans-serif; fill: #64748b; }
  </style>
  <rect width="1200" height="700" fill="#eef2f7"/>
  <rect x="44" y="44" width="1112" height="612" rx="8" fill="#ffffff"/>
  <rect x="44" y="44" width="1112" height="14" fill="#2563EB"/>
  <text x="88" y="106" class="label">Authentic Article Source</text>
  ${svgSimpleText(headline, 88, 168, "headline", 54)}
  <rect x="88" y="332" width="1024" height="92" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="116" y="372" class="meta">Source: ${escapeXml(article.source)}</text>
  <text x="116" y="406" class="meta">Author: ${escapeXml(article.author)}  |  Date: ${escapeXml(article.publishedAt)}</text>
  <rect x="88" y="452" width="1024" height="118" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  ${svgSimpleText(description, 116, 492, "body", 31)}
  <text x="88" y="610" class="footer">Article link</text>
  ${svgSimpleText(url, 205, 610, "link", 25)}
  <text x="88" y="638" class="footer">Generated by ${BRAND_NAME}</text>
</svg>`;
  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();

  return `data:image/png;base64,${buffer.toString("base64")}`;
}

async function buildArticleImageResponse(article) {
  const parsed = getValidatedHttpUrl(article?.url);
  if (!parsed) {
    return {
      status: 400,
      body: {
        success: false,
        error: "Only public http and https article URLs are supported.",
      },
    };
  }

  console.log("/api/article-image hit");
  console.log(`Article image request: ${compactText(article.title, "Untitled")} | ${parsed.toString()}`);

  try {
    const normalizedArticle = await fetchSimpleArticleMetadata({
      ...article,
      url: parsed.toString(),
    });
    const imageUrl = await generateArticleCardImage(normalizedArticle);
    analyticsStore.imagesGenerated += 1;
    analyticsStore.articleImagesGenerated += 1;

    return {
      status: 200,
      body: {
        success: true,
        imageUrl,
        article: normalizedArticle,
      },
    };
  } catch (error) {
    console.error("Article image error:", error);
    return {
      status: 500,
      body: {
        success: false,
        error: error.message || "Failed to generate article image.",
      },
    };
  }
}

async function addArticleMetadata(article) {
  if (article.description) {
    return article;
  }

  try {
    const html = await fetchText(article.url, 4500);
    const description =
      extractMetaContent(html, "og:description") ||
      extractMetaContent(html, "description") ||
      extractMetaContent(html, "twitter:description");

    return {
      ...article,
      description: description.slice(0, 420),
    };
  } catch {
    return article;
  }
}

function detectCrypto(claim) {
  const text = [
    claim.claim,
    claim.topic,
    claim.searchQuery,
    claim.cryptoName,
    claim.cryptoSymbol,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return Object.entries(CRYPTO_ALIASES).find(([alias]) =>
    new RegExp(`\\b${alias}\\b`, "i").test(text)
  )?.[1];
}

function getFallbackOptimizedQuery(script, category = "General") {
  const originalInput = compactText(script, category || "General");
  const detectedCrypto = detectCrypto({ claim: originalInput, topic: originalInput });
  const lowerInput = originalInput.toLowerCase();
  let improvedQuery = `${category} latest updates ${originalInput}`;
  let searchKeywords = uniqueStrings([category, ...originalInput.split(/\s+/).filter((word) => word.length > 3)]).slice(0, 6);
  let reason = "Fallback query generated from selected category and user input.";

  if (category === "Crypto" && detectedCrypto?.name) {
    const movement = /\b(up|rise|rising|pump|surge|increase|going up)\b/i.test(originalInput)
      ? "price increase"
      : "market update";
    improvedQuery = `${detectedCrypto.name} ${movement} due to ETF approval and institutional investment`;
    searchKeywords = [detectedCrypto.name, movement, "ETF approval", "institutional investment"];
    reason = "The original input was vague, so it was expanded with market-related crypto keywords.";
  } else if (category === "Finance") {
    improvedQuery = `Financial market latest updates and analyst context for ${originalInput}`;
    searchKeywords = uniqueStrings(["Finance", "market updates", "analyst context", originalInput]).slice(0, 6);
  } else if (category === "Social Media Trends") {
    improvedQuery = `Viral social media trend analysis for ${originalInput}`;
    searchKeywords = uniqueStrings(["viral trend", "social media", "creator content", originalInput]).slice(0, 6);
  } else if (category === "Technology") {
    improvedQuery = `Latest technology industry developments and adoption signals for ${originalInput}`;
    searchKeywords = uniqueStrings(["Technology", "industry developments", "adoption signals", originalInput]).slice(0, 6);
  } else if (category === "Health") {
    improvedQuery = `Health research and awareness updates for ${originalInput}`;
    searchKeywords = uniqueStrings(["Health", "research", "awareness", originalInput]).slice(0, 6);
  } else if (lowerInput.length < 28) {
    improvedQuery = `${category} latest data, source context, and trend analysis for ${originalInput}`;
    searchKeywords = uniqueStrings([category, "latest data", "source context", "trend analysis", originalInput]).slice(0, 6);
  }

  return {
    originalInput,
    improvedQuery,
    searchKeywords: searchKeywords.length ? searchKeywords : [category || "General", originalInput],
    categoryContext: category || "General",
    reason,
  };
}

function normalizeOptimizedQuery(value = {}, script = "", category = "General") {
  const fallback = getFallbackOptimizedQuery(script, category);
  const searchKeywords = Array.isArray(value.searchKeywords)
    ? value.searchKeywords.map((item) => compactText(item)).filter(Boolean)
    : [];

  return {
    originalInput: compactText(value.originalInput, fallback.originalInput),
    improvedQuery: compactText(value.improvedQuery, fallback.improvedQuery),
    searchKeywords: searchKeywords.length ? searchKeywords.slice(0, 8) : fallback.searchKeywords,
    categoryContext: compactText(value.categoryContext, fallback.categoryContext),
    reason: compactText(value.reason, fallback.reason),
  };
}

async function improveSearchQuery(script, category = "General") {
  const fallback = getFallbackOptimizedQuery(script, category);

  if (!isApiKeyReady()) {
    return fallback;
  }

  const prompt = [
    `Improve this user input into a stronger data-fetching search query for ${BRAND_NAME}.`,
    "Return only valid JSON with this exact shape:",
    "{\"originalInput\":\"string\",\"improvedQuery\":\"string\",\"searchKeywords\":[\"keyword\"],\"categoryContext\":\"string\",\"reason\":\"string\"}",
    "Rules: preserve the user's original input, do not invent guaranteed outcomes, and make the query useful for news, market, YouTube, and trend APIs.",
    "For crypto and finance, use careful market language and avoid profit guarantees.",
    "For health, avoid diagnosis or treatment guarantees.",
    `Selected category: ${category}`,
    `User input: ${script}`,
  ].join("\n");

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;
    const response = await postJson(url, {
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        maxOutputTokens: 500,
        responseMimeType: "application/json",
      },
    });
    const content =
      response.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("") || "{}";

    return normalizeOptimizedQuery(parseJsonFromText(content), script, category);
  } catch (error) {
    console.log(`Smart query improvement failed, using fallback: ${error.message}`);
    return fallback;
  }
}

function normalizeClaims(payload, script) {
  const claims = Array.isArray(payload.claims) ? payload.claims : [];

  return claims.slice(0, 5).map((claim, index) => {
    const detectedCrypto = detectCrypto(claim);

    return {
      id: `claim-${index + 1}`,
      claim: compactText(claim.claim, script.slice(0, 180)),
      topic: compactText(claim.topic, detectedCrypto?.name || "General"),
      searchQuery: compactText(claim.searchQuery, claim.claim || script),
      timeframe: compactText(claim.timeframe, "Recent"),
      proofType: detectedCrypto ? "crypto" : compactText(claim.proofType, "news"),
      cryptoName: compactText(claim.cryptoName, detectedCrypto?.name || ""),
      cryptoSymbol: compactText(claim.cryptoSymbol, detectedCrypto?.symbol || ""),
      visualAngle: compactText(
        claim.visualAngle,
        "Create a source-backed visual proof card."
      ),
      editorCaption: compactText(
        claim.editorCaption,
        `Source-backed visual for: ${claim.claim || script.slice(0, 120)}`
      ),
      brollIdeas: Array.isArray(claim.brollIdeas)
        ? claim.brollIdeas.slice(0, 4).map((item) => String(item))
        : [],
    };
  });
}

function getProofScore(news, market) {
  let score = 0;

  if (market) score += 45;
  score += Math.min(news.length, 5) * 10;
  if (news.some((item) => item.title && item.url)) score += 5;

  return Math.min(score, 100);
}

function getProofStrength(score) {
  if (score >= 75) return "Strong";
  if (score >= 45) return "Good";
  if (score >= 20) return "Needs review";
  return "Weak";
}

function getBestProof(news, market) {
  if (market) {
    return {
      type: "market",
      label: `${market.name} 30-day move: ${market.changePct >= 0 ? "+" : ""}${market.changePct.toFixed(2)}%`,
      source: market.source,
      url: market.sourceUrl,
    };
  }

  const article = news[0];
  if (!article) {
    return {
      type: "manual-review",
      label: "No strong source found yet. Try a broader topic or different category.",
      source: "Needs review",
      url: "",
    };
  }

  return {
    type: "news",
    label: article.title,
    source: article.source || "News source",
    url: article.url,
  };
}

async function extractClaims(script, category = "General") {
  const prompt = [
    "You extract proof needs for a data fetching and marketing intelligence tool.",
    "Return only valid JSON with this exact shape:",
    "{\"summary\":\"short project summary\",\"claims\":[{\"claim\":\"exact claim from script\",\"topic\":\"main entity or topic\",\"searchQuery\":\"best web/news query\",\"timeframe\":\"specific timeframe or Recent\",\"proofType\":\"crypto|finance|news|social|general\",\"cryptoName\":\"coin name if any\",\"cryptoSymbol\":\"coin ticker if any\",\"visualAngle\":\"short visual card angle\",\"editorCaption\":\"short video caption or overlay text\",\"brollIdeas\":[\"idea\"]}]}",
    "Keep claims source-checkable and max 5.",
    `Selected category: ${category}`,
    `You are generating proof-backed marketing intelligence for the selected category: ${category}.`,
    "All outputs must be relevant to that category.",
    "Generate marketing copy, posts, campaign ideas, and scripts that match the selected category.",
    `Use this category to make search queries more precise: ${getCategorySearchPrefix(category)}.`,
    category === "Health"
      ? "For health claims, prefer careful wording and trusted medical or institutional sources."
      : "",
    "",
    `Script: ${script}`,
  ].join("\n");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const response = await postJson(url, {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1200,
      responseMimeType: "application/json",
    },
  });

  const content =
    response.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("") || "{}";
  const payload = parseJsonFromText(content);

  return {
    summary: compactText(payload.summary, "Research pack generated."),
    claims: normalizeClaims(payload, script),
  };
}

async function searchNews(query) {
  const params = new URLSearchParams({
    query,
    mode: "ArtList",
    format: "json",
    maxrecords: "5",
    sort: "HybridRel",
  });

  const url = `https://api.gdeltproject.org/api/v2/doc/doc?${params}`;
  const data = await fetchJson(url);

  return (data.articles || []).slice(0, 5).map((article) => ({
    title: article.title,
    source: article.sourceCountry
      ? `${article.domain} (${article.sourceCountry})`
      : article.domain,
    url: article.url,
    publishedAt: article.seendate,
    image: article.socialimage || "",
    description: stripHtml(article.description || article.excerpt || ""),
  }));
}

async function searchNewsApi(query) {
  if (!isNewsApiKeyReady()) {
    return [];
  }

  const params = new URLSearchParams({
    q: query,
    language: "en",
    sortBy: "relevancy",
    pageSize: "5",
    apiKey: process.env.NEWS_API_KEY.trim(),
  });

  const data = await fetchJson(`https://newsapi.org/v2/everything?${params}`);

  return (data.articles || [])
    .slice(0, 5)
    .map((article) => ({
      title: compactText(article.title),
      source: compactText(article.source?.name, "NewsAPI"),
      url: compactText(article.url),
      publishedAt: compactText(article.publishedAt),
      image: compactText(article.urlToImage),
      description: stripHtml(article.description || article.content || ""),
    }))
    .filter((article) => article.title && article.url);
}

async function searchGoogleNews(query) {
  const params = new URLSearchParams({
    q: query,
    hl: "en-US",
    gl: "US",
    ceid: "US:en",
  });
  const xml = await fetchText(`https://news.google.com/rss/search?${params}`);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5);

  return items.map(([, item]) => {
    const title = decodeXml(item.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
    const url = decodeXml(item.match(/<link>([\s\S]*?)<\/link>/)?.[1]);
    const publishedAt = decodeXml(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]);
    const source = decodeXml(item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1]);
    const description = stripHtml(item.match(/<description>([\s\S]*?)<\/description>/)?.[1]);

    return {
      title,
      source: source || "Google News",
      url,
      publishedAt,
      image: "",
      description,
    };
  }).filter((article) => article.title && article.url);
}

async function searchNewsForClaim(claim, category = "General") {
  const attempts = buildNewsQueryAttempts(claim, category);
  const providers = [searchNewsApi, searchNews, searchGoogleNews];
  const attemptedQueries = [];

  for (const attempt of attempts) {
    for (const query of attempt.queries) {
      attemptedQueries.push(query);
      console.log("Query attempt:", query);

      for (const provider of providers) {
        try {
          const articles = await provider(query);
          console.log("Results count:", articles.length);

          if (articles.length) {
            console.log("Fallback step used:", attempt.stepNumber);
            console.log(`News source matched via ${provider.name} for "${query}"`);
            const enriched = await Promise.all(articles.map(addArticleMetadata));
            return {
              articles: enriched,
              sourceSearch: {
                status: "results_found",
                fallbackUsed: attempt.stepNumber > 1 || provider.name !== "searchNewsApi",
                stepNumber: attempt.stepNumber,
                stepName: attempt.stepName,
                provider: provider.name,
                query,
                attemptedQueries,
                message: "Sources found.",
              },
            };
          }
        } catch (error) {
          console.log("Results count:", 0);
          console.log(`Provider failed silently: ${provider.name} for "${query}" - ${error.message}`);
          // Try the next source; news search should not block the whole proof pack.
        }
      }
    }
  }

  console.log("Fallback step used:", 3);
  return {
    articles: [],
    sourceSearch: {
      status: "no_strong_results",
      message: "No reliable sources found. Try a broader topic.",
      fallbackUsed: true,
      suggestion: "Try simpler keywords or change category",
      stepNumber: 3,
      stepName: "Graceful empty handling",
      provider: "none",
      query: attemptedQueries[attemptedQueries.length - 1] || claim.searchQuery || claim.claim || "",
      attemptedQueries,
    },
  };
}

async function findCoin(claim) {
  const query = claim.cryptoName || claim.cryptoSymbol || claim.topic;

  if (!query) {
    return null;
  }

  const params = new URLSearchParams({ query });
  const data = await fetchJson(`https://api.coingecko.com/api/v3/search?${params}`);
  const coins = data.coins || [];

  if (!coins.length) {
    return null;
  }

  const exactSymbol = claim.cryptoSymbol.toLowerCase();
  return (
    coins.find((coin) => coin.symbol?.toLowerCase() === exactSymbol) || coins[0]
  );
}

async function fetchMarket(claim) {
  const coin = await findCoin(claim);

  if (!coin) {
    return null;
  }

  const chartUrl = `https://api.coingecko.com/api/v3/coins/${coin.id}/market_chart?vs_currency=usd&days=30&interval=daily`;
  const chart = await fetchJson(chartUrl);
  const prices = (chart.prices || []).map(([time, price]) => ({
    time,
    price,
  }));

  if (!prices.length) {
    return null;
  }

  const first = prices[0].price;
  const last = prices[prices.length - 1].price;
  const changePct = first ? ((last - first) / first) * 100 : 0;

  return {
    coinId: coin.id,
    name: coin.name,
    symbol: coin.symbol?.toUpperCase(),
    image: coin.large || coin.thumb || "",
    price: last,
    changePct,
    points: prices,
    source: "CoinGecko",
    sourceUrl: `https://www.coingecko.com/en/coins/${coin.id}`,
  };
}

function getAggregateSourceTrust(news = [], market = null) {
  const trustedSources = [
    ...(market
      ? [
          {
            source: market.source,
            url: market.sourceUrl,
            description: "Exchange and market data source.",
            publishedAt: new Date().toISOString(),
          },
        ]
      : []),
    ...news,
  ];

  if (!trustedSources.length) {
    return {
      sourceTrustScore: 20,
      sourceTrustLabel: "Low",
      sourceReason: "No automated source was returned; manual review is needed.",
    };
  }

  const scored = trustedSources.map(calculateSourceTrust);
  const best = scored.sort((a, b) => b.sourceTrustScore - a.sourceTrustScore)[0];
  return best;
}

function getSourcesForComparison(news = [], market = null) {
  return [
    ...(market
      ? [
          {
            type: "market",
            title: `${market.name} market data`,
            label: `${market.name} 30-day move: ${market.changePct >= 0 ? "+" : ""}${market.changePct.toFixed(2)}%`,
            source: market.source,
            url: market.sourceUrl,
            publishedAt: new Date().toISOString(),
            description: `${market.source} shows current price and 30-day movement for ${market.name}.`,
          },
        ]
      : []),
    ...news,
  ];
}

async function enrichClaim(claim, category = "General") {
  const [newsResult, marketResult] = await Promise.allSettled([
    searchNewsForClaim(claim, category),
    fetchMarket(claim),
  ]);

  const newsPayload = newsResult.status === "fulfilled"
    ? newsResult.value
    : {
        articles: [],
        sourceSearch: {
          status: "no_strong_results",
          message: "No reliable sources found. Try a broader topic.",
          fallbackUsed: true,
          suggestion: "Try simpler keywords or change category",
        },
      };
  const news = Array.isArray(newsPayload) ? newsPayload : newsPayload.articles || [];
  const sourceSearch = Array.isArray(newsPayload)
    ? {
        status: news.length ? "results_found" : "no_strong_results",
        message: news.length ? "Sources found." : "No reliable sources found. Try a broader topic.",
        fallbackUsed: !news.length,
        suggestion: news.length ? "" : "Try simpler keywords or change category",
      }
    : newsPayload.sourceSearch;
  const market = marketResult.status === "fulfilled" ? marketResult.value : null;
  const proofScore = getProofScore(news, market);
  const bestProof = getBestProof(news, market);
  const sourceTrust = getAggregateSourceTrust(news, market);
  const multiSourceComparison = buildMultiSourceComparison(claim, getSourcesForComparison(news, market));

  return {
    ...claim,
    news,
    sourceSearch,
    fallback: claim.fallback || sourceSearch?.status === "no_strong_results",
    market,
    proofScore,
    proofStrength: getProofStrength(proofScore),
    bestProof,
    ...sourceTrust,
    multiSourceComparison,
    asset: {
      type: market ? "chart-card" : "headline-card",
      title: market
        ? `${market.name} market proof`
        : `${claim.topic} source proof`,
      subtitle: claim.visualAngle,
      sources: [
        ...(market ? [{ label: "CoinGecko", url: market.sourceUrl }] : []),
        ...news.slice(0, 2).map((item) => ({
          label: item.source || "News source",
          url: item.url,
        })),
      ],
    },
  };
}

function getPrimaryTopic(claims = [], script = "") {
  return compactText(claims[0]?.topic, script.split(/[,.]/)[0]?.slice(0, 80) || "General topic");
}

function getYouTubeSearchInput(claims = [], script = "", category = "General") {
  const topClaim = claims[0] || {};
  return uniqueStrings([
    topClaim.searchQuery,
    topClaim.topic,
    topClaim.claim,
    category === "Social Media Trends" ? "TikTok AI video trend viral videos" : "",
    script.split(/[,.]/)[0]?.slice(0, 140),
    category,
  ]).join(" ");
}

function getRiskNote(topic, category) {
  if (["Crypto", "Finance"].includes(category)) {
    return "Avoid financial guarantees. Use words like may, could, and according to sources, and include source context.";
  }
  if (category === "Health") {
    return "Avoid diagnosis or treatment promises. Encourage readers to consult qualified medical professionals.";
  }
  if (category === "Education") {
    return "Avoid guaranteed outcomes. Present evidence and learning benefits carefully.";
  }
  return "Keep claims tied to cited sources and avoid overstating what the evidence proves.";
}

function generateMarketingCopy(topic, proofData = {}, category = "General", youtubeData = []) {
  const proofReference = proofData.bestProof?.label || "Source comparison returned for review";
  const cautiousVerb = ["Crypto", "Finance", "Health"].includes(category) ? "could" : "can";
  const hasYouTubeTrend = youtubeData.length > 0;
  const youtubeReference = hasYouTubeTrend
    ? ` Based on trending YouTube content, creators are framing this around "${youtubeData[0].title}".`
    : "";

  return {
    hook: hasYouTubeTrend
      ? `Everyone on YouTube is talking about this: ${topic}`
      : `${topic}: what the latest sources are showing`,
    adCopy: `Recent source-backed signals suggest ${topic} ${cautiousVerb} be worth watching. ${BRAND_NAME} found supporting context from ${proofData.bestProof?.source || "available sources"} and summarized the proof so audiences can understand the story without hype.${youtubeReference}`,
    cta: "Review the proof before you act on the trend.",
    proofReference: hasYouTubeTrend
      ? `Based on trending YouTube content: ${youtubeData.map((video) => video.title).slice(0, 2).join(" | ")}`
      : proofReference,
    suggestedVisual: proofData.market
      ? "Use a graph card beside the strongest article source."
      : hasYouTubeTrend
        ? "Use a headline proof card beside a trending YouTube thumbnail reference."
        : "Use a headline proof card with source trust and comparison snippets.",
    riskNote: getRiskNote(topic, category),
  };
}

function detectTrend(topic, category, claims = [], youtubeData = []) {
  if (Array.isArray(youtubeData) && youtubeData.length) {
    return {
      trendStatus: "Rising",
      trendScore: Math.min(100, youtubeData.length * 20),
      searchVolumeLabel: youtubeData.length >= 4 ? "High" : "Medium",
      topRegions: [],
      evidence: youtubeData.map((video) => video.title),
    };
  }

  const allSources = claims.flatMap((claim) => claim.news || []);
  const now = Date.now();
  const recentSources = allSources.filter((source) => {
    const date = new Date(source.publishedAt);
    return !Number.isNaN(date.getTime()) && now - date.getTime() <= 7 * 24 * 60 * 60 * 1000;
  });
  const marketBoost = claims.some((claim) => Math.abs(claim.market?.changePct || 0) >= 8) ? 18 : 0;
  const score = Math.max(0, Math.min(100, recentSources.length * 14 + allSources.length * 5 + marketBoost));
  let trendStatus = "Unknown";

  if (score >= 70) trendStatus = "Rising";
  else if (score >= 35) trendStatus = "Stable";
  else if (allSources.length) trendStatus = "Declining";

  return {
    trendStatus,
    trendScore: score,
    searchVolumeLabel: score >= 70 ? "High" : score >= 35 ? "Medium" : allSources.length ? "Low" : "Unknown",
    topRegions: isOptionalApiKeyReady(process.env.SERPAPI_KEY) || isOptionalApiKeyReady(process.env.YOUTUBE_API_KEY) ? [] : [],
    evidence: [
      `${allSources.length} source${allSources.length === 1 ? "" : "s"} returned for ${topic}.`,
      `${recentSources.length} source${recentSources.length === 1 ? "" : "s"} appear recent.`,
      category === "Social Media Trends"
        ? "Social trend APIs are optional; fallback is inferred from source volume and recency."
        : "Trend status is inferred from source volume, recency, and available market movement.",
    ],
  };
}

function generateAudienceTargeting(topic, category) {
  const defaults = {
    Crypto: ["crypto beginners", "retail investors", "market watchers"],
    Finance: ["investors", "founders", "business news readers"],
    News: ["current affairs followers", "policy watchers", "news explainers"],
    Technology: ["tech professionals", "early adopters", "product builders"],
    Sports: ["fans", "fantasy sports players", "sports commentators"],
    Health: ["health-conscious adults", "caregivers", "wellness researchers"],
    Education: ["students", "parents", "teachers"],
    "Social Media Trends": ["creators", "brand managers", "social media teams"],
    General: ["curious viewers", "content creators", "research-driven audiences"],
  };
  const platformMap = {
    Crypto: ["X/Twitter", "YouTube", "Instagram"],
    Finance: ["LinkedIn", "YouTube", "X/Twitter"],
    News: ["YouTube", "X/Twitter", "Instagram"],
    Technology: ["LinkedIn", "YouTube", "X/Twitter"],
    Sports: ["TikTok", "Instagram", "YouTube"],
    Health: ["YouTube", "Instagram", "Facebook"],
    Education: ["YouTube", "LinkedIn", "Instagram"],
    "Social Media Trends": ["TikTok", "Instagram", "YouTube"],
    General: ["YouTube", "Instagram", "TikTok"],
  };

  return {
    primaryAudience: (defaults[category] || defaults.General).join(", "),
    ageRange: category === "Finance" || category === "Health" ? "25-54" : "18-35",
    interests: [topic, category, "source-backed explainers", "market/news updates"],
    platforms: platformMap[category] || platformMap.General,
    tone: ["Crypto", "Social Media Trends", "Sports"].includes(category)
      ? "Fast, clear, and energetic without hype."
      : "Clear, credible, and evidence-led.",
    reason: `The selected category and claim topic suggest audiences who want quick context with visible proof.`,
  };
}

function normalizeMarketingCopy(marketingCopy = {}, topic = "General") {
  return {
    hook: compactText(marketingCopy.hook, "No hook generated yet"),
    adCopy: compactText(marketingCopy.adCopy, "Try a broader topic to generate marketing copy"),
    cta: compactText(marketingCopy.cta, "Explore more"),
    proofReference: compactText(marketingCopy.proofReference, `Source-backed context for ${topic}`),
    suggestedVisual: compactText(marketingCopy.suggestedVisual, "Use a proof card, article image, or graph image."),
    riskNote: compactText(marketingCopy.riskNote, "Review source claims before publishing."),
  };
}

function normalizeAudienceTargeting(audience = {}) {
  const primaryAudience = Array.isArray(audience.primaryAudience)
    ? audience.primaryAudience.join(", ")
    : compactText(audience.primaryAudience, "General audience");

  return {
    primaryAudience,
    ageRange: compactText(audience.ageRange, "General audience"),
    platforms: Array.isArray(audience.platforms) && audience.platforms.length
      ? audience.platforms
      : ["Instagram", "YouTube"],
    interests: Array.isArray(audience.interests) && audience.interests.length
      ? audience.interests
      : ["General interest"],
    tone: compactText(audience.tone, "Clear and helpful."),
    reason: compactText(audience.reason, "Audience generated from the selected topic and category."),
  };
}

function normalizeShortFormScripts(scripts = {}, topic = "General") {
  const fallback = {
    hook: `${topic}: quick proof-backed update`,
    scriptLines: [
      `${topic} is worth reviewing.`,
      "Check the available sources before sharing.",
      "Use the proof pack for context.",
    ],
    visualSuggestions: "Use a proof card or article image.",
    cta: "Explore more",
  };

  return {
    tiktok: { ...fallback, ...(scripts.tiktok || {}) },
    instagramReel: { ...fallback, ...(scripts.instagramReel || {}) },
    youtubeShort: { ...fallback, ...(scripts.youtubeShort || {}) },
  };
}

function generateContentAngles(topic, category, youtubeData = []) {
  const angles = [
    {
      angleName: "Breaking News Angle",
      description: `Lead with what changed around ${topic}, then show the source comparison.`,
      sampleHook: `${topic} is back in the headlines. Here is what the sources actually say.`,
      bestPlatform: "YouTube Short",
    },
    {
      angleName: "Data-Driven Angle",
      description: "Use the strongest data point first, then explain the context carefully.",
      sampleHook: `The data behind ${topic} tells a more useful story than the headline.`,
      bestPlatform: category === "Finance" ? "LinkedIn" : "Instagram Reel",
    },
    {
      angleName: "Beginner Education Angle",
      description: "Explain the claim in plain language and anchor each point to proof.",
      sampleHook: `If you are new to ${topic}, start with these verified signals.`,
      bestPlatform: "TikTok",
    },
    {
      angleName: "Trust/Proof Angle",
      description: "Make source credibility the main differentiator.",
      sampleHook: `Before sharing a claim about ${topic}, check the proof quality.`,
      bestPlatform: "YouTube",
    },
    {
      angleName: "Careful Opportunity Angle",
      description: "Frame the trend as something to watch, not a promised outcome.",
      sampleHook: `${topic} may be moving, but the smart question is why.`,
      bestPlatform: "X/Twitter",
    },
  ];

  if (youtubeData.length) {
    angles.unshift({
      angleName: "Trending YouTube Angle",
      description: `Based on trending YouTube content, connect ${topic} to the creator conversations already getting attention.`,
      sampleHook: `Everyone on YouTube is talking about ${topic}. Here is the proof behind the trend.`,
      bestPlatform: "YouTube Short",
    });
  }

  return angles.slice(0, 5);
}

function generateShortFormScripts(topic, category, proofData = {}, youtubeData = []) {
  const proofMention = proofData.bestProof?.source
    ? `Source check: ${proofData.bestProof.source} supports the main context.`
    : "Source check: review the comparison before publishing.";
  const youtubeMention = youtubeData.length
    ? `Based on trending YouTube content: "${youtubeData[0].title}".`
    : "";

  const baseLines = [
    `${topic} is getting attention in ${category.toLowerCase()}.`,
    youtubeMention,
    proofData.market ? `The 30-day market move is ${proofData.market.changePct >= 0 ? "up" : "down"} ${Math.abs(proofData.market.changePct).toFixed(2)}%.` : "Recent sources add context to the claim.",
    proofMention,
    "The key is to watch the evidence, not the hype.",
  ].filter(Boolean);

  return {
    tiktok: {
      hook: youtubeData.length
        ? `Everyone on YouTube is talking about this ${category.toLowerCase()} trend`
        : `${topic} is trending. Here is the proof check.`,
      scriptLines: baseLines,
      visualSuggestions: "Fast headline cuts, source trust badge, proof card close-up.",
      cta: "Follow for source-backed trend checks.",
    },
    instagramReel: {
      hook: `What sources say about ${topic}`,
      scriptLines: baseLines.slice(0, 3),
      visualSuggestions: "Clean source comparison cards and one chart or article image.",
      cta: "Save this before you share the claim.",
    },
    youtubeShort: {
      hook: youtubeData.length ? `${topic}: YouTube trend versus proof` : `${topic}: claim versus proof`,
      scriptLines: [...baseLines, "Full context matters before making a decision."],
      visualSuggestions: "Open with the claim, then reveal source comparison and best proof.",
      cta: "Check the sources linked in the proof pack.",
    },
  };
}

function getHashtags(topic, category, platform = "general") {
  const cleanedTopic = compactText(topic, category)
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .join("");
  const base = [`#${cleanedTopic || "ProofyAI"}`, `#${category.replace(/\s+/g, "")}`, "#ProofBacked"];
  const extras = {
    instagram: ["#CreatorTools", "#MarketingIntelligence"],
    twitter: ["#Data", "#Sources"],
    linkedin: ["#MarketIntelligence", "#ContentStrategy"],
    facebook: ["#DigitalTrends", "#SourceCheck"],
  };

  return [...base, ...(extras[platform] || [])].slice(0, 6);
}

function getProofMention(proofData = {}) {
  if (proofData.bestProof?.source && proofData.bestProof?.label) {
    return `Proof reference: ${proofData.bestProof.label} via ${proofData.bestProof.source}.`;
  }

  return "Proof reference: use the strongest source comparison from the research pack.";
}

function generateMultiPlatformPosts(topic, category, proofData = {}) {
  const proofMention = getProofMention(proofData);
  const visualIdea = proofData.market
    ? "Use the graph image first, then pair it with an article proof card."
    : "Use the article proof image with the source trust score visible.";
  const cta = ["Crypto", "Finance", "Health"].includes(category)
    ? "Review the full source-backed breakdown before making decisions."
    : "Explore the full source-backed breakdown.";
  const twitterPost = `${topic}: latest ${category.toLowerCase()} signals are worth checking. ${proofData.bestProof?.source ? `Source: ${proofData.bestProof.source}. ` : ""}${cta}`;

  return {
    instagram: {
      hook: `${topic} is getting attention`,
      caption: `The latest source-backed signals around ${topic} show why this ${category.toLowerCase()} story is worth watching. ${proofMention}`,
      hashtags: getHashtags(topic, category, "instagram"),
      cta,
      suggestedVisual: visualIdea,
    },
    twitter: {
      post: truncateText(twitterPost, 275),
      hashtags: getHashtags(topic, category, "twitter").slice(0, 4),
      cta,
    },
    linkedin: {
      intro: `${topic} is becoming an important ${category.toLowerCase()} conversation.`,
      body: `The useful angle is not hype; it is evidence. ${BRAND_NAME} found source-backed context that helps explain what changed, why it matters, and where viewers should be careful.`,
      proofMention,
      cta: "Use the proof pack to guide a more credible discussion.",
      hashtags: getHashtags(topic, category, "linkedin"),
    },
    facebook: {
      caption: `Here is a simple breakdown of ${topic}: what changed, what sources support it, and what to watch next. ${proofMention}`,
      cta,
      hashtags: getHashtags(topic, category, "facebook"),
      suggestedVisual: visualIdea,
    },
  };
}

function generateCampaignBuilder(topic, category, proofData = {}, audienceTargeting = {}) {
  const targetAudience = audienceTargeting.primaryAudience || "General audience";
  const keyProofSource = proofData.bestProof?.url
    ? `${proofData.bestProof.source}: ${proofData.bestProof.label} (${proofData.bestProof.url})`
    : `Use the strongest source comparison returned by ${BRAND_NAME}.`;
  const visualRecommendation = proofData.market
    ? "Start with the graph image for the data signal, then follow with the article proof card for context."
    : "Lead with the article proof image and include the source trust score in the creative.";

  return {
    campaignTitle: `${topic} ${category} Momentum Campaign`,
    campaignObjective: `Build awareness using proof-backed ${category.toLowerCase()} evidence and careful source context.`,
    adCopy: `Recent source-backed context around ${topic} suggests this topic is worth watching. The campaign should focus on what the sources confirm, what still needs review, and why the evidence matters to the audience.`,
    visualRecommendation,
    caption: `${topic} is back in focus. Here is what the latest proof-backed data and sources show.`,
    hashtags: getHashtags(topic, category, "linkedin"),
    cta: ["Crypto", "Finance", "Health"].includes(category)
      ? "Explore the breakdown and review the sources carefully."
      : "Explore the full breakdown.",
    targetAudience,
    postingStrategy: "Post the strongest proof visual first, follow with a source comparison carousel, then publish a short-form explainer using the campaign CTA.",
    bestPlatforms: audienceTargeting.platforms || ["Instagram", "LinkedIn", "Twitter/X"],
    keyProofSource,
    contentScheduleSuggestion: "Day 1: graph or proof card. Day 2: source comparison post. Day 3: short-form script. Day 5: recap with CTA.",
  };
}

function normalizeViralHooks(hooks = [], topic = "Topic", category = "General", proofData = {}) {
  const fallback = getFallbackViralHooks(topic, category, proofData);
  const normalized = Array.isArray(hooks)
    ? hooks
        .map((hook) => ({
          hook: compactText(hook.hook),
          angle: compactText(hook.angle),
          platform: compactText(hook.platform),
          reason: compactText(hook.reason),
        }))
        .filter((hook) => hook.hook)
    : [];

  return (normalized.length ? normalized : fallback).slice(0, 6);
}

function getFallbackViralHooks(topic = "this trend", category = "General", proofData = {}) {
  const subject = compactText(topic, "this trend");
  const proofPhrase = proofData.bestProof?.source
    ? `the ${proofData.bestProof.source} context`
    : "the data";
  const carefulMove = category === "Crypto" ? `${subject} move` : `${subject} trend`;

  const hooks = [
    {
      hook: category === "Crypto"
        ? `This ${carefulMove} is getting attention for a reason.`
        : "This trend is getting attention for a reason.",
      angle: "Curiosity",
      platform: "Instagram Reels",
      reason: "Creates curiosity without overstating the claim.",
    },
    {
      hook: category === "Crypto" || category === "Finance"
        ? `No one is talking about this market signal-but they should.`
        : `No one is talking about this ${category.toLowerCase()} signal-but they should.`,
      angle: "FOMO",
      platform: "Twitter/X",
      reason: "Creates urgency while pointing viewers toward evidence.",
    },
    {
      hook: `Before you ignore ${subject}, check ${proofPhrase}.`,
      angle: "Data-backed",
      platform: "LinkedIn",
      reason: "Focuses attention on proof and source context.",
    },
    {
      hook: `This data might change how you look at ${subject}.`,
      angle: "Beginner-friendly",
      platform: "TikTok",
      reason: "Promises a simple perspective shift for broad audiences.",
    },
    {
      hook: `Here is the proof behind ${subject}'s latest attention.`,
      angle: "Breaking news",
      platform: "YouTube Shorts",
      reason: "Connects the hook to current proof without fake certainty.",
    },
    {
      hook: `Is everyone reading ${subject} the wrong way?`,
      angle: "Controversial/question style",
      platform: "Instagram Reels",
      reason: "Uses a question to invite discussion without making a false claim.",
    },
  ];

  if (category === "Health") {
    hooks[1] = {
      hook: `This health topic deserves a closer look at the evidence.`,
      angle: "FOMO",
      platform: "Facebook",
      reason: "Encourages review without medical guarantees.",
    };
    hooks[2] = {
      hook: `Before you share this health claim, check the source context.`,
      angle: "Data-backed",
      platform: "LinkedIn",
      reason: "Keeps the hook careful and evidence-led.",
    };
  }

  return hooks;
}

function generateViralHooks(script, category = "General", proofData = {}) {
  const topic = compactText(proofData.topic, getCoreTopicText({ claim: script, topic: script }));
  const hooks = getFallbackViralHooks(topic, category, proofData);

  return normalizeViralHooks(hooks, topic, category, proofData);
}

function normalizeDashboardStats(stats = {}) {
  return {
    totalSearches: Number(stats.totalSearches) || 1,
    sourcesFetched: Number(stats.sourcesFetched) || 0,
    imagesGenerated: Number(stats.imagesGenerated) || 0,
    mostSearchedTopic: compactText(stats.mostSearchedTopic, "General"),
    strongestProofScore: Number(stats.strongestProofScore) || 0,
    mostUsedCategory: compactText(stats.mostUsedCategory, "General"),
    totalArticleImagesGenerated: Number(stats.totalArticleImagesGenerated) || 0,
    totalGraphImagesGenerated: Number(stats.totalGraphImagesGenerated) || 0,
    totalProofCardsGenerated: Number(stats.totalProofCardsGenerated) || 0,
  };
}

function normalizeMultiPlatformPosts(posts = {}, topic = "Topic", category = "General", proofData = {}) {
  const fallback = generateMultiPlatformPosts(topic, category, proofData);
  const normalized = {
    instagram: {
      hook: compactText(posts.instagram?.hook, fallback.instagram.hook),
      caption: compactText(posts.instagram?.caption, fallback.instagram.caption),
      hashtags: Array.isArray(posts.instagram?.hashtags) && posts.instagram.hashtags.length
        ? posts.instagram.hashtags
        : fallback.instagram.hashtags,
      cta: compactText(posts.instagram?.cta, fallback.instagram.cta),
      suggestedVisual: compactText(posts.instagram?.suggestedVisual, fallback.instagram.suggestedVisual),
    },
    twitter: {
      post: compactText(posts.twitter?.post, fallback.twitter.post),
      hashtags: Array.isArray(posts.twitter?.hashtags) && posts.twitter.hashtags.length
        ? posts.twitter.hashtags
        : fallback.twitter.hashtags,
      cta: compactText(posts.twitter?.cta, fallback.twitter.cta),
    },
    linkedin: {
      intro: compactText(posts.linkedin?.intro, fallback.linkedin.intro),
      body: compactText(posts.linkedin?.body, fallback.linkedin.body),
      proofMention: compactText(posts.linkedin?.proofMention, fallback.linkedin.proofMention),
      cta: compactText(posts.linkedin?.cta, fallback.linkedin.cta),
      hashtags: Array.isArray(posts.linkedin?.hashtags) && posts.linkedin.hashtags.length
        ? posts.linkedin.hashtags
        : fallback.linkedin.hashtags,
    },
    facebook: {
      caption: compactText(posts.facebook?.caption, fallback.facebook.caption),
      cta: compactText(posts.facebook?.cta, fallback.facebook.cta),
      hashtags: Array.isArray(posts.facebook?.hashtags) && posts.facebook.hashtags.length
        ? posts.facebook.hashtags
        : fallback.facebook.hashtags,
      suggestedVisual: compactText(posts.facebook?.suggestedVisual, fallback.facebook.suggestedVisual),
    },
  };

  return normalized;
}

function normalizeCampaignBuilder(campaign = {}, topic = "Topic", category = "General", proofData = {}, audienceTargeting = {}) {
  const fallback = generateCampaignBuilder(topic, category, proofData, audienceTargeting);

  return {
    campaignTitle: compactText(campaign.campaignTitle, fallback.campaignTitle),
    campaignObjective: compactText(campaign.campaignObjective, fallback.campaignObjective),
    adCopy: compactText(campaign.adCopy, fallback.adCopy),
    visualRecommendation: compactText(campaign.visualRecommendation, fallback.visualRecommendation),
    caption: compactText(campaign.caption, fallback.caption),
    hashtags: Array.isArray(campaign.hashtags) && campaign.hashtags.length ? campaign.hashtags : fallback.hashtags,
    cta: compactText(campaign.cta, fallback.cta),
    targetAudience: compactText(campaign.targetAudience, fallback.targetAudience),
    postingStrategy: compactText(campaign.postingStrategy, fallback.postingStrategy),
    bestPlatforms: Array.isArray(campaign.bestPlatforms) && campaign.bestPlatforms.length
      ? campaign.bestPlatforms
      : fallback.bestPlatforms,
    keyProofSource: compactText(campaign.keyProofSource, fallback.keyProofSource),
    contentScheduleSuggestion: compactText(campaign.contentScheduleSuggestion, fallback.contentScheduleSuggestion),
  };
}

function updateAnalytics(data) {
  const claims = data.claims || [];
  const sourcesFetched =
    claims.reduce((total, claim) => total + (claim.news?.length || 0) + (claim.market ? 1 : 0), 0) +
    (data.youtubeData?.length || 0);
  const strongestProofScore = Math.max(0, ...claims.map((claim) => claim.proofScore || 0));

  analyticsStore.totalSearches += 1;
  analyticsStore.sourcesFetched += sourcesFetched;
  analyticsStore.strongestProofScore = Math.max(analyticsStore.strongestProofScore, strongestProofScore);
  analyticsStore.categoryCounts[data.category] = (analyticsStore.categoryCounts[data.category] || 0) + 1;
  claims.forEach((claim) => {
    const topic = claim.topic || "General";
    analyticsStore.topicCounts[topic] = (analyticsStore.topicCounts[topic] || 0) + 1;
  });

  const mostSearchedTopic =
    Object.entries(analyticsStore.topicCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "General";
  const mostUsedCategory =
    Object.entries(analyticsStore.categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "General";

  return {
    totalSearches: analyticsStore.totalSearches,
    sourcesFetched: analyticsStore.sourcesFetched,
    imagesGenerated: analyticsStore.imagesGenerated,
    mostSearchedTopic,
    strongestProofScore: analyticsStore.strongestProofScore,
    mostUsedCategory,
    totalArticleImagesGenerated: analyticsStore.articleImagesGenerated,
    totalGraphImagesGenerated: analyticsStore.graphImagesGenerated,
    totalProofCardsGenerated: analyticsStore.proofCardsGenerated,
  };
}

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "Backend connected",
  });
});

app.post("/api/graph-image", async (req, res) => {
  try {
    const buffer = await renderGraphPngBuffer(req.body);
    analyticsStore.imagesGenerated += 1;
    analyticsStore.graphImagesGenerated += 1;

    res.json({
      success: true,
      imageUrl: bufferDataUrl("image/png", buffer),
    });
  } catch (error) {
    console.error("Graph PNG error:", error);
    res.status(400).json({
      success: false,
      error: error.message || "Could not generate graph PNG.",
    });
  }
});

app.post("/api/graph-gif", async (req, res) => {
  try {
    const buffer = await renderGraphGifBuffer(req.body);
    analyticsStore.imagesGenerated += 1;
    analyticsStore.graphImagesGenerated += 1;

    res.json({
      success: true,
      gifUrl: bufferDataUrl("image/gif", buffer),
    });
  } catch (error) {
    console.error("Graph GIF error:", error);
    res.status(400).json({
      success: false,
      error: error.message || "Could not generate GIF.",
    });
  }
});

app.post("/api/graph-video", async (req, res) => {
  try {
    const buffer = await renderGraphMp4Buffer(req.body);

    res.json({
      success: true,
      videoUrl: bufferDataUrl("video/mp4", buffer),
    });
  } catch (error) {
    console.error("Graph MP4 error:", error);
    const isFfmpegError = /ffmpeg/i.test(error.message || "");
    res.status(isFfmpegError ? 503 : 400).json({
      success: false,
      error: error.message || "Could not generate MP4 video.",
    });
  }
});

app.post("/api/article-image", async (req, res) => {
  const article = req.body?.article || req.body;

  if (!article?.url) {
    return res.status(400).json({
      success: false,
      error: "Article URL is required.",
    });
  }

  const result = await buildArticleImageResponse(article);
  res.status(result.status).json(result.body);
});

app.post("/api/article-proof-image", async (req, res) => {
  const article = req.body?.article || req.body;

  if (!article?.url) {
    return res.status(400).json({
      success: false,
      error: "Article URL is required.",
    });
  }

  const result = await buildArticleImageResponse(article);
  res.status(result.status).json(result.body);
});

app.post("/api/script", async (req, res) => {
  const { script } = req.body;
  const category = normalizeCategory(req.body?.category);

  if (!script || !script.trim()) {
    return res.status(400).json({ error: "Please paste a script first." });
  }

  try {
    let analysis;
    const optimizedQuery = await improveSearchQuery(script.trim(), category);
    const searchInput = optimizedQuery.improvedQuery;

    if (isApiKeyReady()) {
      try {
        analysis = await extractClaims(searchInput, category);
      } catch (error) {
        console.log(`Gemini analysis failed, using fallback extraction: ${error.message}`);
        analysis = createFallbackAnalysis(searchInput, category);
      }
    } else {
      analysis = createFallbackAnalysis(searchInput, category);
    }

    const claims =
      analysis.claims.length > 0
        ? analysis.claims
        : createFallbackAnalysis(searchInput, category).claims;
    const searchReadyClaims = claims.map((claim) => ({
      ...claim,
      searchQuery: uniqueStrings([optimizedQuery.improvedQuery, claim.searchQuery]).join(" "),
    }));

    const enrichedClaims = await Promise.all(searchReadyClaims.map((claim) => enrichClaim(claim, category)));
    const sortedClaims = enrichedClaims.sort((a, b) => b.proofScore - a.proofScore);
    const topic = getPrimaryTopic(sortedClaims, script.trim());
    const youtubeSearchInput = getYouTubeSearchInput(sortedClaims, script.trim(), category);
    const youtubeData = await fetchYouTubeData(youtubeSearchInput, category);
    const topClaim = sortedClaims[0] || {};
    const marketingCopy = normalizeMarketingCopy(generateMarketingCopy(topic, topClaim, category, youtubeData), topic);
    const trendDetection = detectTrend(topic, category, sortedClaims, youtubeData);
    const audienceTargeting = normalizeAudienceTargeting(generateAudienceTargeting(topic, category));
    const contentAngles = generateContentAngles(topic, category, youtubeData);
    const shortFormScripts = normalizeShortFormScripts(generateShortFormScripts(topic, category, topClaim, youtubeData), topic);
    const viralHooks = generateViralHooks(script.trim(), category, topClaim);
    const multiPlatformPosts = normalizeMultiPlatformPosts(
      generateMultiPlatformPosts(topic, category, topClaim),
      topic,
      category,
      topClaim
    );
    const campaignBuilder = normalizeCampaignBuilder(
      generateCampaignBuilder(topic, category, topClaim, audienceTargeting),
      topic,
      category,
      topClaim,
      audienceTargeting
    );
    const dashboardStats = normalizeDashboardStats(updateAnalytics({
      category,
      claims: sortedClaims,
      youtubeData,
    }));

    const responseBody = {
      message: "success",
      summary: analysis.summary,
      category,
      optimizedQuery,
      claims: sortedClaims,
      youtubeData,
      marketing: {
        marketingCopy,
        audienceTargeting,
        contentAngles,
        shortFormScripts,
        multiPlatformPosts,
        campaignBuilder,
        viralHooks,
      },
      viralHooks,
      trendDetection,
      dashboardStats,
      downloadPack: {
        images: sortedClaims.length,
        articleImages: sortedClaims.filter((claim) => claim.news?.length).length,
        graphImages: sortedClaims.filter((claim) => claim.market).length,
        proofCards: sortedClaims.length,
        captions: sortedClaims.map((claim) => ({
          claim: claim.claim,
          caption: claim.editorCaption,
          bestProof: claim.bestProof,
        })),
      },
      generatedAt: new Date().toISOString(),
    };

    console.log("Final response:", JSON.stringify(responseBody, null, 2));
    res.json(responseBody);
  } catch (error) {
    console.error("Proof engine failed:", error.status, error.message);
    res.status(error.status || 500).json({
      error: error.message || "AI request failed",
    });
  }
});

app.get("/api/test-youtube", async (req, res) => {
  const query = "ASMR food videos trending";

  try {
    if (!isYouTubeApiKeyReady()) {
      return res.status(500).json({
        success: false,
        error: "YOUTUBE_API_KEY is missing or still set to a placeholder.",
        details: "Add YOUTUBE_API_KEY to backend/.env and restart the backend.",
      });
    }

    console.log("YouTube API Key exists:", !!process.env.YOUTUBE_API_KEY);
    console.log("YouTube Query:", query);
    const items = await fetchYouTubeSearch(query);
    console.log("YouTube Results:", items.length);

    res.json({
      success: true,
      query,
      count: items.length,
      items,
    });
  } catch (error) {
    console.error("YouTube API error:", error.message);
    res.status(error.status || 500).json({
      success: false,
      error: error.message,
      details: error.youtubeError || null,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
