import { supabaseAdmin, supabasePublic } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import {
  CLOSED_STATUSES,
  FINISHED_STATUSES,
  LIVE_STATUSES,
  matchSlug,
  type BroadcasterDTO,
  type CompetitionDTO,
  type EventDTO,
  type FixtureDTO,
  type H2HItem,
  type LineupDTO,
  type LineupPlayer,
  type LiveExtras,
  type ScorerDTO,
  type StandingRow,
} from "./football.types";

const API = "https://v3.football.api-sports.io";
type FixtureRow = Database["public"]["Tables"]["fixtures"]["Row"];
type CompetitionRow = Database["public"]["Tables"]["competitions"]["Row"];

interface ApiTeam {
  id: number;
  name: string;
  logo?: string | null;
}
interface ApiEvent {
  time?: { elapsed?: number | null; extra?: number | null };
  team?: { id?: number | null };
  player?: { name?: string | null };
  assist?: { name?: string | null };
  type?: string | null;
  detail?: string | null;
}
interface ApiLineupPlayer {
  player?: { name?: string | null; number?: number | null; pos?: string | null };
}
interface ApiFixture {
  fixture: {
    id: number;
    date: string;
    venue?: { name?: string | null } | null;
    status: { short: string; elapsed: number | null };
  };
  league: { id: number; season: number; round?: string | null };
  teams: { home: ApiTeam; away: ApiTeam };
  goals: { home: number | null; away: number | null };
  events?: ApiEvent[] | null;
  statistics?: { team?: { id?: number }; statistics?: { type: string; value: unknown }[] }[] | null;
  lineups?:
    | {
        team?: { id?: number };
        formation?: string | null;
        coach?: { name?: string | null };
        startXI?: ApiLineupPlayer[];
        substitutes?: ApiLineupPlayer[];
      }[]
    | null;
}

export function isConfigured(): boolean {
  return Boolean(process.env["API_FOOTBALL_KEY"]);
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function apiRaw(path: string, params: Record<string, string | number>): Promise<unknown> {
  const key = process.env["API_FOOTBALL_KEY"];
  if (!key) throw new Error("API key is not configured");
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let ok = false;
  let error: string | null = null;
  try {
    const res = await fetch(url, {
      headers: { "x-apisports-key": key },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { errors?: unknown; response?: unknown };
    const errs = json.errors;
    if (errs && typeof errs === "object" && Object.keys(errs).length > 0) {
      throw new Error(JSON.stringify(errs).slice(0, 300));
    }
    ok = true;
    return json.response;
  } catch (e) {
    error = message(e);
    throw e;
  } finally {
    const endpoint = `${path}?${Object.keys(params).join("&")}`;
    await supabaseAdmin.from("api_sync_log").insert({ endpoint, ok, error });
    if (Math.random() < 0.02) {
      const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
      await supabaseAdmin.from("api_sync_log").delete().lt("created_at", cutoff);
    }
  }
}

async function apiList<T>(path: string, params: Record<string, string | number>): Promise<T[]> {
  const response = await apiRaw(path, params);
  return Array.isArray(response) ? (response as T[]) : [];
}

export async function apiStatus(): Promise<{ plan: string; used: number | null; limit: number | null }> {
  const r = (await apiRaw("/status", {})) as {
    subscription?: { plan?: string };
    requests?: { current?: number; limit_day?: number };
  } | null;
  return {
    plan: r?.subscription?.plan ?? "",
    used: r?.requests?.current ?? null,
    limit: r?.requests?.limit_day ?? null,
  };
}

/** Runs refresh only when the cached copy is older than ttl and nobody else is refreshing it. */
async function ensureFresh(key: string, ttlSeconds: number, refresh: () => Promise<unknown>) {
  if (!isConfigured()) return;
  const { data: claimed, error } = await supabaseAdmin.rpc("claim_refresh", {
    _key: key,
    _ttl_seconds: ttlSeconds,
  });
  if (error || !claimed) return;
  const now = new Date().toISOString();
  try {
    const payload = await refresh();
    await supabaseAdmin
      .from("api_cache")
      .update({
        fetched_at: now,
        locked_until: null,
        ok: true,
        error: null,
        payload: (payload ?? null) as Database["public"]["Tables"]["api_cache"]["Update"]["payload"],
      })
      .eq("key", key);
  } catch (e) {
    console.error(`[football] refresh failed for ${key}:`, message(e));
    await supabaseAdmin
      .from("api_cache")
      .update({ fetched_at: now, locked_until: null, ok: false, error: message(e) })
      .eq("key", key);
  }
}

async function cachedPayload<T>(key: string): Promise<T | null> {
  const { data } = await supabaseAdmin.from("api_cache").select("payload").eq("key", key).maybeSingle();
  return (data?.payload ?? null) as T | null;
}

async function followedCompetitions(): Promise<Map<number, number>> {
  const { data } = await supabasePublic.from("competitions").select("id, season").eq("published", true);
  return new Map((data ?? []).map((c) => [c.id, c.season]));
}

function toEventRows(fixtureId: number, events: ApiEvent[]) {
  return events.map((e, i) => ({
    fixture_id: fixtureId,
    sort_index: i,
    minute: e.time?.elapsed ?? null,
    extra_minute: e.time?.extra ?? null,
    team_id: e.team?.id ?? null,
    player: e.player?.name ?? "",
    assist: e.assist?.name ?? "",
    type: e.type ?? "",
    detail: e.detail ?? "",
  }));
}

async function replaceEvents(fixtureId: number, events: ApiEvent[]) {
  await supabaseAdmin.from("match_events").delete().eq("fixture_id", fixtureId);
  if (events.length > 0) await supabaseAdmin.from("match_events").insert(toEventRows(fixtureId, events));
}

async function upsertFixtures(list: ApiFixture[], followed: Map<number, number>): Promise<ApiFixture[]> {
  const kept = list.filter((f) => followed.has(f.league.id));
  if (kept.length === 0) return kept;
  const now = new Date().toISOString();
  const teams = new Map<number, { id: number; name: string; logo_url: string; updated_at: string }>();
  for (const f of kept) {
    for (const t of [f.teams.home, f.teams.away]) {
      teams.set(t.id, { id: t.id, name: t.name, logo_url: t.logo ?? "", updated_at: now });
    }
  }
  await supabaseAdmin.from("teams").upsert([...teams.values()]);
  const { error } = await supabaseAdmin.from("fixtures").upsert(
    kept.map((f) => ({
      id: f.fixture.id,
      competition_id: f.league.id,
      season: f.league.season,
      round: f.league.round ?? "",
      kickoff_at: f.fixture.date,
      status_short: f.fixture.status.short,
      elapsed: f.fixture.status.elapsed,
      home_team_id: f.teams.home.id,
      away_team_id: f.teams.away.id,
      home_name: f.teams.home.name,
      away_name: f.teams.away.name,
      home_logo: f.teams.home.logo ?? "",
      away_logo: f.teams.away.logo ?? "",
      home_goals: f.goals.home,
      away_goals: f.goals.away,
      venue: f.fixture.venue?.name ?? "",
      synced_at: now,
    })),
  );
  if (error) throw new Error(error.message);
  return kept;
}

function utcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function ttlForDate(date: string): number {
  const today = utcDate(new Date());
  if (date === today) return 600;
  if (date > today) return 6 * 3600;
  const ageDays = (Date.parse(today) - Date.parse(date)) / 86_400_000;
  return ageDays <= 1 ? 3 * 3600 : 7 * 86_400;
}

async function syncDate(date: string) {
  const followed = await followedCompetitions();
  const list = await apiList<ApiFixture>("/fixtures", { date, timezone: "UTC" });
  await upsertFixtures(list, followed);
  return null;
}

async function syncLive() {
  const followed = await followedCompetitions();
  if (followed.size === 0) return null;
  const list = await apiList<ApiFixture>("/fixtures", { live: [...followed.keys()].join("-") });
  const kept = await upsertFixtures(list, followed);
  for (const f of kept) await replaceEvents(f.fixture.id, f.events ?? []);
  // Matches the provider no longer reports as live need one last update to their final state.
  const liveIds = new Set(kept.map((f) => f.fixture.id));
  const { data: stale } = await supabaseAdmin
    .from("fixtures")
    .select("id")
    .in("status_short", LIVE_STATUSES)
    .limit(50);
  const staleIds = (stale ?? []).map((r) => r.id).filter((id) => !liveIds.has(id)).slice(0, 20);
  if (staleIds.length > 0) {
    const ended = await apiList<ApiFixture>("/fixtures", { ids: staleIds.join("-") });
    const keptEnded = await upsertFixtures(ended, followed);
    for (const f of keptEnded) await replaceEvents(f.fixture.id, f.events ?? []);
  }
  return null;
}

/** Calls the live endpoint only while a followed match can actually be in play. */
async function maybeSyncLive() {
  if (!isConfigured()) return;
  const from = new Date(Date.now() - 4 * 3600_000).toISOString();
  const to = new Date(Date.now() + 5 * 60_000).toISOString();
  const { count } = await supabasePublic
    .from("fixtures")
    .select("id", { count: "exact", head: true })
    .gte("kickoff_at", from)
    .lte("kickoff_at", to)
    .not("status_short", "in", `(${CLOSED_STATUSES.join(",")})`);
  if ((count ?? 0) > 0) await ensureFresh("live", 60, syncLive);
}

export function toFixture(r: FixtureRow): FixtureDTO {
  return {
    id: r.id,
    slug: matchSlug(r.id, r.home_name, r.away_name),
    competitionId: r.competition_id,
    round: r.round,
    kickoffAt: r.kickoff_at,
    status: r.status_short,
    elapsed: r.elapsed,
    home: { id: r.home_team_id, name: r.home_name, logo: r.home_logo },
    away: { id: r.away_team_id, name: r.away_name, logo: r.away_logo },
    homeGoals: r.home_goals,
    awayGoals: r.away_goals,
    venue: r.venue,
    featured: r.is_featured,
    syncedAt: r.synced_at,
  };
}

export function toCompetition(c: CompetitionRow): CompetitionDTO {
  return {
    id: c.id,
    slug: c.slug,
    nameAr: c.name_ar,
    nameFr: c.name_fr,
    countryAr: c.country_ar,
    countryFr: c.country_fr,
    logo: c.logo_url,
    season: c.season,
    descriptionAr: c.description_ar,
    descriptionFr: c.description_fr,
    popular: c.is_popular,
  };
}

export async function listCompetitions(): Promise<CompetitionDTO[]> {
  const { data, error } = await supabasePublic
    .from("competitions")
    .select("*")
    .eq("published", true)
    .order("sort_order")
    .order("id");
  if (error) throw new Error(error.message);
  return (data ?? []).map(toCompetition);
}

function latest(rows: { syncedAt: string }[]): string | null {
  let max: string | null = null;
  for (const r of rows) if (!max || r.syncedAt > max) max = r.syncedAt;
  return max;
}

async function publishedIds(): Promise<number[]> {
  return [...(await followedCompetitions()).keys()];
}

export async function loadRange(startISO: string, endISO: string) {
  const start = new Date(startISO);
  const end = new Date(endISO);
  const dates = [...new Set([utcDate(start), utcDate(new Date(end.getTime() - 1))])];
  await Promise.all(dates.map((d) => ensureFresh(`date:${d}`, ttlForDate(d), () => syncDate(d))));
  await maybeSyncLive();
  const ids = await publishedIds();
  const { data, error } = await supabasePublic
    .from("fixtures")
    .select("*")
    .in("competition_id", ids)
    .gte("kickoff_at", start.toISOString())
    .lt("kickoff_at", end.toISOString())
    .order("kickoff_at")
    .order("id")
    .limit(500);
  if (error) throw new Error(error.message);
  const fixtures = (data ?? []).map(toFixture);
  return { configured: isConfigured(), fixtures, updatedAt: latest(fixtures) };
}

export async function loadLive() {
  await ensureFresh(`date:${utcDate(new Date())}`, 600, () => syncDate(utcDate(new Date())));
  await maybeSyncLive();
  const ids = await publishedIds();
  const since = new Date(Date.now() - 5 * 3600_000).toISOString();
  const { data, error } = await supabasePublic
    .from("fixtures")
    .select("*")
    .in("competition_id", ids)
    .in("status_short", LIVE_STATUSES)
    .gte("kickoff_at", since)
    .order("is_featured", { ascending: false })
    .order("kickoff_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  const fixtures = (data ?? []).map(toFixture);
  const extras: Record<number, LiveExtras> = {};
  if (fixtures.length > 0) {
    const { data: events } = await supabasePublic
      .from("match_events")
      .select("fixture_id, minute, team_id, player, type, detail, sort_index")
      .in(
        "fixture_id",
        fixtures.map((f) => f.id),
      )
      .order("sort_index")
      .limit(1000);
    for (const f of fixtures) {
      extras[f.id] = { homeYellow: 0, awayYellow: 0, homeRed: 0, awayRed: 0, goals: [] };
    }
    for (const e of events ?? []) {
      const f = fixtures.find((x) => x.id === e.fixture_id);
      const x = extras[e.fixture_id];
      if (!f || !x) continue;
      const side = e.team_id === f.home.id ? "home" : "away";
      if (e.type === "Card") {
        const red = e.detail.toLowerCase().includes("red");
        if (side === "home") red ? x.homeRed++ : x.homeYellow++;
        else red ? x.awayRed++ : x.awayYellow++;
      } else if (e.type === "Goal" && !e.detail.toLowerCase().includes("missed")) {
        x.goals.push({ minute: e.minute, player: e.player, side });
      }
    }
  }
  return { configured: isConfigured(), fixtures, extras, updatedAt: latest(fixtures) };
}

export async function loadLatestResults(limit: number) {
  const ids = await publishedIds();
  const { data, error } = await supabasePublic
    .from("fixtures")
    .select("*")
    .in("competition_id", ids)
    .in("status_short", FINISHED_STATUSES)
    .order("kickoff_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw new Error(error.message);
  const fixtures = (data ?? []).map(toFixture);
  return { configured: isConfigured(), fixtures, updatedAt: latest(fixtures) };
}

interface ApiStandingRow {
  rank: number;
  team: ApiTeam;
  points: number;
  goalsDiff: number;
  group?: string | null;
  description?: string | null;
  all: { played: number; win: number; draw: number; lose: number; goals: { for: number; against: number } };
}

async function syncStandings(competitionId: number, season: number) {
  const res = await apiList<{ league?: { standings?: ApiStandingRow[][] } }>("/standings", {
    league: competitionId,
    season,
  });
  const groups = res[0]?.league?.standings ?? [];
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const rows = groups.flat().flatMap((r) => {
    const group = r.group ?? "";
    const k = `${group}:${r.team.id}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [
      {
        competition_id: competitionId,
        season,
        group_name: group,
        team_id: r.team.id,
        rank: r.rank,
        team_name: r.team.name,
        team_logo: r.team.logo ?? "",
        played: r.all.played ?? 0,
        won: r.all.win ?? 0,
        drawn: r.all.draw ?? 0,
        lost: r.all.lose ?? 0,
        goals_for: r.all.goals.for ?? 0,
        goals_against: r.all.goals.against ?? 0,
        goal_diff: r.goalsDiff ?? 0,
        points: r.points ?? 0,
        zone: r.description ?? "",
        synced_at: now,
      },
    ];
  });
  if (rows.length === 0) return null;
  await supabaseAdmin.from("standings").delete().eq("competition_id", competitionId).eq("season", season);
  const { error } = await supabaseAdmin.from("standings").insert(rows);
  if (error) throw new Error(error.message);
  return null;
}

export async function loadStandings(competitionId: number, season: number) {
  await ensureFresh(`standings:${competitionId}:${season}`, 3600, () => syncStandings(competitionId, season));
  const { data, error } = await supabasePublic
    .from("standings")
    .select("*")
    .eq("competition_id", competitionId)
    .eq("season", season)
    .order("group_name")
    .order("rank")
    .order("team_id")
    .limit(200);
  if (error) throw new Error(error.message);
  const rows: StandingRow[] = (data ?? []).map((r) => ({
    group: r.group_name,
    rank: r.rank,
    teamId: r.team_id,
    teamName: r.team_name,
    teamLogo: r.team_logo,
    played: r.played,
    won: r.won,
    drawn: r.drawn,
    lost: r.lost,
    goalsFor: r.goals_for,
    goalsAgainst: r.goals_against,
    goalDiff: r.goal_diff,
    points: r.points,
    zone: r.zone,
  }));
  let updatedAt: string | null = null;
  for (const r of data ?? []) if (!updatedAt || r.synced_at > updatedAt) updatedAt = r.synced_at;
  return { configured: isConfigured(), rows, updatedAt };
}

async function loadBroadcasters(competitionId: number): Promise<BroadcasterDTO[]> {
  const { data } = await supabasePublic
    .from("broadcasters")
    .select("id, name, url, territory, competition_id")
    .eq("published", true)
    .eq("verified", true)
    .or(`competition_id.eq.${competitionId},competition_id.is.null`)
    .order("name")
    .limit(50);
  return (data ?? []).map((b) => ({ id: b.id, name: b.name, url: b.url, territory: b.territory }));
}

function detailTtl(f: FixtureRow | null): number {
  if (!f) return 0;
  const kickoff = Date.parse(f.kickoff_at);
  const now = Date.now();
  if (LIVE_STATUSES.includes(f.status_short)) return 60;
  if (CLOSED_STATUSES.includes(f.status_short)) return now - kickoff > 8 * 3600_000 ? 30 * 86_400 : 900;
  if (kickoff - now < 90 * 60_000) return 300;
  return 12 * 3600;
}

function trimPlayers(list: ApiLineupPlayer[] | undefined): LineupPlayer[] {
  return (list ?? []).map((p) => ({
    name: p.player?.name ?? "",
    number: p.player?.number ?? null,
    pos: p.player?.pos ?? "",
  }));
}

async function syncFixtureDetail(id: number) {
  const followed = await followedCompetitions();
  const [f] = await apiList<ApiFixture>("/fixtures", { id });
  if (!f || !followed.has(f.league.id)) return null;
  await upsertFixtures([f], followed);
  await replaceEvents(id, f.events ?? []);
  const stats = (f.statistics ?? []).flatMap((s) => {
    const teamId = s.team?.id;
    if (!teamId) return [];
    const obj: Record<string, string | number | null> = {};
    for (const item of s.statistics ?? []) {
      const v = item.value;
      obj[item.type] = typeof v === "number" || typeof v === "string" ? v : null;
    }
    return [{ fixture_id: id, team_id: teamId, stats: obj, synced_at: new Date().toISOString() }];
  });
  if (stats.length > 0) await supabaseAdmin.from("match_statistics").upsert(stats);
  const lineups: LineupDTO[] = (f.lineups ?? []).flatMap((l) =>
    l.team?.id
      ? [
          {
            teamId: l.team.id,
            formation: l.formation ?? "",
            coach: l.coach?.name ?? "",
            startXI: trimPlayers(l.startXI),
            substitutes: trimPlayers(l.substitutes),
          },
        ]
      : [],
  );
  return { lineups };
}

export async function loadMatch(id: number) {
  const read = async () =>
    (await supabasePublic.from("fixtures").select("*").eq("id", id).maybeSingle()).data ?? null;
  let row = await read();
  if (isConfigured()) {
    await ensureFresh(`fixture:${id}`, detailTtl(row), () => syncFixtureDetail(id));
    row = await read();
  }
  if (!row) return null;
  const a = Math.min(row.home_team_id, row.away_team_id);
  const b = Math.max(row.home_team_id, row.away_team_id);
  const h2hKey = `h2h:${a}-${b}`;
  await ensureFresh(h2hKey, 86_400, async () => {
    const list = await apiList<ApiFixture>("/fixtures/headtohead", { h2h: `${a}-${b}`, last: 6 });
    const items: H2HItem[] = list.map((f) => ({
      id: f.fixture.id,
      date: f.fixture.date,
      homeName: f.teams.home.name,
      awayName: f.teams.away.name,
      homeGoals: f.goals.home,
      awayGoals: f.goals.away,
    }));
    return { items };
  });
  const [eventsRes, statsRes, compRes, detail, h2h, broadcasters] = await Promise.all([
    supabasePublic.from("match_events").select("*").eq("fixture_id", id).order("sort_index").limit(200),
    supabasePublic.from("match_statistics").select("team_id, stats").eq("fixture_id", id).limit(2),
    supabasePublic.from("competitions").select("*").eq("id", row.competition_id).maybeSingle(),
    cachedPayload<{ lineups?: LineupDTO[] }>(`fixture:${id}`),
    cachedPayload<{ items?: H2HItem[] }>(h2hKey),
    loadBroadcasters(row.competition_id),
  ]);
  if (!compRes.data) return null;
  const events: EventDTO[] = (eventsRes.data ?? []).map((e) => ({
    minute: e.minute,
    extra: e.extra_minute,
    teamId: e.team_id,
    player: e.player,
    assist: e.assist,
    type: e.type,
    detail: e.detail,
  }));
  const stats: Record<string, Record<string, string | number | null>> = {};
  for (const s of statsRes.data ?? []) {
    stats[String(s.team_id)] = (s.stats ?? {}) as Record<string, string | number | null>;
  }
  const fixture = toFixture(row);
  return {
    configured: isConfigured(),
    fixture,
    competition: toCompetition(compRes.data),
    events,
    stats,
    lineups: detail?.lineups ?? [],
    h2h: (h2h?.items ?? []).filter((x) => x.id !== id).slice(0, 5),
    broadcasters,
    updatedAt: fixture.syncedAt,
  };
}

export async function loadCompetition(slug: string) {
  const { data: comp } = await supabasePublic
    .from("competitions")
    .select("*")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (!comp) return null;
  const day = 86_400_000;
  await ensureFresh(`window:${comp.id}:${comp.season}`, 3600, async () => {
    const followed = await followedCompetitions();
    const list = await apiList<ApiFixture>("/fixtures", {
      league: comp.id,
      season: comp.season,
      from: utcDate(new Date(Date.now() - 10 * day)),
      to: utcDate(new Date(Date.now() + 14 * day)),
      timezone: "UTC",
    });
    await upsertFixtures(list, followed);
    return null;
  });
  const scorersKey = `scorers:${comp.id}:${comp.season}`;
  await ensureFresh(scorersKey, 6 * 3600, async () => {
    const list = await apiList<{
      player?: { name?: string; photo?: string };
      statistics?: { team?: { name?: string; logo?: string }; goals?: { total?: number | null; assists?: number | null } }[];
    }>("/players/topscorers", { league: comp.id, season: comp.season });
    const items: ScorerDTO[] = list.slice(0, 15).map((p) => ({
      name: p.player?.name ?? "",
      photo: p.player?.photo ?? "",
      team: p.statistics?.[0]?.team?.name ?? "",
      teamLogo: p.statistics?.[0]?.team?.logo ?? "",
      goals: p.statistics?.[0]?.goals?.total ?? 0,
      assists: p.statistics?.[0]?.goals?.assists ?? null,
    }));
    return { items };
  });
  const nowISO = new Date(Date.now() - 3 * 3600_000).toISOString();
  const [upcoming, results, standings, scorers, broadcasters] = await Promise.all([
    supabasePublic
      .from("fixtures")
      .select("*")
      .eq("competition_id", comp.id)
      .not("status_short", "in", `(${CLOSED_STATUSES.join(",")})`)
      .gte("kickoff_at", nowISO)
      .order("kickoff_at")
      .order("id")
      .limit(20),
    supabasePublic
      .from("fixtures")
      .select("*")
      .eq("competition_id", comp.id)
      .in("status_short", FINISHED_STATUSES)
      .order("kickoff_at", { ascending: false })
      .order("id")
      .limit(20),
    loadStandings(comp.id, comp.season),
    cachedPayload<{ items?: ScorerDTO[] }>(scorersKey),
    loadBroadcasters(comp.id),
  ]);
  const up = (upcoming.data ?? []).map(toFixture);
  const res = (results.data ?? []).map(toFixture);
  return {
    configured: isConfigured(),
    competition: toCompetition(comp),
    upcoming: up,
    results: res,
    standings: standings.rows,
    scorers: scorers?.items ?? [],
    broadcasters,
    updatedAt: latest([...up, ...res]) ?? standings.updatedAt,
  };
}

export async function searchAll(raw: string) {
  const q = raw.replace(/[%,()*\\]/g, " ").trim().slice(0, 60);
  if (q.length < 2) return { competitions: [], teams: [], fixtures: [] };
  const like = `%${q}%`;
  const ids = await publishedIds();
  const [comps, teams, fixtures] = await Promise.all([
    supabasePublic
      .from("competitions")
      .select("*")
      .eq("published", true)
      .or(`name_ar.ilike.${like},name_fr.ilike.${like},country_ar.ilike.${like},country_fr.ilike.${like}`)
      .order("sort_order")
      .limit(10),
    supabasePublic.from("teams").select("id, name, logo_url").ilike("name", like).order("name").limit(12),
    supabasePublic
      .from("fixtures")
      .select("*")
      .in("competition_id", ids)
      .or(`home_name.ilike.${like},away_name.ilike.${like}`)
      .order("kickoff_at", { ascending: false })
      .order("id")
      .limit(20),
  ]);
  return {
    competitions: (comps.data ?? []).map(toCompetition),
    teams: (teams.data ?? []).map((t) => ({ id: t.id, name: t.name, logo: t.logo_url })),
    fixtures: (fixtures.data ?? []).map(toFixture),
  };
}
