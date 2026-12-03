<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useData, withBase } from 'vitepress';
import { load, trackById, trackProgress, isDone } from '../progress';
import ProgressBar from './ProgressBar.vue';

const { frontmatter } = useData();
const mounted = ref(false);
onMounted(() => { load(); mounted.value = true; });
const t = computed(() => trackById(frontmatter.value.track));
const p = computed(() => (t.value && mounted.value ? trackProgress(t.value) : null));
const next = computed(() => (t.value && mounted.value ? t.value.pages.find((r) => !isDone(r)) : null) ?? t.value?.firstLesson);
</script>
<template>
  <div v-if="t" class="track-header">
    <div class="th-meta">
      <span class="th-chip">{{ t.icon }} {{ t.level }}</span>
      <span class="th-chip">🛠️ {{ t.tech }}</span>
      <span class="th-chip">📄 {{ t.pages.length }} pages</span>
      <span v-if="t.source" class="th-chip">📦 was <code>{{ t.source }}</code></span>
      <span v-if="t.isNew" class="th-chip th-new">✨ New in the hub</span>
    </div>
    <div class="th-progress">
      <ProgressBar :pct="p?.pct ?? 0" />
      <span>{{ p?.done ?? 0 }} of {{ t.pages.length }} done</span>
      <a v-if="next" class="th-cta" :href="withBase(next)">{{ (p?.done ?? 0) > 0 ? 'Continue →' : 'Start the track →' }}</a>
    </div>
  </div>
</template>
