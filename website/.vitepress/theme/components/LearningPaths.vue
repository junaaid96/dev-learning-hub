<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { load, paths, trackById, trackProgress } from '../progress';
import ProgressBar from './ProgressBar.vue';

const active = ref(paths[0].id);
const mounted = ref(false);
onMounted(() => {
  load(); mounted.value = true;
  const saved = localStorage.getItem('dlh-path');
  if (saved && paths.some((p) => p.id === saved)) active.value = saved;
});
function pick(id: string) { active.value = id; localStorage.setItem('dlh-path', id); }
const path = computed(() => paths.find((p) => p.id === active.value)!);
const steps = computed(() => path.value.steps.filter((id) => trackById(id)).map((id) => {
  const t = trackById(id)!;
  return { t, p: mounted.value ? trackProgress(t) : { pct: 0, done: 0, total: t.pages.length } };
}));
const overall = computed(() => {
  const total = steps.value.reduce((s, x) => s + x.p.total, 0);
  const done = steps.value.reduce((s, x) => s + x.p.done, 0);
  return total ? Math.round((done / total) * 100) : 0;
});
</script>
<template>
  <div class="paths">
    <div class="path-tabs" role="tablist">
      <button v-for="p in paths" :key="p.id" role="tab" :aria-selected="p.id === active" :class="{ active: p.id === active }" @click="pick(p.id)">
        {{ p.icon }} {{ p.title }}
      </button>
    </div>
    <div class="path-head">
      <span>⏱️ {{ path.weeks }} at ~8–10 h/week · {{ steps.length }} tracks</span>
      <ProgressBar :pct="overall" /><span>{{ overall }}%</span>
    </div>
    <ol class="path-steps">
      <li v-for="(s, i) in steps" :key="s.t.id" :class="{ complete: s.p.pct === 100 }">
        <span class="ps-num">{{ s.p.pct === 100 ? '✓' : i + 1 }}</span>
        <a :href="withBase(s.t.route)" class="ps-body">
          <strong>{{ s.t.icon }} {{ s.t.title }}</strong>
          <small>{{ s.t.summary }}</small>
          <ProgressBar :pct="s.p.pct" />
        </a>
      </li>
    </ol>
  </div>
</template>
