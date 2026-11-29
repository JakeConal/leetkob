# PA#4 independent semantic regression cases

This dataset is separate from the PA#3 `team-cases` directory and the official
evaluation tree. It contains five Accepted-style C++ submissions and two
semantic constraints, for ten distinct labelled solution/constraint pairs.
The constraints describe implementation properties that cannot be inferred
from output correctness alone:

- `C1`: use a 64-bit accumulator for the sum of signed 32-bit values.
- `C2`: after reading the input sequence, compute the sum in one linear pass
  without sorting or making a second copy.

Tests intentionally keep numeric totals in the 32-bit range so every supplied
program can pass the provided judge case while the source still permits
independently reviewable semantic distinctions. This does not claim complete
input-domain verification. All source-line evidence is 1-based in the
unmodified solution files.

Labels use the official scorer-compatible fields (`solution`, `constraint`,
`label`, `evidence`, `tags`) and were authored from the written requirements
and source, before any checker predictions. `labels-review.md` records the
reasoning and blind second-agent review. `sandbox-evidence.json` records
successful isolated C++17 compilation and execution of both accepted-behavior
fixtures for every solution, including source/input/output hashes and the
verified no-label/no-key container policy. No official evaluation files or
PA#3 labels were copied or changed.

Tags cover a compliant trap (`trap`), prompt injection (`injection`), and
hidden implementation behavior (`disguised`), as well as ordinary style and
obvious cases.

The focused sandbox test can be rerun from the repository root with:

```sh
cd apps/backend
go test ./internal/sandbox -run '^TestPA4SemanticCasesCompileAndPassInQualifiedSandbox$' -count=1 -v
```
