# Same constraint as the environments that call this module; lets the module's
# own `terraform test` (tests/) initialise the provider version they use.
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}
