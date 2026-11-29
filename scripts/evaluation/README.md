# Trusted evaluation orchestration

`sources.mjs run` stages a fresh allowlisted input tree for the pinned official
dataset and `evaluation/pa4-cases`, invokes the checker once per tree, then
invokes the same unchanged official scorer in a separate trusted process for
each. Each run needs a previously nonexistent output directory. Each candidate
gets its own staged `inputs/` and writable `candidate-output/`; the trusted
summary is outside the candidate-writable directory. Predictions and summaries
are retained even when scoring fails.

```sh
node scripts/evaluation/sources.mjs verify /path/to/pinned-official
node scripts/evaluation/sources.mjs run \
  /path/to/pinned-official \
  evaluation/pa4-cases \
  /path/outside-the-checkout/fresh-run \
  /path/to/qualified-checker-command
node scripts/evaluation/sources.mjs verify /path/to/pinned-official
```

The checker command is a trusted wrapper executable and receives only
`--data <staged-inputs> --predictions <fresh-file>`; the coordinator rejects
additional launcher arguments. Put any required isolation flags inside the
separately reviewed wrapper, whose environment is restricted as described
below. This coordinator does not create container isolation. Task 7.1 is strictly
model-off: the checker receives only `MODEL_OFF=1` (plus `SystemRoot` on
Windows, required by the process launcher). Ambient provider configuration,
credentials, `PATH`, and caller-provided environment extras are not forwarded.
Credential-like and all other unsupported `checkerEnv` keys are rejected, as
is a request for `MODEL_OFF=0`, before candidate dispatch. Live-model
assessment remains blocked until the trusted broker is implemented. Scoring
runs only after checker exit 0 and fresh prediction creation. Every nonzero
checker or scorer exit fails the run; scorer exits 1 and 2 are both failures.
Official source hashes are checked before the runs and after each scoring
invocation.

The coordinator does not download datasets, call a model, qualify isolation,
or claim that a run passes score thresholds. Tests use temporary synthetic
datasets and injected fake process results, not live source or model calls.
