## Summary

<!-- Describe what this pull request changes and why. -->

## Related Issue

<!-- Closes #123 -->

## Checklist

- [ ] Targets the `dev` branch (unless preparing a release for `main`).
- [ ] Ran `corepack pnpm format:check`, `lint`, `typecheck`, `test`, and `build`.
- [ ] Added or updated tests for the changed behavior.
- [ ] If touching operations, encryption, IndexedDB storage, or sync RPCs: reviewed [docs/VERSIONING.md](docs/VERSIONING.md) for cross-version compatibility.
- [ ] If adding/modifying Supabase SQL: included migration(s) and updated docs if needed.
- [ ] If changing user-facing strings: updated translations and ran `node catalog/build.mjs`.
