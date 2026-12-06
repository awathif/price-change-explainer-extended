<script setup>
const session = ref(null)
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const credentials = reactive({ email: '', password: '' })
const roles = { supplier: 'Supplier', manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }

async function loadSession() {
  error.value = ''
  try {
    session.value = (await $fetch('/api/session')).user
    loaded.value = true
  } catch (failure) {
    error.value = failure.data?.data?.message || 'The portal could not be reached.'
  }
}
onMounted(loadSession)

async function signIn() {
  busy.value = true
  error.value = ''
  try {
    session.value = (await $fetch('/api/session', { method: 'POST', body: { ...credentials } })).user
  } catch (failure) {
    error.value = failure.data?.data?.message || 'Sign-in failed. Try again.'
  } finally {
    credentials.password = ''
    busy.value = false
  }
}
async function signOut() {
  error.value = ''
  busy.value = true
  try {
    await $fetch('/api/logout', { method: 'POST', body: {} })
    session.value = null
  } catch (failure) {
    if (failure.statusCode === 401) session.value = null
    else error.value = failure.data?.data?.message || 'Sign-out failed. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <NuxtRouteAnnouncer />
  <a class="skip" href="#main-content">Skip to main content</a>
  <header class="top">
    <div class="shell top-inner">
      <div class="brand"><span class="brand-mark" aria-hidden="true">R</span><div>Randicor Epic<small>Procurement operations</small></div></div>
      <div v-if="session" class="identity">
        <div><strong>{{ session.name }}</strong><small>{{ roles[session.role] }}</small></div>
        <button class="secondary" :disabled="busy" @click="signOut">Sign out</button>
      </div>
    </div>
  </header>
  <main id="main-content" class="shell">
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <div v-if="!loaded" class="panel">
      <button v-if="error" @click="loadSession">Retry connection</button>
      <p v-else role="status">Opening the portal…</p>
    </div>
    <div v-else-if="!session" class="login-layout">
      <div>
        <h1>Supplier pricing workspace</h1>
        <p class="lead">Submit a quote, review changes, or trace a product’s cost back to its components and suppliers.</p>
      </div>
      <form class="panel form" @submit.prevent="signIn">
        <h2>Sign in</h2>
        <label>Email address<input v-model="credentials.email" type="email" autocomplete="username" maxlength="254" required></label>
        <label>Password<input v-model="credentials.password" type="password" autocomplete="current-password" maxlength="72" required></label>
        <button :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
      </form>
    </div>
    <SupplierWorkspace v-else-if="session.role === 'supplier'" :key="session.id" />
    <ManagerWorkspace v-else-if="session.role === 'manager'" :key="session.id" />
    <ProcurementWorkspace v-else-if="session.role === 'procurement'" :key="session.id" />
    <AdminWorkspace v-else-if="session.role === 'admin'" :key="session.id" :actor="session.id" />
  </main>
</template>
