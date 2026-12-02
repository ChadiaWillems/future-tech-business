<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api'
import CompleteTaskModal from '../components/CompleteTaskModal.vue'
import NewTaskModal from '../components/NewTaskModal.vue'
import OwnerPicker from '../components/OwnerPicker.vue'
import Timeline from '../components/Timeline.vue'
import {
  euro, euroCents, formatDate, fullName, isDueToday, isOverdue, OUTCOME_LABEL, overdueLabel, QUOTE_STATUS_CLASS,
  QUOTE_STATUS_LABEL, stageLabel,
} from '../format'
import { useAuthStore } from '../stores/auth'
import { useTasksStore } from '../stores/tasks'

const props = defineProps({ id: { type: String, required: true } }) // deal id
const tasks = useTasksStore()
const auth = useAuthStore()

const deal = ref(null)
const products = ref([])
const lines = ref([]) // [{ product, sku, description, unitPrice, quantity }]
const viewing = ref(null) // an older version we look at (read-only)
const productSearch = ref('')
const error = ref('')
const success = ref('')
const busy = ref(false)
const changed = ref(false)
const conflict = ref(false)
const completing = ref(null)
const newTaskOpen = ref(false)
const timelineVersion = ref(0)

const versions = computed(() => deal.value?.quotes ?? []) // newest first
const latest = computed(() => versions.value[0] ?? null)
const total = computed(() => lines.value.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0))
const vat = computed(() => total.value * 0.21)
const closed = computed(() => deal.value?.stage === 'won' || deal.value?.stage === 'lost')
const canSend = computed(() => latest.value?.status === 'draft' && !changed.value && !closed.value)
/** Saving only makes sense with something to save: a first version, or a change compared to the previous one. */
const canSave = computed(() => lines.value.length > 0 && lines.value.every((l) => l.quantity >= 1) && (!latest.value || changed.value))
const filteredProducts = computed(() => {
  const q = productSearch.value.toLowerCase()
  return products.value.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
})

async function load() {
  deal.value = await api(`/deals/${props.id}`)
}

/**
 * A new version starts as a copy of the chosen version, fixed-price lines included.
 * No version yet? Then the quote starts with the estimated value of the deal,
 * so you do not start at € 0 while the deal is worth € 21.000 in the list.
 */
function startFrom(version) {
  if (!version && deal.value?.value > 0) {
    lines.value = [{ product: null, sku: '', description: deal.value.title, unitPrice: deal.value.value, quantity: 1 }]
  } else {
    lines.value = (version?.lines ?? []).map((l) => ({
      product: l.product ?? null,
      sku: l.sku,
      description: l.description,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
    }))
  }
  viewing.value = null
  changed.value = false
}

/** A closed deal gets no new versions: show the latest version read-only. */
watch([closed, latest], ([isClosed, l]) => {
  if (isClosed && l && !viewing.value) viewing.value = l
})

onMounted(async () => {
  try {
    ;[products.value] = await Promise.all([api('/products'), load()])
    startFrom(latest.value)
  } catch (e) {
    error.value = e.message
  }
})

function addProduct(p) {
  const existing = lines.value.find((l) => l.product === p._id)
  if (existing) existing.quantity++
  else lines.value.push({ product: p._id, sku: p.sku, description: p.name, unitPrice: p.price, quantity: 1 })
  changed.value = true
}
/** Digits only in the quantity (no spinner arrows, so it does not change by accident). */
function setQuantity(line, e) {
  const digits = e.target.value.replace(/\D/g, '')
  e.target.value = digits
  line.quantity = digits === '' ? '' : Number(digits)
  changed.value = true
}
function removeLine(i) {
  lines.value.splice(i, 1)
  changed.value = true
}

async function save() {
  error.value = ''
  success.value = ''
  busy.value = true
  conflict.value = false
  try {
    const body = {
      baseVersion: latest.value?.version ?? 0,
      lines: lines.value.map((l) =>
        l.product
          ? { product: l.product, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) }
          : { description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) },
      ),
    }
    const created = latest.value
      ? await api(`/quotes/${latest.value._id}/versions`, { method: 'POST', body })
      : await api(`/deals/${props.id}/quotes`, { method: 'POST', body })
    await load()
    changed.value = false
    success.value = `Opgeslagen als versie ${created.version} (totaal ${euroCents(created.total)}).`
  } catch (e) {
    error.value = e.message
    conflict.value = e.status === 409
  } finally {
    busy.value = false
  }
}

async function send() {
  if (!confirm(`Versie ${latest.value.version} versturen naar de klant?`)) return
  error.value = ''
  success.value = ''
  busy.value = true
  try {
    const res = await api(`/quotes/${latest.value._id}/send`, { method: 'PATCH' })
    await load()
    tasks.refreshOverdue()
    timelineVersion.value++
    success.value = `Versie ${res.quote.version} is verstuurd. Taak "${res.task.description}" aangemaakt met vervaldatum ${formatDate(res.task.dueDate)}.`
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

/** Someone else saved a version in the meantime: reload and continue from that version. */
async function reload() {
  error.value = ''
  conflict.value = false
  await load()
  startFrom(latest.value)
}

// ---- the customer decides: won or lost ----
/** Won is only possible once a quote has been sent (same rule as in the backend). */
const hasSentQuote = computed(() => versions.value.some((v) => v.status === 'sent'))
const decision = ref(null) // 'won' | 'lost'
const reason = ref('')

async function decide() {
  error.value = ''
  success.value = ''
  busy.value = true
  const stage = decision.value
  try {
    await api(`/deals/${props.id}/stage`, { method: 'PATCH', body: { stage, previousStage: deal.value.stage, reason: reason.value.trim() || undefined } })
    success.value = stage === 'won'
      ? 'Proficiat! De verkoopkans is gewonnen. De offerte staat op "gewonnen" en de opvolgingen zijn afgesloten.'
      : 'De verkoopkans staat op "verloren". De opvolgingen zijn afgesloten.'
    decision.value = null
    reason.value = ''
    await afterTaskChange()
  } catch (e) {
    error.value = e.message
    decision.value = null
    if (e.status === 409) await load()
  } finally {
    busy.value = false
  }
}

/** Not decided after all: back to an open stage, with a new follow-up. */
async function reopen() {
  if (!confirm('Deze verkoopkans heropenen? Er komt een nieuwe opvolging over een week.')) return
  error.value = ''
  const stage = versions.value.some((v) => ['sent', 'won', 'lost'].includes(v.status)) ? 'quote' : 'lead'
  try {
    await api(`/deals/${props.id}/stage`, { method: 'PATCH', body: { stage, previousStage: deal.value.stage } })
    success.value = 'De verkoopkans is heropend.'
    await afterTaskChange()
    startFrom(latest.value)
  } catch (e) {
    error.value = e.message
  }
}

async function afterTaskChange() {
  completing.value = null
  newTaskOpen.value = false
  await load()
  tasks.refreshOverdue()
  timelineVersion.value++
}
</script>

<template>
  <div class="page">
    <div v-if="error" class="alert error">
      {{ error }}
      <button v-if="conflict" class="btn small" style="margin-left: 8px" @click="reload">Offerte vernieuwen</button>
    </div>
    <template v-if="deal">
      <RouterLink to="/verkoopkansen" class="small">← Verkoopkansen</RouterLink>
      <div class="page-header" style="margin-top: 8px">
        <div>
          <h1>Offerte: {{ deal.title }}</h1>
          <p class="subtitle">
            <RouterLink :to="`/bedrijven/${deal.company._id}`">{{ deal.company.name }}</RouterLink>
            <template v-if="deal.contact"> · t.a.v. {{ fullName(deal.contact) }}</template>
            · fase <span class="badge">{{ stageLabel(deal.stage) }}</span>
            <template v-if="!auth.seesAll"> · {{ deal.owner?.name }}</template>
          </p>
        </div>
        <OwnerPicker
          v-if="auth.seesAll"
          :path="`/deals/${deal._id}/owner`"
          :current="deal.owner"
          hint="De open taken gaan mee naar de nieuwe verkoper."
          @changed="afterTaskChange"
        />
      </div>
      <div v-if="success" class="alert success">{{ success }}</div>

      <!-- Has the customer decided? -->
      <div class="card decision" :class="deal.stage">
        <!-- A quote is with the customer: they can decide. -->
        <template v-if="!closed && hasSentQuote">
          <div>
            <strong>Heeft de klant beslist?</strong>
            <div class="muted small">Duid aan of de klant de offerte aanvaardt of afwijst.</div>
          </div>
          <div class="actions">
            <button class="btn won-btn" :disabled="busy" @click="decision = 'won'">✓ Gewonnen</button>
            <button class="btn danger" :disabled="busy" @click="decision = 'lost'">✕ Verloren…</button>
          </div>
        </template>
        <!-- No quote sent yet: show the next step; dropping out is always possible. -->
        <template v-else-if="!closed">
          <div>
            <strong>Volgende stap: offerte versturen</strong>
            <div class="muted small">
              {{ latest ? `Versie ${latest.version} is nog niet verstuurd.` : 'Stel hieronder een offerte samen en verstuur ze.' }}
              Daarna kan je de verkoopkans als gewonnen aanduiden.
            </div>
          </div>
          <button class="quiet-link" :disabled="busy" @click="decision = 'lost'">Klant haakt af…</button>
        </template>
        <template v-else>
          <div>
            <strong>{{ deal.stage === 'won' ? '✓ Gewonnen' : '✕ Verloren' }}</strong>
            <span class="muted small"> · {{ formatDate(deal.stageChangedAt) }}</span>
          </div>
          <button class="btn small" @click="reopen">Heropenen</button>
        </template>
      </div>

      <div class="layout">
        <!-- Editor -->
        <div>
          <div class="card">
            <div class="section-header">
              <h2>{{ viewing ? `Versie ${viewing.version} (alleen lezen)` : latest ? `Nieuwe versie (wordt v${latest.version + 1})` : 'Nieuwe offerte (wordt v1)' }}</h2>
              <button v-if="viewing && !closed" class="btn small" @click="startFrom(viewing)">Gebruik als basis</button>
            </div>

            <table v-if="viewing">
              <thead><tr><th>Product</th><th class="num">Aantal</th><th class="num">Prijs</th><th class="num">Subtotaal</th></tr></thead>
              <tbody>
                <tr v-for="(l, i) in viewing.lines" :key="i">
                  <td>{{ l.description }} <span class="muted small">{{ l.sku }}</span></td>
                  <td class="num">{{ l.quantity }}</td><td class="num">{{ euroCents(l.unitPrice) }}</td><td class="num">{{ euroCents(l.quantity * l.unitPrice) }}</td>
                </tr>
              </tbody>
            </table>

            <template v-else>
              <table v-if="lines.length">
                <thead><tr><th>Product</th><th class="num">Aantal</th><th class="num">Prijs/st.</th><th class="num">Subtotaal</th><th></th></tr></thead>
                <tbody>
                  <tr v-for="(l, i) in lines" :key="l.product ?? 'fixed-' + i">
                    <td>{{ l.description }}<div class="muted small">{{ l.sku || 'vaste prijs' }}</div></td>
                    <td class="num">
                      <!-- A fixed price is a total amount: the quantity cannot be changed. -->
                      <span v-if="!l.product" class="fixed-quantity">{{ l.quantity }}</span>
                      <input v-else :value="l.quantity" type="text" inputmode="numeric" class="quantity" :aria-label="`Aantal ${l.description}`" @input="setQuantity(l, $event)" />
                    </td>
                    <td class="num">{{ euroCents(l.unitPrice) }}</td>
                    <td class="num">{{ euroCents(l.quantity * l.unitPrice) }}</td>
                    <td class="num"><button class="btn small" :aria-label="`${l.description} verwijderen`" @click="removeLine(i)">✕</button></td>
                  </tr>
                </tbody>
              </table>
              <div v-else class="empty">Kies producten uit de catalogus hiernaast.</div>
              <p v-if="lines.some((l) => !l.product)" class="muted small fixed-hint">
                <template v-if="latest">Regels met een vaste prijs komen uit de vorige versie.</template>
                <template v-else>Deze regel is de geschatte waarde van de verkoopkans.</template>
                Je kan ze laten staan of vervangen door producten uit de catalogus.
              </p>
            </template>

            <div v-if="!viewing" class="totals">
              <div><span>Totaal excl. btw</span><strong>{{ euroCents(total) }}</strong></div>
              <div class="muted"><span>Btw 21%</span><span>{{ euroCents(vat) }}</span></div>
              <div class="grand"><span>Totaal incl. btw</span><strong>{{ euroCents(total + vat) }}</strong></div>
            </div>
            <div v-else class="totals">
              <div class="grand"><span>Totaal excl. btw</span><strong>{{ euroCents(viewing.total) }}</strong></div>
            </div>

            <div v-if="!viewing && !closed" class="actions editor-actions">
              <button class="btn primary" :disabled="busy || !canSave" :title="latest && !changed ? 'Er is nog niets gewijzigd' : ''" @click="save">
                Opslaan als {{ latest ? `versie ${latest.version + 1}` : 'versie 1' }}
              </button>
              <button class="btn" :disabled="busy || !canSend" :title="changed ? 'Sla eerst je wijzigingen op' : ''" @click="send">
                Versturen{{ latest?.status === 'draft' ? ` (v${latest.version})` : '' }}
              </button>
              <span v-if="changed && latest" class="muted small">Niet-opgeslagen wijzigingen</span>
              <span v-else-if="latest && latest.status !== 'draft'" class="muted small">Pas iets aan om een nieuwe versie te maken.</span>
            </div>
            <p v-if="closed" class="muted small">Deze verkoopkans is {{ stageLabel(deal.stage).toLowerCase() }}; er kunnen geen nieuwe versies meer gemaakt worden.</p>
          </div>

          <div class="card">
            <h2>Versies</h2>
            <div v-if="!versions.length" class="empty">Nog geen versies.</div>
            <table v-else>
              <thead><tr><th>Versie</th><th>Status</th><th>Datum</th><th class="num">Totaal</th><th></th></tr></thead>
              <tbody>
                <tr v-for="v in versions" :key="v._id" :class="{ selected: viewing?._id === v._id }">
                  <td><strong>v{{ v.version }}</strong></td>
                  <td><span class="badge" :class="QUOTE_STATUS_CLASS[v.status]">{{ QUOTE_STATUS_LABEL[v.status] }}</span></td>
                  <td>{{ formatDate(v.sentAt ?? v.createdAt) }}</td>
                  <td class="num">{{ euroCents(v.total) }}</td>
                  <td class="num">
                    <button v-if="viewing?._id !== v._id" class="btn small" @click="viewing = v">Bekijken</button>
                    <button v-else-if="!closed" class="btn small" @click="viewing = null">Sluiten</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card">
            <div class="section-header">
              <h2>Taken</h2>
              <button v-if="!closed" class="btn small" @click="newTaskOpen = true">+ Taak plannen</button>
            </div>
            <div v-if="!deal.tasks.length" class="empty">Geen taken.</div>
            <table v-else>
              <tbody>
                <tr v-for="t in deal.tasks" :key="t._id" :class="{ overdue: isOverdue(t) }">
                  <td>{{ t.description }}<div v-if="t.note" class="muted small">"{{ t.note }}"</div></td>
                  <td>{{ formatDate(t.dueDate) }}</td>
                  <td>
                    <span v-if="t.completed" class="badge good">{{ OUTCOME_LABEL[t.outcome] ?? 'afgewerkt' }}</span>
                    <span v-else-if="isOverdue(t)" class="badge critical">{{ overdueLabel(t.dueDate) }}</span>
                    <span v-else-if="isDueToday(t)" class="badge warning">vandaag</span>
                    <span v-else class="badge">open</span>
                  </td>
                  <td class="num">
                    <button v-if="!t.completed" class="btn small" @click="completing = { ...t, deal: { _id: deal._id, stage: deal.stage, title: deal.title, company: deal.company } }">Opvolging registreren…</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card">
            <Timeline :deal-id="deal._id" :version="timelineVersion" />
          </div>
        </div>

        <!-- Catalogue -->
        <aside class="card catalogue">
          <h2>Productcatalogus</h2>
          <input v-model="productSearch" type="search" placeholder="Zoek product…" style="width: 100%; margin-bottom: 8px" />
          <div v-if="!products.length" class="empty">De catalogus is nog leeg.</div>
          <ul>
            <li v-for="p in filteredProducts" :key="p._id">
              <div>
                <div class="product-name">{{ p.name }}</div>
                <div class="muted small">{{ p.sku }} · {{ euro(p.price) }}</div>
              </div>
              <button class="btn small" :disabled="!!viewing || closed" :aria-label="`${p.name} toevoegen`" @click="addProduct(p)">+</button>
            </li>
          </ul>
        </aside>
      </div>
    </template>

    <div v-if="decision" class="overlay" @click.self="decision = null">
      <form class="modal" @submit.prevent="decide">
        <h2>{{ decision === 'won' ? 'Verkoopkans gewonnen' : 'Verkoopkans verloren' }}</h2>
        <p class="muted">
          {{ deal.company.name }} · {{ deal.title }}<br />
          {{ decision === 'won'
            ? `De verstuurde offerte (${euroCents(versions.find((v) => v.status === 'sent')?.total)}) wordt "gewonnen" en alle opvolgingen worden afgesloten.`
            : 'Alle opvolgingen worden afgesloten.' }}
        </p>
        <label class="field">
          {{ decision === 'won' ? 'Opmerking (optioneel)' : 'Waarom verloren? (optioneel)' }}
          <textarea v-model="reason" rows="3" :placeholder="decision === 'won' ? 'bv. Bestelbon ontvangen, levering in week 12.' : 'bv. Te duur, gekozen voor een andere leverancier.'"></textarea>
        </label>
        <div class="actions">
          <button type="button" class="btn" @click="decision = null">Annuleren</button>
          <button type="submit" class="btn" :class="decision === 'won' ? 'primary' : 'danger'" :disabled="busy">
            {{ decision === 'won' ? 'Ja, gewonnen' : 'Ja, verloren' }}
          </button>
        </div>
      </form>
    </div>
    <CompleteTaskModal v-if="completing" :task="completing" @close="completing = null" @completed="afterTaskChange" />
    <NewTaskModal v-if="newTaskOpen" :deal-id="deal._id" @close="newTaskOpen = false" @created="afterTaskChange" />
  </div>
</template>

<style scoped>
.layout { display: grid; grid-template-columns: 1fr 340px; gap: 16px; align-items: start; }
@media (max-width: 980px) { .layout { grid-template-columns: 1fr; } }
.quantity { width: 72px; text-align: right; }
.fixed-quantity { display: inline-block; width: 72px; padding-right: 11px; }
.fixed-hint { margin: 10px 0 0; }
.decision { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; padding: 12px 20px; }
.decision.won { background: var(--good-soft); border-color: #c9dcbc; color: var(--good); }
.decision.lost { background: var(--surface-2); }
.won-btn { background: var(--good); border-color: var(--good); color: #fff; }
.won-btn:hover:not(:disabled) { background: #33661f; }
.quiet-link { border: none; background: none; color: var(--text-2); font: inherit; font-size: 0.85rem; cursor: pointer; text-decoration: underline; white-space: nowrap; }
.quiet-link:hover { color: var(--critical); }
.totals { margin: 14px 0 0 auto; max-width: 320px; display: flex; flex-direction: column; gap: 4px; font-variant-numeric: tabular-nums; }
.totals div { display: flex; justify-content: space-between; }
.totals .grand { border-top: 1px solid var(--border); padding-top: 6px; font-size: 1.1rem; }
.editor-actions { margin-top: 16px; border-top: 1px solid var(--gridline); padding-top: 14px; }
.catalogue { position: sticky; top: 74px; max-height: calc(100vh - 100px); overflow: auto; }
.catalogue ul { list-style: none; padding: 0; margin: 0; }
.catalogue li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--gridline); }
.product-name { font-size: 0.88rem; }
tr.selected td { background: var(--accent-soft); }
</style>
