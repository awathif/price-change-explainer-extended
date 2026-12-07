<script setup>
const { data, error, message, loading, busy, refresh, send } = usePortal('/api/supplier')
const form = reactive({ item: '', price: '', currency: 'MYR', per: 1, effective: '', reason: '' })
const goodPrice = computed(() => /^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(form.price) && /[1-9]/.test(form.price))

async function submitQuote() {
  if (!goodPrice.value || form.reason.trim().length < 5) {
    error.value = 'Enter a positive price and a reason of at least five characters.'
    return
  }
  const result = await send('/api/supplier', { ...form }, 'Price submitted for review.')
  if (result) Object.assign(form, { price: '', reason: '' })
}
</script>

<template>
  <h1>Supplier prices</h1>
  <p class="lead">Submit a new quote for an item you supply and check its review status.</p>
  <p v-if="data" class="notice">Supplier: <strong>{{ data.supplierName }}</strong></p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="message" class="notice" role="status">{{ message }}</p>
  <p v-if="loading" role="status">Loading your assigned items and submission history…</p>
  <button v-else-if="!data" @click="refresh">Retry loading</button>
  <template v-if="data">
    <section class="panel">
      <h2>My items</h2>
      <p v-if="!data.items.length">No items are assigned to your supplier in the latest export.</p>
      <div v-else class="overflow" tabindex="0" role="region" aria-label="Your assigned items and current prices">
        <table>
          <thead><tr><th scope="col">Item</th><th scope="col">Current price</th><th scope="col">Price details</th></tr></thead>
          <tbody><tr v-for="item in data.items" :key="item.item">
            <th scope="row">{{ item.name }}<small>{{ item.item }}</small></th>
            <td v-if="item.current">{{ item.current.currency }} {{ item.current.price }} per {{ item.current.per }}</td>
            <td v-else>Unavailable</td>
            <td v-if="item.current">{{ item.current.source }}<small>Effective {{ item.current.effective }}<template v-if="item.current.until"> · Until {{ item.current.until }}</template></small></td>
            <td v-else>No current price is available.</td>
          </tr></tbody>
        </table>
      </div>
    </section>
    <section class="panel">
      <h2>New price submission</h2>
      <p v-if="!data.items.length">No items are assigned to your supplier in the latest export.</p>
      <form v-else class="form grid" @submit.prevent="submitQuote">
        <label class="wide">Item<select v-model="form.item" required>
          <option value="" disabled>Select an assigned item</option>
          <option v-for="item in data.items" :key="item.item" :value="item.item">{{ item.name }} · {{ item.item }}</option>
        </select></label>
        <label>Price<input v-model.trim="form.price" inputmode="decimal" placeholder="0.00" maxlength="16" required></label>
        <label>Currency<select v-model="form.currency"><option v-for="currency in data.currencies" :key="currency">{{ currency }}</option></select></label>
        <label>Price per<select v-model.number="form.per"><option :value="1">1 unit</option><option :value="100">100 units</option><option :value="1000">1,000 units</option></select></label>
        <label>Effective date<input v-model="form.effective" type="date" :min="data.earliest" max="2099-12-31" required></label>
        <label class="wide">Reason for the price change<textarea v-model.trim="form.reason" minlength="5" maxlength="1000" rows="3" required /></label>
        <div class="wide"><button :disabled="busy">{{ busy ? 'Submitting…' : 'Submit for review' }}</button></div>
      </form>
    </section>
    <section class="panel">
      <h2>Submission history</h2>
      <p v-if="!data.submissions.length">No submissions yet.</p>
      <div v-else class="overflow" tabindex="0" role="region" aria-label="Your latest 200 submissions">
        <table>
          <thead><tr><th scope="col">Item</th><th scope="col">Quote</th><th scope="col">Effective and submitted</th><th scope="col">Reason</th><th scope="col">Status</th></tr></thead>
          <tbody><tr v-for="row in data.submissions" :key="row.id">
            <th scope="row">{{ data.items.find(item => item.item === row.item)?.name || row.item }}<small>#{{ row.id }}</small></th>
            <td>{{ row.currency }} {{ row.price }} per {{ row.per }}</td>
            <td>{{ row.effective }}<small>{{ row.created.slice(0, 10) }} UTC</small></td>
            <td>{{ row.reason }}</td><td><span class="status">{{ row.status }}</span><small v-if="row.review_reason">{{ row.review_reason }}</small></td>
          </tr></tbody>
        </table>
      </div>
    </section>
  </template>
</template>
