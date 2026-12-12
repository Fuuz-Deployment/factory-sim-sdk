# Vendored shared-ui kit

Copied byte for byte from the Fuuz shared UI kit (D:devshared-ui, commit 2e7069f): the import closure of
theme/kitTheme, components/{Navigation,Cards,Pill,Status,Feedback,Dialogs,Data,Panels}, tables/DenseTable,
session/ConnectionStatus, charts/{CartesianChart,Gauges}. Do not edit here: change the kit and re-copy
(node tools/flatten.cjs lists the closure). Its MUI imports are pinned `@mui/material@5.18.0/X`; vite.config.js
aliases them to the installed @mui/material 5.18.0.
