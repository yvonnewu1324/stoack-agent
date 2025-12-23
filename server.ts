import "@std/dotenv/load";
import { loadTrades, saveTrades } from "./tools/trades.ts";
import { processMessage, resetSession } from "./lib/web-session.ts";

const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";

function getFinnhubApiKey(): string {
  const key = Deno.env.get("FINNHUB_API_KEY");
  if (!key) throw new Error("FINNHUB_API_KEY not set");
  return key;
}

// CORS headers for local development
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// API Routes
async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Serve static files
  if (path === "/" || path === "/index.html") {
    const html = await Deno.readTextFile("./static/index.html");
    return new Response(html, {
      headers: { "Content-Type": "text/html", ...corsHeaders },
    });
  }

  // API endpoints
  try {
    // AI Chat
    if (path === "/api/chat" && req.method === "POST") {
      return await handleChat(req);
    }
    if (path === "/api/chat/reset" && req.method === "POST") {
      return handleChatReset(url);
    }

    // Portfolio & Trades
    if (path === "/api/portfolio") {
      return await handlePortfolio();
    }
    if (path === "/api/trades" && req.method === "GET") {
      return await handleGetTrades(url);
    }
    if (path === "/api/trades" && req.method === "POST") {
      return await handleAddTrade(req);
    }
    if (path.startsWith("/api/trades/") && req.method === "DELETE") {
      const id = path.split("/").pop()!;
      return await handleDeleteTrade(id);
    }

    // Market Data
    if (path === "/api/quote") {
      const ticker = url.searchParams.get("ticker");
      if (!ticker) return jsonError("ticker required", 400);
      return await handleQuote(ticker);
    }
    if (path === "/api/news/market") {
      const category = url.searchParams.get("category") || "general";
      return await handleMarketNews(category);
    }
    if (path === "/api/news/ticker") {
      const ticker = url.searchParams.get("ticker");
      if (!ticker) return jsonError("ticker required", 400);
      return await handleTickerNews(ticker);
    }
    if (path === "/api/profile") {
      const ticker = url.searchParams.get("ticker");
      if (!ticker) return jsonError("ticker required", 400);
      return await handleProfile(ticker);
    }
    if (path === "/api/research") {
      const ticker = url.searchParams.get("ticker");
      if (!ticker) return jsonError("ticker required", 400);
      return await handleResearch(ticker);
    }
    if (path === "/api/market-sentiment") {
      return await handleMarketSentiment();
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders });
  } catch (err) {
    console.error(err);
    return jsonError(err instanceof Error ? err.message : "Server error", 500);
  }
}

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

// ============ Portfolio Handlers ============

async function handlePortfolio(): Promise<Response> {
  const portfolio = await loadTrades();
  const positions: Record<string, { shares: number; costBasis: number; trades: number }> = {};

  for (const trade of portfolio.trades) {
    if (!positions[trade.ticker]) {
      positions[trade.ticker] = { shares: 0, costBasis: 0, trades: 0 };
    }
    if (trade.action === "buy") {
      positions[trade.ticker].shares += trade.quantity;
      positions[trade.ticker].costBasis += trade.totalValue;
    } else {
      positions[trade.ticker].shares -= trade.quantity;
    }
    positions[trade.ticker].trades++;
  }

  const holdings = Object.entries(positions)
    .filter(([_, data]) => data.shares > 0)
    .map(([ticker, data]) => ({
      ticker,
      shares: data.shares,
      costBasis: Number(data.costBasis.toFixed(2)),
      avgPrice: Number((data.costBasis / data.shares).toFixed(2)),
      trades: data.trades,
    }));

  return jsonResponse({ holdings, totalTrades: portfolio.trades.length });
}

async function handleGetTrades(url: URL): Promise<Response> {
  const portfolio = await loadTrades();
  const ticker = url.searchParams.get("ticker");
  
  let trades = portfolio.trades;
  if (ticker) {
    trades = trades.filter((t) => t.ticker === ticker.toUpperCase());
  }
  
  // Sort by most recent first
  trades.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  
  return jsonResponse({ trades });
}

async function handleAddTrade(req: Request): Promise<Response> {
  const body = await req.json();
  const { ticker, action, quantity, pricePerShare, notes } = body;

  if (!ticker || !action || !quantity || !pricePerShare) {
    return jsonError("Missing required fields", 400);
  }

  const portfolio = await loadTrades();
  const trade = {
    id: crypto.randomUUID(),
    ticker: ticker.toUpperCase(),
    action,
    quantity: Number(quantity),
    pricePerShare: Number(pricePerShare),
    totalValue: Number(quantity) * Number(pricePerShare),
    timestamp: new Date().toISOString(),
    notes,
  };

  portfolio.trades.push(trade);
  await saveTrades(portfolio);

  return jsonResponse({ success: true, trade });
}

async function handleDeleteTrade(id: string): Promise<Response> {
  const portfolio = await loadTrades();
  const idx = portfolio.trades.findIndex((t) => t.id === id);
  
  if (idx === -1) {
    return jsonError("Trade not found", 404);
  }

  const [removed] = portfolio.trades.splice(idx, 1);
  await saveTrades(portfolio);

  return jsonResponse({ success: true, deleted: removed });
}

// ============ Market Data Handlers ============

async function handleQuote(ticker: string): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const res = await fetch(
    `${FINNHUB_BASE_URL}/quote?symbol=${ticker.toUpperCase()}&token=${apiKey}`
  );
  const data = await res.json();

  if (!data || data.c === 0) {
    return jsonError(`No data for ${ticker}`, 404);
  }

  return jsonResponse({
    ticker: ticker.toUpperCase(),
    price: data.c,
    change: Number(data.d?.toFixed(2) ?? 0),
    percentChange: Number(data.dp?.toFixed(2) ?? 0),
    high: data.h,
    low: data.l,
    open: data.o,
    prevClose: data.pc,
  });
}

async function handleMarketNews(category: string): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const res = await fetch(
    `${FINNHUB_BASE_URL}/news?category=${category}&token=${apiKey}`
  );
  const data = await res.json();

  const articles = data.slice(0, 10).map((item: {
    headline: string;
    summary: string;
    source: string;
    url: string;
    datetime: number;
  }) => ({
    headline: item.headline,
    summary: item.summary,
    source: item.source,
    url: item.url,
    datetime: new Date(item.datetime * 1000).toISOString(),
  }));

  return jsonResponse({ articles });
}

async function handleTickerNews(ticker: string): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 7);

  const res = await fetch(
    `${FINNHUB_BASE_URL}/company-news?symbol=${ticker.toUpperCase()}&from=${from.toISOString().split("T")[0]}&to=${to.toISOString().split("T")[0]}&token=${apiKey}`
  );
  const data = await res.json();

  const articles = (data || []).slice(0, 10).map((item: {
    headline: string;
    summary: string;
    source: string;
    url: string;
    datetime: number;
  }) => ({
    headline: item.headline,
    summary: item.summary,
    source: item.source,
    url: item.url,
    datetime: new Date(item.datetime * 1000).toISOString(),
  }));

  return jsonResponse({ ticker: ticker.toUpperCase(), articles });
}

async function handleProfile(ticker: string): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const res = await fetch(
    `${FINNHUB_BASE_URL}/stock/profile2?symbol=${ticker.toUpperCase()}&token=${apiKey}`
  );
  const data = await res.json();

  if (!data || !data.name) {
    return jsonError(`No profile for ${ticker}`, 404);
  }

  return jsonResponse({
    ticker: data.ticker,
    name: data.name,
    industry: data.finnhubIndustry,
    marketCap: data.marketCapitalization,
    country: data.country,
    exchange: data.exchange,
    ipo: data.ipo,
    logo: data.logo,
    weburl: data.weburl,
  });
}

async function handleResearch(ticker: string): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const symbol = ticker.toUpperCase();

  const [profileRes, quoteRes, recRes, newsRes] = await Promise.all([
    fetch(`${FINNHUB_BASE_URL}/stock/profile2?symbol=${symbol}&token=${apiKey}`),
    fetch(`${FINNHUB_BASE_URL}/quote?symbol=${symbol}&token=${apiKey}`),
    fetch(`${FINNHUB_BASE_URL}/stock/recommendation?symbol=${symbol}&token=${apiKey}`),
    (async () => {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - 7);
      const r = await fetch(
        `${FINNHUB_BASE_URL}/company-news?symbol=${symbol}&from=${from.toISOString().split("T")[0]}&to=${to.toISOString().split("T")[0]}&token=${apiKey}`
      );
      return r.json();
    })(),
  ]);

  const profile = await profileRes.json();
  const quote = await quoteRes.json();
  const recs = await recRes.json();

  // Sentiment calculation
  let sentiment = { score: 0, label: "N/A" };
  if (Array.isArray(recs) && recs.length > 0) {
    const r = recs[0];
    const total = r.strongBuy + r.buy + r.hold + r.sell + r.strongSell;
    if (total > 0) {
      const score = (r.strongBuy * 2 + r.buy - r.sell - r.strongSell * 2) / (total * 2);
      sentiment.score = Number(score.toFixed(2));
      if (score > 0.5) sentiment.label = "Bullish";
      else if (score > 0.2) sentiment.label = "Moderately Bullish";
      else if (score > -0.2) sentiment.label = "Neutral";
      else if (score > -0.5) sentiment.label = "Moderately Bearish";
      else sentiment.label = "Bearish";
    }
  }

  const news = (newsRes || []).slice(0, 5).map((n: { headline: string; source: string; datetime: number }) => ({
    headline: n.headline,
    source: n.source,
    datetime: new Date(n.datetime * 1000).toISOString(),
  }));

  return jsonResponse({
    ticker: symbol,
    company: {
      name: profile.name,
      industry: profile.finnhubIndustry,
      marketCap: profile.marketCapitalization ? `$${(profile.marketCapitalization / 1000).toFixed(2)}B` : "N/A",
      website: profile.weburl,
    },
    quote: {
      price: quote.c,
      change: Number(quote.d?.toFixed(2) ?? 0),
      percentChange: Number(quote.dp?.toFixed(2) ?? 0),
    },
    sentiment,
    recommendations: Array.isArray(recs) ? recs.slice(0, 3) : [],
    news,
  });
}

async function handleMarketSentiment(): Promise<Response> {
  const apiKey = getFinnhubApiKey();
  const indices = ["SPY", "QQQ", "DIA", "IWM"];
  const names: Record<string, string> = {
    SPY: "S&P 500",
    QQQ: "Nasdaq 100",
    DIA: "Dow Jones",
    IWM: "Russell 2000",
  };

  const data = await Promise.all(
    indices.map(async (symbol) => {
      const res = await fetch(`${FINNHUB_BASE_URL}/quote?symbol=${symbol}&token=${apiKey}`);
      const q = await res.json();
      return {
        symbol,
        name: names[symbol],
        price: q.c,
        change: Number(q.d?.toFixed(2) ?? 0),
        percentChange: Number(q.dp?.toFixed(2) ?? 0),
      };
    })
  );

  const avgChange = data.reduce((s, d) => s + d.percentChange, 0) / data.length;
  let direction = "Mixed";
  if (avgChange > 1) direction = "Strong Rally";
  else if (avgChange > 0.3) direction = "Uptrend";
  else if (avgChange > -0.3) direction = "Flat";
  else if (avgChange > -1) direction = "Downtrend";
  else direction = "Sharp Decline";

  return jsonResponse({ direction, avgChange: Number(avgChange.toFixed(2)), indices: data });
}

// ============ AI Chat Handlers ============

async function handleChat(req: Request): Promise<Response> {
  const body = await req.json();
  const { message, sessionId = "default" } = body;

  if (!message) {
    return jsonError("message required", 400);
  }

  try {
    const result = await processMessage(message, sessionId);
    return jsonResponse({ 
      response: result.response, 
      sessionId,
      toolsUsed: result.toolsUsed 
    });
  } catch (err) {
    console.error("Chat error:", err);
    return jsonError(
      err instanceof Error ? err.message : "Failed to process message",
      500
    );
  }
}

function handleChatReset(url: URL): Response {
  const sessionId = url.searchParams.get("sessionId") || "default";
  resetSession(sessionId);
  return jsonResponse({ success: true, message: "Conversation reset" });
}

// Start server
const port = 8000;
console.log(`🚀 Stock Desk running at http://localhost:${port}`);
Deno.serve({ port }, handleRequest);

