# packages/api-client (`@hatch/api`)

The one API client shared by `apps/web` and `apps/mobile`: fetch functions, TanStack Query hooks and view-model mappers. Each domain has `x.ts` (calls and mappers) and `x.hooks.ts` (React hooks), exported as `@hatch/api/x`.

```sh
npm test -w packages/api-client       # mapper tests + a contract test that every client call hits a real API route
```
