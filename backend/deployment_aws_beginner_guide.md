# Hatch on AWS — The Beginner's Step-by-Step Guide

> **Who this is for:** you've never (or barely) used AWS, and you want to take the Hatch backend from this repo to a live `https://api.hatch.co.in` that the mobile app can talk to.
>
> **How to use it:** follow the phases **in order** — later phases use IDs and addresses you write down in earlier ones. Each phase ends with a ✅ **Checkpoint** so you know it worked before moving on. When a step says _why_, read it — it'll save you when something looks weird.
>
> **The companion doc:** [`deployment_aws.md`](./deployment_aws.md) is the full reference (the "why" in depth, every setting, the scaling path). This guide is the "click here, type this" version of the same deployment. Section references like _(ref: §7)_ point there.
>
> **Time budget:** roughly a full day the first time. Phases 5–8 (database, Redis, CloudFront) each include 10–20 minutes of waiting while AWS creates things — start them and take a break.
>
> **Cost warning:** the resources in this guide cost roughly **$305–460/month** while running _(ref: §18)_. You will set a billing alarm in Phase 1 so there are no surprises. Almost everything can be deleted later if you're just practicing.
>
> ### ⛔ Pick ONE provisioning path before you start
>
> This guide is the **manual/console path, and it uses RDS**. The repo also has
> working Terraform (`deployment_aws.md` §11a) which uses **Neon** instead.
> They build the same topology two different ways and **must not be mixed** —
> Terraform cannot adopt resources you clicked into existence, so applying it
> afterwards creates a *second copy of everything* (and a second monthly bill).
>
> - **Following this guide?** Ignore `infra/terraform/` entirely. Everything you
>   need is here; nothing in this guide depends on it.
> - **Want Terraform instead?** Stop after **Phase 3** (account, DNS, certs — those
>   are prerequisites either way), then jump to `deployment_aws.md` §11a and come
>   back here for Phase 13 onward.
>
> ⚠ **If you switch, four things in this guide stop being true** — database
> (Neon, not RDS), **log group names** (one `/ecs/hatch-production` instead of
> the per-service `/ecs/hatch-api` used throughout below), **security groups**
> (3, with no `rds-sg`), and the **sha length** in `/health`'s `version`. The
> path-divergence table at the top of `deployment_aws.md` lists all four; check
> it before you copy any command from here into a Terraform-built stack.
>
> Either way the **v1 scope is the same**: backend only, no Prometheus/Grafana.
> Phase 15 below is exactly the intended v1 monitoring (CloudWatch alarms +
> uptime check + Sentry).

---

## Your scratch sheet

Keep a text file open. Every time this guide says **📝 write down**, paste the value there. You'll need these constantly:

```
AWS account id:            ____________
VPC id:                    vpc-________
Public subnet ids (2):     subnet-________ , subnet-________
Private subnet ids (2):    subnet-________ , subnet-________
Security group ids:        alb-sg: sg-____  app-sg: sg-____  rds-sg: sg-____  redis-sg: sg-____
RDS instance endpoint:     hatch.________.ap-south-1.rds.amazonaws.com
RDS Proxy endpoint:        hatch-proxy.________.ap-south-1.rds.amazonaws.com
DB master password:        (in your password manager, not here!)
Redis cache endpoint:      ____________
Redis queue endpoint:      ____________
CloudFront domain:         d________.cloudfront.net
ACM cert ARN (ap-south-1): ____________
ACM cert ARN (us-east-1):  ____________
Secret ARNs:               (list as you create them)
ALB ARN + DNS name:        ____________
Target group ARN:          ____________
Cloud Map service ARN:     ____________
IAM role ARNs:             hatch-task-execution: ____  hatch-task: ____
```

---

## Phase 0 — What you're building (2 min read)

Picture it as a small gated compound _(ref: §1 for the full diagram)_:

- **The front gate (ALB — Application Load Balancer):** the only door the internet can use. It has the TLS certificate for `api.hatch.co.in` and passes requests to your app.
- **The app itself (ECS Fargate):** your Docker containers, run by AWS so you never manage a server. Three of them: `hatch-api` (handles HTTP + WebSockets), `hatch-worker` (processes background jobs) — these two run the *same image* with a different `PROCESS_ROLE` — and `hatch-ai` (a separate Python image: résumé parsing **and** proof-of-work verification).
- **The valuables in the vault (private subnets):** PostgreSQL (RDS), two Redis instances (ElastiCache), all unreachable from the internet — only the app can talk to them.
- **The warehouse (S3 + CloudFront):** user uploads live in S3; public images are served fast worldwide via CloudFront at `cdn.hatch.co.in`.
- **The keyring (Secrets Manager):** passwords and API keys, injected into containers at start — never in code or images.

You'll build it in that order: network → gates and locks → vault → app → DNS.

---

## Phase 1 — AWS account, login, and safety rails (~30 min)

### 1.1 Create the account (skip if you have one)

1. Go to **https://aws.amazon.com** → **Create an AWS Account**.
2. Use a real email you check, pick a strong password, and enter a credit/debit card (required even for free tier).
3. Choose the **Basic (free)** support plan.

### 1.2 Log in and secure the root user

The account you just made is the **root user** — the master key. You'll lock it away and do daily work as a lesser user _(ref: §2)_.

1. Log in at **https://console.aws.amazon.com** with your email → this is a "Root user" sign-in.
2. Click your account name (top-right) → **Security credentials**.
3. Under **Multi-factor authentication (MFA)** → **Assign MFA device** → pick **Authenticator app** → scan the QR with Google Authenticator/Authy → enter two codes. ✅ Root is now MFA-protected.

### 1.3 Create your daily-work IAM user

1. In the search bar at the top of the console, type **IAM** → open it.
2. **Users** → **Create user** → name it `harsh-admin` → check **Provide user access to the AWS Management Console** → pick **I want to create an IAM user** → set a password.
3. Permissions: choose **Attach policies directly** → tick **AdministratorAccess** → **Next** → **Create user**.
4. Note the **console sign-in URL** it shows (looks like `https://123456789012.signin.aws.amazon.com/console`). **📝 write down** the 12-digit account id from it.
5. **Sign out of root. Sign in as `harsh-admin`** at that URL. Set up MFA for this user too (same steps as 1.2). Use this user for everything from now on.

### 1.4 Set a billing alarm (do not skip)

1. Search **Billing and Cost Management** → **Budgets** → **Create budget**.
2. **Use a template** → **Monthly cost budget** → amount: **$100** (you'll raise it at launch; for now you want an early scream) → your email → **Create budget**.

### 1.5 Pick your region — and stay in it

Top-right of the console there's a region dropdown (might say "N. Virginia"). Change it to **Asia Pacific (Mumbai) ap-south-1**. **Every** console page in this guide assumes Mumbai — if something you created "disappears," the #1 cause is being in the wrong region. _(One deliberate exception in Phase 4: a certificate in N. Virginia.)_

### 1.6 Install the AWS CLI on your computer

Some steps are much faster as commands. On Windows:

1. Download and run the installer: **https://awscli.amazonaws.com/AWSCLIV2.msi**
2. Verify in PowerShell: `aws --version` → should print `aws-cli/2.x...`.
3. Create access keys for the CLI: IAM → **Users** → `harsh-admin` → **Security credentials** tab → **Create access key** → use case **Command Line Interface (CLI)** → tick the confirmation → create. Copy both values _now_ (the secret is shown once).
4. In PowerShell: `aws configure` → paste the Access key ID, then the Secret access key, then region `ap-south-1`, then output format `json`.
5. Test: `aws sts get-caller-identity` → should print your account id and user.

> ✅ **Checkpoint:** you're signed in as an IAM admin user (not root), MFA is on both users, a budget alarm exists, region shows Mumbai, and `aws sts get-caller-identity` works locally.

---

## Phase 2 — Domain and DNS zone (~20 min + registrar wait)

_(ref: §3)_ — Replace `hatch.co.in` with your real domain everywhere.

1. Search **Route 53** in the console → **Hosted zones** → **Create hosted zone** → domain name: `hatch.co.in` → type **Public** → create.
2. Open the zone. You'll see an **NS record** with 4 name servers (like `ns-1234.awsdns-56.org`). **📝 write down all four** — you're about to type them into your registrar.
3. At your registrar, replace the domain's nameservers with those 4 AWS name servers. This hands DNS control to Route 53. GoDaddy click-by-click below (other registrars are the same idea: find "Nameservers" → "use my own" → paste the 4).

### 2.1 GoDaddy: point the domain at Route 53

⚠ **Before you switch — check what the domain already does.** Changing nameservers means GoDaddy's DNS answers stop being used _entirely_. The switch itself never touches whatever hosts your site — it only changes who answers "where is `hatch.co.in`?" — but a fresh Route 53 zone answers only with records _you_ created, and this guide only ever creates `api.` and `cdn.` (Phase 12). So whether your **main page** keeps working depends entirely on this pre-check. Open GoDaddy's DNS records page (**Manage DNS**, step 2 below — the records table is on the same page) and look at what exists for **`@`** (the bare domain), **`www`**, and any **`MX`/`TXT`** rows, then find your case:

**Case 1 — domain is new or "Parked": nothing to do.** If `@` only has GoDaddy's "Parked" placeholder A record (or a `WebsiteBuilder Site` CNAME you never used), there's no real site to preserve — that's GoDaddy filler. Switch freely; the parked page disappears and nothing of value is lost.

**Case 2 — a real site behind normal `A`/`CNAME` records: copy them first, zero downtime.** If `@` points at an IP (Vercel/Hostinger/VPS/GoDaddy hosting — doesn't matter where) and/or `www` is a CNAME, re-create those exact records in the Route 53 hosted zone _before_ switching: zone → **Create record** → leave the name empty for `@` (or type `www`) → same type, same value, TTL 300. Do the same for every `MX` and `TXT` row if the domain handles email or has verification records. Route 53 then gives the same answers GoDaddy did, and the cutover is invisible to visitors.

**Case 3 — GoDaddy-nameserver-only features: these do NOT survive as copyable records.** Two GoDaddy conveniences are services it runs _because_ it controls the nameservers, and both die with the switch: **Domain Forwarding** (e.g. `hatch.co.in` → redirects to another URL) and GoDaddy **email forwarding** (e.g. `hi@hatch.co.in` → your Gmail). If you use forwarding, the Route 53-side replacement is an S3 bucket configured as a redirect (bucket named `hatch.co.in` → Properties → Static website hosting → **Redirect requests** → target URL) with an alias A record pointing at it — or simply host a real page there instead. For email forwarding, either switch to your mail provider's real `MX` records (Case 2 style) or use a forwarding service (e.g. Cloudflare Email Routing, ImprovMX) and create the `MX`/`TXT` records it gives you in Route 53.

**Not sure which case?** If `nslookup hatch.co.in` (before switching) returns an IP and opening that IP-ish site in a browser shows _your_ content — Case 2. If it shows a GoDaddy "this domain is parked" page — Case 1. If the browser visibly redirects to a different domain — Case 3.

1. Go to **https://www.godaddy.com** → **Sign In** → sign in to the account that owns the domain.
2. Click your name (top-right) → **My Products** → under **Domains**, find `hatch.co.in` → click the **three-dot menu** (or the domain name itself) → **Manage DNS**. (Alternative path: **https://dcc.godaddy.com** → Domains → your domain → **DNS** tab.)
3. On the DNS page, find the **Nameservers** section → click **Change Nameservers** (sometimes just **Change**).
4. GoDaddy asks how you want to manage DNS: choose **"I'll use my own nameservers"** (not "GoDaddy nameservers"). You'll get input boxes — usually 2 shown, click **Add Nameserver** twice so you have **4**.
5. Paste the 4 AWS name servers from step 2, one per box, e.g.:
   ```
   ns-1234.awsdns-56.org
   ns-789.awsdns-01.net
   ns-345.awsdns-22.com
   ns-1678.awsdns-33.co.uk
   ```
   ⚠ Copy them **exactly** as Route 53 shows them, but **without any trailing dot** (Route 53's record view may display `ns-1234.awsdns-56.org.` — drop that final `.`; GoDaddy rejects it or silently mangles it). All 4 must be entered — a partial set causes flaky, intermittent DNS that is miserable to debug.
6. **Save** → GoDaddy shows a warning that it will no longer manage your DNS ("changes may take up to 48 hours") and asks you to confirm/consent → confirm. It may prompt for a **2-step verification code** if you have 2FA on the account.
7. The Nameservers section now shows the 4 `awsdns` entries with a "pending"/"updating" note. GoDaddy says up to 48 h; in practice `.com`/`.in`/`.co.in` domains usually propagate in **15 minutes to 2 hours**.

**Two GoDaddy gotchas:**

- **Domain lock is fine.** The "Domain lock" setting blocks _transfers to another registrar_, not nameserver changes — you don't need to unlock anything. GoDaddy stays your registrar (you keep paying renewals there); only DNS answering moves to Route 53.
- **Don't edit DNS records at GoDaddy anymore.** After the switch, GoDaddy's "DNS Records" table for this domain is dead weight — records added there do nothing. Everything DNS from now on (like Phase 12's `api.` and `cdn.` records) happens in the Route 53 hosted zone.

> ✅ **Checkpoint:** `nslookup -type=NS hatch.co.in` (PowerShell) lists the 4 `awsdns` servers — the same 4 the hosted zone shows. If it still lists `domaincontrol.com` servers (GoDaddy's), propagation isn't done: wait 30 min and re-try — don't proceed to certificates until it flips, or Phase 3's DNS validation will sit "Pending" forever.

---

## Phase 3 — TLS certificates (ACM) (~15 min)

_(ref: §2 "ACM certificate")_ — Two free certificates: one in **Mumbai** for the load balancer, one in **N. Virginia** for CloudFront (CloudFront only accepts us-east-1 certs — annoying but non-negotiable).

**Cert 1 (Mumbai, for the API):**

1. Region = **ap-south-1**. Search **Certificate Manager** → **Request certificate** → **Public**.
2. Domain name: `api.hatch.co.in` → validation: **DNS validation** → **Request**.
3. Open the pending certificate → **Create records in Route 53** button → confirm. (This proves you own the domain.)
4. Wait a few minutes until status = **Issued**. **📝 write down** its ARN.

**Cert 2 (N. Virginia, for the CDN):**

1. Switch region (top-right) to **US East (N. Virginia) us-east-1**.
2. Repeat the same request for `cdn.hatch.co.in`, DNS-validate via the same button, wait for **Issued**. **📝 write down** its ARN.
3. **Switch back to ap-south-1** before doing anything else.

> ✅ **Checkpoint:** two certificates, both status **Issued** — `api.` in ap-south-1, `cdn.` in us-east-1.

---

## Phase 4 — The network (VPC) (~15 min)

_(ref: §4, Appendix B.1)_ — One wizard builds the whole compound: public street, private vault area, and the plumbing between.

1. Search **VPC** → **Create VPC** → choose **VPC and more** (the wizard, not "VPC only").
2. Settings:
   - Name tag: `hatch`
   - IPv4 CIDR: `10.0.0.0/16`
   - **Availability Zones: 2**
   - **Public subnets: 2**, **Private subnets: 2**
   - **NAT gateways: In 1 AZ** (this is ~$35/month — it's what lets private containers call Clerk/Groq/etc. without being reachable themselves)
   - **VPC endpoints: S3 Gateway** (free, keeps S3 traffic off the NAT)
   - DNS hostnames + DNS resolution: both **Enabled**
3. **Create VPC** → wait ~2 min.
4. **📝 write down:** the VPC id, both **public** subnet ids, both **private** subnet ids (VPC → Subnets; names contain "public"/"private").

### 4.1 Security groups — the firewall rules

_(ref: §4 table, Appendix B.2)_ — Four groups; each says "who may knock on which port." Console path: VPC → **Security groups** → **Create security group** (make sure the VPC dropdown shows `hatch`!).

Create all four **first** with no rules (they need to reference each other), then edit inbound rules:

| Name       | Inbound rules to add (after all 4 exist)                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `alb-sg`   | HTTPS (443) from **Anywhere-IPv4** (`0.0.0.0/0`)                                                                     |
| `app-sg`   | Custom TCP **3000** from source = `alb-sg` · Custom TCP **8000** from source = `app-sg` (API → resume sidecar)       |
| `rds-sg`   | PostgreSQL (5432) from source = `app-sg` · PostgreSQL (5432) from source = **`rds-sg` (itself!)** — see warning below |
| `redis-sg` | Custom TCP **6379** from source = `app-sg`                                                                           |

(To set a security group as the _source_, start typing `sg-` in the source box and pick it.) Outbound: leave the default "all traffic" on every group.

> ⚠ **The `rds-sg` → `rds-sg` rule is not a typo — skipping it breaks production silently.** In Phase 5 both the database _and_ the RDS Proxy live inside `rds-sg`. Being a _member_ of a security group does **not** let you talk to other members — there must be an inbound rule naming that group as a source. Without the self-rule: your app reaches the proxy (allowed from `app-sg`), migrations reach the instance directly (also from `app-sg`), every checkpoint in Phases 5–11 passes… and then every runtime query hangs, because the **proxy → database** hop has no rule allowing it. You'd only discover it in Phase 12 when `/ready` reports the database down. Add the self-referencing rule now: source = `rds-sg` itself.

**📝 write down** all four `sg-…` ids.

> ✅ **Checkpoint:** VPC dashboard shows the `hatch` VPC with 4 subnets, 1 NAT gateway; 4 security groups exist with the rules above. Nothing here costs money except the NAT (already running).

---

## Phase 5 — Database: RDS PostgreSQL + RDS Proxy (~45 min, mostly waiting)

_(ref: §6, Appendix B.5)_

### 5.1 The database instance

1. Search **RDS** → **Create database** → **Standard create** → engine **PostgreSQL**, version **16.x**.
2. Template: **Production**. Availability: **Multi-AZ DB instance** (a hot standby in the second AZ — halves your risk, doubles the DB cost; pick Single-AZ only if practicing).
3. Settings:
   - DB instance identifier: `hatch`
   - Master username: `hatch`
   - Master password: generate a strong one → **📝 into your password manager**
4. Instance: **Burstable classes** → `db.t4g.medium`.
5. Storage: **gp3**, 50 GiB, enable storage autoscaling.
6. Connectivity: VPC `hatch` → **Don't connect to an EC2 compute resource** → subnet group: create new → **Public access: No** → VPC security group: **choose existing** → `rds-sg` (remove `default`).
7. ⚠ Open **Additional configuration** (bottom): **Initial database name: `hatch`** ← easy to miss; without it you get an instance with no database inside.
8. Backup: enable automated backups, **retention 7 days** _(this is your disaster-recovery story — ref: §15)_.
9. **Create database** → takes 10–20 min. Meanwhile, do 5.2.
10. When ready, open it → **📝 write down** the **Endpoint** (like `hatch.abc123.ap-south-1.rds.amazonaws.com`).

### 5.2 The proxy (connection pooler)

_Why:_ every Fargate container opens its own pool of DB connections; Postgres hates hundreds of connections. The proxy funnels them _(ref: §6)_. The proxy needs its own copy of the DB credentials in Secrets Manager first:

1. Search **Secrets Manager** → **Store a new secret** → type: **Credentials for Amazon RDS database** → username `hatch`, the master password → select the `hatch` database → name it `hatch/rds-proxy-auth` → store.
2. Back in **RDS** → **Proxies** → **Create proxy**:
   - Name: `hatch-proxy`, engine family **PostgreSQL**
   - Database: `hatch`
   - Secrets Manager secret: `hatch/rds-proxy-auth` (it offers to create the IAM role it needs — accept)
   - Subnets: the two **private** subnets · Security group: `rds-sg`
   - **Require TLS: on**
3. Create → wait ~5 min → **📝 write down** the **Proxy endpoint**.

You now have the two connection strings the app expects _(ref: §6 "two-URL contract")_:

```
DATABASE_URL        = postgresql://hatch:<password>@<PROXY endpoint>:5432/hatch?sslmode=require
DIRECT_DATABASE_URL = postgresql://hatch:<password>@<INSTANCE endpoint>:5432/hatch?sslmode=require
```

> ✅ **Checkpoint:** RDS instance status **Available**, proxy status **Available**, **and** — open the proxy → **Targets** tab → the target's state is **Available** too. The proxy can show "Available" while its _target_ shows "Unavailable"; that exact combination means the proxy can't reach the database, and the #1 cause is a missing `rds-sg` → `rds-sg` self-rule (Phase 4.1 warning). Fix the rule and the target recovers within a minute or two. You can't connect from your laptop — that's _correct_ (it's in the vault; only `app-sg` may knock).

---

## Phase 6 — Redis ×2 (ElastiCache) (~30 min)

_(ref: §7, Appendix B.6)_ — Two separate Redis clusters, and this is **mandatory**: the queue one must never evict jobs under memory pressure (`noeviction`), while the cache one _should_ evict cold entries (LRU). One cluster can't do both.

### 6.1 Subnet group + parameter group

1. Search **ElastiCache** → left menu **Subnet groups** → create one: name `hatch`, VPC `hatch`, the two **private** subnets.
2. Left menu **Parameter groups** → **Create** → family `redis7`, name `hatch-noeviction` → create. Open it → **Edit parameters** → find `maxmemory-policy` → set to **`noeviction`** → save.

### 6.2 The two clusters

For each of the two below: **Redis caches** → **Create Redis cache** → **Design your own cache** → **Cluster cache** → **Cluster mode: Disabled**:

| Setting                  | Cluster 1         | Cluster 2                                |
| ------------------------ | ----------------- | ---------------------------------------- |
| Name                     | `hatch-cache`     | `hatch-queue`                            |
| Node type                | `cache.t4g.small` | `cache.t4g.small`                        |
| Replicas                 | 1                 | 1                                        |
| Multi-AZ + auto-failover | on                | on                                       |
| Subnet group             | `hatch`           | `hatch`                                  |
| Parameter group          | default           | **`hatch-noeviction`** ← the whole point |
| Encryption in transit    | **on**            | **on**                                   |
| Security group           | `redis-sg`        | `redis-sg`                               |

Creation takes ~10–15 min each (they create in parallel). When available, open each → **📝 write down** the **Primary endpoint** (without the `:6379`).

Your two URLs (note the double-s in `rediss://` = TLS):

```
REDIS_CACHE_URL = rediss://<hatch-cache primary endpoint>:6379
REDIS_QUEUE_URL = rediss://<hatch-queue primary endpoint>:6379
```

> ✅ **Checkpoint:** both clusters **Available**; `hatch-queue` shows parameter group `hatch-noeviction`.

---

## Phase 7 — File storage: S3 + CloudFront (~30 min)

_(ref: §8, Appendix B.7)_

### 7.1 The bucket

1. Search **S3** → **Create bucket** → name `hatch-uploads-prod` (bucket names are globally unique — if taken, pick e.g. `hatch-uploads-prod-<accountid>` and use that name everywhere below) → region ap-south-1.
2. **Block all public access: keep ON** (yes, on — CloudFront gets a special key later; the bucket itself stays sealed).
3. **Bucket versioning: Enable** (protects against accidental delete/overwrite).
4. Create. Then open the bucket → **Management** tab → **Create lifecycle rule**: name `expire-exports`, scope: prefix `exports/`, action: **Expire current versions** after **7 days** (data-export files are short-lived by design).

### 7.2 CloudFront in front of it

1. Search **CloudFront** (region doesn't matter here — it's global) → **Create distribution**.
2. Origin domain: pick your bucket from the list.
3. **Origin access: Origin access control settings** → **Create new OAC** → accept defaults. This is the "special key": CloudFront becomes the only principal allowed to read the sealed bucket.
4. Viewer protocol policy: **Redirect HTTP to HTTPS**. Cache policy: **CachingOptimized**.
5. **Alternate domain name (CNAME):** `cdn.hatch.co.in` → **Custom SSL certificate:** pick the **us-east-1** cert from Phase 3.
6. Create. A yellow banner says _"The S3 bucket policy needs to be updated"_ → click **Copy policy**, then the link to the bucket's **Permissions** → **Bucket policy** → **Edit** → paste → save.
7. Distribution takes ~10 min to deploy. **📝 write down** its domain (`d1234abcd.cloudfront.net`).

> ✅ **Checkpoint:** distribution status **Enabled**; the bucket policy mentions `cloudfront.amazonaws.com`. (You can't browse the bucket publicly — correct.)

---

## Phase 8 — Secrets Manager: the keyring (~20 min)

_(ref: §9, Appendix B.4)_ — Everything sensitive goes here; containers receive them as env vars at start. Console: **Secrets Manager** → **Store a new secret** → type **Other type of secret** → **Plaintext** tab → paste the raw value (no JSON wrapper, no quotes) → name it → store. Repeat for the table below. **📝 write down every ARN** (open each secret to copy it).

| Secret name                  | Value                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `hatch/database-url`         | the `DATABASE_URL` string from Phase 5 (proxy endpoint)                                                                          |
| `hatch/direct-database-url`  | the `DIRECT_DATABASE_URL` string (instance endpoint)                                                                             |
| `hatch/redis-cache-url`      | `rediss://…:6379` from Phase 6                                                                                                   |
| `hatch/redis-queue-url`      | `rediss://…:6379` from Phase 6                                                                                                   |
| `hatch/clerk-secret-key`     | `sk_live_…` — from Clerk **production** instance (create it at dashboard.clerk.com; dev `sk_test_` keys must not ship — ref: §2) |
| `hatch/clerk-webhook-secret` | the real `whsec_…` comes from Phase 13; until then store the literal placeholder **`whsec_placeholder`** — see warning below     |
| `hatch/ai-service-token` | run `openssl rand -hex 32` (Git Bash) or any 64-char random hex                                                                  |
| `hatch/groq-api-key`         | a **fresh** key from console.groq.com (the old Stage-7 one is burned — ref: §2)                                                  |
| `hatch/fcm-sa`               | the _entire contents_ of your Firebase service-account JSON file, pasted as-is                                                   |

> ⚠ **Placeholder values must still pass the app's shape checks.** The app validates its config at boot (`src/lib/config/config.schema.ts`): `CLERK_WEBHOOK_SECRET` must start with `whsec_`, `CLERK_SECRET_KEY` with `sk_`. If you store a placeholder like `changeme`, every container in Phase 10 will crash-loop with a config validation error that looks nothing like "wrong secret". So the webhook placeholder must literally be `whsec_`-prefixed (e.g. `whsec_placeholder`) — the app boots fine with it; webhook _deliveries_ just fail signature verification until Phase 13 stores the real one.
>
> 📌 **One Clerk value is deliberately NOT here:** the **publishable key** (`pk_live_…`). It's public by design (it ships inside the mobile app), so it goes into the task definition as a plain environment variable in Phase 10.4 — but the app _does_ require it at boot. Grab it from the Clerk production instance's **API keys** page now and **📝 write it down**, so Phase 10 doesn't send you back here.

> 📌 **Two optional AI keys are deliberately absent — and their absence is silent.** The sidecar defaults both to empty and keeps running, so nothing crashes and no log shouts at you; the features just quietly do less:
>
> | Key | If you skip it |
> | --- | --- |
> | `hatch/pinecone-api-key` → `PINECONE_API_KEY` | `/v1/embed` returns 503 → **job matching falls back to lexical-only** (no semantic ranking) |
> | `hatch/google-api-key` → `GOOGLE_API_KEY` | Google Docs/Slides proof-of-work verification degrades to **byline-only** ownership |
>
> If you want either feature at launch, store the secret here and add it to the `hatch-ai` task definition's `secrets` block in Phase 10.4 alongside `GROQ_API_KEY`.

> ✅ **Checkpoint:** 9 secrets exist under the `hatch/` prefix (plus `hatch/rds-proxy-auth` from Phase 5 = 10 total), and you've noted the `pk_live_…` publishable key for Phase 10.

---

## Phase 9 — Push your Docker images (ECR) (~30 min)

_(ref: §5)_ — ECR is AWS's Docker registry. You need Docker Desktop running locally.

```powershell
# 1. Create the two repositories (one-time)
aws ecr create-repository --repository-name hatch-api
aws ecr create-repository --repository-name hatch-ai

# 2. Log Docker in to ECR (use YOUR account id)
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com

# 3. Build & push the API image (from the repo root)
$sha = git rev-parse --short HEAD
docker build -f infra/docker/Dockerfile.api -t "<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:$sha" .
docker push "<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:$sha"

# 4. Build & push the AI sidecar image (resume parsing + proof-of-work
#    verification live in ONE service — ai-service/, not the old
#    resume-service/ + vinden-service/, which were merged and deleted)
docker build -t "<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/hatch-ai:$sha" ai-service/
docker push "<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/hatch-ai:$sha"
```

(The repo's `.dockerignore` keeps your local `node_modules`/`frontend` out of the build — a local Windows build is safe.)

> ✅ **Checkpoint:** ECR console shows both repositories, each containing one image tagged with your git sha. **📝 write down** the sha you pushed.

---

## Phase 10 — ECS: cluster, roles, task definitions, services (~1.5 h — the big one)

_(ref: §10, Appendix B.9–B.12)_

### 10.1 Two IAM roles

**Role 1 — `hatch-task-execution`** (lets ECS itself pull images and fetch secrets):

1. IAM → **Roles** → **Create role** → trusted entity **AWS service** → use case: **Elastic Container Service** → **Elastic Container Service Task** → Next.
2. Attach policy **AmazonECSTaskExecutionRolePolicy** → Next → name `hatch-task-execution` → create.
3. Open the role → **Add permissions** → **Create inline policy** → JSON:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:ap-south-1:<ACCOUNT_ID>:secret:hatch/*"
    }
  ]
}
```

Name it `read-hatch-secrets` → create.

**Role 2 — `hatch-task`** (what the _app_ is allowed to do — S3 access without static keys):
Same creation steps, attach **no** managed policy, add this inline policy (`s3-uploads`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::hatch-uploads-prod/*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::hatch-uploads-prod"
    }
  ]
}
```

**📝 write down** both role ARNs.

### 10.2 Cloud Map — internal phone book for the AI sidecar

_(ref: Appendix B.8)_ — The API finds the Python sidecar at `hatch-ai.hatch.local` via this:

```powershell
aws servicediscovery create-private-dns-namespace --name hatch.local --vpc <VPC_ID>
# wait ~1 min, then get the namespace id:
aws servicediscovery list-namespaces --query "Namespaces[?Name=='hatch.local'].Id" --output text
aws servicediscovery create-service --name hatch-ai --namespace-id <NS_ID> --dns-config "NamespaceId=<NS_ID>,DnsRecords=[{Type=A,TTL=10}]" --health-check-custom-config FailureThreshold=1
```

**📝 write down** the service **ARN** from the last command's output.

### 10.3 The cluster

Search **ECS** → **Clusters** → **Create cluster** → name `hatch` → infrastructure: **AWS Fargate** only → create.

### 10.4 Task definitions (the "recipe" for each container)

The full JSON for `hatch-api` is in **`deployment_aws.md` Appendix B.10** — use it, replacing every `<acct>`, `<sha>`, and `<arn …>` placeholder with your scratch-sheet values (including the `IMAGE_TAG` environment entry — set it to the same `<sha>` you pushed in Phase 9).

_Why `IMAGE_TAG` matters:_ the `/health` endpoint reports `"version": <IMAGE_TAG>` (`src/modules/health/health.controller.ts`) and falls back to `"dev"` when the variable is missing. Phase 12's "moment of truth" and the CD pipeline's smoke check both verify the version equals the deployed git sha — without this env var your manual deploy reports `"dev"` and the checkpoint looks like a failure even though everything works. (From Phase 14 onward you never touch it again: the CD workflow injects the sha into `IMAGE_TAG` automatically on every deploy.)

> ⚠ **Two env vars on `hatch-api.json` that are easy to miss — the API will not boot without them.** In production the app refuses to start if `AI_SERVICE_URL` still points at localhost, or if `AI_SERVICE_TOKEN` is still the dev default. Both must be set on the **api and worker** task definitions (not just the sidecar's):
>
> - `AI_SERVICE_URL` → **environment** → `http://hatch-ai.hatch.local:8000` (the Cloud Map name from 10.2)
> - `AI_SERVICE_TOKEN` → **secret** → the `hatch/ai-service-token` ARN — the *same* secret the sidecar receives as `SERVICE_TOKEN`. They must match, or every résumé parse and verification returns 401.
>
> Symptom if you forget: the task starts, then stops seconds later, and the log shows a Zod config error naming the variable. That is the boot guard doing its job.

Save as `hatch-api.json`, then:

```powershell
aws ecs register-task-definition --cli-input-json file://hatch-api.json
```

Then make three copies with these changes and register each _(ref: §10 + Appendix B.10)_:

| File                 | family          | Changes vs `hatch-api.json`                                                                                                                                                                                                                                                                                  |
| -------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hatch-worker.json`  | `hatch-worker`  | `PROCESS_ROLE` env → `worker`; **delete** the `portMappings` block; log group → `/ecs/hatch-worker`                                                                                                                                                                                                          |
| `hatch-migrate.json` | `hatch-migrate` | **delete** `portMappings`; log group → `/ecs/hatch-migrate`. This one never runs as a service — it exists so you can run one-off `prisma migrate deploy` tasks                                                                                                                                               |
| `hatch-ai.json`  | `hatch-ai`  | image → `hatch-ai:<sha>`; container name → `ai`; port → `8000`; environment → `PORT=8000`, `GROQ_MODEL_FAST=llama-3.1-8b-instant`, `GROQ_MODEL_ANALYSIS=llama-3.3-70b-versatile`, `MAX_FILE_MB=25`, `MAX_TEXT_CHARS=12000`, `CLONE_DEPTH=200`, `CLONE_TIMEOUT_S=60`, `CLONE_MAX_MB=200`, `CODE_TARBALL_MAX_MB=40`, `PINECONE_EMBED_MODEL=llama-text-embed-v2`, `EMBED_DIMENSION=1024`; secrets → `GROQ_API_KEY` (→ `hatch/groq-api-key` ARN) and `SERVICE_TOKEN` (→ `hatch/ai-service-token` ARN), **plus `PINECONE_API_KEY` / `GOOGLE_API_KEY` if you chose to store them in Phase 8**; log group → `/ecs/hatch-ai` |

> 📌 **If you add a container `healthCheck` to any of these**, don't reach for `curl` — it is in **neither** image. `node:22-alpine` has busybox `wget`; `python:3.12-slim` has neither and needs a `python -c "import urllib.request…"` probe. And use `127.0.0.1`, not `localhost`, which can resolve to `::1` and fail against a healthy IPv4 listener. (The Appendix B.10 JSON has no container health check at all, so the ALB target-group check is doing the work — that's fine and is what this guide relies on.)

### 10.5 The load balancer (front gate)

_(ref: Appendix B.11)_ Console: **EC2** → **Load balancers** → **Create** → **Application Load Balancer**:

1. Name `hatch-alb`, **Internet-facing**, IPv4.
2. Network: VPC `hatch`, select the two **public** subnets.
3. Security group: `alb-sg` only.
4. Listener HTTPS :443 → you need a target group: click **Create target group**: type **IP addresses**, name `hatch-api-tg`, protocol HTTP port **3000**, VPC `hatch`, health check path **`/api/v1/health`** → create (register no targets — ECS will). Back on the ALB page, refresh and select it.
5. Certificate: the **ap-south-1** cert from Phase 3. → **Create**.
6. After creation: open the ALB → **Attributes** → **Edit** → **Idle timeout: 120** seconds (WebSockets stay open a long time — ref: §1).
7. **📝 write down** the ALB's **DNS name** and the target group ARN.

### 10.6 The three services

_(ref: Appendix B.12)_ In PowerShell, set the network config once (your private subnets + app-sg):

```powershell
$NETCFG = "awsvpcConfiguration={subnets=[<private-1>,<private-2>],securityGroups=[<app-sg>],assignPublicIp=DISABLED}"

aws ecs create-service --cluster hatch --service-name hatch-api --task-definition hatch-api --desired-count 2 --launch-type FARGATE --network-configuration $NETCFG --load-balancers "targetGroupArn=<TG_ARN>,containerName=api,containerPort=3000" --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true},maximumPercent=200,minimumHealthyPercent=100" --health-check-grace-period-seconds 60 --enable-execute-command

aws ecs create-service --cluster hatch --service-name hatch-worker --task-definition hatch-worker --desired-count 1 --launch-type FARGATE --network-configuration $NETCFG --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}" --enable-execute-command

aws ecs create-service --cluster hatch --service-name hatch-ai --task-definition hatch-ai --desired-count 1 --launch-type FARGATE --network-configuration $NETCFG --service-registries "registryArn=<CLOUD_MAP_SERVICE_ARN>" --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}" --enable-execute-command
```

The _deployment circuit breaker_ is your safety net: if new containers fail health checks, ECS rolls back to the last working version automatically _(ref: §10)_.

**If tasks keep stopping:** ECS → cluster → service → **Tasks** tab → click a stopped task → read the **Stopped reason**, then check its **Logs** tab. The three usual suspects: a secret ARN typo (execution role can't fetch it), the app failing config validation at boot (the log says exactly which env var — ref: §9 "boot guards"), or a security group blocking the DB/Redis.

> ✅ **Checkpoint:** ECS cluster shows `hatch-api` 2/2, `hatch-worker` 1/1, `hatch-ai` 1/1 running. EC2 → Target groups → `hatch-api-tg` shows 2 **healthy** targets. (The API can boot before migrations because the health check is dependency-free — but run Phase 11 before touching real endpoints.)

---

## Phase 11 — Run database migrations (~10 min)

_(ref: §12 step 4)_ — One-off task that creates all the tables.

⚠ `$NETCFG` below is the shell variable you defined in Phase 10.6 — **it only lives as long as that PowerShell window**. If you closed the window (or took a break) since then, re-paste the `$NETCFG = "awsvpcConfiguration=…"` line from 10.6 first; otherwise the command silently passes an empty network config and fails with a confusing error.

```powershell
aws ecs run-task --cluster hatch --task-definition hatch-migrate --launch-type FARGATE --network-configuration $NETCFG --overrides '{\"containerOverrides\":[{\"name\":\"api\",\"command\":[\"npx\",\"prisma\",\"migrate\",\"deploy\"]}]}'
```

Watch it: ECS → cluster `hatch` → **Tasks** → filter "Stopped" → your task → **Logs**. You want Prisma listing applied migrations and **exit code 0**.

### ⚠ About seeding — read before running `prisma db seed` on production

`prisma/seed.ts` is a **demo-data** seed, not a pure reference-data seed. Running it inserts:

- the recommended-communities catalog (this part you _do_ want in production), **and**
- **fake demo users** (Ada, Grace, Linus…) with posts, interests, and connections — built for local dev, and the last thing you want real users to find in search.

(The topic/interest catalog needs no seeding at all — it lives in code, not in a database table.)

So: **do not run the full seed against production.** To get just the communities catalog, either insert them manually, or create a trimmed copy of the seed that calls only `seedCommunities()` and run that. If you already ran the full seed on a fresh DB before launch, delete the demo users before real users arrive — every demo row cascades from those user ids.

> ✅ **Checkpoint:** the migrate task stopped with exit code 0 and the logs show `… migrations applied`.

---

## Phase 12 — DNS: go live (~10 min)

_(ref: §3)_ Route 53 → your hosted zone → **Create record**, twice:

| Record name | Type | Alias  | Route traffic to                                              |
| ----------- | ---- | ------ | ------------------------------------------------------------- |
| `api`       | A    | **on** | Alias to Application Load Balancer → ap-south-1 → `hatch-alb` |
| `cdn`       | A    | **on** | Alias to CloudFront distribution → your distribution          |

Wait a few minutes, then **the moment of truth** (PowerShell):

```powershell
curl.exe https://api.hatch.co.in/api/v1/health
# → {"status":"ok","version":"<your git sha>","timestamp":"..."}
curl.exe https://api.hatch.co.in/api/v1/ready
# → status ok with database, redis_cache, redis_queue all "up"
```

Also open `https://api.hatch.co.in/api/docs` in a browser — Swagger should load.

> ✅ **Checkpoint:** `/health` returns `status: ok` **and** the `version` matches the **short** sha you pushed in Phase 9. Your backend is live. 🎉
>
> Troubleshooting this checkpoint: `"version":"dev"` means the `IMAGE_TAG` env var is missing from your task definition (Phase 10.4) — harmless, but fix it so deploy verification works. `/health` ok but `/ready` shows `database: down` while Redis is up → the RDS Proxy can't reach the instance: check the `rds-sg` self-rule (Phase 4.1) and the proxy's Targets tab (Phase 5 checkpoint).
>
> 📌 **From Phase 14 onward this value gets longer.** `cd.yml` stamps `IMAGE_TAG` with the **full 40-character** `github.sha`, not the short one you're using by hand here. So after your first automated deploy, `version` is a 40-char string and that is correct — don't go hunting for a bug. Compare it as a prefix of `git rev-parse HEAD` rather than against `git rev-parse --short HEAD` (`deployment_aws.md` §12 step 6b has a snippet that accepts both).

---

## Phase 13 — Clerk webhook (before your first user!) (~10 min)

_(ref: §2)_ — ⚠ Order matters: if someone signs in before this exists, their identity row is never created in your DB.

1. **dashboard.clerk.com** → your **production** instance → **Webhooks** → **Add endpoint**.
2. URL: `https://api.hatch.co.in/api/v1/webhooks/clerk`
3. Subscribe to events: **`user.created`**, **`user.updated`**, **`user.deleted`**.
4. Copy the **Signing secret** (`whsec_…`) → Secrets Manager → open `hatch/clerk-webhook-secret` → **Retrieve secret value** → **Edit** → replace the placeholder → save.
5. Restart the API so it picks up the new secret: `aws ecs update-service --cluster hatch --service hatch-api --force-new-deployment`
6. Test: in Clerk's webhook page hit **Send test event** → should show a 2xx response.

> ✅ **Checkpoint:** Clerk shows a successful delivery. Now (and only now) sign in from the app with a test account and confirm a row lands in your `users` table.

---

## Phase 14 — Automate future deploys (GitHub Actions) (~30 min)

_(ref: §13)_ — Everything you did in Phases 9→12 on every release? No — the repo's `cd.yml` does build → push → migrate → roll all three services → smoke-check, automatically. It needs two one-time things:

### 14.1 Let GitHub log in to AWS without stored keys (OIDC)

1. IAM → **Identity providers** → **Add provider** → **OpenID Connect** → Provider URL `https://token.actions.githubusercontent.com`, Audience `sts.amazonaws.com` → add.
2. IAM → **Roles** → **Create role** → **Web identity** → provider: the one you just made, audience `sts.amazonaws.com` → **GitHub organization:** your GitHub username, **repository:** your repo name (this restricts who can assume the role).
3. Permissions: for a first pass attach **AdministratorAccess** (tighten later to ECR/ECS/SecretsManager). Name: `hatch-github-deploy`. **📝 write down** its ARN.

### 14.2 Configure the repo

GitHub → your repo → **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → add:

| Variable                | Value                                                                           |
| ----------------------- | ------------------------------------------------------------------------------- |
| `AWS_DEPLOY_ENABLED`    | `true` (the arming switch — until this exists, the workflow skips AWS entirely) |
| `AWS_DEPLOY_ROLE_ARN`   | the role ARN from 14.1                                                          |
| `PRIVATE_SUBNET_IDS`    | `subnet-xxx,subnet-yyy` (your two private subnets, comma-separated)             |
| `APP_SECURITY_GROUP_ID` | your `app-sg` id                                                                |
| `API_BASE_URL`          | `https://api.hatch.co.in`                                                       |

Also: **Settings → Environments → New environment** → name it `production` → add yourself as a **required reviewer**. That gives every deploy a manual "Approve" button.

**To deploy from now on:** push a tag (`git tag v1.0.0 && git push --tags`) or run the **CD (AWS)** workflow from the Actions tab → approve → watch it build, migrate, roll, and verify the new sha is serving.

> ✅ **Checkpoint:** trigger the workflow once and watch it complete green end-to-end.

---

## Phase 15 — Minimum monitoring (~30 min)

_(ref: §14, Appendix B.14)_ — Do this before real users, not after the first outage:

1. **SNS topic:** search **SNS** → **Topics** → create `hatch-alerts` (Standard) → **Create subscription** → protocol Email → your address → confirm the email it sends.
2. **Alarms** (CloudWatch → Alarms → Create alarm → pick metric → set threshold → notify `hatch-alerts`):
   - ALB → `HTTPCode_Target_5XX_Count` — alarm when > ~10 in 5 min (errors spiking)
   - Target group → `UnHealthyHostCount` — alarm when > 0 (a container is failing)
   - RDS → `CPUUtilization` > 80%, and `FreeStorageSpace` below ~10 GB
   - ElastiCache (`hatch-queue`!) → `DatabaseMemoryUsagePercentage` > 80 — **the important one**: the queue Redis is `noeviction`, so hitting its memory ceiling makes job writes fail _(ref: §7)_
3. **Independent uptime check** (so you hear about outages even if AWS monitoring is down): a free UptimeRobot monitor on `https://api.hatch.co.in/api/v1/health`.
4. **Sentry (recommended, ~5 min):** create a project at sentry.io, store the DSN as a new secret `hatch/sentry-dsn`, add it to the api + worker task definitions' `secrets` block as `SENTRY_DSN`, and roll the services.

> ✅ **Checkpoint:** you received and confirmed the SNS email; alarms show state **OK**; UptimeRobot shows the API up.

---

## Phase 16 — Connect the frontend (Expo app) (~30 min)

_(ref: §1 bottom)_ — The Expo app in `frontend/` never deploys to AWS — it ships through the Play Store / App Store via **EAS Build**. "Integrating" it with your new backend is mostly two environment variables and a couple of gotchas.

### 16.1 The two env vars the app actually reads

| Variable                            | Production value                                    | Used by                                                                                                                 |
| ----------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL`               | `https://api.hatch.co.in/api/v1`                    | every API call (`frontend/lib/api.ts` — falls back to `http://localhost:3000/api/v1` if unset, which only works in dev) |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_…` from your Clerk **production** instance | the Clerk provider (`frontend/app/_layout.tsx`)                                                                         |

⚠ The two must be a **matched pair**: the backend verifies tokens with `sk_live_…`, so the app must sign in with the same production instance's `pk_live_…`. A `pk_test_` key against your production API = every request comes back 401.

`EXPO_PUBLIC_*` vars are baked in **at build time** (they're not read from the phone at runtime), so they go in the EAS build profile:

```jsonc
// frontend/eas.json — create it with `npx eas build:configure` if it doesn't exist yet
{
  "build": {
    "production": {
      "env": {
        "EXPO_PUBLIC_API_URL": "https://api.hatch.co.in/api/v1",
        "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY": "pk_live_…",
      },
    },
    "development": {
      "developmentClient": true,
      "env": { "EXPO_PUBLIC_API_URL": "http://<your-lan-ip>:3000/api/v1" },
    },
  },
}
```

### 16.2 How the integration works (nothing extra to build)

- **Auth:** already wired — the app's API client attaches Clerk's session token as `Authorization: Bearer …` on every request; the backend's global guard verifies it. Your only job was the matched key pair above (plus the Phase 13 webhook, which is what creates the user's DB row on first sign-in).
- **Images/media:** the API returns **full URLs** (CloudFront `https://cdn.hatch.co.in/…` for public media, presigned S3 URLs for private files). The app just renders them — no CDN config on the frontend.
- **Uploads:** the app asks the API for a presigned URL and PUTs the file **straight to S3** — no frontend config needed; it works the moment the API is up.
- **Push notifications — ⚠ ONE file away (corrected 2026-07-29).** The _backend_ is ready: it stores device tokens (`PUT /api/v1/devices`) and a worker sends via FCM using the `hatch/fcm-sa` secret. The _app_ is now ready too — `expo-notifications@~57.0.7` is installed, `frontend/lib/push.ts` obtains the token, and `usePushRegistration()` is called from `frontend/app/_layout.tsx`, which registers it via `PUT /api/v1/devices`. **The only missing piece is Firebase config:** put `google-services.json` — from the **same Firebase project** as the `hatch/fcm-sa` service account — in `frontend/` and reference it in `app.json` as `android.googleServicesFile`. Different Firebase projects = pushes silently go nowhere. Also note `getExpoPushTokenAsync` throws in Expo Go, so push only works on a **development build or a store build**, never Expo Go.
- **Realtime — already wired, nothing to do (corrected 2026-07-29).** `frontend/lib/socket.ts` exists and is correctly configured: it derives the WS origin by stripping `/api/v1` off `EXPO_PUBLIC_API_URL` (→ `https://api.hatch.co.in`) and connects with `transports: ['websocket']`, which is exactly what the ALB needs — polling-upgrade mode misbehaves behind load balancers _(ref: §1 "WebSockets")_. Setting `EXPO_PUBLIC_API_URL` in 16.1 configures the socket too; there is no second variable.

### 16.3 Build and smoke-test

```powershell
cd frontend
npx eas build --profile production --platform android   # or ios
```

Install the build on a real phone and run one full loop: **sign in with Google → complete onboarding → upload an avatar → view it → open the app on a second account and connect**. That exercises Clerk auth, the webhook, presigned uploads, CloudFront delivery, and the database in one pass.

> ✅ **Checkpoint:** the loop above works on a production build (not Expo Go, not a dev build). If sign-in works but every API call fails: key mismatch (16.1). If sign-in works but the user seems to not exist: the Phase 13 webhook isn't firing — check Clerk's delivery log.

---

## Day-2 cheat sheet

| I want to…                      | Do this                                                                                                                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy a new version            | Push a tag / run the CD workflow (Phase 14)                                                                                                                                                              |
| See what's running              | `aws ecs describe-services --cluster hatch --services hatch-api hatch-worker hatch-ai`                                                                                                               |
| Read live logs                  | `aws logs tail /ecs/hatch-api --follow`                                                                                                                                                                  |
| Roll back a bad deploy          | It usually auto-rolls-back (circuit breaker). Manually: `aws ecs update-service --cluster hatch --service hatch-api --task-definition hatch-api:<previous-revision> --force-new-deployment` _(ref: §15)_ |
| Scale the API                   | `aws ecs update-service --cluster hatch --service hatch-api --desired-count 4` _(ref: §16 for when)_                                                                                                     |
| Queue backlog growing           | Same command on `hatch-worker` (autoscaling for it isn't wired yet — ref: §10 ⚠)                                                                                                                         |
| A background job failed for good | It's in the `dead_letter_jobs` table, not lost. `npx ts-node scripts/replay-dlq.ts --list`, fix the cause, then replay — safe to run twice _(ref: §15a)_                                                |
| Restore the database            | RDS point-in-time recovery — practice it once now! _(ref: §15 restore drill)_                                                                                                                            |
| Change a secret                 | Edit in Secrets Manager, then `--force-new-deployment` the affected service (containers read secrets only at start)                                                                                      |
| Tear it all down (practice run) | Delete in reverse order: services → cluster → ALB → ElastiCache → RDS (+proxy) → NAT gateway (the silent $35/mo!) → CloudFront → bucket → VPC. Check the Billing console after 24 h.                     |

## What's deliberately NOT covered here

This guide is the **click-by-click manual path**, and it stays that way on purpose — doing it once by hand is how the moving parts become real. But several things referenced as "not built yet" in earlier versions now exist, and they live in `deployment_aws.md`:

| Topic | Where |
|---|---|
| **Terraform** — `terraform apply` instead of Phases 4–10 | `deployment_aws.md` §11a (⚠ it provisions **Neon**, not the RDS this guide sets up — see §6 before mixing them) |
| **Prometheus/Grafana/Tempo** — configs, 4 dashboards, 14 alert rules | §11 + `infra/observability/` (try it locally first: `docker compose --profile observability up -d`) |
| **Dead-letter queue** — inspect and replay failed jobs | §15a |
| **Load testing** before launch — k6 suites + the NFR gate | §12 step 7 + `test/load/README.md` |
| **Troubleshooting** — real failure modes by symptom | §Appendix E |
| **Disaster recovery** — restore, rollback, incident runbook | `docs/disaster-recovery.md` |
| **Where the two provisioning paths differ** — database, log groups, SGs, sha length | the path table at the top of `deployment_aws.md`, plus §Appendix F for the 2026-08-03 audit |

Still genuinely open: formal per-alert runbooks and SLOs (§14), worker autoscaling on queue depth (§10), CloudWatch alarms as IaC (§14), and upload virus scanning (§17).

> ⚠ **If you followed this guide and later adopt Terraform, do not `terraform apply` over what you clicked.** Terraform will not adopt existing resources; it will create a second copy of everything. Either import them (`terraform import`, tedious) or tear down and re-provision during a maintenance window.
