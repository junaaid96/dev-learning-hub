<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useData } from 'vitepress';

const props = defineProps<{ code: string }>();
const { isDark } = useData();
const svg = ref('');
const error = ref('');
let seq = 0;

async function render() {
  const mermaid = (await import('mermaid')).default;
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark.value ? 'dark' : 'default', fontFamily: 'inherit' });
  try {
    const id = `mmd-${Math.random().toString(36).slice(2)}-${seq++}`;
    svg.value = (await mermaid.render(id, decodeURIComponent(props.code))).svg;
    error.value = '';
  } catch (e: any) {
    error.value = String(e?.message ?? e);
  }
}
onMounted(render);
watch(isDark, render);
</script>

<template>
  <figure class="mermaid-diagram" role="img">
    <div v-if="svg" v-html="svg" />
    <pre v-else-if="error" class="mermaid-error">{{ decodeURIComponent(code) }}</pre>
    <div v-else class="mermaid-loading">Rendering diagram…</div>
  </figure>
</template>
