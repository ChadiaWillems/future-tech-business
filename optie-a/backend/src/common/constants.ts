export const STAGES = ['lead', 'visit', 'quote', 'negotiation', 'won', 'lost'] as const;
export type Stage = (typeof STAGES)[number];
export const OPEN_STAGES: Stage[] = ['lead', 'visit', 'quote', 'negotiation'];
export const isOpen = (stage: Stage) => OPEN_STAGES.includes(stage);

/** Dutch labels, used in texts that users see (timeline, error messages). */
export const STAGE_LABEL: Record<Stage, string> = {
  lead: 'Lead',
  visit: 'Bezoek',
  quote: 'Offerte',
  negotiation: 'Onderhandeling',
  won: 'Gewonnen',
  lost: 'Verloren',
};

/** Win probability per stage, for the weighted forecast (value × probability). */
export const WIN_PROBABILITY: Record<Stage, number> = {
  lead: 0.1,
  visit: 0.25,
  quote: 0.5,
  negotiation: 0.75,
  won: 1,
  lost: 0,
};

/** sales: own customers · management: sees everything, forecast, reassigns customers · admin: users, products, import */
export const ROLES = ['sales', 'management', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** "superseded": a newer version was saved or sent. */
export const QUOTE_STATUSES = ['draft', 'sent', 'superseded', 'won', 'lost'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Where a reminder comes from. */
export const TASK_TYPES = ['quote', 'lead', 'stale', 'contract', 'custom'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

/** Days between sending a quote and the follow-up task. */
export const FOLLOW_UP_DAYS = 14;
export const FOLLOW_UP_DESCRIPTION = 'Klant opvolgen';
/** A new lead gets a task right away. */
export const LEAD_DAYS = 3;
export const LEAD_DESCRIPTION = 'Eerste contact opnemen';
/** An open deal without a task that has not moved for this long gets a reminder. */
export const STALE_DAYS = 14;
export const STALE_DESCRIPTION = 'Verkoopkans opvolgen';
/** This many days before a maintenance contract ends, a reminder is created. */
export const CONTRACT_NOTICE_DAYS = 60;
export const CONTRACT_DESCRIPTION = 'Onderhoudscontract verlengen';

export const OUTCOMES = ['reached', 'no-answer', 'won', 'lost', 'other'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<Outcome, string> = {
  reached: 'Klant gesproken',
  'no-answer': 'Geen antwoord',
  won: 'Klant gaat akkoord',
  lost: 'Klant haakt af',
  other: 'Afgerond',
};

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Midnight today: a task is only "overdue" when its due date lies before today. */
export function startOfToday(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const formatEuro = (n: number) =>
  new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);

export const formatDate = (d: Date) => d.toLocaleDateString('nl-BE');
