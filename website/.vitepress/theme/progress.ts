// Tiny localStorage-backed progress store shared by every component.
import { ref, computed } from 'vue';
import data from '../tracks.generated.json';

export type Track = (typeof data.tracks)[number];
export const tracks = data.tracks as Track[];
export const categories = data.categories;
export const paths = data.paths;
export const trackById = (id: string) => tracks.find((t) => t.id === id);

const KEY = 'dlh-progress-v1';
const LAST = 'dlh-last-v1';
const done = ref<Record<string, number>>({});
const last = ref<{ route: string; title: string; track: string } | null>(null);
let loaded = false;

export function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try { done.value = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { done.value = {}; }
  try { last.value = JSON.parse(localStorage.getItem(LAST) || 'null'); } catch { last.value = null; }
  window.addEventListener('storage', (e) => { if (e.key === KEY) { loaded = false; load(); } });
}
const save = () => localStorage.setItem(KEY, JSON.stringify(done.value));

export const isDone = (route: string) => !!done.value[route];
export function toggle(route: string) {
  const next = { ...done.value };
  if (next[route]) delete next[route]; else next[route] = Date.now();
  done.value = next;
  save();
}
export function visit(route: string, title: string, track: string) {
  last.value = { route, title, track };
  localStorage.setItem(LAST, JSON.stringify(last.value));
}
export const lastVisited = computed(() => last.value);
export function trackProgress(t: Track) {
  const n = t.pages.filter((p) => done.value[p]).length;
  return { done: n, total: t.pages.length, pct: Math.round((n / t.pages.length) * 100) };
}
export const totals = computed(() => {
  const total = tracks.reduce((s, t) => s + t.pages.length, 0);
  const n = tracks.reduce((s, t) => s + t.pages.filter((p) => done.value[p]).length, 0);
  return { done: n, total, pct: total ? Math.round((n / total) * 100) : 0 };
});
export function reset() { done.value = {}; save(); }
