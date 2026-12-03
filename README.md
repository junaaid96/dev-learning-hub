# Dev Learning Hub

[![Docs site](https://img.shields.io/badge/docs-junaaid96.github.io%2Fdev--learning--hub-6d4aff?logo=vitepress&logoColor=white)](https://junaaid96.github.io/dev-learning-hub/)
[![CI](https://github.com/junaaid96/dev-learning-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/junaaid96/dev-learning-hub/actions/workflows/ci.yml)
[![Pages](https://github.com/junaaid96/dev-learning-hub/actions/workflows/pages.yml/badge.svg)](https://github.com/junaaid96/dev-learning-hub/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-00b3a4.svg)](LICENSE)
![Tracks](https://img.shields.io/badge/tracks-15-6d4aff)

**One place to learn software engineering, end to end.** 15 tracks from the terminal to system design: concept guides, runnable and tested code, mermaid diagrams, exercises with solutions and interview Q&A, published as one searchable website.

👉 **Read it online: [https://junaaid96.github.io/dev-learning-hub/](https://junaaid96.github.io/dev-learning-hub/)** — learning paths, progress tracking (saved in your browser), full-text search, dark mode, mobile-friendly.

![Dev Learning Hub home page](docs/assets/screenshots/home.png)

## Tracks

| Area | Track | Stack | Run / test |
|---|---|---|---|
| 🧱 Foundations | [Linux & Terminal](https://junaaid96.github.io/dev-learning-hub/foundations/linux-terminal/) · [source](tracks/foundations/linux-terminal) | bash, coreutils | `./scripts/run_tests.sh` |
| 🧱 Foundations | [Git & GitHub](https://junaaid96.github.io/dev-learning-hub/foundations/git-github/) · [source](tracks/foundations/git-github) | Git, GitHub | `./labs/run_all.sh` |
| 🧱 Foundations | [HTTP, REST & Web Security](https://junaaid96.github.io/dev-learning-hub/foundations/http-rest-web-security/) · [source](tracks/foundations/http-rest-web-security) | HTTP/1.1–3, OWASP Top 10 2025, Node | `cd examples && node --test` |
| 🎨 Frontend | [JavaScript → React 19 → Next.js 16](https://junaaid96.github.io/dev-learning-hub/frontend/javascript-react-nextjs/) · [source](tracks/frontend/javascript-react-nextjs) | ES2025, TypeScript, React, Next.js | `npm ci && npm test && npm run build` |
| 🎨 Frontend | [Angular 22 Fundamentals](https://junaaid96.github.io/dev-learning-hub/frontend/angular/) · [source](tracks/frontend/angular) | Angular, signals, zoneless | `npm ci && npm run test:all` |
| ⚙️ Backend | [Java 25 & Spring Boot 4](https://junaaid96.github.io/dev-learning-hub/backend/java-spring-boot/) · [source](tracks/backend/java-spring-boot) | Java 25, Spring Boot, JPA, JWT | `./mvnw verify` |
| ⚙️ Backend | [Python OOP & Django](https://junaaid96.github.io/dev-learning-hub/backend/python-oop-django/) · [source](tracks/backend/python-oop-django) | Python 3.13, Django 6, DRF | `uv sync && uv run pytest` |
| ⚙️ Backend | [FastAPI CRUD](https://junaaid96.github.io/dev-learning-hub/backend/fastapi-crud/) · [source](tracks/backend/fastapi-crud) | FastAPI, SQLAlchemy, PostgreSQL | see track README |
| ⚙️ Backend | [SQL & Database Design](https://junaaid96.github.io/dev-learning-hub/backend/sql-databases/) · [source](tracks/backend/sql-databases) | PostgreSQL 18 | `DATABASE_URL=… ./sql/run.sh --bulk` |
| 🧮 CS fundamentals | [Data Structures & Algorithms (C++)](https://junaaid96.github.io/dev-learning-hub/cs-fundamentals/dsa-cpp/) · [source](tracks/cs-fundamentals/dsa-cpp) | C++17, 150+ self-testing solutions | `./run_all.sh` |
| 🧩 Software design | [OOP Concepts (C++20 & Java 25)](https://junaaid96.github.io/dev-learning-hub/software-design/oop-concepts/) · [source](tracks/software-design/oop-concepts) | C++20, Java 25, JUnit 5 | `./scripts/run_all.sh` |
| 🧩 Software design | [Software Engineering Principles](https://junaaid96.github.io/dev-learning-hub/software-design/software-principles/) · [source](tracks/software-design/software-principles) | Java 21, SOLID, design patterns, DDD | `./mvnw verify` |
| 🧩 Software design | [Testing Strategy](https://junaaid96.github.io/dev-learning-hub/software-design/testing-strategy/) · [source](tracks/software-design/testing-strategy) | pytest, Hypothesis, JUnit 5, Vitest, Playwright | `cd examples && uv run pytest` |
| 🧩 Software design | [System Design Fundamentals](https://junaaid96.github.io/dev-learning-hub/software-design/system-design/) · [source](tracks/software-design/system-design) | capacity math, caching, queues, sharding | `cd tools && python3 -m unittest` |
| 🚀 DevOps | [Docker, CI/CD & Deployment](https://junaaid96.github.io/dev-learning-hub/devops/docker-cicd/) · [source](tracks/devops/docker-cicd) | Docker, Compose, GitHub Actions, Kubernetes | `cd example-app && ./smoke_test.sh` |

Run commands are relative to each track folder. Every track's code is tested in CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)); a change-detection job runs only the tracks you touched.

## Learning paths

| Path | Tracks |
|---|---|
| [🎨 Frontend engineer](https://junaaid96.github.io/dev-learning-hub/roadmap) | Linux → Git → HTTP & security → JS/React/Next.js → Angular → Testing → Docker & CI/CD |
| [☕ Java backend engineer](https://junaaid96.github.io/dev-learning-hub/roadmap) | Linux → Git → HTTP → OOP → Java & Spring Boot → SQL → Principles → Testing → Docker → System design |
| [🐍 Python backend engineer](https://junaaid96.github.io/dev-learning-hub/roadmap) | Linux → Git → FastAPI CRUD → HTTP → Python & Django → SQL → Testing → Docker → System design |
| [🎯 Interview preparation](https://junaaid96.github.io/dev-learning-hub/roadmap) | DSA → OOP → Principles → SQL → HTTP → System design |

## Screenshots

| Track page with sidebar & progress | Mermaid diagrams (light/dark) | Mobile |
|---|---|---|
| ![Track page](docs/assets/screenshots/track-page.png) | ![Mermaid diagram](docs/assets/screenshots/mermaid-diagram.png) | ![Mobile](docs/assets/screenshots/mobile.png) |
| ![Learning paths](docs/assets/screenshots/learning-paths.png) | ![Mermaid dark mode](docs/assets/screenshots/mermaid-dark.png) | ![Dark home](docs/assets/screenshots/home-dark.png) |

## Repository layout

```text
dev-learning-hub/
├── tracks/
│   ├── foundations/      linux-terminal · git-github · http-rest-web-security
│   ├── frontend/         javascript-react-nextjs · angular
│   ├── backend/          java-spring-boot · python-oop-django · fastapi-crud · sql-databases
│   ├── cs-fundamentals/  dsa-cpp
│   ├── software-design/  oop-concepts · software-principles · testing-strategy · system-design
│   └── devops/           docker-cicd
├── website/              VitePress site (generated from tracks/ by scripts/sync.mjs)
├── docs/assets/          screenshots
└── .github/workflows/    ci.yml (per-track tests) · pages.yml (site deploy)
```

## Run the website locally

```bash
cd website
npm ci
npm run dev        # syncs tracks/ into website/content and starts VitePress at http://localhost:5173/dev-learning-hub/
npm run build      # production build in website/.vitepress/dist
```

The site is generated: **edit the Markdown under `tracks/`**, never `website/content/`. `website/tracks.config.mjs` defines tracks, categories and learning paths.

## History

This repository merges eight earlier learning repositories with their **full git history** preserved (`git log -- tracks/<area>/<track>` shows the original commits):

| Former repository | Now at |
|---|---|
| react-nextjs-learning | `tracks/frontend/javascript-react-nextjs` |
| angular-fundamentals-lessons | `tracks/frontend/angular` |
| java-spring-boot-mastery | `tracks/backend/java-spring-boot` |
| python-oop-cli-projects | `tracks/backend/python-oop-django` |
| learning_while_doing_crud | `tracks/backend/fastapi-crud` |
| learning-dsa | `tracks/cs-fundamentals/dsa-cpp` |
| oop-concepts | `tracks/software-design/oop-concepts` |
| software_principle | `tracks/software-design/software-principles` |

The Linux, Git, HTTP & security, SQL, testing, system design and Docker/CI/CD tracks are new.

## License

[MIT](LICENSE) © 2026 Md. Junaidul Islam
