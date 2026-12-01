import { onBeforeUnmount, onMounted } from 'vue'

/**
 * Keeps a screen up to date: refreshes every `ms` milliseconds and right away when you return to the tab.
 * `skip()` can hold refreshing back (e.g. while dragging a card or while a dialog is open).
 */
export function useAutoRefresh(fn, { ms = 30_000, skip = () => false } = {}) {
  let timer = null
  const run = () => {
    if (document.visibilityState === 'visible' && !skip()) fn()
  }
  const onVisible = () => document.visibilityState === 'visible' && run()
  onMounted(() => {
    timer = setInterval(run, ms)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', run)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', run)
  })
}
