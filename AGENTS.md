<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- MCP server lives in src/lib/mcp (one tool per file, OAuth via backend issuer, RLS as caller) — external assistants act as the signed-in user, never with admin keys.
- OAuth 2.1/OIDC provider (EGREED Connect) lives in src/lib/oauth*.ts with endpoints under /api/public/oauth/* and consent at /oauth/authorize; token/code/key tables are service-role only. Why: other EGREED apps sign users in through this one identity source.
- Admin credential inventory uses an allowlisted names-and-status server response with role verification; only browser-published connection settings may be revealed locally, never private environment values, to prevent secret disclosure.
- Developer connection keys reuse hashed owner-scoped storage API keys; no anonymous access or database-service-role bypass, because SDK compatibility is not yet implemented.
- External Vercel builds use Nitro's Vercel preset and a public-setting preflight; managed Lovable builds retain their own target, so deployment formats cannot be mixed.
- Cloudflare R2/S3 storage lives in src/lib/object-storage.*; browser uploads via 15-min presigned PUT under the caller's user-id prefix, server verifies with HEAD before recording. Why: big files skip the app server and keys stay server-side.
- File storage dispatch lives in src/lib/file-storage.server.ts; authorize rows before dispatch and choose downloads/deletion from persisted provider, not the current toggle. Why: existing files remain accessible when storage settings change.
- Validate direct-upload ownership with src/lib/storage-path.ts, rejecting dot segments before signing or committing. Why: URL normalization must not escape the caller's prefix.
- Kero branded models live in src/lib/kero.ts (aliases, fallback order, branding) and run in the public chat gateway on the platform NVIDIA_API_KEY; prompts are never stored. Why: callers use only their E-Cloud key and never see upstream providers.
- Kero model ids "kero"/"kero-auto" route per request via routeKero in src/lib/kero.ts; GET /api/public/v1/ai/models lists only Kero ids. Why: callers see one brand and never upstream names.
- API key scope "ai" gates /api/public/v1/ai/*; storage scopes never grant AI. Why: keys can be limited to storage or AI, and "All access" ticks every scope.
