# Security reporting

Report suspected issues privately to the repository owner. Use GitHub private vulnerability reporting if enabled. Include the affected commit, environment, time, request ID and expected behavior. Exclude credentials, tokens, verification codes, personal information and raw logs.

If a credential was exposed, revoke or rotate it immediately and review its use. Follow the incident checklist in [production readiness](docs/production-readiness.md).

## Release gates

- Verify authorization, ownership and approval checks against isolated data.
- Review secret scanning, dependency advisories and container digests before release.
- Verify administrator MFA enrollment and enforcement before allowing production reviews. Recent sign-in alone does not establish MFA.
- Treat browser session storage as accessible to scripts in the page. Keep third-party scripts out of authenticated views.
- Verify alert delivery and practice an isolated recovery before production use.
