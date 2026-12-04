# Coding standards

Judgement calls the reviewer enforces. Mechanical rules live in `biome.json` and its plugins, not here. Beyond this list, the decisions in `docs/adr/`, the look in `DESIGN.md` and the terms in `GLOSSARY.md` apply.

- **Guard every trust boundary.** Page messages, uploaded files and every record read from IndexedDB pass a hand-written guard before use (ADR-0006). A new `list*`/`get*` in `src/storage/db.ts` filters with one, like its neighbours.
- **Reuse before writing.** A formatter, duration, offset, hostname or "active Recording" check probably exists in `src/domain/`. Parallel tickets each wrote their own in M3; look first, and put a new one in `src/domain/` so the next ticket finds it.
- **Glossary words, capitalised, in UI copy.** "Snapshot", "Recording", "Page Visit", "Route": never "screenshot", never lower-case in labels or messages.
- **Match DESIGN.md, not the nearest component.** A control DESIGN.md names (the Record journey button, the Recording row) follows its entry there: variant, width, colour.
- **Tests follow `docs/agents/testing.md`.**
