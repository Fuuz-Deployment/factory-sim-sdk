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
  "@fuuz-sims/sdk": "https://github.com/Fuuz-Deployment/factory-sim-sdk/releases/download/v1.0.1/fuuz-sims-sdk-1.0.1.tgz"
}
```

```js
import { startSim } from '@fuuz-sims/sdk';
```

The release file already holds the built config UI, so a simulator needs no build step and no npm account.

### Client write validation

`sim.write(id, value, 'client')` checks the value as well as the tag: a rejected write throws with a typed
`reason` (`unknown`, `not-writable`, `type-mismatch`, `non-finite`, `out-of-range`) next to the old 403 / 404 /
400 `status`. Map the reason to the protocol's answer (`MODBUS_EXCEPTION`, `OPCUA_STATUS`). For a request that
writes several tags use `sim.writeMany([{ id, value }], 'client')`: all are validated, then all or none are
written. Rejections are counted per tag and reason (`/api/health` → `rejectedWrites`) and logged rate-limited.
See [core/API.md](sdk/core/API.md#client-writes).

### Modbus TCP simulators: the shared server

`createModbusServer` (`sdk/core/src/modbus.mjs`) is the Modbus TCP wire the Modbus simulators each carry a copy
of in `src/server/index.mjs`: MBAP framing, function-code dispatch with the quantity / address checks, exception
replies, connection limits (`closeOldest` or `refuse`), the unit-id policy, link faults (power off closes the
port, comm loss and flap drop connections, latency, protocol errors answer 04) and the decoded protocol log.
Rejected writes (02 / 03 on a write function) are counted per register and logged rate-limited.

To adopt it (after an SDK release that has it; bump the `@fuuz-sims/sdk` URL first):

1. Keep `src/map.mjs` (the register map). Give it the handler interface: `readBits(table, start, qty, req)`,
   `readWords(table, start, qty, req)`, `writeBits(start, values, req)`, `writeWords(start, values, req)` and,
   for FC43, `identity(req)`. Tables are `coil`, `discreteInput`, `holdingRegister`, `inputRegister` (map other
   names inside the handler). `req.unit` is what the unit policy resolved.
2. Writes must be all or none: decode every value of the request, validate (`sim.validateWrite`, or one
   `sim.writeMany`), then write. Throw `ModbusError(2 | 3, why)` from the SDK, or let the `writeMany` error
   through (its reason maps to 02 / 03).
3. Replace `startServer` in `src/server/index.mjs` with a call that passes what the sim has today:

   ```js
   import { createModbusServer } from '@fuuz-sims/sdk';
   const server = await createModbusServer(sim, {
     port, host, handler: space,
     functions: [1, 2, 3, 4, 5, 6, 15, 16],                // per unit: req => unit.cfg.functions
     unitPolicy: () => ({ policy: s().unitIdPolicy, unitId: s().unitId }),
     connections: () => ({ max: s().maxConnections, whenFull: 'closeOldest' }),
     onException: () => prio490(),                         // FANUC: PRIO-490 on every exception
     exceptionText: 'dec'                                  // how the log writes the code
   });
   ```

   A gateway with several serial units (the energy simulator) passes `unit(unitId, req)` instead of `unitPolicy`
   (no reply for broadcast, `{ exception: 0x0A | 0x0B }` for a missing or offline unit, `{ unit }` otherwise),
   `unitFirst: false` (the unit is resolved after the latency, as today), and `afterReply` for the serial bus
   time. `limits` (object or `req => object`) narrows the quantities (e.g. a unit's `maxReadWords`).
4. Keep the app's own events (structure / settings rebuilds of the map, model hooks) next to it, and run the
   app's protocol tests: they talk to the port and should not change.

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
