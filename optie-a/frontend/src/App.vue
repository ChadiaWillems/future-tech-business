<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { RouterLink, RouterView, useRouter } from 'vue-router'
import { ROLE_LABEL } from './format'
import { useAuthStore } from './stores/auth'
import { useTasksStore } from './stores/tasks'

const auth = useAuthStore()
const tasks = useTasksStore()
const router = useRouter()

// The bell refreshes every 30 seconds, right after logging in and when you return to the tab.
let timer = null
watch(
  () => auth.isLoggedIn,
  (loggedIn) => {
    clearInterval(timer)
    if (loggedIn) {
      tasks.refreshOverdue()
      timer = setInterval(tasks.refreshOverdue, 30_000)
    }
  },
  { immediate: true },
)
const onFocus = () => auth.isLoggedIn && tasks.refreshOverdue()
window.addEventListener('focus', onFocus)
onBeforeUnmount(() => {
  clearInterval(timer)
  window.removeEventListener('focus', onFocus)
})

function logout() {
  auth.logout()
  router.push('/login')
}
</script>

<template>
  <header v-if="auth.isLoggedIn" class="topbar">
    <RouterLink to="/" class="logo"><span class="logo-z">Z</span> Zitwerk</RouterLink>
    <nav>
      <RouterLink to="/">Dashboard</RouterLink>
      <RouterLink to="/bedrijven">Bedrijven</RouterLink>
      <RouterLink to="/verkoopkansen">Verkoopkansen</RouterLink>
      <RouterLink to="/taken">Taken</RouterLink>
      <RouterLink v-if="auth.isAdmin" to="/beheer">Beheer</RouterLink>
      <RouterLink v-if="auth.isAdmin" to="/import">Importeren</RouterLink>
    </nav>
    <div class="right">
      <RouterLink
        :to="{ path: '/taken', query: { filter: 'overdue' } }"
        class="bell"
        :class="{ active: tasks.overdueCount }"
        :title="tasks.overdueCount ? `${tasks.overdueCount} te late opvolging(en)` : 'Geen te late opvolgingen'"
        :aria-label="`Te late opvolgingen: ${tasks.overdueCount}`"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        <span v-if="tasks.overdueCount" class="counter">{{ tasks.overdueCount }}</span>
      </RouterLink>
      <div class="user">
        <strong>{{ auth.user?.name }}</strong>
        <span>{{ ROLE_LABEL[auth.user?.role] }}</span>
      </div>
      <button class="btn small logout" @click="logout">Uitloggen</button>
    </div>
  </header>
  <main>
    <RouterView />
  </main>
</template>

<style scoped>
.topbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 28px; padding: 0 24px; height: 58px; background: var(--topbar); color: #fff; }
.logo { display: flex; align-items: center; gap: 8px; color: #fff; font-weight: 700; font-size: 1.05rem; }
.logo:hover { text-decoration: none; }
.logo-z { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 7px; background: var(--accent); }
nav { display: flex; gap: 4px; }
nav a { color: #f3efe8; padding: 6px 12px; border-radius: 6px; font-size: 0.92rem; }
nav a:hover { color: #fff; background: rgba(255, 255, 255, 0.08); text-decoration: none; }
nav a.router-link-exact-active, nav a.router-link-active:not([href='/']) { color: #fff; background: rgba(255, 255, 255, 0.14); }
.right { margin-left: auto; display: flex; align-items: center; gap: 16px; }
.bell { position: relative; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; color: #f3efe8; }
.bell:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }
.bell.active { color: #fff; }
.counter { position: absolute; top: 1px; right: 0; min-width: 19px; height: 19px; padding: 0 5px; border-radius: 10px; background: var(--orange-red); color: #fff; font-size: 0.72rem; font-weight: 700; display: grid; place-items: center; border: 2px solid var(--topbar); }
.user { display: flex; flex-direction: column; line-height: 1.15; font-size: 0.85rem; }
.user span { color: #e9e5dc; font-size: 0.75rem; }
.logout { background: transparent; color: #f3efe8; border-color: rgba(255, 255, 255, 0.2); }
.logout:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); color: #fff; }
</style>
