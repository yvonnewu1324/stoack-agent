# StockDesk AI Agent

An AI-powered stock ssistant with paper trading capabilities. Built with Deno and Zypher Agent Library.

## Features

- **Market News**  
  Fetch real time market and company specific news for any ticker, summarizing key catalysts driving today’s price movements.

- **Trading Tracker**  
  Record simulated buy/sell trades, view portfolio holdings and trade history, and track performance with cost basis and average prices.

- **Stock Analysis**  
  Provide stock analysis by combining recent news, company context, sentiment, and risks.

## Example Queries
- "What's the latest news on AAPL?"
- "Show me my portfolio"
- "Record a buy of 10 shares of TSLA at $250"
- "What should I know about investing in NVDA?"
- "Compare AAPL, MSFT, and GOOGL"
- "What's the current market sentiment?"

## Prerequisites

- [Deno](https://deno.com/)
- API Keys:
  - **ANTHROPIC_API_KEY**: Get from [Anthropic Console](https://console.anthropic.com/)
  - **FINNHUB_API_KEY**: Get a free API key from [Finnhub](https://finnhub.io/)

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd stock-agent
```

2. Add Zypher Agent
```bash
deno add jsr:@zypher/agent
deno add npm:rxjs-for-await
```

3. Create a `.env` file in the project root:
```bash
ANTHROPIC_API_KEY=your_anthropic_api_key_here
FINNHUB_API_KEY=your_finnhub_api_key_here
```

## Usage

### CLI Mode

Run the interactive terminal chat interface:

```bash
deno task cli
```

Or with auto-reload for development:

```bash
deno task cli:dev
```

### Web Mode

Start the web server:

```bash
deno task web
```

Or with auto-reload for development:

```bash
deno task web:dev
```

The web interface will be available at `http://localhost:8000`

## Project Structure

```
stock-agent/
├── cli.ts                # CLI entry point
├── server.ts             # Web server entry point
├── deno.json             # Deno configuration and tasks
├── lib/
│   ├── agent.ts          # Agent configuration and setup
│   └── web-session.ts    # Web session management
├── tools/
│   ├── trades.ts         # Trading tools
│   ├── news.ts           # Market news tools
│   ├── research.ts       # Research tools
│   └── timezone.ts       # Time utility tools
├── static/
│   └── index.html        # Web UI
└── trades.json           # Trades db
```


## Important Disclaimers

**This is for educational and paper trading purposes only.**

- The AI assistant provides research and information, **NOT financial advice**
- Always conduct your own due diligence before making investment decisions

