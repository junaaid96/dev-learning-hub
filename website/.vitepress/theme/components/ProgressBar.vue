<script setup lang="ts">
defineProps<{ pct: number; label?: string }>();
</script>
<template>
  <div class="pbar" :aria-label="label ?? `${pct}% complete`" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
    <div class="pbar-fill" :style="{ width: `${pct}%` }" />
  </div>
</template>
