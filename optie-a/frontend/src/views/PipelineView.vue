<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import draggable from 'vuedraggable'
import NewDealModal from '../components/NewDealModal.vue'
import { euro, isOpenStage, STAGES } from '../format'
import { useAuthStore } from '../stores/auth'
import { useDealsStore } from '../stores/deals'
import { useTasksStore } from '../stores/tasks'
import { useAutoRefresh } from '../useAutoRefresh'

const auth = useAuthStore()
const store = useDealsStore()
const tasks = useTasksStore()
const dragging = ref(false)
const dealOpen = ref(false)
const error = ref('')
const salesperson = ref('')
const lastCreated = ref(null)

// One list per column; vuedraggable moves the cards between these lists itself.
const columns = reactive(Object.fromEntries(STAGES.map((s) => [s.key, []])))

function distribute() {
  for (const s of STAGES) {
    columns[s.key] = store.deals.filter((d) => d.stage === s.key && (!salesperson.value || d.owner?._id === salesperson.value))
  }
}
watch(() => store.deals, distribute, { deep: true })
watch(salesperson, distribute)
onMounted(async () => {
  await store.fetch()
  distribute()
})
// What a colleague moves shows up within 30 seconds (not while you are dragging or have a dialog open).
useAutoRefresh(() => store.fetch(), { skip: () => dragging.value || dealOpen.value })

const salespeople = computed(() => {
  const map = new Map()
  for (const d of store.deals) if (d.owner) map.set(d.owner._id, d.owner.name)
  return [...map].sort((a, b) => a[1].localeCompare(b[1]))
})
const total = (stage) => columns[stage].reduce((sum, d) => sum + (d.value ?? 0), 0)

/** A card was dropped in another column: PATCH /deals/:id/stage. */
async function onChange(evt, stage) {
  if (!evt.added) return
  error.value = ''
  try {
    await store.move(evt.added.element._id, stage)
  } catch (e) {
    error.value = e.status === 409 ? e.message : `Verplaatsen lukt niet: ${e.message}`
    distribute()
  } finally {
    // won/lost closes follow-ups: update the bell right away.
    tasks.refreshOverdue()
  }
}

function created(deal) {
  lastCreated.value = deal._id
  setTimeout(() => (lastCreated.value = null), 4000)
}
</script>

<template>
  <div class="page wide">
    <div class="page-header">
      <div>
        <h1>Verkoopkansen</h1>
        <p class="subtitle">Sleep een kaartje naar een andere kolom om de fase te wijzigen.</p>
      </div>
      <div class="actions">
        <select v-if="auth.seesAll" v-model="salesperson" aria-label="Filter op verkoper">
          <option value="">Alle verkopers</option>
          <option v-for="[id, name] in salespeople" :key="id" :value="id">{{ name }}</option>
        </select>
        <button class="btn primary" @click="dealOpen = true">+ Nieuwe verkoopkans</button>
      </div>
    </div>
    <div v-if="error || store.error" class="alert error">{{ error || store.error }}</div>

    <div class="board">
      <section v-for="s in STAGES" :key="s.key" class="column" :class="s.key">
        <header>
          <div class="column-title">
            <span>{{ s.label }}</span>
            <span class="count">{{ columns[s.key].length }}</span>
          </div>
          <div class="column-total">{{ euro(total(s.key)) }}</div>
        </header>
        <draggable
          :list="columns[s.key]"
          group="deals"
          item-key="_id"
          class="cards"
          ghost-class="ghost"
          :animation="150"
          @start="dragging = true"
          @end="dragging = false"
          @change="onChange($event, s.key)"
        >
          <template #item="{ element: d }">
            <article class="deal" :class="{ new: d._id === lastCreated }">
              <div class="deal-company">{{ d.company?.name }}</div>
              <div class="deal-title">{{ d.title }}</div>
              <div class="deal-footer">
                <strong>{{ euro(d.value) }}</strong>
                <span v-if="auth.seesAll" class="muted small">{{ d.owner?.name?.split(' ')[0] }}</span>
              </div>
              <RouterLink class="quote-link" :class="{ muted: !isOpenStage(d.stage) }" :to="`/deals/${d._id}/offerte`" @mousedown.stop>
                {{ isOpenStage(d.stage) ? 'Offerte maken →' : 'Bekijken' }}
              </RouterLink>
            </article>
          </template>
        </draggable>
      </section>
    </div>

    <NewDealModal v-if="dealOpen" @close="dealOpen = false" @created="created" />
  </div>
</template>

<style scoped>
.wide { max-width: none; }
.board { display: grid; grid-template-columns: repeat(6, minmax(200px, 1fr)); gap: 12px; overflow-x: auto; padding-bottom: 8px; }
.column { background: #ddd6ca; border-radius: var(--radius); display: flex; flex-direction: column; min-height: 60vh; }
.column header { padding: 12px 12px 8px; border-top: 3px solid var(--mauve); border-radius: var(--radius) var(--radius) 0 0; }
.column.lead header { border-top-color: var(--sand); }
.column.visit header { border-top-color: var(--brown); }
.column.quote header { border-top-color: var(--orange-red); }
.column.negotiation header { border-top-color: var(--red-brown); }
.column.won header { border-top-color: var(--good); }
.column.lost header { border-top-color: var(--mauve); }
.column.lost .deal { opacity: 0.75; }
.column-title { display: flex; justify-content: space-between; font-weight: 700; font-size: 0.9rem; }
.count { background: rgba(0, 0, 0, 0.08); border-radius: 10px; padding: 0 8px; font-size: 0.78rem; line-height: 1.6; }
.column-total { font-size: 1.05rem; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
.cards { flex: 1; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 8px; min-height: 80px; }
.deal { background: var(--surface); border-radius: 6px; padding: 10px 12px; box-shadow: var(--shadow); cursor: grab; border-left: 3px solid transparent; }
.deal:active { cursor: grabbing; }
.deal.new { border-left-color: var(--accent); animation: flash 1.2s ease 2; }
@keyframes flash { 50% { box-shadow: 0 0 0 3px var(--accent-soft); } }
.deal-company { font-weight: 700; font-size: 0.9rem; }
.deal-title { font-size: 0.82rem; color: var(--text-2); margin: 2px 0 8px; }
.deal-footer { display: flex; justify-content: space-between; align-items: baseline; font-variant-numeric: tabular-nums; }
.quote-link { display: block; margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--gridline); font-size: 0.8rem; font-weight: 600; }
.ghost { opacity: 0.4; background: var(--accent-soft); }
</style>
