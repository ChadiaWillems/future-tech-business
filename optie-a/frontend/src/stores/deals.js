import { defineStore } from 'pinia'
import { api } from '../api'

/** The deals ("verkoopkansen") on the kanban board. */
export const useDealsStore = defineStore('deals', {
  state: () => ({ deals: [], loading: false, error: null }),
  actions: {
    async fetch() {
      this.loading = true
      try {
        this.deals = await api('/deals')
        this.error = null
      } catch (e) {
        // If a refresh fails briefly, the board stays as it was.
        if (!this.deals.length) this.error = e.message
      } finally {
        this.loading = false
      }
    },
    async create(data) {
      const deal = await api('/deals', { method: 'POST', body: data })
      this.deals.unshift(deal)
      return deal
    },
    /**
     * PATCH /deals/:id/stage with the stage we saw on screen (previousStage).
     * If someone else moved it in the meantime, the backend refuses (409) and we reload the board.
     */
    async move(id, stage) {
      const deal = this.deals.find((d) => d._id === id)
      const previous = deal?.stage
      if (deal) deal.stage = stage
      try {
        await api(`/deals/${id}/stage`, { method: 'PATCH', body: { stage, previousStage: previous } })
      } catch (e) {
        if (deal) deal.stage = previous
        if (e.status === 409) await this.fetch()
        throw e
      }
    },
  },
})
