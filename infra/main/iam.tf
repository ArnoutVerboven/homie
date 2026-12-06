# Service accounts and who may use them (docs/setup.md §3, "Who may do what").

locals {
  # Runtime identity of the Cloud Functions: call Gemini on Vertex AI, read/write Firestore,
  # read evidence uploads, write logs. No access to Hosting, IAM or rules.
  functions_roles = [
    "roles/aiplatform.user",
    "roles/datastore.user",
    "roles/eventarc.eventReceiver",
    "roles/logging.logWriter",
    "roles/monitoring.metricWriter",
    "roles/run.invoker",
    "roles/storage.objectViewer",
  ]
  # What .github/workflows/deploy.yml needs: Hosting, rules, indexes, functions.
  deploy_roles = [
    "roles/artifactregistry.admin",
    "roles/cloudbuild.builds.editor",
    "roles/cloudfunctions.developer",
    "roles/datastore.indexAdmin",
    "roles/eventarc.developer",
    "roles/firebaseextensions.viewer",
    "roles/firebasehosting.admin",
    "roles/firebaserules.admin",
    "roles/firebasestorage.viewer",
    "roles/pubsub.editor", # functions deploy checks/creates the budget-alerts topic for budgetGuard
    "roles/run.admin",
    "roles/serviceusage.serviceUsageViewer",
  ]
  pool = "projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${var.github_pool}"
}

resource "google_service_account" "functions" {
  account_id   = "homie-functions"
  display_name = "Homie Cloud Functions"
  description  = "Runtime identity of functions/ (diagnoseStep, extractEvidence)."
}

resource "google_project_iam_member" "functions" {
  for_each = toset(local.functions_roles)
  project  = var.project_id
  role     = each.value
  member   = google_service_account.functions.member
}

resource "google_service_account" "deploy" {
  account_id   = "firebase-deploy"
  display_name = "Firebase deploy (GitHub Actions)"
  description  = "Publishes Hosting, Firestore/Storage rules, indexes and functions. Cannot read user data."
}

resource "google_project_iam_member" "deploy" {
  for_each = toset(local.deploy_roles)
  project  = var.project_id
  role     = each.value
  member   = google_service_account.deploy.member
}

resource "google_service_account_iam_member" "github_deploys" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${local.pool}/${var.deploy_principal}"
}

# firebase deploy attaches the runtime account and builds with the default compute account.
resource "google_service_account_iam_member" "deploy_acts_as_functions" {
  service_account_id = google_service_account.functions.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deploy.member
}

resource "google_service_account_iam_member" "deploy_acts_as_compute" {
  service_account_id = "projects/${var.project_id}/serviceAccounts/${data.google_project.this.number}-compute@developer.gserviceaccount.com"
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deploy.member
  depends_on         = [google_project_service.apis]
}

# Firestore-triggered functions (extractEvidence) receive events through Eventarc and Pub/Sub.
resource "google_project_service_identity" "pubsub" {
  provider   = google-beta
  service    = "pubsub.googleapis.com"
  depends_on = [google_project_service.apis]
}

resource "google_project_iam_member" "pubsub_tokens" {
  project = var.project_id
  role    = "roles/iam.serviceAccountTokenCreator"
  member  = google_project_service_identity.pubsub.member
}

# --- Hard cap (ADR-011): budget-guard may unlink billing from this project, nothing else -------

resource "google_service_account" "budget_guard" {
  account_id   = "budget-guard"
  display_name = "Budget guard"
  description  = "Runtime of the budgetGuard function: switches AI off and unlinks billing when the project budget is reached."
}

resource "google_project_iam_member" "budget_guard" {
  for_each = toset([
    "roles/billing.projectManager", # unlink billing (resourcemanager.projects.deleteBillingAssignment)
    "roles/datastore.user",         # aiConfig/global.enabled = false
    "roles/logging.logWriter",
    "roles/run.invoker", # Eventarc delivers the Pub/Sub message as this account
    "roles/eventarc.eventReceiver",
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.budget_guard.member
}

resource "google_service_account_iam_member" "deploy_acts_as_budget_guard" {
  service_account_id = google_service_account.budget_guard.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deploy.member
}

# firebase-tools also checks actAs on the App Engine default account before any functions
# deploy, even when the functions run as their own account (as in Moe's Garden).
data "google_app_engine_default_service_account" "default" {
  depends_on = [google_firebase_project.this]
}

resource "google_service_account_iam_member" "deploy_acts_as_appspot" {
  service_account_id = data.google_app_engine_default_service_account.default.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deploy.member
}

# Pull request plans send their API calls billed to this project (user_project_override), which
# needs serviceusage.services.use. The account itself comes from infra/bootstrap; read-only otherwise.
resource "google_project_iam_member" "plan_uses_services" {
  project = var.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:terraform-plan@${var.project_id}.iam.gserviceaccount.com"
}
