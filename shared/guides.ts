import type { TopicId } from './types.ts'

export interface Guide {
  id: string
  topic: TopicId
  title: string
  /** One line shown in the list */
  summary: string
  /** Keys into DIAGRAMS, shown in order between sections */
  diagrams: string[]
  /** Question `concept`s this guide covers, for "Quiz me on this" */
  concepts: string[]
  body: string
}

export const GUIDES: Guide[] = [
  // ── System Architecture ──────────────────────────────────────────────
  {
    id: 'monolith-vs-microservices',
    topic: 'arch',
    title: 'Monoliths vs microservices',
    summary: 'One big app, or many small ones? The trade-offs.',
    diagrams: ['microservices'],
    concepts: ['microservices'],
    body: `## The short version
A **monolith** is one application: all features live in one codebase and ship as one deploy.
**Microservices** split the app into small services (Users, Orders, Payments) that each deploy on their own and talk over the network.

## Analogy
A monolith is one big restaurant kitchen. Microservices are a food court: each stall runs itself, but customers need to visit several stalls for a full meal.

## Trade-offs
- **Monolith:** simple to build, test and deploy. Gets slow and risky as it grows - every change redeploys everything.
- **Microservices:** teams ship independently and scale only the busy parts. But you now have network failures, versioning, tracing and many deploy pipelines.
- Most companies start with a monolith and split later, when team size makes it painful.

## For automation
With microservices, E2E tests alone become slow and fragile. Add **API and contract tests** per service, and keep a small set of E2E journeys on top.`,
  },
  {
    id: 'caching',
    topic: 'arch',
    title: 'Caching',
    summary: 'How systems get fast - and why data goes stale.',
    diagrams: ['caching', 'cdn'],
    concepts: ['caching', 'cdn'],
    body: `## The short version
A **cache** keeps a copy of data somewhere faster than the original (memory instead of a database, a nearby server instead of one across the world).

## Where caches live
- **Browser cache** - images, CSS, JS on your device
- **CDN** - copies of files at "edge" servers near users
- **App cache** - e.g. Redis holding database results
- **DNS cache** - remembered IP addresses

## The catch: staleness
A cache can serve old data. Every cache needs a rule for when to refresh:
- **TTL** - expire after N seconds
- **Invalidate on write** - delete the cached copy when data changes

## For automation
"It works after I refresh" or "the deploy didn't change anything" are often caching. Check response headers like \`cache-control\` and \`age\` in Playwright's network tab.`,
  },
  {
    id: 'scaling',
    topic: 'arch',
    title: 'Scaling and load balancing',
    summary: 'Handling more users: bigger machines vs more machines.',
    diagrams: ['load-balancer', 'message-queue'],
    concepts: ['load-balancer', 'message-queue'],
    body: `## Two ways to scale
- **Vertical** - give one server more CPU/RAM. Easy, but there's a ceiling and it's still one point of failure.
- **Horizontal** - add more servers. Needs a **load balancer** in front to spread traffic.

## Load balancers
They send each request to a healthy server and skip ones that fail their **health check**. For this to work, servers should be **stateless** - no user session stored only in one server's memory.

## Queues smooth spikes
When work is slow (emails, video processing), put it on a **queue**. Workers pull jobs at their own pace, so a traffic spike becomes a longer queue, not a crash.

## For automation
Queued work finishes *later* - so assert by polling (\`expect.poll\`) instead of checking straight away.`,
  },

  // ── Networking & DNS ─────────────────────────────────────────────────
  {
    id: 'dns',
    topic: 'net',
    title: 'DNS explained',
    summary: 'How a name like google.com becomes an IP address.',
    diagrams: ['dns-lookup'],
    concepts: ['dns-lookup'],
    body: `## The short version
Computers talk using IP addresses (\`142.250.180.14\`). **DNS** is the phone book that turns names into those numbers.

## The lookup, step by step
1. Your device asks a **recursive resolver** (your router, ISP, Pi-hole or 1.1.1.1).
2. If it doesn't have the answer cached, it asks a **root server**: "who handles .com?"
3. The **.com TLD server** says: "ask example.com's nameservers".
4. The **authoritative server** gives the real answer.
5. The resolver caches it for the **TTL** and hands it back.

## Record types you'll meet
- **A / AAAA** - name to IPv4 / IPv6
- **CNAME** - alias to another name
- **MX** - mail servers
- **TXT** - verification, email security

## For automation
After a DNS change, some machines see the old IP until the TTL runs out - classic "fails on CI, works on my laptop". \`dig example.com +short\` shows what a machine sees.`,
  },
  {
    id: 'loading-a-url',
    topic: 'net',
    title: 'What happens when you load a URL',
    summary: 'DNS, TCP, TLS, HTTP - the whole journey.',
    diagrams: ['http-request', 'tcp-handshake', 'tls-handshake'],
    concepts: ['http-request', 'tcp-handshake', 'tls-handshake'],
    body: `## The journey
1. **DNS** - find the server's IP.
2. **TCP** - open a reliable connection with a three-way handshake (SYN, SYN-ACK, ACK).
3. **TLS** - agree encryption keys and check the server's certificate (the padlock).
4. **HTTP** - send \`GET /page\`, get back a status code and HTML.
5. **Render** - the browser fetches CSS/JS/images and paints the page.

## Status codes in one line each
- **2xx** worked · **3xx** go elsewhere · **4xx** you did something wrong (401 not logged in, 403 not allowed, 404 missing) · **5xx** server broke

## For automation
Every step can be slow or fail. Playwright traces show timings per request - a slow TLS or DNS step points at networking, a slow response points at the backend.`,
  },
  {
    id: 'network-basics',
    topic: 'net',
    title: 'IPs, ports and layers',
    summary: 'The building blocks: addresses, ports, TCP vs UDP.',
    diagrams: ['osi-layers', 'reverse-proxy'],
    concepts: ['osi-layers', 'reverse-proxy'],
    body: `## Addresses and ports
- An **IP address** gets data to the right machine.
- A **port** gets it to the right program on that machine (443 HTTPS, 80 HTTP, 22 SSH, 5432 Postgres).
- \`localhost\` / \`127.0.0.1\` means "this machine".

## TCP vs UDP
- **TCP** - reliable, ordered, slower to start. Web pages, APIs.
- **UDP** - fire-and-forget, fast. DNS, video calls, games.

## Layers
Networking is stacked: physical cables → Ethernet → **IP (layer 3)** → **TCP/UDP (layer 4)** → **HTTP (layer 7)**. A "layer 7 load balancer" can read URLs; a "layer 4" one only sees IPs and ports.

## Reverse proxies
One server (Nginx, Caddy, a Cloudflare tunnel) receives all traffic and forwards each request to the right internal app by hostname or path. That's exactly how stackwise.jrapp.co.uk reaches this app.`,
  },

  // ── Development ──────────────────────────────────────────────────────
  {
    id: 'git-workflow',
    topic: 'dev',
    title: 'Git and pull requests',
    summary: 'Branches, merges, rebases and how teams ship code.',
    diagrams: ['git-branching'],
    concepts: ['git-branching'],
    body: `## Core ideas
- A **commit** is a saved snapshot. A **branch** is a movable pointer to commits.
- You work on a **feature branch**, push it, and open a **pull request** for review and CI.
- When approved, it's **merged** into \`main\`.

## Merge vs rebase
- **Merge** keeps history as it happened, with a merge commit.
- **Rebase** replays your commits on top of main for a straight line. Never rebase a branch others are using.

## Trunk-based development
Small branches, merged at least daily, unfinished work hidden behind **feature flags**. It needs fast, reliable CI.

## For automation
Your tests run on every PR. If they're slow or flaky, they block everyone - test speed is a team-wide concern.`,
  },
  {
    id: 'apis',
    topic: 'dev',
    title: 'APIs, REST and JSON',
    summary: 'How front ends and services talk to each other.',
    diagrams: ['http-request'],
    concepts: [],
    body: `## The short version
An **API** is a contract: "send me this, I'll send you that". Most web APIs use **HTTP + JSON**.

## REST in practice
- \`GET /orders\` - list · \`GET /orders/42\` - one
- \`POST /orders\` - create · \`PATCH /orders/42\` - update · \`DELETE /orders/42\` - remove
- GET should never change data. PUT and DELETE should be **idempotent** (safe to repeat).

## Other styles
- **GraphQL** - one endpoint, the client asks for exactly the fields it wants.
- **gRPC** - fast, typed service-to-service calls.

## For automation
Playwright's \`request\` fixture calls APIs directly - perfect for creating test data in milliseconds instead of clicking through forms.`,
  },
  {
    id: 'auth',
    topic: 'dev',
    title: 'Authentication and security basics',
    summary: 'Logins, tokens, cookies and common attacks.',
    diagrams: ['auth-flow'],
    concepts: [],
    body: `## AuthN vs AuthZ
- **Authentication** - who are you? (login)
- **Authorisation** - what may you do? (permissions)

## Sessions and tokens
- **Session cookie** - server remembers you; the browser sends a cookie each request.
- **JWT** - a signed token with your user ID and expiry. The server checks the signature, no lookup needed. Signed, *not* encrypted - anyone can read it.
- **OAuth / OIDC** - "Sign in with Google": a trusted provider vouches for you.

## Attacks to know
- **SQL injection** - user input run as SQL. Fix: parameterised queries.
- **XSS** - attacker's script runs in your page. Fix: escape output, CSP.
- **CSRF** - tricking a logged-in browser into a request. Fix: SameSite cookies, tokens.

## For automation
Log in once, save \`storageState\`, and reuse it - or inject a token directly to skip the UI login.`,
  },

  // ── DevOps & CI/CD ───────────────────────────────────────────────────
  {
    id: 'cicd',
    topic: 'devops',
    title: 'CI/CD pipelines',
    summary: 'From git push to production, automatically.',
    diagrams: ['cicd-pipeline'],
    concepts: ['cicd-pipeline'],
    body: `## Definitions
- **Continuous Integration** - every change is built and tested automatically, many times a day.
- **Continuous Delivery** - every passing change *could* go live with one click.
- **Continuous Deployment** - every passing change *does* go live, automatically.

## A typical pipeline
push → build → unit tests → build Docker image → deploy to staging → **E2E tests** → approve → production.

## Good pipeline habits
- **Build once, deploy many** - the same artifact goes to every environment.
- Cache dependencies; run fast checks first.
- Secrets come from the CI's secret store, never the repo.

## For automation
You own one of the most important gates. Shard tests across machines, upload traces and reports as artifacts, and track flaky tests.`,
  },
  {
    id: 'containers',
    topic: 'devops',
    title: 'Docker and containers',
    summary: 'Package an app once, run it anywhere.',
    diagrams: ['container-vs-vm'],
    concepts: ['container-vs-vm'],
    body: `## The short version
A **container** packages an app with everything it needs (runtime, libraries) so it runs the same on a laptop, CI and servers.

## Key words
- **Dockerfile** - recipe for building an image
- **Image** - the built, read-only template
- **Container** - a running instance of an image
- **Registry** - where images are stored (Docker Hub, GHCR)
- **Compose** - run several containers together from one YAML file

## Containers vs VMs
VMs each carry a whole operating system. Containers share the host's kernel, so they start in seconds and use far less memory.

## For automation
Run Playwright in the official \`mcr.microsoft.com/playwright\` image so CI has the exact browsers and fonts - this fixes most "screenshot differs on CI" problems.`,
  },
  {
    id: 'releases',
    topic: 'devops',
    title: 'Safe releases',
    summary: 'Blue-green, canary, rollbacks and feature flags.',
    diagrams: ['deploy-strategies'],
    concepts: [],
    body: `## Why it matters
Most outages are caused by changes. Release strategies limit how many users a bad change can hurt.

## Strategies
- **Rolling** - replace servers a few at a time.
- **Blue-green** - run the new version beside the old, then switch all traffic. Rollback = switch back.
- **Canary** - send 1-5% of users to the new version, watch error rates, then widen.
- **Feature flags** - ship code switched off; turn it on for some users later.

## Measuring delivery (DORA)
Deploy frequency, lead time, change failure rate, time to restore.

## For automation
Run a smoke suite against the canary or green environment *before* traffic moves - your tests become the release gate.`,
  },

  // ── Infrastructure ───────────────────────────────────────────────────
  {
    id: 'cloud-basics',
    topic: 'infra',
    title: 'Cloud basics',
    summary: 'Regions, VMs, storage and paying as you go.',
    diagrams: ['cdn'],
    concepts: ['cdn'],
    body: `## The short version
The cloud is renting computers, storage and services by the minute instead of buying hardware.

## Building blocks
- **Compute** - VMs (EC2), containers, serverless functions (Lambda)
- **Storage** - object storage (S3) for files, block storage for disks
- **Databases** - managed Postgres, DynamoDB, etc.
- **Networking** - VPCs, subnets, security groups, load balancers

## Regions and zones
A **region** is a geographic area; **availability zones** are separate data centres inside it. Spread across zones to survive one failing.

## IaaS, PaaS, SaaS
Rent the machine (IaaS), rent a platform to run your code (PaaS), or use finished software (SaaS).`,
  },
  {
    id: 'kubernetes',
    topic: 'infra',
    title: 'Kubernetes in plain English',
    summary: 'Pods, deployments, services and ingress.',
    diagrams: ['kubernetes'],
    concepts: ['kubernetes'],
    body: `## The short version
**Kubernetes** runs containers across many machines and keeps them running the way you described.

## The main objects
- **Pod** - one or more containers running together. Disposable.
- **Deployment** - "I want 3 copies of this image". Kubernetes creates, replaces and rolls them out.
- **Service** - a stable name/IP that load-balances to whichever pods are alive.
- **Ingress** - routes outside HTTP traffic to services by hostname/path.

## Desired state
You declare what you want in YAML; controllers constantly compare reality to that and fix the gap. That's why a crashed pod comes back by itself.

## Probes
**Readiness** decides if a pod gets traffic; **liveness** decides if it gets restarted.`,
  },
  {
    id: 'iac',
    topic: 'infra',
    title: 'Infrastructure as Code',
    summary: 'Terraform, plans and why clicking in consoles is risky.',
    diagrams: ['iac'],
    concepts: ['iac'],
    body: `## The short version
Instead of clicking in a cloud console, you describe servers, networks and DNS in code files that live in Git.

## Why
- Reviewable in pull requests
- Repeatable - create identical staging and prod
- History of who changed what

## Terraform flow
1. Write \`.tf\` files.
2. \`terraform plan\` - preview what will change.
3. Review the plan in a PR.
4. \`terraform apply\` - make it so.
Terraform keeps a **state file** mapping code to real resources.

## Drift
When someone changes things by hand, reality "drifts" from the code. Plans reveal it.

## For automation
Same mindset as test code: version it, review it, run it in pipelines.`,
  },

  // ── Software Automation ──────────────────────────────────────────────
  {
    id: 'test-strategy',
    topic: 'auto',
    title: 'Test strategy and the pyramid',
    summary: 'What to test where, and why E2E should be the tip.',
    diagrams: ['test-pyramid'],
    concepts: ['test-pyramid'],
    body: `## The pyramid
- **Unit tests** (lots) - one function, milliseconds, no browser.
- **Integration / API tests** (some) - services and databases together.
- **E2E / UI tests** (few) - real user journeys through the browser.

## Why this shape
Lower tests are faster, cheaper and pinpoint failures. E2E gives the most confidence per test but is slowest and most brittle.

## Practical rules
- Test business rules at the lowest level that can see them.
- Use E2E for critical journeys: sign up, checkout, login.
- Use **contract tests** between microservices.

## Shift left and right
Test earlier (shift left) *and* watch production with monitoring and synthetic checks (shift right).`,
  },
  {
    id: 'playwright-deep',
    topic: 'auto',
    title: 'How Playwright works',
    summary: 'Contexts, locators, auto-waiting and traces.',
    diagrams: ['playwright-arch'],
    concepts: [],
    body: `## Under the hood
Your test talks to the Playwright library, which drives a real browser over a fast protocol. One browser can host many **contexts** - each like a fresh incognito profile with its own cookies.

## Why tests are reliable
- **Locators** are lazy: they find the element fresh every time.
- **Auto-waiting**: actions wait for elements to be visible, enabled and stable.
- **Web-first assertions** retry until true or timeout.

## Speed tricks
- Reuse login with \`storageState\`
- Create data via the \`request\` fixture
- Run in parallel workers and shard across CI machines

## Debugging
\`trace: 'on-first-retry'\` records actions, DOM snapshots, network and console - open it with \`npx playwright show-trace\`.`,
  },
  {
    id: 'flaky-tests',
    topic: 'auto',
    title: 'Beating flaky tests',
    summary: 'The usual causes and how to fix each one.',
    diagrams: ['cicd-pipeline'],
    concepts: [],
    body: `## What flaky means
A test that passes and fails with no code change. It destroys trust in CI.

## Usual suspects
- **Timing** - hard sleeps, asserting before async work finishes → use web-first assertions and \`expect.poll\`.
- **Shared data** - tests editing the same records → unique data per test.
- **Order dependence** - one test relies on another → full isolation.
- **Environment** - slow staging, caches, rate limits, third-party outages → mock externals with \`page.route\`.
- **Real app bugs** - race conditions in the product. Sometimes the flake *is* the bug.

## A healthy process
Track flake rate, quarantine the worst offenders, fix root causes, and treat retries as a signal - not a cure.`,
  },
]
