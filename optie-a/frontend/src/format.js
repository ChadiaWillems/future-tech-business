const euroFmt = new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const euroCentsFmt = new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' })
const dateFmt = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const euro = (n) => euroFmt.format(n ?? 0)
export const euroCents = (n) => euroCentsFmt.format(n ?? 0)
export const formatDate = (d) => (d ? dateFmt.format(new Date(d)) : '—')
export const formatDateTime = (d) => (d ? dateTimeFmt.format(new Date(d)) : '—')

/** Stage keys (API) with their Dutch labels (screen). */
export const STAGES = [
  { key: 'lead', label: 'Lead' },
  { key: 'visit', label: 'Bezoek' },
  { key: 'quote', label: 'Offerte' },
  { key: 'negotiation', label: 'Onderhandeling' },
  { key: 'won', label: 'Gewonnen' },
  { key: 'lost', label: 'Verloren' },
]
export const stageLabel = (key) => STAGES.find((s) => s.key === key)?.label ?? key
export const isOpenStage = (stage) => stage !== 'won' && stage !== 'lost'

export const QUOTE_STATUS_LABEL = { draft: 'concept', sent: 'verstuurd', superseded: 'vervangen', won: 'gewonnen', lost: 'verloren' }
export const QUOTE_STATUS_CLASS = { draft: 'warning', sent: 'info', superseded: '', won: 'good', lost: '' }
export const MAILING_LABEL = { mailing: 'mailing', 'no-mailing': 'geen mailing' }
export const ROLE_LABEL = { sales: 'Verkoper', management: 'Directie', admin: 'Beheerder' }
export const OUTCOME_LABEL = {
  reached: 'Klant gesproken',
  'no-answer': 'Geen antwoord',
  won: 'Klant gaat akkoord',
  lost: 'Klant haakt af',
  other: 'Afgerond',
  superseded: 'Vervangen door nieuwe offerte',
}
export const ACTIVITY = {
  note: { icon: '✎', label: 'Notitie' },
  call: { icon: '☎', label: 'Telefoon' },
  visit: { icon: '⌂', label: 'Bezoek' },
  email: { icon: '✉', label: 'E-mail' },
  stage: { icon: '→', label: 'Fase' },
  quote: { icon: '€', label: 'Offerte' },
  task: { icon: '✓', label: 'Opvolging' },
  contract: { icon: '↻', label: 'Contract' },
  transfer: { icon: '⇄', label: 'Overdracht' },
}

/** Date as YYYY-MM-DD (for <input type="date">), x days from today. */
export function dateInput(daysFromNow = 0) {
  const d = new Date()
  d.setDate(d.getDate() + daysFromNow)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const midnight = (d) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
/** Whole days between the due date and today (positive = overdue). */
export const daysOverdue = (d) => Math.round((midnight(new Date()) - midnight(d)) / 864e5)
/** Overdue = the due date lies before today. Due today is still on time. */
export const isOverdue = (t) => !t.completed && daysOverdue(t.dueDate) > 0
export const isDueToday = (t) => !t.completed && daysOverdue(t.dueDate) === 0
export function overdueLabel(d) {
  const n = daysOverdue(d)
  if (n <= 0) return 'vandaag'
  return n === 1 ? '1 dag te laat' : `${n} dagen te laat`
}

export const fullName = (c) => (c ? `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() : '')
/** The company of a task (via the deal or directly). */
export const taskCompany = (t) => t.deal?.company?.name ?? t.company?.name ?? ''
/** Where a task leads to when you click it. */
export const taskLink = (t) => (t.deal ? `/deals/${t.deal._id ?? t.deal}/offerte` : t.company ? `/bedrijven/${t.company._id}` : '/taken')
