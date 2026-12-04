# RoadMath - Daily Math Challenges

RoadMath is a free educational web application designed to improve mathematical reasoning through daily challenges. The platform provides three questions every day, organized by difficulty, with detailed solutions and tools to track learning progress over time.

**Live Demo:** https://roadmath.vercel.app

## Contents

- [Key features](#key-features)
- [Technology stack](#technology-stack)
- [Quick start](#quick-start)
- [Architecture map](#architecture-map)
- [Repository layout](#repository-layout)
- [How a daily challenge works](#how-a-daily-challenge-works)
- [Editorial pipeline](#editorial-pipeline)
- [Question bank](#question-bank)
- [Testing and CI](#testing-and-ci)
- [Documentation](#documentation)
- [Screenshots](#screenshots)
- [Project status](#project-status)

## Key Features

- **Daily Challenges**: Three mathematical questions per day, divided into easy, medium, and hard difficulty levels.
- **Detailed Solutions**: Step-by-step explanations displayed only after an answer is submitted.
- **Interactive Whiteboard**: A digital scratchpad for calculations, drawings, and mathematical reasoning, shown as a side panel on wide screens and as a full-screen dialog on small screens.
- **Resolution Timer**: Optional time tracking for each question.
- **Performance Statistics**: Accuracy, study streaks, completed challenges, and performance by subject and difficulty.
- **Review Recommendations**: Subjects that need more practice, based on previous answers.
- **Progress History**: Learning history stored in the browser, with optional account synchronization.
- **Customizable Interface**: Light and dark themes with a responsive design.

## Technology Stack

| Area | Technologies |
|---|---|
| Interface | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, next-themes, lucide-react |
| Mathematics | KaTeX for formulas; tables and images rendered from validated content blocks |
| Server | Next.js Server Components, Server Actions and route handlers on Node.js 26 |
| Data | PostgreSQL 17 accessed with `pg` through restricted roles; Supabase in production |
| Accounts (optional) | Supabase Auth with Google sign-in, disabled by default |
| Tooling | npm, Docker Desktop, Supabase CLI, Node.js test runner, pgTAP, Playwright scripts, GitHub Actions |
| Deployment | Vercel |

## Quick Start

### Prerequisites

- Node.js 26.x and npm (see `engines` in [package.json](package.json))
- Git
- Docker Desktop, only when you need the local PostgreSQL database or the database test suites

### Run the interface

```bash
git clone https://github.com/Kuhora/RoadMath.git
cd RoadMath
npm ci
npm run dev
```

Open http://localhost:3000. Without a configured database the home page shows the "challenge unavailable" state, while the statistics, privacy, and theme screens still work.

### Connect the local database

1. Copy [.env.example](.env.example) to a private `.env.local` and fill it only with credentials created for your local roles. Never commit environment files or credentials.
2. Start the local PostgreSQL instance with `npm run db:start` (`npm run db:status` and `npm run db:stop` inspect and stop it). It is published only on `127.0.0.1:54322`.
3. Provision the roles and apply the migrations following the [local setup guide](docs/development/local-setup.md) and the [database guide](docs/development/database.md).
4. Run `npm run dev` again. The home page accepts `?difficulty=easy`, `?difficulty=medium`, or `?difficulty=hard`.

### Production build

```bash
npm run build
npm run start
```

## Architecture Map

```mermaid
mindmap
  root((RoadMath))
    Interface
      Next.js App Router routes
      Shell with header, footer and theme
      Daily challenge workspace
      Whiteboard scratchpad
      Statistics page
    Study
      Daily challenge in Sao Paulo time
      Server side grading
      Local answer history
      Optional account sync
    Data
      PostgreSQL schemas
      Restricted read and grading roles
      Daily calendar
      Content blocks in JSONB
    Editorial
      Mathematical taxonomy
      Provenance and permissions
      Mathematical review
      Ingestion CLI
      Calendar planning and publication
    Testing and operation
      Lint, unit tests and build
      pgTAP and disposable PostgreSQL
      Browser rehearsal scripts
      GitHub Actions CI
      Vercel and Supabase release
```

Text summary: the interface layer renders the routes and the challenge workspace; the study layer covers the daily challenge, grading, and progress; the data layer is a private PostgreSQL catalog exposed only through restricted functions; the editorial layer prepares, reviews, and publishes questions; testing and operation cover the automated checks and the release procedure.

## Repository Layout

```text
RoadMath/
├── .github/workflows/   CI workflow (lint, tests, build, type check)
├── docs/
│   ├── architecture/    Question bank model and contracts
│   ├── development/     Setup, database, calendar, ingestion, accounts, testing, release, privacy
│   ├── editorial/       Taxonomy, difficulty, provenance, review and deduplication policies
│   └── product/         Product specification and roadmap
├── public/              Static assets
├── scripts/
│   ├── account-integration/   Disposable Supabase Auth rehearsal
│   ├── calendar/              Editorial calendar CLI
│   ├── db-integration/        Disposable PostgreSQL test runner
│   ├── ingestion/             Question ingestion CLI and PDF extractor
│   └── *.mjs                  Browser rehearsal scripts and local database helper
├── src/
│   ├── app/             Routes: daily challenge, statistics, account, privacy, API and auth callback
│   ├── components/      Shared UI: content renderer, math rendering, application shell
│   ├── features/        Feature modules: daily-challenge, whiteboard, account
│   └── lib/database/    Server-only PostgreSQL configuration, pools and transactions
├── supabase/            Migrations, pgTAP tests and role provisioning scripts
└── tests/               Node.js unit tests and fixtures
```

Key entry points:

| File | Responsibility |
|---|---|
| [`src/app/layout.tsx`](src/app/layout.tsx) | Root layout, theme provider and application shell |
| [`src/app/(daily-challenge)/page.tsx`](<src/app/(daily-challenge)/page.tsx>) | Reads today's challenge on the server and renders the selected difficulty |
| [`src/features/daily-challenge/challenge-access.ts`](src/features/daily-challenge/challenge-access.ts) | Server access to the read and grading database functions |
| [`src/features/daily-challenge/confirm-answer.tsx`](src/features/daily-challenge/confirm-answer.tsx) | Server Action that grades an answer |
| [`src/features/daily-challenge/challenge-contracts.ts`](src/features/daily-challenge/challenge-contracts.ts) | Runtime validation of database payloads |
| [`src/components/content/content-renderer.tsx`](src/components/content/content-renderer.tsx) | Renders text, math, table and image blocks |
| [`src/features/whiteboard/whiteboard-canvas.tsx`](src/features/whiteboard/whiteboard-canvas.tsx) | Whiteboard drawing surface |
| [`src/lib/database/pools.ts`](src/lib/database/pools.ts) | Separate connection pools for reading and grading |

## How a Daily Challenge Works

```mermaid
flowchart LR
  Student([Student browser]) -->|opens the page| Page[Next.js server page]
  Page -->|"read_today()"| DB[(PostgreSQL)]
  DB -->|three published items, no answers| Page
  Page -->|questions and alternatives| Student
  Student -->|"item and chosen alternative"| Action[Grading Server Action]
  Action -->|"grade_item()"| DB
  DB -->|result and solution| Action
  Action -->|feedback and commented solution| Student
  Student -->|answers and timer| Local[(Browser storage)]
  Local -.->|optional sync| Account[Account progress API]
```

1. **Official date.** A new challenge becomes available every day according to the `America/Sao_Paulo` timezone. PostgreSQL decides the official date, so the browser clock never selects the challenge.
2. **Reading.** The page calls `challenge_access.read_today()` through a read-only role. It returns the three published items (easy, medium, hard) with statements and alternatives, never the correct answer or the solution.
3. **Answering.** The student selects an alternative and confirms. The Server Action sends the item and the alternative to `challenge_access.grade_item()` through a separate grading role.
4. **Grading.** The database validates the official date, the published state and the item, then returns whether the answer is correct together with the correct alternative and the commented solution. Answers are revealed only after submission.
5. **Progress.** Answers, timers and whiteboard drafts are stored in the browser and accumulate across days to feed the statistics page. When accounts are enabled, signed-in students can synchronize graded answers with their account.
6. **Day change.** The page revalidates periodically and when the tab returns to the foreground, so a previous day's challenge is not served as the current one.

## Editorial Pipeline

At a high level, questions move from preparation to publication in these steps:

1. **Preparation and review.** Each candidate gets provenance and permission records, a classification in the [mathematical taxonomy](docs/editorial/mathematical-taxonomy.md), a difficulty level, and a mathematical review of statement, alternatives, answer and solution.
2. **Ingestion.** The [ingestion CLI](docs/development/ingestion.md) validates reviewed packages and writes them as draft versions through a restricted role.
3. **Approval.** An editor approves versions with the editorial database operations; approved content becomes immutable and corrections require a new version.
4. **Calendar.** The [calendar CLI](docs/development/calendar.md) plans blocks of up to 100 days with one approved question per difficulty, avoiding equivalent questions within the repetition window, then reserves and publishes them.
5. **Withdrawal.** Withdrawing a version, source, supporting text or image makes dependent challenges unavailable while keeping the history.

The [question bank architecture](docs/architecture/question-bank.md) describes the data model, integrity rules and access contracts in detail.

## Question Bank

Snapshot recorded in the project documentation; the published catalog may differ:

- 300 approved questions, 100 per difficulty level
- 17 mathematical subjects and 123 subtopics (taxonomy v1.1)
- Calendar planned in blocks of up to 100 days

## Testing and CI

| Command | What it checks |
|---|---|
| `npm run lint` | ESLint |
| `npm test` | Unit tests with the Node.js test runner (`tests/`) |
| `npm run build` | Production build and type checking |
| `npm run test:db` | Migrations and pgTAP suites on a disposable PostgreSQL in Docker (`127.0.0.1:54323`) |
| `node scripts/daily-challenge-e2e.mjs`, `node scripts/whiteboard-e2e.mjs` | Browser flows with an existing Playwright installation |

The [CI workflow](.github/workflows/ci.yml) runs `npm ci`, lint, unit tests, build and the TypeScript check on Node.js 26.x for pushes and pull requests to `main`. See the [testing guide](docs/development/testing.md) for the database, browser and account rehearsals.

## Documentation

The detailed guides are written in Portuguese:

- [Local setup](docs/development/local-setup.md) · [PostgreSQL and migrations](docs/development/database.md) · [Testing](docs/development/testing.md)
- [Calendar operation](docs/development/calendar.md) · [Ingestion](docs/development/ingestion.md) · [Optional accounts](docs/development/accounts.md)
- [Release procedure](docs/development/release.md) · [Privacy inventory](docs/development/privacy.md)
- [Question bank architecture](docs/architecture/question-bank.md) · [Editorial guide](docs/editorial/README.md)
- [Product specification](docs/product/specification.md) · [Roadmap](docs/product/roadmap.md)

## Screenshots

Screenshots of an earlier version of the interface, taken before the current visual redesign:

<img width="1887" height="907" alt="Earlier version of the RoadMath interface, screenshot 1 of 2" src="https://github.com/user-attachments/assets/a6471a76-057c-417f-83cd-4c9057889e51" />

<img width="1891" height="893" alt="Earlier version of the RoadMath interface, screenshot 2 of 2" src="https://github.com/user-attachments/assets/224e03af-ec5f-46c2-aab3-a2b867f0d0d7" />

## Project Status

The project is deployed and available for public use.
