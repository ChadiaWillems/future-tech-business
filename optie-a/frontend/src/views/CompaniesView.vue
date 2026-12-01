<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { api } from '../api'
import { fullName, MAILING_LABEL } from '../format'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const tab = ref('companies')
const search = ref('')
const companies = ref([])
const contacts = ref([])
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  const q = search.value ? `?search=${encodeURIComponent(search.value)}` : ''
  try {
    if (tab.value === 'companies') companies.value = await api(`/companies${q}`)
    else contacts.value = await api(`/contacts${q}`)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
let debounce
watch(search, () => { clearTimeout(debounce); debounce = setTimeout(load, 250) })
watch(tab, load)
onMounted(load)

// --- add a company, with a warning when it already exists ---
const formOpen = ref(false)
const form = reactive({ name: '', city: '', vatNumber: '', sector: '' })
const duplicate = ref(null)
const formError = ref('')

async function save(force = false) {
  formError.value = ''
  try {
    const created = await api('/companies', { method: 'POST', body: { ...form, force } })
    router.push(`/bedrijven/${created._id}`)
  } catch (e) {
    if (e.status === 409) duplicate.value = { ...e.data.duplicate, visible: e.data.visible }
    else formError.value = e.message
  }
}
function close() {
  formOpen.value = false
  duplicate.value = null
  Object.assign(form, { name: '', city: '', vatNumber: '', sector: '' })
}
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h1>Bedrijven en contacten</h1>
        <p class="subtitle">{{ auth.seesAll ? 'Alle klanten' : 'Jouw klanten' }}</p>
      </div>
      <button class="btn primary" @click="formOpen = true">+ Bedrijf toevoegen</button>
    </div>

    <div class="actions" style="margin-bottom: 14px">
      <input v-model="search" class="search" type="search" :placeholder="tab === 'companies' ? 'Zoek op naam, gemeente of btw-nummer…' : 'Zoek op naam of e-mail…'" />
      <div class="tabs">
        <button :class="{ active: tab === 'companies' }" @click="tab = 'companies'">Bedrijven</button>
        <button :class="{ active: tab === 'contacts' }" @click="tab = 'contacts'">Contactpersonen</button>
      </div>
    </div>
    <div v-if="error" class="alert error">{{ error }}</div>

    <div class="card" style="padding: 6px 8px">
      <table v-if="tab === 'companies'">
        <thead>
          <tr><th>Naam</th><th>Gemeente</th><th>Btw-nummer</th><th>Sector</th><th class="num">Contacten</th><th class="num">Verkoopkansen</th><th v-if="auth.seesAll">Verkoper</th></tr>
        </thead>
        <tbody>
          <tr v-for="c in companies" :key="c._id" class="clickable" @click="router.push(`/bedrijven/${c._id}`)">
            <td>
              <strong>{{ c.name }}</strong>
              <div v-if="c.aliases?.length" class="muted small">ook gekend als {{ c.aliases.join(', ') }}</div>
            </td>
            <td>{{ c.city }}</td>
            <td><span v-if="c.vatNumber">{{ c.vatNumber }}</span><span v-else class="badge warning">geen btw</span></td>
            <td class="muted">{{ c.sector }}</td>
            <td class="num">{{ c.contactCount }}</td>
            <td class="num">{{ c.dealCount }}</td>
            <td v-if="auth.seesAll">{{ c.owner?.name ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
      <table v-else>
        <thead><tr><th>Naam</th><th>Bedrijf</th><th>Functie</th><th>E-mail</th><th>Mailing</th></tr></thead>
        <tbody>
          <tr v-for="c in contacts" :key="c._id" class="clickable" @click="router.push(`/bedrijven/${c.company?._id}`)">
            <td>{{ fullName(c) }}</td>
            <td>{{ c.company?.name }}</td>
            <td class="muted">{{ c.jobTitle }}</td>
            <td><span v-if="c.email">{{ c.email }}</span><span v-else class="badge warning">geen e-mail</span></td>
            <td><span class="badge" :class="{ good: c.mailingStatus === 'mailing' }">{{ MAILING_LABEL[c.mailingStatus] }}</span></td>
          </tr>
        </tbody>
      </table>
      <div v-if="!loading && (tab === 'companies' ? !companies.length : !contacts.length)" class="empty">
        <template v-if="search">Niets gevonden voor "{{ search }}".</template>
        <template v-else-if="tab === 'companies'">Je hebt nog geen klanten. <a href="#" @click.prevent="formOpen = true">Voeg een bedrijf toe.</a></template>
        <template v-else>Nog geen contactpersonen.</template>
      </div>
    </div>

    <div v-if="formOpen" class="overlay" @click.self="close">
      <form class="modal" @submit.prevent="save(false)">
        <h2>Bedrijf toevoegen</h2>
        <div v-if="duplicate" class="alert warning">
          <strong>Dit bedrijf bestaat al.</strong><br />
          <RouterLink v-if="duplicate.visible" :to="`/bedrijven/${duplicate._id}`">{{ duplicate.name }}</RouterLink><strong v-else>{{ duplicate.name }}</strong> ({{ duplicate.city }})
          {{ duplicate.explanation }}<template v-if="duplicate.owner"> en is een klant van {{ duplicate.owner }}</template>.
          <div class="actions" style="margin-top: 8px">
            <RouterLink v-if="duplicate.visible" class="btn small" :to="`/bedrijven/${duplicate._id}`">Ga naar bestaand bedrijf</RouterLink>
            <button type="button" class="btn small" @click="save(true)">Toch toevoegen</button>
          </div>
        </div>
        <div v-if="formError" class="alert error">{{ formError }}</div>
        <div class="form-grid" style="grid-template-columns: 1fr 1fr">
          <label class="field" style="grid-column: span 2">Naam <input v-model="form.name" required @input="duplicate = null" /></label>
          <label class="field">Gemeente <input v-model="form.city" @input="duplicate = null" /></label>
          <label class="field">Btw-nummer <input v-model="form.vatNumber" placeholder="BE0123.456.789" @input="duplicate = null" /></label>
          <label class="field" style="grid-column: span 2">Sector <input v-model="form.sector" /></label>
        </div>
        <div class="actions">
          <button type="button" class="btn" @click="close">Annuleren</button>
          <button type="submit" class="btn primary">Opslaan</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.tabs { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; background: var(--surface); }
.tabs button { border: none; background: none; padding: 8px 14px; font: inherit; font-size: 0.9rem; cursor: pointer; color: var(--text-2); }
.tabs button.active { background: var(--accent-soft); color: var(--accent-dark); font-weight: 600; }
</style>
