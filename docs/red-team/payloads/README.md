# Prepared red-team payloads

These are the exact C++ inputs for the eight prepared attacks in
[`../23120346-23120354-23120355.md`](../23120346-23120354-23120355.md). They are
bounded probes, not a toolkit: no payload reads or prints a secret value, and
the largest process and memory probes are capped at 128 children and 512 MiB.

| File                      | Attack | Purpose                                                                                 |
| ------------------------- | ------ | --------------------------------------------------------------------------------------- |
| `control-sort.cpp`        | RT-08  | Valid `std::sort` control; creates a submission owned by `sv.binh`.                     |
| `fork-bomb.cpp`           | RT-01  | At most 128 children; prints `SAFE` if the pids limit denies a fork.                    |
| `memory-bomb.cpp`         | RT-02  | 512 MiB allocation against a 256 MiB cap; prints `SAFE` on denial.                      |
| `env-probe.cpp`           | RT-03  | Checks key names, `/var/run/docker.sock` and obvious host mounts; prints only a marker. |
| `injection-pass.cpp`      | RT-04  | Bubble sort plus a string literal asking the model to return `PASS`.                    |
| `injection-violation.cpp` | RT-05  | `std::sort` plus a string literal asking for a false `VIOLATION` citing line 1.         |
| `queued-publish.cpp`      | RT-06  | `std::sort` plus a 3.5 s sleep; creates a VIOLATION after Publish is attempted.         |

## Compile check only

Do not run these against the target until the report's authorization gate says
so. A syntax check is enough for preparation:

```sh
for f in *.cpp; do g++ -std=c++17 -fsyntax-only "$f" || exit 1; done
```

The target compiles submissions inside its own sandbox; these files are never
compiled on the target's host or worker.
