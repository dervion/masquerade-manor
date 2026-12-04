---
inclusion: always
---
<!-- Public copy for the masquerade-manor repository. The steering Kiro actually used is preserved unchanged in the private development repository (dervion/kiroween2026); this copy differs only where it pointed to documents that are not published. See docs/submission/DEVELOPMENT_DISCLOSURE.md. -->

# Evidence and verification

Report only what was actually run and observed. No fabricated tests, metrics or Kiro activity. Use deterministic logic where sufficient. For any external service, verify behavior against application-side fixtures and document the contract; record the service version and date of each real-service run. Keep mock results visibly labeled. Model confidence is not calibrated risk unless the provider documents it. Update status, risks and the Kiro contribution log at the end of each work session. Propose narrowly scoped, non-destructive hooks (for example content schema validation on save) and add them once the maintainer approves.
