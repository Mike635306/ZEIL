import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

type TrainingExercise = {
  name: string;
  workout: "A" | "B";
  sets: number;
  reps: string;
  weight: number;
  rest: number;
};

function hasValidToken(request: Request, expected: string | undefined) {
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || !provided) return false;
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateExercises(value: unknown): TrainingExercise[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;

  const exercises: TrainingExercise[] = [];
  for (const candidate of value) {
    if (!isRecord(candidate)) return null;
    const { name, workout, sets, reps, weight, rest } = candidate;
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 100 ||
      (workout !== "A" && workout !== "B") ||
      typeof sets !== "number" ||
      !Number.isInteger(sets) ||
      sets < 0 ||
      sets > 20 ||
      typeof reps !== "string" ||
      reps.length > 40 ||
      typeof weight !== "number" ||
      !Number.isFinite(weight) ||
      weight < 0 ||
      weight > 1000 ||
      typeof rest !== "number" ||
      !Number.isInteger(rest) ||
      rest < 0 ||
      rest > 3600
    ) return null;

    exercises.push({ name: name.trim(), workout, sets, reps, weight, rest });
  }
  return exercises;
}

export async function PUT(request: Request) {
  if (!hasValidToken(request, process.env.TRAINING_SYNC_TOKEN)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Plan storage is not configured." }, { status: 503 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Invalid plan payload." }, { status: 400 });
  }

  const exercises = validateExercises(payload.exercises);
  if (!exercises) {
    return NextResponse.json({ error: "Exercise list is invalid." }, { status: 400 });
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/rest/v1/training_plan?on_conflict=id`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({ id: "primary", exercises, updated_at: new Date().toISOString() }),
      cache: "no-store",
    });
  } catch (error) {
    console.error("Training plan sync request failed:", error);
    return NextResponse.json({ error: "Could not reach plan storage." }, { status: 502 });
  }

  if (!response.ok) {
    console.error("Training plan storage returned status:", response.status);
    return NextResponse.json({ error: "Plan storage rejected the update." }, { status: 502 });
  }

  return NextResponse.json({ synced: true, count: exercises.length });
}
