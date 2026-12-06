output "web_config" {
  description = "Public web config, set as GitHub repository variables by infra/setup.sh (not secrets)."
  value = {
    VITE_FIREBASE_API_KEY           = data.google_firebase_web_app_config.this.api_key
    VITE_FIREBASE_AUTH_DOMAIN       = "${var.project_id}.web.app"
    VITE_FIREBASE_PROJECT_ID        = var.project_id
    VITE_FIREBASE_APP_ID            = google_firebase_web_app.this.app_id
    VITE_FIREBASE_STORAGE_BUCKET    = google_storage_bucket.evidence.name
    VITE_FIREBASE_APPCHECK_SITE_KEY = google_recaptcha_enterprise_key.web.name
  }
}

output "deploy_service_account" {
  description = "GitHub variable GCP_DEPLOY_SERVICE_ACCOUNT."
  value       = google_service_account.deploy.email
}

output "functions_service_account" {
  value = google_service_account.functions.email
}
