---
title: Learning paths & roadmap
description: Recommended orders through the tracks for frontend, Java backend, Python backend and interview preparation, with a full map of the hub.
---

# Learning paths & roadmap

Pick the path that matches your goal. The order matters: each track assumes the ones before it. Your progress on every track is saved in this browser.

<LearningPaths />

## The whole map

```mermaid
flowchart LR
  subgraph F[🧰 Foundations]
    L[Linux & Terminal] --> G[Git & GitHub] --> H[HTTP, REST & Security]
  end
  subgraph FE[🎨 Frontend]
    JS[JavaScript → React → Next.js]
    NG[Angular 22]
  end
  subgraph BE[⚙️ Backend]
    FA[FastAPI CRUD] --> PY[Python OOP & Django]
    JV[Java & Spring Boot]
    SQL[SQL & Database Design]
  end
  subgraph CS[🧮 CS Fundamentals]
    DSA[DSA in C++]
  end
  subgraph SD[🏛️ Software Design]
    OOP[OOP Concepts] --> SP[Software Principles]
    TS[Testing Strategy]
    SYS[System Design]
  end
  subgraph DO[🚀 DevOps]
    DK[Docker & CI/CD]
  end
  H --> JS & NG & FA & JV
  OOP --> JV & PY
  JV & PY --> SQL --> SYS
  SP --> TS --> DK --> SYS
  DSA --> SYS
```

## How to study a track

1. **Read the overview** to see what the track covers and how to run its code.
2. **Work page by page.** Read the concept guide, run the code, change it, break it, and run the tests again.
3. **Answer the interview questions out loud** before opening the answers.
4. **Do the exercises**, then compare with the hidden solutions.
5. **Mark the page complete** at the bottom. Come back in a week and redo the questions you missed (spaced repetition beats re-reading).

## Weekly rhythm (8–10 hours)

| Day | Activity | Time |
|---|---|---|
| Mon–Thu | One page per day: read, run, take notes | 1–1.5 h |
| Fri | Exercises from the week | 1.5 h |
| Sat | Build something small with the week's topic | 2–3 h |
| Sun | Review: interview questions from the last 2 weeks | 1 h |
