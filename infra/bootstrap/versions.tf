terraform {
  required_version = ">= 1.7"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
  # Budgets are billed to this project when run with your own (Cloud Shell) credentials.
  user_project_override = true
  billing_project       = var.project_id
}
