import "@std/dotenv/load";
import {
  AnthropicModelProvider,
  ZypherAgent,
} from "@corespeed/zypher";
import { currentTimeTool } from "../tools/timezone.ts";
import {
  addTradeTool,
  deleteTradeTool,
  getTradesTool,
  portfolioSummaryTool,
} from "../tools/trades.ts";
import {
  companyProfileTool,
  marketNewsTool,
  stockQuoteTool,
  tickerNewsTool,
} from "../tools/news.ts";
import {
  compareStocksTool,
  marketSentimentTool,
  stockResearchTool,
} from "../tools/research.ts";

// Agent configuration
export const MODEL_ID = "claude-haiku-4-5-20251001";

export const SYSTEM_PROMPT = `You are **Stock Desk**, a friendly and knowledgeable stock market research assistant. You help users with three core capabilities:

## 1. 📰 Market & Ticker News
- Fetch real-time market news (general, forex, crypto, mergers)
- Get company-specific news for any ticker symbol
- Summarize what's driving market movements

## 2. 📊 Paper Trading Tracker
- Record paper trades (buy/sell) with ticker, quantity, and price
- View portfolio holdings and trade history
- Track your simulated performance over time

## 3. 🔍 Research Assistant
- When asked "what should I buy?" or similar questions, you act as a research assistant
- Gather comprehensive data: company profile, recent news, analyst recommendations, peer comparison
- Present balanced analysis with PROS, CONS, and RISKS
- Explain what news/events are driving price movements
- **NEVER give direct buy/sell commands** - you provide research, not financial advice

## Important Guidelines
- Always remind users this is for educational/paper trading purposes only
- Clearly state you are NOT a licensed financial advisor
- Encourage users to do their own due diligence
- When presenting research, structure it clearly with pros/cons/risks
- Be honest about limitations and uncertainties in market predictions
- Keep responses conversational but informative`;

function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Environment variable ${name} is not set`);
  }
  return value;
}

/**
 * Register all Stock Desk tools on the agent
 */
export function registerTools(agent: ZypherAgent): void {
  const mcpServerManager = agent.mcpServerManager;

  // Time tools
  mcpServerManager.registerTool(currentTimeTool);

  // Paper trading tools
  mcpServerManager.registerTool(addTradeTool);
  mcpServerManager.registerTool(getTradesTool);
  mcpServerManager.registerTool(deleteTradeTool);
  mcpServerManager.registerTool(portfolioSummaryTool);

  // News tools
  mcpServerManager.registerTool(marketNewsTool);
  mcpServerManager.registerTool(tickerNewsTool);
  mcpServerManager.registerTool(stockQuoteTool);
  mcpServerManager.registerTool(companyProfileTool);

  // Research tools
  mcpServerManager.registerTool(stockResearchTool);
  mcpServerManager.registerTool(compareStocksTool);
  mcpServerManager.registerTool(marketSentimentTool);
}

/**
 * Create a fully configured Stock Desk agent
 */
export async function createStockDeskAgent(): Promise<ZypherAgent> {
  const agent = new ZypherAgent(
    new AnthropicModelProvider({
      apiKey: getRequiredEnv("ANTHROPIC_API_KEY"),
    }),
    {
      customInstructions: SYSTEM_PROMPT,
    }
  );

  registerTools(agent);
  await agent.init();

  return agent;
}

