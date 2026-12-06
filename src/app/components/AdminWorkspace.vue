<script setup>
defineProps({ actor: { type: Number, required: true } })
const { data, error, message, loading, busy, send, refresh } = usePortal('/api/admin')
const form = reactive({ name: '', email: '', password: '', role: 'supplier', supplier: '' })
const roles = { supplier: 'Supplier', manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }
async function create() {
  const { supplier, ...fields } = form
  const result = await send('/api/admin/accounts', { ...fields, ...(form.role === 'supplier' ? { supplier } : {}) }, 'Account created.')
  form.password = ''
  if (result) Object.assign(form, { name: '', email: '', supplier: '' })
}
</script>
<template>
  <h1>Administration</h1>
  <p class="lead">Manage accounts and refresh the read-only legacy files.</p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="message" class="notice" role="status">{{ message }}</p>
  <p v-if="loading" role="status">Loading accounts…</p>
  <button v-else-if="!data" @click="refresh">Retry loading</button>
  <template v-if="data">
    <section class="panel">
      <div class="section-header">
        <div><h2>Legacy data</h2><p>{{ data.date ? 'SAP costing date ' + data.date : 'Awaiting the first import.' }}</p></div>
        <button class="secondary" :disabled="busy" @click="send('/api/admin/import', {}, 'Legacy files imported.')">
          {{ busy ? 'Working…' : 'Import configured folders' }}
        </button>
      </div>
      <ImportIssues v-if="data.warnings.length" :issues="data.warnings" />
    </section>
    <section class="panel">
      <h2>Create account</h2>
      <form class="form grid" @submit.prevent="create">
        <label>Name<input v-model.trim="form.name" minlength="2" maxlength="80" autocomplete="off" required></label>
        <label>Email address<input v-model.trim="form.email" type="email" maxlength="254" autocomplete="off" required></label>
        <label>Password<input v-model="form.password" type="password" minlength="12" maxlength="72" autocomplete="new-password" required></label>
        <label>Role<select v-model="form.role"><option v-for="(label, id) in roles" :key="id" :value="id">{{ label }}</option></select></label>
        <label v-if="form.role === 'supplier'" class="wide">SAP supplier<select v-model="form.supplier" required>
          <option value="" disabled>Select a supplier</option>
          <option v-for="(supplier, id) in data.suppliers" :key="id" :value="id">{{ supplier }} · {{ id }}</option>
        </select></label>
        <div class="wide"><button :disabled="busy">Create account</button></div>
      </form>
    </section>
    <section class="panel"><h2>Accounts</h2>
      <div class="overflow" tabindex="0" role="region" aria-label="Portal accounts">
        <table>
          <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
          <tbody><tr v-for="user in data.accounts" :key="user.id">
            <th scope="row">{{ user.name }}<small>{{ user.email }}</small></th>
            <td>{{ roles[user.role] }}<small v-if="user.supplier">{{ data.suppliers[user.supplier] || user.supplier }}</small></td>
            <td>{{ user.enabled ? 'Active' : 'Disabled' }}</td>
            <td><button v-if="user.enabled && user.id !== actor" class="secondary" :disabled="busy"
                :aria-label="'Disable ' + user.name" @click="send('/api/admin/disable', { id: user.id }, 'Account disabled.')">Disable</button></td>
          </tr></tbody>
        </table>
      </div>
    </section>
  </template>
</template>
