import { defineStore } from 'pinia'
import { api } from '../api'

/** Overdue follow-ups for the bell icon. */
export const useTasksStore = defineStore('tasks', {
  state: () => ({ overdue: [] }),
  getters: {
    overdueCount: (s) => s.overdue.length,
  },
  actions: {
    async refreshOverdue() {
      try {
        this.overdue = await api('/tasks?overdue=true')
      } catch {
        /* the bell keeps its previous value */
      }
    },
  },
})
