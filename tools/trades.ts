import { defineTool } from "@corespeed/zypher/tools";
import z from "zod";

// File where paper trades are persisted.
const DB_FILE = "./trades.json";

type Trade = {
  id: string;
  ticker: string;
  action: "buy" | "sell";
  quantity: number;
  pricePerShare: number;
  totalValue: number;
  timestamp: string; // ISO 8601
  notes?: string;
};

type Portfolio = {
  trades: Trade[];
};

export async function loadTrades(): Promise<Portfolio> {
  try {
    const text = await Deno.readTextFile(DB_FILE);
    return JSON.parse(text);
  } catch (_e) {
    return { trades: [] };
  }
}

export async function saveTrades(portfolio: Portfolio) {
  await Deno.writeTextFile(DB_FILE, JSON.stringify(portfolio, null, 2));
}

// ----------------- ADD TRADE TOOL -----------------

export const addTradeTool = defineTool({
  name: "trade_add",
  description:
    "Record a new paper trade. Use this when the user wants to log a buy or sell transaction.",
  parameters: z.object({
    ticker: z
      .string()
      .describe("Stock ticker symbol (e.g., AAPL, TSLA, MSFT)"),
    action: z.enum(["buy", "sell"]).describe("Whether this is a buy or sell"),
    quantity: z.number().positive().describe("Number of shares"),
    pricePerShare: z
      .number()
      .positive()
      .describe("Price per share at time of trade"),
    notes: z.string().optional().describe("Optional notes about this trade"),
  }),
  execute: async ({ ticker, action, quantity, pricePerShare, notes }) => {
    const portfolio = await loadTrades();
    const id = crypto.randomUUID();
    const totalValue = quantity * pricePerShare;

    const newTrade: Trade = {
      id,
      ticker: ticker.toUpperCase(),
      action,
      quantity,
      pricePerShare,
      totalValue,
      timestamp: new Date().toISOString(),
      notes,
    };

    portfolio.trades.push(newTrade);
    await saveTrades(portfolio);

    return JSON.stringify({
      success: true,
      trade: newTrade,
      message: `Recorded ${action} of ${quantity} shares of ${ticker.toUpperCase()} at $${pricePerShare.toFixed(2)}/share (Total: $${totalValue.toFixed(2)})`,
    });
  },
});

// ----------------- GET TRADES TOOL -----------------

export const getTradesTool = defineTool({
  name: "trade_get",
  description:
    "Retrieve paper trades. Optionally filter by ticker symbol or get all trades.",
  parameters: z.object({
    ticker: z
      .string()
      .optional()
      .describe("Filter by ticker symbol (optional)"),
    id: z.string().optional().describe("Get a specific trade by ID (optional)"),
  }),
  execute: async ({ ticker, id }) => {
    const portfolio = await loadTrades();

    if (id) {
      const trade = portfolio.trades.find((t) => t.id === id);
      if (!trade) {
        throw new Error(`Trade with id ${id} not found.`);
      }
      return JSON.stringify(trade);
    }

    if (ticker) {
      const filtered = portfolio.trades.filter(
        (t) => t.ticker === ticker.toUpperCase()
      );
      return JSON.stringify({
        ticker: ticker.toUpperCase(),
        trades: filtered,
        totalTrades: filtered.length,
      });
    }

    return JSON.stringify({
      trades: portfolio.trades,
      totalTrades: portfolio.trades.length,
    });
  },
});

// ----------------- DELETE TRADE TOOL -----------------

export const deleteTradeTool = defineTool({
  name: "trade_delete",
  description: "Delete a paper trade by ID.",
  parameters: z.object({
    id: z.string().describe("Unique trade ID to delete"),
  }),
  execute: async ({ id }) => {
    const portfolio = await loadTrades();
    const idx = portfolio.trades.findIndex((t) => t.id === id);

    if (idx === -1) {
      throw new Error(`Trade with id ${id} not found.`);
    }

    const [removed] = portfolio.trades.splice(idx, 1);
    await saveTrades(portfolio);

    return JSON.stringify({
      success: true,
      deleted: removed,
      message: `Deleted trade: ${removed.action} ${removed.quantity} shares of ${removed.ticker}`,
    });
  },
});

// ----------------- PORTFOLIO SUMMARY TOOL -----------------

export const portfolioSummaryTool = defineTool({
  name: "portfolio_summary",
  description:
    "Get a summary of current paper portfolio holdings and performance. Shows net position per ticker based on all buys and sells.",
  parameters: z.object({}),
  execute: async () => {
    const portfolio = await loadTrades();

    // Calculate net positions per ticker
    const positions: Record<
      string,
      {
        shares: number;
        totalCostBasis: number;
        totalSellProceeds: number;
        trades: number;
      }
    > = {};

    for (const trade of portfolio.trades) {
      if (!positions[trade.ticker]) {
        positions[trade.ticker] = {
          shares: 0,
          totalCostBasis: 0,
          totalSellProceeds: 0,
          trades: 0,
        };
      }

      if (trade.action === "buy") {
        positions[trade.ticker].shares += trade.quantity;
        positions[trade.ticker].totalCostBasis += trade.totalValue;
      } else {
        positions[trade.ticker].shares -= trade.quantity;
        positions[trade.ticker].totalSellProceeds += trade.totalValue;
      }
      positions[trade.ticker].trades++;
    }

    const summary = Object.entries(positions).map(([ticker, data]) => ({
      ticker,
      currentShares: data.shares,
      totalCostBasis: Number(data.totalCostBasis.toFixed(2)),
      totalSellProceeds: Number(data.totalSellProceeds.toFixed(2)),
      avgCostPerShare:
        data.shares > 0
          ? Number((data.totalCostBasis / data.shares).toFixed(2))
          : 0,
      totalTrades: data.trades,
    }));

    return JSON.stringify({
      holdings: summary.filter((s) => s.currentShares > 0),
      closedPositions: summary.filter((s) => s.currentShares === 0),
      shortPositions: summary.filter((s) => s.currentShares < 0),
      totalTrades: portfolio.trades.length,
    });
  },
});

