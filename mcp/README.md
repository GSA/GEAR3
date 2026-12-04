# GEAR Assistant: MCP Server + USAi Chatbot

This adds an AI assistant that answers questions using GEAR's own data (via its
`/api` endpoints and, through them, the MySQL database) combined with the
**USAi** LLM API. It ships in two reusable parts that share one tool layer:

1. **MCP server** (`mcp/gear-mcp-server.js`) — exposes GEAR data tools over the
   Model Context Protocol for AI clients like VS Code agent mode or Claude
   Desktop.
2. **Web chatbot** — a backend orchestrator (`POST /api/chat`) plus an Angular
   widget that replaces the old global search box in the top navbar.

USAi is OpenAI-compatible but does **not** currently support function/tool
calling, so the browser can't speak MCP and the LLM can't call tools natively.
The orchestrator therefore drives tool use with a small prompted JSON protocol
while reusing the exact same tool functions as the MCP server.

```
Browser (Angular chatbot)
        │  POST /api/chat { message, history }
        ▼
Express  api/controllers/chat.controller.js
        ▼
mcp/chat-orchestrator.js ──► usai-client.js ──► USAi Chat Completions
        │                        (AI_CERT bearer)
        ▼ tool calls
mcp/gear-tools.js ──► GEAR /api/* endpoints ──► MySQL
        │     ▲
        │     └── also used by mcp/gear-mcp-server.js (stdio) for VS Code / desktop clients
        ▼
mcp/hybrid-search.js ──► mcp/vector-store.js  (gear_log.search_vectors)
                    └──► usai-client.js embed() ──► USAi Embeddings
```

## Files added

| File | Purpose |
| --- | --- |
| `mcp/gear-tools.js` | Shared tool definitions + handlers (call GEAR `/api`). Single source of truth. |
| `mcp/gear-mcp-server.js` | MCP stdio server that registers those tools. |
| `mcp/usai-client.js` | USAi Chat Completions + Embeddings client (Bearer `AI_CERT`). |
| `mcp/chat-orchestrator.js` | Prompted tool-use loop; reads `chat-config.json`. |
| `mcp/chat-config.json` | **Editable** model id + system prompts (hot-reloaded per request). |
| `mcp/hybrid-search.js` | Hybrid retrieval: exact ID/name matching + semantic/keyword score blend. |
| `mcp/vector-store.js` | `gear_log.search_vectors` storage + in-memory cosine search. |
| `mcp/search-corpus.js` | Which GEAR records are searchable and how they become embeddable text. |
| `mcp/embedding-pipeline.js` | Delta refresh (every few minutes) + nightly full rebuild. |
| `mcp/embedding-cli.js` | `rebuild` / `refresh` / `stats` / `query` commands. |
| `mcp/db-guard.js` | Enforces "the AI layer may only write to `gear_log`" at runtime. |
| `mcp/test/db-guard.test.js` | Unit tests for that guard (`npm run test:mcp`). |
| `mcp/taxonomy-gap-signals.js` | Zero-latency, fire-and-forget capture of taxonomy-gap observations during chat (`gear_log.taxonomy_gap_signal`). |
| `mcp/taxonomy-gap-analyzer.js` | Nightly batch job: structural scan + signal processing + USAi reasoning, writes advisory rows to `gear_log.taxonomy_gap_recommendation`. |
| `mcp/taxonomy-gap-cli.js` | `run` / `stats` commands for on-demand triggering (`npm run taxonomy-gaps:run`). |
| `mcp/test/taxonomy-gap-analyzer.test.js` | Unit tests for the analyzer's pure SQL-builder functions. |
| `api/routes/chat.routes.js`, `api/controllers/chat.controller.js` | `POST /api/chat`. |
| `src/app/services/chatbot/chatbot.service.ts` | Angular client for `/api/chat`. |
| `src/app/components/chatbot/*` | Chat widget (replaces global search). |
| `.vscode/mcp.json` | Registers the MCP server in VS Code. |

## Configuration

- **USAi key**: `AI_CERT` in `.env` (already set). Sent as `Authorization: Bearer`.
- **Model & prompts**: edit `mcp/chat-config.json`. Change `"model"` to compare
  models (e.g. `gemini-2.5-flash-lite`, `claude_4_5_sonnet`). Add/edit entries in
  `"systemPrompts"` to tweak behavior. Changes take effect on the next request
  (no restart).
- **Optional overrides** (`.env`): `USAI_API_BASE`, `GEAR_API_BASE`.

### How tools reach the GEAR API (IIS / iisnode)

The tool layer calls GEAR's own `/api` endpoints over HTTP, so it needs a URL
for the server it is running inside. Under **IIS with iisnode** that is not
obvious: IIS sets `PORT` to a named pipe (e.g. `\\.\pipe\7f3a9c21-iisnode`),
not a TCP port. The old code interpolated it directly and produced
`http://localhost:\\.\pipe\7f3a9c21-iisnode/api`, so every tool call failed
with a bare `fetch failed` while the site itself worked normally. Note that
`PORT=3000` in `.env` does **not** help — dotenv never overwrites a variable
IIS has already set.

`server.js` therefore opens a second listener for the same Express app on a
random **loopback-only** TCP port (`127.0.0.1`) whenever the main listener is a
pipe, and publishes it as `GEAR_INTERNAL_API_PORT`. `mcp/gear-tools.js`
resolves its base URL per request, in this order:

1. `GEAR_API_BASE`, if set.
2. `GEAR_INTERNAL_API_PORT` → `http://127.0.0.1:<port>/api`.
3. `PORT`, but only when it is numeric.
4. `http://localhost:3000/api`.

**Do not set `GEAR_API_BASE` to the public hostname** (`https://ea.gsa.gov/api`
or `https://dev1.ea.gsa.gov/api`). GSA's certificates are issued by an internal
CA that Node does not trust — Node ships its own CA bundle and ignores the
Windows certificate store — so TLS fails with
`UNABLE_TO_GET_ISSUER_CERT_LOCALLY` even though browsers and `curl` are fine.
If you need to override, use a loopback URL such as
`http://127.0.0.1:<port>/api`.

The configured model is **`claude_4_5_haiku`** (Haiku 4.5). It was selected by
benchmarking candidate models through the real orchestrator (full system prompt,
real tool loop) against graded questions with known answers from GEAR's own
data: 12 tasks × 2 repeats, covering wrong-entity substitution, multi-hop tool
chains, approval lookups, and refusal of invented systems.

| Model | Passed | p50 latency | Measured $/10k questions |
| --- | --- | --- | --- |
| `gemini-2.5-flash-lite` | 24/24 | 2.7s | $7.25 |
| **`claude_4_5_haiku`** (configured) | **24/24** | **4.2s** | **$85.49** |
| `claude_4_5_sonnet` (previous) | 24/24 | 6.7s | $269.28 |
| `gpt-5.6-terra` | 17/24 | 2.7s | — |
| `claude-sonnet-5` | 8/24 (throttled) | — | — |

Cost is measured, not list price: this app sends ~6,700 input tokens and makes
~1.8 USAi calls per question, because the system prompt is large and each tool
result is replayed as another full-context turn.

**Do not use the Gemini 3.x Flash models (`gemini-3.8-flash`,
`gemini-3.5-flash`) with this app.** They return HTTP 200 with
`finish_reason: "content_filter"` and a null `content` for essentially every
request that carries GEAR's system prompt — the filter fires on the system
prompt's instruction style (tool-protocol and "never show tool output /
translate tool results" directives), not on the user's question. Measured with
the real prompt: 9/9 requests blocked on `gemini-3.8-flash` versus 0/9 on
`claude_4_5_haiku`. The same questions succeed on Gemini 3.8 Flash with a
trivial system prompt, so the symptom only appears in-app. Note also that
`gemini-2.5-flash-lite` and `claude_4_5_sonnet` now return
`403 model_blocked_globally` from USAi; verify any candidate against the models
endpoint and a real prompt before configuring it.

**Note on `temperature`:** newer models (the GPT 5.6 family, Claude Sonnet 5)
reject the `temperature` parameter with HTTP 400 rather than ignoring it.
`usai-client.js` detects this, remembers the model, and retries without it, so
swapping `"model"` never hard-fails. Some models are listed in USAi's pricing
table but not served by the API — call the models endpoint below to confirm what
is actually selectable.

**Empty completions are treated as failures.** `usai-client.js` throws when a
200 response carries no answer text, logging the model, `finish_reason`, and
token usage. `prompt-cache.js` still records the turn for analytics but never
caches an empty reply and never serves one from the cache, so a blocked or
truncated answer cannot be replayed to later users.

To confirm exact model ids, call the USAi models endpoint:

```
GET https://api.gsa.usai.gov/api/v1/models   (Authorization: Bearer <AI_CERT>)
```

## Run

1. Start the GEAR API + Angular dev server as usual:
   ```
   npm start
   ```
   (The chatbot calls `/api/chat`, which the dev proxy already forwards to
   `localhost:3000`.)
2. Open the app; the top navbar now shows an **Ask GEAR** button instead of the
   global search box.

### Use the MCP server from VS Code

1. Ensure the GEAR API is running (`npm run serve-api`) so tools can reach
   `/api`.
2. Open the Command Palette → **MCP: List Servers** → start **gear** (defined in
   `.vscode/mcp.json`). Its tools then appear in agent mode's tool picker.
3. Or run standalone: `npm run mcp`.

### First-time semantic search setup

Semantic search needs its index built once before it returns anything:

```
npm run embeddings:rebuild    # ~2-3 minutes for the full corpus
```

Set `GEAR_SEMANTIC_SEARCH="true"` in `.env` (plus the two cron schedules) so the
API server keeps the index current. Until the index exists, retrieval
automatically falls back to keyword-only search.

## Available tools

`search_gear`, `find_system`, `get_system`, `get_system_related`,
`get_system_software`, `get_system_records_schedules`, `get_software_approval`,
`list_approved_software`, `list_software_by_category`, `find_trm_category`,
`get_trm_software`, `list_capabilities`, `list_investments`,
`list_organizations`, `list_it_standards`, `list_websites`.
All are read-only and call the existing GEAR controllers.

### Authoritative category listings

Questions of the form "what <kind of> software is in the inventory?" must be
answered from GEAR's curated Technology Reference Model mappings, not from
keyword search. `list_software_by_category` resolves a technology type (e.g.
"low code/no code", "web server", "programming language") to its TRM category
and returns the complete set of IT standards GEAR classifies under it, via
`/api/trm/get/relatedITStandards/:id`. Normalize common terminology to the
catalog category where needed; for example, "relational database management
systems" maps to the TRM category "Relational DBMS".

Keyword search is actively wrong for these questions: searching "low code no
code" returns editors, scanners, and CI tools whose descriptions merely contain
those words, and models then present them as category members.

Two safeguards back this up, because prompt instructions alone did not hold:

- `list_software_by_category` is a **single call** that resolves the category
  and fetches its software together. An earlier find-then-get pair let the model
  skip the second step and substitute a keyword search.
- `chat-orchestrator.js` **blocks** `search_gear`, `list_it_standards`, and
  `list_approved_software` for the rest of the turn once an authoritative tool
  has returned rows (see `AUTHORITATIVE_TOOLS` / `BROAD_SEARCH_TOOLS` in
  `gear-tools.js`). The blocked call returns an explanatory stub instead of
  running, so unrelated products never enter the context to be merged in.

TRM categories are hierarchical (Domain > Area > Category). Software is mapped
at the Category level, so requesting an Area sets `includeChildren` to roll up
its children. Category names are singular in the data ("Programming Language"),
so matching also compares a singularized form of the query.

For compound capability questions, a miss on the user's full phrase is not the
end of the lookup. Check the relevant existing TRM categories individually
with `list_software_by_category` and report each authoritative list separately.
For example, "data visualization and reporting" should be checked against
"Data Analytics", "Dashboard/Scorecard Tools", and "Business Intelligence
Platforms" rather than answered with a list of hypothetical categories and a
question asking the user to choose. The returned status can establish whether a
product is Approved; only call it open-source if the GEAR result provides
evidence of that license.

## Semantic (vector) search

`search_gear` and `find_system` combine GEAR's keyword FULLTEXT search with
semantic search over embeddings of GEAR's records, so plain-English questions
("what do we use for ticketing?") match on meaning rather than only on literal
word overlap.

`get_software_approval` uses that same hybrid inventory search when a direct
name match finds no IT Standard. It resolves Technology search hits back to the
IT Standards List before reporting status or dates, and keeps an explicitly
requested major version scoped to that version. This helps queries such as
"Node.js v22" find a catalog entry named "Node.js 22.x" without treating a
different major release as a match.

### How results are ranked

1. **Exact identifier** — a bare numeric GEAR ID returns that record directly.
   FULLTEXT cannot match numeric IDs at all, so these previously returned
   nothing.
2. **Exact / prefix / whole-word / acronym name match** — pinned above semantic
   results, so typing a record's real name or acronym always wins.
3. **Blend** — remaining candidates are ranked by min-max normalized semantic
   and keyword scores, weighted by `GEAR_SEMANTIC_WEIGHT` (default `0.85`).

Score blending is used rather than reciprocal rank fusion deliberately. GEAR's
FULLTEXT query runs in `BOOLEAN MODE` without operators, so it behaves like an
OR over query terms and returns many weakly-related rows for a natural-language
question. Rank-based fusion treats those as equal in authority to strong
semantic matches and measurably ranks *worse* than semantic alone; min-max
normalization keeps the magnitude information that separates a strong keyword
hit from a long incidental tail.

If the vector index is empty or USAi is unreachable, retrieval degrades to the
previous keyword-only ordering rather than failing.

### Index storage

Vectors live in `gear_log.search_vectors`, one row per searchable record, embedding stored as a packed float32 BLOB with a
SHA-256 content hash for change detection. At GEAR's scale (~7,700 records ×
1024 dims ≈ 32 MB) the whole set is held in memory and scanned by brute-force
cosine similarity in a few milliseconds, so no external vector database or
approximate-nearest-neighbour index is needed. Revisit if the corpus approaches
~100k records.

The app never creates or alters tables, so a DBA must provision both
`gear_log.search_vectors` and `gear_log.search_vectors_staging` in each
environment, with identical columns and primary key (`entity_type`,
`entity_id`): `entity_type` VARCHAR(32), `entity_id` VARCHAR(64), `name`
VARCHAR(512) NULL, `description` TEXT NULL, `status` VARCHAR(128) NULL,
`type_display` VARCHAR(255) NULL, `content_hash` CHAR(64), `dimensions`
SMALLINT UNSIGNED, `embedding` BLOB, `model` VARCHAR(64), `updated_at`
TIMESTAMP default CURRENT_TIMESTAMP on update CURRENT_TIMESTAMP. If either is
missing or lacks a column, the embedding jobs fail with an error naming it.

Covered entity types mirror the global search controller: `System`, `FISMA`,
`Technology`, `Capability`, `Organization`, `Investment`, `Website`, `TRM`.

### Keeping the index fresh

Two scheduled jobs, with different responsibilities:

| Job | Schedule | Purpose |
| --- | --- | --- |
| `runDeltaRefresh()` | `EMBEDDING_DELTA_CRON` (default every 5 min) | Hashes all searchable text (~1s, no embedding calls) and re-embeds only changed records, so intra-day edits are searchable within minutes. |
| `runFullRebuild()` | `EMBEDDING_REBUILD_CRON` (default 11:45 PM) | Re-embeds everything into a staging table and swaps it in atomically; reconciles what a hash diff cannot see. |

Change detection uses content hashes rather than modified-date columns or write
hooks, because most GEAR tables have no usable change column (only
`obj_technology` and `obj_TRM` have an auto-updating `ChangeDTG`;
`obj_fisma_archer` has none), and because hashing catches changes from every
source — API edits, cron loaders, and direct SQL — without coupling a user's
save to USAi availability.

The nightly rebuild is a *reconciliation* pass, not the freshness mechanism. It
exists to repair drift: rows skipped due to USAi errors, changes to how document
text is built, and embedding model changes. It writes to a staging table and
copies it into the live table in one transaction (DML only), so searches never
see a half-built index, and a failed rebuild leaves the previous vectors serving.

### Manual operations

```
npm run embeddings:rebuild   # full rebuild (required once before first use)
npm run embeddings:refresh   # delta sweep
npm run embeddings:stats     # row count, age, model
node mcp/embedding-cli.js query "what do we use for ticketing?"
```

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEAR_SEMANTIC_SEARCH` | *(off)* | Master switch; must be `true` to enable semantic search and its cron jobs. |
| `EMBEDDING_DELTA_CRON` | — | Delta refresh schedule. |
| `EMBEDDING_REBUILD_CRON` | — | Nightly rebuild schedule. |
| `GEAR_SEMANTIC_WEIGHT` | `0.85` | Semantic share of the blended score. |
| `GEAR_SEARCH_CANDIDATE_DEPTH` | `50` | Candidates taken from each arm before blending. |
| `GEAR_MIN_SEMANTIC_SCORE` | `0.2` | Minimum cosine similarity to consider. |
| `GEAR_VECTOR_CACHE_TTL_MS` | `300000` | How long the in-memory index is trusted before reload. |
| `USAI_EMBEDDING_MODEL` | `cohere_english_v3` | Embedding model. |
| `GEAR_EMBED_BATCH_SIZE` | `96` | Documents per embeddings request. |
| `GEAR_EMBED_DELTA_MAX` | `600` | Max documents re-embedded per delta run; the rest defer to the nightly rebuild. |

Changing `USAI_EMBEDDING_MODEL` requires a full rebuild — vectors from different
models are not comparable, and dimensionality may differ. The delta refresh
detects a model mismatch and re-embeds affected rows automatically.

**Implementation note:** Cohere embeddings are asymmetric. Corpus text is
embedded as `search_document` and queries as `search_query`; USAi defaults to
`search_document` when `input_type` is omitted, so omitting it at query time
silently degrades retrieval quality.

## Taxonomy-gap recommendations

While answering questions, the chatbot can notice signs that GEAR's TRM or
Business Capability taxonomies - or their mappings to IT standards / business
systems - have a gap: a searched product carries no TRM category, a business
system has no Business Capability mapping, or a "what `<type>` software"
question resolves to no TRM category at all. This is surfaced as advisory,
human-reviewed rows in `gear_log.taxonomy_gap_recommendation` - never applied
automatically, and never written to `gear_schema` by the AI layer (`db-guard.js`
blocks that regardless of what a recommendation's draft SQL says).

**Two-tier design, so this adds zero latency to chat responses:**

1. **Inline signal capture** (`mcp/taxonomy-gap-signals.js`) — a few
   deterministic fast-paths and generic tool calls in `chat-orchestrator.js`
   fire a non-blocking `INSERT` into `gear_log.taxonomy_gap_signal` using only
   data already in hand (no extra lookups, no USAi call). Every call site
   chains `.catch(() => {})` and is never awaited on the response path, exactly
   like the existing `cacheLog()`/`cacheSave()` pattern — a slow or failing
   write here cannot delay or fail a user's turn.
2. **Nightly batch job** (`mcp/taxonomy-gap-analyzer.js`) — runs fully
   decoupled from any request, via `TAXONOMY_GAP_ANALYSIS_CRON` (see
   `server.js`) or on demand with `npm run taxonomy-gaps:run`. It:
   - Reads the day's unprocessed signals from `gear_log.taxonomy_gap_signal`.
   - Runs its own structural scan directly against `gear_schema` (read-only,
     via `readOnlyPool`): Approved IT standards with zero TRM mapping, active
     business-application systems with zero Business Capability mapping, and
     exact-duplicate-named TRM categories / Business Capabilities.
   - Unmapped Approved IT standards share the re-alignment rotation below: up
     to `GEAR_TAXONOMY_MAX_TECH` (default 50) per run, chosen *after* removing
     standards that already have an open recommendation of any gap type
     (including a "create a new TRM category" suggestion) or were reviewed
     within `GEAR_TAXONOMY_REALIGN_INTERVAL_DAYS`. Each run therefore moves on
     to standards not yet looked at, and a rejected suggestion is not raised
     again until the interval elapses. Chat signals about an unmapped standard
     are resolved to its `obj_technology.Id` and go through the same check.
   - For each mapping gap, asks USAi to choose the best-fitting *existing*
     node, or — only when nothing existing fits — to nominate a new node and
     an *existing* parent for it. The model never writes SQL; it returns a
     small structured decision that is validated against the real candidate
     list, then turned into `Proposed_SQL` deterministically using the
     verified `gear_schema` column names documented at the top of the file.
   - Re-checks IT standards that **already** have TRM mappings
     (`zk_technology_TRM`), in a bounded rotation tracked in
     `gear_log.taxonomy_mapping_review`: never-reviewed standards first, then
     any whose mappings changed since their last review, then reviews older
     than `GEAR_TAXONOMY_REALIGN_INTERVAL_DAYS` (default 90). Up to
     `GEAR_TAXONOMY_MAX_REALIGN` (default 25; `0` disables) per run. USAi
     answers "keep" or gives the complete set of TRM ids the standard should
     map to. Every id is validated, and the difference becomes an
     `add_mapping`, `remove_mapping`, or `remap_mapping` recommendation whose
     `Proposed_SQL` inserts new links before deleting old ones. Mappings to TRM
     ids that no longer exist are always proposed for removal. Standards with
     an open (pending/approved) recommendation are skipped, and a rejected
     suggestion is not raised again until the mappings change or the interval
     elapses.
   - Writes `Status='pending'` rows to `gear_log.taxonomy_gap_recommendation`
     for a GEAR Manager admin to review and, if appropriate, run through
     GEAR's authenticated, audited path.

The app never creates or alters tables. `gear_log.taxonomy_gap_signal` and
`gear_log.taxonomy_gap_recommendation` must be provisioned by a DBA in each
environment; the dev `gear_log` schema is the reference definition.

The re-alignment review and the unmapped-standard rotation read and write
`gear_log.taxonomy_mapping_review`, and re-alignment recommendations use the
`remap_mapping` value of `taxonomy_gap_recommendation.Recommended_Action`. The
app never creates or alters tables, so both must be provisioned by a DBA in
each environment before deploying:

- `gear_log.taxonomy_mapping_review`, primary key (`Entity_Type`, `Entity_Id`):
  `Entity_Type` VARCHAR(64), `Entity_Id` VARCHAR(64), `Mapping_Fingerprint`
  VARCHAR(1000), `Verdict` ENUM('keep','change','undetermined'), `Confidence`
  ENUM('low','medium','high') NULL, `Reasoning` TEXT NULL, `Recommendation_Id`
  INT NULL, `Reviewed_DTG` TIMESTAMP default CURRENT_TIMESTAMP; index on
  `Reviewed_DTG`. The app user needs SELECT and INSERT/UPDATE on it.
- `Recommended_Action` ENUM extended with `'remap_mapping'`.

If the table is missing, the analyzer logs a `technology_review_state` error
and skips the IT standards steps rather than re-recommending everything.

`npm run taxonomy-gaps:stats` reports pending signal/recommendation counts.
`mcp/test/taxonomy-gap-analyzer.test.js` unit-tests the pure SQL-builder
functions (no database or USAi call needed) and includes a test proving every
builder's output is rejected by `db-guard.js` if an AI-layer pool ever tried to
execute it.

## Logging and response review

Chat interactions are logged to `gear_log.ai_log`, which doubles as the prompt
cache's L2 store. Two columns make that log usable for analytics:

| Column | Values | Meaning |
| --- | --- | --- |
| `Source` | `user` / `developer` / `test` | Where the prompt came from |
| `Correct` | `correct` / `partial` / `incorrect` | Review verdict; `NULL` = unreviewed |
| `Review_Notes` | free text | Why the verdict was given |
| `Reviewed_DTG` | timestamp | When it was reviewed |

`Source` is resolved per message by `resolveSource()` in `prompt-cache.js`:

1. a **`dev!` message prefix** marks that single turn as `developer`;
2. otherwise explicit `GEAR_AI_LOG_SOURCE` (`user` | `developer` | `test`);
3. otherwise `ENVIRONMENT`/`NODE_ENV` of `development`/`dev`/`local`/`test`
   implies `developer`;
4. default is `user`.

Defaulting to `user` means a misconfigured production server still records real
traffic rather than silently discarding it. Set `GEAR_AI_LOG_SOURCE=test` for
benchmark or scripted runs so they stay out of usage analytics.

**The `dev!` prefix** lets a developer tag a single question as testing even
against a production deployment — type `dev! what software does GEAR use` in the
chatbot. The prefix is case-insensitive, stripped before the model and the log
see it, and never stored, so the logged prompt stays directly comparable to the
same question asked by a real user.

Cache lookups are **scoped to the same `Source`**, so a test or local-dev reply
is never served to a production user — and local prompt tuning gets a fresh
model call instead of a stale cached answer for the same question.

Cache hits are logged too (`Event.cache_hit = true`, no token cost). They were
previously returned without logging, which meant the most-repeated questions
were the least visible in the data.

Analytics queries:

```sql
-- Real user traffic only
SELECT DTG, Prompt, Correct FROM gear_log.ai_log
WHERE Source = 'user' ORDER BY DTG DESC;

-- Known-bad responses worth fixing
SELECT Prompt, Review_Notes FROM gear_log.ai_log
WHERE Source = 'user' AND Correct IN ('incorrect','partial');
```

### Regression questions

`gear_log.ai_eval_question` holds one row per question with the answer a correct
reply must contain, the expected tool chain, and `Must_Not_Contain` for known
hallucinations (e.g. `Flosum` for the low-code/no-code question). It is separate
from `ai_log` because `ai_log` has many responses per question, while the gold
answer belongs to the question.

Include this category lookup as a regression question: "What are the approved
software standards for relational database management systems?" The expected
response should identify the "Relational DBMS" TRM category and list its mapped
standards, retrieved with `list_software_by_category`; it must not claim there
is no category or substitute keyword-search matches.

Also test: "What is the end-of-life (EOL) or sunset date for Node.js v22?"
The expected response must find the matching IT Standards record through hybrid
search if direct name matching misses, report its catalog approval status and
EOL date, and must not state that the release was not submitted for review.

Also test: "Are there approved open-source frameworks available for enterprise
data visualization and reporting?" Check the full phrase first, then query
"Data Analytics", "Dashboard/Scorecard Tools", and "Business Intelligence
Platforms" separately if it has no direct TRM category. Report the returned
products and their exact statuses by category; do not make the user choose a
category before checking. Do not claim open-source licensing unless the GEAR
data supports it. The initial no-category result should continue to create a
taxonomy-gap signal for the nightly human-reviewed recommendation workflow.

The app never creates or alters tables. The `ai_log` review columns (`Source`,
`Correct`, `Review_Notes`, `Reviewed_DTG`), its `ft_prompt` FULLTEXT index on
`Prompt`, and `gear_log.ai_eval_question` must be provisioned by a DBA in each
environment; the dev `gear_log` schema is the reference definition.

## Security notes

### Write boundary: the AI layer may only write to `gear_log`

This is a hard invariant of the GEAR Assistant:

> No user prompt may ever cause a change to GEAR's data. The AI layer's only
> writes are to the **`gear_log`** schema (AI interaction logs and the
> search-vector index). It must **never** write to **`gear_acl`**
> (authentication/authorization) or **`gear_schema`** (GEAR's system of
> record), and it has no reason to read `gear_acl` at all.

Data changes belong exclusively to GEAR Manager's authenticated, audited
endpoints. Three independent layers hold the line:

1. **No write path exists from a prompt.** Every tool in `mcp/gear-tools.js`
   reaches GEAR through `gearApiGet()`, which is GET-only; there is deliberately
   no POST/PUT/DELETE helper in that module. The model never emits SQL — it only
   picks a tool name from that read-only set.
2. **Runtime guard (`mcp/db-guard.js`).** The AI layer does hold real MySQL
   pools (`prompt-cache` → `gear_log.ai_log`, `vector-store` →
   `gear_log.search_vectors`), and they authenticate as the same
   full-privilege `DB_USER` as the rest of the app. Both pools, plus the
   read-only corpus pool in `mcp/embedding-pipeline.js`, are wrapped by
   `db-guard`, which inspects every statement before it reaches MySQL and
   throws `DbGuardViolation` (`code: 'EGEARDBGUARD'`) on anything that would
   write outside `gear_log` or reference `gear_acl`. It is deny-by-default:
   multi-statement payloads, comment/quote obfuscation, `CALL` (stored
   procedures can reach any schema), `GRANT`/`REVOKE`, and any write whose
   target cannot be positively identified are all refused. Violations are
   logged to stderr with the offending SQL.
3. **Least-privilege DB grant (recommended follow-up).** The strongest control
   is one the application cannot bypass. Give the AI layer its own MySQL user
   and point `.env` at it, so even a bug cannot write outside `gear_log`:

   ```sql
   CREATE USER 'gear_ai'@'%' IDENTIFIED BY '<strong-password>' REQUIRE X509;
   GRANT SELECT, INSERT, UPDATE, DELETE
     ON gear_log.* TO 'gear_ai'@'%';   -- DML only; tables are DBA-provisioned
   GRANT SELECT ON gear_schema.* TO 'gear_ai'@'%';  -- read-only, for embeddings
   -- Deliberately no grant of any kind on gear_acl.
   ```

   This is a DBA task and is **not** yet applied; until it is, layer 2 is the
   active enforcement.

Run `npm run test:mcp` to exercise the guard. `mcp/test/db-guard.test.js`
asserts both directions: today's legitimate `gear_log` writes are allowed, and
writes to `gear_schema`, any access to `gear_acl`, obfuscated multi-statement
payloads, and unverifiable write verbs are blocked.

### Other notes

- The chatbot/MCP tools **never** run model-generated SQL; they only call
  existing GEAR `/api` endpoints.
- `/api/chat` has its own rate limiter (20/min) to protect the USAi budget
  (USAi enforces 3 chat calls/sec/key plus a weekly cost cap → HTTP 429).
- The embedding pipeline's SQL is a fixed set of read-only queries in
  `mcp/search-corpus.js`; vector writes use parameterized statements.
- Record text is sent to USAi for embedding — the same data path already used
  for chat completions, so no new vendor or data flow is introduced.
- Separately, note that the existing global-search controller and several other
  controllers interpolate user input directly into SQL strings (SQL injection
  risk, OWASP A03). That predates this work and was left unchanged, but it is
  worth remediating with parameterized queries.
