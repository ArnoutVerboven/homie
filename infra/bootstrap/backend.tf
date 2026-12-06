terraform {
  # The bucket is created by this configuration; bootstrap.sh starts with local state and moves
  # it here after the first apply, then passes -backend-config="bucket=<project>-tfstate".
  backend "gcs" {
    prefix = "bootstrap"
  }
}
