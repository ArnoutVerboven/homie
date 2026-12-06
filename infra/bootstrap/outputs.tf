output "state_bucket" {
  description = "Bucket that holds the Terraform state of both configurations."
  value       = google_storage_bucket.tfstate.name
}

output "github_variables" {
  description = "Set these as GitHub repository variables (Settings → Secrets and variables → Actions → Variables)."
  value = {
    GCP_WORKLOAD_IDENTITY_PROVIDER     = google_iam_workload_identity_pool_provider.github.name
    GCP_TERRAFORM_SERVICE_ACCOUNT      = google_service_account.terraform.email
    GCP_TERRAFORM_PLAN_SERVICE_ACCOUNT = google_service_account.terraform_plan.email
    GCP_TFSTATE_BUCKET                 = google_storage_bucket.tfstate.name
  }
}
