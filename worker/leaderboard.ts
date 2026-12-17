import { cleanName } from "../src/names.ts";
import type { Finish, Standing } from "../src/results.ts";
import { MAX_PLAYERS } from "../src/session.ts";
import { ACTIVE_LIMIT, HZ, openingPack, waveBudget, wavePace } from "../src/wave-budget.ts";

export type ScoreEnv = { SCORES: D1Database; SCORE_LIMIT: RateLimit };
export type Run = { id: string; started: number; solo?: string };
export type SoloExit = { attempt: number; result?: { run: Run; score: Finish } };
export const newRun = (): Run => ({ id: crypto.randomUUID(), started: Date.now() });
const encoder = new TextEncoder();
let signing: CryptoKey | undefined;

// A solo browser needs no room or persistent connection. Only the server
// can certify when it started. Gameplay itself still runs in the browser.
async function key(db: D1Database) {
  if (signing) return signing;
  const bytes = await db.prepare("SELECT value FROM signing_key WHERE id = 1").first<number[]>("value");
  if (!bytes) throw Error("No leaderboard key");
  return (signing = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(bytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  ));
}
async function soloTicket(db: D1Database) {
  const { id, started } = newRun();
  const body = id + "." + started;
  const signature = await crypto.subtle.sign("HMAC", await key(db), encoder.encode(body));
  return body + "." + btoa(String.fromCharCode(...new Uint8Array(signature)));
}
async function verifySolo(db: D1Database, value: unknown): Promise<Run | undefined> {
  if (typeof value !== "string" || !/^[a-f0-9-]{36}\.\d{13}\.[A-Za-z0-9+/]{43}=$/.test(value)) return;
  const [id, time, signature] = value.split(".");
  const bytes = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
  if (await crypto.subtle.verify("HMAC", await key(db), bytes, encoder.encode(id + "." + time)))
    return { id, started: Number(time) };
}

// Reject impossible scores without sending inputs or simulating a match
// on the server. Leavers may have helped clear earlier, larger waves.
export function validScore(score: Finish, elapsed: number, seats: number) {
  const { wave, kills, ticks } = score;
  if (
    !Number.isSafeInteger(wave) ||
    wave < 1 ||
    !Number.isSafeInteger(kills) ||
    kills < 0 ||
    kills > 0xffffffff ||
    !Number.isSafeInteger(ticks) ||
    // A player can skip build time and leave during the first second.
    ticks < 1 ||
    elapsed < 0 ||
    ticks > HZ * (elapsed / 1000 + 3) ||
    wave > ticks ||
    kills > ticks * ACTIVE_LIMIT ||
    wave > 1 + Math.floor(kills / waveBudget(1, 1))
  )
    return false;
  let least = 0,
    most = 0,
    earliest = 0;
  for (let i = 1; i <= wave; i++) {
    most += waveBudget(i, seats);
    const minimum = waveBudget(i, 1);
    // With no joins, even instant kills must wait for the next group.
    // Multiplayer can change its pace when players or map areas change.
    if (seats === 1) {
      const remaining = (i < wave ? minimum : kills - least) - openingPack(i, 1);
      const { batch, interval } = wavePace(i);
      if (remaining > 0) earliest += 1 + (Math.ceil(remaining / batch) - 1) * interval;
    }
    if (i < wave) least += minimum;
    if (least > kills || earliest > ticks) return false;
  }
  return kills <= most;
}

// Only the departing owner can be the last player. Keep one bounded,
// normalized row even if a browser sends an entire roster or extra fields.
export function exitScore(score: Finish, owner: number): Finish | undefined {
  if (!Array.isArray(score?.roster) || score.roster.length !== 1) return;
  const seat = score.roster[0];
  if (!Array.isArray(seat) || seat.length !== 2 || seat[0] !== owner || typeof seat[1] !== "string") return;
  const { wave, kills, ticks } = score;
  if (![wave, kills, ticks].every(Number.isSafeInteger) || wave < 1 || ticks < 1 || kills < 0) return;
  return { wave, kills, ticks, roster: [[owner, cleanName(seat[1])]] };
}

const order = "wave DESC, kills DESC, id ASC";
const top = "SELECT host, players, wave, kills, seconds FROM games ORDER BY " + order + " LIMIT 100";

// One atomic batch. Never overwrite a result on retries. Skip writes
// entirely when 1,000 older scores are already at least as good.
async function save(db: D1Database, run: Run, score: Finish, host: string, roster: Finish["roster"]) {
  const { wave, kills, ticks } = score;
  const [, , ranks] = await db.batch<{ place: number }>([
    db
      .prepare(
        `INSERT INTO games(run, wave, kills, seconds, host, players, roster, finished)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8
      WHERE NOT EXISTS (SELECT 1 FROM games WHERE (wave,kills) >= (?2,?3) LIMIT 1 OFFSET 999)
      ON CONFLICT(run) DO NOTHING`,
      )
      .bind(
        run.id,
        wave,
        kills,
        Math.floor(ticks / HZ),
        host,
        roster.length,
        JSON.stringify(roster),
        Date.now(),
      ),
    db.prepare(
      "DELETE FROM games WHERE id IN (SELECT id FROM games ORDER BY " + order + " LIMIT -1 OFFSET 1000)",
    ),
    db
      .prepare(
        "SELECT place FROM (SELECT run, row_number() OVER (ORDER BY " +
          order +
          ") AS place FROM games) WHERE run=?",
      )
      .bind(run.id),
  ]);
  return ranks.results[0]?.place ?? 0;
}

export async function recordGame(
  db: D1Database,
  run: Run,
  score: Finish,
  owner: number,
  members: Set<number>,
  seats: number,
) {
  if (!score || !Array.isArray(score.roster) || score.roster.length < 1 || score.roster.length > MAX_PLAYERS)
    return;
  const roster: Finish["roster"] = [];
  let host: string | undefined;
  const seen = new Set<number>();
  for (const seat of score.roster) {
    if (!Array.isArray(seat) || seat.length !== 2) return;
    const [id, raw] = seat;
    if (!Number.isSafeInteger(id) || !members.has(id) || seen.has(id) || typeof raw !== "string") return;
    seen.add(id);
    const name = cleanName(raw);
    if (id === owner) host = name || "P" + id;
    roster.push([id, name]);
  }
  if (!host) return;
  // A solo run can become a co-op room from the pause menu.
  if (run.solo) run = (await verifySolo(db, run.solo)) ?? run;
  if (!validScore(score, Date.now() - run.started, Math.min(seats, MAX_PLAYERS))) return;
  return save(db, run, score, host, roster);
}
const error = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const reply = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "no-store" } });
export async function leaderboard(
  request: Request,
  env: ScoreEnv,
  onExit: (id: string, exit: SoloExit) => Promise<void>,
) {
  const url = new URL(request.url);
  const start = url.pathname === "/api/run";
  const exit = url.pathname === "/api/exit";
  const read = request.method === "GET" && !start && !exit;
  if (!read && request.method !== "POST") return error(405);
  if (!read && request.headers.get("Origin") !== url.origin) return error(403);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.SCORE_LIMIT.limit({ key: (read ? "read:" : "play:") + ip })).success) return error(429);
  try {
    if (read) {
      const { results } = await env.SCORES.prepare(top).all<Standing>();
      return Response.json(results, {
        headers: { "Cache-Control": "public, max-age=15", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (start) return reply({ ticket: await soloTicket(env.SCORES) });
    const size = Number(request.headers.get("Content-Length"));
    if (size < 1 || size > 1024 || !Number.isInteger(size)) return error(413);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return error(415);
    const body = await request
      .json<{ ticket?: string; score?: Finish; attempt?: number }>()
      .catch(() => null);
    if (!body) return error(400);
    const run = await verifySolo(env.SCORES, body.ticket);
    if (!run) return error(403);
    if (exit) {
      const { attempt } = body;
      if (!attempt || !Number.isSafeInteger(attempt) || attempt < 1) return error(400);
      const pending: SoloExit = { attempt };
      if (body.score !== undefined) {
        const score = exitScore(body.score, 1);
        if (!score || !validScore(score, Date.now() - run.started, 1)) return error(400);
        pending.result = { run, score };
      }
      await onExit(run.id, pending);
      return new Response(null, { status: 204 });
    }
    if (!body.score) return error(400);
    const place = await recordGame(env.SCORES, run, body.score, 1, new Set([1]), 1);
    return place === undefined ? error(400) : reply({ place });
  } catch {
    return error(503);
  }
}
