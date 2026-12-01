<script setup>
import { computed, ref } from 'vue'
import { api } from '../api'
import { dateInput, isOpenStage, taskCompany } from '../format'

/**
 * Records a follow-up (e.g. after a phone call). You note what it resulted in and plan the next follow-up,
 * so a reminder cannot just disappear without anything having happened.
 */
const props = defineProps({ task: { type: Object, required: true } })
const emit = defineEmits(['close', 'completed'])

const outcome = ref('reached')
const note = ref('')
const next = ref('7')
const otherDate = ref(dateInput(7))
const error = ref('')
const busy = ref(false)

const forOpenDeal = computed(() => !!props.task.deal && isOpenStage(props.task.deal.stage))
const decided = computed(() => outcome.value === 'won' || outcome.value === 'lost')
/** As long as the deal is open, a next follow-up is required (unless the customer decided). */
const nextRequired = computed(() => forOpenDeal.value && !decided.value)
const noteRequired = computed(() => outcome.value === 'reached' || outcome.value === 'other')

const options = computed(() => {
  const list = [
    { key: 'reached', label: 'Klant gesproken' },
    { key: 'no-answer', label: 'Geen antwoord / niet bereikt' },
  ]
  if (forOpenDeal.value) {
    list.push({ key: 'won', label: 'Klant gaat akkoord: verkoopkans gewonnen' })
    list.push({ key: 'lost', label: 'Klant haakt af: verkoopkans verloren' })
  }
  list.push({ key: 'other', label: 'Iets anders' })
  return list
})

async function confirm() {
  error.value = ''
  if (noteRequired.value && !note.value.trim()) {
    error.value = 'Noteer kort wat er besproken is.'
    return
  }
  let nextFollowUp
  if (!decided.value && next.value !== 'none') {
    nextFollowUp = next.value === 'date' ? otherDate.value : dateInput(Number(next.value))
  }
  busy.value = true
  try {
    const res = await api(`/tasks/${props.task._id}/complete`, {
      method: 'PATCH',
      body: { outcome: outcome.value, note: note.value.trim() || undefined, nextFollowUp },
    })
    emit('completed', res)
  } catch (e) {
    error.value = e.message
    // A conflict (someone else already completed the task): the list needs a refresh anyway.
    if (e.status === 409) emit('completed', null)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <form class="modal" @submit.prevent="confirm">
      <h2>Opvolging registreren</h2>
      <p class="muted small" style="margin-top: -6px">
        {{ task.description }}<template v-if="taskCompany(task)"> · {{ taskCompany(task) }}</template>
        <template v-if="task.deal?.title"> · {{ task.deal.title }}</template>
      </p>
      <div v-if="error" class="alert error">{{ error }}</div>

      <fieldset>
        <legend>Wat leverde het op?</legend>
        <label v-for="o in options" :key="o.key" class="choice">
          <input v-model="outcome" type="radio" name="outcome" :value="o.key" /> {{ o.label }}
        </label>
      </fieldset>

      <label class="field">
        Notitie{{ noteRequired ? '' : ' (optioneel)' }}
        <textarea v-model="note" rows="3" placeholder="bv. Wacht op budget, belt terug na het overleg van donderdag."></textarea>
      </label>

      <fieldset v-if="!decided">
        <legend>Volgende opvolging</legend>
        <div class="row">
          <select v-model="next" aria-label="Volgende opvolging">
            <option value="2">over 2 dagen</option>
            <option value="7">over 1 week</option>
            <option value="14">over 2 weken</option>
            <option value="30">over 1 maand</option>
            <option value="date">op een datum…</option>
            <option value="none" :disabled="nextRequired">geen</option>
          </select>
          <input v-if="next === 'date'" v-model="otherDate" type="date" :min="dateInput(0)" aria-label="Datum volgende opvolging" />
        </div>
        <p v-if="nextRequired" class="muted small hint">
          De verkoopkans is nog open, dus er komt altijd een volgende opvolging. Gaat de klant akkoord of haakt hij af? Kies dat hierboven.
        </p>
      </fieldset>
      <p v-else class="alert warning small">
        De verkoopkans gaat naar "{{ outcome === 'won' ? 'Gewonnen' : 'Verloren' }}" en alle open opvolgingen worden afgesloten.
      </p>

      <div class="actions">
        <button type="button" class="btn" @click="emit('close')">Annuleren</button>
        <button type="submit" class="btn primary" :disabled="busy">{{ busy ? 'Bezig…' : 'Registreren' }}</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
fieldset { border: none; padding: 0; margin: 0 0 14px; }
legend { font-size: 0.85rem; color: var(--text-2); margin-bottom: 6px; }
.choice { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 0.92rem; cursor: pointer; }
textarea { margin-bottom: 14px; }
.hint { margin: 6px 0 0; }
.row { display: flex; gap: 8px; align-items: center; }
</style>
