<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
// The test-user buttons only appear during development (npm run start), not in a real build.
const isDev = import.meta.env.DEV

async function login() {
  error.value = ''
  busy.value = true
  try {
    await auth.login(email.value, password.value)
    router.push(route.query.redirect || '/')
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

function fillIn(mail) {
  email.value = mail
  password.value = 'zitwerk123'
}
</script>

<template>
  <div class="screen">
    <form class="card" @submit.prevent="login">
      <div class="brand"><span class="logo-z">Z</span> Zitwerk CRM</div>
      <p class="muted">Log in om je verkoopkansen, offertes en opvolgingen te zien.</p>
      <div v-if="error" class="alert error">{{ error }}</div>
      <label class="field">E-mailadres <input v-model="email" type="email" autocomplete="username" required autofocus /></label>
      <label class="field">Wachtwoord <input v-model="password" type="password" autocomplete="current-password" required /></label>
      <button class="btn primary" type="submit" :disabled="busy">{{ busy ? 'Bezig…' : 'Inloggen' }}</button>
      <div v-if="isDev" class="test-users">
        <span class="muted small">Testgebruikers (wachtwoord zitwerk123):</span>
        <div class="actions">
          <button type="button" class="btn small" @click="fillIn('jonas@zitwerk.be')">Verkoper: Jonas</button>
          <button type="button" class="btn small" @click="fillIn('directie@zitwerk.be')">Directie</button>
          <button type="button" class="btn small" @click="fillIn('nadia@zitwerk.be')">Beheer: Nadia</button>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.screen { min-height: 100vh; display: grid; place-items: center; padding: 24px; background: linear-gradient(160deg, #9b2d1f 0%, #d34817 100%); }
form { width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 14px; padding: 28px; }
.brand { display: flex; align-items: center; gap: 10px; font-size: 1.3rem; font-weight: 700; }
.logo-z { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 8px; background: var(--accent); color: #fff; }
p { margin: 0; }
.btn.primary { justify-content: center; padding: 10px; }
.test-users { border-top: 1px solid var(--border); padding-top: 14px; display: flex; flex-direction: column; gap: 8px; }
</style>
