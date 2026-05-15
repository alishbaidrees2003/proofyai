import { useMemo, useState } from "react";

const API_BASE_URL = "http://localhost:5000";
const sampleScripts = {
  Crypto:
    "Bitcoin is rising fast due to increased institutional investment and ETF approvals. Experts believe it may cross $100,000 soon.",
  Finance:
    "Global stock markets reacted strongly after inflation data showed signs of cooling, increasing investor confidence.",
  News:
    "A major international summit ended with new agreements on climate funding and economic cooperation.",
  Technology:
    "AI chip demand is increasing as companies invest heavily in data centers and automation tools.",
  Sports:
    "The national cricket team gained momentum after a strong performance in the latest tournament.",
  Health:
    "New research suggests that early lifestyle changes can reduce the risk of long-term health issues.",
  Education:
    "Universities are adopting AI-based learning tools to improve student performance and personalize education.",
  "Social Media Trends":
    "A new TikTok trend is gaining millions of views as creators use AI tools to transform everyday videos.",
  General:
    "Consumer behavior is changing as people rely more on digital platforms for information, shopping, and entertainment.",
};
const CATEGORIES = [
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
const BRAND_NAME = "Proofy.AI";
const BRAND_SLOGAN = "Turn Claims Into Proof.";
const BRAND_BADGE = "AI-powered proof engine";
const LOCAL_ANALYTICS_KEY = "proofy-ai-dashboard-stats";

const defaultDashboardStats = {
  totalSearches: 1,
  sourcesFetched: 0,
  imagesGenerated: 0,
  mostSearchedTopic: "General",
  strongestProofScore: 0,
  mostUsedCategory: "General",
  totalArticleImagesGenerated: 0,
  totalGraphImagesGenerated: 0,
  totalProofCardsGenerated: 0,
};

function formatMoney(value) {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value > 100 ? 0 : 2,
  }).format(value);
}

function formatPercent(value) {
  if (typeof value !== "number" || Number.isNaN(value)) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatDate(value) {
  if (!value) return "Recent";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function readLocalDashboardStats() {
  try {
    return {
      ...defaultDashboardStats,
      ...JSON.parse(localStorage.getItem(LOCAL_ANALYTICS_KEY) || "{}"),
    };
  } catch {
    return defaultDashboardStats;
  }
}

function saveLocalDashboardStats(stats) {
  localStorage.setItem(LOCAL_ANALYTICS_KEY, JSON.stringify(stats));
}

async function copyText(text) {
  if (!text || !navigator.clipboard) return false;

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function scriptBlock(data = {}) {
  return [
    data.hook,
    ...(data.scriptLines || []),
    data.visualSuggestions ? `Visual: ${data.visualSuggestions}` : "",
    data.cta ? `CTA: ${data.cta}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function arrayText(value) {
  if (Array.isArray(value)) return value.join(" ");
  return value || "";
}

function normalizeDashboardStats(stats = {}) {
  return {
    totalSearches: Number(stats.totalSearches) || 1,
    sourcesFetched: Number(stats.sourcesFetched) || 0,
    imagesGenerated: Number(stats.imagesGenerated) || 0,
    mostSearchedTopic: stats.mostSearchedTopic || "General",
    strongestProofScore: Number(stats.strongestProofScore) || 0,
    mostUsedCategory: stats.mostUsedCategory || "General",
    totalArticleImagesGenerated: Number(stats.totalArticleImagesGenerated) || 0,
    totalGraphImagesGenerated: Number(stats.totalGraphImagesGenerated) || 0,
    totalProofCardsGenerated: Number(stats.totalProofCardsGenerated) || 0,
  };
}

function fallbackMultiPlatformPosts(topic = "your topic", selectedCategory = "General") {
  const hashtags = [`#${selectedCategory.replace(/\s+/g, "")}`, "#ProofBacked", "#ProofyAI"];

  return {
    instagram: {
      hook: `${topic} is getting attention`,
      caption: `Here is the source-backed context behind ${topic}.`,
      hashtags,
      cta: "Review the full breakdown.",
      suggestedVisual: "Use a proof card or article source image.",
    },
    twitter: {
      post: `${topic}: source-backed context is ready to review.`,
      hashtags,
      cta: "Read the proof pack.",
    },
    linkedin: {
      intro: `${topic} deserves a closer look.`,
      body: `The useful angle is evidence: what sources confirm, what needs review, and what the audience should understand.`,
      proofMention: "Use the strongest source from the proof pack.",
      cta: "Review the full breakdown.",
      hashtags,
    },
    facebook: {
      caption: `A simple source-backed breakdown of ${topic}.`,
      cta: "Explore the full breakdown.",
      hashtags,
      suggestedVisual: "Use a proof card or graph image.",
    },
  };
}

function normalizeMultiPlatformPosts(posts = {}, topic, selectedCategory) {
  const fallback = fallbackMultiPlatformPosts(topic, selectedCategory);

  return {
    instagram: { ...fallback.instagram, ...(posts.instagram || {}) },
    twitter: { ...fallback.twitter, ...(posts.twitter || {}) },
    linkedin: { ...fallback.linkedin, ...(posts.linkedin || {}) },
    facebook: { ...fallback.facebook, ...(posts.facebook || {}) },
  };
}

function fallbackCampaignBuilder(topic = "your topic", selectedCategory = "General") {
  return {
    campaignTitle: `${topic} ${selectedCategory} Campaign`,
    campaignObjective: `Build awareness with source-backed ${selectedCategory.toLowerCase()} context.`,
    adCopy: `Use proof-backed context to explain why ${topic} matters and what viewers should review next.`,
    visualRecommendation: `Use a proof card, article image, or graph image from ${BRAND_NAME}.`,
    caption: `${topic} is worth reviewing with sources in view.`,
    hashtags: [`#${selectedCategory.replace(/\s+/g, "")}`, "#ProofBacked", "#ProofyAI"],
    cta: "Explore the full breakdown.",
    targetAudience: "Source-aware viewers and content creators",
    postingStrategy: "Post the strongest proof visual first, then a source comparison, then a short-form explainer.",
    bestPlatforms: ["Instagram", "LinkedIn", "Twitter/X"],
    keyProofSource: "Use the strongest proof source from the research pack.",
    contentScheduleSuggestion: "Day 1: proof visual. Day 2: source comparison. Day 3: short-form explainer.",
  };
}

function normalizeCampaignBuilder(campaign = {}, topic, selectedCategory) {
  return {
    ...fallbackCampaignBuilder(topic, selectedCategory),
    ...campaign,
  };
}

function normalizeOptimizedQuery(query = {}, selectedCategory) {
  return {
    originalInput: query.originalInput || "",
    improvedQuery: query.improvedQuery || "",
    searchKeywords: Array.isArray(query.searchKeywords) && query.searchKeywords.length
      ? query.searchKeywords
      : [],
    categoryContext: query.categoryContext || selectedCategory || "General",
    reason: query.reason || "",
  };
}

function normalizeViralHooks(hooks = []) {
  return Array.isArray(hooks)
    ? hooks
        .map((hook) => ({
          hook: hook.hook || "",
          angle: hook.angle || "Hook",
          platform: hook.platform || "Social media",
          reason: hook.reason || "Designed for short-form attention.",
        }))
        .filter((hook) => hook.hook)
    : [];
}

function normalizeResearchPack(data = {}, selectedCategory = "General") {
  const claims = Array.isArray(data.claims) ? data.claims : [];
  const topic = claims[0]?.topic || data.summary || selectedCategory;
  const marketing = data.marketing || {};
  const viralHooks = normalizeViralHooks(data.viralHooks || marketing.viralHooks);

  return {
    ...data,
    message: data.message || "success",
    category: data.category || selectedCategory || "General",
    claims,
    optimizedQuery: normalizeOptimizedQuery(data.optimizedQuery, data.category || selectedCategory),
    viralHooks,
    youtubeData: Array.isArray(data.youtubeData) ? data.youtubeData : [],
    marketing: {
      marketingCopy: {
        hook: marketing.marketingCopy?.hook || "No hook generated yet",
        adCopy: marketing.marketingCopy?.adCopy || "Try a broader topic to generate marketing copy",
        cta: marketing.marketingCopy?.cta || "Explore more",
        proofReference: marketing.marketingCopy?.proofReference || `Source-backed context for ${topic}`,
        suggestedVisual: marketing.marketingCopy?.suggestedVisual || "Use a proof card, article image, or graph image.",
        riskNote: marketing.marketingCopy?.riskNote || "Review source claims before publishing.",
      },
      audienceTargeting: {
        primaryAudience: Array.isArray(marketing.audienceTargeting?.primaryAudience)
          ? marketing.audienceTargeting.primaryAudience.join(", ")
          : marketing.audienceTargeting?.primaryAudience || "General audience",
        ageRange: marketing.audienceTargeting?.ageRange || "General audience",
        platforms: Array.isArray(marketing.audienceTargeting?.platforms) && marketing.audienceTargeting.platforms.length
          ? marketing.audienceTargeting.platforms
          : ["Instagram", "YouTube"],
        interests: Array.isArray(marketing.audienceTargeting?.interests) && marketing.audienceTargeting.interests.length
          ? marketing.audienceTargeting.interests
          : ["General interest"],
        tone: marketing.audienceTargeting?.tone || "Clear and helpful.",
        reason: marketing.audienceTargeting?.reason || "Audience generated from the selected topic and category.",
      },
      contentAngles: Array.isArray(marketing.contentAngles) ? marketing.contentAngles : [],
      shortFormScripts: marketing.shortFormScripts || {},
      multiPlatformPosts: normalizeMultiPlatformPosts(marketing.multiPlatformPosts, topic, data.category || selectedCategory),
      campaignBuilder: normalizeCampaignBuilder(marketing.campaignBuilder, topic, data.category || selectedCategory),
      viralHooks,
    },
    dashboardStats: normalizeDashboardStats(data.dashboardStats),
  };
}

function useCopyFeedback() {
  const [copiedKey, setCopiedKey] = useState("");

  const copyWithFeedback = async (key, text) => {
    const copied = await copyText(text);
    if (!copied) return;

    setCopiedKey(key);
    setTimeout(() => setCopiedKey((current) => (current === key ? "" : current)), 1600);
  };

  return { copiedKey, copyWithFeedback };
}

function CopyButton({ copyKey, text, copiedKey, onCopy }) {
  return (
    <button type="button" className="mini-button" onClick={() => onCopy(copyKey, text)}>
      {copiedKey === copyKey ? "Copied!" : "Copy"}
    </button>
  );
}

function getChartPoints(points = [], width = 280, height = 96) {
  if (!points.length) return "";

  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  return points
    .map((point, index) => {
      const x = (index / Math.max(points.length - 1, 1)) * width;
      const y = height - ((point.price - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text || "").split(" ");
  const lines = [];
  let line = "";

  words.forEach((word) => {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  });

  if (line) lines.push(line);

  lines.slice(0, maxLines).forEach((lineText, index) => {
    const finalText =
      index === maxLines - 1 && lines.length > maxLines
        ? `${lineText.replace(/\.*$/, "")}...`
        : lineText;
    ctx.fillText(finalText, x, y + index * lineHeight);
  });
}

function downloadCanvas(canvas, filename) {
  const link = document.createElement("a");
  link.download = filename;

  if (!canvas.toBlob) {
    link.href = canvas.toDataURL("image/png");
    link.click();
    return;
  }

  canvas.toBlob((blob) => {
    if (!blob) {
      link.href = canvas.toDataURL("image/png");
      link.click();
      return;
    }

    const url = URL.createObjectURL(blob);
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}

function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  link.click();
}

function downloadClaimCard(claim) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;

  const ctx = canvas.getContext("2d");
  const accent = claim.market?.changePct >= 0 ? "#22C55E" : "#dc2626";

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(70, 70, 1460, 760);

  ctx.fillStyle = accent;
  ctx.fillRect(70, 70, 18, 760);

  ctx.fillStyle = "#111827";
  ctx.font = "700 44px Arial";
  ctx.fillText(`${BRAND_NAME} Proof Card`, 130, 150);

  ctx.fillStyle = "#475569";
  ctx.font = "600 28px Arial";
  ctx.fillText(claim.topic || "Research Proof", 130, 205);

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 58px Arial";
  wrapCanvasText(ctx, claim.claim, 130, 315, 1180, 70, 3);

  ctx.fillStyle = "#475569";
  ctx.font = "700 30px Arial";
  wrapCanvasText(ctx, claim.editorCaption || claim.visualAngle, 130, 500, 1180, 38, 2);

  if (claim.market) {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(130, 600, 580, 130);
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 34px Arial";
    ctx.fillText(`${claim.market.name} (${claim.market.symbol})`, 165, 650);
    ctx.font = "700 48px Arial";
    ctx.fillText(formatMoney(claim.market.price), 165, 710);
    ctx.fillStyle = accent;
    ctx.font = "700 32px Arial";
    ctx.fillText(`30D ${formatPercent(claim.market.changePct)}`, 470, 710);
  }

  const article = claim.news?.[0];
  if (article) {
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(760, 600, 650, 130);
    ctx.fillStyle = "#111827";
    ctx.font = "700 30px Arial";
    wrapCanvasText(ctx, article.title, 795, 650, 560, 38, 2);
    ctx.fillStyle = "#64748b";
    ctx.font = "600 24px Arial";
    ctx.fillText(article.source || "News source", 795, 715);
  }

  ctx.fillStyle = "#64748b";
  ctx.font = "600 24px Arial";
  ctx.fillText(`Sources included in ${BRAND_NAME} research pack`, 130, 790);

  const filename = `${claim.topic || "proofy-ai"}-proof-card.png`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  downloadCanvas(canvas, filename);
}

function downloadFallbackSourceCard(claim) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;

  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(70, 70, 1460, 760);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(70, 70, 18, 760);

  ctx.fillStyle = "#111827";
  ctx.font = "800 50px Arial";
  ctx.fillText("No strong source found yet", 130, 170);

  ctx.fillStyle = "#475569";
  ctx.font = "700 30px Arial";
  ctx.fillText(claim.topic || "Research topic", 130, 230);

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 48px Arial";
  wrapCanvasText(ctx, claim.claim, 130, 335, 1200, 58, 3);

  ctx.fillStyle = "#92400e";
  ctx.font = "700 32px Arial";
  wrapCanvasText(
    ctx,
    claim.sourceSearch?.message || "Try a broader topic or different category.",
    130,
    560,
    1200,
    42,
    2
  );

  ctx.fillStyle = "#64748b";
  ctx.font = "600 25px Arial";
  ctx.fillText(claim.sourceSearch?.suggestion || "Try simpler keywords or change category.", 130, 735);
  ctx.fillText(`Generated by ${BRAND_NAME}`, 130, 790);

  const filename = `${claim.topic || "proofy-ai"}-source-review-card.png`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  downloadCanvas(canvas, filename);
}

function getPrimaryArticle(claim) {
  return claim.news?.[0] || null;
}

function _downloadGraphCard(claim) {
  if (!claim.market) return;

  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;

  const ctx = canvas.getContext("2d");
  const isUp = claim.market.changePct >= 0;
  const accent = isUp ? "#22C55E" : "#dc2626";
  const points = claim.market.points || [];
  if (!points.length) return;

  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(70, 70, 1460, 760);

  ctx.fillStyle = "#111827";
  ctx.font = "800 54px Arial";
  ctx.fillText(`${claim.market.name} Market Chart`, 130, 160);

  ctx.fillStyle = "#64748b";
  ctx.font = "700 28px Arial";
  ctx.fillText("30-day price movement · Source: CoinGecko", 130, 210);

  ctx.fillStyle = "#111827";
  ctx.font = "800 72px Arial";
  ctx.fillText(formatMoney(claim.market.price), 130, 315);

  ctx.fillStyle = accent;
  ctx.font = "800 44px Arial";
  ctx.fillText(`${formatPercent(claim.market.changePct)} 30D`, 130, 375);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 3;
  ctx.strokeRect(130, 450, 1180, 250);

  ctx.beginPath();
  points.forEach((point, index) => {
    const x = 130 + (index / Math.max(points.length - 1, 1)) * 1180;
    const y = 700 - ((point.price - min) / range) * 250;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.fillStyle = "#64748b";
  ctx.font = "600 24px Arial";
  ctx.fillText(claim.market.sourceUrl, 130, 790);

  const filename = `${claim.market.name || "market"}-graph-card.png`
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-");
  downloadCanvas(canvas, filename);
}

function openArticleSearch(claim) {
  const query = encodeURIComponent(`${claim.searchQuery || claim.claim} news`);
  window.open(`https://news.google.com/search?q=${query}`, "_blank", "noopener,noreferrer");
}

function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadAllClaimCards(claims) {
  claims.forEach((claim, index) => {
    setTimeout(() => downloadClaimCard(claim), index * 350);
  });
}

function downloadCaptions(researchPack) {
  const lines = (researchPack?.claims || []).flatMap((claim, index) => [
    `Asset ${index + 1}: ${claim.topic}`,
    `Claim: ${claim.claim}`,
    `Caption: ${claim.editorCaption}`,
    `Best proof: ${claim.bestProof?.label || "Manual review needed"}`,
    `Source: ${claim.bestProof?.url || "No source returned"}`,
    "",
  ]);

  downloadTextFile("proofy-ai-captions-and-sources.txt", lines.join("\n"));
}

function MarketChart({ market }) {
  if (!market) return null;

  const points = getChartPoints(market.points);
  const isUp = market.changePct >= 0;

  return (
    <div className="market-panel">
      <div>
        <p className="eyebrow">Market Context</p>
        <h4>
          {market.name} <span>{market.symbol}</span>
        </h4>
      </div>

      <div className="market-stats">
        <strong>{formatMoney(market.price)}</strong>
        <span className={isUp ? "positive" : "negative"}>
          {formatPercent(market.changePct)} 30D
        </span>
      </div>

      <svg viewBox="0 0 280 96" className="sparkline" role="img">
        <polyline points={points} fill="none" stroke={isUp ? "#22C55E" : "#dc2626"} strokeWidth="5" />
      </svg>

      <a href={market.sourceUrl} target="_blank" rel="noreferrer">
        CoinGecko source
      </a>
    </div>
  );
}

function ClaimCard({ claim, index, onLocalImageGenerated, variant = "research" }) {
  const primaryArticle = getPrimaryArticle(claim);
  const [articleImage, setArticleImage] = useState(null);
  const [articleData, setArticleData] = useState(null);
  const [articleImageLoading, setArticleImageLoading] = useState(false);
  const [articleImageError, setArticleImageError] = useState("");
  const [graphExportLoading, setGraphExportLoading] = useState("");
  const [graphExportError, setGraphExportError] = useState("");
  const [graphPreview, setGraphPreview] = useState(null);
  const noStrongSources = claim.sourceSearch?.status === "no_strong_results";
  const hasGraphPoints = Array.isArray(claim.market?.points) && claim.market.points.length >= 2;
  const showResearch = variant === "research";
  const showVisuals = variant === "visuals";

  const graphPayload = () => ({
    title: claim.market?.name || claim.topic || "Market",
    symbol: claim.market?.symbol || "",
    source: claim.market?.source || "CoinGecko",
    sourceUrl: claim.market?.sourceUrl || "",
    points: claim.market?.points || [],
    changePct: claim.market?.changePct,
  });

  const generateArticleImage = async () => {
    if (!primaryArticle) {
      downloadFallbackSourceCard(claim);
      onLocalImageGenerated?.("proof");
      return;
    }

    setArticleImageLoading(true);
    setArticleImageError("");
    setArticleImage(null);
    setArticleData(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/article-image`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          article: {
            title: primaryArticle.title,
            source: primaryArticle.source,
            url: primaryArticle.url,
            publishedAt: primaryArticle.publishedAt,
            description: primaryArticle.description,
            image: primaryArticle.image,
          },
        }),
      });
      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("Backend returned an unreadable response.");
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Article image generation failed.");
      }

      setArticleImage(data.imageUrl);
      setArticleData(data.article);
      onLocalImageGenerated?.("article");
    } catch (requestError) {
      console.error("Article image error:", requestError);
      setArticleImageError(requestError.message || "Could not connect to backend for article image.");
    } finally {
      setArticleImageLoading(false);
    }
  };

  const generateGraphExport = async (type) => {
    const routes = {
      png: ["graph-image", "imageUrl", "graph.png", "PNG"],
      gif: ["graph-gif", "gifUrl", "proofy-ai-animated-graph.gif", "animated GIF"],
    };
    const route = routes[type];

    if (!route || !hasGraphPoints) {
      setGraphExportError("Graph data unavailable.");
      return;
    }

    setGraphExportLoading(type);
    setGraphExportError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/${route[0]}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(graphPayload()),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        throw new Error(data.error || `Could not generate ${route[3]}.`);
      }

      const assetUrl = data[route[1]];
      if (!assetUrl) {
        throw new Error(`Backend did not return a ${route[3]} asset.`);
      }

      setGraphPreview({ type, url: assetUrl, label: route[3] });
      downloadDataUrl(assetUrl, route[2]);
      onLocalImageGenerated?.("graph");
    } catch (requestError) {
      console.error(`Graph ${type} export error:`, requestError);
      setGraphExportError(
        type === "gif"
          ? requestError.message || "Could not generate animated GIF."
          : requestError.message || `Could not generate ${route[3]}.`
      );
    } finally {
      setGraphExportLoading("");
    }
  };

  return (
    <article className="claim-card">
      <div className="claim-header">
        <span className="claim-number">{String(index + 1).padStart(2, "0")}</span>
        <div>
          <p className="eyebrow">{claim.proofType} proof</p>
          <h3>{claim.claim}</h3>
        </div>
      </div>

      <div className="claim-meta">
        <span>{claim.topic}</span>
        <span>{claim.timeframe}</span>
        <span>
          {claim.proofStrength} proof · {claim.proofScore}/100
        </span>
        <span>{claim.visualAngle}</span>
      </div>

      {showResearch && (
        <>
      <div className="trust-panel">
        <div>
          <p className="eyebrow">Source Trust</p>
          <strong>{claim.sourceTrustScore || 0}%</strong>
        </div>
        <div>
          <span>Trust Level: {claim.sourceTrustLabel || "Needs review"}</span>
          <p>{claim.sourceReason || "Data unavailable. Review the source manually."}</p>
        </div>
      </div>

      {noStrongSources && (
        <div className="fallback-alert">
          <strong>No strong source found yet</strong>
          <span>{claim.sourceSearch?.message || "Try a broader topic or different category."}</span>
          <small>{claim.sourceSearch?.suggestion || "Try simpler keywords or change category."}</small>
        </div>
      )}

      <div className="best-proof">
        <div>
          <p className="eyebrow">Best Proof</p>
          <strong>{claim.bestProof?.label || "Manual review needed"}</strong>
          <span>{claim.bestProof?.source || "No automated source returned"}</span>
        </div>
        {claim.bestProof?.url && (
          <a href={claim.bestProof.url} target="_blank" rel="noreferrer">
            Open source
          </a>
        )}
      </div>

      <div className="caption-box">
        <p className="eyebrow">Editor Caption</p>
        <strong>{claim.editorCaption}</strong>
      </div>

      <MarketChart market={claim.market} />

      <div className="section-block">
        <div className="section-title">
          <h4>Source Links</h4>
          <span>{claim.news?.length ? `${claim.news.length} found` : "Needs review"}</span>
        </div>

        <div className="source-list">
          {claim.news?.length ? (
            claim.news.map((article) => (
              <a className="source-item" href={article.url} target="_blank" rel="noreferrer" key={article.url}>
                <strong>{article.title}</strong>
                {article.description && <p>{article.description}</p>}
                <span>
                  {article.source || "News source"} · {formatDate(article.publishedAt)}
                </span>
              </a>
            ))
          ) : (
            <p className="empty-text">No strong source found yet. Try a broader topic or different category.</p>
          )}
        </div>
      </div>

      <div className="section-block">
        <div className="section-title">
          <h4>B-roll Ideas</h4>
        </div>
        <div className="broll-list">
          {(claim.brollIdeas?.length ? claim.brollIdeas : ["Headline card", "Chart movement", "Source overlay"]).map(
            (idea) => (
              <span key={idea}>{idea}</span>
            )
          )}
        </div>
      </div>

      <details className="section-block collapsible-block" open>
        <summary>
          <span>Source Comparison</span>
          <small>{claim.multiSourceComparison?.length || 0} sources</small>
        </summary>
        <div className="comparison-list">
          {claim.multiSourceComparison?.length ? (
            claim.multiSourceComparison.map((source) => (
              <a className="comparison-item" href={source.url} target="_blank" rel="noreferrer" key={source.url || source.title}>
                <div>
                  <strong>{source.title}</strong>
                  <span>{source.sourceName} · {formatDate(source.publishedAt)}</span>
                </div>
                <p>{source.confirmationSummary}</p>
                <div className="comparison-meta">
                  <span>{source.supportsClaim ? "Supports claim" : "Needs review"}</span>
                  <span>Trust {source.trustScore}%</span>
                </div>
              </a>
            ))
          ) : (
            <p className="empty-text">No comparison sources returned.</p>
          )}
        </div>
      </details>
        </>
      )}

      {showVisuals && (
        <>
      <div className="section-block">
        <div className="section-title">
          <h4>Visual Asset Tools</h4>
          <span>{hasGraphPoints ? "Graph ready" : "Graph data unavailable"}</span>
        </div>
        <div className="caption-box">
          <p className="eyebrow">Visual Direction</p>
          <strong>{claim.editorCaption || claim.visualAngle || "Visual guidance unavailable."}</strong>
        </div>
      </div>

      <div className="card-actions">
        <button
          type="button"
          onClick={() => {
            downloadClaimCard(claim);
            onLocalImageGenerated?.("proof");
          }}
        >
          Generate Proof Card
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={generateArticleImage}
          disabled={articleImageLoading}
        >
          {articleImageLoading
            ? "Generating authentic source proof..."
            : primaryArticle
              ? "Generate Article Image"
              : "Fallback Source Card"}
        </button>
        {!primaryArticle && (
          <button type="button" className="ghost-button" onClick={() => openArticleSearch(claim)}>
            Find Article Sources
          </button>
        )}
        <button
          type="button"
          className="ghost-button"
          onClick={() => generateGraphExport("png")}
          disabled={!hasGraphPoints || Boolean(graphExportLoading)}
        >
          {graphExportLoading === "png" ? "Generating PNG..." : "Download Graph PNG"}
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={() => generateGraphExport("gif")}
          disabled={!hasGraphPoints || Boolean(graphExportLoading)}
        >
          {graphExportLoading === "gif" ? "Generating animated GIF..." : "Download Animated GIF"}
        </button>
      </div>

      {!hasGraphPoints && claim.market && <p className="article-proof-error">Graph data unavailable.</p>}
      {graphExportError && <p className="article-proof-error">{graphExportError}</p>}
      {articleImageError && <p className="article-proof-error">{articleImageError}</p>}

      {graphPreview && (
        <div className="article-proof-preview">
          <div className="article-proof-preview-header">
            <div>
              <p className="eyebrow">Graph export preview</p>
              <strong>{graphPreview.label} ready</strong>
              <span>{claim.market?.source || "Market source"}</span>
            </div>
            <button
              type="button"
              onClick={() => downloadDataUrl(graphPreview.url, graphPreview.type === "gif" ? "proofy-ai-animated-graph.gif" : "graph.png")}
            >
              Download Again
            </button>
          </div>
          <img src={graphPreview.url} alt="Generated graph export preview" />
        </div>
      )}

      {articleImage && (
        <div className="article-proof-preview">
          <div className="article-proof-preview-header">
            <div>
              <p className="eyebrow">
                Authentic source
              </p>
              <strong>{articleData?.source || "Source not available"}</strong>
              <span>
                {articleData?.author || "Author not available"} | {articleData?.publishedAt || "Date not available"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => downloadDataUrl(articleImage, "article-proof-image.png")}
            >
              Download Article Proof Image
            </button>
          </div>
          <img src={articleImage} alt="Generated source proof card preview" />
        </div>
      )}
        </>
      )}
    </article>
  );
}

function DashboardCards({ stats }) {
  const cards = [
    ["Total Searches", stats?.totalSearches || "Data unavailable"],
    ["Sources Fetched", stats?.sourcesFetched || "Data unavailable"],
    ["Images Generated", stats?.imagesGenerated || "Data unavailable"],
    ["Most Searched Topic", stats?.mostSearchedTopic || "Data unavailable"],
    ["Strongest Proof Score", stats?.strongestProofScore ? `${stats.strongestProofScore}/100` : "Data unavailable"],
    ["Most Used Category", stats?.mostUsedCategory || "Data unavailable"],
    ["Proof Cards Generated", stats?.totalProofCardsGenerated || "Data unavailable"],
    ["Article Images Generated", stats?.totalArticleImagesGenerated || "Data unavailable"],
    ["Graph Images Generated", stats?.totalGraphImagesGenerated || "Data unavailable"],
  ];

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Dashboard Analytics</h4>
        <span>Local workspace</span>
      </div>
      <div className="dashboard-grid">
        {cards.map(([label, value]) => (
          <div className="dashboard-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function MarketingCopy({ marketingCopy }) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  if (!marketingCopy) return null;
  const copy = [
    `Hook: ${marketingCopy.hook}`,
    `Ad Copy: ${marketingCopy.adCopy}`,
    `CTA: ${marketingCopy.cta}`,
    `Proof: ${marketingCopy.proofReference}`,
    `Visual: ${marketingCopy.suggestedVisual}`,
    `Risk Note: ${marketingCopy.riskNote}`,
  ].join("\n");

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Marketing Copy</h4>
        <CopyButton copyKey="marketing" text={copy} copiedKey={copiedKey} onCopy={copyWithFeedback} />
      </div>
      <div className="marketing-card">
        <p className="eyebrow">Hook</p>
        <strong>{marketingCopy.hook}</strong>
        <p>{marketingCopy.adCopy}</p>
        <span>CTA: {marketingCopy.cta}</span>
        <small>{marketingCopy.riskNote}</small>
      </div>
    </section>
  );
}

function SmartQueryImprover({ optimizedQuery }) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  const hasQuery = Boolean(optimizedQuery?.improvedQuery);

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Smart Query Improver</h4>
        {hasQuery && (
          <CopyButton
            copyKey="optimized-query"
            text={optimizedQuery.improvedQuery}
            copiedKey={copiedKey}
            onCopy={copyWithFeedback}
          />
        )}
      </div>
      {!hasQuery ? (
        <p className="empty-text">Optimized query unavailable.</p>
      ) : (
        <div className="query-card">
          <div>
            <span>Original Input</span>
            <p>{optimizedQuery.originalInput || "Original input unavailable."}</p>
          </div>
          <div>
            <span>Optimized Query</span>
            <strong>{optimizedQuery.improvedQuery}</strong>
          </div>
          <div>
            <span>Keywords</span>
            <p>{(optimizedQuery.searchKeywords || []).join(", ") || "Keywords unavailable."}</p>
          </div>
          <div>
            <span>Why this query is better</span>
            <p>{optimizedQuery.reason || "Improved for broader data fetching."}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function ViralHookGenerator({ hooks = [] }) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback();

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Viral Hook Generator</h4>
        <span>{hooks.length ? `${hooks.length} hooks` : "Hooks"}</span>
      </div>
      {!hooks.length ? (
        <p className="empty-text">Viral hooks unavailable.</p>
      ) : (
        <div className="hook-grid">
          {hooks.map((item, index) => (
            <article className="hook-card" key={`${item.hook}-${index}`}>
              <div className="card-title-row">
                <span>{item.angle}</span>
                <CopyButton
                  copyKey={`viral-hook-${index}`}
                  text={item.hook}
                  copiedKey={copiedKey}
                  onCopy={copyWithFeedback}
                />
              </div>
              <strong>{item.hook}</strong>
              <span>Best platform: {item.platform}</span>
              <p>{item.reason}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function TrendDetection({ trend }) {
  if (!trend) return null;

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Trend Detection</h4>
        <span>{trend.trendStatus}</span>
      </div>
      <div className="trend-grid">
        <div>
          <span>Trend Score</span>
          <strong>{trend.trendScore}/100</strong>
        </div>
        <div>
          <span>Search Volume</span>
          <strong>{trend.searchVolumeLabel}</strong>
        </div>
        <div>
          <span>Regions</span>
          <strong>{trend.topRegions?.length ? trend.topRegions.join(", ") : "Unknown"}</strong>
        </div>
      </div>
      <ul className="evidence-list">
        {(trend.evidence || []).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function AudienceTargeting({ audience }) {
  if (!audience) return null;

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Audience Targeting</h4>
      </div>
      <div className="audience-card">
        <strong>{audience.primaryAudience || "General audience"}</strong>
        <span>Age: {audience.ageRange}</span>
        <span>Platforms: {(audience.platforms || []).join(", ")}</span>
        <span>Interests: {(audience.interests || []).join(", ")}</span>
        <p>{audience.tone}</p>
        <small>{audience.reason}</small>
      </div>
    </section>
  );
}

function ContentAngles({ angles = [] }) {
  if (!angles.length) return null;

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Content Angles</h4>
      </div>
      <div className="angle-grid">
        {angles.map((angle) => (
          <div className="angle-card" key={angle.angleName}>
            <strong>{angle.angleName}</strong>
            <p>{angle.description}</p>
            <span>{angle.sampleHook}</span>
            <small>{angle.bestPlatform}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function TrendingVideos({ data = {} }) {
  const videos = data.youtubeData || [];

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Trending Videos</h4>
        <span>{videos.length ? `${videos.length} found` : "YouTube"}</span>
      </div>
      {!videos.length ? (
        <p className="empty-text">Trending video data unavailable</p>
      ) : (
        <div className="video-grid">
          {videos.map((video) => (
            <article className="video-card" key={video.videoId || video.videoUrl}>
              {video.thumbnail ? (
                <img src={video.thumbnail} alt="" loading="lazy" />
              ) : (
                <div className="video-thumbnail-fallback">YouTube</div>
              )}
              <div>
                <strong>{video.title}</strong>
                <span>{video.channelTitle || "YouTube"}</span>
                <span>{formatDate(video.publishedAt)}</span>
                <a href={video.videoUrl} target="_blank" rel="noreferrer">
                  Open video
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ShortFormScripts({ scripts }) {
  const [activeTab, setActiveTab] = useState("tiktok");
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  if (!scripts) return null;
  const tabs = [
    ["tiktok", "TikTok"],
    ["instagramReel", "Instagram Reel"],
    ["youtubeShort", "YouTube Short"],
  ];
  const activeScript = scripts[activeTab] || {};

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Short-form Scripts</h4>
        <CopyButton
          copyKey={activeTab}
          text={scriptBlock(activeScript)}
          copiedKey={copiedKey}
          onCopy={copyWithFeedback}
        />
      </div>
      <div className="tab-row">
        {tabs.map(([id, label]) => (
          <button type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} key={id}>
            {label}
          </button>
        ))}
      </div>
      <div className="script-card">
        <strong>{activeScript.hook}</strong>
        {(activeScript.scriptLines || []).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <span>Visual: {activeScript.visualSuggestions}</span>
        <span>CTA: {activeScript.cta}</span>
      </div>
    </section>
  );
}

function platformPostText(platform, post = {}) {
  if (platform === "instagram") {
    return [
      post.hook,
      post.caption,
      arrayText(post.hashtags),
      post.cta ? `CTA: ${post.cta}` : "",
      post.suggestedVisual ? `Visual: ${post.suggestedVisual}` : "",
    ].filter(Boolean).join("\n");
  }

  if (platform === "twitter") {
    return [post.post, arrayText(post.hashtags), post.cta ? `CTA: ${post.cta}` : ""].filter(Boolean).join("\n");
  }

  if (platform === "linkedin") {
    return [
      post.intro,
      post.body,
      post.proofMention,
      post.cta ? `CTA: ${post.cta}` : "",
      arrayText(post.hashtags),
    ].filter(Boolean).join("\n");
  }

  return [
    post.caption,
    post.cta ? `CTA: ${post.cta}` : "",
    arrayText(post.hashtags),
    post.suggestedVisual ? `Visual: ${post.suggestedVisual}` : "",
  ].filter(Boolean).join("\n");
}

function MultiPlatformPosts({ posts = {} }) {
  const [activeTab, setActiveTab] = useState("instagram");
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  const tabs = [
    ["instagram", "Instagram"],
    ["twitter", "Twitter/X"],
    ["linkedin", "LinkedIn"],
    ["facebook", "Facebook"],
  ];
  const activePost = posts?.[activeTab] || {};
  const hasPosts = Object.keys(posts || {}).length > 0;

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Multi-Platform Posts</h4>
        <CopyButton
          copyKey={activeTab}
          text={platformPostText(activeTab, activePost)}
          copiedKey={copiedKey}
          onCopy={copyWithFeedback}
        />
      </div>
      <div className="tab-row">
        {tabs.map(([id, label]) => (
          <button type="button" className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)} key={id}>
            {label}
          </button>
        ))}
      </div>
      {!hasPosts ? (
        <p className="empty-text">Multi-platform post data unavailable.</p>
      ) : (
        <div className="script-card">
          {activeTab === "instagram" && (
            <>
              <strong>{activePost.hook || "Instagram Post"}</strong>
              <p>{activePost.caption || "Caption unavailable."}</p>
              <span>CTA: {activePost.cta || "Explore more"}</span>
              <span>Hashtags: {arrayText(activePost.hashtags) || "#ProofyAI"}</span>
              <span>Visual: {activePost.suggestedVisual || "Use a proof card."}</span>
            </>
          )}
          {activeTab === "twitter" && (
            <>
              <strong>Twitter/X Post</strong>
              <p>{activePost.post || "Post unavailable."}</p>
              <span>CTA: {activePost.cta || "Explore more"}</span>
              <span>Hashtags: {arrayText(activePost.hashtags) || "#ProofyAI"}</span>
            </>
          )}
          {activeTab === "linkedin" && (
            <>
              <strong>{activePost.intro || "LinkedIn Post"}</strong>
              <p>{activePost.body || "Body unavailable."}</p>
              <span>{activePost.proofMention || "Proof mention unavailable."}</span>
              <span>CTA: {activePost.cta || "Explore more"}</span>
              <span>Hashtags: {arrayText(activePost.hashtags) || "#ProofyAI"}</span>
            </>
          )}
          {activeTab === "facebook" && (
            <>
              <strong>Facebook Post</strong>
              <p>{activePost.caption || "Caption unavailable."}</p>
              <span>CTA: {activePost.cta || "Explore more"}</span>
              <span>Hashtags: {arrayText(activePost.hashtags) || "#ProofyAI"}</span>
              <span>Visual: {activePost.suggestedVisual || "Use a proof card."}</span>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function campaignText(campaign = {}) {
  return [
    campaign.campaignTitle,
    campaign.campaignObjective,
    campaign.adCopy,
    campaign.visualRecommendation,
    campaign.caption,
    arrayText(campaign.hashtags),
    campaign.cta,
    campaign.targetAudience,
    campaign.postingStrategy,
    arrayText(campaign.bestPlatforms),
    campaign.keyProofSource,
    campaign.contentScheduleSuggestion,
  ].filter(Boolean).join("\n");
}

function CampaignBuilder({ campaign = {} }) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  const hasCampaign = Object.keys(campaign || {}).length > 0;

  return (
    <section className="insight-section">
      <div className="section-title">
        <h4>Campaign Builder</h4>
        <CopyButton copyKey="campaign-all" text={campaignText(campaign)} copiedKey={copiedKey} onCopy={copyWithFeedback} />
      </div>
      {!hasCampaign ? (
        <p className="empty-text">Campaign data unavailable.</p>
      ) : (
        <div className="campaign-grid">
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Campaign Overview</strong>
            </div>
            <p>{campaign.campaignTitle || "Campaign title unavailable."}</p>
            <span>{campaign.campaignObjective || "Objective unavailable."}</span>
            <small>Best platforms: {arrayText(campaign.bestPlatforms) || "Instagram LinkedIn"}</small>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Ad Copy</strong>
              <CopyButton copyKey="ad-copy" text={campaign.adCopy} copiedKey={copiedKey} onCopy={copyWithFeedback} />
            </div>
            <p>{campaign.adCopy || "Ad copy unavailable."}</p>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Visual Plan</strong>
            </div>
            <p>{campaign.visualRecommendation || "Visual recommendation unavailable."}</p>
            <span>Key proof: {campaign.keyProofSource || "Use the strongest proof source from the research pack."}</span>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Caption</strong>
              <CopyButton copyKey="caption" text={campaign.caption} copiedKey={copiedKey} onCopy={copyWithFeedback} />
            </div>
            <p>{campaign.caption || "Caption unavailable."}</p>
            <span>{arrayText(campaign.hashtags) || "Hashtags unavailable."}</span>
            <span>CTA: {campaign.cta || "Explore more"}</span>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Hashtags</strong>
              <CopyButton copyKey="hashtags" text={arrayText(campaign.hashtags)} copiedKey={copiedKey} onCopy={copyWithFeedback} />
            </div>
            <p>{arrayText(campaign.hashtags) || "Hashtags unavailable."}</p>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Audience</strong>
            </div>
            <p>{campaign.targetAudience || "Audience unavailable."}</p>
          </div>
          <div className="campaign-card">
            <div className="card-title-row">
              <strong>Posting Strategy</strong>
              <CopyButton copyKey="strategy" text={campaign.postingStrategy} copiedKey={copiedKey} onCopy={copyWithFeedback} />
            </div>
            <p>{campaign.postingStrategy || "Posting strategy unavailable."}</p>
            <span>{campaign.contentScheduleSuggestion || "Schedule unavailable."}</span>
          </div>
        </div>
      )}
    </section>
  );
}

function EmptyData({ children = "Data unavailable for this section." }) {
  return <p className="empty-text">{children}</p>;
}

function OverviewSection({ data, selectedCategory }) {
  const claim = data?.claims?.[0] || {};
  const summaryItems = [
    ["Selected Category", data?.category || selectedCategory || "Data unavailable"],
    ["Optimized Query", data?.optimizedQuery?.improvedQuery || "Data unavailable"],
    ["Main Claim/Topic", claim?.topic || claim?.claim || "Data unavailable"],
    ["Best Proof", claim?.bestProof?.label || claim?.bestProof?.source || "Data unavailable"],
    ["Overall Proof Score", claim?.proofScore ? `${claim.proofScore}/100` : "Data unavailable"],
    ["Proof Strength", claim?.proofStrength || "Data unavailable"],
  ];

  return (
    <section className="tab-content-grid">
      <div className="insight-section overview-summary">
        <div className="section-title">
          <h4>Generated Summary</h4>
          <span>{data?.message || "Ready"}</span>
        </div>
        <p>{data?.summary || "No summary generated yet."}</p>
      </div>
      <div className="overview-grid">
        {summaryItems.map(([label, value]) => (
          <div className="dashboard-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function ResearchSection({ data, onLocalImageGenerated }) {
  const claims = data?.claims || [];

  return (
    <section className="tab-content-grid">
      <SmartQueryImprover optimizedQuery={data?.optimizedQuery} />
      <TrendDetection trend={data?.trendDetection} />
      <TrendingVideos data={data || {}} />
      {!claims.length ? (
        <section className="insight-section">
          <EmptyData />
        </section>
      ) : (
        <div className="claims-grid">
          {claims.map((claim, index) => (
            <ClaimCard
              claim={claim}
              index={index}
              key={claim?.id || `${claim?.claim}-${index}`}
              onLocalImageGenerated={onLocalImageGenerated}
              variant="research"
            />
          ))}
        </div>
      )}
    </section>
  );
}

function VisualAssetsSection({ data, onLocalImageGenerated }) {
  const claims = data?.claims || [];
  const hasClaims = Boolean(claims.length);

  return (
    <section className="tab-content-grid">
      <section className="insight-section">
        <div className="section-title">
          <h4>Visual Asset Actions</h4>
          <span>{hasClaims ? `${claims.length} claim assets` : "No claims"}</span>
        </div>
        <div className="pack-actions left-actions">
          <button
            type="button"
            onClick={() => {
              downloadAllClaimCards(claims);
              claims.forEach(() => onLocalImageGenerated?.("proof"));
            }}
            disabled={!hasClaims}
          >
            Generate Proof Card
          </button>
          <button type="button" className="ghost-button" onClick={() => downloadCaptions(data)} disabled={!hasClaims}>
            Captions + Sources
          </button>
        </div>
      </section>

      {!hasClaims ? (
        <section className="insight-section">
          <EmptyData>Graph data unavailable.</EmptyData>
        </section>
      ) : (
        <div className="claims-grid">
          {claims.map((claim, index) => (
            <ClaimCard
              claim={claim}
              index={index}
              key={claim?.id || `${claim?.claim}-${index}`}
              onLocalImageGenerated={onLocalImageGenerated}
              variant="visuals"
            />
          ))}
        </div>
      )}
    </section>
  );
}

function MarketingKitSection({ marketing, viralHooks }) {
  const [kitTab, setKitTab] = useState("copy");
  const tabs = [
    ["copy", "Ad Copy"],
    ["hooks", "Viral Hooks"],
    ["audience", "Audience"],
    ["scripts", "Scripts"],
    ["posts", "Social Posts"],
  ];

  return (
    <section className="tab-content-grid">
      <div className="tab-row inner-tabs">
        {tabs.map(([id, label]) => (
          <button type="button" className={kitTab === id ? "active" : ""} onClick={() => setKitTab(id)} key={id}>
            {label}
          </button>
        ))}
      </div>
      {kitTab === "copy" && (
        <>
          <MarketingCopy marketingCopy={marketing?.marketingCopy} />
          <ContentAngles angles={marketing?.contentAngles || []} />
        </>
      )}
      {kitTab === "hooks" && <ViralHookGenerator hooks={viralHooks || marketing?.viralHooks || []} />}
      {kitTab === "audience" && <AudienceTargeting audience={marketing?.audienceTargeting} />}
      {kitTab === "scripts" && <ShortFormScripts scripts={marketing?.shortFormScripts} />}
      {kitTab === "posts" && <MultiPlatformPosts posts={marketing?.multiPlatformPosts || {}} />}
      {kitTab === "copy" && !marketing?.marketingCopy && (
        <section className="insight-section">
          <EmptyData>No marketing copy generated yet.</EmptyData>
        </section>
      )}
    </section>
  );
}

function DashboardSection({ stats }) {
  return <DashboardCards stats={stats || defaultDashboardStats} />;
}

function MainTabs({ activeTab, onChange }) {
  const tabs = [
    ["overview", "Overview"],
    ["research", "Research"],
    ["visuals", "Visual Assets"],
    ["marketing", "Marketing Kit"],
    ["campaign", "Campaign Builder"],
    ["dashboard", "Dashboard"],
  ];

  return (
    <nav className="main-tabs" aria-label={`${BRAND_NAME} result sections`}>
      {tabs.map(([id, label]) => (
        <button type="button" className={activeTab === id ? "active" : ""} onClick={() => onChange(id)} key={id}>
          {label}
        </button>
      ))}
    </nav>
  );
}

function Home() {
  const [script, setScript] = useState("");
  const [category, setCategory] = useState("Crypto");
  const [researchPack, setResearchPack] = useState(null);
  const [dashboardStats, setDashboardStats] = useState(() => readLocalDashboardStats());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");

  const stats = useMemo(() => {
    const claims = researchPack?.claims || [];
    return {
      claims: claims.length,
      sources: claims.reduce((total, claim) => total + (claim.news?.length || 0), 0),
      charts: claims.filter((claim) => claim.market).length,
    };
  }, [researchPack]);

  const handleSubmit = async () => {
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/script`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ script, category }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Backend request failed");
        return;
      }

      console.log("FULL API RESPONSE:", data);
      console.log("YouTube data:", data.youtubeData);
      console.log("Marketing data:", data.marketing);
      console.log("Dashboard stats:", data.dashboardStats);

      const normalizedData = normalizeResearchPack(data, category);
      setResearchPack(normalizedData);
      setActiveTab("overview");
      const localStats = readLocalDashboardStats();
      const serverStats = normalizedData.dashboardStats || {};
      const nextStats = {
        ...localStats,
        ...serverStats,
        imagesGenerated: Math.max(localStats.imagesGenerated || 0, serverStats.imagesGenerated || 0),
        totalArticleImagesGenerated: Math.max(
          localStats.totalArticleImagesGenerated || 0,
          serverStats.totalArticleImagesGenerated || 0
        ),
        totalGraphImagesGenerated: localStats.totalGraphImagesGenerated || 0,
        totalProofCardsGenerated: localStats.totalProofCardsGenerated || 0,
      };
      setDashboardStats(nextStats);
      saveLocalDashboardStats(nextStats);
    } catch (requestError) {
      console.log("Error:", requestError);
      setError("Could not connect to backend.");
    } finally {
      setLoading(false);
    }
  };

  const handleLocalImageGenerated = (type) => {
    setDashboardStats((current) => {
      const next = {
        ...current,
        imagesGenerated: (current.imagesGenerated || 0) + 1,
        totalArticleImagesGenerated:
          (current.totalArticleImagesGenerated || 0) + (type === "article" ? 1 : 0),
        totalGraphImagesGenerated:
          (current.totalGraphImagesGenerated || 0) + (type === "graph" ? 1 : 0),
        totalProofCardsGenerated:
          (current.totalProofCardsGenerated || 0) + (type === "proof" ? 1 : 0),
      };
      saveLocalDashboardStats(next);
      return next;
    });
  };

  const handleUseSample = () => {
    setScript(sampleScripts[category] || sampleScripts.General);
  };

  return (
    <main className="app-shell">
      <section className="workspace">
        <aside className="input-panel">
          <div className="brand-block">
            <span className="brand-mark">P</span>
            <div>
              <h1>{BRAND_NAME}</h1>
              <strong>{BRAND_SLOGAN}</strong>
              <p>{BRAND_BADGE}</p>
            </div>
          </div>

          <label htmlFor="category">Data category</label>
          <select id="category" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORIES.map((item) => (
              <option value={item} key={item}>
                {item}
              </option>
            ))}
          </select>

          <label htmlFor="script">Claim or script</label>
          <textarea
            id="script"
            value={script}
            onChange={(event) => setScript(event.target.value)}
            placeholder="Paste a claim-heavy script line or paragraph..."
          />

          <div className="input-actions">
            <button type="button" onClick={handleSubmit} disabled={loading}>
              {loading ? "Researching..." : "Generate Proof Pack"}
            </button>
            <button type="button" className="ghost-button" onClick={handleUseSample}>
              Use Sample
            </button>
          </div>

          {error && (
            <div className="error-box">
              <strong>{error}</strong>
              {error.includes("GEMINI_API_KEY") && (
                <span>
                  Paste your real Gemini key in backend/.env, then restart the backend server.
                </span>
              )}
            </div>
          )}

        </aside>

        <section className="results-panel">
          {!researchPack ? (
            <div className="empty-state">
              <p className="eyebrow">{BRAND_BADGE}</p>
              <h2>Paste a claim and get proof, trend, and audience intelligence.</h2>
              <strong className="hero-slogan">{BRAND_SLOGAN}</strong>
              <p>
                {BRAND_NAME} identifies proof-worthy claims, pulls public sources, adds category-aware context, and prepares
                marketing assets with visible trust signals.
              </p>
            </div>
          ) : (
            <>
              <div className="results-header">
                <div>
                  <p className="eyebrow">Research Pack</p>
                  <h2>{researchPack.summary}</h2>
                  <span className="category-pill">{researchPack.category || category}</span>
                </div>
                <div className="results-tools">
                  <div className="stats-grid">
                    <span>
                      <strong>{stats.claims}</strong>
                      Claims
                    </span>
                    <span>
                      <strong>{stats.sources}</strong>
                      Sources
                    </span>
                    <span>
                      <strong>{stats.charts}</strong>
                      Charts
                    </span>
                  </div>
                </div>
              </div>

              <MainTabs activeTab={activeTab} onChange={setActiveTab} />

              {activeTab === "overview" && <OverviewSection data={researchPack} selectedCategory={category} />}
              {activeTab === "research" && (
                <ResearchSection data={researchPack} onLocalImageGenerated={handleLocalImageGenerated} />
              )}
              {activeTab === "visuals" && (
                <VisualAssetsSection data={researchPack} onLocalImageGenerated={handleLocalImageGenerated} />
              )}
              {activeTab === "marketing" && (
                <MarketingKitSection
                  marketing={researchPack.marketing}
                  viralHooks={researchPack.viralHooks || researchPack.marketing?.viralHooks || []}
                />
              )}
              {activeTab === "campaign" && (
                <CampaignBuilder campaign={researchPack.marketing?.campaignBuilder || {}} />
              )}
              {activeTab === "dashboard" && <DashboardSection stats={dashboardStats} />}
            </>
          )}
        </section>
      </section>
    </main>
  );
}

export default Home;
