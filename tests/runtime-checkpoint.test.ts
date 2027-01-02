import { randomUUID } from "node:crypto";
import { Annotation, Command, END, interrupt, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { afterAll, expect, it } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";

afterAll(closePool);

const state = Annotation.Root({
  amount_idr: Annotation<number>(),
  decision: Annotation<string>(),
});

function compile(checkpointer: PostgresSaver) {
  return new StateGraph(state)
    .addNode("review", ({ amount_idr }) => ({
      decision: interrupt({ amount_idr }) as string,
    }))
    .addEdge(START, "review")
    .addEdge("review", END)
    .compile({ checkpointer });
}

it("restores a PostgreSQL interrupt in a new graph and saver instance", async () => {
  const thread = randomUUID();
  const config = { configurable: { thread_id: thread } };
  const saver = new PostgresSaver(getPool());
  try {
    await compile(saver).invoke({ amount_idr: 17300 }, config);
    const restored = compile(new PostgresSaver(getPool()));
    const paused = await restored.getState(config);
    expect(paused.next).toEqual(["review"]);
    expect(paused.values.amount_idr).toBe(17300);
    await restored.invoke(new Command({ resume: "APPROVED" }), config);
    const final = await compile(new PostgresSaver(getPool())).getState(config);
    expect(final.next).toEqual([]);
    expect(final.values).toEqual({ amount_idr: 17300, decision: "APPROVED" });
  } finally {
    await saver.deleteThread(thread);
  }
});

it("requires checkpoint migration v5 and a readable task_path before running audits", async () => {
  const { rows } = await getPool().query("SELECT max(v) AS version FROM public.checkpoint_migrations");
  expect(rows[0].version, "Run npm run db:migrate on the disposable test database").toBeGreaterThanOrEqual(5);
  await getPool().query("SELECT task_path FROM public.checkpoint_writes LIMIT 0");
});
