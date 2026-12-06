terraform {
  required_version = ">= 1.7"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 8.0"
    }
  }
  # Bucket comes from infra/bootstrap: -backend-config="bucket=<project>-tfstate" (CI does).
  backend "gcs" {
    prefix = "main"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
  # Firebase and reCAPTCHA APIs bill quota to this project when run with your own credentials.
  user_project_override = true
  billing_project       = var.project_id
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
  # Firebase and reCAPTCHA APIs bill quota to this project when run with your own credentials.
  user_project_override = true
  billing_project       = var.project_id
}
