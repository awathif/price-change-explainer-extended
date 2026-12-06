<script setup>
defineProps({ issues: { type: Array, required: true } })
</script>
<template>
  <details>
    <summary>Import issues · {{ issues.length }}</summary>
    <ul>
      <li v-for="(issue, index) in issues" :key="index">
        {{ issue.message }}<small v-if="issue.source">{{ issue.source.file }} · {{ issue.source.sheet || 'SAP export' }} · row {{ issue.source.row }}</small>
      </li>
    </ul>
  </details>
</template>
