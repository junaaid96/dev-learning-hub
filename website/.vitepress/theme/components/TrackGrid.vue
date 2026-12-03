<script setup lang="ts">
import { computed } from 'vue';
import { tracks } from '../progress';
import TrackCard from './TrackCard.vue';
const props = defineProps<{ category?: string }>();
const list = computed(() => tracks.filter((t) => !props.category || t.category === props.category));
</script>
<template>
  <div class="track-grid"><TrackCard v-for="t in list" :key="t.id" :track="t" /></div>
</template>
