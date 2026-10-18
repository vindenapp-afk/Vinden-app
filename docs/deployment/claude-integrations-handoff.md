# Claude handoff: enable verified profile integrations

Work in `D:\Vinden-app\.local\staging-client-validation`, branch
`feat/vinden-reference-ui`, PR 40 into `development`. Preserve unrelated changes
in `D:\Vinden-app`. Read the applicable AGENTS.md files first.

Finish configuring and validating GitHub, Figma and LinkedIn OAuth profile
linking. Implementation:

- `backend/src/modules/integrations/`
- `backend/prisma/migrations/20261017112000_linked_profiles/`
- `frontend/src/features/profile/IntegrationsSettingsScreen.jsx`

Register provider apps with the exact callback:
`https://app-staging.vindenapp.com/settings/integrations`.
Configure through the existing AWS Secrets Manager/ECS deployment mechanisms:

```text
INTEGRATIONS_WEB_ORIGIN=https://app-staging.vindenapp.com
GITHUB_OAUTH_CLIENT_ID
GITHUB_OAUTH_CLIENT_SECRET
FIGMA_OAUTH_CLIENT_ID
FIGMA_OAUTH_CLIENT_SECRET
LINKEDIN_OAUTH_CLIENT_ID
LINKEDIN_OAUTH_CLIENT_SECRET
```

Never commit or print secret values. Use the minimum scopes: GitHub `read:user`,
Figma `current_user:read`, LinkedIn `openid profile`. Figma may require provider
review for a public OAuth app. Ask the owner for missing provider access; do not
create accounts or claim provider approval without evidence.

These integrations verify a profile identity and persist its ID/display name.
They do not import repositories/designs, post to LinkedIn, or retain OAuth access
or refresh tokens. Disconnect removes the Vinden link; explain provider-side
revocation separately. Do not broaden scopes or promise imports.

Review user-bound, one-time Redis state and PKCE; preserve authenticated callback
completion and browser session-state checks. Validate consent, cancellation,
expired and replayed state, cross-user isolation, duplicate provider identity,
reload persistence, disconnect, and safe errors. Add meaningful tests for any
fixes. Run backend typecheck, relevant unit/integration tests and the frontend
suite/build. Verify the migration and live staging connect/disconnect flows.

AWS is account `756148745844`, region `ap-south-1`, CLI profile `vinden-admin`.
Use existing deployment paths; inspect the pipeline source before running it
(the staging release pipeline previously sourced main). Do not push to main.
Deploy the reviewed development revision and verify actual service health.

The user explicitly deferred billing activation, approved legal documents, and
existing Play upload-key verification. Leave those deferred. Report exact
changes, test evidence, deployment revision, and remaining provider approval
requirements. Claim completion only after real staging tests pass.
