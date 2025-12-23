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
): Promise<{ response: string; toolsUsed: string[] }> {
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
  
  // Check agent messages for tool calls
  const toolsUsed = new Set<string>();
  const messages = agent.messages;
  
  if (messages && messages.length > 0) {
    // Check all messages for tool usage
    for (const msg of messages) {
      // deno-lint-ignore no-explicit-any
      const content = (msg as any).content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_use") {
            const toolName = block.name || block.tool_name;
            if (toolName) {
              toolsUsed.add(toolName);
            }
          }
        }
      }
    }
  }
  
  // Join all text parts
  const responseText = textParts.join("");
  
  // If no streaming text, try to get from messages
  if (!responseText && messages && messages.length > 0) {
    const lastMessage = messages[messages.length - 1];
    // deno-lint-ignore no-explicit-any
    const content = (lastMessage as any).content;
    if (Array.isArray(content)) {
      const texts = content
        .filter((block: { type: string }) => block.type === "text")
        .map((block: { text: string }) => block.text)
        .filter(Boolean);
      const finalText = texts.join("\n") || "Request processed.";
      return { response: finalText, toolsUsed: Array.from(toolsUsed) };
    }
    return { response: "Request processed.", toolsUsed: Array.from(toolsUsed) };
  }
  
  return { response: responseText, toolsUsed: Array.from(toolsUsed) };
}

export function resetSession(sessionId: string = "default"): void {
  const agent = sessions.get(sessionId);
  if (agent) {
    agent.clearMessages();
  }
  sessions.delete(sessionId);
}

