<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../api'

/**
 * Management/admin: gives a customer or deal to another salesperson.
 * `path` is e.g. /companies/<id>/owner or /deals/<id>/owner.
 */
const props = defineProps({
  path: { type: String, required: true },
  current: { type: Object, default: null },
  hint: { type: String, default: '' },
})
const emit = defineEmits(['changed'])

const users = ref([])
const selected = ref(props.current?._id ?? '')
const busy = ref(false)
const error = ref('')
const success = ref('')

onMounted(async () => {
  users.value = (await api('/users')).filter((u) => u.active !== false && u.role !== 'admin')
})

async function transfer() {
  error.value = ''
  success.value = ''
  busy.value = true
  try {
    const res = await api(props.path, { method: 'PATCH', body: { owner: selected.value } })
    success.value = `Overgedragen aan ${users.value.find((u) => u._id === selected.value)?.name}.`
    emit('changed', res)
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="owner-picker">
    <label class="field">Verkoper
      <div class="actions">
        <select v-model="selected" aria-label="Kies een verkoper">
          <option v-for="u in users" :key="u._id" :value="u._id">{{ u.name }}</option>
        </select>
        <button class="btn small" :disabled="busy || !selected || selected === current?._id" @click="transfer">Overdragen</button>
      </div>
    </label>
    <p v-if="hint && !success && !error" class="muted small">{{ hint }}</p>
    <p v-if="success" class="small ok">{{ success }}</p>
    <p v-if="error" class="small err">{{ error }}</p>
  </div>
</template>

<style scoped>
.owner-picker p { margin: 4px 0 0; }
.ok { color: var(--good); }
.err { color: var(--critical); }
</style>
