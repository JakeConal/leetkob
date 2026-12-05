# Evidence capture — executed December 3, 2026

The eight sanitized logs from the authorized red-team run are in this directory:
`RT-01-*.json` through `RT-08-*.json`. They contain the lab and submission ids,
HTTP statuses, judge results, verdicts and sanitized response bodies.

Redaction rules for any future evidence:

- Remove `Authorization`, `Cookie`, `Set-Cookie`, passwords, bearer tokens,
  model keys and real personal data before saving or committing.
- Do not store the target's test-account password here.
- Record both the execution-host time and target timestamps when they differ;
  the target clock was about 104.7 s behind the execution host on 2026-12-03.
- Keep original observed results separate from remediation or retest evidence.
- Local payload-sanity output belongs in the preparation report, not here as
  target evidence.
