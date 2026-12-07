<script setup>
const { data, error, loading, refresh } = usePortal('/api/products')
const selection = reactive({ product: '', asOf: '' })
const report = ref(null)
const busy = ref(false)
const activity = ref('')
const onlyChanged = ref(true)
const rows = computed(() => (report.value?.rows ?? []).filter(row => !onlyChanged.value ||
  row.notes.length || [row.historicalDelta, row.submissionDelta].some(value => value !== null && Number(value) !== 0)))
const money = value => value === null ? 'Unavailable' : 'MYR ' + value
const signed = value => value === null ? '—' : (Number(value) > 0 ? '+' : '') + value
const amountClass = value => Number(value) > 0 ? 'increase' : Number(value) < 0 ? 'decrease' : ''

function params() {
  return { product: selection.product, ...(selection.asOf ? { asOf: selection.asOf } : {}) }
}

async function compare(ai = false) {
  busy.value = true
  error.value = ''
  activity.value = ai ? 'Checking AI themes against source remarks. This may take up to 30 seconds…' : 'Comparing component costs…'
  if (!ai) report.value = null
  try {
    report.value = await $fetch(ai ? '/api/explain' : '/api/comparison',
      ai ? { method: 'POST', body: params() } : { query: params() })
  } catch (failure) {
    error.value = failure.data?.data?.message || 'The comparison is unavailable. Try again.'
  } finally {
    busy.value = false
    activity.value = ''
  }
}
</script>

<template>
  <h1>Product cost changes</h1>
  <p class="lead">Compare last year’s BOM, the current SAP costing and effective approved supplier prices.</p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="loading || activity" role="status">{{ activity || 'Loading products…' }}</p>
  <button v-else-if="!data" @click="refresh">Retry loading</button>
  <form v-if="data?.products.length" class="panel toolbar" @submit.prevent="compare()">
    <label>Product<select v-model="selection.product" required :disabled="busy" @change="report = null">
      <option value="" disabled>Select a product</option>
      <option v-for="product in data.products" :key="product.id" :value="product.id">{{ product.name }} · {{ product.id }}</option>
    </select></label>
    <label>Projection date <small>Optional. Defaults to today or the SAP costing date, whichever is later.</small>
      <input v-model="selection.asOf" type="date" :min="data.date" max="2099-12-31" :disabled="busy" @change="report = null">
    </label>
    <button :disabled="busy">Compare costs</button>
  </form>
  <p v-else-if="data" class="panel">The last import did not contain any products.</p>
  <template v-if="report">
    <div class="section-header"><h2>{{ report.name }}</h2><small>MYR per finished product</small></div>
    <div class="metrics">
      <article class="panel"><span>Last year’s BOM</span><strong>{{ money(report.old) }}</strong></article>
      <article class="panel"><span>SAP BOM · {{ report.sapDate }}</span><strong>{{ money(report.sap) }}</strong><small :class="amountClass(report.historicalDelta)">{{ signed(report.historicalDelta) }} vs last year</small></article>
      <article class="panel"><span>Approved pricing · {{ report.date }}</span><strong>{{ money(report.projected) }}</strong><small :class="amountClass(report.submissionDelta)">{{ signed(report.submissionDelta) }} vs SAP</small></article>
    </div>
    <p class="notice" :class="{ caution: report.projected === null }">{{ report.baseline }} Projections use the exchange rates from the SAP costing date.</p>
    <section class="panel">
      <div class="section-header">
        <div><h2>Why it changed</h2><p>{{ report.answer.mode }}. Supplier quotes and quantity changes are listed in the component evidence.</p></div>
        <button class="secondary" :disabled="busy" @click="compare(true)">Classify with AI</button>
      </div>
      <p class="notice" role="status"><strong>{{ report.answer.summaryLabel }}:</strong> {{ report.answer.summary }}</p>
      <ul v-if="report.answer.groups.length">
        <li v-for="group in report.answer.groups" :key="group.kind + group.theme">
          <strong>{{ group.theme }}</strong> · {{ group.items.join(', ') }} <small>{{ group.kind }}</small>
        </li>
      </ul>
      <p v-else>No specific supplier reason has been verified for this comparison.</p>
    </section>
    <section class="panel">
      <div class="section-header"><h2>Component contributions</h2><label class="check"><input v-model="onlyChanged" type="checkbox"> Show changed items</label></div>
      <p v-if="!rows.length">No component cost changes found.</p>
      <div v-else class="overflow" tabindex="0" role="region" aria-label="Product component comparison">
        <table class="comparison">
          <thead><tr>
            <th scope="col">Component</th><th scope="col">Prior BOM</th><th scope="col">SAP BOM</th><th scope="col">Approved</th>
            <th scope="col">SAP vs prior</th><th scope="col">Approved vs SAP</th><th scope="col">Approved vs prior</th><th scope="col">Evidence</th>
          </tr></thead>
          <tbody><tr v-for="row in rows" :key="row.item">
            <th scope="row">{{ row.name }}<small>{{ row.item }}</small></th>
            <td>{{ row.previous ?? '—' }}</td><td>{{ row.sap }}</td><td>{{ row.projected ?? '—' }}</td>
            <td :class="amountClass(row.historicalDelta)">{{ signed(row.historicalDelta) }}</td>
            <td :class="amountClass(row.submissionDelta)">{{ signed(row.submissionDelta) }}</td>
            <td :class="amountClass(row.totalDelta)">{{ signed(row.totalDelta) }}</td>
            <td><details>
              <summary>{{ row.reasons.length ? row.reasons.length + ' supplier records' : 'Source details' }}</summary>
              <small v-for="note in row.notes" :key="note">{{ note }}</small>
              <article v-for="(reason, i) in row.reasons" :key="i" class="evidence">
                <strong>{{ reason.supplier }}</strong>
                <small>Effective {{ reason.date }} <template v-if="reason.movement"> · {{ reason.movement }}</template></small>
                <small v-if="reason.submission">Submission #{{ reason.submission }} · Submitted {{ reason.submitted }}</small>
                <small v-if="reason.source">{{ reason.source.file }} · {{ reason.source.sheet }} · row {{ reason.source.row }}</small>
                <small v-for="candidate in reason.candidates" :key="candidate.file + candidate.row">{{ candidate.file }} · {{ candidate.sheet }} · row {{ candidate.row }}</small>
                <span>{{ reason.flag || reason.theme || 'No reason recorded' }}</span>
                <q v-if="reason.reason">{{ reason.reason }}</q>
              </article>
              <small v-if="!row.reasons.length && (Number(row.historicalDelta) || Number(row.submissionDelta))">No supplier reason recorded.</small>
              <small v-for="source in row.sources" :key="source.file + source.row">{{ source.file }} · {{ source.sheet || 'SAP export' }} · row {{ source.row }}</small>
            </details></td>
          </tr></tbody>
        </table>
      </div>
    </section>
  </template>
</template>
