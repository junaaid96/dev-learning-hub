import DefaultTheme from 'vitepress/theme';
import { h } from 'vue';
import type { Theme } from 'vitepress';
import Mermaid from './components/Mermaid.vue';
import HubHome from './components/HubHome.vue';
import TrackGrid from './components/TrackGrid.vue';
import TrackHeader from './components/TrackHeader.vue';
import LearningPaths from './components/LearningPaths.vue';
import CompleteButton from './components/CompleteButton.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    'doc-footer-before': () => h(CompleteButton),
  }),
  enhanceApp({ app }) {
    app.component('Mermaid', Mermaid);
    app.component('HubHome', HubHome);
    app.component('TrackGrid', TrackGrid);
    app.component('TrackHeader', TrackHeader);
    app.component('LearningPaths', LearningPaths);
  },
} satisfies Theme;
