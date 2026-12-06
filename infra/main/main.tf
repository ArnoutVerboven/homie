# Homie's project as code (docs/setup.md). Greenfield: Terraform creates every resource. App code,
# rules and functions deploy through .github/workflows/deploy.yml; Terraform owns the project
# around them. Data stays in the EU (europe-west1; Claude in the Vertex "eu" multi-region).

locals {
  services = [
    "aiplatform.googleapis.com",
    "apikeys.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudbuild.googleapis.com",
    "cloudfunctions.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "eventarc.googleapis.com",
    "firebase.googleapis.com",
    "firebaseappcheck.googleapis.com",
    "firebaseextensions.googleapis.com",
    "firebasehosting.googleapis.com",
    "firebaserules.googleapis.com",
    "firebasestorage.googleapis.com",
    "firestore.googleapis.com",
    "identitytoolkit.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "pubsub.googleapis.com",
    "recaptchaenterprise.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "serviceusage.googleapis.com",
    "storage.googleapis.com",
  ]
  domains = concat(["${var.project_id}.web.app", "${var.project_id}.firebaseapp.com"], var.app_domains)
}

data "google_project" "this" {}

resource "google_project_service" "apis" {
  for_each           = toset(local.services)
  service            = each.value
  disable_on_destroy = false
}

resource "google_firebase_project" "this" {
  provider   = google-beta
  project    = var.project_id
  depends_on = [google_project_service.apis]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_firebase_web_app" "this" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "Homie (${var.environment})"
  deletion_policy = "ABANDON"
  depends_on      = [google_firebase_project.this]
}

data "google_firebase_web_app_config" "this" {
  provider   = google-beta
  web_app_id = google_firebase_web_app.this.app_id
}

resource "google_firebase_hosting_site" "default" {
  provider = google-beta
  project  = var.project_id
  site_id  = var.project_id
  app_id   = google_firebase_web_app.this.app_id
}

# --- Firestore: the twins, faults, diagnoses (audit trail) ---------------------------------------

resource "google_firestore_database" "default" {
  name                              = "(default)"
  location_id                       = var.region
  type                              = "FIRESTORE_NATIVE"
  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_ENABLED"
  delete_protection_state           = "DELETE_PROTECTION_ENABLED"
  deletion_policy                   = "ABANDON"
  depends_on                        = [google_project_service.apis]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_firestore_backup_schedule" "daily" {
  database  = google_firestore_database.default.name
  retention = var.environment == "prod" ? "2419200s" : "604800s" # 28 days / 7 days
  daily_recurrence {}
}

# Usage counters only matter for a few days.
resource "google_firestore_field" "usage_ttl" {
  database   = google_firestore_database.default.name
  collection = "usage"
  field      = "expireAt"
  ttl_config {}
  index_config {}
}

# --- Storage: evidence uploads (photos, diagrams, inspection reports, scans) ---------------------

resource "google_storage_bucket" "evidence" {
  name                        = "${var.project_id}-evidence"
  location                    = upper(var.region)
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  versioning {
    enabled = true
  }
  soft_delete_policy {
    retention_duration_seconds = 604800
  }
  cors {
    origin          = [for d in local.domains : "https://${d}"]
    method          = ["GET"]
    response_header = ["Content-Type"]
    max_age_seconds = 3600
  }
  depends_on = [google_project_service.apis]
}

resource "google_firebase_storage_bucket" "evidence" {
  provider  = google-beta
  project   = var.project_id
  bucket_id = google_storage_bucket.evidence.name
}

# --- Authentication: Identity Platform (MFA, blocking functions, SLA, audit logs) ----------------

resource "google_identity_platform_config" "auth" {
  autodelete_anonymous_users = true
  authorized_domains         = concat(local.domains, var.environment == "staging" ? ["localhost"] : [])
  sign_in {
    allow_duplicate_emails = false
    email {
      enabled           = true
      password_required = false # e-mail link sign-in
    }
  }
  mfa {
    state             = "ENABLED" # optional per user; required for staff and electricians in the app
    enabled_providers = ["PHONE_SMS"]
  }
  depends_on = [google_project_service.apis]
}
# Google and Apple sign-in need OAuth client ids/secrets: add them in the console
# (Authentication → Sign-in method), see docs/setup.md §5.

# --- App Check: only the real app may call Firestore, Storage, Auth and the AI functions ---------

resource "google_recaptcha_enterprise_key" "web" {
  display_name = "Homie web ${var.environment} (App Check)"
  web_settings {
    integration_type  = "SCORE"
    allow_all_domains = false
    allowed_domains   = local.domains
  }
  depends_on = [google_project_service.apis]
}

resource "google_firebase_app_check_recaptcha_enterprise_config" "web" {
  provider  = google-beta
  project   = var.project_id
  app_id    = google_firebase_web_app.this.app_id
  site_key  = google_recaptcha_enterprise_key.web.name
  token_ttl = "86400s"
}

resource "google_firebase_app_check_service_config" "services" {
  provider         = google-beta
  for_each         = toset(["firestore.googleapis.com", "firebasestorage.googleapis.com", "identitytoolkit.googleapis.com"])
  project          = var.project_id
  service_id       = each.value
  enforcement_mode = contains(var.app_check_enforced, each.value) ? "ENFORCED" : "UNENFORCED"
  depends_on       = [google_firebase_app_check_recaptcha_enterprise_config.web]
}
