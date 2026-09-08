# Disaster Recovery Playbook

Region: `ap-south-1` (Mumbai). RTO target: 30 minutes. RPO target: 1 hour.

---

## 1. Database (Neon Postgres)

### Backup strategy
- **Point-in-time recovery (PITR)**: Neon retains 7 days of WAL history (Pro plan: 30 days). Restores branch from any second within the window.
- **Logical backups**: Nightly `pg_dump` to S3 via a scheduled ECS task (retain 30 days, Glacier after 7).

### Restore procedure
1. **PITR branch** (preferred): In Neon console → project → Create Branch → select timestamp → mark as primary.
2. **Logical restore**: Download the dump from `s3://hatch-production-backups/neon/`, restore via `psql < dump.sql` against a fresh Neon branch.
3. Update `DATABASE_URL` and `DIRECT_DATABASE_URL` in Secrets Manager if the endpoint changed.
4. Run `npx prisma migrate deploy` against the restored branch (idempotent — skips already-applied migrations).
5. Force new ECS deployments to pick up the new secrets.

### Drill checklist
- [ ] Create a PITR branch from 1 hour ago
- [ ] Verify table counts match production
- [ ] Run the app's health check against the restored branch
- [ ] Delete the drill branch

---

## 2. Redis (ElastiCache)

### Cache Redis (allkeys-lru)
Cache Redis is ephemeral by design. Loss = cold caches, brief rate-limit gaps. No restore needed — the app rebuilds presence, idempotency keys, and rate-limit windows organically.

**Recovery**: If the cache cluster is irrecoverable, Terraform `apply` creates a new one. Update `REDIS_CACHE_URL` in Secrets Manager and redeploy.

### Queue Redis (noeviction — BullMQ)
Queue Redis holds in-flight and scheduled BullMQ jobs. Loss = jobs vanish; the DLQ table in Postgres has the last-failed snapshots.

**Recovery**:
1. Terraform `apply` provisions a new queue cluster.
2. Update `REDIS_QUEUE_URL` in Secrets Manager and redeploy.
3. Replay DLQ entries: `npx ts-node scripts/replay-dlq.ts --list` to inspect, then `npx ts-node scripts/replay-dlq.ts` to re-enqueue.
4. Re-emit any scheduler repeatable jobs that were lost (BullMQ repeatables are stored in Redis; they self-register on worker boot via `@Cron` decorators).

### ElastiCache automatic backups
- Daily snapshots enabled (retain 7 days) for the queue cluster.
- Restore via AWS console: Actions → Restore → new cluster. Point `REDIS_QUEUE_URL` at it.

---

## 3. ECS (API + Worker + AI)

### Rollback
The deployment circuit breaker auto-rolls-back on failed health checks. Manual rollback:

```bash
# Find the previous task-def revision
aws ecs describe-services --cluster hatch --services hatch-api \
  --query 'services[0].taskDefinition'

# Roll back to the previous revision
aws ecs update-service --cluster hatch --service hatch-api \
  --task-definition hatch-api:<PREVIOUS_REVISION>
aws ecs update-service --cluster hatch --service hatch-worker \
  --task-definition hatch-worker:<PREVIOUS_REVISION>

# Wait for stable
aws ecs wait services-stable --cluster hatch --services hatch-api hatch-worker
```

### Full cluster recreation
If the ECS cluster is lost, `terraform apply` recreates it. Services, task definitions, and ALB are all declarative.

### Capacity emergency
Scale API horizontally:
```bash
aws ecs update-service --cluster hatch --service hatch-api --desired-count 4
```
Autoscaling policy handles CPU-based scaling (target: 70%).

---

## 4. S3 + CloudFront (Media)

### Data durability
S3 Standard: 99.999999999% durability. Versioning is enabled — accidental deletes are soft (add a delete marker, previous version retained).

### Restore deleted objects
```bash
# List delete markers
aws s3api list-object-versions --bucket hatch-production-uploads \
  --prefix "avatars/" --query 'DeleteMarkers[?IsLatest]'

# Restore by removing the delete marker
aws s3api delete-object --bucket hatch-production-uploads \
  --key "avatars/abc.jpg" --version-id "<DELETE_MARKER_VERSION_ID>"
```

### CloudFront cache invalidation
After restoring objects, invalidate the CDN cache:
```bash
aws cloudfront create-invalidation --distribution-id <DIST_ID> --paths "/*"
```

---

## 5. Secrets Manager

Secrets are recoverable within the recovery window (30 days in production). If a secret is accidentally deleted:

```bash
aws secretsmanager restore-secret --secret-id hatch/production/app
```

To rotate a compromised secret, update the value in Secrets Manager, then force a new ECS deployment so running tasks pick up the new value.

---

## 6. DNS + TLS

- **DNS**: Route 53 hosted zone. Export with `aws route53 list-resource-record-sets`. Terraform manages ALB alias records.
- **TLS**: ACM certificates auto-renew. If a cert is deleted, re-request via ACM and update `acm_certificate_arn` in Terraform vars.

---

## 7. Incident Runbook

### P1: API fully down
1. Check ECS service events: `aws ecs describe-services --cluster hatch --services hatch-api`
2. Check ALB target health: `aws elbv2 describe-target-health --target-group-arn <ARN>`
3. Check CloudWatch logs: `/ecs/hatch-production`
4. If task crash-loops: rollback to previous task-def revision (see §3)
5. If infra gone: `terraform apply` from the `production/` environment

### P1: Database unreachable
1. Check Neon status page (status.neon.tech)
2. Check security group rules (port 5432 from app SG)
3. If Neon outage: wait or failover to RDS (requires code change: swap `DATABASE_URL`)
4. If data loss: PITR restore (see §1)

### P2: Queue backlog growing
1. Check queue metrics dashboard (Grafana or CloudWatch custom metric `queue_jobs`)
2. Scale workers: `aws ecs update-service --cluster hatch --service hatch-worker --desired-count 3`
3. Check Redis queue memory: `redis-cli -h <queue-endpoint> info memory`
4. If worker crash: check CloudWatch logs for the worker stream prefix

### P2: High error rate
1. Check Sentry for new issues (if configured)
2. Check `/api/v1/health` response — version field confirms which build is live
3. If caused by a bad deploy: rollback (see §3)
4. If caused by a dependency (Clerk, Neon): check their status pages

### P3: Media uploads failing
1. Check S3 bucket exists and IAM policy is correct
2. Check presign endpoint: `GET /api/v1/media/presign?...` — 200 means S3 access is OK
3. Check CORS on the bucket (frontend direct-upload needs PUT from the app origin)
4. If CloudFront 403s: verify OAC is configured and bucket policy allows it

---

## 8. Drill Schedule

| Drill | Frequency | Last run |
|-------|-----------|----------|
| Neon PITR restore | Quarterly | — |
| ECS rollback | Monthly (during deploy) | — |
| Redis queue failover | Quarterly | — |
| S3 versioned restore | Quarterly | — |
| Full Terraform re-apply (staging) | Monthly | — |
| DLQ replay | After each incident | — |

---

## 9. Contacts

| Role | Contact |
|------|---------|
| On-call engineer | (configure PagerDuty/Opsgenie) |
| Neon support | support@neon.tech |
| AWS support | AWS console → Support |
| Clerk support | support@clerk.com |
