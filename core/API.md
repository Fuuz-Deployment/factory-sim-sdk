# Control API (every simulator)

Served by `@plant-sim/sim-core` on the app's UI port (container `8080`), next to the config UI.
JSON in and out, open CORS, no auth (private network). Errors: `{ error, details? }` with 400
(invalid, `details` lists `{ path, message }`), 403 (read-only), 404, 409 (exists / in use), 413.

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
| `GET /api/alarms` | `{ active, catalog }` |
| `GET /api/alarms/history` | last 500 events |
| `PUT /api/alarms/catalog` | `[{ id, code, text, severity 1-1000, category }]` |
| `POST /api/alarms/:id/raise` · `/clear` · `/ack` · `POST /api/alarms/ack-all` | `:id` is a catalog id, or an alarm `key` for ack |
| `GET/PUT /api/scenarios` · `POST /api/scenarios/:id/run` · `/stop` | see `src/scenarios.mjs` for step actions |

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
`scenario` (+ `running`), `client` (+ `clients`), `log`, `config`.

## For protocol servers (in-process, not HTTP)
`sim.get(id)` → `{ value, quality, ts, tag }` · `sim.tags()` · `sim.write(id, v, 'client')` (throws
403 / 404) · `sim.link()` → `{ powered, accept, up, latencyMs, error, running }` · `sim.clients.add()`
· `sim.log.add()` · events `values`, `structure`, `device`, `state`, `run`, `link`, `alarm`. See the
template's `src/server/index.mjs` for the pattern every server follows.
