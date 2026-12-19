# Template simulator

A complete app on the shared core with a toy protocol, so every core feature can be tried and the
pattern copied. Not a real device.

- **Protocol:** TCP, one command per line: `READ <tag>`, `WRITE <tag> <json>`, `LIST`, `IDENT`.
  Replies `OK …` or `ERR …`. Port `PROTOCOL_PORT` (default 7000; the fuuz-sim app runs it on 7091, from `install/sim.json`).
- **Preset `example-device`:** a mixing skid with 14 tags covering every generator type, rate
  groups, limit alarms, a three-state model with a state alarm, three scenarios and a random fault.

```
node src/main.mjs                                    # UI http://localhost:8080, protocol tcp://localhost:7000
printf 'READ Speed\nIDENT\n' | ncat localhost 7000   # or any TCP client
npm test                                             # end to end over TCP, faults included
```

## Start a new simulator from this folder

1. Create a public repo `Fuuz-Deployment/factory-sim-<name>` with the topic `fuuz-factory-sim`.
2. Copy this folder's contents to the repo root (`.github/` included).
3. Rename the app: `id`, `title`, `short`, ports, bundles and `env` (the environment the fuuz-sim app starts it with,
   protocol ports included) in `install/sim.json`; `name` in `package.json`.
4. Point the SDK dependency at a release instead of this workspace:
   `"@fuuz-sims/sdk": "https://github.com/Fuuz-Deployment/factory-sim-sdk/releases/download/v1.0.1/fuuz-sims-sdk-1.0.1.tgz"`,
   then `npm install` to write `package-lock.json`.
5. Write the protocol in `src/server/`, the device in `presets/`, tests in `test/`.
6. Commit the Fuuz package as `<Package Name>@<version>.fuuz` at the root and name it in `install/sim.json`
   (`fuuz.package`, `fuuz.packageVersion`, plus `dashboardRoute` and `devices`), with `fuuz.marketplace.json` and
   `marketplace/listing.json`. Its devices reach the simulator at `host.docker.internal:<port>` (the gateway runs in
   Docker; the simulator runs on the host).
7. Set `version` in `package.json`, then run the `sim` workflow on main with **release** ticked (or push a matching
   `vX.Y.Z` tag): it tests, tags and publishes the release. Once Fuuz approves the version on the marketplace, the fuuz-sim app offers it.
