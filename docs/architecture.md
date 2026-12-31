# Architecture and engineering decisions

## Runtime and trust boundaries

```mermaid
flowchart TB
    subgraph Client["Browser"]
      Demo["Isolated demo"]
      Roles["Customer / employee / manager / public display"]
      Replay["Manager replay and feature extraction"]
      Lab["Prediction lab and planner worker"]
    end
    subgraph Edge["Cloudflare"]
      Worker["Worker: mode, origin, schema, routing"]
      Gate["ReleaseGate: lifetime allocation allowlist"]
      DO["Workspace Durable Object"]
      DB[("SQLite session, ticket, counter, operation, event state")]
    end
    Roles -->|HTTPS and role-scoped cookies| Worker
    Worker -->|Check pilot workspace| Gate
    Worker -->|Registered workspace| DO
    DO -->|Transactional state and history| DB
    DO -->|Scoped WebSocket snapshots| Roles
    DO -->|Manager-only revision-pinned events| Replay
    Replay --> Lab
    Replay --> Export["CSV / replay JSON"]
```

The public demo is browser-local and independent of live workspace state. No creation code is embedded in assets. Manager, staff and guest capabilities are scoped by workspace, role and session; the manager retains a private recovery code, staff redeem one-time invitations, and guests can recover admitted tickets. The Worker rejects unknown pilot IDs before dispatch, blocks non-HTTPS pilot APIs and cross-origin mutations, and enforces validation and shared rate limits. See [Phase 6A](phase6a.md) for caps, retention and exact security scope.

## Event flow and replay

```mermaid
sequenceDiagram
    participant G as Guest
    participant W as Worker
    participant D as Workspace DO
    participant S as SQLite
    participant E as Employee
    G->>W: Join service (guest session)
    W->>D: Validated scoped request
    D->>S: Persist ticket + event + operation
    D-->>G: Ticket and scoped realtime snapshot
    E->>W: Call/start/complete (employee session, operation key)
    W->>D: Authorized command
    D->>S: Transactional state + event revision
    D-->>G: Guest WebSocket update
    D-->>E: Employee WebSocket update
```

Revision-pinned event reads keep manager reports stable while subsequent writes continue. Browser and offline CLI share replay/validation logic. The queue policy is compatible FIFO; service counters may handle multiple services. Command keys prevent accidentally repeating a mutation after an ambiguous response. Reconnect uses backoff and visible polling fallback; terminal visits stop active updates.

## Research and deployment separation

```mermaid
flowchart LR
    SIM["Seeded Python discrete-event simulation"] --> SNAP["Synthetic event snapshots"]
    SNAP --> REPLAY["Shared JS replay / point-in-time features"]
    REPLAY --> SPLIT["Chronological/scenario train, validation, test"]
    SPLIT --> FIT["NumPy ridge / boosted trees"]
    FIT --> LOCK["Validation-locked model JSON"]
    SIM --> AUD["Separate seeded audit cohort"]
    AUD --> SCORE["Compare to registered baselines"]
    LOCK --> SCORE
    LOCK --> JS["Portable browser inference (manager only)"]
    SIM --> POL["Matched staffing policy experiments"]
    POL --> PLAN["Research benchmark view"]
```

The audit cohort is independently generated after selection is locked; audit labels never feed training. Business planner uses its own bounded JS discrete-event simulation in a module Web Worker, with editable assumptions and matched exogenous customers. Neither research policy changes live staffing automatically.

| Decision | Rationale / trade-off |
|---|---|
| SQLite DO per workspace | Stateful isolation and serializable queue operations near the Worker; provider-specific runtime and a bounded pilot |
| Browser replay and inference | Avoid additional paid backend/ML service; bounded history, browser memory and replay cost limit scale |
| WebSockets + polling | Realtime usability plus disconnect fallback; no universal notification delivery |
| Baseline-first promotion | Synthetic ETA candidate passes research gate, demand does not; both customer wait and actual staffing stay conservative |
| Immutable audit artifacts | Reproducible comparison without implying physical business efficacy |

[Event contract](data-pipeline.md) Â· [Benchmarks](benchmarks.md) Â· [Release safeguards](phase6a.md)
