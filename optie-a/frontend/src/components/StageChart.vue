<script setup>
import { computed, ref } from 'vue'
import { euro, stageLabel } from '../format'

/** Value per stage: one series, horizontal bars, value at the end of the bar. */
const props = defineProps({ data: { type: Array, required: true } }) // [{ stage, count, value, probability, weighted }]

const asTable = ref(false)
const hover = ref(null)
const max = computed(() => Math.max(1, ...props.data.map((d) => d.value)))

// Gridlines on round values (0 / 100K / 200K …)
const ticks = computed(() => {
  const rough = max.value / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)
  const list = []
  for (let t = 0; t <= max.value; t += step) list.push(t)
  return list
})
// Room on the right for the value label at the end of the longest bar
const scale = computed(() => Math.max(max.value * 1.3, ticks.value[ticks.value.length - 1]))
const pct = (v) => `${(v / scale.value) * 100}%`
const short = (v) => (v >= 1000 ? `${Math.round(v / 1000)}K` : String(v))
</script>

<template>
  <div class="chart">
    <div class="chart-header">
      <h2>Waarde per fase</h2>
      <button class="btn small" @click="asTable = !asTable" :aria-pressed="asTable">
        {{ asTable ? 'Toon grafiek' : 'Toon als tabel' }}
      </button>
    </div>

    <table v-if="asTable">
      <thead><tr><th>Fase</th><th class="num">Aantal</th><th class="num">Waarde (excl. btw)</th><th class="num">Winstkans</th><th class="num">Gewogen</th></tr></thead>
      <tbody>
        <tr v-for="d in data" :key="d.stage">
          <td>{{ stageLabel(d.stage) }}</td><td class="num">{{ d.count }}</td><td class="num">{{ euro(d.value) }}</td>
          <td class="num">{{ Math.round(d.probability * 100) }}%</td><td class="num">{{ euro(d.weighted) }}</td>
        </tr>
      </tbody>
    </table>

    <div v-else class="plot" role="img" :aria-label="data.map((d) => `${stageLabel(d.stage)}: ${euro(d.value)}`).join(', ')">
      <div class="row axis">
        <span></span>
        <div class="lane">
          <span v-for="t in ticks" :key="t" class="tick" :style="{ left: pct(t) }">{{ short(t) }}</span>
        </div>
      </div>
      <div
        v-for="d in data"
        :key="d.stage"
        class="row"
        tabindex="0"
        @mouseenter="hover = d"
        @mouseleave="hover = null"
        @focusin="hover = d"
        @focusout="hover = null"
      >
        <span class="label">{{ stageLabel(d.stage) }}</span>
        <div class="lane">
          <span v-for="t in ticks" :key="t" class="gridline" :style="{ left: pct(t) }"></span>
          <span class="bar" :class="{ dimmed: hover && hover !== d }" :style="{ width: d.value ? `max(2px, ${pct(d.value)})` : '0' }"></span>
          <span class="value" :style="{ left: pct(d.value) }">{{ euro(d.value) }}</span>
          <div v-if="hover === d" class="tip" :style="{ left: `min(${pct(d.value)}, 70%)` }">
            <strong>{{ stageLabel(d.stage) }}</strong>
            <span>{{ euro(d.value) }} · {{ d.count }} verkoopkans{{ d.count === 1 ? '' : 'en' }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chart { --series-1: #d34817; /* orange-red */ }
.chart-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.chart-header h2 { margin: 0; }
.plot { display: flex; flex-direction: column; }
.row { display: grid; grid-template-columns: 120px 1fr; align-items: center; height: 40px; outline: none; }
.row:focus-visible .label { text-decoration: underline; }
.row.axis { height: 22px; }
.label { font-size: 0.88rem; color: var(--text); }
.lane { position: relative; height: 100%; margin-right: 8px; }
.gridline { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--gridline); }
.tick { position: absolute; bottom: 2px; transform: translateX(-50%); font-size: 0.72rem; color: var(--text-2); }
/* bar: at most 24px thick, 4px rounded at the end, square at the baseline */
.bar { position: absolute; left: 0; top: 50%; transform: translateY(-50%); height: 22px; background: var(--series-1); border-radius: 0 4px 4px 0; transition: opacity 0.15s; }
.bar.dimmed { opacity: 0.45; }
.value { position: absolute; top: 50%; transform: translateY(-50%); padding-left: 8px; font-size: 0.82rem; font-weight: 600; color: var(--text); white-space: nowrap; font-variant-numeric: tabular-nums; }
.tip { position: absolute; bottom: calc(50% + 16px); transform: translateX(-30%); background: #2f2b2b; color: #fff; padding: 6px 10px; border-radius: 6px; font-size: 0.8rem; display: flex; flex-direction: column; white-space: nowrap; pointer-events: none; z-index: 2; }
.tip span { color: #e9e5dc; }
</style>
