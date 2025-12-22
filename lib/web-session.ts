import { ZypherAgent } from "@corespeed/zypher";
import { eachValueFrom } from "npm:rxjs-for-await@1";
import { createStockDeskAgent, MODEL_ID } from "./agent.ts";

// Session storage for agents
const sessions: Map<string, ZypherAgent> = new Map();

async function getOrCreateSession(sessionId: string): Promise<ZypherAgent> {
  let agent = sessions.get(sessionId);
  if (!agent) {
    agent = await createStockDeskAgent();
    sessions.set(sessionId, agent);
  }
  return agent;
}

export async function processMessage(
  message: string,
  sessionId: string = "default"
): Promise<string> {
  const agent = await getOrCreateSession(sessionId);
  
  const taskObservable = agent.runTask(message, MODEL_ID);
  
  // Collect only meaningful text from events
  const textParts: string[] = [];
  
  for await (const event of eachValueFrom(taskObservable)) {
    // deno-lint-ignore no-explicit-any
    const evt = event as any;
    
    // Only capture actual text content, skip undefined/null
    if (evt.type === "textDelta" && typeof evt.textDelta === "string" && evt.textDelta) {
      textParts.push(evt.textDelta);
    }
  }
  
  // Wait for completion
  await agent.wait();
  
  // Join all text parts
  const responseText = textParts.join("");
  
  // If no streaming text, try to get from messages
  if (!responseText) {
    const messages = agent.messages;
    if (messages && messages.length > 0) {
      const lastMessage = messages[messages.length - 1];
      // deno-lint-ignore no-explicit-any
      const content = (lastMessage as any).content;
      if (Array.isArray(content)) {
        const texts = content
          .filter((block: { type: string }) => block.type === "text")
          .map((block: { text: string }) => block.text)
          .filter(Boolean);
        return texts.join("\n") || "Request processed.";
      }
    }
    return "Request processed.";
  }
  
  return responseText;
}

export function resetSession(sessionId: string = "default"): void {
  const agent = sessions.get(sessionId);
  if (agent) {
    agent.clearMessages();
  }
  sessions.delete(sessionId);
}

