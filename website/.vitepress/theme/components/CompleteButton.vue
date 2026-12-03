<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { load, isDone, toggle, trackById, trackProgress, visit } from '../progress';
import ProgressBar from './ProgressBar.vue';

const { page, frontmatter, title } = useData();
const mounted = ref(false);
const route = computed(() => `/${page.value.relativePath.replace(/index\.md$/, '')}`);
const t = computed(() => trackById(frontmatter.value.track));
const done = computed(() => mounted.value && isDone(route.value));
const p = computed(() => (t.value && mounted.value ? trackProgress(t.value) : null));
function remember() { if (t.value) visit(route.value, title.value, t.value.id); }
onMounted(() => { load(); mounted.value = true; remember(); });
watch(route, remember);
</script>
<template>
  <div v-if="t" class="complete-box">
    <button class="complete-btn" :class="{ done }" @click="toggle(route)">
      {{ done ? '✅ Completed (click to undo)' : '☐ Mark this page as complete' }}
    </button>
    <div class="complete-track">
      <span>{{ t.icon }} {{ t.title }}</span>
      <ProgressBar :pct="p?.pct ?? 0" />
      <span>{{ p?.pct ?? 0 }}%</span>
    </div>
  </div>
</template>
