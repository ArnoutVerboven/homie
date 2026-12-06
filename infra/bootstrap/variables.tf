variable "project_id" {
  description = "The environment's Firebase / Google Cloud project (homie-staging or homie-prod)."
  type        = string
}

variable "region" {
  description = "Region for the state bucket; the same as the Firestore database."
  type        = string
  default     = "europe-west1"
}

variable "github_repo" {
  description = "owner/name of the only GitHub repository allowed to run Terraform."
  type        = string
  default     = "ArnoutVerboven/homie"
}

variable "billing_account" {
  description = "Billing account id (XXXXXX-XXXXXX-XXXXXX) for the budget alert; empty skips it. bootstrap.sh fills it in."
  type        = string
  default     = ""
}

variable "budget_amount" {
  description = "Monthly budget; e-mails at 50 %, 90 % and 100 %."
  type        = number
  default     = 200
}

variable "budget_currency" {
  description = "Currency of the billing account."
  type        = string
  default     = "EUR"
}
