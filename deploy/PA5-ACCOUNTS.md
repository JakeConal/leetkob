# PA5 assessment accounts

The provisioner creates two synthetic classes and a telemetry observer. The walkthrough class has one TA and two students. The load class has a separate TA and 80 students. The observer uses an ordinary student role with no class membership. The operator grants access to the read-only operations endpoints by setting `PA5_OBSERVER_IDS=24cf4bd5-aab4-4a3e-af1e-97038f1b0105` in the API runtime configuration.

## Provision the directory

Start the API and wait for it to initialize the application schema. Run the following from a trusted operator shell with `DATABASE_URL` already set for that database. Use a private directory writable only by the operator. Keep shell tracing disabled.

```sh
set +x
cd apps/backend
go run ./cmd/provision-pa5 -credentials-file /path/to/private/.env.pa5-access.json
```

The command generates distinct passwords and saves them in a mode `0600` file before its database transaction. It stores Argon2id password hashes in PostgreSQL. It prints only a completion summary. The command creates the accounts, classes and memberships. The TA creates each lab in the normal application flow.

Keep the same file for retries and reserve a separate private directory for each environment. Repeat runs preserve existing users and password hashes. If the command reports a directory conflict, check that you used the file for the selected environment. If a membership was removed, it remains removed. If a database transaction fails, retain the file and rerun it after addressing the failure. Keep a protected backup of the original file for the assessment window.

## Optional local Compose provisioning

On the local Compose stack, build the updated API image and wait for the API to become healthy. Use the existing local database credential inside the one-off container. A dedicated volume preserves the generated file across runs. Keep a separate volume name if you run against a different local Compose project.

```sh
set +x
docker compose -f compose.yaml up --build -d --wait api
docker compose -f compose.yaml run --no-deps --name leetkob-pa5-provision \
  --volume leetkob-pa5-local-access:/private-pa5 api '
    export DATABASE_URL="postgres://leetkob_local:$(cat /run/leetkob/password)@postgres/leetkob_local?sslmode=disable"
    exec /usr/local/bin/provision-pa5 -credentials-file /private-pa5/.env.pa5-access.json
  '
```

Copy the file from the completed container to an operator-only directory. Keep the access volume for retries.

```sh
install -d -m 0700 /path/to/private-local
docker cp leetkob-pa5-provision:/private-pa5/.env.pa5-access.json /path/to/private-local/.env.pa5-access.json
chmod 0600 /path/to/private-local/.env.pa5-access.json
docker rm leetkob-pa5-provision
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
