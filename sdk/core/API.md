# Control API (every simulator)

Served by `@fuuz-sims/sdk` on the app's UI port (`UI_PORT`, default 8080; the fuuz-sim app sets it to the descriptor's `ui`), next to the config UI.
JSON in and out. Errors: `{ error, details? }` with 400
(invalid, `details` lists `{ path, message }`), 401 (token), 403 (read-only, or origin), 404, 409 (exists / in use), 413.

## Access
| | |
|---|---|
| Browsers | A page may call the API only from the simulator's own host name, on any port: its config UI, or the sims portal reached by the same name (`localhost`, an IP address, a tailnet name such as `fuuz-sims` or `pc.tailXXXX.ts.net`, `*.local`, `*.lan`, `*.internal`). Any other origin gets no CORS grant, its writes are refused with 403 `code: 'origin'`, and its WebSocket is closed. Public DNS names do not count as "the same host" (DNS rebinding). |
| `SIM_ALLOWED_ORIGINS` | Comma list of extra origins, e.g. `https://acme.fuuz.app,http://bench-pc:8099`. `*` allows any origin, as before. |
| `SIM_API_TOKEN` | When set, every write (POST, PUT, DELETE under `/api/`) needs the token in `x-sim-token: <token>` or `Authorization: Bearer <token>`, else 401 `code: 'token'`. Reads and `/ws` stay open. `/api/meta` reports `tokenRequired`. The config UI and the portal ask for it once and keep it in the browser. |
| No `Origin` header | The Fuuz gateway, flows, `curl` and scripts send none, so they are unaffected unless `SIM_API_TOKEN` is set. |

Device protocols (OPC UA, Modbus, the AMR fleet REST, SAP SOAP and so on) are not covered: they behave like the equipment they simulate.

## Device
| | |
|---|---|
| `GET /api/health` | `{ ok, app, device, uptimeS }` |
| `GET /api/meta` | app id/title/protocol, the app's `addressFields`, `identityFields`, `endpoints`, and the core's data types, generator types, fault types, limit types, step actions, presets |
| `GET /api/snapshot` | everything the UI shows, in one call |
| `GET /api/device` | config + live: `state`, `states`, `stateHeld`, `running`, `simTimeS`, `uptimeS`, `link` |
| `PUT /api/device` | patch `name`, `description`, `identity` (merged), `updateMs`, `timeFactor`, `run` (`run`/`stop`), `seed` |
| `POST /api/device/state` | `{ state, hold? }` set the model state (held by default) · `{ release: true }` back to automatic |
| `GET/PUT /api/model` | the state model `{ initial, states }` |
| `GET/PUT /api/groups` | rate groups `[{ id, name, updateMs }]` |

## Tags
| | |
|---|---|
| `GET /api/tags` | all tags with `value`, `quality`, `ts`, `intervalMs` · `?format=csv` downloads CSV |
| `POST /api/tags` | add a tag → 201 |
| `GET/PUT/DELETE /api/tags/:id` | one tag; the id cannot change; delete is refused while another tag follows it |
| `POST /api/tags/:id/write` | `{ value }` written as the UI (allowed on read-only tags) |
| `POST /api/tags/import` | JSON `[tags]` / `{ tags, mode }`, or `text/csv`; `?mode=merge` (default) or `replace` |

## Faults, alarms, scenarios
| | |
|---|---|
| `GET /api/faults` | `{ active, random }` |
| `POST /api/faults` | `{ target: 'device'|<tagId>, type, params?, durationS? }` → 201 |
| `DELETE /api/faults/:id` · `DELETE /api/faults[?target=]` | clear one / all (for a target) |
| `PUT /api/faults/random` | `[{ target, type, params, mtbfS, durationS: n | {min,max}, enabled }]` |
| `GET /api/alarms` | `{ active, catalog, ackTags }` |
| `PUT /api/alarms/ack-tags` | `{ tag?, allTag? }` acknowledgment over the device protocol: a client writes an alarm key, id or code to `tag` (string or numeric, writable), or `true` to `allTag` (bool, writable); the simulator acks and resets the tag |
| `GET /api/alarms/history` | last 500 events |
| `PUT /api/alarms/catalog` | `[{ id, code, text, severity 1-1000, category }]` |
| `POST /api/alarms/:id/raise` · `/clear` · `/ack` · `POST /api/alarms/ack-all` | `:id` is a catalog id, or an alarm `key` for ack |
| `GET/PUT /api/scenarios` · `POST /api/scenarios/:id/run` · `/stop` | see `src/scenarios.mjs` for step actions |

## Production postings (label printing)
| | |
|---|---|
| `GET /api/postings` | `{ defined, status: [{ id, count, sinceLast, everyN, seq, waiting, queued }], history }` (last 100) |
| `PUT /api/postings` | `[{ id, name, counter, everyN, everyNTag?, fields: [{ name, expr, tag? }], seq?, request?, ack?, topic? }]` |
| `POST /api/postings/:id/post` | post now with the units counted since the last posting → 201 (409 when none) |
| `POST /api/postings/:id/ack` | acknowledge the waiting posting, as a client writing the ack tag would |

Every N units of `counter` the simulator posts a message `{ type: 'PostProduction', posting, name, device, seq,
timestamp, counter, count, qty, source, context: { <field>: value } }`. Field expressions see the tag ids plus `qty`,
`seq`, `count`, `everyN`, `device`. With `request`/`ack` (bool tags) it is the PLC handshake: fields written, request
= 1, the client writes ack = 1, both drop, the next waiting posting follows. MQTT apps also publish the message on
`<prefix>/<topic>`. Event `posting` (WebSocket `posting`). See `src/postings.mjs`.

## Clients, log, config
| | |
|---|---|
| `GET /api/clients` · `POST /api/clients/:id/kick` | connected protocol clients |
| `GET /api/log?since=<seq>` · `DELETE /api/log` · `PUT /api/log { on }` | decoded protocol trace (last 1000) |
| `GET /api/config/export` · `POST /api/config/import` | the whole config |
| `GET /api/presets` · `POST /api/config/reset { preset? }` | reset to a shipped preset |
| app routes | `startSim({ routes: (route, sim) => … })` adds an app's own `/api/...` routes (e.g. `sap-ecc`'s `/api/ecc/*` object browser) |

## WebSocket `/ws`
First message `{ type: 'hello', meta, snapshot }`, then:
`values` (coalesced every 100 ms, `[{ id, value, quality, ts }]`), `structure` (`{ op, tag }`, a
full `snapshot` on reload), `device` (also every 1 s), `alarm` (+ `active`), `fault` (+ `active`),
`scenario` (+ `running`), `posting` (+ `postings`), `client` (+ `clients`), `log`, `config`.

## For protocol servers (in-process, not HTTP)
`sim.get(id)` → `{ value, quality, ts, tag }` · `sim.tags()` · `sim.write(id, v, 'client')` · `sim.link()` → `{ powered, accept, up, latencyMs, error, running }` · `sim.clients.add()`
· `sim.log.add()` · events `values`, `structure`, `device`, `state`, `run`, `link`, `alarm`. See the
template's `src/server/index.mjs` for the pattern every server follows.

### Client writes
A `'client'` write must hit a writable tag with a value of the tag's type, finite, inside its data type and its
`range { min, max }`. The UI, scenarios and the model may write any tag. Rejections carry a typed reason and
the status the SDK has always used:

| reason | status | Modbus (`MODBUS_EXCEPTION`) | OPC UA (`OPCUA_STATUS`) |
|---|---|---|---|
| `unknown` | 404 | 02 | BadNodeIdUnknown |
| `not-writable` | 403 | 02 | BadNotWritable |
| `type-mismatch` | 400 | 03 | BadTypeMismatch |
| `non-finite` | 400 | 03 | BadOutOfRange |
| `out-of-range` | 400 | 03 | BadOutOfRange |

- `sim.validateWrite(id, v, source)` → `{ ok: true }` or `{ ok: false, id, reason, status, message }`; checks only.
- `sim.write(id, v, source)` throws an Error with `status`, `reason`, `rejected[]`.
- `sim.writeMany([{ id, value }], source)`: one request's writes, all or none. Every write is validated first;
  any rejection throws (`err.rejected` lists them all) and nothing is written.
- `sim.rejectWrite(r)` counts a rejection the server made itself.

Rejections are counted per tag and reason (`sim.writeRejectsView()`, `GET /api/writes/rejected`, and
`rejectedWrites` in `GET /api/health`). The protocol log gets the first rejection of a tag and reason at once,
then one summary line every 10 s for the rest (also on the console).

### Shared Modbus TCP server
`createModbusServer(sim, { handler, functions, unitPolicy | unit, connections, ... })` (`core/src/modbus.mjs`)
does MBAP framing, function codes 01-06 / 15 / 16 / 23 / 43, exception replies, connection limits, unit-id
policy and link faults; the app keeps its register map in `handler` (`readBits`, `readWords`, `writeBits`,
`writeWords`, `identity`). See the header of `modbus.mjs` and the SDK README.
