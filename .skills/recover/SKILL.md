---
name: stave-recover
description: Recover STAVE work safely after interruption without inventing state or crossing stream ownership.
---
# STAVE recover
Treat this as workflow guidance, not a native command. Reconstruct state from the checked-out files, lockfile, tests, and evidence ledger. Identify partial writes, verify the contract revision, and resume from the smallest known-good checkpoint. Do not replay external side effects or infer missing user-test observations.
