// Single source of truth for the site's tracks, learning paths and sidebars.
// Each track lives in tracks/<category>/<slug>; its route is /<category>/<slug>/.
// `groups(ls)` returns sidebar groups of Markdown files, relative to the track folder.
// `ls(dir)` lists a folder inside the track (sorted). Omit `groups` to auto-discover NN-*.md chapters.

const numbered = (ls, dir, re = /^\d\d[-_]/) => ls(dir).filter((d) => re.test(d));
const readmes = (ls, dir, re) => numbered(ls, dir, re).map((d) => `${dir ? `${dir}/` : ''}${d}/README.md`);

export const categories = [
  { id: 'foundations', title: 'Foundations', icon: '🧰', blurb: 'Terminal, Git and the web platform every engineer uses daily.' },
  { id: 'frontend', title: 'Frontend', icon: '🎨', blurb: 'Modern JavaScript, TypeScript, React 19, Next.js 16 and Angular 22.' },
  { id: 'backend', title: 'Backend', icon: '⚙️', blurb: 'Java & Spring Boot, Python & Django, FastAPI and SQL databases.' },
  { id: 'cs-fundamentals', title: 'CS Fundamentals', icon: '🧮', blurb: 'Data structures, algorithms and competitive programming in C++.' },
  { id: 'software-design', title: 'Software Design', icon: '🏛️', blurb: 'OOP, SOLID, patterns, testing strategy and system design.' },
  { id: 'devops', title: 'DevOps', icon: '🚀', blurb: 'Containers, CI/CD pipelines and shipping to production.' },
];

export const tracks = [
  // ---------- Foundations (new) ----------
  { dir: 'tracks/foundations/linux-terminal', title: 'Linux & Terminal', icon: '🐧', level: 'Beginner', tech: 'bash · coreutils',
    summary: 'Filesystem, permissions, pipes, processes, networking tools and shell scripting with real recipes.', isNew: true, code: { '.sh': 'bash' } },
  { dir: 'tracks/foundations/git-github', title: 'Git & GitHub', icon: '🌿', level: 'Beginner', tech: 'Git 2.5x · GitHub',
    summary: 'The object model, branching, rebasing, recovering mistakes, pull requests and team workflows.', isNew: true, code: { '.sh': 'bash' } },
  { dir: 'tracks/foundations/http-rest-web-security', title: 'HTTP, REST & Web Security', icon: '🔐', level: 'Beginner → Intermediate', tech: 'HTTP/1.1–3 · OWASP 2025',
    summary: 'How HTTP works, REST API design, auth (sessions, JWT, OAuth 2.1) and the OWASP Top 10 with fixes.', isNew: true,
    code: { '.mjs': 'js', '.js': 'js' } },

  // ---------- Frontend ----------
  { dir: 'tracks/frontend/javascript-react-nextjs', title: 'JavaScript → React 19 → Next.js 16', icon: '⚛️', level: 'Beginner → Advanced',
    tech: 'ES2025 · TS 6 · React 19 · Next.js 16', source: 'react-nextjs-learning',
    summary: '31 tested lessons: closures to the event loop, strict TypeScript, React 19 Actions and the App Router.',
    code: { '.js': 'js', '.mjs': 'js', '.ts': 'ts', '.tsx': 'tsx', '.jsx': 'jsx' },
    embed: (d) => /^0\d-[a-z]+\/(app\/)?\d\d-/.test(d),
    groups: (ls) => [
      { title: '01 · JavaScript', items: ['01-javascript/README.md', ...readmes(ls, '01-javascript')] },
      { title: '02 · TypeScript', items: ['02-typescript/README.md', ...readmes(ls, '02-typescript')] },
      { title: '03 · React 19', items: ['03-react/README.md', ...readmes(ls, '03-react')] },
      { title: '04 · Next.js 16', items: ['04-nextjs/README.md', ...readmes(ls, '04-nextjs/app')] },
      { title: 'Guides', items: ['docs/BEST_PRACTICES.md', 'docs/INTERVIEW_QUESTIONS.md'] },
    ] },
  { dir: 'tracks/frontend/angular', title: 'Angular 22 Fundamentals', icon: '🅰️', level: 'Beginner → Intermediate',
    tech: 'Angular 22 · signals · zoneless', source: 'angular-fundamentals-lessons',
    summary: '14 runnable apps: components, control flow, routing, forms, DI, signals and deferrable views.',
    code: { '.ts': 'ts', '.html': 'html', '.css': 'css', '.scss': 'scss' }, skip: /\.spec\.ts$/,
    embed: (d) => /^projects\/\d\d-/.test(d),
    groups: (ls) => [{ title: 'Lessons', items: readmes(ls, 'projects') }] },

  // ---------- Backend ----------
  { dir: 'tracks/backend/java-spring-boot', title: 'Java 25 & Spring Boot 4', icon: '☕', level: 'Beginner → Advanced',
    tech: 'Java 25 · Spring Boot 4 · JPA · JWT', source: 'java-spring-boot-mastery',
    summary: 'Core Java to a production-style REST API: collections, SOLID, Servlets, Spring MVC, Boot, security, Testcontainers.',
    code: { '.java': 'java' }, embed: (d) => /^0\d-/.test(d),
    groups: (ls) => [{ title: 'Modules', items: readmes(ls, '', /^0\d-/) }, { title: 'Guides', items: ['docs/BEST_PRACTICES.md'] }] },
  { dir: 'tracks/backend/python-oop-django', title: 'Python OOP & Django', icon: '🐍', level: 'Beginner → Advanced',
    tech: 'Python 3.13 · Django 6 · DRF', source: 'python-oop-cli-projects',
    summary: '24 concept guides, 15 OOP CLI projects and a Django + DRF capstone, with pytest and interview Q&A.',
    code: { '.py': 'python', '.html': 'html' }, embed: (d) => /^projects\/\d\d_/.test(d),
    groups: (ls) => [
      { title: 'Python concept guides', items: numbered(ls, 'docs', /^\d\d_.*\.md$/).map((f) => `docs/${f}`) },
      { title: 'Django & DRF', items: ['docs/django/README.md', ...numbered(ls, 'docs/django', /^\d\d_.*\.md$/).map((f) => `docs/django/${f}`)] },
      { title: 'Projects', items: readmes(ls, 'projects', /^\d\d_/) },
    ] },
  { dir: 'tracks/backend/fastapi-crud', title: 'FastAPI CRUD (first full-stack app)', icon: '⚡', level: 'Beginner',
    tech: 'FastAPI · SQLAlchemy · Pydantic · vanilla JS', source: 'learning_while_doing_crud',
    summary: 'A Todo app explained line by line, plus the web fundamentals behind it and a setup guide.',
    code: { '.py': 'python', '.js': 'js', '.html': 'html', '.css': 'css' }, embedLinked: false,
    groups: () => [{ title: 'Guides', items: ['SETUP.md', 'CONCEPTS.md'] }] },
  { dir: 'tracks/backend/sql-databases', title: 'SQL & Database Design', icon: '🗄️', level: 'Beginner → Advanced',
    tech: 'PostgreSQL 18', summary: 'Modelling, normalization, joins, window functions, indexing, EXPLAIN, transactions and isolation, on a real seeded schema.',
    isNew: true, code: { '.sql': 'sql', '.sh': 'bash' } },

  // ---------- CS fundamentals ----------
  { dir: 'tracks/cs-fundamentals/dsa-cpp', title: 'Data Structures & Algorithms (C++)', icon: '🧮', level: 'Beginner → Advanced',
    tech: 'C++17 · 150+ self-testing solutions', source: 'learning-dsa',
    summary: '29 topics in 6 stages, a patterns cheatsheet and a 16-week XPSC competitive-programming tracker.',
    code: { '.cpp': 'cpp', '.h': 'cpp', '.hpp': 'cpp' }, embed: (d) => !d.startsWith('XPSC'),
    groups: (ls) => [
      ['Stage 1 · Foundations', ['foundations', 'arrays_strings', 'core_algorithms', 'sorting']],
      ['Stage 2 · Core patterns', ['hashing', 'two_pointers_sliding_window', 'prefix_sum_difference', 'binary_search', 'stack_queue', 'monotonic_stack_queue', 'linked_list']],
      ['Stage 3 · Greedy & search', ['greedy', 'heaps', 'intervals_sweep_line', 'backtracking', 'bit_manipulation']],
      ['Stage 4 · Trees & graphs', ['trees', 'graphs', 'dsu']],
      ['Stage 5 · Dynamic programming', ['dynamic_programming']],
      ['Stage 6 · Competitive programming extras', ['strings', 'number_theory', 'math_combinatorics', 'range_queries', 'matrix_2d', 'geometry']],
    ].map(([title, dirs]) => ({ title, items: dirs.map((d) => `${d}/README.md`) })).concat([
      { title: 'Cheatsheet', items: ['PATTERNS_CHEATSHEET.md'] },
      { title: 'XPSC 16-week tracker', collapsed: true, items: ['XPSC/README.md', ...ls('XPSC').filter((f) => /^Week-\d+\.md$/.test(f)).map((f) => `XPSC/${f}`)] },
    ]) },

  // ---------- Software design ----------
  { dir: 'tracks/software-design/oop-concepts', title: 'OOP Concepts (C++20 & Java 25)', icon: '🧱', level: 'Beginner → Intermediate',
    tech: 'C++20 · Java 25 · JUnit 5', source: 'oop-concepts',
    summary: 'The four pillars to DI, patterns and anti-patterns, side by side in C++ and Java with tests.',
    code: { '.cpp': 'cpp', '.java': 'java' }, embed: (d) => /^topics\/\d\d_/.test(d),
    groups: (ls) => [{ title: 'Topics', items: readmes(ls, 'topics', /^\d\d_/) }, { title: 'Guides', items: ['docs/OOP_VS_FUNCTIONAL.md', 'docs/CPP_VS_JAVA_OOP.md'] }] },
  { dir: 'tracks/software-design/software-principles', title: 'Software Engineering Principles', icon: '📐', level: 'Intermediate → Advanced',
    tech: 'Java 21 · SOLID · DDD', source: 'software_principle',
    summary: 'SOLID, GRASP, OOAD, patterns, architecture, DDD, clean code, refactoring, concurrency and more: 23 topics.',
    code: { '.java': 'java' }, embed: () => false, embedLinked: true,
    groups: (ls) => [
      { title: 'Topics', items: readmes(ls, 'topics', /^\d\d-/) },
      { title: 'Docs, ADRs & diagrams', collapsed: true, items: ['docs/README.md', ...ls('docs/adr').map((f) => `docs/adr/${f}`), ...ls('docs/diagrams').map((f) => `docs/diagrams/${f}`)] },
    ] },
  { dir: 'tracks/software-design/testing-strategy', title: 'Testing Strategy', icon: '🧪', level: 'Intermediate',
    tech: 'pytest · JUnit 5 · Vitest · Playwright', summary: 'The test pyramid and trophy, unit/integration/E2E, test doubles, TDD, contract and property-based testing, flaky tests.',
    isNew: true, code: { '.py': 'python', '.java': 'java', '.ts': 'ts' } },
  { dir: 'tracks/software-design/system-design', title: 'System Design Fundamentals', icon: '🌐', level: 'Intermediate → Advanced',
    tech: 'Capacity math · caching · queues · sharding', summary: 'Estimation, scaling, caching, databases, messaging, consistency and 4 full case studies with numbers.',
    isNew: true, code: { '.py': 'python' } },

  // ---------- DevOps (new) ----------
  { dir: 'tracks/devops/docker-cicd', title: 'Docker, CI/CD & Deployment', icon: '🐳', level: 'Beginner → Intermediate',
    tech: 'Docker · Compose · GitHub Actions', summary: 'Images and layers, multi-stage builds, Compose, GitHub Actions pipelines, deployment strategies and production checklists.',
    isNew: true, code: { '.py': 'python', '.yml': 'yaml', '.yaml': 'yaml', '.sh': 'bash' }, codeNames: ['Dockerfile'] },
];

// Ordered sequences of tracks for different goals (shown on the home page and /roadmap).
export const paths = [
  { id: 'frontend', title: 'Frontend developer', icon: '🎨', weeks: '16–20 weeks',
    steps: ['foundations/linux-terminal', 'foundations/git-github', 'foundations/http-rest-web-security', 'frontend/javascript-react-nextjs', 'frontend/angular', 'software-design/testing-strategy', 'devops/docker-cicd'] },
  { id: 'java', title: 'Java backend engineer', icon: '☕', weeks: '20–24 weeks',
    steps: ['foundations/linux-terminal', 'foundations/git-github', 'foundations/http-rest-web-security', 'software-design/oop-concepts', 'backend/java-spring-boot', 'backend/sql-databases', 'software-design/software-principles', 'software-design/testing-strategy', 'devops/docker-cicd', 'software-design/system-design'] },
  { id: 'python', title: 'Python backend engineer', icon: '🐍', weeks: '18–22 weeks',
    steps: ['foundations/linux-terminal', 'foundations/git-github', 'backend/fastapi-crud', 'foundations/http-rest-web-security', 'backend/python-oop-django', 'backend/sql-databases', 'software-design/testing-strategy', 'devops/docker-cicd', 'software-design/system-design'] },
  { id: 'interview', title: 'Interview preparation', icon: '🎯', weeks: '12–16 weeks',
    steps: ['cs-fundamentals/dsa-cpp', 'software-design/oop-concepts', 'software-design/software-principles', 'backend/sql-databases', 'foundations/http-rest-web-security', 'software-design/system-design'] },
];

export const site = {
  repo: 'dev-learning-hub',
  gh: 'https://github.com/junaaid96/dev-learning-hub',
  url: 'https://junaaid96.github.io/dev-learning-hub/',
  title: 'Dev Learning Hub',
  description: 'One place to learn software engineering: Linux, Git, HTTP & security, JavaScript, TypeScript, React, Next.js, Angular, Java & Spring Boot, Python & Django, FastAPI, SQL, DSA in C++, OOP, SOLID, testing, Docker, CI/CD and system design.',
};
