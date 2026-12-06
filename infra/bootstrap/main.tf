# One-time foundation of the project (docs/setup.md): the state bucket, a service
# account for Terraform, keyless GitHub login (Workload Identity Federation) and a budget alert.
# Applied by infra/setup.sh from Cloud Shell.
# Adapted from Moe's Garden's infra/bootstrap.

locals {
  services = [
    "billingbudgets.googleapis.com",
    "cloudbilling.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "pubsub.googleapis.com",
    "serviceusage.googleapis.com",
    "storage.googleapis.com",
    "sts.googleapis.com",
  ]
  # What the main configuration manages: APIs, Firebase, Hosting, Firestore, IAM bindings and
  # the deploy service account with its keyless GitHub login. Role Administrator is for the
  # custom role that lets previews register their sign-in domain (editor cannot create roles).
  terraform_roles = [
    "roles/editor",
    "roles/firebase.admin",
    "roles/iam.roleAdmin",
    "roles/iam.serviceAccountAdmin",
    "roles/resourcemanager.projectIamAdmin",
    "roles/serviceusage.serviceUsageAdmin",
  ]
  # Pull request plans only read: the project, IAM policies and the API key, never secrets.
  plan_roles = [
    "roles/iam.securityReviewer",
    "roles/serviceusage.apiKeysViewer",
    "roles/viewer",
  ]
}

data "google_project" "this" {}

resource "google_project_service" "bootstrap" {
  for_each           = toset(local.services)
  service            = each.value
  disable_on_destroy = false
}

resource "google_storage_bucket" "tfstate" {
  name                        = "${var.project_id}-tfstate"
  location                    = upper(var.region)
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  versioning {
    enabled = true
  }

  # Keep the last 10 versions of the state for 30 days, enough to roll back a bad apply.
  lifecycle_rule {
    condition {
      num_newer_versions = 10
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = 30
    }
    action {
      type = "Delete"
    }
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.bootstrap]
}

resource "google_service_account" "terraform" {
  account_id   = "terraform-ci"
  display_name = "Terraform (GitHub Actions)"
  description  = "Runs infra/main from GitHub Actions through Workload Identity Federation."
  depends_on   = [google_project_service.bootstrap]
}

resource "google_project_iam_member" "terraform" {
  for_each = toset(local.terraform_roles)
  project  = var.project_id
  role     = each.value
  member   = google_service_account.terraform.member
}

resource "google_storage_bucket_iam_member" "terraform_state" {
  bucket = google_storage_bucket.tfstate.name
  role   = "roles/storage.objectAdmin"
  member = google_service_account.terraform.member
}

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.bootstrap]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "GitHub OIDC"

  attribute_mapping = {
    "google.subject"             = "assertion.sub"
    "attribute.repository"       = "assertion.repository"
    "attribute.repository_owner" = "assertion.repository_owner"
    "attribute.ref"              = "assertion.ref"
  }
  # Only tokens minted for this repository are accepted at all.
  attribute_condition = "assertion.repository == '${var.github_repo}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# Only workflow runs on main may act as terraform-ci (it can change anything in the project);
# the pool provider already rejects tokens from other repositories.
resource "google_service_account_iam_member" "github_runs_terraform" {
  service_account_id = google_service_account.terraform.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.ref/refs/heads/main"
}

# Read-only account for plans on pull requests and other branches (any ref of this repository).
resource "google_service_account" "terraform_plan" {
  account_id   = "terraform-plan"
  display_name = "Terraform plan (GitHub Actions)"
  description  = "Read-only: plans infra/main on pull requests. Cannot apply."
  depends_on   = [google_project_service.bootstrap]
}

resource "google_project_iam_member" "terraform_plan" {
  for_each = toset(local.plan_roles)
  project  = var.project_id
  role     = each.value
  member   = google_service_account.terraform_plan.member
}

# Reads the state; plans run with -lock=false, so it never writes to the bucket.
resource "google_storage_bucket_iam_member" "terraform_plan_state" {
  bucket = google_storage_bucket.tfstate.name
  role   = "roles/storage.objectViewer"
  member = google_service_account.terraform_plan.member
}

resource "google_service_account_iam_member" "github_plans_terraform" {
  service_account_id = google_service_account.terraform_plan.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}

# Blaze has no spending cap of its own. This budget e-mails the billing admins at 50/90/100 % and
# publishes the spend to the budget-alerts topic, where the budgetGuard function enforces the
# hard cap: AI off at 90 %, billing unlinked from the project at 100 % (ADR-011).
resource "google_pubsub_topic" "budget_alerts" {
  name       = "budget-alerts"
  depends_on = [google_project_service.bootstrap]
}

resource "google_billing_budget" "monthly" {
  count           = var.billing_account == "" ? 0 : 1
  billing_account = var.billing_account
  display_name    = "${var.project_id} monthly"

  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
  }

  amount {
    specified_amount {
      currency_code = var.budget_currency
      units         = tostring(var.budget_amount)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }

  all_updates_rule {
    pubsub_topic = google_pubsub_topic.budget_alerts.id
  }

  depends_on = [google_project_service.bootstrap]
}
