import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from './stores/auth'

// The URLs are what users see in the browser, so they stay in Dutch.
const routes = [
  { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { public: true } },
  { path: '/', name: 'dashboard', component: () => import('./views/DashboardView.vue') },
  { path: '/bedrijven', name: 'companies', component: () => import('./views/CompaniesView.vue') },
  { path: '/bedrijven/:id', name: 'company', component: () => import('./views/CompanyDetailView.vue'), props: true },
  { path: '/verkoopkansen', name: 'deals', component: () => import('./views/PipelineView.vue') },
  { path: '/pijplijn', redirect: '/verkoopkansen' },
  { path: '/deals/:id/offerte', name: 'quote', component: () => import('./views/QuoteEditorView.vue'), props: true },
  { path: '/taken', name: 'tasks', component: () => import('./views/TasksView.vue') },
  { path: '/import', name: 'import', component: () => import('./views/ImportView.vue'), meta: { role: 'admin' } },
  { path: '/beheer', name: 'admin', component: () => import('./views/AdminView.vue'), meta: { role: 'admin' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({ history: createWebHistory(), routes })

router.beforeEach((to) => {
  const auth = useAuthStore()
  if (!to.meta.public && !auth.isLoggedIn) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.name === 'login' && auth.isLoggedIn) return { name: 'dashboard' }
  if (to.meta.role && auth.user?.role !== to.meta.role) return { name: 'dashboard' }
})

export default router
