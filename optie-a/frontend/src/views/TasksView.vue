<script setup>
import { onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { api } from '../api'
import CompleteTaskModal from '../components/CompleteTaskModal.vue'
import NewTaskModal from '../components/NewTaskModal.vue'
import { formatDate, formatDateTime, isDueToday, isOverdue, OUTCOME_LABEL, overdueLabel, taskCompany, taskLink } from '../format'
import { useAuthStore } from '../stores/auth'
import { useTasksStore } from '../stores/tasks'
import { useAutoRefresh } from '../useAutoRefresh'

const auth = useAuthStore()
const store = useTasksStore()
const route = useRoute()
const router = useRouter()
const FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Te laat' },
  { key: 'completed', label: 'Afgewerkt' },
]
const filter = ref(route.query.filter ?? 'open')
const tasks = ref([])
const error = ref('')
const message = ref('')
const completing = ref(null)
const newTaskOpen = ref(false)

let loaded = false
async function load() {
  try {
    tasks.value = await api(filter.value === 'overdue' ? '/tasks?overdue=true' : `/tasks?status=${filter.value}`)
    error.value = ''
    loaded = true
  } catch (e) {
    // During auto-refresh the list stays; only show a message when nothing was shown yet.
    if (!loaded) error.value = e.message
  }
}
watch(filter, (f) => {
  router.replace({ query: { filter: f } })
  message.value = ''
  loaded = false
  load()
})
watch(() => route.query.filter, (f) => { if (f && f !== filter.value) filter.value = f })
onMounted(load)
useAutoRefresh(load, { skip: () => !!completing.value || newTaskOpen.value })

/** Done: close the dialog, update the list and the bell right away. */
async function completed(res) {
  completing.value = null
  if (res?.nextTask) message.value = `Opvolging geregistreerd. Volgende opvolging gepland op ${formatDate(res.nextTask.dueDate)}.`
  else if (res) message.value = 'Opvolging geregistreerd.'
  await load()
  store.refreshOverdue()
}

async function reopen(t) {
  error.value = ''
  try {
    await api(`/tasks/${t._id}/reopen`, { method: 'PATCH' })
    message.value = `"${t.description}" staat terug open.`
    await load()
    store.refreshOverdue()
  } catch (e) {
    error.value = e.message
  }
}

function taskCreated(t) {
  newTaskOpen.value = false
  message.value = `Taak "${t.description}" gepland op ${formatDate(t.dueDate)}.`
  load()
}
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h1>Taken</h1>
        <p class="subtitle">Opvolgingen komen automatisch: bij een nieuwe lead, een verstuurde offerte, een stilgevallen verkoopkans of een contract dat afloopt.</p>
      </div>
      <button class="btn primary" @click="newTaskOpen = true">+ Taak plannen</button>
    </div>
    <div class="actions" style="margin-bottom: 14px">
      <button v-for="f in FILTERS" :key="f.key" class="btn" :class="{ primary: filter === f.key }" @click="filter = f.key">
        {{ f.label }}<span v-if="f.key === 'overdue' && store.overdueCount" class="badge critical" style="margin-left: 4px">{{ store.overdueCount }}</span>
      </button>
    </div>
    <div v-if="error" class="alert error">{{ error }}</div>
    <div v-if="message" class="alert success">{{ message }}</div>

    <div class="card" style="padding: 6px 8px">
      <table v-if="tasks.length">
        <thead>
          <tr>
            <th>Taak</th><th>Klant / verkoopkans</th><th v-if="auth.seesAll">Verkoper</th>
            <th>{{ filter === 'completed' ? 'Resultaat' : 'Vervaldatum' }}</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in tasks" :key="t._id" :class="{ overdue: isOverdue(t) }">
            <td>
              <strong>{{ t.description }}</strong>
              <div v-if="t.completed && t.note" class="muted small note">"{{ t.note }}"</div>
            </td>
            <td>{{ taskCompany(t) }}<div class="muted small">{{ t.deal?.title }}</div></td>
            <td v-if="auth.seesAll">{{ t.assignee?.name ?? '—' }}</td>
            <td v-if="t.completed">
              <span class="badge good">{{ OUTCOME_LABEL[t.outcome] ?? 'afgewerkt' }}</span>
              <div class="muted small">{{ formatDateTime(t.completedAt) }}</div>
            </td>
            <td v-else>
              {{ formatDate(t.dueDate) }}
              <span v-if="isOverdue(t)" class="badge critical">! {{ overdueLabel(t.dueDate) }}</span>
              <span v-else-if="isDueToday(t)" class="badge warning">vandaag</span>
            </td>
            <td class="num">
              <div class="actions" style="justify-content: flex-end">
                <RouterLink v-if="t.deal || t.company" class="btn small" :to="taskLink(t)">Openen</RouterLink>
                <button v-if="!t.completed" class="btn small primary" @click="completing = t">Opvolging registreren…</button>
                <button v-else class="btn small" @click="reopen(t)">Heropenen</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty">Geen taken in deze lijst.</div>
    </div>

    <CompleteTaskModal v-if="completing" :task="completing" @close="completing = null" @completed="completed" />
    <NewTaskModal v-if="newTaskOpen" @close="newTaskOpen = false" @created="taskCreated" />
  </div>
</template>

<style scoped>
.note { font-style: italic; margin-top: 2px; }
</style>
