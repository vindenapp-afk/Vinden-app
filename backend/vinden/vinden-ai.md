
_For: Tech / Product Engineering Team · v1.1 · July 2026_

> Added Section 17 (Work Section — Social & Engagement Layer) based on the Work Section spec PDF. Covers: Vouch system (replaces Like), recommendation engine, creator analytics dashboard, "Missing Piece" collaboration tags, and community sharing layer. All new content is additive — no existing sections removed.
>
> S0302
>
>
> **Sick of running LinkedIn ads that look good but convert nothing? Watch this.**
>
>
> **Anna**
>
>
> **Tsymbalist**
>
>
> **Revenue Matters**
>
>
> @revenuematters
>
>
> Head of ABM at Influ2
>
>

---


## 1. What We're Building


Vinden is a hiring platform built on a simple inversion: instead of asking candidates _"What skills do you claim?"_, we ask _"Show us what you've actually built."_


The AI's job is to:

1. **Verify** every piece of work a user uploads is genuinely theirs and authentic
2. **Score** the quality and efficiency of that work
3. **Match** scored, verified candidates to job posts from HR/founders
> The whole platform stands on one thesis: **Proof of Work > Proof of Resume.** Every AI subsystem either contributes to verifying work or matching verified work to opportunity.

---


## 2. End-to-End Flow


```javascript
SEEKER SIDE                              HR / FOUNDER SIDE
─────────────                            ─────────────────
1. Signs up → conversational             1. Posts job in natural language
   onboarding                            2. AI extracts: skills, tools,
2. Adds work to "Work Section"              complexity, domain, industry
   (GitHub, Figma, deck, Notion,         3. AI builds Job Intelligence
   PDF, Loom, website, etc.)                Profile
3. AI Foundation Layer understands       4. AI runs match against all
   the project (what, how, why)             verified Candidate Intelligence
4. Proof of Work Engine runs                Profiles
   12-step verification                  5. Returns ranked candidates with
5. AI generates:                            explainable match scores
   - Verification Score (trust)             (Match %, strong signals, gaps)
   - Work Score (quality/efficiency)
   - Extracted skills, tools, domains
6. Profile updated → ready for matching
```


The seeker gets a personal **Knowledge Graph** that grows with every verified piece of work. HR gets **evidence-based candidate matches**, not keyword soup.


---


## 3. System Architecture


The platform has **three AI engines** sitting on one **Foundation Layer**.


```javascript
┌──────────────────────────────────────┐
              │          Vinden AI Platform          │
              └──────────────────────────────────────┘
                              │
   ┌──────────────────────────┼──────────────────────────┐
   ▼                          ▼                          ▼
┌─────────────┐        ┌────────────┐           ┌──────────────┐
│ AI          │        │ Proof of   │           │ AI Job       │
│ Foundation  │ ─────► │ Work Verif │ ────────► │ Matching     │
│ Layer       │        │ Engine     │           │ Engine       │
└─────────────┘        └────────────┘           └──────────────┘
                              │
                              ▼
                       ┌────────────┐
                       │ Work Score │
                       │ Engine     │
                       └────────────┘
```

- **AI Foundation Layer** — Knowledge Graph + Project Understanding + Skill Extraction. The brain underneath everything else.
- **Proof of Work Verification Engine** — 12-step pipeline that verifies authenticity.
- **Work Score Engine** — scores the quality of verified work (separate from "is it real?").
- **AI Job Matching Engine** — matches scored, verified profiles to job posts.

---


## 4. AI Foundation Layer


### 4.1 Knowledge Graph


**Purpose:** Connect every entity on Vinden — users, projects, skills, technologies, jobs, communities — into a relationship graph.


**Why:** A traditional DB stores "User A has skill React." A graph stores "User A built Project P, which uses React, which is verified by GitHub repo R, which was reviewed by mentor M." That's exponentially more useful for matching.


**Tech stack recommendation:**

- **Graph DB:** Neo4j (managed via AuraDB) or Amazon Neptune
- **Why not relational:** Multi-hop queries (`Find me users who built React projects in fintech who are connected to senior devs`) are 10–100× faster in a graph DB
- **Alternative for MVP:** Postgres with `pg_trgm` + recursive CTEs (gets you 80% there with no new infra). Migrate to Neo4j in Phase 2.

**Core entities:**


| Entity             | Properties                                                          |
| ------------------ | ------------------------------------------------------------------- |
| User               | user_id, name, role_intent (seeker/HR/founder), verification_status |
| Project            | project_id, title, category, complexity, status                     |
| Skill              | skill_name, canonical_id, category (programming/design/etc.)        |
| Technology         | tech_name, canonical_id                                             |
| Job                | job_id, company_id, requirements_extracted                          |
| Company            | company_id, name, industry, size                                    |
| VerificationSignal | signal_id, project_id, type, value, confidence                      |
| WorkScore          | score_id, project_id, score_value, components_json                  |


**Core relationships:**


```javascript
(User)-[:BUILT]->(Project)
(User)-[:HAS_SKILL {verified: bool, confidence: float}]->(Skill)
(Project)-[:USES]->(Technology)
(Project)-[:VERIFIED_BY]->(VerificationSignal)
(Project)-[:DEMONSTRATES]->(Skill)
(Job)-[:REQUIRES]->(Skill)
(Job)-[:POSTED_BY]->(Company)
(User)-[:PEER_REVIEWED]->(Project)
```


Every project upload triggers an update to the graph. Every job post does too.


### 4.2 Project Understanding Engine


**Purpose:** Before verifying anything, AI needs to understand what the project actually IS.


**Input:** Any upload — GitHub URL, Figma file, Loom video, PDF, deck, Notion link, website URL, etc.


**Output:** Structured project metadata:


```json
{
  "category": "Software Project | UI/UX Design | Research | Consulting | ...",
  "industry": "SaaS / Fintech / Education / ...",
  "tech_used": ["React", "Node.js", "PostgreSQL"],
  "deliverables": ["dashboard", "API", "docs"],
  "scale": "small | medium | large",
  "complexity": "basic | intermediate | advanced",
  "team_size_estimate": 3,
  "candidate_role": "Lead Frontend Developer",
  "purpose": "Customer analytics SaaS dashboard"
}
```


**How to build it:**

1. **Source ingestion adapters** — one adapter per source type (`GitHubAdapter` parses repo + readme + commits; `FigmaAdapter` pulls file structure via Figma API; `PDFAdapter` runs OCR + extraction)
2. **LLM-based extraction** — pass adapter output + a system prompt to a frontier LLM with structured output schema → returns the JSON above
3. **Cache** the structured metadata against the project_id; re-run only when content changes

**LLM choice:** Claude Sonnet 4.6 for the structured extraction (strong at JSON-mode + reasoning). For high-volume cheap path, GPT-4o-mini.


### 4.3 Skill Extraction Engine


**Purpose:** Automatically pull demonstrated skills from verified work, instead of relying on user-declared skills.


**Input:** Project Understanding output + raw source content


**Output:** List of skills with confidence + evidence pointer:


```json
[
  {
    "skill": "React",
    "category": "frontend_framework",
    "confidence": 0.95,
    "evidence": "GitHub repo `myapp/package.json` declares react@18.2.0; 47 .jsx files",
    "skill_level_estimate": "advanced"
  },
  {
    "skill": "User Research",
    "category": "ux_method",
    "confidence": 0.72,
    "evidence": "Figma file contains 12 user interview notes + affinity map",
    "skill_level_estimate": "intermediate"
  }
]
```


**Tech approach:**

- **For code:** Static analysis on the repo (parse package.json, requirements.txt, imports, file extensions) → strong signal
- **For design:** Figma API → component types, plugins used, version history
- **For documents:** LLM-based extraction with a curated skill ontology as system context
- **Canonicalization:** Map all extracted skills to a canonical taxonomy (e.g., "ReactJS" / "React.js" / "react" → all → `react`). Start with O*NET + manually curated overrides.

---


## 5. Proof of Work Verification Engine


The 12-step pipeline. Each step has an input, processing logic, output, and a confidence contribution.


### Pipeline overview


```javascript
1.  Project Classification   →  what kind of work is this?
2.  Source Verification      →  is the source authentic?
3.  Process Verification     →  is there evidence of process?
4.  Timeline Verification    →  does the timeline look natural?
5.  Ownership Verification   →  did the candidate actually build it?
6.  External Verification    →  does it exist publicly?
7.  Domain-Specific Verif.   →  domain-appropriate checks
8.  AI Contribution Estimate →  what % did candidate contribute?
9.  AI Complexity Analysis   →  how complex is this work?
10. Duplicate & Fraud Detect →  submitted by multiple people?
11. AI Project Discussion    →  can candidate explain their work?
12. AI Verification Report   →  final report + verification confidence
```


### Per-step technical implementation


**Step 1: Project Classification**

- Input: Project Understanding output
- Logic: Simple classifier (LLM with few-shot examples works; or fine-tuned BERT on labelled examples once you have data)
- Output: One of ~12 categories (Software Project, UI/UX Design, Research Report, Consulting, Marketing Campaign, Video Editing, Writing, Product Management, Financial Analysis, Data Science, Case Competition, Other)
- Stored as: `project.category`

**Step 2: Source Verification**

- Input: Source URL/file
- Logic:
    - For GitHub: verify the user OWNS the repo (OAuth) → strong signal
    - For Figma: verify access via OAuth → strong signal
    - For files (PDFs, decks): check file metadata for author info
    - For websites: check WHOIS / GitHub Pages owner
- Output: `source_verified: bool`, `source_confidence: 0–1`, `source_method: "oauth" | "metadata" | "manual"`
- Recommended: build a `source_adapters` library — one adapter per source type (`GitHubAdapter`, `FigmaAdapter`, `LoomAdapter`, etc.)

**Step 3: Process Verification**

- Input: Source + any uploaded supporting artifacts (drafts, wireframes, notes, screenshots)
- Logic: AI checks for evidence of iteration. For GitHub: commit count, commit message diversity. For Figma: version history, # of revisions. For PDFs: file revision history (if available).
- Output: `process_signals: { iterations: int, drafts_present: bool, supporting_docs_count: int }`, `process_confidence: 0–1`
- Implementation: rule-based scoring on top of source-specific signals

**Step 4: Timeline Verification**

- Input: Source metadata + uploaded process evidence
- Logic: Reconstruct chronology. For GitHub: commit dates. For Figma: version history dates. For docs: revision dates. Check if the progression looks natural (e.g., "all 200 commits in one hour" is suspicious).
- Output: `timeline_natural: bool`, `timeline_confidence: 0–1`, `red_flags: [...]`
- Implementation: heuristics + LLM judgment on the reconstructed timeline

**Step 5: Ownership Verification**

- Input: All available signals
- Logic: Combine multiple ownership signals (repo owner = candidate, document author = candidate, peer confirmations exist, email domain matches)
- Output: `ownership_confidence: 0–1`
- Implementation: weighted sum of binary signals — never relies on a single source

**Step 6: External Verification**

- Input: Project metadata (name, deliverable type)
- Logic: Search public sources to confirm the project actually exists (Product Hunt, App Store, Play Store, Behance, Dribbble, GitHub, deployed website)
- Output: `external_signals: [...]`, `external_confidence: 0–1`
- Implementation: API integrations + web scraping (where allowed)

**Step 7: Domain-Specific Verification**

- Input: project.category + source
- Logic: Apply domain-specific checks
    - **For code:** git history quality, README quality, PRs, deployment records
    - **For UI/UX:** Figma version history, component structure, design iterations
    - **For writing:** draft history, citations, grammar consistency
    - **For consulting/research:** problem definition, research sources, framework selection, data analysis quality
- Output: `domain_score: 0–1`
- Implementation: pluggable verifiers per category — `SoftwareVerifier`, `DesignVerifier`, `WritingVerifier`, etc.

**Step 8: AI Contribution Estimation**

- Input: Git history, document authorship, peer confirmations
- Logic: Estimate the candidate's % contribution. Combine commit count, lines added, document edit history, peer endorsements.
- Output: `contribution_estimate: { primary_role: string, percentage: 0–100 }`
- Implementation: rule-based (for code, % commits attributable to user) + LLM judgment for ambiguous cases

**Step 9: AI Complexity Analysis**

- Input: Project metadata + source content
- Logic: LLM evaluates complexity based on: project size, # features, integrations, team size, deployment environment, development duration, real-world usage, system architecture.
- Output: `complexity: "basic" | "intermediate" | "advanced"`
- Implementation: LLM with structured rubric in system prompt

**Step 10: Duplicate & Fraud Detection**

- Input: New project + entire project corpus
- Logic: Embedding-based similarity search across all existing projects. If >0.92 similarity → flag.
- Output: `duplicates_found: [project_id]`, `fraud_flags: [...]`
- Implementation: pgvector or Pinecone — store embeddings (Voyage AI / OpenAI `text-embedding-3-large`) of project descriptions + code structure

**Step 11: AI Project Discussion**

- Input: Candidate-AI chat about their project
- Logic: AI asks 3–5 contextual questions ("Why did you choose this stack? What was the hardest bug? Which part did you personally build?"). LLM evaluates how specific vs. vague the answers are.
- Output: `discussion_quality: 0–1`, `transcript_id`
- Implementation: chat interface backed by LLM + transcript saved for human review on edge cases

**Step 12: AI Verification Report**

- Input: All previous step outputs
- Logic: Aggregate confidence scores into a single weighted Verification Confidence (0–100%)
- Output: structured report (see below)
- Implementation: weighted sum with weights tuned over time via feedback loop

**Verification Report structure:**


```json
{
  "project_id": "...",
  "verification_confidence": 92,
  "strong_signals": [
    "Repository owned by candidate",
    "Timeline consistent",
    "External project found (deployed at app.example.com)"
  ],
  "weak_signals": ["No peer confirmation"],
  "concerns": [],
  "extracted_skills": ["React", "Node.js", "Docker", "AWS"],
  "estimated_contribution": { "role": "Lead Frontend Developer", "percentage": 85 },
  "complexity": "advanced",
  "generated_at": "2026-06-29T..."
}
```


This is what HR sees — not just a green checkmark, but the **why**.


---


## 6. Work Score Engine

> This is the new, explicit piece: a score for the **quality and efficiency** of the work itself, separate from verification.

Verification answers "did they really do this?" The Work Score answers "**how good was the work?**"


### Score Components (each 0–100)


| Component         | Weight | What it measures                                                 |
| ----------------- | ------ | ---------------------------------------------------------------- |
| **Complexity**    | 20%    | How hard was this work? (from Step 9)                            |
| **Craftsmanship** | 25%    | Code quality / design quality / writing quality (domain rubrics) |
| **Completeness**  | 15%    | Did they finish it? Deployed / shipped / published?              |
| **Impact**        | 15%    | External signals — stars, downloads, awards, citations, traffic  |
| **Process**       | 15%    | Evidence of iteration, drafts, learning from feedback            |
| **Originality**   | 10%    | Anti-plagiarism / not derivative of well-known tutorials         |


### How to calculate (technical approach)

1. **Per-component scoring** — each component computed by a dedicated scorer module
2. **LLM-based assessment** — for craftsmanship in code, run an LLM with the repo content and a quality rubric (clean architecture, naming, comments, tests, error handling). For design, run an LLM with the Figma file analysis (visual hierarchy, consistency, accessibility, responsiveness).
3. **Rule-based + ML hybrid** — completeness and impact use deterministic rules. Craftsmanship and originality use LLMs.
4. **Normalize** — each component scored 0–100, then weighted sum.

### Storage & updates

- Store `WorkScore` linked to `Project` and `User`
- **Recompute when:** (a) new verification signals arrive, (b) external signals change (e.g., GitHub stars grow), (c) the scoring rubric is updated
- Rubric version is stored with each score so historical scores remain comparable

### Example user-facing display


```javascript
Project: AI Resume Analyzer
Work Score: 87/100  ★★★★★

Craftsmanship: 92  (clean architecture, well-tested)
Complexity:    85  (multi-service, deployed on AWS)
Completeness:  90  (live, 1.2K monthly users)
Impact:        78  (3 GitHub stars per week)
Process:       88  (47 commits over 6 weeks)
Originality:   80  (no obvious template; some patterns from popular tutorials)
```


The Work Score is one of the most important inputs to job matching.


---


## 7. AI Job Matching Engine


### Pipeline


```javascript
HR posts job (natural language)
        ↓
AI extracts requirements
        ↓
Build Job Intelligence Profile
        ↓
Compare against all Candidate Intelligence Profiles
        ↓
Rank with explainable scoring
        ↓
Return top N matches + reasoning
```


### Job Intelligence Profile


From a free-text job description, extract:


```json
{
  "required_skills": ["React", "TypeScript", "Tailwind"],
  "preferred_skills": ["Next.js", "Vercel"],
  "required_technologies": [...],
  "project_type": "SaaS dashboard",
  "industry": "B2B SaaS",
  "complexity_level": "intermediate-to-advanced",
  "preferred_experience_years": "3-5",
  "expected_deliverables": [...],
  "location_remote_fit": "remote / hybrid Bangalore"
}
```


Implementation: same Project Understanding Engine, repurposed with a "job-mode" system prompt.


### Candidate Intelligence Profile


Every candidate's profile (auto-built from verified work):


```json
{
  "user_id": "...",
  "verified_projects": [...],
  "verified_skills": ["React", "Node.js", ...],
  "skill_confidence_map": { "React": 0.95, ... },
  "technologies_used": [...],
  "domains": ["SaaS", "Fintech"],
  "average_complexity": "intermediate",
  "average_work_score": 84,
  "highest_work_score": 92,
  "verification_confidence_avg": 89,
  "growth_trend": "increasing",
  "active_in_communities": [...]
}
```


### Matching Algorithm


**Hybrid: semantic + structured + reranking**

1. **Candidate filter (recall)** — vector similarity between Job Profile (embedded) and Candidate Profiles (embedded) → top 200
2. **Structured scoring (precision)** — for each of the 200, compute weighted match:
    - Skill match: **30%**
    - Project similarity (built something similar): **25%**
    - Technology overlap: **15%**
    - Complexity alignment: **10%**
    - Verification confidence: **10%**
    - Recent activity: **10%**
3. **LLM rerank** — top 50 go through an LLM that reads the job + candidate profile and re-ranks based on holistic fit
4. **Return top 10** with explainable reasoning

### Explainable Output


```json
{
  "candidate_id": "...",
  "match_score": 94,
  "reasons": [
    "Built 3 similar SaaS dashboards (verified)",
    "Strong React experience (verification confidence 95%)",
    "Verified deployment on AWS",
    "Complexity of past work matches role",
    "Active in Frontend India community"
  ],
  "gaps": ["No GraphQL experience visible in verified work"],
  "verification_confidence_avg": 91,
  "average_work_score": 86
}
```


HR never sees just a number — they see **why**.


---


## 8. Recommended Tech Stack


| Layer                 | Choice                                                                   | Why                                                                            |
| --------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| **Backend API**       | FastAPI (Python) or Node.js + Express                                    | Python is better for AI tooling; Node for frontend team continuity             |
| **DB (relational)**   | PostgreSQL 16 + pgvector                                                 | Single DB for both structured data and vectors; cuts ops complexity for MVP    |
| **DB (graph)**        | Neo4j AuraDB _(Phase 2)_                                                 | Knowledge Graph queries become much faster; defer to Phase 2 if Postgres works |
| **Vector embeddings** | OpenAI `text-embedding-3-large` or Voyage `voyage-3`                     | Voyage is currently best per-$ for code/docs                                   |
| **LLMs**              | Claude Sonnet 4.6 (analysis), GPT-5 (general), GPT-4o-mini (high-volume) | Mix: quality for verification, cheap for classification                        |
| **Search**            | Postgres + pgvector for MVP; Elasticsearch for scale                     | Defer ES until you need full-text + faceted search at >100K projects           |
| **Async jobs**        | Celery + Redis (Python) or BullMQ (Node)                                 | Verification is async; many steps take 10–60 seconds                           |
| **Object storage**    | AWS S3 / Cloudflare R2                                                   | User uploads, screenshots, source files                                        |
| **Auth + OAuth**      | Clerk or Auth0                                                           | Critical: OAuth-based source verification (GitHub, Figma, Google)              |
| **Hosting**           | AWS (EKS or ECS) or Railway/[Fly.io](http://fly.io/) for MVP             | Railway for fast iteration; AWS when scale matters                             |
| **Frontend**          | Next.js 15 + React + Tailwind + shadcn                                   | Standard 2026 stack                                                            |
| **Mobile**            | React Native or Expo                                                     | If mobile is on the roadmap                                                    |
| **Monitoring**        | Sentry + PostHog + OpenTelemetry                                         | Errors + product analytics + traces                                            |
| **Feature flags**     | GrowthBook (open source)                                                 | Phased rollout of AI features                                                  |


### LLM cost notes

- Per project verification (12 steps, mixed models): roughly **$0.10–$0.40 per project**
- Per job match (1 job, 200 candidates): roughly **$0.05–$0.15**
- Plan for 10K projects/mo and 2K jobs/mo at MVP → ~**$1.5–$5K/mo** in LLM costs

### Vendor flexibility


Build an `LLMProvider` interface so you can swap between OpenAI / Anthropic / open models without rewriting downstream code. This is non-negotiable for cost management.


---


## 9. Core Data Models


### Database schema (PostgreSQL + pgvector)


```sql
-- Users
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  role_intent TEXT, -- 'seeker' | 'hr' | 'founder' | 'all'
  onboarding_complete BOOL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- OAuth connections (for source verification)
CREATE TABLE user_connections (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  provider TEXT, -- 'github' | 'figma' | 'google' | 'linkedin'
  provider_user_id TEXT,
  access_token TEXT, -- encrypted at rest
  refresh_token TEXT,
  scopes TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Projects (work items)
CREATE TABLE projects (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  title TEXT,
  description TEXT,
  source_type TEXT, -- 'github' | 'figma' | 'pdf' | 'url' | ...
  source_url TEXT,
  category TEXT,
  industry TEXT,
  complexity TEXT,
  candidate_role TEXT,
  contribution_pct INT,
  status TEXT, -- 'uploaded' | 'analyzing' | 'verified' | 'flagged' | 'rejected'
  embedding vector(1536),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  verified_at TIMESTAMPTZ
);

-- Skills (canonical taxonomy)
CREATE TABLE skills (
  id UUID PRIMARY KEY,
  name TEXT UNIQUE,
  category TEXT,
  aliases TEXT[],
  embedding vector(1536)
);

-- Project ↔ Skill (skills demonstrated by a project)
CREATE TABLE project_skills (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  skill_id UUID REFERENCES skills(id),
  confidence FLOAT,
  evidence TEXT,
  skill_level TEXT,
  UNIQUE(project_id, skill_id)
);

-- Verification report (one per project)
CREATE TABLE verification_reports (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id) UNIQUE,
  verification_confidence INT, -- 0..100
  strong_signals JSONB,
  weak_signals JSONB,
  concerns JSONB,
  step_outputs JSONB, -- raw outputs from each of the 12 steps
  report_version TEXT,
  generated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Work Score
CREATE TABLE work_scores (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id) UNIQUE,
  score INT, -- 0..100
  components JSONB, -- per-component scores
  rubric_version TEXT,
  computed_at TIMESTAMPTZ DEFAULT NOW()
);

-- Jobs
CREATE TABLE jobs (
  id UUID PRIMARY KEY,
  company_id UUID,
  posted_by UUID REFERENCES users(id),
  raw_description TEXT,
  job_intelligence JSONB, -- extracted profile
  embedding vector(1536),
  status TEXT, -- 'active' | 'paused' | 'filled'
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Matches (cached for performance)
CREATE TABLE matches (
  id UUID PRIMARY KEY,
  job_id UUID REFERENCES jobs(id),
  user_id UUID REFERENCES users(id),
  match_score INT,
  reasons JSONB,
  gaps JSONB,
  status TEXT, -- 'suggested' | 'shortlisted' | 'rejected' | 'hired'
  generated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(job_id, user_id)
);

-- Peer endorsements
CREATE TABLE endorsements (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  endorser_user_id UUID REFERENCES users(id),
  endorser_role TEXT, -- 'teammate' | 'manager' | 'client' | 'professor'
  endorsement_text TEXT,
  verified BOOL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- AI project discussions (Step 11)
CREATE TABLE project_discussions (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  user_id UUID REFERENCES users(id),
  transcript JSONB,
  ai_assessment JSONB,
  completed_at TIMESTAMPTZ
);

-- Vector indexes
CREATE INDEX projects_embedding_idx
  ON projects USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX jobs_embedding_idx
  ON jobs USING ivfflat (embedding vector_cosine_ops);
```


---


## 10. API Endpoints (REST sketch)


```javascript
POST   /api/projects                          create project from source
GET    /api/projects/{id}                     get project + verification + work score
POST   /api/projects/{id}/start-verification  trigger 12-step pipeline (async)
GET    /api/projects/{id}/verification-status poll status

POST   /api/projects/{id}/discussion          start AI Q&A discussion
POST   /api/projects/{id}/discussion/answer   submit answer

POST   /api/endorsements                      peer endorses a project
POST   /api/endorsements/{id}/verify          endorser confirms via email link

POST   /api/jobs                              create job (HR/founder)
GET    /api/jobs/{id}/matches                 get ranked candidate list
POST   /api/matches/{id}/shortlist            HR shortlists a candidate
POST   /api/matches/{id}/reject               HR rejects (with reason)

GET    /api/users/{id}/profile                full intelligence profile
GET    /api/users/{id}/projects               all verified projects
GET    /api/users/{id}/skill-map              verified skills with evidence
```


All write endpoints publish events to an event bus (Kafka / Redis Streams / SQS) for async processing.


---


## 11. ML / AI Pipeline Details


### Async verification pipeline


When a project is uploaded:


```javascript
[POST /projects]
   → DB insert with status='uploaded'
   → Publish event: project.uploaded
   → Return 201

Background worker picks up project.uploaded:
   → Step 1: classify             (LLM,        ~2s)
   → Step 2: source verify        (OAuth,      ~5s)
   → Step 3: process verify       (rules+LLM,  ~10s)
   → Step 4: timeline verify      (rules+LLM,  ~10s)
   → Step 5: ownership verify     (rules,      ~3s)
   → Step 6: external verify      (APIs,       ~15s)
   → Step 7: domain-specific      (LLM+rules,  ~20s)
   → Step 8: contribution         (rules+LLM,  ~10s)
   → Step 9: complexity           (LLM,        ~5s)
   → Step 10: fraud detect        (embeddings, ~3s)
   → Step 11: schedule discussion (user-driven)
   → Step 12: generate report + compute Work Score
   → DB update: status='verified', save report + score
   → Publish event: project.verified

Total: ~80–120s per project (parallelizable to ~30s with workers)
```


### Embeddings strategy

- Embed every project at upload (description + structural summary)
- Embed every job at post
- Embed skill taxonomy entries (one-time)
- Use vector cosine similarity for: duplicate detection, candidate-job semantic match, skill canonicalization

### Continuous learning loop

- After every hire decision, log: `(job_id, candidate_id, hired: bool, hr_feedback)`
- Periodically retrain or fine-tune the reranker using this labelled data
- Track `match_score → hire_rate` correlation. If it degrades, alert.

---


## 12. Implementation Phases


### Phase 1 — MVP (8–10 weeks)


**Goal:** Single user uploads one project; AI verifies basics; HR can post a job and see ranked candidates.

- Auth + OAuth (GitHub + Google)
- Postgres + pgvector schema
- Source ingestion for **GitHub only**
- Project Understanding Engine (Claude Sonnet 4.6)
- Verification Steps **1, 2, 5, 9, 12** (classification, source, ownership, complexity, report)
- Work Score (Complexity + Completeness only)
- Job posting + AI requirement extraction
- Matching: vector similarity → top 10
- Simple UI: upload, score display, job → matches

**Cut from MVP:** Full 12-step pipeline, knowledge graph, AI discussion, peer endorsements, multi-source.


### Phase 2 — Trust Layer (6–8 weeks)

- Add Verification Steps **3, 4, 6, 7, 8** (process, timeline, external, domain, contribution)
- Add Figma + PDF + Loom adapters
- Peer endorsements with email verification
- Full Work Score (all 6 components)
- Knowledge Graph (Neo4j) — migrate from Postgres relationships
- HR dashboard: explainable matches with reasoning

### Phase 3 — Intelligence Layer (8–10 weeks)

- AI Project Discussion (Step 11)
- Duplicate/fraud detection (Step 10) at scale
- LLM reranker for matching
- Continuous learning feedback loop
- Candidate intent + goal tracking
- Auto-tagging, profile optimizer

### Phase 4 — Platform Features (ongoing)

- Community / event integration
- Mentor matching
- Co-founder matching
- Talent pipeline for startups
- HR Chat Interface
- Hiring Insights

---


## 13. Privacy, Bias, Edge Cases


### Privacy

- All OAuth tokens encrypted at rest (KMS-backed)
- Behavioral data per user, never shared cross-user
- Right-to-delete: when a user deletes their account, cascade-delete projects, scores, embeddings
- GDPR-compliant data export endpoint

### Bias mitigation

- **Demographic blindness:** AI matching engine NEVER sees gender, photo, name (use anonymized candidate IDs in the matching pipeline)
- **Skill canonicalization:** ensure "React Native" and "ReactNative" don't accidentally rank differently
- **Domain bias:** monitor match outcomes by demographic categories present (e.g., country, university tier) — flag if disparate impact emerges
- **Audit log:** every match has reasons and gaps recorded — auditable

### Edge cases to handle from day one


| Edge case                                                    | Behavior                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------- |
| Multiple users upload the same repo                          | Flag duplicate (Step 10), require contribution clarification        |
| User uploads private repo they can't OAuth-verify            | Mark as `verification_confidence: low`, require alternative signals |
| Project is forked/templated                                  | AI Project Discussion + originality scoring penalty                 |
| Candidate has only 1 project                                 | Show profile but flag "limited verified work" in match results      |
| HR posts an impossible job (e.g., 10 years React experience) | AI flags unrealistic expectations on the job post                   |
| Cold start: no historical hires yet                          | Use rule-based ranking until ≥500 hire outcomes are logged          |
| Source URL goes offline                                      | Periodic background validation; flag stale projects                 |


---


## 14. Open Questions for the Tech Team

1. **Build vs. buy for verification?** Some Source Verification logic (e.g., domain-specific code analysis) could be outsourced to specialized tools. Worth evaluating CodeClimate / SonarQube for code quality scoring vs. building from scratch.
2. **Hosting LLMs vs. APIs?** At 50K+ verifications/month, self-hosting smaller models (Llama 3.1 70B / Qwen 2.5) becomes economical. Plan for an LLM gateway abstraction.
3. **Real-time vs. batch matching?** Should HR see live matches as they type the job description, or precompute matches on save? Live is better UX, more expensive.
4. **Cold start for embeddings?** Until we have project corpus, similarity-based matching is shallow. Need to seed with a synthetic dataset or partner projects.
5. **Discussion abandonment rate?** Step 11 requires candidate engagement. What's the fallback if 50% don't complete the AI Q&A?

---


## 15. Success Metrics


What we'll measure to know AI is working:


| Metric                                | Target                            | Notes                                              |
| ------------------------------------- | --------------------------------- | -------------------------------------------------- |
| Verification success rate             | >70% of uploads reach `verified`  | Below means too many false flags                   |
| Avg. Verification Confidence          | 75–90% range for genuine projects | Spike below = quality issue                        |
| HR shortlist rate from AI suggestions | >40%                              | HR shortlists ≥4 of top 10 matches                 |
| Hire-from-AI rate                     | >15%                              | Of hires, % that came from AI-suggested candidates |
| False positive (fraud)                | <5%                               | Of flagged projects, % actually genuine            |
| AI cost per verification              | <$0.30                            | Track per-project LLM spend                        |
| End-to-end verification latency       | P95 < 3 min                       | User patience threshold                            |


---


## 16. References

- Vinden AI product spec (source PDF)
- Hatch AI features doc (previous, 40-feature breakdown)
- Universal Verification Layers doc
- Vinden naming rationale doc

---


_Document owner: Jizan. For questions or updates, comment in this Notion page._


---


# 17. Work Section — Social & Engagement Layer _(v1.1)_

> Added from the Work Section spec (July 2026). This layer sits **on top of** the existing verification and matching engines — the same verified work now lives in a social feed where the community engages, vouches, and collaborates. All signals here feed back into the Skill Graph and improve matching.

## Why this layer matters


Verification proves work is **real**. Work Score measures **quality**. But we still need a layer where the community **engages** with work — because peer signals (vouches, comments, collaboration requests) are the strongest available proxy for real-world talent evaluation.


This layer converts passive portfolio browsing into an active reputation-building loop that:

1. Rewards creators with visibility (recommendation engine)
2. Rewards viewers with a way to give real signal (Vouch instead of Like)
3. Converts engagement into a **weighted reputation graph** feeding the AI

---


## 17.1 The Vouch System — Peer Skill Validation


Replaces the standard "Like" button. Instead of expressing passive approval, viewers **validate a specific skill** demonstrated in the work.


### Mechanics


When a user views a project tagged with skills (e.g., a landing page tagged **Figma · React · Copywriting**):

- They click **"Vouch"** (single tap, frictionless — as fast as Instagram's double-tap)
- A prompt appears: _"What are you validating?"_
- They pick one or more skills that the project demonstrates
    - A designer might click **Vouched for: Figma**
    - A developer might click **Vouched for: React**
- Vouches persist against `(voucher_user_id, project_id, skill_id)` — one skill per vouch per voucher

### "Like" vs "Vouch"


| Feature             | Like button                | Vouch system                       |
| ------------------- | -------------------------- | ---------------------------------- |
| Primary function    | Expresses passive approval | Validates a specific competency    |
| Value to user       | Short-term dopamine        | Long-term professional reputation  |
| Value to recruiters | Zero                       | High — acts as peer-reviewed proof |
| Signal to AI        | Noise                      | Structured skill graph input       |


### Weighted Reputation (Trust Layer)


Not every vouch weighs the same. The weight of a vouch depends on the voucher's own verified reputation in that skill.


```javascript
vouch_weight = f(
  voucher_verified_score_in_skill,   // 0..100
  voucher_seniority_in_skill,        // years demonstrated + project complexity
  voucher_verification_confidence,   // 0..100
  vouches_per_time_window            // anti-spam decay
)
```


Concretely:

- A **first-year student** vouches for your backend architecture → adds a small bump (weight ~5)
- A **verified senior engineer** with 4+ verified backend projects (complexity=advanced) vouches → weight ~50
- A user who vouched 20 times in one hour → weight decays automatically (spam prevention)

The system learns **who** is giving the validation, not just how many vouches you have. This creates a highly accurate map of true talent.


### Micro-References for Recruiters


When HR views a candidate's profile, they see per-skill vouch summaries:


```javascript
UI Design    (Vouched by 12 peers · avg voucher seniority: senior)
React        (Vouched by 24 peers · 4 senior engineers vouched)
Copywriting  (Vouched by 3 peers · limited signal)
```


This is a **peer-reviewed proof line** — recruiters get instant micro-references without reading long letters.


### Contribution to Work Score & Matching


Vouches integrate into two existing systems:


**1. Work Score → Impact component (15%)** — high vouch counts (with weighted quality) push Impact up. Updated Impact scoring:


```javascript
impact_score = 0.4 * external_signals        // GitHub stars, deployment metrics
             + 0.4 * community_vouches       // weighted vouch total for this project
             + 0.2 * community_engagement    // views + comments
```


**2. Candidate Intelligence Profile → skill_confidence_map** — the confidence for a skill is boosted when peer-vouched by high-weight voters. Extends the existing skill map from Section 4.3.


### Data model additions


```sql
-- Vouches
CREATE TABLE vouches (
  id UUID PRIMARY KEY,
  voucher_user_id UUID REFERENCES users(id),
  project_id UUID REFERENCES projects(id),
  skill_id UUID REFERENCES skills(id),
  weight FLOAT,  -- computed at time of vouch, cached
  comment TEXT,  -- optional
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(voucher_user_id, project_id, skill_id)
);

-- Aggregated per-skill vouch summary (materialized view or cache)
CREATE MATERIALIZED VIEW project_skill_vouch_summary AS
SELECT
  project_id,
  skill_id,
  COUNT(*) AS vouch_count,
  SUM(weight) AS weighted_score,
  AVG(weight) AS avg_voucher_weight,
  COUNT(DISTINCT voucher_user_id) FILTER (WHERE weight > 30) AS senior_vouches
FROM vouches
GROUP BY project_id, skill_id;
```


### Anti-abuse

- **Rate limiting:** max 10 vouches per user per day (higher for verified seniors)
- **Reciprocity detection:** flag mutual vouch loops (A→B, B→A within 24h) with reduced weight
- **Coordination detection:** if a spike of vouches comes from users who share IP / signup date / no verified work, apply an integrity penalty
- **No downvouches:** we do NOT allow negative vouches — only positive skill claims. Avoids toxicity and harassment vectors.

---


## 17.2 Recommendation Engine — Work Section Feed


The Work Section feed is **ranked**, not chronological. Engagement drives distribution.


### Ranking factors


| Signal                                                 | Weight |
| ------------------------------------------------------ | ------ |
| Vouches (weighted by voucher reputation)               | 30%    |
| Comments (weighted by commenter reputation)            | 15%    |
| Views-to-click-through ratio                           | 10%    |
| Time-on-work (dwell time)                              | 10%    |
| Recency                                                | 15%    |
| Creator's community activity                           | 10%    |
| Match with viewer's skills/interests (personalization) | 10%    |


### Algorithm

1. **Candidate pool** — every published work by users the viewer follows OR in communities the viewer joined OR relevant to viewer's skills → top 500
2. **Rank** — weighted scoring above
3. **Diversify** — enforce mix of creators (max 3 works from any one user in top 20), mix of skills, mix of complexity levels
4. **Personalize** — vector similarity between viewer's Candidate Intelligence Profile and each candidate work

### Cold start


For new users with no follows, no vouches, no history:

- Show top-scoring recent work in communities they joined during onboarding
- Show work matching skills they declared during onboarding (before verification builds their profile)

### Tech notes

- Recompute feed on-demand with 5-min cache per user
- Store `feed_engagement_events` table (view, click, dwell_time_seconds, vouch, comment, share) for signal collection
- Tune ranking weights over time via a multi-armed bandit OR offline eval using vouches-per-view as a proxy for "quality output"

---


## 17.3 Creator Analytics Dashboard


Show creators exactly how their work is performing. This drives the retention flywheel.


### Metrics per work

- **Views** — total + unique
- **Click-throughs** on source links (GitHub, deployed URL, Figma)
- **Recruiter views** — segmented view count from users with `role_intent = 'hr' | 'founder'`
- **Vouches** — count per skill + weighted score
- **Comments count**
- **Percentile rank** — _"in the top 5% of your community this week"_
- **Peer benchmarks** — _"similar work by senior React devs gets 40+ vouches"_

### Aggregate profile view

- Total portfolio views this week / month
- Trending skill (based on which of your skills got most vouches this month)
- Recruiter interest signal — _"3 recruiters viewed your profile this week"_

### Delivery / notifications


Push notifications drive dopamine hits & retention:

- _"Your React project was viewed by 3 recruiters this week"_
- _"Your design teardown is in the top 5% of community engagement"_
- _"5 new vouches this week — check who vouched"_

### Monetization


**Free tier:** Basic metrics (views, vouches, comments)


**Premium tier:** Recruiter identification, percentile ranks, peer benchmarks, historical trends, exportable reports


### Data model additions


```sql
-- Work views (event log — high write volume; consider ClickHouse or partitioned Postgres)
CREATE TABLE work_views (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  viewer_user_id UUID REFERENCES users(id),  -- nullable for anonymous
  viewer_role_intent TEXT,                    -- captured at view time
  dwell_time_seconds INT,
  source TEXT,                                -- 'feed' | 'search' | 'profile' | 'community'
  viewed_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX ON work_views (project_id, viewed_at DESC);

-- Link clicks (source link click-throughs)
CREATE TABLE work_link_clicks (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  clicker_user_id UUID,
  link_type TEXT,                             -- 'source' | 'demo' | 'github' | ...
  clicked_at TIMESTAMPTZ DEFAULT NOW()
);

-- Comments
CREATE TABLE work_comments (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  commenter_user_id UUID REFERENCES users(id),
  text TEXT,
  parent_comment_id UUID REFERENCES work_comments(id),  -- threading
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Analytics rollups (nightly job)
CREATE TABLE project_daily_stats (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  stat_date DATE,
  total_views INT,
  unique_views INT,
  recruiter_views INT,
  link_clicks INT,
  vouches_gained INT,
  comments_gained INT,
  UNIQUE(project_id, stat_date)
);
```


---


## 17.4 "Missing Piece" — Collaboration Status Tags


Every uploaded work carries an **intent tag** that signals what the creator wants next.


### The upload flow — "What do you want next?"


After a user finishes uploading a work, they're asked:

> **What do you want next?**

Options (multi-select):

- ✅ **Just showcasing** — no collaboration/opportunity ask
- 🤝 **Need collaborators** — looking for people to join / help finish
- 💼 **Open to opportunities** — job seekers signal
- 🧑‍🎓 **Looking for feedback** — invite critiques and improvements
- 🚀 **Looking for beta testers** — invite users to try it
- 💰 **Looking for investors** — early-stage founders
- 🎯 **Looking to hire** — founders/recruiters signal a role need

### Missing Piece tag example


A designer uploads a UI concept and tags: **"Looking for a Backend Developer to build this."**


This tag appears prominently on the work card in the feed. Suddenly, the work becomes a magnet for a specific type of collaborator — pulling relevant developers into the creator's orbit.


### Display


The tag is **visible on every work card** (feed, profile, search results):


```javascript
[ Work title: AI Resume Analyzer ]
[ Skills: React · Node.js · GPT ]
[ 🤝 Looking for: Backend Developer with FastAPI experience ]
[ Vouched by 8 · Viewed 234 · Score 87 ]
```


### AI benefit


The AI Matching Engine uses collaboration tags as an input:

- If a user's Work Section has many `Need collaborators` tags, AI proactively suggests matching profiles to them
- If a viewer has skills matching a `Looking for` tag, AI ranks that work higher in their feed
- Founders posting jobs get suggested candidates whose work carries `Open to opportunities` tags

### Data model


```sql
-- Work intent tags (many per project)
CREATE TABLE work_intents (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  intent_type TEXT,           -- 'showcasing' | 'collaborators' | 'opportunities' | ...
  detail TEXT,                -- e.g., "Backend Developer with FastAPI experience"
  target_skill_ids UUID[],
  status TEXT,                -- 'open' | 'filled' | 'closed'
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```


---


## 17.5 Community Sharing Layer


At upload, users can also share their work to one or more **Communities** — subject-based or industry-based groups (AI Community, Design Community, Product Management Community, etc.).


### Why communities matter


Communities are not decorative — they're a distribution + trust engine. Six purposes from the Work Section spec:

1. **Distribution & User Acquisition** — communities bring together students, freelancers, professionals with similar interests. Onboarding gets easier; network effects compound.
2. **Showcase & Feedback** — creators get peer feedback, improvement suggestions, expert recognition. Improves work and builds credibility.
3. **Reputation Building** — additional trust signals: peer endorsements, upvotes, expert recognition, contribution history. **Feeds Vinden's trust engine.**
4. **Proof-of-Work Verification** — community members can review projects, confirm contributions, ask questions, validate skills. **Strengthens Verification Steps 5 (Ownership) and 11 (Discussion).**
5. **Collaboration & Team Formation** — communities become places where people find collaborators, build together, join hackathons, join startups. **Generates more Proof of Work.**
6. **Better AI Matching** — communities provide user context (interests, activity patterns, domain expertise, collaboration history). **Improves recommendation and job matching quality.**

### Upload → share flow

1. User uploads work
2. User answers "What do you want next?" (17.4)
3. User optionally selects **communities to share to** — Vinden suggests communities based on the work's extracted skills, industry, and category
4. Work appears in each selected community's feed with same recommendation engine ranking (weighted per-community engagement)
5. Community-scoped stats (views, vouches, comments from within that community) feed into project analytics

### Data model


```sql
-- Communities
CREATE TABLE communities (
  id UUID PRIMARY KEY,
  name TEXT UNIQUE,
  slug TEXT UNIQUE,
  description TEXT,
  category TEXT,             -- 'skill' | 'industry' | 'geography' | 'interest'
  admin_user_id UUID REFERENCES users(id),
  member_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Community memberships
CREATE TABLE community_memberships (
  id UUID PRIMARY KEY,
  community_id UUID REFERENCES communities(id),
  user_id UUID REFERENCES users(id),
  role TEXT,                 -- 'member' | 'moderator' | 'admin'
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(community_id, user_id)
);

-- Work shared to communities
CREATE TABLE community_shares (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  community_id UUID REFERENCES communities(id),
  shared_by UUID REFERENCES users(id),
  purpose TEXT,              -- 'showcase' | 'feedback' | 'collaboration' | ...
  shared_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, community_id)
);
```


---


## 17.6 New API Endpoints (v1.1)


```javascript
Vouches
POST   /api/works/{id}/vouch                    submit vouch (single skill)
DELETE /api/works/{id}/vouch/{skill_id}         withdraw vouch
GET    /api/works/{id}/vouches                  list vouches for a work
GET    /api/users/{id}/vouches-given            vouches given by user
GET    /api/users/{id}/vouches-received         vouches received per skill

Engagement / Analytics
GET    /api/works/{id}/analytics                creator analytics dashboard
POST   /api/works/{id}/view                     log view event (client-fired)
POST   /api/works/{id}/link-click               log outbound link click
POST   /api/works/{id}/comment                  add comment
GET    /api/works/{id}/comments                 list comments

Feed
GET    /api/feed                                personalized ranked feed
GET    /api/communities/{id}/feed               community-scoped feed

Intent Tags
POST   /api/works/{id}/intents                  set intent tags (from "What next?")
PATCH  /api/works/{id}/intents/{intent_id}      update tag status (open→filled)

Communities
GET    /api/communities                          browse
POST   /api/communities                          create (admin)
POST   /api/communities/{id}/join                join
POST   /api/works/{id}/share                    share work to communities (multi)
```


---


## 17.7 Knowledge Graph updates (v1.1)


Additions to the graph from Section 4.1:


```javascript
(User)-[:VOUCHED_FOR {skill_id, weight, at}]->(Project)
(User)-[:MEMBER_OF]->(Community)
(Project)-[:SHARED_IN]->(Community)
(Project)-[:HAS_INTENT {type, detail}]->(IntentTag)
```


New matching queries this enables:

- _"Find projects tagged_ _`Need collaborators`_ _where the missing role matches viewer's skills"_
- _"Rank candidates for a job by weighted vouch count in required skills"_
- _"Show recruiter which candidates in their target community have highest vouch reputation for React"_

---


## 17.8 Implementation Phases — v1.1 Additions


Slotting these features into the roadmap from Section 12:


### Phase 1 (MVP) additions

- Basic vouch button (single-skill vouch, no weighting yet — treat all vouches as weight=1)
- Basic feed (chronological + simple engagement scoring — no personalization yet)
- Basic view analytics for creators
- "What do you want next?" upload prompt (store, but no advanced matching yet)

### Phase 2 (Trust Layer) additions

- **Weighted vouch reputation** — voucher weight based on their verified work + seniority
- Anti-abuse: rate limiting, reciprocity detection
- Community structure — communities can be created, joined
- Share-to-community flow with per-community feeds
- Micro-reference display on candidate profiles (`UI Design · vouched by 12 peers`)

### Phase 3 (Intelligence Layer) additions

- Full recommendation engine — vector similarity + weighted scoring + diversification
- Vouches feed into Candidate Intelligence Profile `skill_confidence_map`
- Intent tags drive AI matching (collaborator matching, opportunity signal)
- Recruiter analytics (recruiter identification, peer benchmarks)
- Premium creator analytics dashboard

### Phase 4

- Community health insights for admins
- Auto-suggested communities based on user's verified work
- Vouch-based skill certification badges
- Coordination-detection ML model for advanced anti-abuse

---


## 17.9 Success Metrics — v1.1 additions


| Metric                                                | Target                                                      | Why                                       |
| ----------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------- |
| Vouches per verified work (avg)                       | ≥5 within 30 days of publish                                | Feed adoption signal                      |
| Vouch → weighted score correlation with hire outcomes | Positive & rising                                           | Validates the trust weighting             |
| Feed dwell time (median)                              | ≥90s per session                                            | Users actually consuming, not scrolling   |
| % of new works with intent tags                       | ≥60%                                                        | Users engaging with the "What next?" flow |
| Community share rate                                  | ≥30% of works shared to ≥1 community                        | Community adoption                        |
| Recruiter click-through on "vouched by" profile lines | ≥15%                                                        | Micro-references working as signals       |
| Anti-spam accuracy                                    | Vouch-integrity penalty triggered <2% of legitimate vouches | Balance detection with UX                 |


---


## 17.10 Open Questions from v1.1

1. **Vouch weight decay over time?** Should a vouch from 2 years ago count as much as one from last month? Probably no — we should decay old vouches to reflect current relevance.
2. **Can users vouch for themselves' teammates on group projects?** Yes, but with a marker — the graph already knows they're teammates, so this needs a "co-contributor vouch" category with slightly reduced weight to avoid mutual admiration boosting.
3. **Should Vouches be public or private?** Public builds transparency but might discourage vouching for junior work. Recommend: **public by default, with a "quiet vouch" option** that still counts for weighting but isn't publicly visible.
4. **Cold-start weighting?** New users have no verified work, so their `voucher_weight` is 0 or minimal. This creates a chicken-and-egg problem. Solution: bootstrap seniority from LinkedIn + GitHub OAuth signals during onboarding, then let verified work take over.
5. **How aggressive is coordination detection?** Too aggressive kills real engagement (friends genuinely vouching for each other's work). Too lenient enables gaming. Start conservative (only flag obvious rings) and tune based on outcome data.

---


_End of v1.1 update. All additions are additive to v1.0 — no existing sections have been removed or altered in meaning. For questions, comment in this Notion page._

