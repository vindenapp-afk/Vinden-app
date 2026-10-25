# AWS: torn down, archived

**Nothing is deployed on AWS.** Staging (live from 15 Oct 2026) and production (v1.0.0, live from 18 Oct) were destroyed on 25 Oct 2026: the app is not ready for users and the two environments cost about $20 a day. All data was discarded on purpose (QA test data only).

The Terraform, the CodeBuild buildspecs, the deploy scripts and the full runbook were then removed from the working tree. They are not lost: they sit in git under the tag `aws-infra-archive-2026-10-25`.

```
git show aws-infra-archive-2026-10-25:docs/deployment/aws.md            # the full runbook
git checkout aws-infra-archive-2026-10-25 -- infra/terraform infra/codebuild scripts/aws docs/deployment/aws.md   # bring the files back
```

## What is still in the AWS account
Only the bootstrap (account 756148745844, ap-south-1), about $1 to $2 a month: KMS key `alias/hatch-audit` (root-only to delete), CloudTrail trail `hatch-audit` and its bucket, GuardDuty, the Terraform state bucket `hatch-tfstate-756148745844` and lock table `hatch-terraform-locks`, SNS `hatch-security-alerts`, budget `hatch-monthly`, IAM user `vinden-admin`, and the old role `hatch-github-deploy` with the GitHub OIDC provider (its removal was never applied). The promotional credits stay available while the account is open. The local record of the bootstrap resources is the state file kept on the operator machine (`.local/tfstate-backups/bootstrap-20261025-final.tfstate`).

## Bringing it back
1. Restore the files from the tag (command above). Sign in as `vinden-admin`; if the bootstrap was released too, run it again as root first.
2. `node scripts/aws/tf.mjs init|plan|apply staging`, then production. Push images first (`-target=module.ecr`), pass the image digests as `TF_VAR_api_image_digest` and `TF_VAR_ai_image_digest`.
3. On a brand-new environment apply once with `-var origin_verify_enforced=false` until the CloudFront header exists, then leave it on (the code defaults it to `true`).
4. Refill the app secret (`secret-set.mjs`): `JWT_SECRET`, database and Redis URLs from the outputs, the SES SMTP URL, provider keys, `CORS_ORIGINS`. The old values are gone.
5. Run the migration task, deploy web, publish the DNS records from `terraform output dns_records`, and approve the CodeConnections link.
6. SES production access is an account setting and survived. The `vindenapp.com` identity was destroyed with staging, so publish the new DKIM records.
7. Pull-request CI no longer lives on AWS; it is GitHub Actions (`.github/workflows`, locally `scripts/ci/local.sh`).

## Remember for the next deploy
- `api.<domain>` is CloudFront's origin only; clients use `https://app.<domain>/api/v1` (relative `/api/v1` on the web).
- `google_web_client_id` (Terraform) feeds `VITE_GOOGLE_CLIENT_ID` in the web build and defaults to empty: web Google sign-in was never configured.
- ECS Container Insights was the biggest CloudWatch cost (about $55 a month) but the `no_running_tasks` alarms and the worker backlog autoscaling read `RunningTaskCount` from it. Move them to other metrics before switching it off.
- Measured on 24 Oct with no users: ECS 1 to 3% CPU, RDS 4 to 5%, Redis under 1%. The lean sizes in the code (Redis `t4g.micro`, staging api and worker 0.25 vCPU) reflect that; resize in steps once real traffic exists.
- iOS is unverified: the WebSocket `Origin` behaviour was only confirmed for React Native on Android.

## Lessons from the teardown
- **Order:** production first, then staging. Staging owned the `vindenapp.com` SES identity and the only pull-request CI project.
- **RDS:** production had deletion protection and a final snapshot; apply `db_deletion_protection=false` first.
- **Blockers:** ECR repositories (`force_delete = false`, untagged child manifests need a second pass) and versioned S3 buckets (empty every version and delete marker; pass the delete list to the CLI as a file, a long list overflows the Windows command-line limit).
- **Leftovers Terraform does not manage:** CloudWatch log groups the services created, ACTIVE ECS task-definition revisions, Secrets Manager secrets (force-delete them or the name stays reserved for 30 days).
- **Plan with the digests held in state** and `origin_verify_enforced=true`, or the plan shows task-definition replacements and a reopened ALB.
- **Outside AWS:** remove the GoDaddy records (ACM validation, app, api, media, the staging names, the SES DKIM, `_amazonses` and `mail-staging` records) so no dangling CNAME can be claimed; keep the mailbox MX, SPF and DMARC and the Vercel `www`; uninstall the AWS Connector GitHub app.
- **The audit trail is tamper-proof against `vinden-admin`:** deleting the trail bucket and the KMS key needs the root user (a key pending deletion is not billed). Delete `vinden-admin` last.
