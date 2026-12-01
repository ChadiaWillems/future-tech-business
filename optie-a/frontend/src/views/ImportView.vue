<script setup>
import { reactive, ref } from 'vue'
import { api } from '../api'
import { useTasksStore } from '../stores/tasks'

const tasks = useTasksStore()

// Import in this order: quotes and contacts refer to companies.
const LISTS = [
  { type: 'products', label: 'Producten', hint: 'producten' },
  { type: 'companies', label: 'Bedrijven', hint: 'bedrijven' },
  { type: 'contacts', label: 'Contactpersonen', hint: 'contact' },
  { type: 'quotes', label: 'Offertes', hint: 'offerte' },
]
const files = reactive({})
const reports = reactive({})
const errors = reactive({})
const busy = ref(null)
const expanded = reactive({})

/** Choosing several files at once: we recognize the type from the file name. */
function chooseMany(e) {
  for (const f of e.target.files) {
    const list = LISTS.find((l) => f.name.toLowerCase().includes(l.hint))
    if (list) files[list.type] = f
  }
  e.target.value = ''
}
function choose(type, e) {
  files[type] = e.target.files[0]
}

async function importList(type) {
  const file = files[type]
  if (!file) return
  busy.value = type
  delete errors[type]
  delete reports[type]
  const form = new FormData()
  form.append('file', file)
  try {
    reports[type] = await api(`/import/${type}`, { method: 'POST', form })
  } catch (e) {
    errors[type] = e.message
  } finally {
    busy.value = null
  }
}

async function importAll() {
  for (const l of LISTS) if (files[l.type]) await importList(l.type)
  tasks.refreshOverdue()
}

/** Group messages per kind, so the report stays readable. */
const KIND_LABELS = {
  vat: 'Dubbel: zelfde btw-nummer',
  'name-city': 'Dubbel: zelfde bedrijf onder een andere schrijfwijze',
  'already-imported': 'Stonden er al',
  'duplicate-contact': 'Dubbele contactpersonen',
  'duplicate-sku': 'Dubbel artikelnummer',
  'price-updated': 'Prijs aangepast',
  unchanged: 'Ongewijzigd',
  'missing-vat': 'Zonder btw-nummer',
  'invalid-vat': 'Btw-nummer lijkt niet juist',
  'missing-email': 'Zonder e-mailadres',
  'invalid-email': 'E-mailadres lijkt niet juist',
  'missing-consent': 'Zonder toestemming → geen mailing',
  'merged-company': 'Hoorden bij een dubbel bedrijf',
  'possible-duplicate-deal': 'Mogelijk dubbele verkoopkansen',
  'never-followed-up': 'Verstuurde offertes die nooit opgevolgd werden',
  'unknown-salesperson': 'Verkoper zonder account',
  'missing-salesperson': 'Zonder verkoper',
  'missing-name': 'Zonder naam',
  incomplete: 'Onvolledig',
  'invalid-price': 'Prijs niet leesbaar',
  'invalid-date': 'Datum niet leesbaar',
  'missing-quote-date': 'Zonder offertedatum',
  'unknown-company': 'Bedrijf onbekend',
  'unknown-stage': 'Onbekende fase',
  'invalid-amount': 'Bedrag niet leesbaar',
}
function groupByKind(messages) {
  const groups = {}
  for (const m of messages) (groups[m.kind] ??= []).push(m)
  return Object.entries(groups).map(([kind, items]) => ({ kind, label: KIND_LABELS[kind] ?? kind, items }))
}
const toggle = (key) => (expanded[key] = !expanded[key])
const sections = (r) => [
  ['Dubbel', r.duplicates, 'warning'],
  ['Niet toegevoegd', r.errors, 'critical'],
  ['Om na te kijken', r.warnings, ''],
]
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h1>Klantenlijsten importeren</h1>
        <p class="subtitle">Breng je bestaande Excel-lijsten (opgeslagen als .csv) in één keer over. Dubbele klanten en ontbrekende gegevens sporen we voor je op.</p>
      </div>
      <div class="actions">
        <label class="btn">
          Kies bestanden…
          <input type="file" accept=".csv,text/csv" multiple hidden @change="chooseMany" />
        </label>
        <button class="btn primary" :disabled="!Object.keys(files).length || !!busy" @click="importAll">Alles importeren</button>
      </div>
    </div>

    <div class="grid grid-4">
      <div v-for="(l, i) in LISTS" :key="l.type" class="card slot" :class="{ done: reports[l.type], failed: errors[l.type] }">
        <div class="slot-header"><span class="step">{{ i + 1 }}</span> {{ l.label }}</div>
        <label class="file">
          <input type="file" accept=".csv,text/csv" class="hidden-input" @change="choose(l.type, $event)" />
          <span class="btn small">Bestand kiezen</span>
          <span class="file-name" :class="{ muted: !files[l.type] }">{{ files[l.type]?.name ?? 'nog niets gekozen' }}</span>
        </label>
        <button class="btn small" :disabled="!files[l.type] || !!busy" @click="importList(l.type)">
          {{ busy === l.type ? 'Bezig…' : 'Importeren' }}
        </button>
        <span v-if="reports[l.type]" class="badge good">✓ ingelezen</span>
      </div>
    </div>

    <h2 v-if="Object.keys(reports).length || Object.keys(errors).length" style="margin-top: 28px">Resultaat</h2>
    <template v-for="l in LISTS" :key="l.type">
      <div v-if="errors[l.type]" class="alert error"><strong>{{ l.label }}:</strong> {{ errors[l.type] }}</div>
      <div v-if="reports[l.type]" class="card report">
        <h3>{{ l.label }} <span class="muted small">· {{ reports[l.type].fileName }}</span></h3>
        <p class="summary">{{ reports[l.type].summary }}</p>
        <div class="figures">
          <div><strong>{{ reports[l.type].rows }}</strong><span>regels</span></div>
          <div><strong>{{ reports[l.type].created }}</strong><span>nieuw</span></div>
          <div v-if="reports[l.type].merged"><strong>{{ reports[l.type].merged }}</strong><span>samengevoegd</span></div>
          <div v-if="reports[l.type].updated"><strong>{{ reports[l.type].updated }}</strong><span>bijgewerkt</span></div>
          <div v-if="reports[l.type].duplicates.length" class="warning"><strong>{{ reports[l.type].duplicates.length }}</strong><span>dubbel</span></div>
          <div v-if="reports[l.type].warnings.length" class="warning"><strong>{{ reports[l.type].warnings.length }}</strong><span>om na te kijken</span></div>
          <div v-if="reports[l.type].errors.length" class="critical"><strong>{{ reports[l.type].errors.length }}</strong><span>niet toegevoegd</span></div>
          <div v-if="reports[l.type].counters.overdue" class="critical"><strong>{{ reports[l.type].counters.overdue }}</strong><span>te late opvolgingen</span></div>
        </div>

        <div v-for="[title, messages, cls] in sections(reports[l.type])" :key="title">
          <div v-for="g in groupByKind(messages)" :key="g.kind" class="group">
            <button class="group-header" :aria-expanded="!!expanded[l.type + g.kind]" @click="toggle(l.type + g.kind)">
              <span>{{ expanded[l.type + g.kind] ? '▾' : '▸' }}</span>
              <span class="badge" :class="cls">{{ g.items.length }}</span>
              {{ g.label }}
            </button>
            <table v-if="expanded[l.type + g.kind]">
              <tbody>
                <tr v-for="m in g.items" :key="m.row + m.message">
                  <td class="muted small" style="width: 70px">regel {{ m.row }}</td>
                  <td style="width: 34%"><strong>{{ m.label }}</strong></td>
                  <td>{{ m.message }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.slot { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.slot.done { border-color: #c9dcbc; }
.slot.failed { border-color: #e8c3ba; }
.slot-header { font-weight: 700; display: flex; align-items: center; gap: 8px; }
.step { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--accent-soft); color: var(--accent-dark); font-size: 0.78rem; }
.file { position: relative; display: flex; align-items: center; gap: 8px; font-size: 0.82rem; width: 100%; min-width: 0; }
.file:focus-within .btn { outline: 2px solid var(--accent); }
.hidden-input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.report { margin-top: 12px; }
.report h3 { margin: 0; }
.summary { font-size: 1.05rem; font-weight: 600; margin: 6px 0 12px; }
.figures { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 10px; }
.figures div { display: flex; flex-direction: column; padding: 8px 14px; border-radius: 6px; background: var(--surface-2); border: 1px solid var(--border); min-width: 90px; }
.figures strong { font-size: 1.3rem; font-variant-numeric: tabular-nums; }
.figures span { font-size: 0.75rem; color: var(--text-2); }
.figures .warning { background: var(--warn-soft); border-color: transparent; }
.figures .warning strong { color: var(--warn); }
.figures .critical { background: var(--critical-soft); border-color: transparent; }
.figures .critical strong { color: var(--critical); }
.group { border-top: 1px solid var(--gridline); }
.group-header { display: flex; align-items: center; gap: 8px; width: 100%; background: none; border: none; padding: 8px 4px; font: inherit; font-size: 0.9rem; cursor: pointer; text-align: left; }
.group-header:hover { background: var(--surface-2); }
.group table { margin-bottom: 8px; }
</style>
