<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api'
import { dateInput } from '../format'

/** Plans a custom task, e.g. "bezoek inplannen" or "terugbellen vrijdag". */
const props = defineProps({
  dealId: { type: String, default: '' },
  companyId: { type: String, default: '' },
})
const emit = defineEmits(['close', 'created'])

const description = ref('')
const dueDate = ref(dateInput(2))
const company = ref(props.companyId)
const companies = ref([])
const error = ref('')
const busy = ref(false)
const SUGGESTIONS = ['Terugbellen', 'Bezoek inplannen', 'Offerte voorbereiden', 'Stalen bezorgen']

onMounted(async () => {
  if (!props.dealId && !props.companyId) companies.value = await api('/companies')
})

async function save() {
  error.value = ''
  busy.value = true
  try {
    const body = { description: description.value, dueDate: dueDate.value }
    if (props.dealId) body.deal = props.dealId
    else if (company.value) body.company = company.value
    emit('created', await api('/tasks', { method: 'POST', body }))
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <form class="modal" @submit.prevent="save">
      <h2>Taak plannen</h2>
      <div v-if="error" class="alert error">{{ error }}</div>
      <div class="form-grid" style="grid-template-columns: 1fr">
        <label class="field">Wat moet er gebeuren?
          <input v-model="description" required placeholder="bv. Terugbellen over de levertermijn" list="task-suggestions" />
          <datalist id="task-suggestions"><option v-for="s in SUGGESTIONS" :key="s" :value="s" /></datalist>
        </label>
        <label class="field">Tegen wanneer?
          <input v-model="dueDate" type="date" :min="dateInput(0)" required />
        </label>
        <label v-if="!dealId && !companyId" class="field">Bij welke klant? (optioneel)
          <select v-model="company">
            <option value="">— geen —</option>
            <option v-for="c in companies" :key="c._id" :value="c._id">{{ c.name }}</option>
          </select>
        </label>
      </div>
      <div class="actions">
        <button type="button" class="btn" @click="emit('close')">Annuleren</button>
        <button type="submit" class="btn primary" :disabled="busy">Taak plannen</button>
      </div>
    </form>
  </div>
</template>
