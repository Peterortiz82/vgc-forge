import { z } from "zod";
import {
  gradeScenario,
  positionFor,
  type ScenarioSpec,
} from "@/lib/arena/scenarios";
import { getScenario, recordAttempt } from "@/lib/user/battles";
import { requireUserApi } from "@/server/session";

/**
 * One puzzle: fetch the position, or submit an answer for grading.
 *
 * The position is rebuilt from the stored pointer on every request rather than
 * kept anywhere, so a puzzle can never drift out of sync with the engine.
 */

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const scenario = await getScenario(auth.user.id, id);
  if (!scenario) return Response.json({ error: "Not found." }, { status: 404 });
  const view = positionFor(scenario.spec as unknown as ScenarioSpec);
  if (!view)
    return Response.json(
      {
        error:
          "This puzzle no longer rebuilds — the simulator has changed since it was saved.",
      },
      { status: 409 },
    );
  return Response.json({
    scenario: {
      id: scenario.id,
      label: scenario.label,
      difficulty: scenario.difficulty,
      turn: scenario.turn,
    },
    view,
  });
}

const answerSchema = z.object({
  command: z.string().min(1).max(120),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const scenario = await getScenario(auth.user.id, id);
  if (!scenario) return Response.json({ error: "Not found." }, { status: 404 });
  const parsed = answerSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success)
    return Response.json({ error: "Invalid answer." }, { status: 400 });

  const spec = scenario.spec as unknown as ScenarioSpec;
  const view = positionFor(spec);
  if (!view)
    return Response.json(
      { error: "This puzzle no longer rebuilds." },
      { status: 409 },
    );

  const grade = gradeScenario(
    view,
    parsed.data.command,
    spec.history.filter((choice) => choice.startsWith("p2|")),
  );
  await recordAttempt(auth.user.id, {
    kind: "scenario",
    datasetId: scenario.datasetId,
    scenarioId: scenario.id,
    prompt: { label: scenario.label, turn: scenario.turn },
    answer: { command: parsed.data.command },
    score: grade.score,
    feedback: [
      {
        headline: grade.headline,
        rank: grade.rank,
        regret: grade.regret,
        best: grade.best.command,
        bestSummary: grade.best.summary,
      },
    ],
  });
  return Response.json({ grade });
}
