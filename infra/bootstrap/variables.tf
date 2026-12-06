variable "project_id" {
  description = "The Firebase / Google Cloud project."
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
  description = "Billing account id (XXXXXX-XXXXXX-XXXXXX) for the budget alert; empty skips it. setup.sh fills it in."
  type        = string
  default     = ""
}

variable "budget_amount" {
  description = "Monthly hard cap for the whole project: e-mails at 50/90 %, AI off at 90 %, billing unlinked at 100 % (ADR-011)."
  type        = number
  default     = 25
}

variable "budget_currency" {
  description = "Currency of the billing account."
  type        = string
  default     = "EUR"
}
