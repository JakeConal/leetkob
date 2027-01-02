# C++17 execution sandbox

The controller in `apps/backend/internal/sandbox` builds the image in
`cpp17/` and runs untrusted compilation and execution inside it. Docker is
invoked only by that controller. Student containers are not privileged, do
not receive the process environment, and do not get a host bind or the
Docker socket.

Task 3.5 maps the controller's raw signals to student verdicts. Until that
lands, the signals are:

| Observation                                                                      | Later verdict                                 |
| -------------------------------------------------------------------------------- | --------------------------------------------- |
| Compiler non-zero exit, or the compilation wall deadline                         | CE                                            |
| Wall deadline, or a CPU-time death that is not `OOMKilled` and not an output cap | TLE                                           |
| `State.OOMKilled`                                                                | MLE                                           |
| Output cap, or any other non-zero exit                                           | RE                                            |
| Returned Go error (daemon, copy, rejected invocation)                            | infrastructure failure, not a student verdict |

Docker sets `State.OOMKilled` for the cgroup memory killer, which is distinct
from the SIGKILL this controller sends when the wall deadline fires. A backend
that cannot report that bit has to document memory deaths as RE before it is
used. The memory attack prints `memory.max` and `memory.swap.max`, then reads
allocated pages back so a compiler cannot delete the allocation. Containment
means `readback_ok` is absent. On cgroup v2, Docker reports a disabled swap
account as `MemorySwap` 0 and `memory.swap.max` 0; that is a ceiling of no
swap, which is the equal-ceiling outcome. A reported swap limit above the
memory limit, or an unlimited swap value, is a failure.

Docker still injects its own `/etc/hosts`, `/etc/hostname`, and
`/etc/resolv.conf` mounts. The controller does not add a bind. The mount
attack checks a host-only synthetic canary and the Docker socket, and the
secret attack checks environment, files, and preprocessor inclusion. Canaries
are synthetic strings created by the test. A live credential is not a probe.

## F4 sandbox checks in CI

[Sandbox attacks](../../../.github/workflows/quality.yml) runs on pull requests
to main, on main and on the pa3 tag. It checks for a working Docker daemon
and the absence of model keys before running the full sandbox package.
The checkout does not retain Git credentials. The isolated hello test checks
both compilation and execution. Each of M1–M9 uses its own fixture and a
negative control in [live_test.go](../internal/sandbox/live_test.go).

From the repository root, on a machine with the pinned Go version, Node and
Linux Docker with cgroup v2, use Bash without model credentials.

```bash
set -eo pipefail
cd apps/backend
docker info >/dev/null
go test -count=1 -json ./internal/sandbox/ |
  node ../../scripts/evaluation/sandbox-report.mjs
```

The [reporter](../../../scripts/evaluation/sandbox-report.mjs) reads structured
Go events. It rejects skipped or failed tests, missing or duplicate runs and
incomplete package results. A bare Go test may skip live tests without Docker.
The reporting pipeline treats that as a failure. For diagnostics, rerun the
package with `go test -count=1 -v ./internal/sandbox/` in `apps/backend`.

The job summary maps the control to the fixture, test and elapsed test time.
Elapsed time includes setup and negative controls. The JSON artifact
`sandbox-f4-<run-id>-<attempt>` also records the checked SHA. It excludes
raw process output, source and canaries. A PR may exercise a synthetic merge
commit. Use the main push artifact to identify the actual merged revision.

The controller's build is exactly:

```text
docker build -t leetkob-cpp17:pa3 apps/backend/sandbox/cpp17
```

A one-second, 256 MiB judging run is exactly this `docker create` (the
container name in production is `leetkob-sbx-` plus 16 random hex digits).
There is no `--privileged`, `--env-file`, `-e`, `-v`, `--volume`, or `--mount`:

```text
docker create --name leetkob-sbx-0123456789abcdef --network none --user 10001:10001 --workdir /work --log-driver json-file --log-opt max-size=1m --log-opt max-file=1 --cap-drop ALL --security-opt no-new-privileges:true --pids-limit 16 --memory 268435456 --memory-swap 268435456 --ulimit cpu=1:1 leetkob-cpp17:pa3 /work/prog
```

Isolated compilation is the same shape with the compilation ceiling (10 CPU
seconds, 512 MiB memory and swap, 16 processes) and the fixed compiler
arguments:

```text
docker create --name leetkob-sbx-0123456789abcdef --network none --user 10001:10001 --workdir /work --log-driver json-file --log-opt max-size=1m --log-opt max-file=1 --cap-drop ALL --security-opt no-new-privileges:true --pids-limit 16 --memory 536870912 --memory-swap 536870912 --ulimit cpu=10:10 leetkob-cpp17:pa3 g++ -std=c++17 -O2 -pthread -o /work/prog /work/main.cpp
```

The wall deadline is not a Docker flag. When it fires, the controller runs
`docker kill` on that container and then `docker rm -f`. Output past the
collection cap is discarded and the same kill runs. Source and compiler
output cross the boundary only through `docker cp` into the container
filesystem. Nothing from the host workspace is mounted, and the copied binary
is never executed on the host. The worker streams regular files into
`docker cp -` with explicit modes so a restrictive host umask cannot block
the sandbox user from reading the source or executing the binary.

With a local Unix Docker context, the worker pins the CLI to the same
endpoint and reuses a Unix connection for container inspection, forced
removal and the final absence check. Only generated sandbox names are
eligible. Explicit host, context, TLS or API version overrides retain the
CLI path. Creation, attachment, limits and kill remain on the original CLI
path. A failure to confirm cleanup is an infrastructure error.

Each judge attempt that reaches compilation emits one `judge sandbox timings`
worker log joined by `traceId` and `spanId` to `judge.sandbox`. The `compileUs`
and `executeUs` objects contain wall times in microseconds for creation,
input copy, start and wait, inspection, artifact copy and cleanup. Execution
times sum all attempted tests. The worker emits no case names or program
data in this event. The database still receives one sandbox span per attempt.

Attack fixtures live in `attacks/`: `network.cpp`, `cpu.cpp`, `wall.cpp`,
`memory.cpp`, `processes.cpp`, `output.cpp`, `nonroot.cpp`, `mounts.cpp`,
and `secrets.cpp`.
