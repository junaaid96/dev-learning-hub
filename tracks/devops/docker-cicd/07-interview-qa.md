# 7. Interview questions & scenarios

## Docker

::: details 1. What is Docker?
A platform to build, ship and run applications as containers: isolated processes packaged with their dependencies as portable images.
:::

::: details 2. Image vs container?
An image is an immutable template of layers; a container is a running (or stopped) instance of an image with its own writable layer.
:::

::: details 3. How are containers isolated?
Linux namespaces (PID, network, mount, UTS, IPC, user), cgroups for resource limits, plus seccomp, capabilities and LSMs.
:::

::: details 4. What is a Dockerfile?
A script of instructions (FROM, COPY, RUN, CMD…) that builds an image layer by layer.
:::

::: details 5. CMD vs ENTRYPOINT?
ENTRYPOINT sets the executable; CMD supplies default arguments or a default command that is easily overridden at `docker run`.
:::

::: details 6. COPY vs ADD?
COPY copies local files; ADD also extracts local tar archives and can fetch URLs. Prefer COPY for predictability.
:::

::: details 7. How do you reduce image size?
Slim/distroless bases, multi-stage builds, .dockerignore, no dev dependencies, cleaning package caches in the same layer, cache mounts instead of caches in layers.
:::

::: details 8. What is the build cache and how do you use it well?
Docker reuses layers whose instruction and inputs haven't changed; put dependency installation before copying source code.
:::

::: details 9. Volumes vs bind mounts?
Volumes are managed by Docker and ideal for persistent data; bind mounts map a host path, ideal for live code in development.
:::

::: details 10. How do containers communicate?
Over user-defined networks with DNS by container/service name; ports are published to the host only when needed.
:::

::: details 11. Why run containers as non-root?
To limit damage if the app is compromised (container escapes, writing to mounted host paths).
:::

::: details 12. Why does docker stop take 10 seconds?
The main process didn't exit on SIGTERM (often shell-form CMD as PID 1), so Docker waited for the timeout and sent SIGKILL.
:::

::: details 13. What is Docker Compose?
A tool to define and run multi-container apps from a YAML file.
:::

::: details 14. What is a multi-stage build?
Multiple FROM stages where only selected artefacts are copied into the final image.
:::

::: details 15. How do you pass secrets to containers?
At runtime from a secret store via env vars or mounted files; for builds, BuildKit secret mounts. Never in the image.
:::

## CI/CD

::: details 16. CI vs continuous delivery vs continuous deployment?
CI: automatically build/test every change. Delivery: every change is releasable, production deploy on approval. Deployment: every passing change goes to production automatically.
:::

::: details 17. What does a good pipeline contain?
Lint/type checks, unit and integration tests, build once into an immutable artefact, security scans, deploy to staging, smoke tests, production rollout with monitoring and rollback.
:::

::: details 18. What is a GitHub Actions workflow made of?
Events trigger workflows composed of jobs running on runners, made of steps that run commands or actions.
:::

::: details 19. How do you avoid running all tests in a monorepo?
Path filters (dorny/paths-filter, on.paths), affected-project detection (Nx, Turborepo, Gradle), build caches.
:::

::: details 20. What is OIDC in CI?
Short-lived cloud credentials issued to a workflow based on its identity, replacing long-lived access keys.
:::

::: details 21. Why pin actions to a commit SHA?
Tags are mutable; a compromised action tag can inject malicious code. SHAs are immutable.
:::

::: details 22. Rolling vs blue-green vs canary?
Rolling replaces instances in batches; blue-green switches all traffic between two environments; canary shifts a small, growing share of traffic to the new version while watching metrics.
:::

::: details 23. What are feature flags?
Runtime switches that enable features for selected users without redeploying, separating deployment from release.
:::

::: details 24. How do you roll back?
Redeploy the previous immutable image (or switch traffic back), with backward-compatible database schemas so the old code still works.
:::

::: details 25. What is GitOps?
Using Git as the source of truth for declarative infrastructure/app state, with a controller (Argo CD, Flux) reconciling the cluster to it.
:::

::: details 26. Liveness vs readiness probe?
Liveness: is the process healthy or should it be restarted? Readiness: can it serve traffic now, or should the load balancer skip it?
:::

::: details 27. What is infrastructure as code?
Declaring infrastructure (networks, databases, clusters) in versioned files applied by tools like Terraform/OpenTofu, Pulumi or CloudFormation.
:::

::: details 28. What is an SBOM?
A software bill of materials listing every component in an artefact, used for vulnerability management and supply-chain transparency.
:::

::: details 29. What are the DORA metrics?
Deployment frequency, lead time for changes, change failure rate, time to restore service.
:::

::: details 30. Kubernetes Deployment vs Service?
A Deployment manages replicated pods and rolling updates; a Service gives them a stable name/IP and load-balances to ready pods.
:::

## Scenarios

**S1. Builds take 15 minutes and images are 2 GB. Fix it.**

::: details Approach
Profile the Dockerfile: move dependency install before code copy, add .dockerignore, multi-stage build with a slim runtime, BuildKit cache mounts and a remote layer cache (type=gha/registry), drop dev dependencies. Typical outcome: 1–3 min builds and 150–300 MB images.
:::

**S2. A production deploy broke checkout for 20 minutes before anyone noticed. What do you change?**

::: details Approach
Canary releases with automated analysis on checkout error rate and latency, automatic rollback, synthetic checkout monitoring every minute, SLO burn-rate alerts to on-call, feature flags for risky changes, post-deploy smoke tests in the pipeline, and a blameless post-mortem.
:::

**S3. Design CI/CD for a monorepo with a React frontend, a Spring Boot API and a Python worker.**

::: details Approach
One workflow with a change-detection job and per-component jobs (path filters), each with its own caches; build one image per component tagged with the git SHA; scan and attest; deploy to staging on main, run E2E smoke tests, promote the same digests to production with canary; required status checks per component; reusable workflows to avoid duplication.
:::
