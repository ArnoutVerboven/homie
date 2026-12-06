# What you need to set up

Homie runs on the same stack as Moe's Garden (Firebase Hosting, Firestore, Storage and Cloud
Functions on GCP, Terraform with keyless GitHub deploys) with three production upgrades:

- **two projects**, `homie-staging` and `homie-prod`, so customer data never meets test data;
- **Identity Platform** auth (open sign-up, e-mail link, MFA) instead of an allow-list;
- **Claude on Vertex AI** for the agent and document reading, billed on your GCP invoice, no API key.

Nothing here is needed to run the app locally: `pnpm install && pnpm dev` starts it in demo mode
(sample house, playbook-driven diagnosis, nothing leaves the browser).

Time needed: about 1.5 hours for the first environment, 30 minutes for the second.

## 0. Decisions to make first (≈ 10 min)

| Decision | Default in the repo | Change in |
| --- | --- | --- |
| Product name / domain | "Homie", `*.web.app` | `index.html`, `infra/main/envs/prod.tfvars` (`app_domains`) |
| Project ids | `homie-staging`, `homie-prod` | `.firebaserc`, `infra/main/envs/*.tfvars` |
| Region | `europe-west1` (Belgium) for data, Vertex `eu` for Claude | `infra/main/variables.tf`, function param `CLAUDE_REGION` |
| GCP organization | Personal projects work. For a company, create a Cloud Identity / Workspace organization and put both projects in a `homie` folder: org policies, central billing, and you can give staff access without sharing your personal account. | console |

## 1. Create the two projects (≈ 10 min, owner)

For each of `homie-staging` and `homie-prod`:

1. <https://console.firebase.google.com> → **Add project** → choose "add Firebase to an existing
   Google Cloud project" if you created it in the Cloud console (preferred with an organization),
   or let Firebase create it. Disable Google Analytics for now (you'll add analytics with consent later).
2. **Upgrade to Blaze** (bottom left) and link your existing billing account. Functions, Identity
   Platform and Vertex AI need it.

## 2. Enable Claude in Vertex AI Model Garden (≈ 5 min per project, owner)

Vertex AI needs a one-time enablement per model per project; Terraform cannot accept the terms.

1. Cloud console → **Vertex AI → Model Garden** → search **Claude Opus 5.5** → **Enable** and accept
   the terms. Repeat for **Claude Opus 4.8** (the fallback when a request is refused).
2. Check the model is offered in the `eu` region (the function param `CLAUDE_REGION`). If it is not
   listed for `eu`, set `CLAUDE_REGION=global` in `functions/.env.<project-id>` and note that in
   the privacy policy (processing may leave the EU).
3. **Quotas**: Vertex AI → Quotas → filter on the Anthropic model → request enough
   tokens-per-minute for launch (start with what the console offers; the per-user daily limit in
   `functions/src/policy.ts` bounds the cost).

## 3. Terraform bootstrap (≈ 15 min per project, owner, Cloud Shell)

Same procedure as Moe's Garden (`infra/bootstrap.sh` downloads a checksum-verified Terraform):

```sh
gh auth login
gh repo clone ArnoutVerboven/homie && cd homie
PROJECT=homie-staging infra/bootstrap.sh   # type "yes" at the plan
PROJECT=homie-prod    infra/bootstrap.sh
```

It creates the state bucket, the `terraform-ci` (main only) and `terraform-plan` (read-only)
service accounts, the GitHub Workload Identity pool and a monthly budget (€200 by default, set
`budget_amount`), and prints the variables for step 4.

### Who may do what

| Account | Can | Google accepts it from |
| --- | --- | --- |
| `terraform-ci` | change anything in the project | workflow runs on `main` |
| `terraform-plan` | read the project and the state | any branch / pull request |
| `firebase-deploy` | publish Hosting, rules, indexes, functions; no user data | staging: `main`; prod: GitHub environment `production` |
| `homie-functions` | call Claude, read/write Firestore, read uploads | runtime only |

## 4. GitHub environments (≈ 10 min)

Repository → **Settings → Environments**:

1. Create **staging** and **production**.
2. On **production**: add yourself under *Required reviewers*, and *Deployment branches* = `main`
   plus release tags. (Pull-request Terraform plans for production then also wait for a click.)
3. In each environment add the **variables** printed by the bootstrap for that project, plus:
   - `FIREBASE_PROJECT_ID` = `homie-staging` / `homie-prod`
   - `GCP_DEPLOY_SERVICE_ACCOUNT` = `firebase-deploy@<project>.iam.gserviceaccount.com`
   - `ALERT_EMAIL` (optional) = where function-error alerts go

None of these are secrets; they only work for workflows of this repository.

## 5. First apply (≈ 15 min)

1. Merge this branch to `main` (or run **Actions → Infra → Run workflow** on main). The Infra
   workflow applies staging, then waits for your approval for production.
2. Copy the `web_config` output of each apply into `.env.staging` and `.env.production`
   (public values; commit them).
3. Things Terraform does not do, in the Firebase console of each project:
   - **Authentication → Sign-in method**: enable **Google** (and **Apple** for iOS users later).
     Phone (SMS) MFA is enabled by Terraform; set the SMS region policy to Belgium/EU only.
   - **Authentication → Templates**: e-mail sender name and the sign-in link text (NL/FR/EN).
   - Google Cloud console → **APIs & Services → Credentials** → *Web client (auto created by Google
     Service)*: add `https://<project>.web.app` and `https://<project>.web.app/__/auth/handler`
     (or your custom domain) as origin / redirect URI.
4. Push anything to `main`: CI deploys to staging. Open `https://homie-staging.web.app`.
5. Production: **Actions → Deploy → Run workflow → production**, approve.

## 6. Custom domain (≈ 15 min + DNS wait)

Hosting → **Add custom domain** (e.g. `app.<yourdomain>`), add the DNS records. Then add the
domain to `app_domains` in `infra/main/envs/prod.tfvars` (sign-in, App Check and Storage CORS
follow), and set `VITE_FIREBASE_AUTH_DOMAIN` to it.

## 7. App Check enforcement (after a week of real traffic)

App Check starts *unenforced*. When **App Check → APIs** shows nearly all requests verified, add
the services to `app_check_enforced` in `prod.tfvars` and set the function param
`ENFORCE_APP_CHECK=true`.

## 8. Before the first real customer (not engineering, but blocking)

- **Safety review**: have a certified electrician review `src/domain/safety.ts`,
  `src/domain/playbooks.ts` and the diagnosis prompt (`functions/src/prompt.ts`) against the AREI.
  Document the review (docs/safety.md §6).
- **Legal**: terms of use (guidance, not a professional inspection; liability limits), privacy
  policy (GDPR: photos of the home, location, AI processing in the EU), DPA with Google covers
  Vertex AI. Consider professional liability insurance.
- **Competence verification**: a back-office step to verify BA4/BA5 certificates before setting
  `competenceVerified` (until then every user is treated as a homeowner).
- **Electrician network**: escalations end in a hand-over note; decide whether you route them to
  partner electricians (and how they get access to the twin: the `electrician` member role).

## Costs to expect

| Item | Rough monthly cost |
| --- | --- |
| Hosting, Firestore, Storage, Functions at early scale | € 0–30 |
| Identity Platform | free up to 50k monthly active users (SMS MFA billed per message) |
| Claude (diagnosis): ~10–30 model steps per diagnosis | a few € cents to tens of cents per step depending on context; cache hits on the system prompt cut this |
| Claude (extraction): one call per uploaded page/photo | similar per upload |
| Budget alert | €200 default, e-mails at 50/90/100 % |

Check current Vertex AI prices for Claude before launch; the daily per-user limits in
`functions/src/policy.ts` are the hard stop.
