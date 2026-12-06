export function usePortal(endpoint) {
  const data = ref(null)
  const error = ref('')
  const message = ref('')
  const loading = ref(true)
  const busy = ref(false)

  async function refresh() {
    loading.value = true
    error.value = ''
    try {
      data.value = await $fetch(endpoint)
    } catch (failure) {
      error.value = failure.data?.data?.message || 'Could not load this workspace. Try again.'
    } finally {
      loading.value = false
    }
  }

  async function send(path, body, success) {
    busy.value = true
    error.value = ''
    message.value = ''
    try {
      const result = await $fetch(path, { method: 'POST', body })
      message.value = success
      await refresh()
      return result
    } catch (failure) {
      error.value = failure.data?.data?.message || 'The request failed. Try again.'
      return null
    } finally {
      busy.value = false
    }
  }

  onMounted(refresh)
  return { data, error, message, loading, busy, refresh, send }
}
