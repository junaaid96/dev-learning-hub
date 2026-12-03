<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { load, trackProgress, type Track } from '../progress';
import ProgressBar from './ProgressBar.vue';

const props = defineProps<{ track: Track }>();
const mounted = ref(false);
onMounted(() => { load(); mounted.value = true; });
const p = computed(() => (mounted.value ? trackProgress(props.track) : { done: 0, total: props.track.pages.length, pct: 0 }));
</script>
<template>
  <a class="track-card" :href="withBase(track.route)">
    <div class="tc-top">
      <span class="tc-icon">{{ track.icon }}</span>
      <span v-if="track.isNew" class="tc-badge">New</span>
      <span class="tc-level">{{ track.level }}</span>
    </div>
    <h3 class="tc-title">{{ track.title }}</h3>
    <p class="tc-summary">{{ track.summary }}</p>
    <p class="tc-tech">{{ track.tech }}</p>
    <div class="tc-foot">
      <ProgressBar :pct="p.pct" />
      <span class="tc-count">{{ p.done }}/{{ p.total }} pages</span>
    </div>
  </a>
</template>
