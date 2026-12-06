# CLAUDE.md: working notes for AI agents on Homie

Read first: INSTRUCTIONS.md (what), ARCHITECTURE.md (how), DATA_MODEL.md, docs/ai.md,
docs/safety.md, DECISIONS.md. Keep them updated; log significant decisions as ADRs.

## Rules

- `src/domain` is pure and shared with `functions/` by relative import: no `@/` imports, no
  browser or Firebase APIs there.
- Never weaken `src/domain/safety.ts` or the prompt's safety rules without a test, an ADR and a
  note in docs/safety.md §6. Any new hazard or step kind needs a policy test.
- Tool declarations (`TOOL_DECLARATIONS`) and inputs (`ToolInputs`) change together (a test checks).
- Do not mention model identifiers in user-facing copy.
- Before pushing: `pnpm check && pnpm build`, `npm run typecheck --prefix functions`,
  `terraform fmt -recursive infra`. For UI changes, look at Playwright screenshots (1440×900 and a phone).

## Commands

```
pnpm dev | pnpm check | pnpm build | pnpm emulators
npm run build --prefix functions
```
