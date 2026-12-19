/** Hand-made core diagrams. Questions link to these via `concept`. */
export const DIAGRAMS: Record<string, { title: string; mermaid: string }> = {
  'dns-lookup': {
    title: 'How a DNS lookup works',
    mermaid: `sequenceDiagram
  participant B as "Browser"
  participant R as "Recursive resolver"
  participant Root as "Root server"
  participant TLD as ".com TLD server"
  participant A as "Authoritative server"
  B->>R: "Where is example.com?"
  R->>Root: "example.com?"
  Root-->>R: "Ask the .com servers"
  R->>TLD: "example.com?"
  TLD-->>R: "Ask ns1.example.com"
  R->>A: "example.com?"
  A-->>R: "A record 93.184.216.34 TTL 3600"
  R-->>B: "93.184.216.34 cached for TTL"`,
  },
  'tcp-handshake': {
    title: 'TCP three-way handshake',
    mermaid: `sequenceDiagram
  participant C as "Client"
  participant S as "Server"
  C->>S: "SYN"
  S-->>C: "SYN-ACK"
  C->>S: "ACK"
  Note over C,S: "Connection open, data can flow"`,
  },
  'tls-handshake': {
    title: 'TLS 1.3 handshake',
    mermaid: `sequenceDiagram
  participant C as "Client"
  participant S as "Server"
  C->>S: "ClientHello: ciphers + key share"
  S-->>C: "ServerHello + certificate + key share"
  Note over C: "Verify cert chain against trusted CAs"
  C->>S: "Finished"
  Note over C,S: "Encrypted HTTP traffic using shared session keys"`,
  },
  'http-request': {
    title: 'What happens when you load a URL',
    mermaid: `flowchart LR
  A["Type URL"] --> B["DNS lookup"]
  B --> C["TCP connect"]
  C --> D["TLS handshake"]
  D --> E["HTTP request"]
  E --> F["Server / app"]
  F --> G["HTTP response"]
  G --> H["Browser renders HTML, CSS, JS"]`,
  },
  'osi-layers': {
    title: 'OSI / TCP-IP layers',
    mermaid: `flowchart TD
  L7["7 Application: HTTP, DNS"] --> L6["6 Presentation: TLS, encoding"]
  L6 --> L5["5 Session"]
  L5 --> L4["4 Transport: TCP, UDP, ports"]
  L4 --> L3["3 Network: IP, routing"]
  L3 --> L2["2 Data link: Ethernet, MAC"]
  L2 --> L1["1 Physical: cables, radio"]`,
  },
  'load-balancer': {
    title: 'Load balancer',
    mermaid: `flowchart LR
  U["Users"] --> LB["Load balancer + health checks"]
  LB --> S1["App server 1"]
  LB --> S2["App server 2"]
  LB -.->|"unhealthy, skipped"| S3["App server 3"]
  S1 --> DB[("Database")]
  S2 --> DB`,
  },
  'reverse-proxy': {
    title: 'Reverse proxy',
    mermaid: `flowchart LR
  I["Internet"] --> P["Reverse proxy: TLS, routing, caching"]
  P -->|"/api"| A["API service"]
  P -->|"/"| W["Web frontend"]
  P -->|"/img"| S["Static files"]`,
  },
  cdn: {
    title: 'CDN edge caching',
    mermaid: `flowchart LR
  U1["User in London"] --> E1["Edge London"]
  U2["User in Tokyo"] --> E2["Edge Tokyo"]
  E1 -->|"cache miss"| O["Origin server"]
  E2 -->|"cache miss"| O
  E1 -.->|"cache hit: fast"| U1`,
  },
  caching: {
    title: 'Cache-aside pattern',
    mermaid: `flowchart TD
  A["App needs data"] --> B{"In cache?"}
  B -->|"Yes: hit"| C["Return cached value"]
  B -->|"No: miss"| D["Read from database"]
  D --> E["Store in cache with TTL"]
  E --> C`,
  },
  'message-queue': {
    title: 'Message queue',
    mermaid: `flowchart LR
  P1["Producer: checkout"] --> Q[["Queue"]]
  P2["Producer: signup"] --> Q
  Q --> C1["Worker 1"]
  Q --> C2["Worker 2"]
  C1 --> X["Send email / process order"]
  C2 --> X`,
  },
  microservices: {
    title: 'Monolith vs microservices',
    mermaid: `flowchart TB
  subgraph Mono["Monolith"]
    M["Users + Orders + Payments in one deploy"] --> MDB[("One DB")]
  end
  subgraph Micro["Microservices"]
    G["API gateway"] --> U["Users svc"]
    G --> O["Orders svc"]
    G --> P["Payments svc"]
    U --> UDB[("Users DB")]
    O --> ODB[("Orders DB")]
  end`,
  },
  'container-vs-vm': {
    title: 'Containers vs virtual machines',
    mermaid: `flowchart TB
  subgraph VM["Virtual machines"]
    H1["Hardware"] --> HV["Hypervisor"]
    HV --> G1["Guest OS + App A"]
    HV --> G2["Guest OS + App B"]
  end
  subgraph CT["Containers"]
    H2["Hardware"] --> OS["Host OS kernel"]
    OS --> R["Container runtime"]
    R --> C1["App A + libs"]
    R --> C2["App B + libs"]
  end`,
  },
  kubernetes: {
    title: 'Kubernetes basics',
    mermaid: `flowchart TD
  D["Deployment: want 3 replicas"] --> RS["ReplicaSet"]
  RS --> P1["Pod"]
  RS --> P2["Pod"]
  RS --> P3["Pod"]
  S["Service: stable name + IP"] --> P1
  S --> P2
  S --> P3
  I["Ingress: external HTTP"] --> S`,
  },
  'cicd-pipeline': {
    title: 'CI/CD pipeline',
    mermaid: `flowchart LR
  A["git push"] --> B["Build"]
  B --> C["Unit tests"]
  C --> D["Build image"]
  D --> E["Deploy to staging"]
  E --> F["E2E tests: Playwright"]
  F --> G{"Approve?"}
  G -->|"yes"| H["Deploy to prod"]
  G -->|"no"| X["Stop + fix"]`,
  },
  'git-branching': {
    title: 'Trunk-based development',
    mermaid: `gitGraph
  commit id: "main"
  branch feature
  commit id: "work"
  commit id: "tests"
  checkout main
  merge feature id: "PR merged"
  commit id: "release"`,
  },
  'test-pyramid': {
    title: 'Test pyramid',
    mermaid: `flowchart TD
  E["E2E / UI tests: few, slow, realistic"] --> I["Integration / API tests: some"]
  I --> U["Unit tests: many, fast, cheap"]`,
  },
  iac: {
    title: 'Infrastructure as Code',
    mermaid: `flowchart LR
  A["Write Terraform"] --> B["terraform plan: show diff"]
  B --> C{"Review in PR"}
  C --> D["terraform apply"]
  D --> E["Cloud resources"]
  D --> F[("State file")]
  F --> B`,
  },
  'deploy-strategies': {
    title: 'Blue-green vs canary',
    mermaid: `flowchart LR
  U["Users"] --> R{"Router"}
  R -->|"100% today"| B["Blue: v1"]
  R -.->|"switch all at once"| G["Green: v2"]
  R -.->|"or 5% canary first"| C["Canary: v2"]`,
  },
  'auth-flow': {
    title: 'Login with a token (JWT)',
    mermaid: `sequenceDiagram
  participant B as "Browser"
  participant A as "Auth server"
  participant API as "API"
  B->>A: "Username + password"
  A-->>B: "Signed token JWT"
  B->>API: "Request + Authorization: Bearer token"
  Note over API: "Check signature and expiry"
  API-->>B: "Data"`,
  },
  'playwright-arch': {
    title: 'How Playwright drives a browser',
    mermaid: `flowchart LR
  T["Your test code"] --> P["Playwright library"]
  P -->|"WebSocket / CDP"| D["Browser process"]
  D --> C1["Context 1: own cookies"]
  D --> C2["Context 2: own cookies"]
  C1 --> PG1["Page"]
  C2 --> PG2["Page"]`,
  },
}
