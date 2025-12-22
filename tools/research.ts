import { defineTool } from "@corespeed/zypher/tools";
import z from "zod";

const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";

function getFinnhubApiKey(): string | undefined {
  return Deno.env.get("FINNHUB_API_KEY");
}

// ----------------- STOCK RESEARCH TOOL -----------------

export const stockResearchTool = defineTool({
  name: "research_stock",
  description: `Comprehensive research tool for a stock ticker. Gathers:
- Company profile and fundamentals
- Recent news and market sentiment drivers
- Current price and performance
- Analyst recommendations

Use this to help answer "what should I buy?" questions. The agent should then synthesize this data into pros/cons/risks analysis.
This is a RESEARCH tool, not financial advice. Always remind users to do their own due diligence.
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

    const symbol = ticker.toUpperCase();

    // Fetch all data in parallel
    const [profileRes, quoteRes, newsRes, recommendationRes, peersRes] =
      await Promise.all([
        fetch(
          `${FINNHUB_BASE_URL}/stock/profile2?symbol=${symbol}&token=${apiKey}`
        ),
        fetch(`${FINNHUB_BASE_URL}/quote?symbol=${symbol}&token=${apiKey}`),
        fetchRecentNews(symbol, apiKey),
        fetch(
          `${FINNHUB_BASE_URL}/stock/recommendation?symbol=${symbol}&token=${apiKey}`
        ),
        fetch(
          `${FINNHUB_BASE_URL}/stock/peers?symbol=${symbol}&token=${apiKey}`
        ),
      ]);

    const profile = await profileRes.json();
    const quote = await quoteRes.json();
    const recommendations = await recommendationRes.json();
    const peers = await peersRes.json();

    // Validate we have data
    if (!profile || !profile.name) {
      throw new Error(
        `Could not find company data for ${symbol}. Please verify the ticker symbol.`
      );
    }

    // Process recommendations for trend analysis
    const recentRecs = Array.isArray(recommendations)
      ? recommendations.slice(0, 3)
      : [];
    const recSummary = recentRecs.map(
      (r: {
        period: string;
        strongBuy: number;
        buy: number;
        hold: number;
        sell: number;
        strongSell: number;
      }) => ({
        period: r.period,
        strongBuy: r.strongBuy,
        buy: r.buy,
        hold: r.hold,
        sell: r.sell,
        strongSell: r.strongSell,
        totalAnalysts:
          r.strongBuy + r.buy + r.hold + r.sell + r.strongSell,
      })
    );

    // Compute a simple sentiment score from latest recommendations
    let sentimentScore = null;
    let sentimentLabel = "N/A";
    if (recentRecs.length > 0) {
      const latest = recentRecs[0];
      const total =
        latest.strongBuy +
        latest.buy +
        latest.hold +
        latest.sell +
        latest.strongSell;
      if (total > 0) {
        // Score from -1 (all strong sell) to +1 (all strong buy)
        sentimentScore =
          (latest.strongBuy * 2 +
            latest.buy * 1 +
            latest.hold * 0 +
            latest.sell * -1 +
            latest.strongSell * -2) /
          (total * 2);
        sentimentScore = Number(sentimentScore.toFixed(2));

        if (sentimentScore > 0.5) sentimentLabel = "Bullish";
        else if (sentimentScore > 0.2) sentimentLabel = "Moderately Bullish";
        else if (sentimentScore > -0.2) sentimentLabel = "Neutral";
        else if (sentimentScore > -0.5) sentimentLabel = "Moderately Bearish";
        else sentimentLabel = "Bearish";
      }
    }

    return JSON.stringify({
      ticker: symbol,
      company: {
        name: profile.name,
        industry: profile.finnhubIndustry,
        country: profile.country,
        exchange: profile.exchange,
        marketCap: profile.marketCapitalization
          ? `$${(profile.marketCapitalization / 1000).toFixed(2)}B`
          : "N/A",
        website: profile.weburl,
        ipoDate: profile.ipo,
      },
      currentPrice: {
        price: quote.c,
        change: Number(quote.d?.toFixed(2) ?? 0),
        percentChange: Number(quote.dp?.toFixed(2) ?? 0),
        dayHigh: quote.h,
        dayLow: quote.l,
        open: quote.o,
        previousClose: quote.pc,
      },
      analystSentiment: {
        score: sentimentScore,
        label: sentimentLabel,
        recentRecommendations: recSummary,
      },
      recentNews: newsRes,
      peers: Array.isArray(peers) ? peers.slice(0, 5) : [],
      researchNote:
        "This is research data only, NOT financial advice. Always conduct your own due diligence before making investment decisions.",
      fetchedAt: new Date().toISOString(),
    });
  },
});

async function fetchRecentNews(
  symbol: string,
  apiKey: string
): Promise<{ headline: string; summary: string; source: string; datetime: string }[]> {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 7);

  const fromStr = from.toISOString().split("T")[0];
  const toStr = to.toISOString().split("T")[0];

  const response = await fetch(
    `${FINNHUB_BASE_URL}/company-news?symbol=${symbol}&from=${fromStr}&to=${toStr}&token=${apiKey}`
  );

  if (!response.ok) {
    return [];
  }

  const data = await response.json();
  if (!Array.isArray(data)) return [];

  return data.slice(0, 5).map(
    (item: {
      headline: string;
      summary: string;
      source: string;
      datetime: number;
    }) => ({
      headline: item.headline,
      summary:
        item.summary.length > 200
          ? item.summary.substring(0, 200) + "..."
          : item.summary,
      source: item.source,
      datetime: new Date(item.datetime * 1000).toISOString(),
    })
  );
}

// ----------------- COMPARE STOCKS TOOL -----------------

export const compareStocksTool = defineTool({
  name: "research_compare",
  description: `Compare multiple stocks side by side. Useful when user asks "what should I buy?" 
and wants to see different options. Returns comparative data for up to 5 tickers.
Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({
    tickers: z
      .array(z.string())
      .min(2)
      .max(5)
      .describe("Array of 2-5 ticker symbols to compare"),
  }),
  execute: async ({ tickers }) => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    const comparisons = await Promise.all(
      tickers.map(async (ticker) => {
        const symbol = ticker.toUpperCase();

        try {
          const [profileRes, quoteRes, recRes] = await Promise.all([
            fetch(
              `${FINNHUB_BASE_URL}/stock/profile2?symbol=${symbol}&token=${apiKey}`
            ),
            fetch(`${FINNHUB_BASE_URL}/quote?symbol=${symbol}&token=${apiKey}`),
            fetch(
              `${FINNHUB_BASE_URL}/stock/recommendation?symbol=${symbol}&token=${apiKey}`
            ),
          ]);

          const profile = await profileRes.json();
          const quote = await quoteRes.json();
          const recs = await recRes.json();

          // Compute sentiment
          let sentimentLabel = "N/A";
          if (Array.isArray(recs) && recs.length > 0) {
            const latest = recs[0];
            const total =
              latest.strongBuy +
              latest.buy +
              latest.hold +
              latest.sell +
              latest.strongSell;
            if (total > 0) {
              const score =
                (latest.strongBuy * 2 +
                  latest.buy * 1 +
                  latest.sell * -1 +
                  latest.strongSell * -2) /
                (total * 2);
              if (score > 0.5) sentimentLabel = "Bullish";
              else if (score > 0.2) sentimentLabel = "Mod. Bullish";
              else if (score > -0.2) sentimentLabel = "Neutral";
              else if (score > -0.5) sentimentLabel = "Mod. Bearish";
              else sentimentLabel = "Bearish";
            }
          }

          return {
            ticker: symbol,
            name: profile.name || symbol,
            industry: profile.finnhubIndustry || "N/A",
            marketCap: profile.marketCapitalization
              ? `$${(profile.marketCapitalization / 1000).toFixed(2)}B`
              : "N/A",
            price: quote.c || 0,
            dayChange: Number(quote.dp?.toFixed(2) ?? 0),
            analystSentiment: sentimentLabel,
          };
        } catch {
          return {
            ticker: symbol,
            error: `Could not fetch data for ${symbol}`,
          };
        }
      })
    );

    return JSON.stringify({
      comparison: comparisons,
      note: "This is research data only, NOT financial advice. Compare fundamentals, growth prospects, and risk tolerance before investing.",
      fetchedAt: new Date().toISOString(),
    });
  },
});

// ----------------- MARKET SENTIMENT TOOL -----------------

export const marketSentimentTool = defineTool({
  name: "research_market_sentiment",
  description: `Get overall market sentiment and major indices performance.
Useful for understanding if it's a good time to invest in general.
Requires FINNHUB_API_KEY environment variable.`,
  parameters: z.object({}),
  execute: async () => {
    const apiKey = getFinnhubApiKey();
    if (!apiKey) {
      throw new Error(
        "FINNHUB_API_KEY environment variable is required. Get a free API key at https://finnhub.io/"
      );
    }

    // Fetch major index data
    const indices = ["SPY", "QQQ", "DIA", "IWM"]; // S&P 500, Nasdaq, Dow, Russell 2000
    const indexNames: Record<string, string> = {
      SPY: "S&P 500 (SPY)",
      QQQ: "Nasdaq 100 (QQQ)",
      DIA: "Dow Jones (DIA)",
      IWM: "Russell 2000 (IWM)",
    };

    const [indexData, marketNews] = await Promise.all([
      Promise.all(
        indices.map(async (symbol) => {
          const res = await fetch(
            `${FINNHUB_BASE_URL}/quote?symbol=${symbol}&token=${apiKey}`
          );
          const data = await res.json();
          return {
            symbol,
            name: indexNames[symbol],
            price: data.c,
            change: Number(data.d?.toFixed(2) ?? 0),
            percentChange: Number(data.dp?.toFixed(2) ?? 0),
          };
        })
      ),
      (async () => {
        const res = await fetch(
          `${FINNHUB_BASE_URL}/news?category=general&token=${apiKey}`
        );
        const news = await res.json();
        return news.slice(0, 3).map(
          (n: { headline: string; source: string; datetime: number }) => ({
            headline: n.headline,
            source: n.source,
            datetime: new Date(n.datetime * 1000).toISOString(),
          })
        );
      })(),
    ]);

    // Compute overall market direction
    const avgChange =
      indexData.reduce((sum, idx) => sum + idx.percentChange, 0) /
      indexData.length;
    let marketDirection = "Mixed";
    if (avgChange > 1) marketDirection = "Strong Rally";
    else if (avgChange > 0.3) marketDirection = "Uptrend";
    else if (avgChange > -0.3) marketDirection = "Flat";
    else if (avgChange > -1) marketDirection = "Downtrend";
    else marketDirection = "Sharp Decline";

    return JSON.stringify({
      marketOverview: {
        direction: marketDirection,
        averageChange: Number(avgChange.toFixed(2)),
        indices: indexData,
      },
      topHeadlines: marketNews,
      note: "Market conditions can change rapidly. This is a snapshot, not a prediction.",
      fetchedAt: new Date().toISOString(),
    });
  },
});

