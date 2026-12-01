<script setup>
import { RouterLink } from 'vue-router'
import { formatDate, overdueLabel, taskCompany, taskLink } from '../format'

defineProps({ tasks: { type: Array, required: true }, showAssignee: Boolean })
</script>

<template>
  <div v-if="!tasks.length" class="empty">Geen te late opvolgingen. Goed bezig!</div>
  <ul v-else class="list">
    <li v-for="t in tasks" :key="t._id">
      <span class="icon" aria-hidden="true">!</span>
      <div class="text">
        <strong>{{ t.description }}<template v-if="taskCompany(t)">: {{ taskCompany(t) }}</template></strong>
        <span class="muted small">
          {{ t.deal?.title }}<template v-if="showAssignee"> · {{ t.assignee?.name ?? 'niet toegewezen' }}</template>
        </span>
      </div>
      <div class="right">
        <span class="badge critical">{{ overdueLabel(t.dueDate) }}</span>
        <span class="muted small">vervaldag {{ formatDate(t.dueDate) }}</span>
      </div>
      <RouterLink class="btn small" :to="taskLink(t)">Openen</RouterLink>
    </li>
  </ul>
</template>

<style scoped>
.list { list-style: none; margin: 0; padding: 0; }
li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 6px; background: var(--critical-soft); margin-bottom: 6px; }
.icon { flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--critical); color: #fff; font-weight: 700; font-size: 0.8rem; display: grid; place-items: center; }
.text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.text strong { color: var(--critical); font-size: 0.9rem; }
.right { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
</style>
