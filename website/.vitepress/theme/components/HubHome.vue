<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import { categories, tracks, load, lastVisited, totals, trackById, reset } from '../progress';
import TrackGrid from './TrackGrid.vue';
import LearningPaths from './LearningPaths.vue';
import ProgressBar from './ProgressBar.vue';

const mounted = ref(false);
onMounted(() => { load(); mounted.value = true; });
const pages = tracks.reduce((s, t) => s + t.pages.length, 0);
const last = computed(() => (mounted.value ? lastVisited.value : null));
const lastTrack = computed(() => (last.value ? trackById(last.value.track) : null));
const tot = computed(() => (mounted.value ? totals.value : { done: 0, total: pages, pct: 0 }));
function doReset() { if (confirm('Reset all progress stored in this browser?')) reset(); }
</script>
<template>
  <div class="hub-home">
    <section class="hub-stats">
      <div><b>{{ tracks.length }}</b><span>tracks</span></div>
      <div><b>{{ pages }}</b><span>pages</span></div>
      <div><b>{{ categories.length }}</b><span>areas</span></div>
      <div><b>1000+</b><span>interview Q&amp;A</span></div>
      <div><b>100%</b><span>free &amp; open source</span></div>
    </section>

    <section v-if="last && lastTrack" class="hub-continue">
      <div>
        <small>Continue where you left off</small>
        <a :href="withBase(last.route)"><strong>{{ lastTrack.icon }} {{ last.title }}</strong></a>
        <span class="muted">in {{ lastTrack.title }}</span>
      </div>
      <div class="hub-overall">
        <span>Overall {{ tot.done }}/{{ tot.total }}</span>
        <ProgressBar :pct="tot.pct" />
        <button class="linkish" @click="doReset">reset</button>
      </div>
    </section>

    <section>
      <h2 id="paths">🗺️ Pick a learning path</h2>
      <p class="muted">Each path orders the tracks for a goal. Progress is saved in your browser, no account needed.</p>
      <LearningPaths />
    </section>

    <section v-for="c in categories" :key="c.id">
      <h2 :id="c.id">{{ c.icon }} {{ c.title }}</h2>
      <p class="muted">{{ c.blurb }}</p>
      <TrackGrid :category="c.id" />
    </section>

    <section class="hub-how">
      <h2 id="how">How every page works</h2>
      <div class="how-grid">
        <div><b>📖 Concept first</b><span>What, why, when, trade-offs and pitfalls, with diagrams.</span></div>
        <div><b>💻 Runnable code</b><span>Every example is in the repo with tests that CI runs on each push.</span></div>
        <div><b>🎯 Interview Q&amp;A</b><span>The questions that actually get asked, with concise answers.</span></div>
        <div><b>🏋️ Exercises</b><span>Practice tasks with hidden solutions to check yourself.</span></div>
        <div><b>🔎 Global search</b><span>Press <kbd>/</kbd> or <kbd>Ctrl</kbd> <kbd>K</kbd> to search all tracks at once.</span></div>
        <div><b>✅ Progress</b><span>Mark pages complete; track and path progress update everywhere.</span></div>
      </div>
    </section>
  </div>
</template>
