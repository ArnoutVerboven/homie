variable "project_id" {
  description = "The environment's Firebase / Google Cloud project."
  type        = string
}

variable "environment" {
  description = "staging or prod."
  type        = string
  validation {
    condition     = contains(["staging", "prod"], var.environment)
    error_message = "staging or prod"
  }
}

variable "region" {
  description = "Region for Firestore, Storage and Functions (EU, GDPR)."
  type        = string
  default     = "europe-west1"
}

variable "github_repo" {
  description = "owner/name of the repository whose workflows may deploy."
  type        = string
  default     = "ArnoutVerboven/homie"
}

variable "github_pool" {
  description = "Workload Identity pool created by infra/bootstrap."
  type        = string
  default     = "github"
}

variable "deploy_principal" {
  description = "Who may act as firebase-deploy, relative to the pool: staging deploys from main, prod from the GitHub 'production' environment (with required reviewers)."
  type        = string
}

variable "app_domains" {
  description = "Domains the app is served from (sign-in authorized domains and App Check). The <project>.web.app and .firebaseapp.com domains are added automatically."
  type        = list(string)
  default     = []
}

variable "app_check_enforced" {
  description = "Services that reject requests without a valid App Check token. Enforce only after the console shows real traffic as verified."
  type        = list(string)
  default     = []
}

variable "alert_email" {
  description = "Where operational alerts go (empty: console only)."
  type        = string
  default     = ""
}
