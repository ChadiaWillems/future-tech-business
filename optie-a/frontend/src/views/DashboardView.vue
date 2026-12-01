<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api'
import OverdueList from '../components/OverdueList.vue'
import StageChart from '../components/StageChart.vue'
import { daysOverdue, euro, formatDate, isDueToday, isOverdue, stageLabel, taskCompany, taskLink } from '../format'
import { useAuthStore } from '../stores/auth'
import { useTasksStore } from '../stores/tasks'
import { useAutoRefresh } from '../useAutoRefresh'

const auth = useAuthStore()
const tasks = useTasksStore()
const data = ref(null)
const error = ref('')

async function load() {
  try {
    data.value = await api('/dashboard')
    error.value = ''
    tasks.refreshOverdue()
  } catch (e) {
    // If a refresh fails briefly, what you saw stays; only show a message the first time.
    if (!data.value) error.value = e.message
  }
}
onMounted(load)
useAutoRefresh(load)

const openStages = computed(() => data.value?.byStage.filter((s) => s.stage !== 'won' && s.stage !== 'lost') ?? [])
const stage = (key) => data.value?.byStage.find((s) => s.stage === key)
const daysLeft = (c) => -daysOverdue(c.endDate)
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h1>Dag {{ auth.user?.name?.split(' ')[0] }}</h1>
        <p class="subtitle">{{ auth.seesAll ? 'Overzicht van alle verkoopkansen' : 'Jouw taken en verkoopkansen' }}</p>
      </div>
    </div>
    <div v-if="error" class="alert error">{{ error }}</div>

    <!-- MANAGEMENT / ADMIN -->
    <template v-if="data?.role === 'management'">
      <div class="grid grid-4">
        <div class="card tile">
          <span class="tile-label">Forecast</span>
          <span class="tile-value">{{ euro(data.forecast) }}</span>
          <span class="muted small">verwachte omzet uit {{ euro(openStages.reduce((s, x) => s + x.value, 0)) }} open</span>
        </div>
        <div class="card tile">
          <span class="tile-label">Openstaande offertes</span>
          <span class="tile-value">{{ data.openQuotes.count }}</span>
          <span class="muted small">samen {{ euro(data.openQuotes.value) }}</span>
        </div>
        <div class="card tile">
          <span class="tile-label">Gewonnen</span>
          <span class="tile-value">{{ euro(stage('won').value) }}</span>
          <span class="muted small">{{ stage('won').count }} verkoopkansen</span>
        </div>
        <div class="card tile" :class="{ alarm: data.overdue.length }">
          <span class="tile-label">Te late opvolgingen</span>
          <span class="tile-value">{{ data.overdue.length }}</span>
          <span class="small">{{ data.overdue.length ? '⚠ actie nodig' : 'alles op schema' }}</span>
        </div>
      </div>

      <div class="grid grid-2" style="margin-top: 16px">
        <div class="card"><StageChart :data="data.byStage" /></div>
        <div class="card">
          <h2>Per verkoper</h2>
          <table>
            <thead><tr><th>Verkoper</th><th class="num">Open</th><th class="num">Open waarde</th><th class="num">Forecast</th><th class="num">Gewonnen</th></tr></thead>
            <tbody>
              <tr v-for="s in data.bySalesperson" :key="s._id">
                <td>{{ s.name }}</td><td class="num">{{ s.openCount }}</td><td class="num">{{ euro(s.openValue) }}</td>
                <td class="num"><strong>{{ euro(s.forecast) }}</strong></td><td class="num">{{ euro(s.wonValue) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="muted small explanation">
            Forecast = waarde × winstkans van de fase:
            <template v-for="(s, i) in openStages" :key="s.stage">{{ i ? ', ' : '' }}{{ stageLabel(s.stage).toLowerCase() }} {{ Math.round(s.probability * 100) }}%</template>.
          </p>
        </div>
      </div>

      <div class="grid grid-2" style="margin-top: 16px">
        <div class="card">
          <h2 class="red">Te late opvolgingen ({{ data.overdue.length }})</h2>
          <OverdueList :tasks="data.overdue" show-assignee />
        </div>
        <div class="card">
          <h2>Contracten die binnenkort aflopen</h2>
          <div v-if="!data.contracts.length" class="empty">Geen contracten die de komende 60 dagen aflopen.</div>
          <table v-else>
            <thead><tr><th>Klant</th><th>Contract</th><th>Verkoper</th><th>Einde</th></tr></thead>
            <tbody>
              <tr v-for="c in data.contracts" :key="c._id" class="clickable" @click="$router.push(`/bedrijven/${c.company._id}`)">
                <td>{{ c.company?.name }}</td><td>{{ c.description }}<div class="muted small">{{ euro(c.annualAmount) }} per jaar</div></td>
                <td>{{ c.owner?.name }}</td>
                <td>{{ formatDate(c.endDate) }} <span class="badge" :class="daysLeft(c) < 0 ? 'critical' : 'warning'">{{ daysLeft(c) < 0 ? 'verlopen' : `nog ${daysLeft(c)} d` }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- SALES -->
    <template v-else-if="data?.role === 'sales'">
      <div class="grid grid-4">
        <div class="card tile">
          <span class="tile-label">Mijn open verkoopkansen</span>
          <span class="tile-value">{{ data.deals.length }}</span>
          <span class="muted small">samen {{ euro(data.openValue) }}</span>
        </div>
        <div class="card tile">
          <span class="tile-label">Mijn forecast</span>
          <span class="tile-value">{{ euro(data.forecast) }}</span>
          <span class="muted small">gewogen met de winstkans per fase</span>
        </div>
        <div class="card tile">
          <span class="tile-label">Open taken</span>
          <span class="tile-value">{{ data.openTasks.length }}</span>
          <RouterLink to="/taken" class="small">Alle taken →</RouterLink>
        </div>
        <div class="card tile" :class="{ alarm: data.overdue.length }">
          <span class="tile-label">Te late opvolgingen</span>
          <span class="tile-value">{{ data.overdue.length }}</span>
          <span class="small">{{ data.overdue.length ? '⚠ actie nodig' : 'alles op schema' }}</span>
        </div>
      </div>

      <div v-if="data.overdue.length" class="card" style="margin-top: 16px">
        <h2 class="red">Te late opvolgingen</h2>
        <OverdueList :tasks="data.overdue" />
      </div>

      <div v-if="data.contracts.length" class="card" style="margin-top: 16px">
        <h2>Contracten die binnenkort aflopen</h2>
        <table>
          <tbody>
            <tr v-for="c in data.contracts" :key="c._id" class="clickable" @click="$router.push(`/bedrijven/${c.company._id}`)">
              <td>{{ c.company?.name }}</td><td>{{ c.description }}</td><td class="num">{{ euro(c.annualAmount) }}/jaar</td>
              <td>{{ formatDate(c.endDate) }} <span class="badge" :class="daysLeft(c) < 0 ? 'critical' : 'warning'">{{ daysLeft(c) < 0 ? 'verlopen' : `nog ${daysLeft(c)} d` }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="grid grid-2" style="margin-top: 16px">
        <div class="card">
          <h2>Mijn open taken</h2>
          <div v-if="!data.openTasks.length" class="empty">Geen open taken.</div>
          <table v-else>
            <thead><tr><th>Taak</th><th>Klant</th><th>Vervaldatum</th></tr></thead>
            <tbody>
              <tr v-for="t in data.openTasks" :key="t._id" class="clickable" :class="{ overdue: isOverdue(t) }" @click="$router.push(taskLink(t))">
                <td>{{ t.description }}</td>
                <td>{{ taskCompany(t) }}</td>
                <td>{{ formatDate(t.dueDate) }} <span v-if="isDueToday(t)" class="badge warning">vandaag</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="card">
          <h2>Mijn verkoopkansen</h2>
          <div v-if="!data.deals.length" class="empty">Nog geen open verkoopkansen. <RouterLink to="/verkoopkansen">Maak er een aan</RouterLink></div>
          <table v-else>
            <thead><tr><th>Bedrijf</th><th>Verkoopkans</th><th>Fase</th><th class="num">Waarde</th></tr></thead>
            <tbody>
              <tr v-for="d in data.deals" :key="d._id" class="clickable" @click="$router.push(`/deals/${d._id}/offerte`)">
                <td>{{ d.company?.name }}</td><td>{{ d.title }}</td>
                <td><span class="badge">{{ stageLabel(d.stage) }}</span></td>
                <td class="num">{{ euro(d.value) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <div v-else-if="!error" class="empty">Laden…</div>
  </div>
</template>

<style scoped>
.tile { display: flex; flex-direction: column; gap: 4px; }
.tile-label { font-size: 0.8rem; color: var(--text-2); font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; }
.tile-value { font-size: 1.8rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.tile.alarm { border-color: #e8c3ba; background: var(--critical-soft); }
.tile.alarm .tile-value, .tile.alarm .small { color: var(--critical); }
.red { color: var(--critical); }
.explanation { margin: 10px 0 0; }
</style>
