# Variable values tfsec scans staging with: the target state after the
# custom-domain rollout (phase B), not the phase-A defaults. No secrets here.
# Used by infra/codebuild/ci/terraform.yml; Terraform itself never reads it.
custom_domain_enabled  = true
origin_verify_enforced = true
