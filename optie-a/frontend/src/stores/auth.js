import { defineStore } from 'pinia'
import { api } from '../api'

/** The logged-in user and their token (kept in localStorage so a refresh does not log you out). */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('zitwerk.token'),
    user: JSON.parse(localStorage.getItem('zitwerk.user') ?? 'null'),
  }),
  getters: {
    isLoggedIn: (s) => !!s.token,
    isAdmin: (s) => s.user?.role === 'admin',
    /** Management and admin see all customers. */
    seesAll: (s) => ['management', 'admin'].includes(s.user?.role),
  },
  actions: {
    async login(email, password) {
      const res = await api('/auth/login', { method: 'POST', body: { email, password } })
      this.token = res.access_token
      this.user = res.user
      localStorage.setItem('zitwerk.token', this.token)
      localStorage.setItem('zitwerk.user', JSON.stringify(this.user))
    },
    logout() {
      this.token = null
      this.user = null
      localStorage.removeItem('zitwerk.token')
      localStorage.removeItem('zitwerk.user')
    },
  },
})
