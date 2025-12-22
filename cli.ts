import { runAgentInTerminal } from "@corespeed/zypher";
import { createStockDeskAgent, MODEL_ID } from "./lib/agent.ts";

const agent = await createStockDeskAgent();

await runAgentInTerminal(agent, MODEL_ID);
