# PA5 load result

The public deployment load run is pending. A deployed URL and release SHA, the live run time and output, a dashboard image captured during the run, and measured evidence of the first saturated resource and any resulting change will come from that run. Production sandbox behavior, model reach and spend, queue drain, and judge latency have no measured values here yet.

## Offline verification

Five tests passed on the host and in the built image with no mounts or external network. The tests exercise an HTTP mock with 80 independent student sessions, a burst barrier, a 429 retry, ownership reconciliation, and the reporting deadline. The fault case injects a 502, a lost acknowledgement, a refused submission, an infrastructure failure, and an extra stored submission. The mock's synthetic metrics serve as assertions for the report.

```sh
node --test load/*.test.mjs
docker build -t leetkob-load ./load
docker run --rm --network none -i --entrypoint node leetkob-load --input-type=module < load/load.test.mjs
```

The [load test instructions](README.md) describe the command for the deployed service and explain the output fields.
