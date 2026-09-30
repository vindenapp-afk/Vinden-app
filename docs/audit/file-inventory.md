# Hatch / Vinden — Repository File Audit

_Generated 2026-09-30 by a static scan of 916 files (source, tests, config, infra, docs manifests). Purpose text is the file's own header comment; "—" means it has none. Flags are pattern matches, not confirmed bugs — see Findings for what was verified by hand._

## Workspace summary

| Workspace | Files | Lines | Test files | Test lines | Flag counts |
|---|---:|---:|---:|---:|---|
| backend | 427 | 62615 | 85 | 17104 | any×486 localhost×23 console×59 raw-sql×198 secret×32 ts-suppress×5 html×1 |
| frontend | 182 | 16440 | 19 | 1391 | console×6 localhost×5 ts-suppress×4 any×1 |
| mobile | 167 | 9090 | 0 | 0 | any×177 TODO×6 ts-suppress×4 localhost×1 |
| packages/api | 40 | 3876 | 0 | 0 | any×162 |
| design-system | 61 | 3558 | 0 | 0 | console×10 |
| infra | 35 | 2985 | 0 | 0 |  |
| README.md | 1 | 137 | 0 | 0 |  |
| .github | 1 | 79 | 0 | 0 |  |
| .gitignore | 1 | 55 | 0 | 0 |  |
| package.json | 1 | 13 | 0 | 0 |  |

## Folder index

| Folder | Files | Lines | Largest file |
|---|---:|---:|---|
| `.` | 3 | 205 | README.md (137) |
| `.github/workflows` | 1 | 79 | ci.yml (79) |
| `backend` | 4 | 190 | package.json (104) |
| `backend/ai-service` | 3 | 1493 | Research.md (1187) |
| `backend/ai-service/app` | 3 | 590 | main.py (549) |
| `backend/ai-service/app/embed` | 3 | 112 | pinecone_client.py (91) |
| `backend/ai-service/app/resume` | 4 | 238 | keywords.py (152) |
| `backend/ai-service/app/vinden` | 10 | 2269 | dribbble_adapter.py (564) |
| `backend/ai-service/tests` | 3 | 865 | test_main.py (703) |
| `backend/ai-service/tests/resume` | 3 | 166 | test_keywords.py (91) |
| `backend/ai-service/tests/vinden` | 9 | 1454 | test_dribbble_adapter.py (401) |
| `backend/prisma` | 2 | 4605 | seed.ts (2624) |
| `backend/prisma/migrations/20260702115614_init` | 1 | 117 | migration.sql (117) |
| `backend/prisma/migrations/20260704112424_stage2_social_graph` | 1 | 214 | migration.sql (214) |
| `backend/prisma/migrations/20260706120000_cascade_user_relations` | 1 | 19 | migration.sql (19) |
| `backend/prisma/migrations/20260707171947_stage3_content_feed_search` | 1 | 400 | migration.sql (400) |
| `backend/prisma/migrations/20260708100634_stage4_messaging_realtime` | 1 | 177 | migration.sql (177) |
| `backend/prisma/migrations/20260709120000_stage5_communities_full` | 1 | 157 | migration.sql (157) |
| `backend/prisma/migrations/20260710120000_stage6_events` | 1 | 145 | migration.sql (145) |
| `backend/prisma/migrations/20260711120000_stage7_jobs` | 1 | 221 | migration.sql (221) |
| `backend/prisma/migrations/20260712120000_stage8_company` | 1 | 205 | migration.sql (205) |
| `backend/prisma/migrations/20260713120000_stage9_work_section` | 1 | 168 | migration.sql (168) |
| `backend/prisma/migrations/20260722120000_vinden_work_verification` | 1 | 37 | migration.sql (37) |
| `backend/prisma/migrations/20260722150000_work_verification_skill_scores` | 1 | 6 | migration.sql (6) |
| `backend/prisma/migrations/20260723150000_gdrive_pptx_sources` | 1 | 10 | migration.sql (10) |
| `backend/prisma/migrations/20260725120000_job_matching_embeddings` | 1 | 56 | migration.sql (56) |
| `backend/prisma/migrations/20260726090000_resume_parsed_suggestions` | 1 | 9 | migration.sql (9) |
| `backend/prisma/migrations/20260727120000_dead_letter_jobs` | 1 | 18 | migration.sql (18) |
| `backend/prisma/migrations/20260727140000_feed_keyset_indexes` | 1 | 34 | migration.sql (34) |
| `backend/prisma/migrations/20260729120000_settings_account_privacy` | 1 | 58 | migration.sql (58) |
| `backend/prisma/migrations/20260802120000_work_pending_verification_status` | 1 | 11 | migration.sql (11) |
| `backend/prisma/migrations/20260802160000_work_medium_source` | 1 | 12 | migration.sql (12) |
| `backend/prisma/migrations/20260803090000_work_dribbble_source` | 1 | 18 | migration.sql (18) |
| `backend/prisma/migrations/20260929180000_email_signup_otp` | 1 | 19 | migration.sql (19) |
| `backend/scripts` | 8 | 838 | seed-load-users.ts (201) |
| `backend/scripts/debug` | 2 | 73 | diag-workers.ts (59) |
| `backend/src` | 3 | 256 | app.module.ts (121) |
| `backend/src/common/decorators` | 5 | 40 | allow-pending-deletion.decorator.ts (11) |
| `backend/src/common/exceptions` | 1 | 18 | domain.exception.ts (18) |
| `backend/src/common/filters` | 1 | 58 | http-exception.filter.ts (58) |
| `backend/src/common/guards` | 2 | 180 | auth.guard.ts (111) |
| `backend/src/common/interceptors` | 3 | 161 | rate-limit.interceptor.ts (71) |
| `backend/src/common/middleware` | 1 | 20 | request-id.middleware.ts (20) |
| `backend/src/lib/ats` | 2 | 408 | scoring.ts (215) |
| `backend/src/lib/auth` | 9 | 413 | google-verify.util.ts (112) |
| `backend/src/lib/clerk` | 3 | 77 | clerk.service.ts (64) |
| `backend/src/lib/community` | 2 | 265 | membership.ts (163) |
| `backend/src/lib/company-access` | 3 | 117 | company-access.spec.ts (63) |
| `backend/src/lib/config` | 5 | 317 | config.schema.ts (204) |
| `backend/src/lib/connections` | 2 | 119 | viewer-connection.helper.ts (62) |
| `backend/src/lib/content` | 2 | 118 | visibility.ts (97) |
| `backend/src/lib/db` | 7 | 84 | community-lock.helper.ts (28) |
| `backend/src/lib/domain` | 1 | 3 | index.ts (3) |
| `backend/src/lib/domain/events` | 2 | 226 | event-envelope.ts (205) |
| `backend/src/lib/events` | 5 | 387 | event-card.helper.ts (123) |
| `backend/src/lib/link-preview` | 2 | 121 | ssrf.ts (71) |
| `backend/src/lib/mail` | 3 | 46 | mailer.service.ts (32) |
| `backend/src/lib/matching` | 5 | 1192 | skill-families.ts (357) |
| `backend/src/lib/metrics` | 4 | 158 | metrics.service.ts (77) |
| `backend/src/lib/push` | 4 | 122 | fcm.driver.ts (52) |
| `backend/src/lib/queue` | 9 | 472 | queue.module.ts (132) |
| `backend/src/lib/redis` | 8 | 627 | cache.helper.ts (222) |
| `backend/src/lib/reports` | 1 | 59 | report.helper.ts (59) |
| `backend/src/lib/storage` | 4 | 292 | storage.service.spec.ts (146) |
| `backend/src/lib/verification` | 11 | 3131 | scoring.ts (876) |
| `backend/src/lib/work` | 1 | 34 | work.constants.ts (34) |
| `backend/src/lib/work-card` | 1 | 110 | work-card.helper.ts (110) |
| `backend/src/lib/work-feed` | 2 | 170 | scoring.spec.ts (96) |
| `backend/src/modules/canary` | 2 | 36 | canary.controller.ts (28) |
| `backend/src/modules/communities` | 9 | 2073 | communities.service.ts (502) |
| `backend/src/modules/communities/schemas` | 3 | 138 | community.schema.ts (79) |
| `backend/src/modules/company` | 15 | 3134 | company.service.ts (433) |
| `backend/src/modules/company/schemas` | 1 | 194 | company.schema.ts (194) |
| `backend/src/modules/connections` | 6 | 961 | connections.service.spec.ts (511) |
| `backend/src/modules/connections/schemas` | 2 | 85 | connection.schema.spec.ts (66) |
| `backend/src/modules/content` | 9 | 2019 | content.service.ts (617) |
| `backend/src/modules/content/schemas` | 3 | 280 | portfolio.schema.ts (157) |
| `backend/src/modules/events` | 8 | 1780 | events.service.ts (496) |
| `backend/src/modules/events/schemas` | 1 | 174 | event.schema.ts (174) |
| `backend/src/modules/feed` | 4 | 404 | feed.service.ts (372) |
| `backend/src/modules/feed/schemas` | 1 | 21 | feed.schema.ts (21) |
| `backend/src/modules/health` | 2 | 95 | health.controller.ts (85) |
| `backend/src/modules/identity` | 9 | 919 | email-auth.service.ts (222) |
| `backend/src/modules/identity/schemas` | 1 | 96 | auth.schema.ts (96) |
| `backend/src/modules/jobs` | 17 | 3077 | discovery.service.ts (852) |
| `backend/src/modules/jobs/schemas` | 1 | 222 | job.schema.ts (222) |
| `backend/src/modules/media` | 4 | 232 | media.service.ts (173) |
| `backend/src/modules/media/schemas` | 1 | 32 | media.schema.ts (32) |
| `backend/src/modules/messaging` | 10 | 2162 | message-flow.service.ts (726) |
| `backend/src/modules/messaging/schemas` | 4 | 334 | conversation.schema.spec.ts (118) |
| `backend/src/modules/notifications` | 4 | 174 | notifications.service.ts (122) |
| `backend/src/modules/notifications/schemas` | 1 | 17 | notification.schema.ts (17) |
| `backend/src/modules/onboarding` | 6 | 570 | onboarding.service.spec.ts (270) |
| `backend/src/modules/onboarding/schemas` | 2 | 351 | onboarding.schema.spec.ts (245) |
| `backend/src/modules/profile` | 8 | 1171 | profile.service.spec.ts (379) |
| `backend/src/modules/profile/schemas` | 2 | 253 | profile.schema.spec.ts (168) |
| `backend/src/modules/realtime` | 6 | 650 | realtime.gateway.ts (327) |
| `backend/src/modules/search` | 4 | 328 | search.service.ts (283) |
| `backend/src/modules/search/schemas` | 1 | 20 | search.schema.ts (20) |
| `backend/src/modules/settings` | 6 | 786 | settings.service.spec.ts (297) |
| `backend/src/modules/settings/schemas` | 2 | 111 | settings.schema.ts (71) |
| `backend/src/modules/verification` | 5 | 641 | verification.service.spec.ts (301) |
| `backend/src/modules/verification/schemas` | 1 | 71 | verification.schema.ts (71) |
| `backend/src/modules/works` | 10 | 1332 | work-feed.service.ts (368) |
| `backend/src/modules/works/schemas` | 5 | 115 | intent.schema.ts (57) |
| `backend/src/workers` | 22 | 4721 | verification.worker.spec.ts (852) |
| `backend/test` | 1 | 47 | README.md (47) |
| `backend/test/factories` | 3 | 400 | prisma-mock.factory.ts (333) |
| `backend/test/integration` | 21 | 6490 | verification.test.ts (790) |
| `backend/test/load` | 8 | 774 | README.md (177) |
| `backend/test/load/lib` | 5 | 272 | config.js (79) |
| `backend/test/setup` | 1 | 48 | test-containers.ts (48) |
| `design-system/scripts` | 7 | 418 | build-tokens.js (82) |
| `design-system/src` | 1 | 8 | index.ts (8) |
| `design-system/src/atoms` | 22 | 1243 | Icon.tsx (104) |
| `design-system/src/components` | 22 | 1247 | CheckboxCards.tsx (96) |
| `design-system/src/theme` | 7 | 512 | tokens.ts (262) |
| `design-system/tokens` | 2 | 130 | tokens.json (73) |
| `frontend` | 4 | 128 | package.json (41) |
| `frontend/e2e` | 2 | 136 | routes.spec.js (92) |
| `frontend/scripts` | 1 | 109 | realtime-smoke.mjs (109) |
| `frontend/src` | 2 | 225 | App.jsx (186) |
| `frontend/src/components` | 29 | 2033 | NotificationCard.jsx (193) |
| `frontend/src/data` | 15 | 2322 | workData.js (484) |
| `frontend/src/features/app` | 1 | 41 | ComingSoonScreen.jsx (41) |
| `frontend/src/features/auth` | 1 | 135 | LoginScreen.jsx (135) |
| `frontend/src/features/communities` | 7 | 1392 | CommunityDetailScreen.jsx (371) |
| `frontend/src/features/company` | 15 | 1556 | CompanyScreen.jsx (238) |
| `frontend/src/features/content` | 1 | 156 | BlogComposerScreen.jsx (156) |
| `frontend/src/features/events` | 5 | 737 | EventDetailScreen.jsx (275) |
| `frontend/src/features/home` | 7 | 1287 | PostComposerScreen.jsx (296) |
| `frontend/src/features/jobs` | 4 | 697 | JobPreferencesScreen.jsx (242) |
| `frontend/src/features/messages` | 3 | 461 | ConversationScreen.jsx (266) |
| `frontend/src/features/onboarding` | 9 | 811 | OnboardingFlow.test.jsx (154) |
| `frontend/src/features/profile` | 19 | 2240 | ProfileScreen.jsx (460) |
| `frontend/src/features/work` | 4 | 758 | PortfolioComposerScreen.jsx (334) |
| `frontend/src/hooks` | 4 | 216 | usePersistedState.test.js (88) |
| `frontend/src/realtime` | 1 | 160 | SocketProvider.jsx (160) |
| `frontend/src/services` | 39 | 152 | feed.test.js (76) |
| `frontend/src/state` | 4 | 430 | AuthProvider.jsx (281) |
| `frontend/src/test` | 2 | 79 | setup.js (40) |
| `frontend/src/utils` | 2 | 100 | googleSignIn.js (77) |
| `frontend/src/utils/a11y` | 1 | 79 | tapTargetSupport.js (79) |
| `infra/docker` | 1 | 147 | docker-compose.yml (147) |
| `infra/observability` | 5 | 411 | alerts.yml (176) |
| `infra/observability/grafana/dashboards` | 4 | 592 | api-red.json (184) |
| `infra/observability/grafana/provisioning/dashboards` | 1 | 20 | dashboards.yml (20) |
| `infra/observability/grafana/provisioning/datasources` | 1 | 26 | datasources.yml (26) |
| `infra/terraform/environments/production` | 1 | 146 | main.tf (146) |
| `infra/terraform/environments/staging` | 1 | 123 | main.tf (123) |
| `infra/terraform/modules/ecr` | 3 | 91 | main.tf (72) |
| `infra/terraform/modules/ecs` | 3 | 664 | main.tf (485) |
| `infra/terraform/modules/elasticache` | 3 | 122 | main.tf (69) |
| `infra/terraform/modules/neon` | 3 | 110 | main.tf (55) |
| `infra/terraform/modules/s3` | 3 | 201 | main.tf (158) |
| `infra/terraform/modules/secrets-manager` | 3 | 76 | variables.tf (44) |
| `infra/terraform/modules/vpc` | 3 | 256 | main.tf (215) |
| `mobile` | 5 | 127 | package.json (49) |
| `mobile/app` | 8 | 286 | verify-otp.tsx (124) |
| `mobile/app/(auth)` | 4 | 560 | login.tsx (200) |
| `mobile/app/(tabs)` | 6 | 56 | _layout.tsx (36) |
| `mobile/app/community` | 1 | 4 | new.tsx (4) |
| `mobile/app/community/[id]` | 2 | 16 | index.tsx (8) |
| `mobile/app/company` | 1 | 6 | new.tsx (6) |
| `mobile/app/company/[id]` | 1 | 8 | index.tsx (8) |
| `mobile/app/company/[id]/dashboard` | 2 | 16 | index.tsx (8) |
| `mobile/app/company/[id]/dashboard/jobs/[jobId]` | 1 | 8 | index.tsx (8) |
| `mobile/app/company/[id]/dashboard/jobs/[jobId]/applicants` | 2 | 16 | [applicationId].tsx (8) |
| `mobile/app/company/[id]/dashboard/jobs/[jobId]/interviews` | 1 | 8 | index.tsx (8) |
| `mobile/app/company/[id]/dashboard/jobs/[jobId]/interviews/schedule` | 1 | 8 | [applicationId].tsx (8) |
| `mobile/app/company/new` | 1 | 6 | form.tsx (6) |
| `mobile/app/events` | 1 | 8 | [id].tsx (8) |
| `mobile/app/jobs` | 2 | 12 | [id].tsx (8) |
| `mobile/app/messages` | 2 | 14 | [id].tsx (8) |
| `mobile/app/posts` | 1 | 4 | new.tsx (4) |
| `mobile/app/posts/[id]` | 2 | 16 | comments.tsx (8) |
| `mobile/app/profile` | 2 | 14 | [username].tsx (8) |
| `mobile/app/profile/edit` | 4 | 16 | education.tsx (4) |
| `mobile/app/settings` | 5 | 20 | account.tsx (4) |
| `mobile/app/work` | 3 | 20 | [id].tsx (8) |
| `mobile/src/components` | 5 | 216 | QueryBoundary.tsx (83) |
| `mobile/src/data` | 3 | 180 | roleForms.ts (108) |
| `mobile/src/features/auth` | 4 | 193 | OtpInput.tsx (97) |
| `mobile/src/features/communities` | 4 | 611 | CommunityDetailScreen.tsx (261) |
| `mobile/src/features/company` | 10 | 1160 | CompanyScreen.tsx (243) |
| `mobile/src/features/events` | 2 | 258 | EventDetailScreen.tsx (166) |
| `mobile/src/features/home` | 8 | 1010 | HomeFeedScreen.tsx (190) |
| `mobile/src/features/jobs` | 3 | 490 | JobPreferencesScreen.tsx (201) |
| `mobile/src/features/messages` | 2 | 307 | ConversationScreen.tsx (210) |
| `mobile/src/features/onboarding` | 9 | 658 | RoleDetailsStep.tsx (151) |
| `mobile/src/features/profile` | 6 | 869 | ProfileScreen.tsx (266) |
| `mobile/src/features/settings` | 5 | 376 | PrivacySettingsScreen.tsx (98) |
| `mobile/src/features/work` | 4 | 608 | PortfolioComposerScreen.tsx (249) |
| `mobile/src/realtime` | 1 | 164 | SocketProvider.tsx (164) |
| `mobile/src/services` | 36 | 72 | ApiError.ts (2) |
| `mobile/src/state` | 3 | 468 | AuthProvider.tsx (397) |
| `mobile/src/utils` | 4 | 201 | googleSignIn.ts (124) |
| `packages/api/src` | 40 | 3876 | communities.hooks.ts (229) |

## Per-folder, per-file detail


---

# .


### `./`  — 3 files, 205 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| .gitignore | 55 | other | — | — |  |
| package.json | 13 | config/data | — | — |  |
| README.md | 137 | doc | — | — |  |

---

# .github


### `.github/workflows/`  — 1 files, 79 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ci.yml | 79 | config/data | — | — |  |

---

# backend


### `backend/`  — 4 files, 190 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| eslint.config.mjs | 38 | module | default | — |  |
| jest.config.ts | 15 | module | default | — |  |
| package.json | 104 | config/data | — | /*.ts\"", |  |
| tsconfig.json | 33 | config/data | — | — |  |

### `backend/ai-service/`  — 3 files, 1493 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| README.md | 25 | doc | — | — |  |
| Research.md | 1187 | doc | — | — |  |
| vinden-verification-scoring-system.md | 281 | doc | — | — |  |

### `backend/ai-service/app/`  — 3 files, 590 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| config.py | 40 | other | — | — |  |
| main.py | 549 | other | — | — | LARGE |

### `backend/ai-service/app/embed/`  — 3 files, 112 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| pinecone_client.py | 91 | other | — | — |  |
| schemas.py | 20 | other | — | — |  |

### `backend/ai-service/app/resume/`  — 4 files, 238 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| extractor.py | 52 | other | — | — |  |
| keywords.py | 152 | other | — | — |  |
| schemas.py | 33 | other | — | — |  |

### `backend/ai-service/app/vinden/`  — 10 files, 2269 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| code_sampler.py | 211 | other | — | — | any×1 |
| dribbble_adapter.py | 564 | other | — | — | LARGE |
| gdrive_adapter.py | 71 | other | — | — |  |
| github_adapter.py | 239 | other | — | — |  |
| llm.py | 246 | other | — | — |  |
| medium_adapter.py | 513 | other | — | — | LARGE |
| pdf_adapter.py | 78 | other | — | — |  |
| pptx_adapter.py | 77 | other | — | — |  |
| schemas.py | 269 | other | — | — |  |

### `backend/ai-service/tests/`  — 3 files, 865 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| test_embed.py | 161 | other | — | — |  |
| test_main.py | 703 | other | — | — | localhost×2 LARGE |

### `backend/ai-service/tests/resume/`  — 3 files, 166 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| test_extractor.py | 74 | other | — | — |  |
| test_keywords.py | 91 | other | — | — |  |

### `backend/ai-service/tests/vinden/`  — 9 files, 1454 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| __init__.py | 1 | other | — | — |  |
| test_code_sampler.py | 106 | other | — | — |  |
| test_dribbble_adapter.py | 401 | other | — | — |  |
| test_gdrive_adapter.py | 89 | other | — | — |  |
| test_github_adapter.py | 165 | other | — | — |  |
| test_llm.py | 217 | other | — | — |  |
| test_medium_adapter.py | 324 | other | — | — |  |
| test_pdf_adapter.py | 73 | other | — | — |  |
| test_pptx_adapter.py | 78 | other | — | — |  |

### `backend/prisma/`  — 2 files, 4605 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| schema.prisma | 1981 | config/data | — | `vector` (pgvector) backs job matching. Local dev needs the |  |
| seed.ts | 2624 | module | TOPIC_CATALOG | — | any×7 console×12 LARGE |

### `backend/prisma/migrations/20260702115614_init/`  — 1 files, 117 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 117 | config/data | — | — |  |

### `backend/prisma/migrations/20260704112424_stage2_social_graph/`  — 1 files, 214 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 214 | config/data | — | — |  |

### `backend/prisma/migrations/20260706120000_cascade_user_relations/`  — 1 files, 19 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 19 | config/data | — | — |  |

### `backend/prisma/migrations/20260707171947_stage3_content_feed_search/`  — 1 files, 400 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 400 | config/data | — | — |  |

### `backend/prisma/migrations/20260708100634_stage4_messaging_realtime/`  — 1 files, 177 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 177 | config/data | — | — |  |

### `backend/prisma/migrations/20260709120000_stage5_communities_full/`  — 1 files, 157 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 157 | config/data | — | — |  |

### `backend/prisma/migrations/20260710120000_stage6_events/`  — 1 files, 145 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 145 | config/data | — | — |  |

### `backend/prisma/migrations/20260711120000_stage7_jobs/`  — 1 files, 221 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 221 | config/data | — | — |  |

### `backend/prisma/migrations/20260712120000_stage8_company/`  — 1 files, 205 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 205 | config/data | — | — |  |

### `backend/prisma/migrations/20260713120000_stage9_work_section/`  — 1 files, 168 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 168 | config/data | — | — |  |

### `backend/prisma/migrations/20260722120000_vinden_work_verification/`  — 1 files, 37 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 37 | config/data | — | — |  |

### `backend/prisma/migrations/20260722150000_work_verification_skill_scores/`  — 1 files, 6 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 6 | config/data | — | — |  |

### `backend/prisma/migrations/20260723150000_gdrive_pptx_sources/`  — 1 files, 10 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 10 | config/data | — | — |  |

### `backend/prisma/migrations/20260725120000_job_matching_embeddings/`  — 1 files, 56 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 56 | config/data | — | — |  |

### `backend/prisma/migrations/20260726090000_resume_parsed_suggestions/`  — 1 files, 9 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 9 | config/data | — | — |  |

### `backend/prisma/migrations/20260727120000_dead_letter_jobs/`  — 1 files, 18 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 18 | config/data | — | — |  |

### `backend/prisma/migrations/20260727140000_feed_keyset_indexes/`  — 1 files, 34 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 34 | config/data | — | — |  |

### `backend/prisma/migrations/20260729120000_settings_account_privacy/`  — 1 files, 58 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 58 | config/data | — | — |  |

### `backend/prisma/migrations/20260802120000_work_pending_verification_status/`  — 1 files, 11 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 11 | config/data | — | — |  |

### `backend/prisma/migrations/20260802160000_work_medium_source/`  — 1 files, 12 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 12 | config/data | — | — |  |

### `backend/prisma/migrations/20260803090000_work_dribbble_source/`  — 1 files, 18 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 18 | config/data | — | — |  |

### `backend/prisma/migrations/20260929180000_email_signup_otp/`  — 1 files, 19 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| migration.sql | 19 | config/data | — | — |  |

### `backend/scripts/`  — 8 files, 838 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| backfill-match-index.ts | 97 | module | — | — | console×6 raw-sql×1 localhost×1 |
| delete-user.ts | 92 | module | — | Hard-deletes a user and all their data from the dev DB by email, so signing | console×3 |
| dev-tunnel-mux.js | 152 | module | — | — | console×5 localhost×1 |
| dev.sh | 11 | other | — | — | localhost×1 |
| explain-match.ts | 137 | module | — | Prints WHY a seeker gets the job feed they get: their weighted skill profile, | console×9 raw-sql×2 |
| hash-password.ts | 24 | module | — | Generate the value for ADMIN_PASSWORD_HASH. | console×1 |
| replay-dlq.ts | 124 | module | — | Stage 10 (WS1.3) — Replay dead-lettered BullMQ jobs. | any×1 console×8 |
| seed-load-users.ts | 201 | module | — | Stage 10 (WS6.1) — provision the fixture the k6 load suite drives. | console×9 |

### `backend/scripts/debug/`  — 2 files, 73 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| diag-workers.ts | 59 | module | — | — | any×2 console×5 |
| README.md | 14 | doc | — | — |  |

### `backend/src/`  — 3 files, 256 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| app.module.ts | 121 | module | AppModule | — |  |
| main.ts | 105 | module | — | Behind the ALB (one proxy hop), req.ip must come from X-Forwarded-For or |  |
| tracing.ts | 30 | module | — | Stage 10 (WS2.3): OTLP export is now actually wired. When |  |

### `backend/src/common/decorators/`  — 5 files, 40 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| allow-pending-deletion.decorator.ts | 11 | module | ALLOW_PENDING_DELETION_KEY, AllowPendingDeletion | Marks a route as reachable by a `pending_deletion` account. |  |
| current-user.decorator.ts | 10 | module | CurrentUser | — |  |
| public.decorator.ts | 5 | module | IS_PUBLIC_KEY, Public | — |  |
| rate-limit.decorator.ts | 4 | module | RateLimit | — |  |
| skip-onboarding.decorator.ts | 10 | module | SKIP_ONBOARDING_CHECK_KEY, SkipOnboardingCheck | Marks a route or controller as exempt from the onboarding gateway guard. |  |

### `backend/src/common/exceptions/`  — 1 files, 18 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| domain.exception.ts | 18 | module | DomainException | — |  |

### `backend/src/common/filters/`  — 1 files, 58 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| http-exception.filter.ts | 58 | module | HttpExceptionFilter | — | any×2 |

### `backend/src/common/guards/`  — 2 files, 180 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| auth.guard.ts | 111 | guard | Principal, ClerkAuthGuard | Our internal UUID (from users table) | any×1 NO-TEST |
| onboarding.guard.ts | 69 | guard | OnboardingGuard | Onboarding Gateway Guard (arch §4.1). | NO-TEST |

### `backend/src/common/interceptors/`  — 3 files, 161 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| idempotency.interceptor.ts | 48 | module | IdempotencyInterceptor | — | any×1 |
| metrics.interceptor.ts | 42 | module | MetricsInterceptor | Stage 10 (WS2.1) — RED metrics per route class. Labels use |  |
| rate-limit.interceptor.ts | 71 | module | RateLimitInterceptor | Stage 9: Work Section anti-abuse (userId-keyed via the interceptor). | any×2 |

### `backend/src/common/middleware/`  — 1 files, 20 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| request-id.middleware.ts | 20 | module | requestContext, RequestIdMiddleware | Set the property on the request object so that Pino can read it |  |

### `backend/src/lib/ats/`  — 2 files, 408 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| scoring.spec.ts | 193 | test | — | — |  |
| scoring.ts | 215 | module | ATS_WEIGHTS, COMPLETENESS_WEIGHTS, AtsJobInput, AtsSeekerInput, AtsScores, experienceLevelScore +2 | Stage 7 (WS7.1) / Stage 8 (WS6.3) — pure, deterministic ATS scorer. No I/O, no |  |

### `backend/src/lib/auth/`  — 9 files, 413 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| auth-token.service.ts | 42 | service | LocalTokenClaims, AuthTokenService | 30 days. Stateless — no server-side session store, no refresh token (yet). | NO-TEST |
| auth.module.ts | 14 | module | AuthModule | Local session-token auth (`lib/auth`). `@Global` so `ClerkService` and the |  |
| base64url.ts | 21 | module | b64urlEncode, b64urlDecode | base64url helpers used by the JWT and password utilities. Built on the |  |
| google-verify.util.ts | 112 | module | GoogleIdClaims, verifyGoogleIdToken | Verify a Google Sign-In **ID token** (RS256, signed by Google's rotating | NO-TEST |
| index.ts | 6 | module | — | — |  |
| password.util.spec.ts | 26 | test | — | — |  |
| password.util.ts | 60 | module | hashPassword, verifyPassword | Password hashing with **PBKDF2-SHA256 via Web Crypto** — no `bcrypt`/`argon2` |  |
| token.util.spec.ts | 35 | test | — | — | secret×1 |
| token.util.ts | 97 | module | JwtPayload, signJwt, verifyJwt | Minimal HS256 JWT, signed and verified with **Web Crypto** |  |

### `backend/src/lib/clerk/`  — 3 files, 77 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| clerk.module.ts | 10 | module | ClerkModule | — |  |
| clerk.service.ts | 64 | service | LOAD_TEST_PREFIX, ClerkTokenPayload, ClerkService | Session-token verification for the HTTP guard and the realtime gateway. | NO-TEST |
| index.ts | 3 | module | — | — |  |

### `backend/src/lib/community/`  — 2 files, 265 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| event-gate.spec.ts | 102 | test | — | — | any×3 |
| membership.ts | 163 | module | isActiveCommunityMember, assertCanPostInCommunity, communityDiscussionOpenAllowed, communityDiscussionSendAllowed, assertCanCreateCommunityEvent, getActiveCommunityRole | Shared community-membership predicate. Kept in `lib/` — not inside a module — |  |

### `backend/src/lib/company-access/`  — 3 files, 117 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| company-access.spec.ts | 63 | test | — | — | any×2 |
| company-access.ts | 52 | module | CompanyRole, getCompanyRole, assertRecruiter, assertAdmin | Stage 8 (§15.2) — the one shared reader of `company_members` for contextual |  |
| index.ts | 2 | module | — | — |  |

### `backend/src/lib/config/`  — 5 files, 317 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| config.module.ts | 22 | module | ConfigModule | Only validate if process.env isn't already populated with everything we need from tests |  |
| config.schema.spec.ts | 74 | test | — | Guards the production-only refusals in configSchema. Each of these exists | secret×4 |
| config.schema.ts | 204 | schema/dto | configSchema, AppConfig | Stage 10: one image, two ECS services. `api` serves HTTP/WS and registers | localhost×1 |
| config.service.ts | 13 | service | HatchConfigService | — | NO-TEST |
| index.ts | 4 | module | — | — |  |

### `backend/src/lib/connections/`  — 2 files, 119 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| viewer-connection.helper.spec.ts | 57 | test | — | — | any×3 raw-sql×4 |
| viewer-connection.helper.ts | 62 | module | ViewerConnectionState, viewerConnectionStateSelect, ViewerConnectionRow, resolveViewerConnectionState, loadViewerConnectionState | The one place the "what is the viewer's edge to this author?" projection is | raw-sql×1 |

### `backend/src/lib/content/`  — 2 files, 118 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| mention.util.ts | 21 | module | parseMentions | Parse `@username` mention tokens out of free text (post/comment bodies). | NO-TEST |
| visibility.ts | 97 | module | ownVisibleStatusPredicate, postVisibilityPredicate | Shared post-visibility predicate (arch §4.6), reused by the home feed (WS6), |  |

### `backend/src/lib/db/`  — 7 files, 84 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| community-lock.helper.ts | 28 | module | acquireCommunityRolesLock, ROLE_CAPS | Stage 5 (WS4.1) — serialize all role-composition mutations for a single | raw-sql×1 |
| db.module.ts | 10 | module | DbModule | — |  |
| id.helper.ts | 3 | module | generateId | — |  |
| index.ts | 7 | module | — | — |  |
| prisma.service.ts | 9 | service | PrismaService | — | NO-TEST |
| raw-query.helper.ts | 13 | module | rawQuery, rawExecute | Typed wrapper for $queryRaw — used for FTS, locking, advisory locks | raw-sql×4 |
| transaction.helper.ts | 14 | module | withTransaction | — |  |

### `backend/src/lib/domain/`  — 1 files, 3 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |

### `backend/src/lib/domain/events/`  — 2 files, 226 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| event-envelope.ts | 205 | module | DomainEventType, DomainEvent | Stage 0 / Testing |  |
| event-factory.ts | 21 | module | createDomainEvent | — |  |

### `backend/src/lib/events/`  — 5 files, 387 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| event-card.helper.ts | 123 | module | EVENT_CARD_SELECT, EventCardRow, EventCardDto, EventCardEntity, mapEventCardEntity, mapEventCard | Stage 6 (WS7.1) — the one place the event-card DTO shape is defined. Feed's |  |
| ics.spec.ts | 56 | test | — | CRLF line endings (RFC 5545). |  |
| ics.ts | 77 | module | IcsEvent, buildIcs | Stage 6 (WS7.2) — hand-rolled RFC-5545 VEVENT builder. The subset needed for |  |
| visibility.spec.ts | 50 | test | — | — |  |
| visibility.ts | 81 | module | EffectiveEventStatus, effectiveStatus, isFull, eventVisibilityPredicate | Stage 6 — shared event helpers. Kept in `lib/` (not the events module) so |  |

### `backend/src/lib/link-preview/`  — 2 files, 121 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ssrf.spec.ts | 50 | test | — | — | localhost×1 |
| ssrf.ts | 71 | module | isBlockedIp, assertPublicHttpUrl | SSRF guard for the link-preview fetcher (WS7.3). Rejects any URL whose host |  |

### `backend/src/lib/mail/`  — 3 files, 46 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| mail.module.ts | 11 | module | MailModule | @Global so any module can inject MailerService without re-importing this one. |  |
| mailer.service.ts | 32 | service | MailerService | Thin nodemailer wrapper. Local dev points SMTP_URL at MailHog (see | localhost×1 NO-TEST |

### `backend/src/lib/matching/`  — 5 files, 1192 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| match-scoring.spec.ts | 277 | test | — | A backend engineer with verified evidence — the running example. |  |
| match-scoring.ts | 299 | module | SOURCE_WEIGHTS, SkillSource, MATCH_WEIGHTS, SkillClaim, WeightedSkill, buildSkillProfile +10 | Pure, deterministic job↔seeker scoring. No I/O — the same shape as |  |
| skill-aliases.spec.ts | 137 | test | — | — |  |
| skill-aliases.ts | 122 | module | canonicalSkill, sameSkill, skillVariants, expandSkillVariants | Skill-name canonicalisation for matching. |  |
| skill-families.ts | 357 | module | FAMILIES, Family, familiesForSkill, familyDistribution, jobFamilies, FAMILY_FACTORS +1 | Skill → role-family taxonomy for job matching. |  |

### `backend/src/lib/metrics/`  — 4 files, 158 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| metrics.module.ts | 11 | module | MetricsModule | Stage 10 — global so workers/gateways record without importing anything. |  |
| metrics.service.spec.ts | 67 | test | — | default process metrics collected too |  |
| metrics.service.ts | 77 | service | MetricsService | Stage 10 (WS2.1) — the Prometheus instrument registry. One isolated Registry |  |

### `backend/src/lib/push/`  — 4 files, 122 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| fcm.driver.ts | 52 | module | FcmPushDriver | FCM driver (behind PUSH_DRIVER=fcm). APNs rides through FCM. The | any×2 ts-suppress×3 |
| log.driver.ts | 19 | module | LogPushDriver | Default driver for dev/CI: structured-logs the payload instead of hitting a |  |
| push-driver.provider.ts | 29 | module | pushDriverProvider | Chooses the push driver from config at boot. `fcm` requires |  |
| push-driver.ts | 22 | module | PUSH_DRIVER, PushMessage, PushDriver | Push driver seam (Stage 4). Keeps FCM/APNs credentials out of the critical |  |

### `backend/src/lib/queue/`  — 9 files, 472 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| delayed-job.helper.ts | 21 | module | DelayedJobHelper | — |  |
| dlq.service.ts | 100 | service | DlqService | Stage 10 (WS1.2) — Dead-letter capture. Creates a QueueEvents listener per | any×1 NO-TEST |
| event-dispatcher.service.ts | 19 | service | EventDispatcher | — | NO-TEST |
| idempotent-handler.ts | 33 | module | IdempotentEventHandler | Property injection, not constructor injection: Nest's @Inject() param |  |
| job-names.ts | 43 | module | SCHEDULED_POST_PUBLISH_JOB, COUNTER_RECONCILE_JOB, LINK_PREVIEW_FETCH_JOB, EVENT_GO_LIVE_JOB, EVENT_GO_PAST_JOB, EVENT_REMINDER_JOB +2 | Named jobs enqueued onto the shared SCHEDULER queue (delayed / repeatable). |  |
| process-role.ts | 23 | module | RUNS_WORKERS, workerProviders | Stage 10 — the api/worker process split (PROCESS_ROLE env, config.schema). |  |
| queue-metrics.service.ts | 79 | service | QueueMetricsService | Stage 10 (WS2.1) — polls BullMQ job counts into the `queue_jobs` gauge every | NO-TEST |
| queue.module.ts | 132 | module | QueueModule | — | any×1 |
| queues.ts | 22 | module | QUEUES | Stage 4: Messaging & Real-time |  |

### `backend/src/lib/redis/`  — 8 files, 627 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| cache.helper.spec.ts | 183 | test | — | Minimal in-memory stand-in for the two ioredis calls CacheHelper makes | any×1 |
| cache.helper.ts | 222 | module | ReadThroughOptions, CacheHelper | Envelope stored in Redis: the value plus the epoch-ms it stops being fresh. |  |
| idempotency.store.ts | 32 | module | CachedResponse, IdempotencyStore | — |  |
| index.ts | 7 | module | — | — |  |
| pubsub.ts | 63 | module | PubSubHandler, PubSubService | — | any×2 |
| rate-limiter.ts | 40 | module | SlidingWindowRateLimiter | — |  |
| redis.module.ts | 30 | module | RedisModule | — |  |
| redis.provider.ts | 50 | module | CACHE_REDIS, PUBSUB_SUB_REDIS, QUEUE_REDIS, cacheRedisProvider, pubsubSubRedisProvider, queueRedisProvider | — |  |

### `backend/src/lib/reports/`  — 1 files, 59 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| report.helper.ts | 59 | module | FileReportInput, fileReport, resolveReport | Stage 5 / WS7.1 — shared `reports` table helper (arch §4.7 cross-cutting). |  |

### `backend/src/lib/storage/`  — 4 files, 292 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| storage.module.ts | 10 | module | StorageModule | — |  |
| storage.service.spec.ts | 146 | test | — | getCdnUrl is the single source of media display URLs. Feed/content/company/ | localhost×5 secret×2 |
| storage.service.ts | 133 | service | StorageService | Static keys are optional: when absent (production on ECS) the SDK's |  |

### `backend/src/lib/verification/`  — 11 files, 3131 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| constants.ts | 41 | module | VERIFIED_THRESHOLD, OWNERSHIP_CAP, REPORT_VERSION, RECENT_PUSH_DAYS, COMPLEXITY_SCORES, PDF_SUBSTANTIAL_PAGES +3 | Vinden V1 — verification constants (§0-16, WS3). Pure data, no imports. |  |
| ownership.spec.ts | 433 | test | — | — |  |
| ownership.ts | 442 | module | HatchUserIdentity, GithubOwnershipEvidence, PdfOwnershipEvidence, GdriveOwnershipEvidence, MediumOwnershipEvidence, DribbbleOwnershipEvidence +12 | Vinden V1 (§0-2/§0-7) — pure ownership evidence matcher. The sidecar returns |  |
| scoring.spec.ts | 535 | test | — | — |  |
| scoring.ts | 876 | module | VERIFICATION_WEIGHTS, WORK_SCORE_WEIGHTS, MAX_CONFIDENCE, SidecarCommitAuthor, SidecarCommitLogEntry, SidecarGithubSource +20 | Vinden V1 (§0-8, WS3) — pure verification-confidence + Work-Score computation. | LARGE |
| skills.spec.ts | 117 | test | — | — |  |
| skills.ts | 126 | module | normalizeSkill, canonicalizeSkills, SkillScoreEntry, canonicalizeSkillScores, SkillEvidence, computeSkillEvidence | Vinden V1 (§0-13) — skill canonicalization + declared∩detected intersection. |  |
| source.spec.ts | 192 | test | — | — |  |
| source.ts | 178 | module | VerificationSource, isMediumUrl, isDribbbleShotUrl, isDribbbleProfileUrl, PPTX_CONTENT_TYPE, classifyDocsUrl +3 | medium.com article URLs (Research.md §Medium B). Mirrors the sidecar's |  |
| suggestions.spec.ts | 32 | test | — | — |  |
| suggestions.ts | 159 | module | buildImprovementSuggestions | Vinden V1 (§0-16) — pure signal-code → actionable-copy mapping. Owner-only: |  |

### `backend/src/lib/work/`  — 1 files, 34 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| work.constants.ts | 34 | module | WORK_INTENT_TYPES, WorkIntentTypeValue, WORK_INTENT_STATUSES, WORK_VIEW_SOURCES, WORK_LINK_TYPES, MAX_WORK_SKILLS +3 | Stage 9 — shared Work-Section constants. Kept in `lib/` so both the content |  |

### `backend/src/lib/work-card/`  — 1 files, 110 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| work-card.helper.ts | 110 | module | WorkIntentCard, WorkMetaParts, WorkMeta, emptyWorkMetaParts, loadWorkMetaParts, buildWorkMeta | Stage 9 (WS7.4) — shared work-card metadata hydration. Kept in `lib/` (the |  |

### `backend/src/lib/work-feed/`  — 2 files, 170 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| scoring.spec.ts | 96 | test | — | — |  |
| scoring.ts | 74 | module | WORK_FEED_WEIGHTS, WorkFeedWeights, WorkScoreInput, scoreComponents, scoreWork | Stage 9 (WS7.1) — pure, deterministic work-feed scorer. Mirrors the ATS |  |

### `backend/src/modules/canary/`  — 2 files, 36 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| canary.controller.ts | 28 | controller | CanaryController | — | NO-TEST |
| canary.module.ts | 8 | module | CanaryModule | — |  |

### `backend/src/modules/communities/`  — 9 files, 2073 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| admin.controller.ts | 250 | controller | AdminController | — | NO-TEST |
| communities.controller.ts | 139 | controller | CommunitiesController | — | NO-TEST |
| communities.module.ts | 34 | module | CommunitiesModule | Stage 5: Communities (full module). Built on Stage-2 Communities-core. |  |
| communities.service.ts | 502 | service | CommunitiesService | — | NO-TEST LARGE |
| community-analytics.service.ts | 152 | service | CommunityAnalyticsService | Stage 5 / WS8.2 — analyst panel reads. Pre-aggregated `community_analytics_daily` | NO-TEST |
| index.ts | 4 | module | — | — |  |
| invites.service.ts | 261 | service | InvitesService | — | any×2 NO-TEST |
| membership.service.ts | 486 | service | ROLE_RANK, MembershipService | Admin ⊃ Moderator ⊃ Analyst ⊃ member — a linear rank makes the panel matrix a compare. | NO-TEST |
| moderation.service.ts | 245 | service | ModerationService | — | any×1 NO-TEST |

### `backend/src/modules/communities/schemas/`  — 3 files, 138 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| community.schema.ts | 79 | schema/dto | createCommunitySchema, CreateCommunityDto, updateCommunitySchema, UpdateCommunityDto, guidelinesSchema, GuidelinesDto +8 | — |  |
| membership.schema.ts | 32 | schema/dto | setRolesSchema, SetRolesDto, setMemberRoleSchema, SetMemberRoleDto, patchMemberSchema, PatchMemberDto +5 | — |  |
| moderation.schema.ts | 27 | schema/dto | reportMemberSchema, ReportMemberDto, listReportsSchema, ListReportsDto, reportActionSchema, ReportActionDto +2 | — |  |

### `backend/src/modules/company/`  — 15 files, 3134 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| company.controller.ts | 339 | controller | CompanyController, ApplicationsRecruiterController, InterviewsController | — | NO-TEST |
| company.module.ts | 39 | module | CompanyModule | Stage 8: Company & Recruiter Panel. Owns all `companies`/`company_*`/ |  |
| company.service.spec.ts | 223 | test | — | — | any×11 raw-sql×5 |
| company.service.ts | 433 | service | CompanyService | — | any×2 raw-sql×3 |
| index.ts | 2 | module | — | — |  |
| interviews.service.spec.ts | 257 | test | — | — | any×13 raw-sql×9 |
| interviews.service.ts | 370 | service | InterviewsService | — | raw-sql×2 |
| members.service.spec.ts | 197 | test | — | — | any×14 |
| members.service.ts | 174 | service | MembersService | Stage 8 (WS3.3) — the §15.2 authz data. Admin-managed, minimal: no |  |
| overview.service.spec.ts | 155 | test | — | — | any×9 |
| overview.service.ts | 155 | service | OverviewService | Stage 8 (WS4.2–4.4) — public company profile tabs. Overview rails are backed |  |
| people.service.spec.ts | 135 | test | — | — | any×9 |
| people.service.ts | 149 | service | PeopleService | Stage 8 (WS4.1) — People tab + mutual-connection previews. Reads |  |
| recruiting.service.spec.ts | 281 | test | — | WS9.5 item 2 — contextual authorization (§15.2). Every job-write and | any×17 |
| recruiting.service.ts | 225 | service | RecruitingService | Stage 8 (WS5–WS6) — recruiter orchestration. Every route asserts recruiter | any×1 |

### `backend/src/modules/company/schemas/`  — 1 files, 194 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| company.schema.ts | 194 | schema/dto | COMPANY_SIZES, COMPANY_TYPES, INVESTMENT_STAGES, SOCIAL_PLATFORMS, MEMBER_ROLES, INTERVIEW_MODES +35 | Stage 8 — Company & Recruiter Panel request/response schemas. One Zod schema |  |

### `backend/src/modules/connections/`  — 6 files, 961 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| connections.controller.spec.ts | 61 | test | — | — | any×5 |
| connections.controller.ts | 49 | controller | ConnectionsController | — |  |
| connections.module.ts | 11 | module | ConnectionsModule | — |  |
| connections.service.spec.ts | 511 | test | — | — | any×23 raw-sql×13 |
| connections.service.ts | 326 | service | ConnectionsService | — | any×2 raw-sql×2 |
| index.ts | 3 | module | — | — |  |

### `backend/src/modules/connections/schemas/`  — 2 files, 85 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| connection.schema.spec.ts | 66 | test | — | — |  |
| connection.schema.ts | 19 | schema/dto | createConnectionSchema, CreateConnectionDto, updateConnectionSchema, UpdateConnectionDto, listConnectionsSchema, ListConnectionsDto | — |  |

### `backend/src/modules/content/`  — 9 files, 2019 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| blog.service.ts | 201 | service | BlogService | Stage 3 / WS4 — blog (article) editor. A blog is a `posts` row | raw-sql×1 NO-TEST |
| content.controller.ts | 49 | controller | ContentController | Stage 8 (WS4.3) — Overview-rail "view all". Literal `company` segment is | NO-TEST |
| content.module.ts | 35 | module | ContentModule | A module that declares a @Processor must register its queue here, or |  |
| content.service.ts | 617 | service | EDIT_WINDOW_MS, MAX_SCHEDULE_AHEAD_MS, ContentService | Posts may be edited only within this window of creation (arch §10.3). | any×6 raw-sql×1 NO-TEST LARGE |
| editor.controller.ts | 58 | controller | EditorController | WS4 — blog (article) and portfolio (work) editors. | NO-TEST |
| engagement.controller.ts | 116 | controller | EngagementController | WS5 — engagement (reactions, comments, reposts, saves, share, report, mute). | NO-TEST |
| engagement.service.ts | 421 | service | EngagementService | Max reply nesting: 3 levels → depths 0,1,2 (arch §10.1). | any×1 NO-TEST |
| index.ts | 6 | module | — | — |  |
| portfolio.service.ts | 516 | service | WorkIntentInput, MAX_PORTFOLIOS_PER_USER, PortfolioService | Stage 9 — intent replace-set item accepted by the barrel + create/update flow. | raw-sql×1 NO-TEST LARGE |

### `backend/src/modules/content/schemas/`  — 3 files, 280 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| blog.schema.ts | 32 | schema/dto | createBlogSchema, CreateBlogDto, updateBlogSchema, UpdateBlogDto | Stage 3 / WS4 — blog (article) editor. Content is a Markdown string stored |  |
| portfolio.schema.ts | 157 | schema/dto | workSkillsField, workIntentsField, portfolioBlockSchema, createPortfolioSchema, CreatePortfolioDto, updatePortfolioSchema +1 | Stage 9 — authored work metadata (ships in the create/update form). Skills are |  |
| post.schema.ts | 91 | schema/dto | MAX_POST_CONTENT, MAX_POST_TAGS, MAX_POST_MEDIA, createPostSchema, CreatePostDto, updatePostSchema +9 | Stage 3 / WS3 — post create/edit/engagement request schemas. |  |

### `backend/src/modules/events/`  — 8 files, 1780 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| discovery.service.ts | 463 | service | DiscoveryService | — | any×6 raw-sql×6 NO-TEST |
| events.controller.ts | 130 | controller | EventsController | — | NO-TEST |
| events.module.ts | 46 | module | EventsModule | Stage 6: Events. Owns all `events*` tables. Imports the ContentModule barrel |  |
| events.service.spec.ts | 302 | test | — | — | any×19 |
| events.service.ts | 496 | service | EventsService | — |  |
| index.ts | 3 | module | — | — |  |
| rsvp.service.spec.ts | 165 | test | — | — | any×3 raw-sql×10 |
| rsvp.service.ts | 175 | service | RsvpService | — | any×1 raw-sql×2 |

### `backend/src/modules/events/schemas/`  — 1 files, 174 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| event.schema.ts | 174 | schema/dto | MAX_EVENT_TAGS, MAX_EVENT_SPEAKERS, MAX_EVENT_GUIDELINES, EVENT_CATEGORIES, EVENT_TYPES, createEventSchema +9 | Stage 6 — Events request schemas. Temporal invariants that need a |  |

### `backend/src/modules/feed/`  — 4 files, 404 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| feed.controller.ts | 16 | controller | FeedController | — | NO-TEST |
| feed.module.ts | 13 | module | FeedModule | — |  |
| feed.service.ts | 372 | service | FeedService | Vinden V1: 'published' everywhere except the author's own profile feed, | raw-sql×3 NO-TEST |
| index.ts | 3 | module | — | — |  |

### `backend/src/modules/feed/schemas/`  — 1 files, 21 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| feed.schema.ts | 21 | schema/dto | homeFeedQuerySchema, HomeFeedQueryDto, savedPostsQuerySchema, SavedPostsQueryDto | Stage 3 / WS6 — home feed read surface. Cursor pagination only (never offset). |  |

### `backend/src/modules/health/`  — 2 files, 95 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| health.controller.ts | 85 | controller | HealthController | — | raw-sql×1 NO-TEST |
| health.module.ts | 10 | module | HealthModule | — |  |

### `backend/src/modules/identity/`  — 9 files, 919 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| email-auth.service.ts | 222 | service | EmailAuthService | — | NO-TEST |
| google-auth.service.ts | 85 | service | GoogleAuthService | Google Sign-In. The frontend obtains a Google **ID token** (via Google | NO-TEST |
| identity.controller.ts | 181 | controller | IdentityController | — | NO-TEST |
| identity.module.ts | 14 | module | IdentityModule | — |  |
| identity.service.spec.ts | 80 | test | — | — | any×2 |
| identity.service.ts | 161 | service | RoutingDecision, IdentityService | Null until onboarding assigns one. Clients that address the profile | ts-suppress×2 |
| index.ts | 3 | module | — | — |  |
| local-auth.service.spec.ts | 89 | test | — | PBKDF2 at 210k iterations is deliberately slow — well over Jest's 5s | any×4 secret×4 |
| local-auth.service.ts | 84 | service | LocalAuthService | The single local admin's synthetic `clerk_id`. Using the `clerk_id` column |  |

### `backend/src/modules/identity/schemas/`  — 1 files, 96 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| auth.schema.ts | 96 | schema/dto | routingDecisionSchema, RoutingDecisionDto, sessionListItemSchema, sessionListResponseSchema, SessionListResponseDto, loginSchema +14 | ---- Auth Response Schemas ---- |  |

### `backend/src/modules/jobs/`  — 17 files, 3077 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| applications.service.spec.ts | 107 | test | — | — | any×11 raw-sql×7 |
| applications.service.ts | 174 | service | ApplicationsService | Stage 7 (WS5.1 + WS5.3) — apply + applied list. Apply gates on the profile | raw-sql×2 |
| discovery.service.ts | 852 | service | CARD_COLS, CardRow, DiscoveryService, roleTokens | Raw columns aliased to the card row shape. | any×2 raw-sql×7 NO-TEST LARGE |
| index.ts | 6 | module | — | Job matching — exported for scripts/backfill-match-index.ts. |  |
| jobs.controller.ts | 123 | controller | JobsController | — | NO-TEST |
| jobs.module.ts | 44 | module | JobsModule | Stage 7: Jobs & ATS. Owns the `companies` stub (temporarily — Stage 8's |  |
| jobs.service.spec.ts | 100 | test | — | — | any×5 |
| jobs.service.ts | 380 | service | JobsService, assertLegalTransition | Forward pipeline rank (rejected is reachable from any non-terminal state). | any×3 |
| match-feed.service.ts | 224 | service | MatchCandidateRow, MatchedJob, MIN_PROFILE_SKILLS, SeekerProfile, MatchFeedService | — | raw-sql×1 NO-TEST |
| match-index.service.ts | 291 | service | MatchIndexService, toVectorLiteral, StoredSkill +1 | Pinecone Inference's per-request cap for llama-text-embed-v2. | raw-sql×4 NO-TEST |
| preferences.service.spec.ts | 93 | test | — | — | any×3 |
| preferences.service.ts | 78 | service | PreferencesService | Stage 7 (WS4) — job preferences (one row per user, userId PK). The required | any×1 |
| recruiter.service.ts | 318 | service | ApplicantListParams, PanelListParams, RecruiterJobsService | Stage 8 (WS5.2/WS6.1) — recruiter-facing jobs reads. Authz-free: the company | raw-sql×3 NO-TEST |
| resume.service.spec.ts | 100 | test | — | — | any×3 |
| resume.service.ts | 93 | service | ResumeService | Stage 7 (WS5.0) — the candidate's single profile résumé (userId PK). Upload |  |
| role-tokens.spec.ts | 53 | test | — | The role preference is a HARD filter on the job feed, so this tokenizer |  |
| transitions.spec.ts | 41 | test | — | — |  |

### `backend/src/modules/jobs/schemas/`  — 1 files, 222 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| job.schema.ts | 222 | schema/dto | WORK_MODES, EMPLOYMENT_TYPES, SALARY_PERIODS, JOB_URGENCIES, EXPERIENCE_LEVELS, COMPANY_SIZES +26 | Stage 7 — Jobs & ATS request/response schemas. One Zod schema per |  |

### `backend/src/modules/media/`  — 4 files, 232 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| media.controller.ts | 45 | controller | MediaController | Request a presigned URL for direct S3 upload. | NO-TEST |
| media.module.ts | 11 | module | MediaModule | — |  |
| media.service.ts | 173 | service | MediaCap, MEDIA_CAPS, MediaService | — | NO-TEST |

### `backend/src/modules/media/schemas/`  — 1 files, 32 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| media.schema.ts | 32 | schema/dto | presignRequestSchema, PresignRequestDto, presignResponseSchema, PresignResponseDto | — |  |

### `backend/src/modules/messaging/`  — 10 files, 2162 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| conversations.controller.ts | 99 | controller | ConversationsController | — | NO-TEST |
| devices.controller.ts | 21 | controller | DevicesController | — | NO-TEST |
| devices.service.ts | 28 | service | DevicesService | Push-token registry (WS7.1). Tokens are unique; a token may migrate between | NO-TEST |
| index.ts | 5 | module | — | — |  |
| message-flow.service.spec.ts | 344 | test | — | Unit coverage for the send/read/delete/status heart of Stage 4 (WS5/WS6). | any×19 |
| message-flow.service.ts | 726 | service | MessageFlowService | — | html×1 LARGE |
| messages.controller.ts | 86 | controller | MessagesController | — | NO-TEST |
| messaging.module.ts | 23 | module | MessagingModule | Stage 4: Messaging & Real-time. 1:1 DMs, group chats (≤100), and community |  |
| messaging.service.spec.ts | 247 | test | — | — | any×18 raw-sql×2 |
| messaging.service.ts | 583 | service | SendContext, MessagingService | — | raw-sql×2 LARGE |

### `backend/src/modules/messaging/schemas/`  — 4 files, 334 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| conversation.schema.spec.ts | 118 | test | — | — |  |
| conversation.schema.ts | 66 | schema/dto | createConversationSchema, CreateConversationInput, CreateGroupInput, listConversationsSchema, ListConversationsDto, patchConversationSchema +7 | Create-conversation is a discriminated union on `type`: |  |
| message.schema.spec.ts | 57 | test | — | — |  |
| message.schema.ts | 93 | schema/dto | sendMessageSchema, SendMessageInput, listMessagesSchema, ListMessagesDto, markReadSchema, MarkReadDto +10 | Send-message body/frame — discriminated on `contentType` (WS5.1). One Zod |  |

### `backend/src/modules/notifications/`  — 4 files, 174 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| notifications.controller.ts | 38 | controller | NotificationsController | — | NO-TEST |
| notifications.module.ts | 11 | module | NotificationsModule | — |  |
| notifications.service.ts | 122 | service | NotificationsService | Fetch paginated notifications with optional category and date filtering. | NO-TEST |

### `backend/src/modules/notifications/schemas/`  — 1 files, 17 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| notification.schema.ts | 17 | schema/dto | getNotificationsQuerySchema, GetNotificationsQueryDto, markReadBodySchema, MarkReadBodyDto | — |  |

### `backend/src/modules/onboarding/`  — 6 files, 570 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| onboarding.controller.spec.ts | 59 | test | — | — | any×6 |
| onboarding.controller.ts | 39 | controller | OnboardingController | — |  |
| onboarding.module.ts | 13 | module | OnboardingModule | — |  |
| onboarding.service.spec.ts | 270 | test | — | — | any×22 |
| onboarding.service.ts | 186 | service | OnboardingService | 1=Profile, 2=Role, 3=Interests, 4=Communities | any×1 |

### `backend/src/modules/onboarding/schemas/`  — 2 files, 351 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| onboarding.schema.spec.ts | 245 | test | — | — |  |
| onboarding.schema.ts | 106 | schema/dto | profileBaseSchema, ProfileBaseDto, roleSchema, RoleDto, interestsSchema, InterestsDto +2 | — | any×1 |

### `backend/src/modules/profile/`  — 8 files, 1171 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| activity-log.worker.spec.ts | 70 | test | — | — | any×3 |
| activity-log.worker.ts | 128 | worker | ActivityLogWorker | — | any×1 |
| index.ts | 3 | module | — | — |  |
| profile.controller.spec.ts | 112 | test | — | — | any×8 |
| profile.controller.ts | 87 | controller | ProfileController | — |  |
| profile.module.ts | 22 | module | ProfileModule | Stage 9: the profile detail embeds per-skill micro-references via the works |  |
| profile.service.spec.ts | 379 | test | — | Stage 9: ProfileService now embeds vouched-skill micro-references. | any×19 raw-sql×7 |
| profile.service.ts | 370 | service | ProfileService | Stage 9 — how many per-skill micro-references embed in the profile detail. | any×1 raw-sql×1 |

### `backend/src/modules/profile/schemas/`  — 2 files, 253 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| profile.schema.spec.ts | 168 | test | — | — |  |
| profile.schema.ts | 85 | schema/dto | updateProfileSchema, UpdateProfileDto, userExperienceSchema, UserExperienceDto, userEducationSchema, UserEducationDto +6 | Avatar edit: prefer avatarMediaId (server resolves the trusted cdnUrl from the |  |

### `backend/src/modules/realtime/`  — 6 files, 650 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 5 | module | — | — |  |
| realtime-emitter.module.ts | 17 | module | RealtimeEmitterModule | Holds ONLY the RealtimeEmitter, with no imports of its own. Kept separate |  |
| realtime-emitter.service.ts | 68 | service | RealtimeEmitter | The single injectable that owns all outbound WS emits (WS3.2). Exported | NO-TEST |
| realtime.gateway.spec.ts | 216 | test | — | — | any×15 secret×1 |
| realtime.gateway.ts | 327 | module | RealtimeSocketData, RealtimeGateway | — |  |
| realtime.module.ts | 17 | module | RealtimeModule | Hosts the WS gateway. Imports MessagingModule so the gateway's socket |  |

### `backend/src/modules/search/`  — 4 files, 328 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| search.controller.ts | 26 | controller | SearchController | — | NO-TEST |
| search.module.ts | 16 | module | SearchModule | Stage 10: the indexer carries an @Processor, so it must be role-gated like |  |
| search.service.ts | 283 | service | SearchService | Stage 3 / WS8.2 — unified search. Content (posts/blogs/portfolios) hits the | raw-sql×6 NO-TEST |

### `backend/src/modules/search/schemas/`  — 1 files, 20 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| search.schema.ts | 20 | schema/dto | searchQuerySchema, SearchQueryDto | Stage 3 / WS8 — unified search. `posts`/`blogs` hit the FTS projection |  |

### `backend/src/modules/settings/`  — 6 files, 786 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| settings.controller.spec.ts | 82 | test | — | — | any×4 |
| settings.controller.ts | 92 | controller | SettingsController | — |  |
| settings.module.ts | 16 | module | SettingsModule | Stage 10: the ACTIVITY_LOG queue registration is gone — it existed only for |  |
| settings.service.spec.ts | 297 | test | — | — | any×8 |
| settings.service.ts | 296 | service | ACCOUNT_PURGE_DELAY_MS, purgeJobId, toPrivacyDto, PrivacyDto, SettingsService | 30-day grace window before the purge job fires (dev plan §C5). |  |

### `backend/src/modules/settings/schemas/`  — 2 files, 111 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| settings.schema.spec.ts | 40 | test | — | PUT /settings/interests REPLACES the set, so [] is the legitimate |  |
| settings.schema.ts | 71 | schema/dto | updateNotificationSettingsSchema, UpdateNotificationSettingsDto, updateInterestsSchema, UpdateInterestsDto, updateAccountSchema, UpdateAccountDto +8 | Replace semantics (see SettingsService.updateInterests), so an empty array is |  |

### `backend/src/modules/verification/`  — 5 files, 641 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 3 | module | — | — |  |
| verification.controller.ts | 40 | controller | VerificationController | Vinden V1 — proof-of-work verification surface (behind global auth + | NO-TEST |
| verification.module.ts | 22 | module | VerificationModule | Vinden V1 — verification bounded context (boundary rules §0). Owns |  |
| verification.service.spec.ts | 301 | test | — | — | any×7 |
| verification.service.ts | 275 | service | VerificationService +1 | — |  |

### `backend/src/modules/verification/schemas/`  — 1 files, 71 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| verification.schema.ts | 71 | schema/dto | signalSchema, scoreComponentsSchema, verificationRequestedResponseSchema, verificationReportResponseSchema, VerificationReportResponse, VerificationRequestedResponse | Vinden V1 — response schemas (no request bodies: POST takes only the path |  |

### `backend/src/modules/works/`  — 10 files, 1332 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| engagement.service.ts | 97 | service | WorkEngagementService | Stage 9 (WS6) — engagement capture. Views + link-clicks are inserted DIRECTLY | raw-sql×2 NO-TEST |
| index.ts | 6 | module | — | Vinden V1: the verification module reads work visibility through the barrel. |  |
| shares.service.ts | 146 | service | SharesService | Stage 9 (WS5) — community sharing via share-rows (one work post surfaced | any×1 NO-TEST |
| vouches.service.ts | 184 | service | VouchesService | — | raw-sql×1 NO-TEST |
| work-access.helper.ts | 57 | module | loadVisibleWorkOr404, isAuthorOrContributor | Stage 9 — loads a work post that is live, non-deleted, and VISIBLE to the | raw-sql×1 |
| work-analytics.service.ts | 216 | service | WorkAnalyticsService | Stage 9 (WS8) — creator analytics. One coherent design: a single nightly | raw-sql×5 NO-TEST |
| work-feed.service.ts | 368 | service | WorkFeedService | — | raw-sql×2 NO-TEST |
| work-social.service.ts | 29 | service | WorkSocialService | Stage 9 (WS4.3) — thin authz-then-barrel wrappers for the post-window work | NO-TEST |
| works.controller.ts | 190 | controller | WorksController | — | NO-TEST |
| works.module.ts | 39 | module | WorksModule | Stage 9: Work Section (Social & Engagement Layer). The social layer *around* |  |

### `backend/src/modules/works/schemas/`  — 5 files, 115 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| engagement.schema.ts | 18 | schema/dto | recordViewSchema, RecordViewDto, recordLinkClickSchema, RecordLinkClickDto | POST /works/:postId/view — client fires once on card-leave with dwell included (§0). |  |
| intent.schema.ts | 57 | schema/dto | workSkillSchema, putWorkSkillsSchema, PutWorkSkillsDto, workIntentInputSchema, putWorkIntentsSchema, PutWorkIntentsDto +2 | Post-window work-metadata endpoints (edit-window-EXEMPT — §0). Skills/intents |  |
| share.schema.ts | 9 | schema/dto | shareWorkSchema, ShareWorkDto | POST /works/:postId/share — share one work into ≤5 communities (per-community results). |  |
| vouch.schema.ts | 19 | schema/dto | createVouchSchema, CreateVouchDto, listVouchesSchema, ListVouchesDto | POST /works/:postId/vouches — validate a specific skill a work demonstrates. |  |
| work-feed.schema.ts | 12 | schema/dto | workFeedQuerySchema, WorkFeedQueryDto | GET /works/feed?scope=&sort=&cursor=&limit= — ranked work feed. |  |

### `backend/src/workers/`  — 22 files, 4721 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| analytics-rollup.worker.spec.ts | 66 | test | — | — | any×1 raw-sql×6 |
| analytics-rollup.worker.ts | 132 | worker | AnalyticsRollupWorker | Stage 5 / WS8 — daily community analytics rollup. Projects the event stream | raw-sql×1 |
| ats-scoring.worker.spec.ts | 78 | test | — | — | any×3 |
| ats-scoring.worker.ts | 148 | worker | AtsScoringWorker | Stage 7 (WS7.2) — deterministic ATS scorer. Consumes `application.submitted` | any×2 |
| dispatcher.worker.spec.ts | 105 | test | — | Regression guard for a silent-drop class of bug. | any×6 |
| dispatcher.worker.ts | 238 | worker | DispatcherWorker | Event routing table: maps domain event types to the downstream queues |  |
| export.worker.spec.ts | 106 | test | — | — | any×5 |
| export.worker.ts | 181 | worker | ExportWorker | Presigned download link lifetime for a finished export. |  |
| link-preview.worker.spec.ts | 172 | test | — | Build a fetch Response-like whose body streams the given HTML once. | any×13 |
| link-preview.worker.ts | 154 | worker | OgPreview, LinkPreviewWorker | — |  |
| match-index.worker.ts | 74 | worker | MatchIndexWorker | Keeps job-matching vectors current. | NO-TEST |
| media-postproc.worker.ts | 36 | worker | MediaPostProcWorker | Worker that processes media after successful upload (e.g., dimension extraction, | NO-TEST |
| notification-fan-out.worker.ts | 601 | worker | NotificationFanOutWorker | Worker that processes domain events and fans them out into notifications. | any×2 NO-TEST LARGE |
| post-counters.worker.ts | 97 | worker | PostCountersWorker | Stage 3 / WS7.1 — maintains denormalized engagement counters off the event | raw-sql×6 NO-TEST |
| push.worker.spec.ts | 138 | test | — | Push worker (WS7.2): only OFFLINE, unmuted, prefs-allowed recipients get a | any×8 |
| push.worker.ts | 106 | worker | PushWorker | Push worker (WS7.2). On `message.sent`, delivers a mobile push to each |  |
| resume-parse.worker.spec.ts | 155 | test | — | — | any×9 |
| resume-parse.worker.ts | 209 | worker | ResumeParseWorker | Stage 7 (WS8.2) — résumé-parse pipeline worker. Consumes `resume.uploaded`, | any×2 |
| scheduler.worker.ts | 233 | worker | SchedulerWorker | Import from the service files, not the module barrels: a barrel re-exports its | raw-sql×10 NO-TEST |
| search-indexer.worker.ts | 240 | worker | SearchIndexerWorker | Stage 3 / WS8.1 — keeps the `search_documents` FTS projection current. The | NO-TEST |
| verification.worker.spec.ts | 852 | test | — | — | any×11 |
| verification.worker.ts | 600 | worker | VerificationWorker | — | any×2 LARGE |

### `backend/test/`  — 1 files, 47 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| README.md | 47 | doc | — | — |  |

### `backend/test/factories/`  — 3 files, 400 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| event-dispatcher-mock.factory.ts | 6 | module | createMockEventDispatcher, MockEventDispatcher | — |  |
| prisma-mock.factory.ts | 333 | module | createMockPrismaService, MockPrismaService | Shared Prisma mock for Stage 2 unit tests (onboarding/profile/connections/settings). | any×2 raw-sql×2 |
| token.factory.ts | 61 | module | createMockClerkUserId, createMockPrincipal, createMockClerkService | Creates a mock Clerk user ID for testing. |  |

### `backend/test/integration/`  — 21 files, 6490 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| canary.test.ts | 105 | test | — | — | any×1 secret×2 |
| communities.test.ts | 544 | test | — | Stage 5 flagship lifecycle over real Postgres + Redis. Multi-user auth trick | any×7 localhost×5 |
| company.test.ts | 423 | test | — | Stage 8 flagship — the recruiter hiring loop over real Postgres + Redis + | any×3 |
| connections.test.ts | 106 | test | — | — | any×1 secret×1 |
| content.test.ts | 226 | test | — | Stage 3 flagship lifecycle test over real Postgres + Redis: create → feed → | any×5 console×1 secret×1 |
| event-bus.test.ts | 72 | test | — | — | any×2 |
| event-chaos.test.ts | 368 | test | — | — | any×5 |
| events.test.ts | 380 | test | — | Stage 6 flagship: the Events REST lifecycle over real Postgres + Redis, and | any×6 |
| health.test.ts | 44 | test | — | — | any×1 |
| jobs.test.ts | 380 | test | — | Stage 7 flagship: the seeker hiring loop over real Postgres + Redis + BullMQ — | any×7 localhost×1 secret×1 |
| messaging-events.test.ts | 144 | test | — | Stage 4 async side-effects over the real event bus (WS8.3). Creating a group | any×3 |
| messaging.test.ts | 558 | test | — | Stage 4 REST lifecycle (WS8.3). Exercises DM/group/community flows end-to-end | any×4 secret×1 |
| migration.test.ts | 428 | test | — | setupTestContainers already ran `prisma migrate deploy`. | any×1 raw-sql×33 |
| notification-idempotency.test.ts | 82 | test | — | — | any×1 |
| onboarding.test.ts | 132 | test | — | — | any×1 secret×1 |
| profile.test.ts | 158 | test | — | — | any×3 secret×3 |
| query-plans.test.ts | 444 | test | — | Stage 10 (WS6.2) — query-plan pins for the six hot read paths. | any×1 raw-sql×15 |
| realtime.test.ts | 328 | test | — | Real-time WS transport (WS8.3). Drives an actual socket.io-client against a | any×9 localhost×1 |
| settings.test.ts | 298 | test | — | — | any×1 secret×8 |
| verification.test.ts | 790 | test | — | Vinden V1 integration: real Postgres + Redis + BullMQ + in-process sidecar | any×4 localhost×1 secret×1 |
| works.test.ts | 480 | test | — | Stage 9 flagship: the Work-Section social/engagement loop over real Postgres + | any×9 |

### `backend/test/load/`  — 8 files, 774 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| feed.js | 63 | module | options +1 | Feed browse (Stage 10 WS6.1). |  |
| messaging.js | 155 | module | options, setup +1 | Messaging send + WS receipt timing (Stage 10 WS6.1). |  |
| profile.js | 51 | module | options +1 | Profile read (Stage 10 WS6.1). |  |
| README.md | 177 | doc | — | — |  |
| smoke.js | 71 | module | options +1 | CI smoke profile (Stage 10 WS6.1). |  |
| works.js | 78 | module | options +1 | Works feed (Stage 10 WS6.1). |  |
| write.js | 82 | module | options +1 | Post create + engagement burst (Stage 10 WS6.1). |  |
| ws-storm.js | 97 | module | options +1 | WebSocket connect storm (Stage 10 WS6.1). |  |

### `backend/test/load/lib/`  — 5 files, 272 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| auth.js | 46 | module | userIndex, tokenFor, authHeaders, withAuth | Deterministic per-VU identity: VU 1 is loadtest_0, VU 2 is loadtest_1, and so |  |
| checks.js | 45 | module | checkOk, checkList | 429 is a CORRECT response, not a failure: `RateLimitInterceptor` guards every |  |
| config.js | 79 | module | BASE_URL, WS_URL, LOAD_USERS, CONVERSATION_ID, thresholdsFor, STAGES +2 | Base URL of the API under test, including the /api/v1 prefix. | localhost×1 |
| pace.js | 43 | module | startIteration, paceTo, pacingFor | Every route is guarded by `RateLimitInterceptor` at 100 req/60s **per user**, |  |
| socketio.js | 59 | module | socketUrl, connectFrame, eventFrame, parseFrame, PONG | Engine.IO endpoint for a Socket.IO server mounted at the origin root. |  |

### `backend/test/setup/`  — 1 files, 48 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| test-containers.ts | 48 | module | setupTestContainers | pgvector image, matching ../infra/docker/docker-compose.yml. The job-matching | localhost×1 secret×1 |

---

# design-system


### `design-system/scripts/`  — 7 files, 418 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| _frontmatter.js | 40 | module | — | Minimal frontmatter reader shared by gen-index / validate-specs. |  |
| build-tokens.js | 82 | module | neutral, product, green, red, amber, white +10 | build-tokens — generates src/theme/tokens.ts (Tier 1 primitives) from the | console×1 |
| check-contrast.js | 51 | module | — | check-contrast — verifies key semantic text/background token pairs meet WCAG AA, | console×3 |
| check-publishable.js | 51 | module | — | check-publishable — verifies the package is ready to publish as a library, | console×3 |
| gen-index.js | 59 | module | — | gen-index — rebuilds the Atoms + Components tables in INDEX.md from spec | console×1 |
| lint-tokens.js | 74 | module | — | Token lint — fails if any raw design value leaks into src/. | console×1 |
| validate-specs.js | 61 | module | — | validate-specs — enforces the spec↔code contract so .md and src/ can't lie. | console×1 |

### `design-system/src/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.ts | 8 | module | — | @hatch/ui — public entry point. |  |

### `design-system/src/atoms/`  — 22 files, 1243 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AspectRatio.tsx | 25 | component/route | AspectRatioProps, AspectRatio | AspectRatio — layout utility enforcing a fixed width/height ratio on its |  |
| Avatar.tsx | 61 | component/route | AvatarProps, Avatar | Avatar — user image with graceful fallback to initials when no/failed image. |  |
| Badge.tsx | 43 | component/route | BadgeProps, Badge | Badge — small status/count pill, mirrors the Hatch (Radix Themes) model. |  |
| Blockquote.tsx | 27 | component/route | BlockquoteProps, Blockquote | Blockquote — an indented, accent-bordered quote. Mirrors the Hatch (Radix |  |
| Box.tsx | 13 | component/route | Box, BoxProps | Box — the layout primitive. All spacing/color/radius props are token-only |  |
| Button.tsx | 84 | component/route | ButtonProps, Button | Button — action control, mirrors the Hatch (Radix Themes) model. |  |
| Checkbox.tsx | 78 | component/route | CheckboxProps, Checkbox | Checkbox — single check control, mirrors the Hatch (Radix Themes) model. |  |
| Code.tsx | 40 | component/route | CodeProps, Code | Code — inline monospace code chip. Mirrors the Hatch (Radix Themes) model |  |
| Icon.tsx | 104 | component/route | ICONS, IconName, IconProps, Icon | Icon — typed registry of glyphs. `name` is a union, so an unknown icon is a |  |
| IconButton.tsx | 81 | component/route | IconButtonProps, IconButton | IconButton — square icon action, mirrors the Hatch (Radix Themes) model. |  |
| index.ts | 22 | module | — | — |  |
| MenuItem.tsx | 62 | component/route | MenuItemProps, MenuItem | MenuItem — a single row within a Dropdown/Context menu panel. |  |
| Progress.tsx | 71 | component/route | ProgressProps, Progress | Progress — determinate/indeterminate bar, mirrors the Hatch (Radix Themes) |  |
| Radio.tsx | 78 | component/route | RadioProps, Radio | Radio — single circular selection control, mirrors the Hatch (Radix Themes) |  |
| ScrollArea.tsx | 33 | component/route | ScrollAreaProps, ScrollArea | ScrollArea — a scrollable region. Mirrors the Hatch (Radix Themes) Scroll |  |
| Spinner.tsx | 56 | component/route | SpinnerProps, Spinner | Spinner — loading indicator, mirrors the Hatch (Radix Themes) model in |  |
| Switch.tsx | 83 | component/route | SwitchProps, Switch | Switch — on/off toggle, mirrors the Hatch (Radix Themes) model. |  |
| TableCell.tsx | 46 | component/route | TableCellProps, TableCell | TableCell — a single cell within a Table row. Mirrors the Hatch (Radix |  |
| Tag.tsx | 66 | component/route | TagProps, Tag | Tag — filter/selection chip, mirrors the Hatch (Radix Themes) model. |  |
| Text.tsx | 13 | component/route | Text, TextProps | Text — all typography. `variant` selects a role from the type ramp; `color` |  |
| TextArea.tsx | 78 | component/route | TextAreaProps, TextArea | TextArea — multi-line input, mirrors the Hatch (Radix Themes) model. |  |
| TextField.tsx | 79 | component/route | TextFieldProps, TextField | TextField — single-line input, mirrors the Hatch (Radix Themes) model. |  |

### `design-system/src/components/`  — 22 files, 1247 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| _FloatingPanel.tsx | 66 | component/route | TriggerProps, FloatingPanelProps, FloatingPanel | Internal shared positioning + backdrop logic for floating panels (Popover, |  |
| _MenuPanel.tsx | 54 | component/route | MenuOption, MenuPanelProps, MenuPanel | Internal shared panel for DropdownMenu / ContextMenu — a floating list of |  |
| AlertDialog.tsx | 46 | component/route | AlertDialogProps, AlertDialog | AlertDialog — a Dialog specialized for destructive/blocking confirmations |  |
| Callout.tsx | 50 | component/route | CalloutProps, Callout | Callout — icon + text banner, mirrors the Hatch (Radix Themes) model. |  |
| Card.tsx | 69 | component/route | CardProps, Card | Card — surface container, mirrors the Hatch (Radix Themes) model. |  |
| CheckboxCards.tsx | 96 | component/route | CheckboxCardsOption, CheckboxCardsProps, CheckboxCards | CheckboxCards — independently-toggleable multi-select rendered as bordered |  |
| CheckboxGroup.tsx | 54 | component/route | CheckboxGroupOption, CheckboxGroupProps, CheckboxGroup | CheckboxGroup — a set of independently-toggleable Checkbox options with |  |
| ContextMenu.tsx | 27 | component/route | ContextMenuProps, ContextMenu +1 | ContextMenu — a menu of actions triggered by long-pressing the trigger |  |
| DataList.tsx | 45 | component/route | DataListItem, DataListProps, DataList | DataList — label/value list, mirrors the Hatch (Radix Themes) model. |  |
| Dialog.tsx | 56 | component/route | DialogProps, Dialog | Dialog — centered modal panel. Mirrors the Hatch (Radix Themes) model. |  |
| DropdownMenu.tsx | 27 | component/route | DropdownMenuProps, DropdownMenu +1 | DropdownMenu — a menu of actions triggered by pressing a button. |  |
| FeedHeader.tsx | 44 | component/route | FeedHeaderProps, FeedHeader | FeedHeader — top bar of the feed screen. |  |
| HoverCard.tsx | 47 | component/route | HoverCardProps, HoverCard | HoverCard — floating preview panel. On touch devices there is no hover, so |  |
| index.ts | 20 | module | — | — |  |
| Popover.tsx | 47 | component/route | PopoverProps, Popover | Popover — floating panel of arbitrary content, triggered by pressing the |  |
| PostCard.tsx | 85 | component/route | PostCardProps, PostCard | PostCard — a single post in the Hatch feed. |  |
| RadioCards.tsx | 93 | component/route | RadioCardsOption, RadioCardsProps, RadioCards | RadioCards — mutually-exclusive selection rendered as bordered cards |  |
| RadioGroup.tsx | 49 | component/route | RadioGroupOption, RadioGroupProps, RadioGroup | RadioGroup — a set of mutually-exclusive Radio options with labels. |  |
| SegmentedControl.tsx | 80 | component/route | SegmentedControlOption, SegmentedControlProps, SegmentedControl | SegmentedControl — exclusive-choice control, mirrors the Hatch (Radix Themes) |  |
| Select.tsx | 90 | component/route | SelectOption, SelectProps, Select | Select — a single-choice dropdown field. Mirrors the Hatch (Radix Themes) |  |
| Table.tsx | 33 | component/route | TableProps, Table, TableRowProps, TableRow | Table / TableRow — a bordered table wrapper and row. Practical subset: |  |
| Tabs.tsx | 69 | component/route | TabsOption, TabsProps, Tabs | Tabs — horizontal tab bar with an underline indicator. Mirrors the Hatch |  |

### `design-system/src/theme/`  — 7 files, 512 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| controlColors.ts | 46 | module | ControlColor, ControlVariant, VariantStyle, ControlColors, makeControlColors | The variant engine (Tier 3). Encodes the Radix-style |  |
| darkTheme.ts | 57 | module | darkTheme | Dark theme = the SAME semantic keys as theme.ts, re-pointed at dark primitives. |  |
| fonts.ts | 21 | module | useHatchFonts | Opt-in Graphik font loader. NOT exported from `src/index.ts` — importing |  |
| HatchProvider.tsx | 33 | component/route | HatchProviderProps, HatchProvider | Single integration point for consuming apps. Wrap the app root once: |  |
| index.ts | 5 | module | — | — |  |
| theme.ts | 88 | module | theme, Theme | TIER 2 (semantic) + TIER 3 (component variants) — the light theme. |  |
| tokens.ts | 262 | module | neutral, product, green, red, amber, white +10 | TIER 1 — PRIMITIVES (reference tokens). |  |

### `design-system/tokens/`  — 2 files, 130 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| tokens.json | 73 | config/data | — | — |  |
| tokens.md | 57 | doc | — | — |  |

---

# frontend


### `frontend/`  — 4 files, 128 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.html | 14 | other | — | — |  |
| package.json | 41 | config/data | — | — |  |
| vite.config.js | 39 | module | default | frontend/ and mobile/ share packages/api (@hatch/api), so they must resolve | localhost×2 |
| vitest.config.js | 34 | module | default | Separate from vite.config.js on purpose: keeps the test runner's config |  |

### `frontend/e2e/`  — 2 files, 136 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| routes.spec.js | 92 | test | — | Every top-level route: it must render without hitting an error boundary and | console×3 localhost×1 |
| smoke.spec.js | 44 | test | — | Lands on the home feed once /auth/me resolves route: 'home'. |  |

### `frontend/scripts/`  — 1 files, 109 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| realtime-smoke.mjs | 109 | module | — | Two-user realtime smoke — proves M7's "two browsers exchange messages live" | console×3 localhost×2 |

### `frontend/src/`  — 2 files, 225 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| App.jsx | 186 | component/route | App | Every screen is code-split by route: each import() below becomes its own | ts-suppress×1 |
| main.jsx | 39 | component/route | — | Retrofits keyboard access onto the app's many `.tap-target` custom |  |

### `frontend/src/components/`  — 29 files, 2033 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| BottomNav.jsx | 56 | component/route | BottomNav | Figma's bottom tab bar has 5 tabs: Home, Community, Events, Work (the |  |
| BottomSheet.jsx | 96 | component/route | BottomSheet | Lightweight modal bottom sheet used for the "+ Add New" action menu, the |  |
| BrandIcons.jsx | 32 | component/route | GoogleIcon, AppleIcon | — |  |
| Chip.jsx | 19 | component/route | Chip | — |  |
| CommunityCard.jsx | 84 | component/route | CommunityCard | — |  |
| EventCard.jsx | 133 | component/route | EventCard | — |  |
| FeedFilterBar.jsx | 36 | component/route | FeedFilterBar | — |  |
| JobCard.jsx | 80 | component/route | JobCard | A job listing card: company header (logo, name, tagline, size, tags) |  |
| Logo.jsx | 24 | component/route | Logo | Approximation of the gradient brand mark seen at the top of the auth |  |
| NotificationCard.jsx | 193 | component/route | NotificationCard | — |  |
| OtpInput.jsx | 60 | component/route | OtpInput | — |  |
| PasswordRules.jsx | 34 | component/route | PASSWORD_RULES, passwordIsValid, PasswordRulesList | — |  |
| PersonRow.jsx | 41 | component/route | PersonRow | A person result row — avatar, name, role, and a Follow/Following toggle. |  |
| PhoneShell.jsx | 27 | component/route | PhoneShell | Mock iOS-style chrome, not real app content — hidden from assistive |  |
| PostCard.jsx | 142 | component/route | PostCard | Maps a post author's display name to a real profile route. Only authors |  |
| PostOptionsMenu.jsx | 71 | component/route | PostOptionsMenu | Shared "..." menu for a post — used on the feed card and the full post view. |  |
| QueryBoundary.jsx | 64 | component/route | DefaultErrorState, QueryBoundary | — |  |
| RateLimitToast.jsx | 24 | component/route | RateLimitToast | The soft rate-limit nudge from Figma's Vouch Flow ("Vouch / Rate-limit |  |
| ReactionPicker.jsx | 146 | component/route | ReactionPicker | Press-and-hold reaction button, matching the Figma "Before Reaction" → |  |
| ReactionPicker.test.jsx | 62 | test | — | — |  |
| ReasonSheet.jsx | 108 | component/route | ReasonSheet | Shared "Select a reason" bottom sheet used by both Leave Community and |  |
| RouteFallback.jsx | 15 | component/route | RouteFallback | Suspense fallback for lazily-loaded route screens. Keeps the phone frame |  |
| ScreenHeader.jsx | 38 | component/route | ScreenHeader | Back arrow + title row, with an optional trailing "Skip" action — |  |
| StatusBar.jsx | 44 | component/route | StatusBar | signal |  |
| StepProgress.jsx | 22 | component/route | StepProgress | Segmented progress bar used across onboarding + auth multi-step flows. |  |
| ToggleSection.jsx | 39 | component/route | ToggleSection | Shared "section with a master toggle + individually toggleable items" |  |
| ToggleSection.test.jsx | 59 | test | — | — |  |
| VouchSheet.jsx | 118 | component/route | VouchSheet | The Vouch Flow (AI Layer) from Figma: pick the skill(s) this work |  |
| WorkPostCard.jsx | 166 | component/route | WorkPostCard | The "show your work" portfolio/case-study post card used in the Work |  |

### `frontend/src/data/`  — 15 files, 2322 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| commentsData.js | 43 | module | REACTIONS, reactionFor, INITIAL_COMMENTS | Mock reaction options + per-post comment threads for the post detail / |  |
| communityAdminData.js | 95 | module | COMMUNITY_ROLE_OPTIONS, isSeniorMember, getMemberReputation, getReportedContent, getCommunityAnalytics | Mock/static data for a community's admin layer — the "Communities · AI |  |
| companiesData.js | 147 | module | COMPANY_TABS, COMPANIES, getCompanyById, getJobsByCompanyId | Mock/static data for the Company section (public company profile pages). |  |
| companyDashboardData.js | 208 | module | JOB_STATUS_TABS, POSTED_TIME_FILTERS, APPLICANTS, INITIAL_POSTED_JOBS, INITIAL_INTERVIEWS, VISA_SPONSORSHIP_OPTIONS +5 | Mock/static data for the Company employer-side surface: Job Dashboard |  |
| eventsData.js | 167 | module | EVENT_FILTERS, EVENT_GUIDELINES_INTRO, EVENT_GUIDELINES, EVENTS, HATCH_EVENTS, COMMUNITY_EVENTS +2 | Mock/static data for the Events section. No network calls. |  |
| feedData.js | 79 | module | FEED_FILTERS, POSTS, getPostById | Mock feed data + filter categories for the Home screen. |  |
| jobsData.js | 205 | module | JOB_TABS, JOB_TYPE_OPTIONS, WORK_PREFERENCE_OPTIONS, SKILL_OPTIONS, MARKET_OPTIONS, EXPERIENCE_OPTIONS +4 | Mock/static data for the Jobs section. No network calls. |  |
| messagesData.js | 199 | module | CONVERSATIONS, getConversationById | Mock/static data for the Messages section (inbox + conversation threads). |  |
| mockData.js | 245 | module | PRESET_AVATARS, avatarSpriteStyle, ROLE_OPTIONS, INTERESTS, CAREER_GOALS, PROJECT_PREFERENCES +5 | CSS background-image/-size/-position for one sprite cell. |  |
| notificationsData.js | 107 | module | NOTIFICATION_TABS, NOTIFICATIONS | Mock/static data for the Notifications screen. No network calls. |  |
| profileData.js | 116 | module | SELF_PROFILE, OTHER_PROFILES, getProfileById | Mock/static data for the Profile section (own profile, viewing a |  |
| roleForms.js | 97 | module | ROLE_FORMS | Config-driven role detail forms — one entry per role, rendered generically |  |
| searchData.js | 17 | module | SEARCH_TABS, RECENT_SEARCH_POST_IDS, PEOPLE | Mock/static data for the Home search screen. No network calls. |  |
| settingsData.js | 113 | module | EMPLOYMENT_TYPE_OPTIONS, WORK_MODE_OPTIONS, PROGRAM_TYPE_OPTIONS, SKILL_OPTIONS, VISIBILITY_OPTIONS, CONTACT_VISIBILITY_OPTIONS +8 | Mock/static config for the Settings sub-pages (Account, Privacy & |  |
| workData.js | 484 | module | WORK_TABS, WORK_FEED_FILTERS, WORK_POSTS, getWorkPostById, UPLOAD_SOURCE_OPTIONS, UPLOAD_SOURCE_COVERS +9 | Mock/static data for the Work section (portfolio / case-study feed with |  |

### `frontend/src/features/app/`  — 1 files, 41 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ComingSoonScreen.jsx | 41 | screen | ComingSoonScreen | Placeholder for a screen that's a real, navigable route but wasn't built | NO-TEST |

### `frontend/src/features/auth/`  — 1 files, 135 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| LoginScreen.jsx | 135 | screen | LoginScreen | — | NO-TEST |

### `frontend/src/features/communities/`  — 7 files, 1392 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| CommunitiesScreen.jsx | 200 | screen | CommunitiesScreen | Below a handful of joined communities, the Joined tab's list ends and |  |
| CommunitiesScreen.test.jsx | 83 | test | — | --- mock the communities data layer ------------------------------------- |  |
| CommunityDetailScreen.jsx | 371 | screen | CommunityDetailScreen | — | NO-TEST |
| CommunityMembersScreen.jsx | 117 | screen | CommunityMembersScreen | — | NO-TEST |
| ModeratorPanelScreen.jsx | 314 | screen | ModeratorPanelScreen | — | NO-TEST |
| NewCommunityScreen.jsx | 179 | screen | NewCommunityScreen | — | NO-TEST |
| RoleManagementScreen.jsx | 128 | screen | RoleManagementScreen | — | NO-TEST |

### `frontend/src/features/company/`  — 15 files, 1556 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApplicantDetailScreen.jsx | 156 | screen | ApplicantDetailScreen | — |  |
| ApplicantDetailScreen.test.jsx | 68 | test | — | — |  |
| ApplicantsListScreen.jsx | 96 | screen | ApplicantsListScreen | — |  |
| ApplicantsListScreen.test.jsx | 52 | test | — | — |  |
| CompanyScreen.jsx | 238 | screen | CompanyScreen | — | NO-TEST |
| CreateCompanyFormScreen.jsx | 156 | screen | CreateCompanyFormScreen | — |  |
| CreateCompanyFormScreen.test.jsx | 40 | test | — | — |  |
| CreateCompanyIntroScreen.jsx | 48 | screen | CreateCompanyIntroScreen | Figma's "Create a Company" intro frame — an illustration + "Start | NO-TEST |
| InterviewsScreen.jsx | 78 | screen | InterviewsScreen | The API lists interviews company-wide; scope to this job when we can. | NO-TEST |
| JobDashboardScreen.jsx | 128 | screen | JobDashboardScreen | — |  |
| JobDashboardScreen.test.jsx | 63 | test | — | — |  |
| JobViewScreen.jsx | 117 | screen | JobViewScreen | — | NO-TEST |
| NewJobScreen.jsx | 144 | screen | NewJobScreen | — |  |
| NewJobScreen.test.jsx | 54 | test | — | — |  |
| ScheduleInterviewScreen.jsx | 118 | screen | ScheduleInterviewScreen | — | NO-TEST |

### `frontend/src/features/content/`  — 1 files, 156 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| BlogComposerScreen.jsx | 156 | screen | BlogComposerScreen | — | NO-TEST |

### `frontend/src/features/events/`  — 5 files, 737 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| EventDetailScreen.jsx | 275 | screen | EventDetailScreen | — | NO-TEST |
| EventsScreen.jsx | 105 | screen | EventsScreen | — |  |
| EventsScreen.test.jsx | 68 | test | — | Mock the events data layer so the screen renders without the network. |  |
| EventsViewAllScreen.jsx | 75 | screen | EventsViewAllScreen | — | NO-TEST |
| HostEventScreen.jsx | 214 | screen | HostEventScreen | datetime-local value ("YYYY-MM-DDTHH:mm", local) → UTC ISO the API wants. | NO-TEST |

### `frontend/src/features/home/`  — 7 files, 1287 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| CommentsScreen.jsx | 216 | screen | CommentsScreen | — | NO-TEST |
| HomeFeedScreen.jsx | 237 | screen | HomeFeedScreen | — | NO-TEST |
| NotificationsScreen.jsx | 106 | screen | NotificationsScreen | — | NO-TEST |
| PostComposerScreen.jsx | 296 | screen | PostComposerScreen | — |  |
| PostComposerScreen.test.jsx | 82 | test | — | Mock the create-post mutation hook so the composer doesn't hit the network. |  |
| PostDetailScreen.jsx | 173 | screen | PostDetailScreen | — | NO-TEST |
| SearchScreen.jsx | 177 | screen | SearchScreen | — | NO-TEST |

### `frontend/src/features/jobs/`  — 4 files, 697 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| JobDetailScreen.jsx | 199 | screen | JobDetailScreen | — |  |
| JobDetailScreen.test.jsx | 85 | test | — | --- mock the jobs data layer ----------------------------------------- |  |
| JobPreferencesScreen.jsx | 242 | screen | JobPreferencesScreen | — | NO-TEST |
| JobsScreen.jsx | 171 | screen | JobsScreen | — | NO-TEST |

### `frontend/src/features/messages/`  — 3 files, 461 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ConversationScreen.jsx | 266 | screen | ConversationScreen | — | ts-suppress×1 |
| ConversationScreen.test.jsx | 88 | test | — | — |  |
| MessagesScreen.jsx | 107 | screen | MessagesScreen | — | NO-TEST |

### `frontend/src/features/onboarding/`  — 9 files, 811 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AllSetStep.jsx | 28 | component/route | AllSetStep | — |  |
| AvatarStep.jsx | 95 | component/route | AvatarStep | A data: URL (rather than URL.createObjectURL) is what actually |  |
| InterestsStep.jsx | 63 | component/route | InterestsStep | — |  |
| JoinCommunitiesStep.jsx | 121 | component/route | JoinCommunitiesStep | — |  |
| NameStep.jsx | 41 | component/route | NameStep | — |  |
| OnboardingFlow.jsx | 103 | component/route | OnboardingFlow | — |  |
| OnboardingFlow.test.jsx | 154 | test | — | Step 1: Name — Continue is disabled until both fields have text. |  |
| RoleDetailsStep.jsx | 153 | component/route | RoleDetailsStep | — |  |
| RoleSelectStep.jsx | 53 | component/route | RoleSelectStep | — |  |

### `frontend/src/features/profile/`  — 19 files, 2240 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AccountSettingsScreen.jsx | 101 | screen | AccountSettingsScreen | — | NO-TEST |
| BillingSettingsScreen.jsx | 81 | screen | BillingSettingsScreen | — | NO-TEST |
| CampusRepScreen.jsx | 71 | screen | CampusRepScreen | — | NO-TEST |
| CommunitiesFeedSettingsScreen.jsx | 66 | screen | CommunitiesFeedSettingsScreen | — | NO-TEST |
| ConnectionsScreen.jsx | 154 | screen | ConnectionsScreen | — | NO-TEST |
| DataLegalSettingsScreen.jsx | 137 | screen | DataLegalSettingsScreen | — |  |
| DataLegalSettingsScreen.test.jsx | 92 | test | — | The account-lifecycle mutations call their `onSuccess` synchronously so the |  |
| EditEducationScreen.jsx | 116 | screen | EditEducationScreen | — | NO-TEST |
| EditExperienceScreen.jsx | 152 | screen | EditExperienceScreen | — | NO-TEST |
| EditProfileScreen.jsx | 259 | screen | EditProfileScreen | — | NO-TEST |
| EditSkillsScreen.jsx | 100 | screen | EditSkillsScreen | — | NO-TEST |
| IntegrationsSettingsScreen.jsx | 50 | screen | IntegrationsSettingsScreen | — | NO-TEST |
| NotificationSettingsScreen.jsx | 68 | screen | NotificationSettingsScreen | — | NO-TEST |
| PrivacySettingsScreen.jsx | 116 | screen | PrivacySettingsScreen | — | NO-TEST |
| ProfileScreen.jsx | 460 | screen | ProfileScreen | — | NO-TEST |
| SecuritySettingsScreen.jsx | 88 | screen | SecuritySettingsScreen | — | NO-TEST |
| SettingsProfileScreen.jsx | 54 | screen | SettingsProfileScreen | Settings > Profile in Figma is its own simple screen (First Name / Last | NO-TEST |
| SettingsScreen.jsx | 58 | screen | SettingsScreen | Only the settings screens that are actually wired to the API. The mock-only | NO-TEST |
| SettingsSubScreen.jsx | 17 | screen | SettingsSubScreen | Every other Settings destination now has its own dedicated screen and | NO-TEST |

### `frontend/src/features/work/`  — 4 files, 758 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| PortfolioComposerScreen.jsx | 334 | screen | PortfolioComposerScreen | The block types the editor exposes (a subset of the schema's full set). | NO-TEST |
| WorkAnalyticsScreen.jsx | 64 | screen | WorkAnalyticsScreen | — | NO-TEST |
| WorkDetailScreen.jsx | 213 | screen | WorkDetailScreen | — | NO-TEST |
| WorkScreen.jsx | 147 | screen | WorkCard, WorkScreen | — | NO-TEST |

### `frontend/src/hooks/`  — 4 files, 216 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| usePersistedState.js | 59 | module | usePersistedState, resetPersistedState | Everything in this app lives in React state seeded from mock data — which | ts-suppress×1 |
| usePersistedState.test.js | 88 | test | — | — |  |
| useSearchToggle.js | 28 | module | useSearchToggle | Shared "tap the search icon to reveal a text field; tap again (or its X) |  |
| useSearchToggle.test.js | 41 | test | — | — |  |

### `frontend/src/realtime/`  — 1 files, 160 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| SocketProvider.jsx | 160 | component/route | SocketProvider, useSocket, useReconnectSocket, useSocketEvent, useSocketEmit | Socket.IO realtime client — connects to the backend's RealtimeGateway. |  |

### `frontend/src/services/`  — 39 files, 152 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApiError.js | 2 | module | — | — |  |
| client.js | 2 | module | — | — |  |
| communities.hooks.js | 2 | hooks | — | — |  |
| communities.js | 2 | module | — | — |  |
| company.hooks.js | 2 | hooks | — | — |  |
| company.js | 2 | module | — | — |  |
| connections.hooks.js | 2 | hooks | — | — |  |
| connections.js | 2 | module | — | — |  |
| content.hooks.js | 2 | hooks | — | — |  |
| content.js | 2 | module | — | — |  |
| engagement.hooks.js | 2 | hooks | — | — |  |
| engagement.js | 2 | module | — | — |  |
| events.hooks.js | 2 | hooks | — | — |  |
| events.js | 2 | module | — | — |  |
| feed.hooks.js | 2 | hooks | — | — |  |
| feed.js | 2 | module | — | — |  |
| feed.test.js | 76 | test | — | — |  |
| identity.hooks.js | 2 | hooks | — | — |  |
| identity.js | 2 | module | — | — |  |
| jobs.hooks.js | 2 | hooks | — | — |  |
| jobs.js | 2 | module | — | — |  |
| media.hooks.js | 2 | hooks | — | — |  |
| media.js | 2 | module | — | — |  |
| messages.hooks.js | 2 | hooks | — | — |  |
| messages.js | 2 | module | — | — |  |
| notifications.hooks.js | 2 | hooks | — | — |  |
| notifications.js | 2 | module | — | — |  |
| profile.hooks.js | 2 | hooks | — | — |  |
| profile.js | 2 | module | — | — |  |
| recruiting.hooks.js | 2 | hooks | — | — |  |
| recruiting.js | 2 | module | — | — |  |
| search.hooks.js | 2 | hooks | — | — |  |
| search.js | 2 | module | — | — |  |
| settings.hooks.js | 2 | hooks | — | — |  |
| settings.js | 2 | module | — | — |  |
| verification.hooks.js | 2 | hooks | — | — |  |
| verification.js | 2 | module | — | — |  |
| works.hooks.js | 2 | hooks | — | — |  |
| works.js | 2 | module | — | — |  |

### `frontend/src/state/`  — 4 files, 430 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApiProvider.jsx | 20 | component/route | ApiProvider | Wires the shared `@hatch/api` client to this app's own `AuthProvider` |  |
| AuthProvider.jsx | 281 | component/route | useAuth, AuthProvider | — | ts-suppress×1 |
| queryClient.js | 38 | module | createQueryClient | The app-wide TanStack Query client. Kept out of main.jsx so tests and any |  |
| ToastProvider.jsx | 91 | component/route | registerGlobalToast, emitGlobalToast, useToast, ToastProvider | Minimal transient-toast stack. Used for cross-cutting feedback that isn't |  |

### `frontend/src/test/`  — 2 files, 79 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| setup.js | 40 | module | — | jsdom doesn't implement scrollIntoView, matchMedia, or ResizeObserver, all |  |
| test-utils.jsx | 39 | component/route | renderWithProviders | Every screen in this app assumes it's rendered inside Radix's <Theme> (for |  |

### `frontend/src/utils/`  — 2 files, 100 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| config.js | 23 | module | API_URL, WS_URL, DEV_TOKEN, GOOGLE_CLIENT_ID | Runtime configuration, read once from Vite's import.meta.env. |  |
| googleSignIn.js | 77 | module | isGoogleSignInConfigured, requestGoogleIdToken | Thin wrapper around Google Identity Services (GIS). Loads the GIS script once |  |

### `frontend/src/utils/a11y/`  — 1 files, 79 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| tapTargetSupport.js | 79 | module | initTapTargetSupport | Throughout this app, a `.tap-target` className marks a div/span/Flex/Box | any×1 |

---

# infra


### `infra/docker/`  — 1 files, 147 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| docker-compose.yml | 147 | config/data | — | — |  |

### `infra/observability/`  — 5 files, 411 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| alertmanager.yml | 54 | config/data | — | — |  |
| alerts.yml | 176 | config/data | — | — |  |
| prometheus.yml | 53 | config/data | — | — |  |
| README.md | 81 | doc | — | — |  |
| tempo.yml | 47 | config/data | — | — |  |

### `infra/observability/grafana/dashboards/`  — 4 files, 592 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| api-red.json | 184 | config/data | — | — |  |
| db-and-drift.json | 143 | config/data | — | — |  |
| queues.json | 150 | config/data | — | — |  |
| realtime.json | 115 | config/data | — | — |  |

### `infra/observability/grafana/provisioning/dashboards/`  — 1 files, 20 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| dashboards.yml | 20 | config/data | — | — |  |

### `infra/observability/grafana/provisioning/datasources/`  — 1 files, 26 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| datasources.yml | 26 | config/data | — | — |  |

### `infra/terraform/environments/production/`  — 1 files, 146 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 146 | config/data | — | — |  |

### `infra/terraform/environments/staging/`  — 1 files, 123 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 123 | config/data | — | — |  |

### `infra/terraform/modules/ecr/`  — 3 files, 91 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 72 | config/data | — | — |  |
| outputs.tf | 8 | config/data | — | — |  |
| variables.tf | 11 | config/data | — | — |  |

### `infra/terraform/modules/ecs/`  — 3 files, 664 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 485 | config/data | — | — |  |
| outputs.tf | 30 | config/data | — | — |  |
| variables.tf | 149 | config/data | — | — |  |

### `infra/terraform/modules/elasticache/`  — 3 files, 122 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 69 | config/data | — | — |  |
| outputs.tf | 16 | config/data | — | — |  |
| variables.tf | 37 | config/data | — | — |  |

### `infra/terraform/modules/neon/`  — 3 files, 110 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 55 | config/data | — | — |  |
| outputs.tf | 20 | config/data | — | — |  |
| variables.tf | 35 | config/data | — | — |  |

### `infra/terraform/modules/s3/`  — 3 files, 201 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 158 | config/data | — | — |  |
| outputs.tf | 16 | config/data | — | — |  |
| variables.tf | 27 | config/data | — | — |  |

### `infra/terraform/modules/secrets-manager/`  — 3 files, 76 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 24 | config/data | — | — |  |
| outputs.tf | 8 | config/data | — | — |  |
| variables.tf | 44 | config/data | — | — |  |

### `infra/terraform/modules/vpc/`  — 3 files, 256 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| main.tf | 215 | config/data | — | — |  |
| outputs.tf | 24 | config/data | — | — |  |
| variables.tf | 17 | config/data | — | — |  |

---

# mobile


### `mobile/`  — 5 files, 127 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| app.json | 31 | config/data | — | — |  |
| babel.config.js | 7 | module | — | — |  |
| metro.config.js | 23 | module | — | Monorepo-aware Metro config: mobile/ consumes @hatch/ui from ../design-system |  |
| package.json | 49 | config/data | — | — |  |
| tsconfig.json | 17 | config/data | — | — |  |

### `mobile/app/`  — 8 files, 286 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| _layout.tsx | 42 | component/route | RootLayout | One QueryClient for the app's lifetime — created outside the component so |  |
| account-verified.tsx | 54 | component/route | AccountVerifiedScreen | Port of the Figma "Account Verified" success frame. By the time this |  |
| connections.tsx | 4 | component/route | default | — |  |
| index.tsx | 25 | component/route | Index | Root gate: mirrors the branching in frontend/src/App.jsx (`status`/`route` |  |
| notifications.tsx | 6 | component/route | NotificationsRoute | — |  |
| onboarding.tsx | 25 | component/route | OnboardingRoute | — | any×1 |
| search.tsx | 6 | component/route | SearchRoute | — |  |
| verify-otp.tsx | 124 | component/route | VerifyOtpScreen | Port of the Figma "Verify Your Email" OTP frame (Authentication/Sign Up | any×2 |

### `mobile/app/(auth)/`  — 4 files, 560 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| _layout.tsx | 14 | component/route | AuthLayout | Guards the (auth) group: once sign-in resolves, `status` flips to |  |
| create-account.tsx | 147 | component/route | CreateAccountScreen | Port of the Figma "Create Password" frame (Authentication/Create Password/ | any×1 |
| login.tsx | 200 | component/route | LoginScreen | — | any×3 |
| reset-password.tsx | 199 | component/route | ResetPasswordScreen | Port of the Figma "Reset Password" cluster (Enter OTP → Reset Password) — | any×2 |

### `mobile/app/(tabs)/`  — 6 files, 56 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| _layout.tsx | 36 | component/route | TabsLayout | 5 tabs matching Figma's bottom nav (same set frontend/src/components/BottomNav.jsx | TODO×1 |
| community.tsx | 4 | component/route | default | — |  |
| events.tsx | 4 | component/route | default | — |  |
| home.tsx | 4 | component/route | default | — |  |
| jobs.tsx | 4 | component/route | default | — |  |
| work.tsx | 4 | component/route | default | — |  |

### `mobile/app/community/`  — 1 files, 4 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| new.tsx | 4 | component/route | default | — |  |

### `mobile/app/community/[id]/`  — 2 files, 16 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.tsx | 8 | component/route | CommunityDetailRoute | — |  |
| members.tsx | 8 | component/route | CommunityMembersRoute | — |  |

### `mobile/app/company/`  — 1 files, 6 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| new.tsx | 6 | component/route | CreateCompanyIntroRoute | — |  |

### `mobile/app/company/[id]/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.tsx | 8 | component/route | CompanyRoute | — |  |

### `mobile/app/company/[id]/dashboard/`  — 2 files, 16 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.tsx | 8 | component/route | JobDashboardRoute | — |  |
| new-job.tsx | 8 | component/route | NewJobRoute | — |  |

### `mobile/app/company/[id]/dashboard/jobs/[jobId]/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.tsx | 8 | component/route | JobViewRoute | — |  |

### `mobile/app/company/[id]/dashboard/jobs/[jobId]/applicants/`  — 2 files, 16 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [applicationId].tsx | 8 | component/route | ApplicantDetailRoute | — |  |
| index.tsx | 8 | component/route | ApplicantsListRoute | — |  |

### `mobile/app/company/[id]/dashboard/jobs/[jobId]/interviews/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| index.tsx | 8 | component/route | InterviewsRoute | — |  |

### `mobile/app/company/[id]/dashboard/jobs/[jobId]/interviews/schedule/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [applicationId].tsx | 8 | component/route | ScheduleInterviewRoute | — |  |

### `mobile/app/company/new/`  — 1 files, 6 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| form.tsx | 6 | component/route | CreateCompanyFormRoute | — |  |

### `mobile/app/events/`  — 1 files, 8 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [id].tsx | 8 | component/route | EventDetailRoute | — |  |

### `mobile/app/jobs/`  — 2 files, 12 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [id].tsx | 8 | component/route | JobDetailRoute | — |  |
| preferences.tsx | 4 | component/route | default | — |  |

### `mobile/app/messages/`  — 2 files, 14 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [id].tsx | 8 | component/route | ConversationRoute | — |  |
| index.tsx | 6 | component/route | MessagesRoute | — |  |

### `mobile/app/posts/`  — 1 files, 4 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| new.tsx | 4 | component/route | default | — |  |

### `mobile/app/posts/[id]/`  — 2 files, 16 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| comments.tsx | 8 | component/route | CommentsRoute | — |  |
| index.tsx | 8 | component/route | PostDetailRoute | — |  |

### `mobile/app/profile/`  — 2 files, 14 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [username].tsx | 8 | component/route | ProfileByUsernameRoute | — |  |
| index.tsx | 6 | component/route | OwnProfileRoute | — |  |

### `mobile/app/profile/edit/`  — 4 files, 16 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| education.tsx | 4 | component/route | default | — |  |
| experience.tsx | 4 | component/route | default | — |  |
| index.tsx | 4 | component/route | default | — |  |
| skills.tsx | 4 | component/route | default | — |  |

### `mobile/app/settings/`  — 5 files, 20 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| account.tsx | 4 | component/route | default | — |  |
| data-legal.tsx | 4 | component/route | default | — |  |
| index.tsx | 4 | component/route | default | — |  |
| notifications.tsx | 4 | component/route | default | — |  |
| privacy.tsx | 4 | component/route | default | — |  |

### `mobile/app/work/`  — 3 files, 20 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| [id].tsx | 8 | component/route | WorkDetailRoute | — |  |
| analytics.tsx | 6 | component/route | WorkAnalyticsRoute | — |  |
| new.tsx | 6 | component/route | WorkNewRoute | — |  |

### `mobile/src/components/`  — 5 files, 216 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AuthGate.tsx | 27 | component/route | AuthGate | Screens reachable while signed out: the (auth) group's own routes, plus |  |
| QueryBoundary.tsx | 83 | component/route | DefaultErrorState, QueryBoundary | — |  |
| RoleIcon.tsx | 42 | component/route | RoleIcon | role-icons.png is a 1024x1536 (2 cols x 2 rows, 512x768 per cell) sprite | TODO×1 ts-suppress×1 |
| ScreenHeader.tsx | 42 | component/route | ScreenHeader | Back arrow + title row, with an optional trailing "Skip" action — ported |  |
| StepProgress.tsx | 22 | component/route | StepProgress | Segmented progress bar — ported from frontend/src/components/StepProgress.jsx, |  |

### `mobile/src/data/`  — 3 files, 180 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| onboardingData.ts | 48 | module | PRESET_AVATARS, RoleId, ROLE_OPTIONS, INTERESTS, CAREER_GOALS, PROJECT_PREFERENCES +1 | Ported from frontend/src/data/mockData.js (the subset onboarding needs). |  |
| roleForms.ts | 108 | module | FieldType, FormField, RoleFormConfig, ROLE_FORMS | Config-driven role detail forms — ported verbatim from frontend/src/data/roleForms.js. |  |
| settingsData.ts | 24 | module | SKILL_OPTIONS, EMPLOYMENT_TYPES, WORK_MODES | Ported from frontend/src/data/settingsData.js (subset EditSkillsScreen needs). |  |

### `mobile/src/features/auth/`  — 4 files, 193 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| GoogleGlyph.tsx | 14 | component/route | GoogleGlyph | Standard 4-color Google "G" logomark. |  |
| OtpInput.tsx | 97 | component/route | OTP_DIGITS, useOtpDigits, OtpBox, OtpBoxRow | Digit-array state + auto-advance/backspace focus handling shared by | any×3 |
| PasswordRules.tsx | 30 | component/route | PASSWORD_RULES, passwordMeetsAllRules, PasswordRulesChecklist | — |  |
| PillField.tsx | 52 | component/route | PillFieldProps, PillField | Figma's auth inputs are full pill shapes with a trailing icon — the shared |  |

### `mobile/src/features/communities/`  — 4 files, 611 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| CommunitiesScreen.tsx | 150 | screen | CommunitiesScreen | Port of the Figma "Communities" list (Communities/Communities/*.png) — full | any×5 NO-TEST |
| CommunityDetailScreen.tsx | 261 | screen | CommunityDetailScreen | — | any×4 TODO×2 NO-TEST |
| CommunityMembersScreen.tsx | 79 | screen | CommunityMembersScreen | — | any×2 NO-TEST |
| NewCommunityScreen.tsx | 121 | screen | NewCommunityScreen | Port of frontend/src/features/communities/NewCommunityScreen.jsx. | any×3 NO-TEST |

### `mobile/src/features/company/`  — 10 files, 1160 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApplicantDetailScreen.tsx | 151 | screen | ApplicantDetailScreen | — | any×11 NO-TEST |
| ApplicantsListScreen.tsx | 81 | screen | ApplicantsListScreen | — | any×6 NO-TEST |
| CompanyScreen.tsx | 243 | screen | CompanyScreen | — | any×13 NO-TEST |
| CreateCompanyFormScreen.tsx | 121 | screen | CreateCompanyFormScreen | Port of frontend/src/features/company/CreateCompanyFormScreen.jsx. | any×4 NO-TEST |
| CreateCompanyIntroScreen.tsx | 27 | screen | CreateCompanyIntroScreen | Port of frontend/src/features/company/CreateCompanyIntroScreen.jsx — | NO-TEST |
| InterviewsScreen.tsx | 68 | screen | InterviewsScreen | — | any×5 NO-TEST |
| JobDashboardScreen.tsx | 113 | screen | JobDashboardScreen | — | any×8 NO-TEST |
| JobViewScreen.tsx | 109 | screen | JobViewScreen | — | any×8 NO-TEST |
| NewJobScreen.tsx | 138 | screen | NewJobScreen | — | any×6 NO-TEST |
| ScheduleInterviewScreen.tsx | 109 | screen | ScheduleInterviewScreen | Port of frontend/src/features/company/ScheduleInterviewScreen.jsx — the | any×2 NO-TEST |

### `mobile/src/features/events/`  — 2 files, 258 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| EventDetailScreen.tsx | 166 | screen | EventDetailScreen | — | any×1 NO-TEST |
| EventsScreen.tsx | 92 | screen | EventsScreen | — | any×2 TODO×1 NO-TEST |

### `mobile/src/features/home/`  — 8 files, 1010 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| CommentsScreen.tsx | 139 | screen | CommentsScreen | — | any×1 NO-TEST |
| FeedFilterSheet.tsx | 79 | component/route | FEED_FILTERS, FILTER_POST_TYPES, FeedFilterSheet | Post types each filter id matches — mirrors frontend/src/features/home/HomeFeedScreen.jsx's |  |
| FeedPostCard.tsx | 143 | component/route | FeedPostCard | REACTION_KEYS order from packages/api/src/engagement.ts, mapped to the emoji | any×1 |
| HomeFeedScreen.tsx | 190 | screen | HomeFeedScreen | — | any×2 NO-TEST |
| NotificationsScreen.tsx | 120 | screen | NotificationsScreen | Port of frontend/src/features/home/NotificationsScreen.jsx — drops the | any×4 NO-TEST |
| PostComposerScreen.tsx | 107 | screen | PostComposerScreen | Port of frontend/src/features/home/PostComposerScreen.jsx — text, one | any×4 NO-TEST |
| PostDetailScreen.tsx | 98 | screen | PostDetailScreen | Port of frontend/src/features/home/PostDetailScreen.jsx — simplified for | NO-TEST |
| SearchScreen.tsx | 134 | screen | SearchScreen | Port of frontend/src/features/home/SearchScreen.jsx. | any×6 NO-TEST |

### `mobile/src/features/jobs/`  — 3 files, 490 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| JobDetailScreen.tsx | 143 | screen | JobDetailScreen | — | any×2 NO-TEST |
| JobPreferencesScreen.tsx | 201 | screen | JobPreferencesScreen | — | any×5 NO-TEST |
| JobsScreen.tsx | 146 | screen | JobsScreen | — | any×3 NO-TEST |

### `mobile/src/features/messages/`  — 2 files, 307 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ConversationScreen.tsx | 210 | screen | ConversationScreen | Port of frontend/src/features/messages/ConversationScreen.jsx — drops the | any×7 ts-suppress×1 NO-TEST |
| MessagesScreen.tsx | 97 | screen | MessagesScreen | — | any×6 NO-TEST |

### `mobile/src/features/onboarding/`  — 9 files, 658 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AllSetStep.tsx | 44 | component/route | AllSetStep | eslint-disable-next-line @typescript-eslint/no-require-imports | ts-suppress×1 |
| AvatarStep.tsx | 106 | component/route | AvatarStep | Port of frontend/src/features/onboarding/AvatarStep.jsx. The web version |  |
| InterestsStep.tsx | 65 | component/route | InterestsStep | Port of frontend/src/features/onboarding/InterestsStep.jsx. |  |
| JoinCommunitiesStep.tsx | 51 | component/route | JoinCommunitiesStep | Port of frontend/src/features/onboarding/JoinCommunitiesStep.jsx. Note: |  |
| NameStep.tsx | 46 | component/route | NameStep | Port of frontend/src/features/onboarding/NameStep.jsx — matches the Figma |  |
| OnboardingFlow.tsx | 96 | component/route | OnboardingFlow | Port of frontend/src/features/onboarding/OnboardingFlow.jsx — same phase |  |
| RoleDetailsStep.tsx | 151 | component/route | RoleDetailsStep | — |  |
| RoleSelectStep.tsx | 64 | component/route | RoleSelectStep | Port of frontend/src/features/onboarding/RoleSelectStep.jsx onto the Figma |  |
| types.ts | 35 | module | OnboardingAvatar, OnboardingData, initialOnboardingData, StepProps | — |  |

### `mobile/src/features/profile/`  — 6 files, 869 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ConnectionsScreen.tsx | 103 | screen | ConnectionsScreen | — | any×3 NO-TEST |
| EditEducationScreen.tsx | 95 | screen | EditEducationScreen | Port of frontend/src/features/profile/EditEducationScreen.jsx. | any×1 NO-TEST |
| EditExperienceScreen.tsx | 120 | screen | EditExperienceScreen | Port of frontend/src/features/profile/EditExperienceScreen.jsx. Dates are | any×1 NO-TEST |
| EditProfileScreen.tsx | 206 | screen | EditProfileScreen | — | any×5 NO-TEST |
| EditSkillsScreen.tsx | 79 | screen | EditSkillsScreen | — | any×1 NO-TEST |
| ProfileScreen.tsx | 266 | screen | ProfileScreen | — | any×6 NO-TEST |

### `mobile/src/features/settings/`  — 5 files, 376 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| AccountSettingsScreen.tsx | 90 | screen | AccountSettingsScreen | — | NO-TEST |
| DataLegalSettingsScreen.tsx | 88 | screen | DataLegalSettingsScreen | Legal documents are stubs on the web app too (ComingSoon screens — the | NO-TEST |
| NotificationSettingsScreen.tsx | 50 | screen | NotificationSettingsScreen | — | NO-TEST |
| PrivacySettingsScreen.tsx | 98 | screen | PrivacySettingsScreen | — | any×2 NO-TEST |
| SettingsScreen.tsx | 50 | screen | SettingsScreen | Port of frontend/src/features/profile/SettingsScreen.jsx — only the | any×1 NO-TEST |

### `mobile/src/features/work/`  — 4 files, 608 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| PortfolioComposerScreen.tsx | 249 | screen | PortfolioComposerScreen | The block types the editor exposes — a text-only subset of the schema's | any×4 NO-TEST |
| WorkAnalyticsScreen.tsx | 52 | screen | WorkAnalyticsScreen | — | any×1 NO-TEST |
| WorkDetailScreen.tsx | 179 | screen | WorkDetailScreen | — | any×4 NO-TEST |
| WorkScreen.tsx | 128 | screen | WorkScreen | — | any×3 NO-TEST |

### `mobile/src/realtime/`  — 1 files, 164 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| SocketProvider.tsx | 164 | component/route | SocketProvider, useSocket, useReconnectSocket, useSocketEvent, useSocketEmit | Socket.IO realtime client — connects to the backend's RealtimeGateway. | any×2 |

### `mobile/src/services/`  — 36 files, 72 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApiError.ts | 2 | module | — | — |  |
| client.ts | 2 | module | — | — |  |
| communities.hooks.ts | 2 | hooks | — | — |  |
| communities.ts | 2 | module | — | — |  |
| company.hooks.ts | 2 | hooks | — | — |  |
| company.ts | 2 | module | — | — |  |
| connections.hooks.ts | 2 | hooks | — | — |  |
| connections.ts | 2 | module | — | — |  |
| content.hooks.ts | 2 | hooks | — | — |  |
| content.ts | 2 | module | — | — |  |
| engagement.hooks.ts | 2 | hooks | — | — |  |
| engagement.ts | 2 | module | — | — |  |
| events.hooks.ts | 2 | hooks | — | — |  |
| events.ts | 2 | module | — | — |  |
| feed.hooks.ts | 2 | hooks | — | — |  |
| feed.ts | 2 | module | — | — |  |
| jobs.hooks.ts | 2 | hooks | — | — |  |
| jobs.ts | 2 | module | — | — |  |
| media.hooks.ts | 2 | hooks | — | — |  |
| media.ts | 2 | module | — | — |  |
| messages.hooks.ts | 2 | hooks | — | — |  |
| messages.ts | 2 | module | — | — |  |
| notifications.hooks.ts | 2 | hooks | — | — |  |
| notifications.ts | 2 | module | — | — |  |
| profile.hooks.ts | 2 | hooks | — | — |  |
| profile.ts | 2 | module | — | — |  |
| recruiting.hooks.ts | 2 | hooks | — | — |  |
| recruiting.ts | 2 | module | — | — |  |
| search.hooks.ts | 2 | hooks | — | — |  |
| search.ts | 2 | module | — | — |  |
| settings.hooks.ts | 2 | hooks | — | — |  |
| settings.ts | 2 | module | — | — |  |
| verification.hooks.ts | 2 | hooks | — | — |  |
| verification.ts | 2 | module | — | — |  |
| works.hooks.ts | 2 | hooks | — | — |  |
| works.ts | 2 | module | — | — |  |

### `mobile/src/state/`  — 3 files, 468 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApiProvider.tsx | 21 | component/route | ApiProvider | Wires the shared `@hatch/api` client to this app's own `AuthProvider` |  |
| AuthProvider.tsx | 397 | component/route | AuthUser, AuthRoute, AuthStatus, OnboardingData, useAuth, AuthProvider | — | any×7 TODO×1 ts-suppress×1 |
| PushRegistration.tsx | 50 | component/route | PushRegistration | Registers this device for push once the user is signed in |  |

### `mobile/src/utils/`  — 4 files, 201 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| config.ts | 17 | module | API_URL, WS_URL, DEV_TOKEN, GOOGLE_CLIENT_ID | Runtime configuration, read once from Expo's public env vars (inlined at | localhost×1 |
| googleSignIn.ts | 124 | module | isGoogleSignInConfigured, useGoogleIdToken | ---- Web: Google Identity Services (GIS) — same script-loaded popup/one-tap | any×3 |
| pickDocument.ts | 27 | module | PickedDocument, pickResume | Open the system file picker for a résumé (PDF/Word) and return it as a Blob, |  |
| pickImage.ts | 33 | module | PickedImage, pickImage | Local URI — usable directly as an <Image> source for an optimistic preview. |  |

---

# packages/api


### `packages/api/src/`  — 40 files, 3876 lines

| File | Lines | Kind | Exports | Purpose (from header) | Flags |
|---|---:|---|---|---|---|
| ApiError.ts | 39 | module | ApiErrorOptions, ApiError | Error thrown by the API client for any non-2xx response (or a network |  |
| ApiProvider.tsx | 30 | component/route | ApiProvider, useApi | Exposes one configured API client to the whole app via `useApi()`. Takes |  |
| client.ts | 108 | module | GetToken, ApiClient, createApiClient | — | any×6 |
| communities.hooks.ts | 229 | hooks | communityKeys, useMyCommunities, useJoinedCommunitiesList, useRecommendedCommunities, useCommunity, useCommunityFeed +8 | Communities the viewer belongs to. Suspense. | any×10 |
| communities.ts | 227 | module | formatCount, memberLine, themeFor, colorFor, roleLabel, mapListItem +27 | — | any×4 |
| company.hooks.ts | 109 | hooks | companyKeys, useMyCompanies, useCompany, useCompanyTab, useCompanyJobs, useCreateCompany +2 | The viewer's companies (`GET /companies/mine`). Suspense. | any×6 |
| company.ts | 121 | module | COMPANY_SIZES, SIZE_LABELS, COMPANY_TYPES, TYPE_LABELS, INVESTMENT_STAGES, STAGE_LABELS +16 | Company — profiles (view + follow), tabs, "my companies", create, and job | any×3 |
| connections.hooks.ts | 42 | hooks | connectionKeys, useConnections, useConnectionActions | Ported from frontend/src/services/connections.hooks.js. | any×2 |
| connections.ts | 30 | module | connectionName, connect, listConnections, respondToConnection, removeConnection, blockUser +1 | Connections — the social graph. Ported from frontend/src/services/connections.js. | any×1 |
| content.hooks.ts | 42 | hooks | useCreatePost, useCreateBlog, useCreatePortfolio | Publish a post (`POST /posts`). |  |
| content.ts | 56 | module | VISIBILITY_OPTIONS, createPost, createBlog, updateBlog, getBlog, WORK_TYPES +5 | Content authoring — ported from frontend/src/services/content.js. Blogs |  |
| engagement.hooks.ts | 114 | hooks | postKeys, usePost, useComments, usePostActions | Ported from frontend/src/services/engagement.hooks.js. | any×2 |
| engagement.ts | 68 | module | REACTION_KEYS, REPORT_REASONS, mapComment, react, unreact, listComments +14 | Post & comment engagement — ported from frontend/src/services/engagement.js. | any×2 |
| events.hooks.ts | 173 | hooks | eventKeys, useEventList, useCommunityEvents, useEventSections, useEvent, useEventAttendees +4 | Discover / My Events list. `params: { scope, chip, category, eventType, | any×14 |
| events.ts | 210 | module | EVENT_CHIPS, EVENT_CHIP_LABELS, EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, EVENT_TYPES, EVENT_TYPE_LABELS +22 | Events — discover / my-events lists, detail, RSVP, save, create / edit, | any×4 |
| feed.hooks.ts | 142 | hooks | feedKeys, useHomeFeed, useReactMutation, useToggleSaveMutation, useToggleRepostMutation, useDeletePostMutation +3 | Infinite home feed; cards are pre-mapped to the PostCard prop shape. Suspends. | any×15 |
| feed.ts | 117 | module | timeAgo, authorName, avatarColorFor, FeedCard, mapFeedItemToCard, fetchHomeFeed | Home feed — ported from frontend/src/services/feed.js. | any×4 |
| identity.hooks.ts | 25 | hooks | sessionKeys, useSessions, useRevokeSession | Active sessions (suspense). Local (non-Clerk) auth returns an empty list. | any×1 |
| identity.ts | 21 | module | login, fetchMe, getSessions, revokeSession | Identity — login + routing decision. See backend src/modules/identity. |  |
| index.ts | 9 | module | — | Domain modules (feed, jobs, communities, …) are consumed via their own |  |
| jobs.hooks.ts | 141 | hooks | jobKeys, useJobFeed, useSavedJobs, useAppliedJobs, useJob, useJobPreferences +5 | Ported from frontend/src/services/jobs.hooks.js. | any×8 |
| jobs.ts | 167 | module | WORK_MODES, WORK_MODE_LABELS, EMPLOYMENT_TYPES, EMPLOYMENT_LABELS, EXPERIENCE_LEVELS, EXPERIENCE_LABELS +20 | Jobs (seeker) — personalised feed, saved / applied lists, detail, save / apply, | any×4 |
| media.hooks.ts | 15 | hooks | useMediaUpload | Upload a picked file to storage. `mutateAsync({ file, kind })` resolves to |  |
| media.ts | 39 | module | MEDIA_KINDS, uploadMedia | Direct-to-S3 media upload. Mirrors the backend contract: |  |
| messages.hooks.ts | 197 | hooks | messageKeys, useConversations, useConversationMeta, useUnreadCounts, useTotalUnreadMessages, useThread +4 | `useSocketEvent` isn't available here — it's each app's own realtime | any×16 |
| messages.ts | 139 | module | shortTime, clockTime, dayLabel, avatarColorFor, mapConversation, messageText +9 | Messaging — inbox (conversation list), thread history, send, read receipts. | any×4 |
| notifications.hooks.ts | 74 | hooks | notificationKeys, useNotificationList, useNotificationBadge, useNotificationCount, useMarkNotificationsRead | `useSocketEvent` isn't available here — it's each app's own realtime | any×5 |
| notifications.ts | 90 | module | NOTIF_CATEGORIES, DATE_PRESETS, mapNotification, notificationRoute, listNotifications, getNotificationCounts +1 | Notifications — list (category + date filters), unread counts, mark-read. | any×2 |
| profile.hooks.ts | 83 | hooks | profileKeys, useProfile, useProfilePosts, useTimeline, useProfileMutations | Ported from frontend/src/services/profile.hooks.js. | any×5 |
| profile.ts | 91 | module | EMPLOYMENT_LABELS, fullName, compactCount, dateRange, activitySentence, entityRoute +13 | Profile — ported from frontend/src/services/profile.js. See backend | any×2 |
| recruiting.hooks.ts | 119 | hooks | recruitingKeys, useJobPanel, useJobSummary, useApplicants, useCompanyInterviews, useApplication +2 | Recruiter job panel. Suspense, infinite. | any×6 |
| recruiting.ts | 150 | module | PANEL_TABS, PANEL_WINDOWS, APPLICANT_TABS, APPLICATION_ACTIONS, INTERVIEW_TABS, INTERVIEW_MODES +17 | Recruiter console — the company "Job Dashboard" + ATS pipeline. Ported from | any×1 |
| search.hooks.ts | 73 | hooks | searchKeys, useDebounced, useSearchResults, useRecentSearches, useClearRecentSearches | Debounce a fast-changing value. | any×4 |
| search.ts | 80 | module | SEARCH_TABS, mapPerson, mapCommunityResult, mapPostResult, mapEventResult, search +2 | Unified search — `GET /search` (src/modules/search). `type=all` returns a | any×5 |
| settings.hooks.ts | 86 | hooks | settingsKeys, useInterestsSettings, useNotificationSettings, useAccountSettings, usePrivacySettings, useBlockedUsers +1 | Ported from frontend/src/services/settings.hooks.js. | any×8 |
| settings.ts | 61 | module | NOTIFICATION_TOGGLES, PROFILE_VISIBILITY_FIELDS, POSTS_VISIBILITY, COMMUNITY_VISIBILITY, CONTACT_VISIBILITY, DEFAULT_PRIVACY +16 | Settings — ported from frontend/src/services/settings.js. No backend: |  |
| verification.hooks.ts | 33 | hooks | verificationKeys, useVerification, useRequestVerification | The verification report for a work. Non-suspense (a work may have none). |  |
| verification.ts | 38 | module | verificationStateLabel, isVerificationBusy, requestVerification, getVerification | Vinden proof-of-work verification for a work post. | any×2 |
| works.hooks.ts | 94 | hooks | workKeys, useMyWorkAnalytics, useWorkFeed, useWork, useWorkVouches, useWorkActions | Creator analytics (`GET /me/work-analytics`). Suspense. | any×9 |
| works.ts | 194 | module | WORK_SCOPES, WORK_SORTS, WORK_INTENT_LABELS, titleCase, formatWorkCount, coverFor +12 | Work — the portfolio/work feed + its social layer (skill vouches, views). | any×7 |
