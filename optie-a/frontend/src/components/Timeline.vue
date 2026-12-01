<script setup>
import { onMounted, ref, watch } from 'vue'
import { api } from '../api'
import { ACTIVITY, formatDateTime } from '../format'
import { useAutoRefresh } from '../useAutoRefresh'

/**
 * All communication in one place: calls, visits, e-mails and notes by salespeople,
 * plus what the app logs itself (stage changes, quotes, follow-ups, contracts, transfers).
 */
const props = defineProps({
  companyId: { type: String, default: '' },
  dealId: { type: String, default: '' },
  /** Increase this number to make the timeline reload from outside. */
  version: { type: Number, default: 0 },
})

const items = ref([])
const type = ref('call')
const text = ref('')
const error = ref('')
const busy = ref(false)
const MANUAL_TYPES = ['call', 'visit', 'email', 'note']

const query = () => (props.dealId ? `deal=${props.dealId}` : `company=${props.companyId}`)
async function load() {
  try {
    items.value = await api(`/activities?${query()}`)
  } catch {
    /* the timeline is supplementary */
  }
}
onMounted(load)
watch(() => props.version, load)
useAutoRefresh(load, { skip: () => !!text.value })

async function save() {
  error.value = ''
  busy.value = true
  try {
    const body = { type: type.value, text: text.value }
    if (props.dealId) body.deal = props.dealId
    else body.company = props.companyId
    items.value.unshift(await api('/activities', { method: 'POST', body }))
    text.value = ''
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

const PLACEHOLDER = { call: 'Wat werd er gezegd aan de telefoon?', visit: 'Wat werd er besproken tijdens het bezoek?' }
</script>

<template>
  <div>
    <h2>Tijdlijn</h2>
    <form class="new-entry" @submit.prevent="save">
      <div class="types" role="radiogroup" aria-label="Soort contact">
        <button v-for="t in MANUAL_TYPES" :key="t" type="button" :class="{ active: type === t }" :aria-pressed="type === t" @click="type = t">
          {{ ACTIVITY[t].icon }} {{ ACTIVITY[t].label }}
        </button>
      </div>
      <textarea v-model="text" rows="2" :placeholder="PLACEHOLDER[type] ?? 'Notitie…'"></textarea>
      <div class="actions">
        <button class="btn primary small" type="submit" :disabled="busy || !text.trim()">Toevoegen</button>
        <span v-if="error" class="err small">{{ error }}</span>
      </div>
    </form>

    <div v-if="!items.length" class="empty">Nog niets vastgelegd.</div>
    <ol v-else class="list">
      <li v-for="a in items" :key="a._id" :class="{ manual: MANUAL_TYPES.includes(a.type) }">
        <span class="icon" :title="ACTIVITY[a.type]?.label">{{ ACTIVITY[a.type]?.icon ?? '•' }}</span>
        <div>
          <div class="text">{{ a.text }}</div>
          <div class="muted small">
            {{ formatDateTime(a.date) }}<template v-if="a.author"> · {{ a.author.name }}</template>
            <template v-if="a.deal && !dealId"> · {{ a.deal.title }}</template>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.new-entry { background: var(--surface-2); border-radius: 6px; padding: 10px; margin-bottom: 14px; }
.types { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; }
.types button { border: 1px solid var(--border); background: var(--surface); border-radius: 999px; padding: 3px 10px; font: inherit; font-size: 0.8rem; cursor: pointer; color: var(--text-2); }
.types button.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-dark); font-weight: 600; }
textarea { margin-bottom: 8px; }
.err { color: var(--critical); }
.list { list-style: none; padding: 0; margin: 0; max-height: 520px; overflow: auto; }
.list li { display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--gridline); }
.icon { flex: none; width: 26px; height: 26px; border-radius: 50%; background: var(--surface-2); border: 1px solid var(--border); display: grid; place-items: center; font-size: 0.8rem; color: var(--text-2); }
.manual .icon { background: var(--accent-soft); border-color: transparent; color: var(--accent-dark); }
.text { font-size: 0.9rem; white-space: pre-wrap; }
</style>
