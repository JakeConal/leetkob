# PA5 assessment accounts

The provisioner creates two synthetic classes and a telemetry observer. The walkthrough class has one TA and two students. The load class has a separate TA and 80 students. The observer uses an ordinary student role with no class membership. The operator grants access to the read-only operations endpoints by setting `PA5_OBSERVER_IDS=24cf4bd5-aab4-4a3e-af1e-97038f1b0105` in the API runtime configuration.

## Provision the directory

Allow **512 MiB** for the one-off provisioner. The two concurrent Argon2id calls can leave additional memory on the Go heap between batches. A 256 MiB process limit caused out-of-memory failures during provisioning. See the [deployment notes](../PA5.md) for the recorded incident.

Start the API and wait for it to initialize the application schema. Run the following from a trusted operator shell with `DATABASE_URL` already set for that database. Use a private directory writable only by the operator. Keep shell tracing disabled.

```sh
set +x
cd apps/backend
go run ./cmd/provision-pa5 -credentials-file /path/to/private/.env.pa5-access.json
```

The command generates distinct passwords and saves them in a mode `0600` file before its database transaction. It stores Argon2id password hashes in PostgreSQL. It prints only a completion summary. The command creates the accounts, classes and memberships. The TA creates each lab in the normal application flow.

Keep the same file for retries and reserve a separate private directory for each environment. Repeat runs preserve existing users and password hashes. If the command reports a directory conflict, check that you used the file for the selected environment. If a membership was removed, it remains removed. If a database transaction fails, retain the file and rerun it after addressing the failure. Keep a protected backup of the original file for the assessment window.

## Optional local Compose provisioning

From the repository root, start the model-off stack with the synthetic observer explicitly enabled. Without the allowlist the API denies dashboard access. Both Compose and `npm run dev:local` accept `PA5_OBSERVER_IDS` and an optional full `LEETKOB_COMMIT` for the web build. Leave the commit unset for unversioned work. A dedicated volume preserves the generated account file across runs. Use a separate volume name for each local Compose project.

```sh
set +x
export PA5_OBSERVER_IDS=24cf4bd5-aab4-4a3e-af1e-97038f1b0105
docker compose --env-file /dev/null -f compose.yaml up --build -d --wait
docker compose --env-file /dev/null -f compose.yaml run --no-deps --name leetkob-pa5-provision \
  --volume leetkob-pa5-local-access:/private-pa5 api '
    export DATABASE_URL="postgres://leetkob_local:$(cat /run/leetkob/password)@postgres/leetkob_local?sslmode=disable"
    exec /usr/local/bin/provision-pa5 -credentials-file /private-pa5/.env.pa5-access.json
  '
```

Copy the file from the completed container to an operator-only directory. Keep the access volume for retries.

```sh
install -d -m 0700 .local-dev/pa5
docker cp leetkob-pa5-provision:/private-pa5/.env.pa5-access.json .local-dev/pa5/.env.pa5-access.json
chmod 0600 .local-dev/pa5/.env.pa5-access.json
docker rm leetkob-pa5-provision
```

Run the walkthrough against the local stack. Each run creates a fresh synthetic lab, waits for its deadline, then publishes, resolves two appeals and checks the grade and observer endpoints.

```sh
MODEL_OFF=1 PA5_LOCAL_URL="http://127.0.0.1:${LOCAL_WEB_PORT:-3000}" \
  PA5_LOCAL_ACCOUNTS=.local-dev/pa5/.env.pa5-access.json node scripts/pa5-smoke.mjs
```

## Prepare the private assessment handoff

The JSON file contains `.walkthrough` with its class ID, TA login and two student logins. `.load` contains the load class ID, TA login, observer login and all 80 student logins. `.observerId` identifies the account to allowlist. Copy the walkthrough and observer logins into the private `ACCESS.md` for the assessment package. Supply the complete `.load` JSON there for the executable container workflow. Keep the generated JSON and `ACCESS.md` out of Git, images, logs and screenshots.

For an authorized load run, build the image from the repository root and use your approved `BASE_URL` and private credentials file. The shell captures the JSON without printing it and Docker reads the exported variable by name.

```sh
set +x
docker build -t leetkob-load ./load
LOAD_CREDENTIALS=$(jq -ce '.load' /path/to/private/.env.pa5-access.json)
export LOAD_CREDENTIALS
docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load
unset LOAD_CREDENTIALS
```
