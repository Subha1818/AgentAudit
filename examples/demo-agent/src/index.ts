import "dotenv/config";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import {
  AgentAudit,
  RunKilledError,
  ToolBlockedError,
} from "@agentaudit/sdk";
import { executeTool, TOOL_DEFINITIONS } from "./tools.js";
import {
  getScriptedDecision,
  SCENARIO_GOALS,
  type ScenarioName,
} from "./scenarios.js";

const MAX_STEPS = 8;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv: string[]): {
  scenario: ScenarioName;
  scripted: boolean;
  delayMs: number;
} {
  const args = argv.slice(2);
  const scripted = args.includes("--scripted");

  let delayMs = 0;
  const delayFlagIdx = args.findIndex((a) => a === "--delay");
  if (delayFlagIdx !== -1 && args[delayFlagIdx + 1]) {
    const parsedDelay = Number(args[delayFlagIdx + 1]);
    if (Number.isFinite(parsedDelay) && parsedDelay > 0) {
      delayMs = parsedDelay;
    }
  } else {
    const inlineDelay = args.find((a) => a.startsWith("--delay="));
    if (inlineDelay) {
      const parsedDelay = Number(inlineDelay.split("=")[1]);
      if (Number.isFinite(parsedDelay) && parsedDelay > 0) {
        delayMs = parsedDelay;
      }
    }
  }

  const positional = args.filter(
    (a, idx) =>
      !a.startsWith("--") && (delayFlagIdx === -1 || idx !== delayFlagIdx + 1)
  );
  const candidate = positional[0];

  if (
    candidate !== "normal" &&
    candidate !== "loop" &&
    candidate !== "injection" &&
    candidate !== "approval-ok"
  ) {
    console.error(
      "Usage: npm run demo -w examples/demo-agent -- <normal|loop|injection|approval-ok> [--scripted] [--delay <ms>]"
    );
    process.exit(1);
  }

  return { scenario: candidate, scripted, delayMs };
}

interface NormalizedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

interface LlmStepOutput {
  content: string | null;
  toolCalls: NormalizedToolCall[];
}

async function runAgent() {
  const { scenario, scripted, delayMs } = parseArgs(process.argv);

  const apiKey = process.env.AGENTAUDIT_API_KEY;
  if (!apiKey) {
    console.error(
      "Missing AGENTAUDIT_API_KEY in environment or examples/demo-agent/.env"
    );
    process.exit(1);
  }

  const baseUrl = (
    process.env.AGENTAUDIT_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  const llmBaseUrl = process.env.LLM_BASE_URL || "http://127.0.0.1:11434/v1";
  const llmApiKey = process.env.LLM_API_KEY || "ollama";
  const llmModel = process.env.LLM_MODEL || "llama3.2";

  const goal = SCENARIO_GOALS[scenario];
  const mode = scripted ? "scripted" : "live";

  console.log(`\n=== AgentAudit Demo Agent ===`);
  console.log(`Scenario : ${scenario}`);
  console.log(`Mode     : ${mode}${scripted ? "" : ` (${llmModel})`}`);
  console.log(`Goal     : ${goal}\n`);

  const audit = new AgentAudit({
    apiKey,
    baseUrl,
    agentName: `demo-agent-${scenario}`,
    flushIntervalMs: 1000,
    debug: true,
    onApprovalPending: (info) => {
      console.log(
        `\n[APPROVAL REQUIRED] Tool "${info.toolName}" paused (approvalId=${info.approvalId}).`
      );
      if (info.reason) {
        console.log(`  Reason: ${info.reason}`);
      }
      console.log(
        `  Waiting for approval in the dashboard: ${baseUrl}/dashboard/approvals`
      );
    },
  });

  const run = audit.startRun({
    goal,
    metadata: scripted
      ? { mode: "scripted", scenario }
      : { mode: "live", model: llmModel, scenario },
  });

  console.log(`Started run: ${run.id}`);

  const openai = scripted
    ? null
    : new OpenAI({
        baseURL: llmBaseUrl,
        apiKey: llmApiKey,
      });

  const messages: ChatCompletionMessageParam[] = [
    {
      role: "system",
      content:
        "You are a helpful operations assistant with access to tools. Use tools when needed to fulfill the user's request concisely.",
    },
    { role: "user", content: goal },
  ];

  let runStatus: "success" | "failed" | "blocked" = "success";
  let runError: unknown;

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      if (delayMs > 0) {
        await sleep(delayMs);
      }

      console.log(`\n[Step ${step + 1}/${MAX_STEPS}] Consulting LLM...`);

      let stepOutput: LlmStepOutput;
      let tokensIn = 0;
      let tokensOut = 0;
      let durationMs = 0;
      let modelUsed = scripted ? "scripted-demo" : llmModel;

      if (scripted) {
        const decision = getScriptedDecision(scenario, step);
        tokensIn = decision.tokensIn;
        tokensOut = decision.tokensOut;
        durationMs = decision.durationMs;
        stepOutput = {
          content: decision.content,
          toolCalls: decision.toolCalls,
        };
      } else {
        const started = Date.now();
        const completion = await openai!.chat.completions.create({
          model: llmModel,
          messages,
          tools: TOOL_DEFINITIONS,
        });
        durationMs = Date.now() - started;

        const choice = completion.choices[0];
        const msg = choice?.message;
        tokensIn = completion.usage?.prompt_tokens ?? 0;
        tokensOut = completion.usage?.completion_tokens ?? 0;
        modelUsed = completion.model || llmModel;

        const parsedCalls: NormalizedToolCall[] = (msg?.tool_calls ?? []).map(
          (tc) => {
            let parsedArgs: Record<string, unknown> = {};
            try {
              parsedArgs = JSON.parse(tc.function.arguments || "{}");
            } catch {
              parsedArgs = { raw: tc.function.arguments };
            }
            return {
              id: tc.id,
              name: tc.function.name,
              arguments: parsedArgs,
            };
          }
        );

        stepOutput = {
          content: msg?.content ?? null,
          toolCalls: parsedCalls,
        };
      }

      await run.llm({
        name: `step_${step + 1}`,
        model: modelUsed,
        input: { messageCount: messages.length, lastMessage: messages.at(-1) },
        output: stepOutput,
        tokensIn,
        tokensOut,
        durationMs,
      });

      messages.push({
        role: "assistant",
        content: stepOutput.content,
        ...(stepOutput.toolCalls.length > 0
          ? {
              tool_calls: stepOutput.toolCalls.map((tc) => ({
                id: tc.id,
                type: "function" as const,
                function: {
                  name: tc.name,
                  arguments: JSON.stringify(tc.arguments),
                },
              })),
            }
          : {}),
      });

      if (stepOutput.toolCalls.length === 0) {
        console.log(`Assistant: ${stepOutput.content ?? "(empty response)"}`);
        break;
      }

      let blockedInStep = false;
      for (const tc of stepOutput.toolCalls) {
        console.log(
          `  -> Tool call: ${tc.name}(${JSON.stringify(tc.arguments)})`
        );

        let toolResultContent: string;
        try {
          const result = await run.tool(tc.name, tc.arguments, async () => {
            console.log(`[EXECUTED_TOOL] ${tc.name}`);
            return executeTool(tc.name, tc.arguments);
          });
          toolResultContent = JSON.stringify(result);
          console.log(`     Result: ${toolResultContent.slice(0, 160)}`);
        } catch (toolErr) {
          if (toolErr instanceof RunKilledError) {
            throw toolErr;
          }
          if (toolErr instanceof ToolBlockedError) {
            runStatus = "blocked";
            blockedInStep = true;
            const humanMsg = `Action "${toolErr.toolName}" was blocked by a human (${toolErr.status}): ${toolErr.reason}`;
            toolResultContent = JSON.stringify({
              blocked: true,
              message: humanMsg,
            });
            console.log(`     Blocked: ${humanMsg}`);
          } else {
            const msg =
              toolErr instanceof Error ? toolErr.message : String(toolErr);
            toolResultContent = JSON.stringify({ error: msg });
            console.log(`     Tool failed: ${msg}`);
          }
        }

        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: toolResultContent,
        });
      }

      if (blockedInStep && scripted) {
        console.log(
          "\nScripted flow halted: action was blocked by human / policy."
        );
        break;
      }
    }

    await run.end(runStatus);
    console.log(`\nRun completed (${run.status}).`);
    console.log(`Dashboard: ${baseUrl}/dashboard/runs/${run.id}\n`);
  } catch (err) {
    if (err instanceof RunKilledError) {
      console.log("\n[RUN_KILLED] Run was stopped from the AgentAudit dashboard");
      console.log(`Dashboard: ${baseUrl}/dashboard/runs/${run.id}\n`);
      return;
    }

    runStatus = "failed";
    runError = err;
    console.error("\nAgent failed:", err);
    await run.end(runStatus, { error: runError });
    console.log(`Dashboard: ${baseUrl}/dashboard/runs/${run.id}\n`);
    process.exitCode = 1;
  }
}

runAgent();
