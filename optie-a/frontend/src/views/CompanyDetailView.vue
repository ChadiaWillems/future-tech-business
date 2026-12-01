<script setup>
import { onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api'
import NewDealModal from '../components/NewDealModal.vue'
import NewTaskModal from '../components/NewTaskModal.vue'
import OwnerPicker from '../components/OwnerPicker.vue'
import Timeline from '../components/Timeline.vue'
import {
  dateInput, daysOverdue, euro, formatDate, fullName, MAILING_LABEL, QUOTE_STATUS_CLASS, QUOTE_STATUS_LABEL, stageLabel,
} from '../format'
import { useAuthStore } from '../stores/auth'
import { useTasksStore } from '../stores/tasks'

const props = defineProps({ id: { type: String, required: true } })
const auth = useAuthStore()
const tasks = useTasksStore()
const company = ref(null)
const error = ref('')
const success = ref('')
const dealOpen = ref(false)
const taskOpen = ref(false)
const timelineVersion = ref(0)

async function load() {
  try {
    company.value = await api(`/companies/${props.id}`)
  } catch (e) {
    error.value = e.message
  }
}
onMounted(load)

async function refreshAll() {
  await load()
  timelineVersion.value++
  tasks.refreshOverdue()
}
function taskPlanned(t) {
  taskOpen.value = false
  success.value = `Taak "${t.description}" gepland op ${formatDate(t.dueDate)}.`
  timelineVersion.value++
}

// ---- maintenance contracts ----
const contractOpen = ref(false)
const emptyContract = () => ({ description: '', annualAmount: null, startDate: dateInput(0), endDate: dateInput(365) })
const contractForm = reactive(emptyContract())
const contractError = ref('')
/** Days until a contract ends (negative = expired). */
const daysLeft = (c) => -daysOverdue(c.endDate)
async function saveContract() {
  contractError.value = ''
  try {
    await api('/contracts', { method: 'POST', body: { ...contractForm, annualAmount: Number(contractForm.annualAmount) || 0, company: props.id } })
    contractOpen.value = false
    Object.assign(contractForm, emptyContract())
    await refreshAll()
  } catch (e) {
    contractError.value = e.message
  }
}
async function renew(c) {
  if (!confirm(`"${c.description}" met een jaar verlengen?`)) return
  await api(`/contracts/${c._id}/renew`, { method: 'PATCH', body: {} })
  success.value = 'Contract verlengd. De herinnering is afgesloten.'
  await refreshAll()
}
async function cancelContract(c) {
  if (!confirm(`"${c.description}" opzeggen? Er komen dan geen herinneringen meer.`)) return
  await api(`/contracts/${c._id}/cancel`, { method: 'PATCH' })
  success.value = 'Contract opgezegd.'
  await refreshAll()
}

// ---- consent and GDPR ----
const consentLabel = (c) => (c?.given === true ? 'ja' : c?.given === false ? 'nee' : 'onbekend')
const consentClass = (c) => (c?.given === true ? 'good' : c?.given === false ? '' : 'warning')
function consentHint(c) {
  if (c?.given == null) return 'Nog niet gevraagd: deze persoon krijgt geen mailings'
  const what = c.given ? 'Wil mailings ontvangen' : 'Wil geen mailings ontvangen'
  return c.date ? `${what} (doorgegeven op ${formatDate(c.date)})` : what
}
async function setConsent(contact, given) {
  await api(`/contacts/${contact._id}/consent`, { method: 'PATCH', body: { given } })
  await load()
}
// GDPR access: download all data as a JSON file
async function exportContact(contact) {
  const data = await api(`/contacts/${contact._id}/export`)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `gdpr-export-${contact.firstName}-${contact.lastName}.json`.toLowerCase().replace(/\s+/g, '-')
  a.click()
  URL.revokeObjectURL(a.href)
}
// GDPR erasure: wipe the personal data
async function anonymize(contact) {
  if (!confirm(`Alle persoonsgegevens van ${fullName(contact)} wissen? Dit kan niet ongedaan gemaakt worden.`)) return
  await api(`/contacts/${contact._id}/anonymize`, { method: 'POST' })
  success.value = `${fullName(contact)} is geanonimiseerd.`
  await load()
}

// ---- add a contact ----
const contactOpen = ref(false)
const emptyContact = () => ({ firstName: '', lastName: '', jobTitle: '', email: '', phone: '', consent: '' })
const contactForm = reactive(emptyContact())
const contactError = ref('')
async function saveContact() {
  contactError.value = ''
  try {
    const c = contactForm.consent
    await api('/contacts', {
      method: 'POST',
      body: { ...contactForm, company: props.id, consent: c === 'yes' ? true : c === 'no' ? false : null },
    })
    contactOpen.value = false
    Object.assign(contactForm, emptyContact())
    await load()
  } catch (e) {
    contactError.value = e.message
  }
}
</script>

<template>
  <div class="page">
    <div v-if="error" class="alert error">{{ error }}</div>
    <template v-if="company">
      <RouterLink to="/bedrijven" class="small">← Alle bedrijven</RouterLink>
      <div class="page-header" style="margin-top: 8px">
        <div>
          <h1>{{ company.name }}</h1>
          <p class="subtitle">
            {{ company.city }} · {{ company.vatNumber ?? 'geen btw-nummer' }}
            <template v-if="company.sector"> · {{ company.sector }}</template>
          </p>
          <p v-if="company.aliases?.length" class="small muted" style="margin: 4px 0 0">Ook gekend als: {{ company.aliases.join(', ') }}</p>
        </div>
        <div class="header-actions">
          <div class="actions">
            <button class="btn" @click="taskOpen = true">+ Taak plannen</button>
            <button class="btn primary" @click="dealOpen = true">+ Nieuwe verkoopkans</button>
          </div>
          <OwnerPicker
            v-if="auth.seesAll"
            :path="`/companies/${company._id}/owner`"
            :current="company.owner"
            hint="Open verkoopkansen, taken en contracten van deze klant gaan mee."
            @changed="refreshAll"
          />
        </div>
      </div>
      <div v-if="success" class="alert success">{{ success }}</div>

      <div class="card">
        <div class="section-header">
          <h2>Contactpersonen ({{ company.contacts.length }})</h2>
          <button class="btn small" @click="contactOpen = !contactOpen">+ Contactpersoon</button>
        </div>
        <form v-if="contactOpen" class="form-grid inline-form" @submit.prevent="saveContact">
          <label class="field">Voornaam <input v-model="contactForm.firstName" required /></label>
          <label class="field">Naam <input v-model="contactForm.lastName" /></label>
          <label class="field">Functie <input v-model="contactForm.jobTitle" /></label>
          <label class="field">E-mail <input v-model="contactForm.email" type="email" /></label>
          <label class="field">Telefoon <input v-model="contactForm.phone" /></label>
          <label class="field">Toestemming mailing
            <select v-model="contactForm.consent"><option value="">onbekend</option><option value="yes">ja</option><option value="no">nee</option></select>
          </label>
          <button class="btn primary" type="submit">Opslaan</button>
          <div v-if="contactError" class="alert error" style="grid-column: 1 / -1">{{ contactError }}</div>
        </form>
        <table v-if="company.contacts.length">
          <thead><tr><th>Naam</th><th>Functie</th><th>E-mail</th><th>Telefoon</th><th>Toestemming</th><th>Mailing</th><th>Privacy</th></tr></thead>
          <tbody>
            <tr v-for="c in company.contacts" :key="c._id" :class="{ dimmed: c.anonymized }">
              <td>{{ fullName(c) }}</td>
              <td class="muted">{{ c.jobTitle }}</td>
              <td><span v-if="c.email">{{ c.email }}</span><span v-else-if="!c.anonymized" class="badge warning">geen e-mail</span></td>
              <td class="muted">{{ c.phone }}</td>
              <td>
                <span class="badge" :class="consentClass(c.consent)" :title="consentHint(c.consent)">{{ consentLabel(c.consent) }}</span>
                <template v-if="!c.anonymized">
                  <button v-if="c.consent?.given !== true" class="link-btn small" @click="setConsent(c, true)"> → ja</button>
                  <button v-if="c.consent?.given !== false" class="link-btn small" @click="setConsent(c, false)"> → nee</button>
                </template>
              </td>
              <td><span class="badge" :class="{ good: c.mailingStatus === 'mailing' }">{{ MAILING_LABEL[c.mailingStatus] }}</span></td>
              <td>
                <div v-if="!c.anonymized" class="actions">
                  <button class="btn small" @click="exportContact(c)">Exporteren</button>
                  <button class="btn small danger" @click="anonymize(c)">Anonimiseren</button>
                </div>
                <span v-else class="muted small">geanonimiseerd {{ formatDate(c.anonymizedAt) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else class="empty">Nog geen contactpersonen.</div>
      </div>

      <div class="grid grid-2" style="margin-top: 16px">
        <div class="card">
          <h2>Verkoopkansen ({{ company.deals.length }})</h2>
          <table v-if="company.deals.length">
            <thead><tr><th>Titel</th><th>Fase</th><th class="num">Waarde</th><th></th></tr></thead>
            <tbody>
              <tr v-for="d in company.deals" :key="d._id">
                <td>{{ d.title }}<div v-if="d.contact" class="muted small">{{ fullName(d.contact) }}</div></td>
                <td><span class="badge">{{ stageLabel(d.stage) }}</span></td>
                <td class="num">{{ euro(d.value) }}</td>
                <td><RouterLink class="btn small" :to="`/deals/${d._id}/offerte`">Offerte</RouterLink></td>
              </tr>
            </tbody>
          </table>
          <div v-else class="empty">Nog geen verkoopkansen.</div>
        </div>
        <div class="card">
          <h2>Offertes ({{ company.quotes.length }})</h2>
          <table v-if="company.quotes.length">
            <thead><tr><th>Verkoopkans</th><th>Versie</th><th>Status</th><th>Verstuurd</th><th class="num">Totaal</th></tr></thead>
            <tbody>
              <tr v-for="q in company.quotes" :key="q._id" class="clickable" @click="$router.push(`/deals/${q.deal._id}/offerte`)">
                <td>{{ q.deal?.title }}</td>
                <td>v{{ q.version }}</td>
                <td><span class="badge" :class="QUOTE_STATUS_CLASS[q.status]">{{ QUOTE_STATUS_LABEL[q.status] }}</span></td>
                <td>{{ formatDate(q.sentAt) }}</td>
                <td class="num">{{ euro(q.total) }}</td>
              </tr>
            </tbody>
          </table>
          <div v-else class="empty">Nog geen offertes.</div>
        </div>
      </div>

      <div class="grid grid-2" style="margin-top: 16px">
        <div class="card">
          <div class="section-header">
            <h2>Onderhoudscontracten</h2>
            <button class="btn small" @click="contractOpen = !contractOpen">+ Contract</button>
          </div>
          <form v-if="contractOpen" class="form-grid inline-form" @submit.prevent="saveContract">
            <label class="field" style="grid-column: 1 / -1">Omschrijving <input v-model="contractForm.description" required placeholder="bv. Onderhoud 40 bureaustoelen" /></label>
            <label class="field">Jaarbedrag (€) <input v-model="contractForm.annualAmount" type="number" min="0" step="10" required /></label>
            <label class="field">Start <input v-model="contractForm.startDate" type="date" required /></label>
            <label class="field">Einde <input v-model="contractForm.endDate" type="date" required /></label>
            <button class="btn primary" type="submit">Opslaan</button>
            <div v-if="contractError" class="alert error" style="grid-column: 1 / -1">{{ contractError }}</div>
          </form>
          <table v-if="company.contracts.length">
            <thead><tr><th>Contract</th><th class="num">Per jaar</th><th>Loopt tot</th><th></th></tr></thead>
            <tbody>
              <tr v-for="c in company.contracts" :key="c._id" :class="{ dimmed: c.status === 'cancelled' }">
                <td>{{ c.description }}</td>
                <td class="num">{{ euro(c.annualAmount) }}</td>
                <td>
                  {{ formatDate(c.endDate) }}
                  <span v-if="c.status === 'cancelled'" class="badge">opgezegd</span>
                  <span v-else-if="daysLeft(c) < 0" class="badge critical">verlopen</span>
                  <span v-else-if="daysLeft(c) <= 60" class="badge warning">nog {{ daysLeft(c) }} dagen</span>
                </td>
                <td class="num">
                  <div v-if="c.status === 'active'" class="actions" style="justify-content: flex-end">
                    <button class="btn small primary" @click="renew(c)">Verlengen</button>
                    <button class="btn small" @click="cancelContract(c)">Opzeggen</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <div v-else-if="!contractOpen" class="empty">Geen onderhoudscontracten.</div>
          <p class="muted small">Twee maanden voor het einde krijgt de verkoper automatisch een herinnering om te verlengen.</p>
        </div>
        <div class="card">
          <Timeline :company-id="company._id" :version="timelineVersion" />
        </div>
      </div>
    </template>

    <NewDealModal v-if="dealOpen" :company-id="id" @close="dealOpen = false" @created="refreshAll" />
    <NewTaskModal v-if="taskOpen" :company-id="id" @close="taskOpen = false" @created="taskPlanned" />
  </div>
</template>

<style scoped>
.header-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
</style>
