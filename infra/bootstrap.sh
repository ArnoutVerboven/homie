#!/usr/bin/env bash
# One-time setup of the Terraform foundation (docs/setup.md). Run from Cloud Shell, logged in as
# the project owner, after the project is on the Blaze plan:
#
#   PROJECT=homie-staging infra/bootstrap.sh
#
# Safe to run again: later runs only apply changes to infra/bootstrap.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT=homie-staging or PROJECT=homie-prod}"
BUCKET="${PROJECT}-tfstate"
cd "$(dirname "$0")/bootstrap"

need() { command -v "$1" >/dev/null || { echo "Missing $1 (Cloud Shell has it preinstalled)." >&2; exit 1; }; }
need gcloud
need curl
need unzip

# Cloud Shell ships Terraform 1.5.7 (the last MPL release). Use a recent, checksum-verified
# Terraform from HashiCorp in a temporary folder unless a new enough one is already installed.
TF_WANT="1.17.1"
version_of() { "$1" version 2>/dev/null | sed -n '1s/^Terraform v\([0-9][0-9.]*\).*/\1/p'; }
new_enough() { [ -n "$1" ] && [ "$(printf '%s\n1.7.0\n' "$1" | sort -V | head -1)" = "1.7.0" ]; }
TF="$(command -v terraform || true)"
FOUND="${TF:+$(version_of "$TF")}"
if ! new_enough "$FOUND"; then
  TF_DIR="$(mktemp -d)"
  echo "Downloading Terraform $TF_WANT (installed: ${FOUND:-none})."
  base="https://releases.hashicorp.com/terraform/$TF_WANT"
  zip="terraform_${TF_WANT}_linux_amd64.zip"
  curl -fsSLo "$TF_DIR/$zip" "$base/$zip"
  curl -fsSLo "$TF_DIR/sums" "$base/terraform_${TF_WANT}_SHA256SUMS"
  (cd "$TF_DIR" && grep " $zip\$" sums | sha256sum -c --quiet -)
  unzip -q -o "$TF_DIR/$zip" terraform -d "$TF_DIR"
  TF="$TF_DIR/terraform"
fi
terraform() { "$TF" "$@"; }
echo "Using $("$TF" version | head -1)."

gcloud config set project "$PROJECT" >/dev/null
BILLING="$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' | sed 's#billingAccounts/##')"
if [ -z "$BILLING" ]; then
  echo "No billing account is linked to $PROJECT. Upgrade it to Blaze first (docs/setup.md)." >&2
  exit 1
fi
echo "Project $PROJECT, billing account $BILLING."

if gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1; then
  # Already bootstrapped: the state lives in the bucket.
  terraform init -input=false -reconfigure -backend-config="bucket=$BUCKET"
  terraform apply -input=false -var "project_id=$PROJECT" -var "billing_account=$BILLING"
else
  # First run: the bucket does not exist yet, so start with local state and move it afterwards.
  printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
  trap 'rm -f backend_override.tf' EXIT
  terraform init -input=false -reconfigure
  terraform apply -input=false -var "project_id=$PROJECT" -var "billing_account=$BILLING"
  rm -f backend_override.tf
  terraform init -input=false -migrate-state -force-copy -backend-config="bucket=$BUCKET"
  rm -f terraform.tfstate terraform.tfstate.backup
fi

echo
echo "Done. Add these as GitHub repository variables"
echo "(Settings → Secrets and variables → Actions → Variables → New repository variable):"
terraform output -json github_variables |
  python3 -c 'import json, sys; [print(f"  {k} = {v}") for k, v in json.load(sys.stdin).items()]'
echo
