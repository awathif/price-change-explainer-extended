<script setup>
const { data, error, message, loading, busy, refresh, send } = usePortal('/api/manager')
const decisions = reactive({})
function decision(id) {
  return decisions[id] ??= { status: 'approved', reason: '' }
}

async function decide(id) {
  const choice = decision(id)
  const saved = await send('/api/manager', { id, ...choice }, 'Submission reviewed.')
  if (saved) delete decisions[id]
}
</script>

<template>
  <h1>Quote approvals</h1>
  <p class="lead">Review supplier reasons and approve new prices for their effective dates.</p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="message" class="notice" role="status">{{ message }}</p>
  <p v-if="loading" role="status">Loading the approval queue…</p>
  <button v-else-if="!data" @click="refresh">Retry loading</button>
  <template v-if="data">
    <div class="section-header">
      <h2>Pending submissions</h2>
      <a class="button secondary" href="/api/export" download>Export effective prices for SAP</a>
    </div>
    <p v-if="!data.submissions.length" class="panel">There are no pending submissions.</p>
    <article v-for="row in data.submissions" :key="row.id" class="panel">
      <h3>{{ data.items[row.item] || row.item }} · {{ data.suppliers[row.supplier] || row.supplier }}</h3>
      <p>Submission #{{ row.id }} · {{ row.currency }} {{ row.price }} per {{ row.per }} · Effective {{ row.effective }}</p>
      <p v-if="row.flag" class="notice caution">{{ row.flag }}</p>
      <blockquote>{{ row.reason }}</blockquote>
      <form class="form grid" @submit.prevent="decide(row.id)">
        <label>Decision<select v-model="decision(row.id).status"><option value="approved">Approve</option><option value="rejected">Reject</option></select></label>
        <label>Review reason<input v-model.trim="decision(row.id).reason" minlength="5" maxlength="1000" required></label>
        <div class="wide"><button :disabled="busy">Save decision</button></div>
      </form>
    </article>
    <section v-if="data.warnings.length" class="panel"><ImportIssues :issues="data.warnings" /></section>
  </template>
</template>
