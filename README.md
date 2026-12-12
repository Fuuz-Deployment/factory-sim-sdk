# Factory Simulation Suite SDK

The shared parts of the [Factory Simulation Suite](https://github.com/Fuuz-Deployment/factory-simulation-suite)
equipment simulators. Every simulator lives in its own repo (`Fuuz-Deployment/factory-sim-<name>`, topic
`fuuz-factory-sim`) and is released on its own; this repo is what they build on.

| Folder | What it is |
| --- | --- |
| `sdk/` | The npm package `@fuuz-sims/sdk`: the simulator engine (`core/`: tags, generators, faults, alarms, scenarios, state model, control API, WebSocket, persistence; see [core/API.md](sdk/core/API.md)), the config UI every simulator serves (`ui/`), the descriptor schema (`sim.schema.json`) and `fuuz-sim-build`, which makes a simulator's release files. |
| `template/` | A complete simulator with a toy protocol: the starting point for a new one (see [template/README.md](template/README.md)). |
| `.github/workflows/sim.yml` | The workflow every simulator repo calls: tests, image (amd64 + arm64), GitHub release. |

## Using it in a simulator

```json
"dependencies": {
  "@fuuz-sims/sdk": "https://github.com/Fuuz-Deployment/factory-sim-sdk/releases/download/v1.0.0/fuuz-sims-sdk-1.0.0.tgz"
}
```

```js
import { startSim } from '@fuuz-sims/sdk';
```

The release file already holds the built config UI, so a simulator needs no build step and no npm account.

## How a simulator gets to a customer

1. The simulator's repo pushes a `vX.Y.Z` tag. Its workflow (this repo's `sim.yml`) runs the tests, pushes
   `ghcr.io/fuuz-deployment/plant-sim-<id>:X.Y.Z` and publishes the release: `sim.json`, `<id>.compose.yml` and the
   Fuuz package.
2. Fuuz approves that version of the simulator's Fuuz Marketplace listing (the listing id is the repo name).
3. The suite's installer and launch panel list the approved `factory-sim-*` listings, download `sim.json` from the
   approved version's release, check the compose file's SHA-256 and start it. No suite release is needed for a new
   simulator or a new version of one.

## Develop

```sh
npm ci
npm test          # core, config UI build + smoke test, fuuz-sim-build, template
npm run build     # just the config UI (sdk/ui/dist)
```

Release the SDK: bump `sdk/package.json`, then run the release workflow on main (Actions > release > Run workflow), or push tag `vX.Y.Z`. The release workflow tests, attaches
`fuuz-sims-sdk-X.Y.Z.tgz` and moves the major tag (`v1`) that simulators call `sim.yml` at.
