# Terraform bootstrap (once per AWS account)

This root creates what every environment depends on: the remote-state bucket
and lock table, the GitHub deploy role, the budget alert, and the account
security baseline (`baseline.tf`). It uses **local state**
(`terraform.tfstate` in this folder) because the remote-state bucket does not
exist until this root has been applied.

All commands below run from the repository root in PowerShell, through the
Docker wrapper `scripts/aws/tf.mjs` (no local Terraform install). Credentials
come from your AWS CLI login; they are never written to disk by the wrapper.

### What the wrapper allows for this root

| Command | Effect | Changes |
|---|---|---|
| `bootstrap plan --var ...` | Shows what would change | Nothing (reads AWS) |
| `bootstrap apply --var ...` | Prints the plan, then **waits for you to type `yes`**; never auto-approved | AWS resources, local state |
| `bootstrap import <address> <id> --var ...` | Adopts one existing AWS object into local state. Refuses an address already in state ("Resource already managed"); does not modify the object in AWS | Local state only |
| `bootstrap state list` / `bootstrap state show <address>` | Read-only view of local state | Nothing |

Anything else is refused before Terraform runs: flags passed as an address or
ID (for example `-state-out`, `-lock=false`), module addresses, `-auto-approve`,
`state rm/mv/push`, `destroy`, and unrecognised arguments. Only
`--var name=value` pairs are accepted after the action.

### Placeholders used in this file

| Placeholder | Meaning | How to get it |
|---|---|---|
| `<ACCOUNT_ID>` / `$AccountId` | Your 12-digit AWS account ID | `$AccountId = aws sts get-caller-identity --profile vinden --query Account --output text` |
| `hatch-tfstate-<ACCOUNT_ID>` | Remote-state bucket this root creates (`local.state_bucket`) | Built from the account ID; also printed as the `state_bucket` output after apply |
| `hatch-audit-<ACCOUNT_ID>` | CloudTrail log bucket (`local.trail_bucket`) | Built from the account ID; also the `audit_trail_bucket` output |
| `YOU@EXAMPLE.COM` | Budget and alert e-mail you apply with | Your choice |

Bucket names include the account ID because S3 names are global. Define
`$AccountId` once per PowerShell session (command above) and the commands
below use it directly.

---

## 1. Adopting the existing admin user (`vinden-admin`)

The account already has the IAM user `vinden-admin`. It was created in the
console as `inden-admin` and later renamed with `aws iam update-user`; a rename
keeps the same user (same immutable UserId, password and policies).
`baseline.tf` manages that user (`var.admin_user_name`, default
`vinden-admin`) and adds it to `hatch-admins`, which carries
**AdministratorAccess**.

### What Terraform would do without an import

| Situation | Plan shows | Apply result |
|---|---|---|
| User exists, **not imported** (today) | `aws_iam_user.admin will be created` | **Fails** with `EntityAlreadyExists`. No second user is created, because IAM user names are unique. Resources without a dependency on the user (the group and its policy attachment, the trail, …) may already have been created in that run. |
| User exists, **imported** | No create for `aws_iam_user.admin`; at most an in-place update (Terraform's default tags, `force_destroy`) | Adopts the user and adds it to `hatch-admins`. |
| `admin_user_name` changed to a new name | `aws_iam_user.admin will be created` | **Creates a second administrator.** Do not do this to work around the error above. |

So: **import before the first apply.**

### What AdministratorAccess means

Membership grants full control of every service: IAM (including granting
itself more), billing, data in every bucket and database, and Terraform for
all of the account. That is why MFA must be on the user first. The audit
bucket and its KMS key deny their destructive actions to everyone except root
(section 3), so an administrator cannot delete or rewrite delivered audit
logs, but it **can** stop the trail; that is alerted, not prevented.

### Prerequisites

1. `vinden-admin` has an MFA device. Check (read-only), expect `1`:
   ```powershell
   aws iam list-mfa-devices --user-name vinden-admin --profile vinden --query "length(MFADevices)"
   ```
2. PR #3 is reviewed and merged, and your checkout is on that commit.
3. You are signed in to the CLI as **root** (`aws login --profile vinden`). The
   first apply must be root: it is the only identity with IAM write access
   today, and KMS rejects a key policy that would lock out its creator
   (section 3).
4. You know the budget e-mail address you will apply with.

### Procedure (run by you, after explicit approval)

```powershell
# Load short-lived credentials from the aws login session into this terminal
aws configure export-credentials --profile vinden --format powershell | Invoke-Expression

# 1. Confirm the identity is root of YOUR account: the Arn must be
#    arn:aws:iam::<ACCOUNT_ID>:root (read-only)
node scripts/aws/tf.mjs whoami

# 2. Adopt the existing user into the LOCAL bootstrap state (changes state only;
#    it does not modify the user in AWS)
node scripts/aws/tf.mjs bootstrap import aws_iam_user.admin vinden-admin --var budget_email=YOU@EXAMPLE.COM

# 3. Confirm it is tracked (read-only)
node scripts/aws/tf.mjs bootstrap state list

# 4. Review the plan (read-only). For aws_iam_user.admin expect NO "will be
#    created"; an in-place tag update is fine. Stop if a create appears.
node scripts/aws/tf.mjs bootstrap plan --var budget_email=YOU@EXAMPLE.COM
```

Only after reviewing step 4 is `bootstrap apply` considered, as a separate,
explicit approval. Back up the state immediately afterwards (section 4).

---

## 2. After the first apply

1. Confirm the two e-mail subscriptions (budget, `hatch-security-alerts`).
   Alerts are not delivered until the confirmation link is clicked.
2. `aws login --profile vinden` again, signing in as **vinden-admin**, and
   verify (read-only): `aws sts get-caller-identity --profile vinden` ends in
   `user/vinden-admin`.
3. From then on, root is only for account-level tasks and for changing the
   protected audit settings in section 3.

---

## 3. Audit-log protection and its limits

| Threat | Control | Prevents or detects |
|---|---|---|
| Delete delivered logs or old versions | Bucket policy denies `DeleteObject`, `DeleteObjectVersion`, `DeleteBucket` to all but root | Prevents |
| Weaken the bucket (policy, versioning, lifecycle, encryption, public block, ownership, Object Lock) | Same deny | Prevents |
| Overwrite a log file | Versioning keeps the original for the full retention period; log-file validation digests expose the change | Detects |
| Destroy or disable the KMS key, or change its policy | Key policy denies `ScheduleKeyDeletion`, `DisableKey`, `DisableKeyRotation`, `PutKeyPolicy` to all but root | Prevents |
| Stop, delete or reconfigure the trail; disable GuardDuty; tamper with the alert rule | EventBridge rule `hatch-audit-tampering` e-mails `hatch-security-alerts`; GuardDuty also flags disabled logging | Detects |

Limits, stated plainly:

- **Root is exempt.** Root can always rewrite a bucket policy. Protect root
  with MFA, no access keys, and rare use.
- **An administrator can still stop the trail.** Without AWS Organizations
  (SCPs) no policy can forbid `StopLogging`/`DeleteTrail` to an account admin.
  Logs delivered before that point stay protected; the gap is alerted.
- **An administrator can delete the alert topic or subscription.** That itself
  is not alerted (the rule watches only the trail, bucket, key, GuardDuty and
  the rule). GuardDuty and the CloudTrail record remain.
- **Changing protected settings needs root.** Example: changing
  `audit_log_retention_days` later requires applying as root, because the
  lifecycle update is denied to the admin user.

### S3 Object Lock: assessed, not enabled

Object Lock (WORM) would also stop root from deleting logs before their
retention date. It is not enabled here because it is a separate decision:

- **Compliance mode is irreversible:** no one, including root and AWS
  Support, can shorten retention or delete locked objects until they expire.
  A misconfigured retention period cannot be undone.
- **Governance mode** can be bypassed by principals with
  `s3:BypassGovernanceRetention`, which an administrator can grant itself, so
  it adds little over the bucket policy here.
- Retention would interact with the lifecycle rule and with storage cost for
  the full period.

Revisit when there is a compliance requirement (for example, a regulator or
customer contract demanding WORM audit logs), or when the account moves into
AWS Organizations, where an SCP is the better tool against trail tampering.

---

## 4. Local state: backup, protection, restore, verification

`terraform.tfstate` (and `terraform.tfstate.backup`) live in this folder and
are **git-ignored** (`.gitignore`: `*.tfstate`, `*.tfstate.*`). They are not
in the remote backend, and this change does not move them there.

**Sensitivity.** The state holds resource IDs, ARNs, IAM and key policies, the
budget and alert e-mail addresses, and the account ID. It contains no
passwords or access keys (this root creates none), but treat it as
confidential: never commit it, paste it into chat or tickets, or edit it by
hand.

### Back up (after every bootstrap apply or import)

```powershell
# 1. Record a checksum
Get-FileHash infra\terraform\bootstrap\terraform.tfstate -Algorithm SHA256

# 2. Copy into the versioned, encrypted, TLS-only state bucket this root created
aws configure export-credentials --profile vinden --format powershell | Invoke-Expression
$AccountId = aws sts get-caller-identity --profile vinden --query Account --output text
aws s3 cp infra\terraform\bootstrap\terraform.tfstate "s3://hatch-tfstate-$AccountId/bootstrap/terraform.tfstate" --sse AES256 --profile vinden

# 3. Keep a second, offline copy outside AWS (for example as an attachment in
#    your password manager), together with the checksum from step 1.
```

The bucket copy alone is not enough: if the account is unavailable you still
want the offline copy, and vice versa.

### Restore

```powershell
# From the bucket (or copy the offline file into place instead)
$AccountId = aws sts get-caller-identity --profile vinden --query Account --output text
aws s3 cp "s3://hatch-tfstate-$AccountId/bootstrap/terraform.tfstate" infra\terraform\bootstrap\terraform.tfstate --profile vinden

# Compare with the recorded checksum
Get-FileHash infra\terraform\bootstrap\terraform.tfstate -Algorithm SHA256
```

### Verify (read-only)

```powershell
node scripts/aws/tf.mjs bootstrap state list
node scripts/aws/tf.mjs bootstrap plan --var budget_email=YOU@EXAMPLE.COM
```

A correct restore lists every resource and the plan reports
**"No changes."** Any planned create means the state is stale or incomplete:
stop and investigate before applying.

### If the state is lost entirely

Nothing in AWS is affected, but Terraform no longer knows it owns the
resources. Recover by importing each one into a fresh state with
`node scripts/aws/tf.mjs bootstrap import <address> <id> --var budget_email=...`,
then verify as above. Import IDs (confirm each against the AWS provider
documentation before running):

| Address | Import ID |
|---|---|
| `aws_s3_bucket.state` (and its `_versioning`, `_server_side_encryption_configuration`, `_public_access_block`, `_policy`) | `hatch-tfstate-<ACCOUNT_ID>` |
| `aws_dynamodb_table.locks` | `hatch-terraform-locks` |
| `aws_iam_openid_connect_provider.github[0]` | the provider ARN |
| `aws_iam_role.deploy` | `hatch-github-deploy` |
| `aws_iam_role_policy.deploy` | `hatch-github-deploy:deploy` |
| `aws_budgets_budget.monthly` | `<ACCOUNT_ID>:hatch-monthly` |
| `aws_iam_group.admins` | `hatch-admins` |
| `aws_iam_group_policy_attachment.admins` | `hatch-admins/arn:aws:iam::aws:policy/AdministratorAccess` |
| `aws_iam_user.admin` | `vinden-admin` |
| `aws_iam_user_group_membership.admin` | `vinden-admin/hatch-admins` |
| `aws_iam_account_password_policy.strict` | `iam-account-password-policy` |
| `aws_s3_account_public_access_block.account` | `<ACCOUNT_ID>` |
| `aws_ebs_encryption_by_default.on` | `default` |
| `aws_accessanalyzer_analyzer.account` | `hatch-account` |
| `aws_kms_key.trail` | the key ID |
| `aws_kms_alias.trail` | `alias/hatch-audit` |
| `aws_s3_bucket.trail` (and its sub-resources) | `hatch-audit-<ACCOUNT_ID>` |
| `aws_cloudtrail.audit` | `hatch-audit` |
| `aws_guardduty_detector.main[0]` | the detector ID |
| `aws_sns_topic.security_alerts`, `aws_sns_topic_policy.security_alerts` | the topic ARN |
| `aws_sns_topic_subscription.security_alerts` | the subscription ARN |
| `aws_cloudwatch_event_rule.audit_tampering` | `hatch-audit-tampering` |
| `aws_cloudwatch_event_target.audit_tampering` | `hatch-audit-tampering/<target id>` |
