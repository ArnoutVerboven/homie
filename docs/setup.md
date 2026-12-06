# Set up Homie (from your phone, ~15 minutes)

You need: the GitHub app (or github.com) and a browser. Everything else runs in Google Cloud
Shell, a free terminal in the browser that is already logged in to your Google account.

What gets created: a new Google Cloud project `homie-xxxx` on the billing account that pays for
Moe's Garden, with Firebase (Hosting, Firestore, Storage, Functions) and Gemini on Vertex AI.

**Spending is capped** (ADR-011):
- **€25/month for the whole project, hard.** E-mails at 50 %; at 90 % AI switches off; at 100 %
  billing is unlinked from the project and everything stops (the app goes offline) until you
  act, see "The app is offline" below. Google reports spend a few hours late, so the real
  stop can land a little above €25.
- **€10/month for AI**, estimated from tokens; AI switches off when reached.
- Only accounts on the allowlist can use AI, save data or upload files. Cost at your own usage: a few euros a
month at most (mostly Gemini; Quick costs about €0.001–0.01 per diagnosis step).

## 1. The code is on `main`

Claude merges the pull requests; check <https://github.com/ArnoutVerboven/homie> shows a green
tick. CI on `main` skips the deploy until step 2 is done. That is expected.

## 2. Run the setup script in Cloud Shell (10 min, mostly waiting)

No pasting needed.

1. Tap this link (log in with the Google account that owns Moe's Garden):
   <https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/ArnoutVerboven/homie&cloudshell_git_branch=main&cloudshell_tutorial=docs/cloudshell-tutorial.md&show=terminal>
2. If it asks whether you trust the repo: **Trust** (it is yours). Tap **Authorize** if asked.
   Cloud Shell downloads Homie and opens a terminal inside it.
3. Type `infra/setup.sh` and press Enter. (Or, if a tutorial panel opened, tap the terminal icon
   on its code block.)
4. It shows a code like `ABCD-1234` for GitHub: open <https://github.com/login/device> in a new
   tab, type the code, **Authorize**, come back. Press Enter for any other question.
5. Wait. Terraform prints a lot; it ends with **✅ Done** and two links.

Easier on a big screen? On a laptop the same link works, or paste:
`git clone https://github.com/ArnoutVerboven/homie && homie/infra/setup.sh`

Later runs (raise a budget, after an update): open the same link, then type the command. Running
`infra/setup.sh` again is safe: it reuses the same project (saved in `~/.homie-project`).
To get the newest code first: `git fetch origin main && git reset --hard origin/main`.
Different billing account: `BILLING=XXXXXX-XXXXXX-XXXXXX infra/setup.sh`.
Different AI budget: `AI_BUDGET_EUR=20 infra/setup.sh` (first run only; later, edit
`aiConfig/global` in the console). Different hard cap: `BUDGET_EUR=50 infra/setup.sh`
(any run).

## 3. Switch on Google sign-in (1 min)

Tap the first link the script printed
(`https://console.firebase.google.com/project/<your project>/authentication/providers`):
**Get started** → **Google** → **Enable** → pick your e-mail as support e-mail → **Save**.

## 4. Open the app

When the deploy is green (<https://github.com/ArnoutVerboven/homie/actions/workflows/deploy.yml>,
about 5 minutes), open `https://<your project>.web.app`, tap **Sign in**, and try:

- **Edit** → tap 🔌 Socket → tap in a room. Tap the new socket to rename it, move it, change its
  circuit or delete it. ↶ undoes.
- **Report fault** → pick a symptom → AI **Quick** or **Thorough** → start.

Tip: in Safari/Chrome use **Share → Add to Home Screen** to get it as an app.

## Day to day

| I want to… | Do this |
| --- | --- |
| Ship a change | Merge to `main`; CI deploys automatically |
| Switch AI off / on | Firestore console → `aiConfig/global` → `enabled` |
| Change the AI budget | same document → `budgetEur` (euros per month) |
| Let someone else use the AI | Firestore → `allowlist` → **Add document**, id = their e-mail (lower case), any field |
| See what the AI told someone | Firestore → `diagnoses` → a document → `steps` |
| Check costs | <https://console.cloud.google.com/billing> (budget e-mails at 50/90/100 %) |
| Raise the €25 hard cap | Cloud Shell: `BUDGET_EUR=50 infra/setup.sh` |

Links (replace `<project>`): Firestore
`https://console.firebase.google.com/project/<project>/firestore`, function logs
`https://console.cloud.google.com/run?project=<project>`.

## If something goes wrong

- **Script stops at "No open billing account"**: create or reopen one at
  <https://console.cloud.google.com/billing>, then run `infra/setup.sh` again.
- **"Cloud billing quota exceeded"**: the billing account has its maximum number of projects.
  Open <https://console.cloud.google.com/billing> → your account → **Account management**, and on
  a project you no longer use tap ⋮ → **Disable billing**. Then run `infra/setup.sh` again.
- **Terraform error about an API "not used before or disabled"**: wait a minute and run again
  (new projects take a moment).
- **Deploy job fails at "Deploy"** on the very first run: re-run it (Actions → the run →
  **Re-run jobs**). Cloud Functions sometimes needs a second try right after its APIs are enabled.
- **App says "This account is not on the allowlist"**: the e-mail in `allowlist/` must match
  your Google account exactly, in lower case.
- **"The monthly AI budget is used up"**: raise `budgetEur` and set `enabled` back to `true`.
- **The app is offline / "billing disabled" errors**: the €25 hard cap was hit and billing was
  unlinked. Your data is kept, but link billing again within a few weeks or Google may delete
  resources. In this order:
  1. Raise the cap, or the next alert cuts billing again: in Cloud Shell run
     `BUDGET_EUR=50 infra/setup.sh`. (Or wait for the next month; the cap resets.)
  2. Link billing again: <https://console.cloud.google.com/billing/linkedaccount> → pick the
     project → **Link a billing account**.
  3. Firestore → `aiConfig/global` → `enabled` = `true`.
- **Someone else gets "Missing or insufficient permissions" when saving**: add their e-mail
  to `allowlist` (see "Day to day").

You can also give me (Claude) access instead: tell me in a session, and I will say exactly which
permission to grant and where. Never paste keys or passwords in the chat.

## Before real customers

Still to do, not needed for trying it yourself:

1. Certified electrician reviews `src/domain/safety.ts`, `playbooks.ts`, `functions/src/prompt.ts`
   (docs/safety.md §6).
2. Privacy policy and terms (home data, photos, AI processing by Google).
3. A separate production project and stricter sign-in (ADR-008 lists what to revisit).
4. App Check enforcement once the console shows verified traffic (`app_check_enforced` in
   `infra/main/variables.tf`).
