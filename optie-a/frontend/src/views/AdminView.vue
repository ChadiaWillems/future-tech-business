<script setup>
import { onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api'
import { euroCents, ROLE_LABEL } from '../format'
import { useAuthStore } from '../stores/auth'

/** Admin only: users, transferring customers when someone leaves, and the product catalogue. */
const auth = useAuthStore()
const tab = ref('users')
const users = ref([])
const products = ref([])
const error = ref('')
const success = ref('')

async function load() {
  try {
    ;[users.value, products.value] = await Promise.all([api('/users'), api('/products')])
  } catch (e) {
    error.value = e.message
  }
}
onMounted(load)

async function run(action, message) {
  error.value = ''
  success.value = ''
  try {
    await action()
    success.value = message
    await load()
    return true
  } catch (e) {
    error.value = e.message
    return false
  }
}

// ---- users ----
const emptyUser = () => ({ name: '', email: '', role: 'sales', password: '' })
const newUser = reactive(emptyUser())
const userFormOpen = ref(false)
async function createUser() {
  if (await run(() => api('/users', { method: 'POST', body: { ...newUser } }), `${newUser.name} kan nu inloggen.`)) {
    Object.assign(newUser, emptyUser())
    userFormOpen.value = false
  }
}
const changeRole = (u, role) => run(() => api(`/users/${u._id}`, { method: 'PATCH', body: { role } }), `${u.name} is nu ${ROLE_LABEL[role].toLowerCase()}.`)
function setActive(u, active) {
  if (!active && !confirm(`${u.name} uitschakelen? Die kan dan niet meer inloggen. Draag eerst de klanten over.`)) return
  return run(() => api(`/users/${u._id}`, { method: 'PATCH', body: { active } }), active ? `${u.name} is weer actief.` : `${u.name} is uitgeschakeld.`)
}
function resetPassword(u) {
  const password = prompt(`Nieuw wachtwoord voor ${u.name} (minstens 8 tekens):`)
  if (password) return run(() => api(`/users/${u._id}`, { method: 'PATCH', body: { password } }), `Wachtwoord van ${u.name} is gewijzigd.`)
}
const transferTo = reactive({})
async function transfer(u) {
  const to = users.value.find((x) => x._id === transferTo[u._id])
  if (!to || !confirm(`Alle klanten, open verkoopkansen, taken en contracten van ${u.name} overdragen aan ${to.name}?`)) return
  error.value = ''
  try {
    const r = await api(`/users/${u._id}/transfer`, { method: 'POST', body: { to: to._id } })
    success.value = `Overgedragen aan ${to.name}: ${r.companies} klanten, ${r.deals} verkoopkansen, ${r.tasks} taken, ${r.contracts} contracten.`
    transferTo[u._id] = ''
    await load()
  } catch (e) {
    error.value = e.message
  }
}

// ---- products ----
const emptyProduct = () => ({ sku: '', name: '', price: null })
const newProduct = reactive(emptyProduct())
const productFormOpen = ref(false)
const prices = reactive({})
async function createProduct() {
  if (await run(() => api('/products', { method: 'POST', body: { ...newProduct, price: Number(newProduct.price) } }), `${newProduct.name} staat in de catalogus.`)) {
    Object.assign(newProduct, emptyProduct())
    productFormOpen.value = false
  }
}
function savePrice(p) {
  const price = Number(prices[p._id])
  if (Number.isNaN(price) || price === p.price) return
  return run(() => api(`/products/${p._id}`, { method: 'PATCH', body: { price } }), `Prijs van ${p.name} aangepast naar ${euroCents(price)}. Bestaande offertes behouden hun prijs.`)
}
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h1>Beheer</h1>
        <p class="subtitle">Gebruikers, rollen en de productcatalogus. Bestaande klantenlijsten breng je over via <RouterLink to="/import">Importeren</RouterLink>.</p>
      </div>
    </div>
    <div class="actions" style="margin-bottom: 14px">
      <button class="btn" :class="{ primary: tab === 'users' }" @click="tab = 'users'">Gebruikers</button>
      <button class="btn" :class="{ primary: tab === 'products' }" @click="tab = 'products'">Producten</button>
    </div>
    <div v-if="error" class="alert error">{{ error }}</div>
    <div v-if="success" class="alert success">{{ success }}</div>

    <div v-if="tab === 'users'" class="card">
      <div class="section-header">
        <h2>Gebruikers</h2>
        <button class="btn small primary" @click="userFormOpen = !userFormOpen">+ Gebruiker</button>
      </div>
      <form v-if="userFormOpen" class="form-grid inline-form" @submit.prevent="createUser">
        <label class="field">Naam <input v-model="newUser.name" required /></label>
        <label class="field">E-mail <input v-model="newUser.email" type="email" required /></label>
        <label class="field">Rol
          <select v-model="newUser.role"><option v-for="(label, role) in ROLE_LABEL" :key="role" :value="role">{{ label }}</option></select>
        </label>
        <label class="field">Startwachtwoord <input v-model="newUser.password" type="text" minlength="8" required /></label>
        <button class="btn primary" type="submit">Toevoegen</button>
      </form>
      <table>
        <thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th>Status</th><th>Klanten overdragen aan</th><th></th></tr></thead>
        <tbody>
          <tr v-for="u in users" :key="u._id" :class="{ inactive: u.active === false }">
            <td><strong>{{ u.name }}</strong><span v-if="u._id === auth.user?.id" class="muted small"> (jij)</span></td>
            <td>{{ u.email }}</td>
            <td>
              <select :value="u.role" :disabled="u._id === auth.user?.id" :aria-label="`Rol van ${u.name}`" @change="changeRole(u, $event.target.value)">
                <option v-for="(label, role) in ROLE_LABEL" :key="role" :value="role">{{ label }}</option>
              </select>
            </td>
            <td><span class="badge" :class="{ good: u.active !== false }">{{ u.active === false ? 'uitgeschakeld' : 'actief' }}</span></td>
            <td>
              <div v-if="u.role !== 'admin'" class="actions">
                <select v-model="transferTo[u._id]" :aria-label="`Klanten van ${u.name} overdragen aan`">
                  <option value="">—</option>
                  <option v-for="x in users.filter((x) => x._id !== u._id && x.active !== false && x.role !== 'admin')" :key="x._id" :value="x._id">{{ x.name }}</option>
                </select>
                <button class="btn small" :disabled="!transferTo[u._id]" @click="transfer(u)">Overdragen</button>
              </div>
            </td>
            <td class="num">
              <div v-if="u._id !== auth.user?.id" class="actions" style="justify-content: flex-end">
                <button class="btn small" @click="resetPassword(u)">Wachtwoord</button>
                <button v-if="u.active !== false" class="btn small danger" @click="setActive(u, false)">Uitschakelen</button>
                <button v-else class="btn small" @click="setActive(u, true)">Activeren</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="muted small">Vertrekt een verkoper? Draag eerst zijn klanten over en schakel daarna zijn account uit. Zijn gewonnen en verloren verkoopkansen blijven op zijn naam staan.</p>
    </div>

    <div v-else class="card">
      <div class="section-header">
        <h2>Productcatalogus</h2>
        <button class="btn small primary" @click="productFormOpen = !productFormOpen">+ Product</button>
      </div>
      <form v-if="productFormOpen" class="form-grid inline-form" @submit.prevent="createProduct">
        <label class="field">Artikelnummer <input v-model="newProduct.sku" required placeholder="ZW-…" /></label>
        <label class="field" style="grid-column: span 2">Omschrijving <input v-model="newProduct.name" required /></label>
        <label class="field">Prijs excl. btw (€) <input v-model="newProduct.price" type="number" min="0" step="0.01" required /></label>
        <button class="btn primary" type="submit">Toevoegen</button>
      </form>
      <table>
        <thead><tr><th>Artikelnummer</th><th>Omschrijving</th><th class="num">Prijs excl. btw</th></tr></thead>
        <tbody>
          <tr v-for="p in products" :key="p._id">
            <td class="muted">{{ p.sku }}</td>
            <td>{{ p.name }}</td>
            <td class="num">
              <input
                class="price"
                type="number"
                min="0"
                step="0.01"
                :value="prices[p._id] ?? p.price"
                :aria-label="`Prijs van ${p.name}`"
                @input="prices[p._id] = $event.target.value"
                @change="savePrice(p)"
              />
            </td>
          </tr>
        </tbody>
      </table>
      <p class="muted small">Een prijswijziging geldt voor nieuwe offertes. Offertes die al bestaan, behouden hun prijs.</p>
    </div>
  </div>
</template>

<style scoped>
tr.inactive td { color: var(--text-2); }
.price { width: 110px; text-align: right; }
</style>
