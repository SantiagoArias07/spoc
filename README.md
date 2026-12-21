# SPOC + ARCO

A personal AI operating system, built to grow with me for years and to outlive any single AI vendor.

| | |
|---|---|
| **SPOC** · System for Personal Operations & Control | The interfaces: chat, voice, web console, glasses, home. Where I talk, supervise and approve. |
| **ARCO** · Autonomous Routine & Context Orchestrator | The engine: memory, tools, routines, policies and an audit log of everything it does. |

## Principles
- **Own the core, rent the edges.** Memory, tools and rules are mine. Models, assistants and devices are swappable adapters.
- **Open protocols.** Tools are exposed over MCP, memory is plain Markdown plus SQLite, and interfaces talk to ARCO over HTTP.
- **Human in the loop by risk tier.** Reads run freely; anything external or irreversible waits for my approval.
- **Private by design.** This repo holds code only. Personal data lives in a separate private vault.

## Status
Early development. See the [roadmap](docs/ROADMAP.md).

## Docs (in Spanish)
[Vision](docs/VISION.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Security](docs/SECURITY.md) · [Vault](docs/VAULT.md) · [Decisions](docs/adr/)

## Quickstart
Requires Node 24+ (see `.nvmrc`). This repo holds the engine and interfaces; your
personal data lives in a separate private vault. To try it out, point ARCO at the
fake vault under `arco/tests/fixtures/vault/`.

```bash
corepack enable pnpm        # one-time; pnpm ships with Node
pnpm install

cp -R arco/tests/fixtures/vault /tmp/spoc-vault
export ARCO_VAULT_PATH=/tmp/spoc-vault

pnpm arco doctor            # checks config, vault structure and data dir
pnpm test                   # vitest
pnpm lint                   # biome
pnpm typecheck              # tsc
```

See [AGENTS.md](AGENTS.md) for the full command list and conventions.

## License
[MIT](LICENSE)
