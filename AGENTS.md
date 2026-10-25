# BillDesk Agent Instructions & Rules

These rules govern all agentic actions in this repository.

## Architecture
- **Layering**: `routes` -> `controllers` -> `services` -> `data layer`. Controllers never touch the database. Only files under `server/src/db/` and the data adapter run SQL.
- **Module System**: Match the existing module system (CommonJS) and code style. Do not introduce new frameworks.
- **API Contracts**: Never change API response shapes (`{ success, data, error }`) or field names without asking first.

## Data Rules
- **Parameterized SQL**: SQL must be parameterized (`?` placeholders). Never build queries with string concatenation.
- **Atomic Multi-Step Writes**: Any multi-step write must run inside a single `db.transaction()`.
- **Money Handling**: Money is stored as integer paise in SQLite and converted to rupees only at the API boundary, using helpers in `server/src/utils/money.js`.
- **GST Calculation**:
  - Same state (`INTRA_STATE`) = CGST + SGST (equal halves, rounded so they sum exactly to total tax).
  - Different state (`INTER_STATE`) = IGST.

## Safety & Security
- **Credentials & Private Data**: Never read, print, edit, or delete `.env` or anything in `server/data/`. Google key files may only be removed in the Google cleanup step.
- **Destructive Commands Blocked**: Never run destructive commands (`rm -rf`, `DROP TABLE` on real data, `git reset --hard`) without asking.
- **Single Database Truth**: Never add feature flags, backend switches, or alternate data stores. SQLite is the only database and there are no Google APIs in server code.

## Process & Discipline
- **Small Steps**: Work in small steps. Before editing, state which files you will change.
- **Prove It with Tests**: Add or update tests for every behavior change. Run the tests and show the output before saying done.
- **Code is Ground Truth**: If something in the docs disagrees with the code, trust the code and inform the user.
- **Strict Scope**: Stay inside the scope of the current prompt. List out-of-scope issues noticed instead of fixing them.
