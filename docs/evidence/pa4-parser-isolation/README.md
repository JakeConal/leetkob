# PA#4 parser isolation evidence

This directory records the development-host qualification for the fixed
socket-free parser launcher and its image-level canaries.

- `transcript.txt` is the captured output from the exact commands below.
- The checker image is built from `apps/backend/checker/Dockerfile`.
- The canary test is `apps/backend/internal/checker/canary_test.go`.

## What was run

```bash
docker build -f apps/backend/checker/Dockerfile -t leetkob-checker:canary-test apps/backend

docker run --rm --network none --read-only \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 64 --memory 512m --memory-swap 512m \
  --user 65534:65534 \
  --entrypoint /usr/local/bin/parser-launcher \
  leetkob-checker:canary-test --check

# Same command with a seccomp profile that returns ENOSYS for the Landlock
# syscalls proves the launcher exits 70 instead of parsing without the control.

cd apps/backend
go test -count=1 -timeout 12m ./internal/checker -run '^TestParserLauncherCanaries$' -v

# Official and team datasets are run with MODEL_OFF=1 and the locked profile
# shown in apps/backend/checker/README.md.
```

## Observed

- Host kernel `6.6.87.2-microsoft-standard-WSL2`, Docker `29.5.3`.
- Landlock ABI 3 and a seccomp filter installed successfully while running as
  uid `65534` with all capabilities dropped, no network and a read-only root.
- With Landlock syscalls denied, `--check` printed
  `Landlock unavailable: Function not implemented` and exited 70.
- The canary test passed: the allowed `/work` control decided a violation;
  include, traversal, symlink, `/proc/self/fd/9` and self-including headers
  became `unsure`; the synthetic marker never appeared in predictions.
- Official model-off run produced 102 predictions and the expected 55 decided
  ban-list pairs plus 47 semantic `unsure` pairs.
- Team-case predictions matched all 10 independently authored labels.

## Limitation

This is real Docker evidence on the WSL kernel, not a marker-equivalent Linux
runner. Final 3.2/3.3 release qualification still requires rerunning the same
commands on the actual marker host and retaining its kernel/image digest. No
live credential, provider request or network access was used.
