import { defineTool } from "@corespeed/zypher/tools";
import z from "zod";

// Finnhub API for market news (free tier available)
const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";

function getFinnhubApiKey(): string | undefined {
  return Deno.env.get("FINNHUB_API_KEY");
}

type NewsArticle = {
  headline: string;
  summary: string;
  source: string;
  url: string;
  datetime: string;
  category?: string;
  related?: string;
};

// ----------------- MARKET NEWS TOOL -----------------

export const marketNewsTool = defineTool({
  name: "news_market",
  description: `Fetch today's general market news. Categories available: general, forex, crypto, merger. 
This provides a broad market overview. Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({
    category: z
      .enum(["general", "forex", "crypto", "merger"])
      .default("general")
      .describe("News category to fetch"),
    limit: z
      .number()
      .min(1)
      .max(20)
      .default(10)
      .describe("Number of articles to return (max 20)"),
  }),
  execute: async ({ category, limit }) => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    const url = `${FINNHUB_BASE_URL}/news?category=${category}&token=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch market news: ${response.statusText}`);
    }

    const data = await response.json();

    const articles: NewsArticle[] = data.slice(0, limit).map(
      (item: {
        headline: string;
        summary: string;
        source: string;
        url: string;
        datetime: number;
        category: string;
      }) => ({
        headline: item.headline,
        summary: item.summary,
        source: item.source,
        url: item.url,
        datetime: new Date(item.datetime * 1000).toISOString(),
        category: item.category,
      })
    );

    return JSON.stringify({
      category,
      fetchedAt: new Date().toISOString(),
      articles,
      count: articles.length,
    });
  },
});

// ----------------- TICKER NEWS TOOL -----------------

export const tickerNewsTool = defineTool({
  name: "news_ticker",
  description: `Fetch recent news for a specific stock ticker. 
Provides company-specific news, earnings updates, and relevant market events.
Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({
    ticker: z.string().describe("Stock ticker symbol (e.g., AAPL, TSLA, MSFT)"),
    daysBack: z
      .number()
      .min(1)
      .max(30)
      .default(7)
      .describe("How many days back to fetch news (max 30)"),
    limit: z
      .number()
      .min(1)
      .max(20)
      .default(10)
      .describe("Number of articles to return (max 20)"),
  }),
  execute: async ({ ticker, daysBack, limit }) => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - daysBack);

    const fromStr = from.toISOString().split("T")[0];
    const toStr = to.toISOString().split("T")[0];

    const url = `${FINNHUB_BASE_URL}/company-news?symbol=${ticker.toUpperCase()}&from=${fromStr}&to=${toStr}&token=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch news for ${ticker}: ${response.statusText}`
      );
    }

    const data = await response.json();

    if (!Array.isArray(data) || data.length === 0) {
      return JSON.stringify({
        ticker: ticker.toUpperCase(),
        message: `No recent news found for ${ticker.toUpperCase()} in the last ${daysBack} days.`,
        articles: [],
        count: 0,
      });
    }

    const articles: NewsArticle[] = data.slice(0, limit).map(
      (item: {
        headline: string;
        summary: string;
        source: string;
        url: string;
        datetime: number;
        related: string;
      }) => ({
        headline: item.headline,
        summary: item.summary,
        source: item.source,
        url: item.url,
        datetime: new Date(item.datetime * 1000).toISOString(),
        related: item.related,
      })
    );

    return JSON.stringify({
      ticker: ticker.toUpperCase(),
      dateRange: { from: fromStr, to: toStr },
      fetchedAt: new Date().toISOString(),
      articles,
      count: articles.length,
    });
  },
});

// ----------------- STOCK QUOTE TOOL -----------------

export const stockQuoteTool = defineTool({
  name: "stock_quote",
  description: `Get current/latest stock quote for a ticker symbol. 
Returns current price, change, percent change, high, low, open, and previous close.
Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({
    ticker: z.string().describe("Stock ticker symbol (e.g., AAPL, TSLA, MSFT)"),
  }),
  execute: async ({ ticker }) => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    const url = `${FINNHUB_BASE_URL}/quote?symbol=${ticker.toUpperCase()}&token=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch quote for ${ticker}: ${response.statusText}`
      );
    }

    const data = await response.json();

    if (!data || data.c === 0) {
      throw new Error(
        `No quote data available for ${ticker.toUpperCase()}. Check if the ticker is valid.`
      );
    }

    return JSON.stringify({
      ticker: ticker.toUpperCase(),
      currentPrice: data.c,
      change: Number(data.d?.toFixed(2) ?? 0),
      percentChange: Number(data.dp?.toFixed(2) ?? 0),
      high: data.h,
      low: data.l,
      open: data.o,
      previousClose: data.pc,
      timestamp: new Date(data.t * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
    });
  },
});

// ----------------- COMPANY PROFILE TOOL -----------------

export const companyProfileTool = defineTool({
  name: "company_profile",
  description: `Get company profile/background information for a ticker.
Returns company name, industry, market cap, exchange, and other fundamental data.
Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({
    ticker: z.string().describe("Stock ticker symbol (e.g., AAPL, TSLA, MSFT)"),
  }),
  execute: async ({ ticker }) => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    const url = `${FINNHUB_BASE_URL}/stock/profile2?symbol=${ticker.toUpperCase()}&token=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch profile for ${ticker}: ${response.statusText}`
      );
    }

    const data = await response.json();

    if (!data || !data.name) {
      throw new Error(
        `No company profile found for ${ticker.toUpperCase()}. Check if the ticker is valid.`
      );
    }

    return JSON.stringify({
      ticker: data.ticker,
      name: data.name,
      country: data.country,
      currency: data.currency,
      exchange: data.exchange,
      industry: data.finnhubIndustry,
      ipo: data.ipo,
      logo: data.logo,
      marketCap: data.marketCapitalization,
      shareOutstanding: data.shareOutstanding,
      weburl: data.weburl,
      phone: data.phone,
      fetchedAt: new Date().toISOString(),
    });
  },
});

