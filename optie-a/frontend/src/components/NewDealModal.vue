<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { api } from '../api'
import { fullName } from '../format'
import { useAuthStore } from '../stores/auth'
import { useDealsStore } from '../stores/deals'

/**
 * New deal. A new customer calls? Then you create the company (and contact) right here,
 * without going to "Bedrijven" first.
 */
const props = defineProps({ companyId: { type: String, default: '' } })
const emit = defineEmits(['close', 'created'])

const auth = useAuthStore()
const dealsStore = useDealsStore()
const companies = ref([])
const contacts = ref([])
const salespeople = ref([])
const error = ref('')
const busy = ref(false)
const newCompany = ref(false)
const duplicate = ref(null)
const form = reactive({ company: props.companyId, contact: '', title: '', value: null, owner: '' })
const nc = reactive({ name: '', city: '', vatNumber: '', firstName: '', lastName: '', email: '', phone: '' })

onMounted(async () => {
  companies.value = await api('/companies')
  if (auth.seesAll) salespeople.value = (await api('/users')).filter((u) => u.role === 'sales' && u.active !== false)
})

watch(
  () => form.company,
  async (id) => {
    form.contact = ''
    contacts.value = id ? (await api(`/contacts?company=${id}`)).filter((c) => !c.anonymized) : []
    if (contacts.value.length === 1) form.contact = contacts.value[0]._id
  },
  { immediate: true },
)

/** An existing company was found instead of a new one: use that one. */
async function useExisting() {
  if (!companies.value.some((c) => c._id === duplicate.value._id)) companies.value = await api('/companies')
  form.company = duplicate.value._id
  newCompany.value = false
  duplicate.value = null
}

async function createCompany(force = false) {
  const company = await api('/companies', {
    method: 'POST',
    body: { name: nc.name, city: nc.city, vatNumber: nc.vatNumber || undefined, force },
  })
  let contact = null
  if (nc.firstName.trim()) {
    contact = await api('/contacts', {
      method: 'POST',
      body: { company: company._id, firstName: nc.firstName, lastName: nc.lastName, email: nc.email, phone: nc.phone, consent: null },
    })
  }
  return { company, contact }
}

async function save(force = false) {
  error.value = ''
  busy.value = true
  try {
    const body = { title: form.title, value: Number(form.value) || 0 }
    if (newCompany.value) {
      const { company, contact } = await createCompany(force)
      body.company = company._id
      if (contact) body.contact = contact._id
      // The company exists now: do not create it again if something fails further on.
      companies.value.push(company)
      form.company = company._id
      newCompany.value = false
    } else {
      body.company = form.company
      if (form.contact) body.contact = form.contact
    }
    if (form.owner) body.owner = form.owner
    const deal = await dealsStore.create(body)
    emit('created', deal)
    emit('close')
  } catch (e) {
    if (e.status === 409 && e.data?.duplicate) duplicate.value = { ...e.data.duplicate, visible: e.data.visible }
    else error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <form class="modal wide" @submit.prevent="save(false)">
      <h2>Nieuwe verkoopkans</h2>
      <div v-if="error" class="alert error">{{ error }}</div>
      <div v-if="duplicate" class="alert warning">
        <strong>Dit bedrijf bestaat al:</strong> {{ duplicate.name }} ({{ duplicate.city }}) {{ duplicate.explanation }}.
        <div class="actions" style="margin-top: 8px">
          <button v-if="duplicate.visible" type="button" class="btn small" @click="useExisting">Dit bedrijf gebruiken</button>
          <span v-else class="small">Het is een klant van {{ duplicate.owner ?? 'een collega' }}. Vraag de directie om het over te dragen.</span>
          <button type="button" class="btn small" @click="duplicate = null; save(true)">Toch een nieuw bedrijf maken</button>
        </div>
      </div>

      <div class="form-grid" style="grid-template-columns: 1fr">
        <template v-if="!newCompany">
          <label class="field">Bedrijf
            <select v-model="form.company" required :disabled="!!companyId">
              <option value="" disabled>Kies een bedrijf…</option>
              <option v-for="c in companies" :key="c._id" :value="c._id">{{ c.name }} ({{ c.city }})</option>
            </select>
          </label>
          <button v-if="!companyId" type="button" class="link-btn" @click="newCompany = true">+ Nieuw bedrijf (staat nog niet in de lijst)</button>
          <label class="field">Contactpersoon
            <select v-model="form.contact" :disabled="!contacts.length">
              <option value="">{{ contacts.length ? '— geen —' : 'Geen contactpersonen' }}</option>
              <option v-for="c in contacts" :key="c._id" :value="c._id">{{ fullName(c) }}{{ c.jobTitle ? ` · ${c.jobTitle}` : '' }}</option>
            </select>
          </label>
        </template>

        <fieldset v-else class="new-company">
          <legend>
            Nieuw bedrijf
            <button type="button" class="link-btn" @click="newCompany = false; duplicate = null">← toch een bestaand bedrijf kiezen</button>
          </legend>
          <div class="form-grid" style="grid-template-columns: 1fr 1fr">
            <label class="field" style="grid-column: 1 / -1">Naam <input v-model="nc.name" required @input="duplicate = null" /></label>
            <label class="field">Gemeente <input v-model="nc.city" required @input="duplicate = null" /></label>
            <label class="field">Btw-nummer <input v-model="nc.vatNumber" placeholder="optioneel" @input="duplicate = null" /></label>
            <label class="field">Voornaam contact <input v-model="nc.firstName" placeholder="optioneel" /></label>
            <label class="field">Naam contact <input v-model="nc.lastName" /></label>
            <label class="field">E-mail <input v-model="nc.email" type="email" /></label>
            <label class="field">Telefoon <input v-model="nc.phone" /></label>
          </div>
        </fieldset>

        <label class="field">Titel <input v-model="form.title" required placeholder="bv. 20 zit-sta bureaus nieuwe vleugel" /></label>
        <label class="field">Geschatte waarde (€ excl. btw) <input v-model="form.value" type="number" min="0" step="100" /></label>
        <label v-if="auth.seesAll" class="field">Verkoper
          <select v-model="form.owner">
            <option value="">Verkoper van het bedrijf</option>
            <option v-for="s in salespeople" :key="s._id" :value="s._id">{{ s.name }}</option>
          </select>
        </label>
      </div>
      <p class="muted small">De verkoper krijgt meteen een taak "Eerste contact opnemen" binnen 3 dagen.</p>
      <div class="actions">
        <button type="button" class="btn" @click="emit('close')">Annuleren</button>
        <button type="submit" class="btn primary" :disabled="busy">Verkoopkans aanmaken</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.wide { max-width: 560px; }
.new-company { border: 1px solid var(--border); border-radius: 6px; padding: 10px 12px 12px; margin: 0; }
.new-company legend { font-size: 0.85rem; font-weight: 600; padding: 0 4px; display: flex; gap: 10px; align-items: center; }
</style>
