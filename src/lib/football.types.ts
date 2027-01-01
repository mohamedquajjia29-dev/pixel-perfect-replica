export const LIVE_STATUSES = ["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"];
export const FINISHED_STATUSES = ["FT", "AET", "PEN"];
export const CLOSED_STATUSES = [...FINISHED_STATUSES, "PST", "CANC", "ABD", "AWD", "WO"];

export type MatchPhase = "live" | "finished" | "upcoming" | "other";

export function phaseOf(status: string): MatchPhase {
  if (LIVE_STATUSES.includes(status)) return "live";
  if (FINISHED_STATUSES.includes(status)) return "finished";
  if (status === "NS" || status === "TBD") return "upcoming";
  return "other";
}

export interface TeamSide {
  id: number;
  name: string;
  logo: string;
}

export interface FixtureDTO {
  id: number;
  slug: string;
  competitionId: number;
  round: string;
  kickoffAt: string;
  status: string;
  elapsed: number | null;
  home: TeamSide;
  away: TeamSide;
  homeGoals: number | null;
  awayGoals: number | null;
  venue: string;
  featured: boolean;
  syncedAt: string;
}

export interface EventDTO {
  minute: number | null;
  extra: number | null;
  teamId: number | null;
  player: string;
  assist: string;
  type: string;
  detail: string;
}

export interface LiveExtras {
  homeYellow: number;
  awayYellow: number;
  homeRed: number;
  awayRed: number;
  goals: { minute: number | null; player: string; side: "home" | "away" }[];
}

export interface CompetitionDTO {
  id: number;
  slug: string;
  nameAr: string;
  nameFr: string;
  countryAr: string;
  countryFr: string;
  logo: string;
  season: number;
  descriptionAr: string;
  descriptionFr: string;
  popular: boolean;
}

export interface StandingRow {
  group: string;
  rank: number;
  teamId: number;
  teamName: string;
  teamLogo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  zone: string;
}

export interface LineupPlayer {
  name: string;
  number: number | null;
  pos: string;
}
export interface LineupDTO {
  teamId: number;
  formation: string;
  coach: string;
  startXI: LineupPlayer[];
  substitutes: LineupPlayer[];
}

export interface H2HItem {
  id: number;
  date: string;
  homeName: string;
  awayName: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface ScorerDTO {
  name: string;
  photo: string;
  team: string;
  teamLogo: string;
  goals: number;
  assists: number | null;
}

export interface BroadcasterDTO {
  id: string;
  name: string;
  url: string;
  territory: string;
}

export interface SiteConfig {
  ads: { enabled: boolean; client: string; slots: Record<string, string> };
  contactEmail: string;
  siteUrl: string;
  seo: { titleAr: string; titleFr: string; descriptionAr: string; descriptionFr: string };
  pages: { slug: string; titleAr: string; titleFr: string }[];
  liveCount: number;
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function matchSlug(id: number, home: string, away: string): string {
  const tail = [slugify(home), "vs", slugify(away)].filter(Boolean).join("-");
  return `${id}-${tail}`;
}

export function idFromSlug(slug: string): number | null {
  const m = /^(\d{1,12})(?:-|$)/.exec(slug);
  return m?.[1] ? Number(m[1]) : null;
}

/** Standing zone from the provider's own description; empty when it gives none. */
export function zoneKind(zone: string): "top" | "relegation" | "other" | null {
  if (!zone) return null;
  const z = zone.toLowerCase();
  if (z.includes("relegation")) return "relegation";
  if (z.includes("champions league") || z.includes("promotion")) return "top";
  return "other";
}
