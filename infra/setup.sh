#!/usr/bin/env bash
# Homie, everything in one go (docs/setup.md). Run in Google Cloud Shell:
#
#   the "Open in Cloud Shell" link in docs/setup.md, then: infra/setup.sh
#
# What it does, each step safe to run again:
#   1. creates a new project homie-xxxx (or uses PROJECT=...), links the billing account that
#      pays for moes-gardens (or BILLING=...);
#   2. Terraform: state bucket, keyless GitHub login, the €25 hard cap (infra/bootstrap), then
#      Firebase, Firestore, Storage, Hosting, App Check, service accounts (infra/main);
#   3. puts you on the AI allowlist and sets the AI budget (aiConfig/global);
#   4. sets the GitHub repository variables and starts the first deploy.
# Afterwards: enable Google sign-in in the Firebase console (the link is printed at the end).
set -euo pipefail

REPO="${REPO:-ArnoutVerboven/homie}"
REGION="europe-west1"
AI_BUDGET_EUR="${AI_BUDGET_EUR:-10}"
# Hard cap for the whole project (ADR-011): AI off at 90 %, billing unlinked at 100 %.
BUDGET_EUR="${BUDGET_EUR:-25}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SAVED="$HOME/.homie-project"

# In Cloud Shell, always run the newest setup from main (typing git commands on a phone is no fun).
if [ "${CLOUD_SHELL:-}" = "true" ] && [ -z "${HOMIE_UPDATED:-}" ] && git -C "$HERE" remote get-url origin >/dev/null 2>&1; then
  if git -C "$HERE" fetch -q origin main && [ "$(git -C "$HERE" rev-parse HEAD)" != "$(git -C "$HERE" rev-parse origin/main)" ]; then
    echo "Updating to the newest setup from GitHub…"
    git -C "$HERE" reset -q --hard origin/main
    HOMIE_UPDATED=1 exec bash "$HERE/setup.sh" "$@"
  fi
fi

say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
need() { command -v "$1" >/dev/null || { echo "Missing $1. Run this in Google Cloud Shell (shell.cloud.google.com)." >&2; exit 1; }; }
need gcloud
need curl
need unzip
need python3

# --- GitHub CLI ---------------------------------------------------------------------------------
if ! command -v gh >/dev/null; then
  say "Installing the GitHub CLI"
  GH_V="2.83.1"
  GH_DIR="$(mktemp -d)"
  curl -fsSL "https://github.com/cli/cli/releases/download/v${GH_V}/gh_${GH_V}_linux_amd64.tar.gz" | tar -xz -C "$GH_DIR"
  export PATH="$GH_DIR/gh_${GH_V}_linux_amd64/bin:$PATH"
fi
if ! gh auth status -h github.com >/dev/null 2>&1; then
  say "Log in to GitHub (type the code it shows at github.com/login/device)"
  gh auth login -h github.com -p https -w
fi

# --- Terraform (Cloud Shell's 1.5.7 is too old) ---------------------------------------------------
TF_WANT="1.17.1"
version_of() { "$1" version 2>/dev/null | sed -n '1s/^Terraform v\([0-9][0-9.]*\).*/\1/p'; }
new_enough() { [ -n "$1" ] && [ "$(printf '%s\n1.7.0\n' "$1" | sort -V | head -1)" = "1.7.0" ]; }
TF="$(command -v terraform || true)"
FOUND="${TF:+$(version_of "$TF")}"
if ! new_enough "$FOUND"; then
  TF_DIR="$(mktemp -d)"
  say "Downloading Terraform $TF_WANT"
  base="https://releases.hashicorp.com/terraform/$TF_WANT"
  zip="terraform_${TF_WANT}_linux_amd64.zip"
  curl -fsSLo "$TF_DIR/$zip" "$base/$zip"
  curl -fsSLo "$TF_DIR/sums" "$base/terraform_${TF_WANT}_SHA256SUMS"
  (cd "$TF_DIR" && grep " $zip\$" sums | sha256sum -c --quiet -)
  unzip -q -o "$TF_DIR/$zip" terraform -d "$TF_DIR"
  TF="$TF_DIR/terraform"
fi
tf() { "$TF" "$@"; }

# --- 1. Project and billing ----------------------------------------------------------------------
EMAIL="$(gcloud config get-value account 2>/dev/null | tr 'A-Z' 'a-z')"
[ -n "$EMAIL" ] || { echo "Not logged in to gcloud. Run: gcloud auth login" >&2; exit 1; }
PROJECT="${PROJECT:-$(cat "$SAVED" 2>/dev/null || true)}"
if [ -z "$PROJECT" ]; then PROJECT="homie-$(head -c 3 /dev/urandom | od -An -tx1 | tr -d ' \n')"; fi
echo "$PROJECT" > "$SAVED"

say "Project $PROJECT (as $EMAIL)"
if ! gcloud projects describe "$PROJECT" >/dev/null 2>&1; then
  gcloud projects create "$PROJECT" --name="Homie"
fi
gcloud config set project "$PROJECT" >/dev/null

BILLING="${BILLING:-$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' | sed 's#billingAccounts/##')}"
if [ -z "$BILLING" ]; then
  BILLING="$(gcloud billing projects describe moes-gardens --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##' || true)"
  [ -n "$BILLING" ] || BILLING="$(gcloud billing accounts list --filter=open=true --format='value(name)' --limit=1 | sed 's#billingAccounts/##')"
  [ -n "$BILLING" ] || { echo "No open billing account found. Create one at console.cloud.google.com/billing, then run again." >&2; exit 1; }
  if ! gcloud billing projects link "$PROJECT" --billing-account="$BILLING" >/dev/null; then
    echo >&2
    echo "Could not link billing. \"Cloud billing quota exceeded\" means the billing account already has" >&2
    echo "its maximum number of projects. Free a slot: open" >&2
    echo "  https://console.cloud.google.com/billing/$BILLING/manage" >&2
    echo "and on a project you no longer use tap ⋮ → Disable billing. Then run this script again." >&2
    exit 1
  fi
fi
echo "Billing account $BILLING."

# Terraform reads the project before it can enable anything, and with user_project_override
# every call is billed to this project: these APIs must be on first.
say "Enabling the APIs Terraform needs to start"
gcloud services enable cloudresourcemanager.googleapis.com serviceusage.googleapis.com iam.googleapis.com \
  cloudbilling.googleapis.com billingbudgets.googleapis.com storage.googleapis.com pubsub.googleapis.com

# Freshly enabled APIs can take a few minutes to answer: retry Terraform instead of failing.
apply() {
  for wait in 0 60 120 180; do
    [ "$wait" = 0 ] || { echo "Google is still switching APIs on; retrying in $wait s…"; sleep "$wait"; }
    tf apply -input=false -auto-approve "$@" && return 0
  done
  return 1
}

# --- 2. Terraform -------------------------------------------------------------------------------
say "Terraform: foundation (state bucket, GitHub login, budget alert)"
BUCKET="${PROJECT}-tfstate"
cd "$HERE/bootstrap"
VARS=(-var "project_id=$PROJECT" -var "billing_account=$BILLING" -var "github_repo=$REPO" -var "budget_amount=$BUDGET_EUR")
# A local state file means an earlier first run stopped half-way: finish it locally, then move
# the state into the bucket.
if [ ! -s terraform.tfstate ] && gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1; then
  tf init -input=false -reconfigure -backend-config="bucket=$BUCKET" >/dev/null
  apply "${VARS[@]}"
else
  printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
  trap 'rm -f "$HERE/bootstrap/backend_override.tf"' EXIT
  tf init -input=false -reconfigure >/dev/null
  apply "${VARS[@]}"
  rm -f backend_override.tf
  tf init -input=false -migrate-state -force-copy -backend-config="bucket=$BUCKET" >/dev/null
  rm -f terraform.tfstate terraform.tfstate.backup
fi
GH_VARS="$(tf output -json github_variables)"

say "Terraform: the app (Firebase, Firestore, Storage, Hosting, App Check, service accounts)"
cd "$HERE/main"
tf init -input=false -reconfigure -backend-config="bucket=$BUCKET" >/dev/null
MAIN_VARS=(-var "project_id=$PROJECT" -var "github_repo=$REPO" -var "alert_email=$EMAIL")
apply "${MAIN_VARS[@]}"
WEB="$(tf output -json web_config)"
DEPLOY_SA="$(tf output -raw deploy_service_account)"

# --- 3. AI access and budget --------------------------------------------------------------------
say "AI: allowlist $EMAIL, monthly budget €$AI_BUDGET_EUR"
TOKEN="$(gcloud auth print-access-token)"
FS="https://firestore.googleapis.com/v1/projects/$PROJECT/databases/(default)/documents"
fs_create() { # path json: creates the document only if it does not exist yet
  curl -fsS -o /dev/null -w '' -X PATCH "$FS/$1?currentDocument.exists=false" \
    -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $PROJECT" -H 'Content-Type: application/json' -d "$2" ||
    echo "  ($1 already exists, left as is)"
}
fs_create "allowlist/$EMAIL" '{"fields":{"note":{"stringValue":"owner (infra/setup.sh)"}}}'
fs_create "aiConfig/global" "{\"fields\":{\"enabled\":{\"booleanValue\":true},\"budgetEur\":{\"doubleValue\":$AI_BUDGET_EUR},\"allAccounts\":{\"booleanValue\":false}}}"

# --- 4. GitHub ----------------------------------------------------------------------------------
say "GitHub: repository variables on $REPO"
setvar() { gh variable set "$1" --repo "$REPO" --body "$2" >/dev/null && echo "  $1"; }
setvar FIREBASE_PROJECT_ID "$PROJECT"
setvar GCP_DEPLOY_SERVICE_ACCOUNT "$DEPLOY_SA"
setvar ALERT_EMAIL "$EMAIL"
for json in "$GH_VARS" "$WEB"; do
  while IFS=$'\t' read -r k v; do
    [ "$k" = "VITE_FIREBASE_PROJECT_ID" ] || setvar "$k" "$v"
  done < <(printf '%s' "$json" | python3 -c 'import json,sys; [print(f"{k}\t{v}") for k,v in json.load(sys.stdin).items()]')
done

say "GitHub: first deploy"
if gh workflow run deploy.yml --repo "$REPO" --ref main; then
  echo "  Follow it: https://github.com/$REPO/actions/workflows/deploy.yml"
else
  echo "  Could not start it (is the pull request merged into main?). Start it later: Actions → Deploy → Run workflow."
fi

cat <<EOF

✅ Done. Hard cap: €$BUDGET_EUR/month for the whole project (AI off at 90 %, billing cut at 100 %),
   and €$AI_BUDGET_EUR/month for AI.
   Two taps left:
   1. Switch on Google sign-in (Get started → Google → Enable → Save):
      https://console.firebase.google.com/project/$PROJECT/authentication/providers
   2. When the deploy is green (~5 min), open the app:
      https://$PROJECT.web.app

   AI switch, budget and allowlist live in Firestore:
      https://console.firebase.google.com/project/$PROJECT/firestore/databases/-default-/data/~2FaiConfig~2Fglobal
EOF
