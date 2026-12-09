<p><img src="docs/refonte-ui/logo/atlas-logo-signature.svg" alt="Atlas" width="320"></p>

# Atlas

*English · [Français](README.fr.md)*

A browser-based editor for architecture diagrams, network flows and timelines.

[![License AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE) [![CI](https://github.com/hi3ris/atlas-si/actions/workflows/validate.yml/badge.svg)](https://github.com/hi3ris/atlas-si/actions/workflows/validate.yml) [![MCP server](https://img.shields.io/badge/MCP-server-6b4fbb)](#connect-your-agent) [![Demo, no account](https://img.shields.io/badge/demo-no%20account-2ea44f)](https://atlas.dagban.tg/?demo) [![Stars](https://img.shields.io/github/stars/hi3ris/atlas-si?style=flat)](https://github.com/hi3ris/atlas-si/stargazers)

**[Try it online: atlas.dagban.tg](https://atlas.dagban.tg)** · **[Source code: github.com/hi3ris/atlas-si](https://github.com/hi3ris/atlas-si)** · Free software, AGPL-3.0

- **No account**: the [public demo](https://atlas.dagban.tg/?demo), read-only.
- **For your agent**: Atlas is an MCP server, see [Connect your agent](#connect-your-agent).
- **On your own server**: `docker compose up -d`, see [Self-hosting](#self-hosting-docker).
- **Contribute**: ideas, bugs and feedback in the [issues](https://github.com/hi3ris/atlas-si/issues), in English or French. If Atlas is useful to you, a star on GitHub helps others find it.

<p><img src="docs/images/atlas-demo.gif" alt="Atlas demo on a fictional project: flow view, component card, step-by-step simulation of an order, logical architecture, matrix, summary, then 3D icons and attack paths, the dark theme with the physical rack, and the English interface." width="960"></p>

## Gallery

Each image opens the matching view of the demo, no account needed.

| | |
|---|---|
| [![Flow view: components in layers, flows colored by category, firewalls between layers](docs/images/galerie-flux.png)](https://atlas.dagban.tg/?demo#demo) | [![Attack paths from the web server: six reachable cards, two hops at most](docs/images/galerie-attaque.png)](https://atlas.dagban.tg/?demo#demo?sel=WEB) |
| **Flows**: layers, firewalls, flow categories | **Attack paths**: what a compromised card can reach (the card's "Attack paths" button) |
| [![Physical rack in dark theme: equipment, ports, copper and fiber cables](docs/images/galerie-baie.png)](https://atlas.dagban.tg/?demo#demo/architecture/physique) | [![Summary in dark theme: key figures and bar charts](docs/images/galerie-synthese.png)](https://atlas.dagban.tg/?demo#demo/synthese) |
| **Physical rack**: equipment, ports, cables | **Summary**: figures and charts computed from the diagram |

The demo opens in French; switch to English from the account menu.

## Connect your agent

Atlas is an MCP server (OAuth 2.1, nothing to copy). In Claude Code:

```bash
claude mcp add --transport http atlas https://atlas.dagban.tg/mcp
```

In Claude, Cursor or another MCP client: add `https://atlas.dagban.tg/mcp` as a remote connector, then approve access on the site. Or just tell your agent:

> Read https://atlas.dagban.tg/llms.txt and connect to Atlas.

The agent reads, creates and edits diagrams; it can never delete anything. The full guide comes from the `lire_guide` tool.

> **Status: usable.** Atlas imports, displays, simulates, edits on screen, saves versions to a server, shares and exports. Merged real-time co-editing is not done: two people do not merge their changes.

The interface is available in English and French (account menu). The code, its comments and the documentation are in French.

**Documentation** (in French): the [user guide](docs/guide.md) (also on the site, account menu › Help), [deployment](docs/mise-en-ligne.md) and the [agents guide](docs/agents.md).

## Features

- **Flow view**: components arranged in layers, flows colored by category, filters, search, inspector.
- **Architecture view**: logical (cards per layer) and physical (servers and firewalls).
- **Flow matrix**: computed from the diagram's flows, exported as `.txt` and CSV.
- **Simulation**: step-by-step scenarios; with timestamped steps (UTC), the replay keeps the real gaps, compressed.
- **Share page**: a standalone page limited to one project's timeline, with its own password.
- **Flow matrix import** (`.xlsx` or `.csv`): "Import" turns it into a diagram, simulations, a matrix and architecture views. The file is read in the browser and the project stays there (localStorage): nothing is sent.
- **Open items**: in edit mode, add them, rephrase them, mark them closed or remove them. The diagram card lists open items, then closed ones.
- **Code repository import** (⋯ menu): pick a JavaScript, TypeScript, Python or Go folder. Each code folder becomes a card, each import a link; databases and third-party services are recognised from the imported packages.
- **Architecture before / after a PR**: `tools/atlas-avant-apres.mjs` compares the base branch and the PR, and comments on the PR with a diagram of the folders added, removed and the new dependency cycles. See [`docs/avant-apres.md`](docs/avant-apres.md) (in French).
- **Open formats** (⋯ menu): flows as CSV, draw.io drawing (cards in place), Mermaid flowchart, JSON data. draw.io and Mermaid exports can be imported back.
- **Everything in Excel** (⋯ menu): one workbook with flows, cards, matrix, simulations, equipment, cabling and open items. Sheets use the template's headers, so the workbook can be imported back.
- **Summary**: key figures and bar charts computed from the diagram (links by category and status, cards per layer, most connected cards, most used ports, busy ports per device).
- **Drawing import**: a draw.io file (`.drawio`, `.xml`) or a Mermaid flowchart (`.mmd`, or a ` ```mermaid ` block in a `.md`). Each connected shape becomes a card, each line a link, each group a layer. A line label that looks like a port (`443`, `TCP 5432`) goes into the port. Drawing positions are not kept.
- **Also imports** Docker Compose, Kubernetes, Nmap and Terraform.
- **Template**: download a sample workbook (flows, zones, equipment, cabling). Only the flows sheet is required.
- **Physical architecture**: typed equipment with a perspective icon (server, switch, firewall, router, storage, HSM), port count, port-to-port cables, rack view. An equipment card lists its cables, its free ports and everything running on it. Atlas refuses a cable when no port is free, and reports it on import.
- **Security analysis**: attack paths, blast radius, exposure score, MITRE ATT&CK layer, firewall rules ready to paste, drift against firewall rules and logs (FortiGate, OPNsense, pfSense).
- **Project JSON import and export.**
- **Editor**: everything happens on the diagram. Dragging a card moves it (edit mode opens by itself), dragging the arrow on its right edge to another card creates a link, dragging the dot of a line bends it, double-clicking empty space adds a component. "✎ Edit" also lets you add components, edit their card, create, reverse or delete links, with undo. Simulations (steps, UTC dates, highlighted links, chronological order), layers (name, color, height, add, remove) and the physical architecture (servers, firewalls and their rules, links, drag and drop) are edited there too. Work stays a draft in the tab until "Save": a new version on the server, or in the browser for a project imported without a server.
- **Exports**: PNG, SVG, PDF, PowerPoint, Excalidraw, standalone HTML page (one interactive file that works offline), animated simulation as SVG or GIF, print.

No dependencies, nothing loaded from a third party: fonts are in `fonts/`.

## Try it

Open `index.html` in a browser. The demo project (`projets/demo.js`) is fictional.

```bash
node tools/validate.mjs
```

This check must report 0 errors. The rules are in `lib/regles.js`, shared by the browser and CI.

## Importing a flow matrix

Atlas recognizes sheets by their headers, in any order. Headers are in French:

| Sheet | Expected columns | What Atlas does with it |
|---|---|---|
| Flux (required) | Source, Destination, Port; optional: Source (zone), Destination (zone), ID, Plan, Protocole, Application, Statut | one link per pair of zones, one simulation per plan, the matrix |
| Zones | Zone, Nom; optional: Site, Hôte, Contenu | one component per zone, one layer per site, one server per host (physical view) |
| Équipements | Équipement, Type; optional: Site, Ports, Description | the equipment icon and its port count |
| Câblage | Équipement A, Port A, Équipement B, Port B; optional: Usage | one port-to-port cable; without this sheet, physical links are inferred from flows |
| À vérifier | a "Flux" column citing IDs (`D04`, `A01–A03`) | the matching links become "to confirm" |

**Zoom.** With zone columns, the overview shows the zones. Clicking a zone's magnifier (or double-clicking the zone, or the inspector's "Zoom" button) opens it: its components, its internal flows and its exchanges with neighboring zones. The diagram name in the breadcrumb, or Escape, goes back; double-clicking a neighboring zone enters it directly. Each zoom has its own address (`#<project>~<zone>`).

Current limits: two zones carry only one line, even when several plans connect them. A flow whose source and destination have the same name, or with no destination, has no line; it stays in the matrix and the simulations.

A fictional sample workbook is in `tests/fixtures/matrice-exemple.xlsx`.

## Server: accounts, shared projects, public links

The `serveur/` folder holds the API (Node.js, Hono, PostgreSQL). When this server serves the page, the interface uses it: login screen, project list, imports saved to the project, "Share" (members and public links), version "History". Opened as a plain file or on static hosting, the page works as before, locally.

- **Accounts**: the first account becomes administrator. After that, only administrators create accounts, unless `ATLAS_INSCRIPTION` is `ouverte` (an administrator approves each request) or `libre` (a confirmed email address is enough). Requested accounts confirm their address by email. Forgotten passwords use a single-use link. Emails go out over SMTP; see [deployment](docs/mise-en-ligne.md). An administrator manages accounts but does not see projects they are not a member of.
- **Mandatory two-factor authentication**: on first login, each person links an authenticator app (QR code, 6-digit codes) and gets ten recovery codes. A password alone gives access to nothing.
- **Account validity and quotas**: an administrator can set an end date on an account, extend it, disable it, reset its second factor, and set its own quotas.
- **Assistant**: an on-site chat that acts with Atlas's tools (create a project, compose a diagram, make changes). Set up by an administrator; works with Anthropic (official SDK), OpenAI, xAI and any OpenAI-compatible service. Same limits as an agent.
- **Agents**: the "Agents" page creates access tokens (read-only or write, one project or all, time-limited, revocable) and gives a prompt to copy. An agent reads, creates and edits diagrams through the API, and can never delete. It can also have a diagram composed from a flow list, Mermaid or draw.io (`POST /api/diagrammes/composer`): the instance does the layout. The guide is served at `/agents.md`, only with a token or to a logged-in person; a Claude skill is provided in `agents/atlas/`. The instance is also an **MCP server** (`/mcp`): add it as a connector in Claude, and access is granted on the site through OAuth 2.1 (code + PKCE), with no token to copy. The same limits apply.
- **Projects**: each project has members, with a role: owner, editor or reader.
- **Diagrams**: several per project. Each save keeps a version; an old version can be restored without erasing history. If two people save at the same time, the second is warned and nothing is overwritten.
- **Public share links**: read-only, no account, for a project or a single diagram, with an optional end date and revocation.
- **Security**: hashed passwords (scrypt), `HttpOnly` cookie sessions, tokens stored as hashes, rate-limited logins, security headers and CSP, diagram content checked by `lib/regles.js`.

### Self-hosting (Docker)

```bash
cp .env.exemple .env
```

Set `POSTGRES_PASSWORD` in `.env`, then:

```bash
docker compose up -d
```

Open `http://localhost:8080` and create the first account.

### Deploying to Fly.io

`fly.toml` is ready; the database is external (Neon or any PostgreSQL). The walkthrough is in [`docs/mise-en-ligne.md`](docs/mise-en-ligne.md): database, app, first account, automatic deploy on each merge, importing existing projects.

### Development

```bash
npm install
```

```bash
DATABASE_URL=postgres://atlas:atlas@127.0.0.1:5432/atlas npm start
```

```bash
DATABASE_URL_TEST=postgres://atlas:atlas@127.0.0.1:5432/atlas_test npm test
```

The test database is wiped on every run: never put real data in it.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL database address (required) |
| `PORT` | listening port (8080 by default) |
| `ATLAS_ORIGINE` | public address of the site, for share links and request checks |
| `ATLAS_INSCRIPTION` | `fermee` (default), `ouverte` or `libre` |
| `ATLAS_DEPOT` | source code address shown on the site (`https://github.com/hi3ris/atlas-si` by default). A modified instance shows its own: the AGPL requires it |
| `ATLAS_COOKIE_SECURE` | `1` over HTTPS (default in production) |
| `ATLAS_MAX_PROJETS` | projects a non-admin account can create (10 by default) |
| `ATLAS_MAX_DIAGRAMMES` | diagrams per project, admins excepted (20 by default) |
| `ATLAS_QUOTA_MO` | storage per account, history included, in MB (20 by default) |
| `ATLAS_ASSISTANT_PAR_JOUR` | assistant messages per day per account, admins excepted (10 by default) |

## Layout

| Path | Purpose |
|---|---|
| `index.html` | engine: SVG rendering, inspector, simulation |
| `lib/regles.js` | validation rules and computed matrix |
| `lib/xlsx.js` | reads and writes `.xlsx`, reads `.csv`, no dependency |
| `lib/export.js` | full export of a diagram as workbook sheets; reads open items |
| `lib/diagrammes.js` | reads draw.io drawings and Mermaid flowcharts, no dependency |
| `tools/atlas-avant-apres.mjs` | architecture before / after a PR |
| `lib/import.js` | turns a flow matrix into a project; holds the template |
| `lib/assets.js` | isometric equipment icons (SVG) |
| `lib/editeur.js` | diagram editor: draft, undo, inspector forms |
| `lib/client.js` | server link: login, projects, sharing, history |
| `projets/<slug>.js` | project data; `projets/_types.d.ts` describes the fields |
| `tools/validate.mjs` | data validation |
| `tools/contraste.mjs` | text color contrast check, light and dark |
| `assets/` | favicon and app icons |
| `docs/refonte-ui/` | interface redesign reference: decisions, mockups, logo |
| `tools/partage.mjs` | generates `partage/<slug>/index.html` |
| `tests/smoke.mjs` | end-to-end test (Playwright) |
| `tests/import.test.mjs` | import test |
| `tests/serveur.e2e.mjs` | end-to-end test with the server and a database |
| `serveur/` | API: `app.mjs` (routes), `bd.mjs` and `migrations/` (database), `securite.mjs`, `tests/` |
| `Dockerfile`, `docker-compose.yml`, `fly.toml` | deployment |
| `netlify/edge-functions/auth.js` | basic HTTP authentication for a Netlify deployment |

## Roadmap

Done: matrix, draw.io, Mermaid, Docker Compose, Kubernetes, Nmap, Terraform and code repository imports; server, accounts and versions; on-diagram editor; physical rack view; MCP connector; assistant; security analysis; drift against logs and firewalls; Excel, PowerPoint, Excalidraw and PDF exports; English interface.

Still to do:
- merged real-time co-editing (two people on the same diagram);
- several links between the same two cards.

Ideas are welcome in the issues.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) (in French): setup, tests, code rules. Report vulnerabilities privately: [SECURITY.md](SECURITY.md). The project follows a [code of conduct](CODE_OF_CONDUCT.md).

## Star history

[![Star history](https://api.star-history.com/svg?repos=hi3ris/atlas-si&type=Date)](https://star-history.com/#hi3ris/atlas-si&Date)

## License

[AGPL-3.0](LICENSE). If you host a modified version, you must publish your changes.
Fonts in `fonts/` are under the SIL OFL 1.1 license (see `fonts/OFL-*.txt`).
