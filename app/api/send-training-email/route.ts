import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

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

function moscowParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Moscow",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function escapeHtml(value: string) {
  const escaped: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (character) => escaped[character] ?? character);
}

export async function GET(request: Request) {
  if (!hasValidToken(request, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parts = moscowParts(new Date());
  const workout = parts.weekday === "Wed" ? "A" : parts.weekday === "Fri" ? "B" : null;
  if (!workout || parts.hour !== "13") return new Response(null, { status: 204 });

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const sender = process.env.TRAINING_EMAIL_FROM;
  const recipient = process.env.TRAINING_EMAIL_TO;
  if (!supabaseUrl || !serviceKey || !resendKey || !sender || !recipient) {
    return NextResponse.json({ error: "Email service is not fully configured." }, { status: 503 });
  }

  let planResponse: Response;
  try {
    planResponse = await fetch(
      `${supabaseUrl}/rest/v1/training_plan?id=eq.primary&select=exercises`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        cache: "no-store",
      },
    );
  } catch (error) {
    console.error("Could not reach plan storage for scheduled email:", error);
    return NextResponse.json({ error: "Could not reach plan storage." }, { status: 502 });
  }

  if (!planResponse.ok) {
    console.error("Plan storage returned status for scheduled email:", planResponse.status);
    return NextResponse.json({ error: "Could not load the training plan." }, { status: 502 });
  }

  const rows = await planResponse.json() as { exercises?: TrainingExercise[] }[];
  const exercises = rows[0]?.exercises?.filter((exercise) => exercise.workout === workout) ?? [];
  if (!exercises.length) {
    return NextResponse.json({ error: `No Workout ${workout} exercises have been synced.` }, { status: 409 });
  }

  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const dateLabel = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const title = `Workout ${workout} · ${workout === "A" ? "среда" : "пятница"}`;
  const text = [
    `${title} — ${dateLabel}`,
    "",
    ...exercises.map((exercise, index) => {
      const prescription = [
        exercise.sets ? `${exercise.sets} подхода` : "подходы не заданы",
        exercise.reps || "повторы не заданы",
        exercise.weight > 0 ? `${exercise.weight} кг` : "вес не задан",
        exercise.rest > 0 ? `отдых ${exercise.rest} сек` : "",
      ].filter(Boolean).join(" · ");
      return `${index + 1}. ${exercise.name} — ${prescription}`;
    }),
  ].join("\n");
  const html = `<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(dateLabel)}</p><ol>${exercises.map((exercise) => {
    const prescription = [
      exercise.sets ? `${exercise.sets} подхода` : "подходы не заданы",
      exercise.reps || "повторы не заданы",
      exercise.weight > 0 ? `${exercise.weight} кг` : "вес не задан",
      exercise.rest > 0 ? `отдых ${exercise.rest} сек` : "",
    ].filter(Boolean).join(" · ");
    return `<li><strong>${escapeHtml(exercise.name)}</strong><br><span>${escapeHtml(prescription)}</span></li>`;
  }).join("")}</ol></main>`;

  let emailResponse: Response;
  try {
    emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `forma-training-${date}-${workout}`,
      },
      body: JSON.stringify({
        from: sender,
        to: [recipient],
        subject: `Тренировка сегодня: ${title}`,
        text,
        html,
      }),
    });
  } catch (error) {
    console.error("Could not contact email provider:", error);
    return NextResponse.json({ error: "Could not reach the email provider." }, { status: 502 });
  }

  if (!emailResponse.ok) {
    console.error("Email provider returned status:", emailResponse.status);
    return NextResponse.json({ error: "Email provider rejected the message." }, { status: 502 });
  }

  return NextResponse.json({ sent: true, workout, date, exerciseCount: exercises.length });
}
