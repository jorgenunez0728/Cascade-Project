# KIA EmLab — Claude Code Project Guide

## What is this project?

Single-page web application for KIA Mexico's Emissions Laboratory. 7 functional modules + panel +
daily dashboard, ~30,000 lines of JS across `js/*.js`. Offline-first (localStorage) with an **optional
shared Firebase cloud sync** so every device sees the same lab dataset. Used daily on
smartphones/tablets by lab technicians. History: 6 improvement rounds + UI/UX v6 overhaul
(Glass+Neumorphism) + **v15 "Simplify & Sync"** (dead-code cleanup, single Lab Overview, Reports
Center, Test Recovery Plan, family-linked CoP validator, dynamic production months, shared sync,
no-login operator picker, synced change history).

### Navigation: 5 Root Tabs + topbar controls

```
┌─────────┬──────────┬──────────┬──────────┬──────────┐
│   HOY   │   PLAN   │ PRUEBAS  │  DATOS   │   CoP    │
└─────────┴──────────┴──────────┴──────────┴──────────┘
```

| Root Tab | Contains | Internal Section IDs |
|----------|----------|---------------------|
| **Hoy** | **3.40.0**: Hoy y mañana (qué se prueba hoy, qué mañana, qué espera) → **2.0.0**: Pulso del laboratorio (5 indicadores) → categorías como recuadros-filtro → Lo siguiente (5 acciones). **v23**: selector **Hoy \| Esta semana** — la semana usa el mismo formato de calendario del Plan y suma proyectos y calibraciones que vencen; el plan de pruebas aparece sólo una vez ACEPTADO | `platform-today` |
| **Plan** | **2.33.0**: abre en el **🗓️ Calendario** (vista de planeación); el ▸ de cada semana la abre en **📅 Mi semana** — el tablero por día Y el armador en la MISMA pantalla. Más familias, simulador, producción | `platform-testplan` |
| **Pruebas** | COP15 (Alta, Operacion, Liberacion, Cola, Historial) + Consumibles (Inventory; **3.34.0**: 8 pestañas, las demás son secciones) | `platform-cop15`, `platform-inventory` |
| **Datos** | Panel (dashboard, **📤 Reportes**, alerts, 🔍 Auditoría, system, **☁️ Archivos**, **🗂️ Proyectos**) | `platform-panel` |
| **CoP** | **3.41.0**: 5 vistas — **📊 Panorama** (todas las familias del alcance de un vistazo), **🇪🇺 Europa** (qué ensayos tienen respaldo del COC y qué requisitos cumple cada familia), 📋 Validador (+ barra Xtests contra las cotas de UN R154; **3.15.0** 📤 Excel HQ por juicio), **📈 Control SPC** (I-MR, Nelson, Cpk, alarmas), **🗂️ Expediente** (cronología + PDF de auditoría) | `platform-cop` |

Legacy platform names (`cop15`, `testplan`, `inventory`, `panel`) are aliased in
`switchPlatform()`. Topbar (`index.html`) also has: **👤 operator picker** (`#op-picker`, no password),
**🕘 change history** (deep-links to Panel → Auditoría), Firebase sync indicator, notificaciones y un
menú **⋯** que colapsa los controles secundarios (**v17.9**: ≤1600px, no ≤768px — la barra
expandida mide ~1900px reales; ≤1024px las 5 tabs se ocultan y navega la bottom-nav). Todo el estilo
de la franja derecha vive en `styles.css` (`.topbar-sync`, `.topbar-op`, `.topbar-icon-btn`,
`.tbm-*`), **no en atributos `style`** — el `margin-left:auto` en línea del indicador de sync era
inanulable desde las media queries y hacía que el header envolviera a una segunda fila vacía. En la
barra solo `.topbar-sync` puede encogerse (`.platform-bar > * { flex-shrink: 0 }`).
**v15.5**: tema claro único (el dark mode se eliminó por completo).
**v15.6**: `results.js` (Results Analyzer) y `approvals.js` (Power Automate) se **eliminaron
definitivamente** (estaban fuera del build desde mayo 2026; el flujo PA/VETS fue reemplazado por la
aprobación doble-ciego interna de la pestaña Liberación). **v15.6 también reactivó la seguridad**:
Firebase Auth (contraseña de laboratorio por dispositivo) + Security Rules (`firestore.rules`) +
**muro de PIN por operador** (SHA-256 `pinHash2`, lockout 60 s tras 5 fallos, auditoría de accesos).
El `#op-picker` sin contraseña se reemplazó por un chip 👤 con "Cambiar usuario". Ver README →
"Seguridad — setup una sola vez" para los pasos de consola. El service worker (`sw.js` →
`sw.build.js` vía `build.sh`) se versiona por build para que la PWA se auto-actualice
(nunca dejar un timestamp pegado en `sw.js`).

## Project Structure

```
index.html              ← Development entry point (modular, uses <script src>)
styles.css              ← All CSS — Glass + Neumorphism design system
js/
  app.js                ← Config, utils, chart engine, undo, notes, PDF, audit, gridDragInit, bootstrap (~5,660 lines)
  uiflow.js             ← Una cosa a la vez: primitiva de tarjetas para toda la plataforma fuera de Operación (~300 lines)
  cop15.js              ← COP15 Cascade module + Soak Timer + Field Tooltips (~6,290 lines)
  arbol.js              ← 🌳 El árbol de configuraciones y el selector que abre cualquier pantalla (`cfgPickOpen`): una decisión a la vez, un punto por configuración (~680 lines)
  archivo.js            ← 🗄️ El archivo de Consumibles: lo de meses anteriores sale del documento diario, un documento por mes (~310 lines)
  testplan.js           ← Mi semana + Armar semana + Probados + meses dinámicos (~12,900 lines)
  bloques.js            ← Bloques de la celda: cada lugar de prueba con su prueba o su motivo + Excel de la semana (~600 lines)
  reglas.js             ← Plan → Reglas: lo que falta decidir, cada regla como frase, ajustes y plantillas (~440 lines)
  resumen.js            ← Resumen del año por familia/modelo/región/… + prioridad hoy vs. 31 dic (~330 lines)
  inventory.js          ← Lab Inventory + Zone Map grid (~5,000 lines)
  cuarto.js             ← 🗺️ Cuartos de gases y de gasolina: escena isométrica, estado + lectura al tocar, recepción, arrastrar (~2,050 lines)
  sitio.js              ← 🚗 Laboratorio en el mapa: celda + acondicionamiento, unidades por VIN, equipos editables, estacionamiento de la flota Master, autos en 3D (~2,160 lines)
  ronda.js              ← La ronda de lecturas sobre el mapa: qué se lee a diario, teclado propio, un toque (~290 lines)
  hoja.js               ← 📋 La hoja de lectura de gases de la semana, igual a la de papel: se llena con la ronda, se teclea, se imprime (~280 lines)
  conslist.js           ← Lista de consumibles: histórico semanal importado + el Excel en el formato del laboratorio (~560 lines)
  panel.js              ← Dashboard, Lab Overview, Reports Center, Users, Alerts, Audit, Health (~3,840 lines)
  projects.js           ← Proyectos: importador Excel, 6 vistas, CPM/línea base (~1,900 lines)
  firebase-sync.js      ← Shared-workspace cloud sync layer (~8,100 lines)
  envivo.js             ← En vivo: el ciclo y la fusión de Plan, Consumibles, Datos, CoP y Homologación (~1,080 líneas)
  auth.js               ← Operator identity + PIN wall (~490 lines)
  cop_validator.js      ← CoP Type 1: Panorama, validador, Control SPC, expediente + PDF (~2,830 lines)
  copreport.js          ← CoP por año calendario: regla de lotes, estatus semanal gerencial, envío del viernes (~960 lines)
  cophq.js              ← Hoja de evaluación estadística de corporativo (HQ): gases + CO₂ en .xlsx, un clic por juicio (~400 lines)
  copeu.js              ← CoP de Europa: respaldo del COC, requisitos por familia, OBFCM y sus dos Excel (~415 lines)
  homolog.js            ← Homologación EU: catálogo ICMS + f0/f1/f2/TM + CO₂ + familias IP del WVTA (~1,280 lines)
  review.js             ← Revisión dirigida: flujo por vehículo, cinco bloques, candado de aprobación (~450 lines)
  icmsfoto.js           ← ICMS por foto o tecleado: lector local + comprobación por la energía del ciclo WLTC (~825 líneas)
  vets.js               ← Importar la prueba de STARS VETS: lector .xlsx propio, política de verificaciones, OBFCM (~1,220 lines)
  vetsqr.js             ← El reporte de VETS por códigos QR: formato compartido con la página de la PC de VETS, cámara y a qué unidad le toca (~400 líneas)
  historico.js          ← Pruebas anteriores a la plataforma: importar VETS por lote + confirmación del aprobador (~620 lines)
  opcards.js            ← Operación en seis pasos (teléfono y tableta): lo que la app sabe no se pregunta (~690 lines)
  pasos.js              ← Liberación y Aprobación por pasos (teléfono): las tarjetas de siempre, una a la vez (~300 lines)
  handoff.js            ← Avisos de relevo: "te toca a ti" (aprobar, devuelto, aprobado, soak) (~280 lines)
  ficha.js              ← Ficha universal: estado, acción siguiente, relaciones e historia de cualquier cosa (~460 lines)
  relevo.js             ← Desde tu última vez: lo que cambió mientras no estabas (~380 lines)
  momentos.js           ← Momentos de cierre: semana cumplida, calibraciones al día, familia concordante (~140 lines)
  diaria.js             ← Hoy y mañana (qué va en la celda) + "Llegó una unidad": el alta que empieza por el VIN (~670 lines)
  normas.js             ← 📚 Mapa regulatorio: cada norma desde las constantes que la app aplica, "¿Por qué?", exportar .md (~330 lines)
  digest.js             ← Avisos del laboratorio: resumen diario, escalación, plan aceptado (correo/ntfy/Web Push) (~770 lines)
  xlsxw.js              ← Escritor de .xlsx propio (sin CDN): estilos, fórmulas, listas, colores (~380 lines)
  bugreport.js          ← Botón 🐞 flotante: captura → comentario → GitHub Issue + bandeja (~600 lines)
  signatures.js         ← Digital signature capture (SignaturePad overlay) (~100 lines)
build.sh                ← Generates kia-emlab-unified.html (single-file for production) y vets-qr.html
tools/vets-qr/          ← Plantilla y armado de vets-qr.html, la página de la PC de VETS (GENERADA: no editarla)
kia-emlab-unified.html  ← GENERATED FILE — do not edit directly
manifest.json           ← PWA manifest
sw.js                   ← Service worker for PWA
CHANGELOG.md            ← Detailed changelog
```

## Module Responsibilities

| Module | File | Prefix | Key State | localStorage Key |
|--------|------|--------|-----------|-----------------|
| App Core | `js/app.js` | — | `db`, `allConfigurations`, `CONFIG` | `kia_db_v11` |
| COP15 Cascade | `js/cop15.js` | — | Uses `db` from app.js | — |
| Test Plan Manager | `js/testplan.js` | `tp` | `tpState` | `kia_testplan_v1` |
| Lab Inventory | `js/inventory.js` | `inv` | `invState` | `kia_lab_inventory` |
| Cuartos de gases y gasolina | `js/cuarto.js` | `invRoom` | `_invRoom` (selección/cámara en memoria) | — (`uiPref('roomCam' \| 'roomCamFuel' \| 'roomWhich')`, `invMapView`, `roomLabels`) |
| Laboratorio en el mapa | `js/sitio.js` | `site` | `_site` (selección/cámara en memoria) | — (`invState.siteItems`, `db.siteUnits`, `db.siteMasters`, `vehicle.site`; `uiPref('roomCamLab')`) |
| Ronda sobre el mapa | `js/ronda.js` | `invRound*`, `_rnd` | `_rnd` (la vista, en memoria); `_readingRound` vive en inventory.js | — (`uiPref('roundAuto')`) |
| Hoja de la semana | `js/hoja.js` | `invSheet*` | `_hoja` (la semana abierta) | — (lecturas del cilindro; `gas.sheetNotes`) |
| Lista de consumibles | `js/conslist.js` | `invCons*` | `invState.consHistory` | — (dentro de `kia_lab_inventory`) |
| Archivo de Consumibles | `js/archivo.js` | `invArch*`, `_arch` | `_arch` (meses abiertos, en memoria) | — (Firestore `invarchive/{AAAA-MM}-{g\|u}`; IndexedDB `kia_emlab_inv_archive`; `invState.archive`) |
| Panel | `js/panel.js` | `pn` | `pnState` | `kia_panel_v1` |
| CoP Validator | `js/cop_validator.js` | `cop` | `copState` (+ `copState.families`) | `kia_cop_v1` |
| CoP año calendario | `js/copreport.js` | `copRep`, `copYear*` | `copState.yearProd/yearCuts/yearExclude` | — (dentro de `kia_cop_v1`) |
| Hoja de HQ | `js/cophq.js` | `copHq` | — (lee `copState.saved`) | — |
| CoP de Europa | `js/copeu.js` | `copEu`, `copObfcm`, `copCoc` | — (no guarda nada; se deriva) | — |
| Proyectos | `js/projects.js` | `pnProject*` | `pnState.projects` (vive en panel) | — (dentro de `kia_panel_v1`) |
| Auth / Operator | `js/auth.js` | `auth` | `authState` (lightweight) | `kia_current_operator` |
| Signatures | `js/signatures.js` | `sig` | overlay-based | — (in `vehicle.testData.signatures`) |
| Firebase Sync | `js/firebase-sync.js` | `fb` | `fbSync`, queue | `kia_fb_offline_queue` |
| En vivo | `js/envivo.js` | `live` | `_lv` (en memoria) | — (IndexedDB `kia_emlab_live_base`; sello `_syncBase` en cada módulo) |
| Homologación EU | `js/homolog.js` | `homo` | `homoState` (+ `homoState.ipFamilies`) | `kia_homolog_v1` |
| Revisión dirigida | `js/review.js` | `review` | `_reviewMarks` (en memoria) | — (`pnState.reviewFlow`, `vehicle.reviewFlow`, `testData.review`) |
| Importar VETS | `js/vets.js` | `vets` | `_vetsCtx` (solo la pantalla abierta) | — (`pnState.vetsChecks` + `vehicle.testData.vets`) |
| VETS por QR | `js/vetsqr.js` | `vq` | `_vq` (la hoja abierta) | — (no guarda nada; entra por `vetsOnRecord`) |
| Pruebas históricas | `js/historico.js` | `historico` | `_historicoImport` / `_historicoReview` (en memoria) | — (`vehicle.historic`, status `historico`) |
| Avisos de relevo | `js/handoff.js` | `handoff` | `_handoffBase` (foto en memoria) | `kia_handoff_log` |
| Ficha universal | `js/ficha.js` | `ficha` | `_ficha` (pila de fichas abiertas) | — |
| Desde tu última vez | `js/relevo.js` | `relevo` | `_relevo` (la última vez de esta sesión) | — (`uiPref('lastSeen')`) |
| Momentos de cierre | `js/momentos.js` | `moment` | `_momentPrev` (línea base de la sesión) | — (`uiPref('moments')`) |
| Hoy y mañana / alta por VIN | `js/diaria.js` | `dia` | `_diaL` (la hoja abierta) | — (no guarda nada; se deriva) |
| Avisos del laboratorio | `js/digest.js` | `digest` | `_digestUi` (ajustes leídos) | — (`settings/digest`, `pushsubs`, `digest/state` en Firestore) |
| Reporte de Bugs | `js/bugreport.js` | `bug` | cola local (sin state global) | `kia_bug_queue`, `kia_bug_settings` |

### Additional localStorage Keys

| Key | Purpose |
|-----|---------|
| `kia_audit_trail` | **Change history** (auditLog, cap 5000 / 90-day purge) — synced across devices |
| `kia_cop_v1` | CoP validator working state + saved judgments — synced |
| `kia_current_operator` | Current operator for attribution (no-password picker) |
| `kia_fb_station` | Sync workspace id — forced to shared `KIA-EMLAB` |
| `kia_fb_device` | Per-device id (`writer`) to distinguish own vs remote live-sync echoes |
| `kia_fb_sync_modules` | Which modules sync (cop15, testplan, inventory, panel, cop, audit) |
| `kia_chart_configs` | Chart Config Engine settings |
| `kia_entity_notes` | Entity Notes (per-vehicle/per-test annotations) |
| `kia_soak_timer` | Soak timer persistence |
| `kia_autoplan_lastrun` | Guard: ISO date of next Monday auto-plan already ran |
| `plannerCfg` (en `kia_testplan_v1`) | Cuota/caducidad de la cola + filtros de la semana — leer SIEMPRE con `tpPlannerCfg()` |
| `kia_homolog_v1` | Catálogo de homologación Europa (ICMS) + enlaces config→MC code + tolerancia CO₂ — synced |
| `kia_bug_queue` | Reportes de bug pendientes de publicar (cap 3, con captura) |
| `kia_bug_settings` | Cache local del token/repo de GitHub (la fuente es el doc compartido en Firestore) |
| `kia_db_store` | **3.20.0** Marca de dónde vive la base de COP15 (`{backend:'idb'}`): la base está en IndexedDB `kia_emlab_db` |
| `kia_ui_prefs` | Preferencias de interfaz por dispositivo (`uiPref`). **v23** suma `dashRange` (HOY: día o semana); **2.25.0** `lastSeen` (relevo). NO se sincroniza |

**`tpState` sub-fields added in v15:** `months` (dynamic production month labels), `priorityRules`
(editable P1..P10 classification for Recovery), `weekAvailability`, `maxTiers`, `recoveryUntil`.

**v16.2 — cobertura y reglas:** `tpGetRule(cfg)` normaliza región/regulación (trim + mayúsculas)
al buscar coincidencia y devuelve `_matchType` ('exacta'|'region'|'comodín'|'default') — nunca
comparar `cfg.rgn`/`cfg.reg` con `===` directo contra `tpState.rules`, siempre pasar por
`tpGetRule`. **`tpCoverageSummary()` es LA única definición de cobertura** en toda la
plataforma (% de configs vigentes con REQ cumplido — vigente = `required > 0`); todo consumidor
nuevo debe llamarla (guard `typeof`) en vez de recalcular su propio %. Config por config
(`tpState.planData[i]`) admite `c.paused`/`c.pausedDecided` (3+ meses sin volumen planeado,
`tpIsDormant(cfg)`) — pausada = `required` 0, fuera de la cobertura; ambos flags se preservan
al re-importar el CSV (`tpImportPlanCSV`). **`tpGetAnalysis()` devuelve un ARRAY** por
configuración (`{...cfg, testedN, required, deficit, compliance, status, score, ruleInfo}`) —
nunca un objeto agregado con `.totalReq`/`.coveragePct` (ese bug dejaba "HOY" en 0%/NaN
permanentemente). `tpSave()` invalida el cache de `tpGetAnalysis()` además del de familias;
los merges/seeds de Firebase sync pasan por `_fbTpUISync()`, que hace lo mismo.

**v16.3 — Almacén de Archivos:** pestaña `pn-files` (Datos → ⋯ Más → ☁️ Archivos) — espacio
compartido de 5MB TOTAL (todo el laboratorio) para subir/bajar un documento entre
dispositivos. **Solo Firestore, sin Firebase Storage** (se descartó a propósito: Storage
exige el plan de pago Blaze/tarjeta; Firestore ya lo usa toda la app gratis) — el archivo se
convierte a base64 y se parte en fragmentos <1MB en una subcolección
(`stations/KIA-EMLAB/files/{id}/chunks/{i}`); el metadato (nombre/tamaño/quién/cuándo/
`chunkCount`) vive en `stations/KIA-EMLAB/files/{id}`, reutilizando `isLabUser()` de
`firestore.rules` sin tocarla — **no hay reglas nuevas que desplegar**. Helpers en
`firebase-sync.js`: `fbFilesEnsureReady/List/Subscribe/Unsubscribe/Upload/Delete/Download`
(`Upload` sube fragmento por fragmento y luego el metadato; `Download` los junta y arma un
Blob local; `Delete` borra todos los fragmentos + el metadato); UI en `panel.js`:
`pnRenderFiles`/`pnFiles*`. La cuota de 5MB (tamaño real, no el base64 inflado) se controla
en el cliente sumando metadatos antes de subir.

## Cross-Module Dependencies

- **COP15 → Test Plan**: `tpCreditReleaseToWeek()` (evidencia + crédito de la fila, 2.27.0), `tpCreditChoiceOpen()`
- **COP15 → Inventory**: `invLogTestUsage()`
- **COP15 → Signatures**: `sigCaptureOpen()` releaser gate in `finishRelease()`
- **Test Plan → Inventory**: prediction checks inventory for gas/fuel sufficiency
- **CoP → Test Plan**: `copFamilies()` reuses the family grouping (`tpFamilyKeyForCfg`); **CoP → COP15**:
  auto-populates VINes from `db.vehicles` of the selected family; **CoP SPC → COP15**: I-MR charts read
  final verified `gasResults` per released vehicle; **CoP SPC → Panel**: `copSpcScanAlarms()` feeds
  `pnGetActiveAlerts()` (source "CoP SPC", guarded with `typeof`)
- **Inventory (Mantenimiento) → Test Plan**: `invMaintPlannedForWeek()` warns (never blocks)
  `tpRenderAvailability` when a `blocksTesting` asset has preventive maintenance scheduled
  that week; **Inventory → Panel/HOY**: `invCalStatus()`/`invMaintOverdue()`/
  `invMaintDueThisWeek()` feed `pnGetActiveAlerts()` (source "Mantenimiento") and
  `dashCollectActivities()`, guarded with `typeof`
- **Panel (Proyectos) → Inventory/Panel/HOY**: `pnActiveProjectForAsset()` feeds a banner in
  `invRenderMaint` (guarded with `typeof`); `pnProjectsOverdueSteps()`/`pnProjectMilestones()`
  feed `pnGetActiveAlerts()` (source "Proyectos"), `dashCollectActivities()` (category
  `proyectos`) and `_pnCollectCalendarEvents()`
- **Panel → All**: Lab Overview (`renderLabOverview`) + Intelligence read `db`, `tpState`, `invState`
- **Firebase Sync → All**: pushes/pulls per-module state to `stations/KIA-EMLAB/{module}/current`
- **App Core → All**: chart engine (`chartConfig*`), undo (`undoPush/Pop`), notes (`note*`),
  search (`globalVinSearch`), **audit (`auditLog`)**

## Script Load Order (matters!)

`app.js` → **`uiflow.js`** → `cop15.js` → **`arbol.js`** → `inventory.js` → **`cuarto.js`** → **`sitio.js`** → **`ronda.js`** → **`hoja.js`** → **`conslist.js`** → **`archivo.js`** → `testplan.js` → **`bloques.js`** → **`resumen.js`** → **`reglas.js`** → `panel.js` → **`projects.js`** → `auth.js` →
`signatures.js` → `firebase-sync.js` → **`envivo.js`** → `cop_validator.js` → **`copreport.js`** → **`cophq.js`** → **`copeu.js`** → **`homolog.js`** → **`icmsfoto.js`** → **`vets.js`** → **`vetsqr.js`** → **`historico.js`** → **`review.js`** → **`opcards.js`** → **`pasos.js`** → **`handoff.js`** → **`ficha.js`** → **`relevo.js`** → **`momentos.js`** → **`diaria.js`** → **`normas.js`** → **`digest.js`** → **`xlsxw.js`** → **`bugreport.js`** (last; registra
`pnRenderBugs`, que `panel.js` referencia con guarda `typeof`, y sus helpers `fbBugs*` viven en
firebase-sync.js). `projects.js` usa `pnState`/`pnSave`/`pnRender` de panel.js, por eso va
justo después; panel.js llama de vuelta con guardas `typeof`. `initializeSystem()` in app.js runs on `DOMContentLoaded` and bootstraps everything.

## Conventions

- All functions use global scope (no ES modules) — intentional for single-file offline compatibility
- Function naming: `tp*`=Test Plan, `inv*`=Inventory, `pn*`=Panel, `pnProject*`/`pnProj*`=Proyectos, `cop*`=CoP validator,
  `fb*`=Firebase sync, `auth*`=operator, `homo*`=Homologación EU, `vets*`=Importar VETS, `review*`=Revisión dirigida, `handoff*`=Avisos de relevo, `bug*`=Reporte de bugs, `note*`=Entity Notes, `chartConfig*`=Chart,
  `undo*`=Undo, `cascade*`=Cascade tooltips, no prefix = COP15/shared
- State stored in localStorage as JSON; TP/Inventory/Panel/CoP render HTML dynamically via JS
- CSS custom properties in `:root`; unified light theme with per-module `--accent-*`
- Destructive actions call `undoPush(module, label)` first; important state changes call
  `auditLog(module, action, entity, details)` so they appear in the change history
- Verify syntax with `node --check js/<file>.js`; run `./build.sh` after changes; verify the bundle's
  largest inline `<script>` with `node --check` too

## Propuestas del laboratorio: descartadas y aceptadas

**No volver a proponer lo descartado** (decisión del laboratorio). Si algo de esta lista vuelve a
parecer necesario, se menciona solo si cambió un hecho concreto, y se dice cuál.

**Descartadas:**
- OCR o lectura de imágenes, en cualquier forma: ampliarlo, mejorarlo o volverlo camino
  principal. Se queda como respaldo, como está. **Excepción pedida por el laboratorio (23-dic-2026):
  la foto de la pantalla del ICMS (3.42.0)**, porque trae con qué comprobarse. El OCR de
  Consumibles sigue igual.
- Publicar `firestore.rules` / "cerrar la base" como mejora propuesta (28-oct-2026). El hecho
  técnico de 2.3.0 sigue siendo cierto; solo no se propone como ronda.
- Indicador de tiempo de ciclo (alta → aprobación, etapa donde se atora) (28-oct-2026).
- Avisos push por evento ("te toca aprobar") con un workflow periódico (28-oct-2026).
- Marcas de borrado para el resto de los módulos (inventario, etc.) como ronda propia
  (28-oct-2026).
- Trazabilidad por prueba: equipos, calibración y cilindros vigentes el día de la prueba
  (28-oct-2026).
- Lista del viernes para pedir o apartar unidades a producción (28-oct-2026).
- Que el plan agende los ensayos extra que una familia con el muestreo abierto necesita para
  decidir, con la estimación de cuántos le faltan (28-oct-2026).
- "¿Nos alcanza la celda?": capacidad real (pruebas/semana históricas) contra la demanda completa
  y la proyección del año siguiente (28-oct-2026).
- Pantalla de revisión de datos antes de una auditoría (huecos y contradicciones de todos los
  módulos con su botón para corregir) (28-oct-2026).
- Cruzar las unidades presentes en el mapa (cajones, estacionamiento) con el plan de la semana
  (28-oct-2026).
- Vista previa del impacto de un cambio de límites antes de publicarlo (28-oct-2026).
- Modo práctica para capacitación con datos de ejemplo aislados de la nube (28-oct-2026).

- Cierre del año calendario como registro congelado y pruebas del cambio de año (10-nov-2026).
- Plan → Recuperación (niveles P1–P10, pronóstico por semana): se QUITÓ en 3.51.0, nadie la usaba (27-dic-2026).
- Versión mínima para sincronizar: detener la subida de un equipo sin actualizar (10-nov-2026).
- Traer el SDK de Firebase (y JsBarcode, html5-qrcode) a `vendor/` (10-nov-2026).

**Pospuesta** ("no me interesa tanto por el momento", 28-oct-2026): un repaso de guía de captura
en toda la plataforma. Lo que sí sigue valiendo es la regla de cada pantalla nueva: dejar claro
qué se pone y dónde.

**Aceptadas y hechas (3.25.0):** registrar una prueba que falla; carta de control de los
vehículos Master; comparar al aprobar contra la historia de la familia.

## Historia técnica por versión

Las secciones siguientes van en **orden cronológico** (la más nueva al final). Hasta v24.4 usan
la numeración anterior (una "versión" por ronda); desde **2.0.0** la de tres números — ver
**Versionado** más abajo. Las etiquetas viejas (`v20.8`, `[v23.1]`…) NO se reescriben: el código
y los commits las citan.

## v15 — Simplify & Sync (current state)

- **Dead-code cleanup**: 39 unused functions removed.
- **Single Lab Overview**: `renderLabOverview(el, opts)` in panel.js is the one source for cross-module
  KPIs + pipeline + weekly plan + alerts; used by both HOY (`dailyDashRender`) and Panel dashboard.
  Module dashboards link to it via "📊 Ver Resumen del Lab".
- **Reports Center**: Panel tab `pn-reports` (`pnRenderReports`/`pnRunReport`) — one hub that dispatches
  to existing exporters (plan JSON, gap CSV, inventory, forecast, shift log, alerts, audit, PDF).
- **Test Recovery Plan**: Plan tab `tp-recovery` (`tpRenderRecovery`, `tpBuildRecoveryPlan`,
  `tpClassifyTier`). Mark weeks unavailable, set per-week capacity/days + a "plan until" date; classify
  pending tests into **editable priority levels (P1..P10)** via **cascade-filtered dropdowns**
  (Familia, Región, Regulación, Modelo, Cilindrada, Body, Manejo — options narrow like COP15 Cascade);
  computes order/ETA/shortfall/deadline-risk and can **materialize** into real weekly plans.
- **Production import**: `tpImportPlanCSV` now **merges** (preserves prior months, adds new ones) and
  months are **dynamic** (`tpState.months` / `tpMonths()`), not a fixed 6-slot array.
- **CoP validator** (`cop_validator.js`): select **Región + Familia**, rows = **VINes** (auto from
  probados + manual) × columns = gases; **live "Familia CONCORDANTE / NO CONCORDANTE"** verdict
  (sequential-sampling `copCalcStats`, needs n≥3); **save** judgments (`copSaveJudgment`), synced.
- **Shared sync**: `FB_SHARED_WORKSPACE='KIA-EMLAB'` (all devices → same Firestore path); `FB_DEVICE_ID`
  `writer` field distinguishes own vs remote live changes; initial **seed push**; hardened `fbPullApply`
  (never overwrite richer local with an emptier remote); **CoP + audit** now synced.
- **Login wall (reactivado en v15.6)**: `authInit()` valida `kia_auth_session` (12 h); sin sesión
  vigente → `authShowLogin()` y `initializeSystem()` se detiene. PIN por operador con SHA-256
  (`pinHash2`, migra `pinHash` legacy), lockout de 60 s tras 5 fallos (`kia_pin_lockout`), auditoría
  (`auditLog('auth', …)`). Bypasses solo en setup inicial. La contraseña de dispositivo (Email/Password)
  la gestiona `firebase-sync.js` (`fbEnsureAuth`/`fbShowAuthPrompt`).
- **Change history surfaced**: topbar **🕘** → Panel `pn-audit`; more `auditLog` coverage (gas/fuel
  readings, production import, CoP save); synced (`audit` collection, merge by id).

## v15.7 — Control SPC + calidad de captura

Mejoras adaptadas del tablero VETS de un laboratorio hermano (comparativa completa en CHANGELOG):

- **Control SPC**: sub-pestaña en la plataforma CoP (`copState.view`, `copBuildSpcHTML`,
  `copSpcRenderCharts`). Carta I-MR por familia×gas sobre `gasResults` finales (aprobador→liberador),
  familia = `copVehicleFamilyKey`. σ = MR̄/1.128; UCL/LCL = ±3σ; Cpk = (Límite−media)/3σ (n≥8);
  reglas Nelson R1/R2/R3 (`copSpcFlags`); alarmas `copSpcScanAlarms()` (n≥4, CO2 excluido) — también
  visibles en Datos → Alertas. Toggles: Zonas σ / Límite / **% del límite**. Charts:
  `window._copSpcIChart` / `_copSpcMrChart`.
- **Captura de liberación** (cop15.js): estado con **% del límite**; `GAS_PLAUSIBLE_BOUNDS` marca
  valores improbables en ámbar (avisa sin bloquear, audita `gas_fuera_de_rango` al guardar);
  **FE informativa** por balance de carbono bajo CO2 (`_libFuelEconomyFromCO2`). PDF con % y FE.
- NO adoptado a propósito: desglose por fase/bolsa (solo valores finales verificados), tema oscuro,
  conteo fijo CoP de 3/familia (nuestro muestreo secuencial es superior).

## v15.8 — Edición retroactiva + visión anual del plan

- **Historial → 📝 Completar**: modal de edición retroactiva para archivados incompletos
  (`histOpenCompleteModal` en cop15.js). Descriptor único `PDF_REQUIRED_FIELDS` (junto a
  `validatePdfCompleteness`) alimenta validador y modal — **añadir un campo obligatorio al PDF =
  añadir una entrada ahí** (path, label, section, refId del input de index.html, num/si/when).
  Faltantes editables; existentes 🔒 (modificar = razón ≥5 chars + firma → `retroSignatures`);
  timeline "Datos completados retroactivamente" + auditoría `retro_edit`. Botón 🕘 =
  `histShowTimelineModal` (control de cambios). El vehículo nunca sale de `archived`.
- **Plan**: tarjeta Presupuesto Anual (`tpRenderAnnualBudgetCard`); propósito por región al
  iniciar prueba (`tpState.startPurposeByRegion`, `tpPurposeForRegion`, UI en Reglas); reglas
  default P4 Legacy/P5 EV (`tpEnsurePriorityRuleDefaults`, maxTiers default 5); badge
  "⏱ última prueba" por familia (`tpLastTestBadge`, `f.lastTestDate/daysSinceTest`) y evidencia
  ordenada DESC.

## v15.9 — HOY tablero de actividades + consumo inteligente

- **HOY** ya no son secciones sueltas: tablero estilo Monday (`dashCollectActivities` →
  `dashRenderBoard`/`dashRenderRow` en app.js; CSS `.dash-*`). Fuentes normalizadas: toma de
  gases (`invReadingStatusToday`), pruebas de HOY del plan (`testDay`/`preconDay`), vehículos
  con stepper **N/8** (`cascadeVehicleStage`/`CASCADE_STAGES`, cop15.js) + ETA
  (`cascadeVehicleETA`, override manual `v.expectedReleaseAt` auditado via
  `dashSetExpectedRelease`), alertas de inventario, consumo, `pnGetActiveAlerts` (sin duplicar
  Inventario/Consumo), aprobaciones y **tareas manuales** `pnState.tasks`
  (`pnTaskAdd/Toggle/Delete`, merge por id `_fbMergeTasks` en fbPullApply, tombstones).
  Refresco: listener `data:saved` (debounce 400 ms) + tick 60 s solo con HOY visible.
- **`kia_soak_timer` ahora persiste `{endTime, totalMs, vehicleId, vin}`** — getNextStep y el
  stepper ignoran soaks ajenos; tarjeta de soak del Panel corregida al esquema real.
- **Consumo aprendido** (inventory.js): `invCalcConsumptionRates` usa SOLO lecturas manuales
  (`!r.auto`), reparto proporcional en días mixtos, y drop 0 con pruebas = consumo cero.
  `invUpdateConsumptionModel()` persiste `invState.consumption` (cache determinista — se
  recomputa, nunca se mergea; hook tras pull en firebase-sync). `invLogTestUsage` descuenta
  el estimado aprendido por gas (fallback `INV_PSI_FALLBACK=50`) y **descuenta gasolina**
  (`INV_FUEL_FALLBACK_L=15`, tanque por regulación más reciente, auditoría `fuel_auto_deduct`).
  `invForecastGasNeeds()` (cacheado) alimenta HOY, la tarjeta ⛽ del dashboard de inventario y
  la fuente 'Consumo' de `pnGetActiveAlerts`.

## v16.0 — Plataforma autoguiada (ayuda total + accesibilidad)

Inflexión de accesibilidad: cualquier persona nueva debe entender cada pantalla y campo sin que
alguien le explique. Cuatro piezas, todas en archivos existentes (sin JS nuevo):

- **`CASCADE_TOOLTIPS`** (registro global, definido en cop15.js) ahora cubre los 7 módulos.
  Cada archivo (testplan.js/inventory.js/panel.js/cop_validator.js) agrega sus claves con
  `Object.assign(CASCADE_TOOLTIPS, {...})` al final del archivo (cargan después de cop15.js).
  `app.js` (HOY) carga ANTES de cop15.js, así que sus claves se registran en tiempo de
  ejecución vía `_dashRegisterHelp()` (guard idempotente) dentro de `dailyDashRender`, no al
  parsear. `cascadeInjectTooltips()` tiene dos modos: (1) el original, busca `label[for=id]` o
  el `<label>` del `.form-group`/contenedor padre de un campo; (2) nuevo, escanea
  `[data-help="clave"]` para títulos de tarjeta/encabezados sin campo asociado. Idempotente
  (borra todos los `.cascade-help-btn` antes de re-inyectar) — se llama al final de cada
  render/switch de pestaña (`tpSwitchTab`, `invSwitchTab`, `pnSwitchTab`, `copRender`,
  `dailyDashRender`, `loadVehicle`, `loadRelease`, y en modales que se inyectan vía innerHTML
  directo como `invShowAddGas`/`invAddEquipment`/`dashTaskModalOpen`).
- **Banners por pestaña** (`HELP_TABS` en app.js + `helpBannerHTML(tabId)`/`helpDismiss(tabId)`):
  franja descartable con "Ver más" (modal `helpShowTab`) y "Entendido ✓"; dismissal persiste
  por dispositivo en `localStorage['kia_help_dismissed']`. Tres mecanismos de inyección según
  la arquitectura de render de cada módulo: tabs cacheadas por `tabCacheSwitch` (tp-*/inv-*/pn-*
  no-Alpine) usan `helpInjectBannerDeferred(moduleId, tab)` (doble `requestAnimationFrame`,
  porque `tabCacheSwitch` puede diferir el render real); los 6 tabs Alpine del Panel
  (`_pnAlpineTabs`) usan un slot estático `#help-banner-slot-<tabId>` poblado desde
  `pnSwitchTab`; COP15 (tabs por classList, no cacheadas) usa slots estáticos
  `#help-banner-slot-cop15-<tab>` poblados en el handler de click de `.tab`. HOY antepone el
  banner directo al string HTML en `dailyDashRender`.
- **Tours por módulo** (`TOURS` en app.js, reemplaza el `_tourSteps` único): `TOURS.global` (el
  tour original de 5 pasos) + `TOURS.today/testplan/inventory/panel/cop/cop15`. `startTour(moduleKey)`
  fija `_tourModule` y persiste por módulo en `kia_tour_done_<module>` (`kia_tour_done` se
  mantiene como alias de `global`). Si el `target` de un paso no existe en el DOM, `_renderTourStep`
  lo salta automáticamente (no rompe). Disparo de primera visita por módulo:
  `_tourMaybeAutoStart(sectionId)` desde `switchPlatform`, solo desktop (`innerWidth>=768`),
  con `setTimeout` 800ms. El botón **?** del topbar abre `helpMenuOpen()` (tour de este módulo /
  tour general / glosario) en vez de lanzar el tour directo.
- **Glosario** (`HELP_GLOSSARY` + `helpShowGlossary()`/`helpFilterGlossary(q)` en app.js): ~22
  términos del laboratorio, modal con buscador simple.

**Regla para nuevo código:** toda pestaña nueva agrega una entrada a `HELP_TABS`; todo campo de
captura no trivial agrega una entrada a `CASCADE_TOOLTIPS` (con `data-help="clave"` en su
título/label si no tiene `<label for>` propio). Ver ejemplos ya escritos en cada módulo.

## v16.4 — Plan Maestro de Mantenimiento y Calibración (COP15-F11)

Integración del formato oficial **COP15-F11 rev. 03** (Excel de mantenimiento preventivo y
calibración) dentro de Consumibles — sin módulo nuevo, reusa `invState`/`invSave`/sync.

- **Estado** (`js/inventory.js`): `invState.assets` (14 equipos padre), `invState.equipment`
  (instrumentos — ya existía, ahora con los campos F11: `f11Id`, `assetId`, `requiresCal`,
  `calType`, `calPlace`, `rangeMax`, `rangeUse`, `maxError`, `comments`, `calHistory[]`),
  `invState.maintActivities` (catálogo de mantenimiento preventivo), `invState.maintLog`
  (historial de ejecución), `invState.f11Seed` (guard de migración). Listas cerradas:
  `INV_CAL_FREQ_DAYS`, `INV_MTTO_FREQ_WEEKS`, `INV_LABS`, `INV_CAL_PLACES`, `INV_CAL_TYPES`.
- **Migración `_invMigrateF11()`**: una sola vez por dispositivo (`f11Seed>=3`), fusiona los
  49 instrumentos del F11 con los 31 ya capturados por `f11Id` → `INV_F11_LEGACY_MAP` → KMM
  ID → serie; solo rellena campos vacíos (lo capturado en la app gana), da de alta los
  faltantes. Idempotente — corre tras cada `invPreloadData()`.
- **`invCalStatus(eq)` es LA definición** del semáforo de calibración (umbral 60 días,
  colores/labels vigente/porvencer/vencido/sinregistro/noaplica) — todo consumidor nuevo
  debe llamarla en vez de leer `nextCalDate` directo. `invCalSummary()` es LA definición del
  resumen (réplica de la hoja Dashboard del F11). `invMaintMatrix(year)`/`invMaintCompliance(year)`
  son LA definición del Plan Maestro de 52 semanas y su cumplimiento — se calculan en cada
  render, nunca se guardan. `invWeekOfYear`/`invMondayOfWeek`: partición simple de semana
  1-52 (no ISO 8601 estricto — el lunes de la semana 1 puede caer en diciembre del año
  anterior; sin impacto salvo la última semana de diciembre / primera de enero).
- **UI**: `Pruebas → Consumibles → 🔧 Equipos` (barra principal, ya no en "⋯ Más") rediseñada
  con semáforo/tiles/filtros/agrupado por equipo padre y botón **"✅ Calibrado"** (2 campos:
  fecha + certificado). Pestaña nueva **🛠️ Mtto**: vencidos/esta semana arriba con
  **"✔ Hecho"** de un toque, Plan Maestro y catálogo plegados (`<details>`) abajo.
- **Cross-módulo**: HOY (`dashCollectActivities`) muestra calibraciones/mantenimientos
  vencidos y de la semana con check de un toque. `pnGetActiveAlerts` — **bug corregido**:
  leía el campo inexistente `eq.nextCalibration` (nunca `eq.nextCalDate`), la alerta de
  calibración vencida nunca se había disparado. Plan → Disponibilidad avisa (no bloquea
  solo) cuando una semana tiene mantenimiento programado de un `asset.blocksTesting`.
- **Sync** (`firebase-sync.js`): `assets`/`maintActivities` mergean por id con `updatedAt`
  (gana el más reciente); `maintLog` es append-only (unión por id); `equipment[].calHistory`
  se une por fecha+certificado — antes una calibración de otro dispositivo no se mergeaba
  con el `equipment` local (solo se detectaban altas nuevas, nunca ediciones).
- **Exportación**: 4 CSV con encabezados exactos del Excel (`invExportF11Equipos/Calibracion/
  Actividades/Historial`) + PDF del Plan Maestro (`invMaintPlanPDF`), todo en el Centro de
  Reportes. **Importación**: desde v24.3 es `invCalImportOpen` (.xlsx/.csv, ver v24.3/v24.4);
  `invImportF11CSV` se retiró.

## v16.5 — Mapa como retícula + menos campos + sin espacio muerto

- **El mapa del cuarto de gases ya NO es un plano SVG editable.** `invRenderZoneMap()`
  (`js/inventory.js`) pinta una retícula responsiva (`.inv-zonemap-grid`): cada zona es una
  tarjeta que crece según su número de slots — sin cajas de tamaño fijo, sin `invState.zoneLayout`
  (se borra una sola vez en `invPreloadData`). El arrastrar-y-soltar de cilindros sigue siendo
  `invInitZoneDrag()`/`invDropCylinder()`/`invUndoLastMove()` — **no se reescribió**, solo se
  reconectó emitiendo botones `.inv-zone-slot` (antes ese motor estaba huérfano). `_invCylColor(gas)`
  sigue siendo la única definición del semáforo de un cilindro (nivel + vencimiento).
- **Formularios cortos con autollenado**: patrón `<details>Más detalles</details>` en Cilindro
  (`invShowAddGas`), Instrumento (`invAddEquipment`), Actividad de mantenimiento
  (`invAddMaintActivity`) y Zona (`invShowZoneModal`) — solo 2-4 campos visibles, el resto sigue
  ahí pero plegado. Helpers de autollenado: `_invNextFreeSlot()`, `_invLastGasTraceSupplier()`,
  `_invLastInstrumentOfAsset(assetId)` + `invEqAutofillFromAsset()`, `_invNextFreeZoneId()`. Los
  `save*` no cambiaron — siguen leyendo por `getElementById`, que sigue existiendo aunque el campo
  esté dentro de un `<details>` cerrado.
- **`--content-max` (styles.css)** centraliza el ancho máximo de contenido (1400px) que antes solo
  tenía `.tp-main`; `.daily-dash` (HOY) ahora también lo respeta — antes no tenía `max-width` y en
  pantallas anchas se estiraba de borde a borde. `.dash-group` (HOY) y `.inv-row-list-2col`
  (listas de una fila por elemento en Consumibles) pasan a 2 columnas en `min-width:1024px` en vez
  de dejar el ancho sobrante vacío.

## v16.6 — Seguimiento de Proyectos (bitácora + timeline + Gantt)

- **Nuevo módulo Proyectos** (`js/panel.js`, pestaña `pn-projects`, Datos → ⋯ Más → 🗂️
  Proyectos): seguimiento general (reparaciones, proyectos de inversión, cualquier iniciativa)
  con pasos/responsables/fechas — **no solo mantenimiento**. `pnState.projects[]` =
  `{id, name, desc, assetId, owner, status, steps[], log[]}`. `steps[]` son las filas capturadas
  (tabla tipo Loop: Paso/Responsable/Estatus/Fecha objetivo/Cumplimiento/Obstáculo); `log[]` son
  notas libres. **La línea de tiempo NUNCA se guarda** — `pnProjectTimeline(p)` la deriva
  mezclando `log[]` con los cambios de estado de los pasos, sorteados desc — mismo patrón que
  `v.timeline`/`g.timeline`. `pnProjectProgress(p)` es LA definición de avance/vencidos/bloqueados
  de un proyecto — todo consumidor nuevo debe llamarla. Sin proyecto seleccionado
  (`window._pnSelectedProject`): retícula de tarjetas (`.pn-proj-grid`, patrón de
  `.inv-zonemap-grid` de v16.5). Con uno seleccionado: 📋 Tabla / 🕒 Línea de tiempo / 📊 Gantt
  (semanal, mismo patrón de colspan que el Plan Maestro de 52 semanas de v16.4). Navegación
  interna vía `_pnProjNav()` (invalida `tabCacheSwitch` + `pnRender()`) — necesario porque
  `pn-projects` usa el render clásico (no está en `_pnAlpineTabs`), y moverse dentro de la MISMA
  pestaña (retícula→detalle, cambiar de vista) no dispara un cambio de pestaña real.
- **Integraciones**: proyecto ligado a un equipo del F11 (`assetId`) → banner "🗂️ Proyecto
  abierto" en Consumibles → Mtto (`invRenderMaint`, guardado con `typeof pnActiveProjectForAsset`).
  Hitos (pasos con fecha objetivo) en Datos → Calendario (`pnProjectMilestones`, sumado en
  `_pnCollectCalendarEvents`). Pasos vencidos/bloqueados de proyectos activos → HOY (categoría
  nueva `proyectos` en `DASH_CATS`/`DASH_CAT_ORDER`, checkbox de un toque → `pnProjectStepDone`) y
  → Alertas (`pnGetActiveAlerts`, fuente `'Proyectos'`) — con el filtro anti-duplicado del punto 8
  de `dashCollectActivities` excluyendo `'Proyectos'` para no repetirlas en HOY.
- **Arreglo de reactividad Alpine (Datos)**: las pestañas de Datos sobre Alpine (Alertas,
  Calendario, Usuarios, Bitácora, Sistema, Auditoría — `_pnAlpineTabs`) leen
  `pnGetActiveAlerts()`/`_pnCollectCalendarEvents()`, funciones planas que tocan el `pnState`
  global fuera de la reactividad de Alpine — sin una prop reactiva de por medio, Alpine nunca
  detectaba que debían reevaluarse (bug preexistente que afectaba a TODAS las fuentes de alerta,
  no solo Proyectos — confirmado con Mantenimiento). `panelAlpineComponent()` ahora tiene
  `_dataVersion` (se lee, sin usarse, dentro de `activeAlerts()`/`calendarEvents()` para que
  Alpine SÍ las trackee); `_bump()` la avanza; `pnSave()` ahora dispara `data:saved` (como ya
  hacen `saveDB()`/`invSave()`) — el listener que llama `_bump()` en `data:saved` ya existía,
  solo faltaba emitirse desde `pnSave()`.
- **Sync** (`firebase-sync.js`): `_fbMergeProjects` mergea proyectos por id (gana `updatedAt`) y,
  dentro de cada proyecto, `steps[]`/`log[]` también por id vía `_fbMergeProjectSubArray` — dos
  técnicos editando pasos distintos del mismo proyecto en dispositivos distintos no se pisan.
- **Exportación**: `pnExportProjectCSV`/`pnExportAllProjectsCSV`, encabezados idénticos al
  tablero de Loop del usuario (`Step,Responsible,Status,Target Date,Completion Date,
  Roadblock/Comments`), en el Centro de Reportes.
- **Arreglo Plan → Familias** (`js/testplan.js`, `tpRenderFamilies`): restos hardcodeados del
  tema oscuro eliminado en v15.5 (`#0f1826`/`#12192b`/`#e2e8f0`/`rgba(255,255,255,0.0x)`)
  pintaban franjas negras dentro de tarjetas blancas — reemplazados por `var(--tp-dark)`/
  `var(--tp-text)`/`var(--tp-border)`; fuentes de 8-9px subidas al mínimo del proyecto (11px).

## v16.8 — Proyectos como Project Manager completo (`js/projects.js`)

El módulo salió de `panel.js` a **su propio archivo** (convención: un módulo = un archivo). Los
puntos de registro se quedaron en `panel.js` (`_pnTabs`, `_pnGetRenderer` —ahora con guarda
`typeof`—, la fila del Centro de Reportes, la rama de `pnGetActiveAlerts`, la llamada en
`_pnCollectCalendarEvents` y `pnState.projects = []` en `pnInit()`).

- **Importador (`pnProjImportOpen`)** — `.xlsx`/`.xls`/`.csv` y pegado TSV. **No hay formato
  obligatorio**, solo se pide una fila de encabezados: `_pnProjDetectHeader` la ubica y
  `_pnProjAutoMap` mapea con los sinónimos de **`PN_IMPORT_FIELDS`** (agregar un sinónimo ahí es
  todo lo que hace falta para que un tablero nuevo se detecte solo). **SheetJS se carga diferido**
  (`_pnProjLoadXLSX`, `PN_XLSX_CDN`) al abrir el importador — nunca en el arranque; sin red, Pegar
  y CSV siguen funcionando. `_pnNormStatus` evalúa **negaciones primero** ("Not started" ≠ started)
  y `_pnNormDate` arma la cadena desde los números (nunca `new Date(y,m,d)`) para no correr la zona
  horaria; `_pnProjDetectDMY` decide dd/mm vs mm/dd **con los datos**. Fusionar empata por título
  de paso, así que reimportar actualiza en vez de duplicar.
- **6 vistas de detalle** (`window._pnProjectView`): `table`, `kanban`, `timeline`, `gantt`,
  `scurve`, `workload` — más `window._pnGridView='portfolio'` a nivel retícula. **Definiciones
  únicas** (todo consumidor nuevo debe llamarlas, no recalcular): `pnProjectProgress`,
  `pnProjectWorkload`, `pnProjectSCurve`, `pnPortfolioRows` (salud RAG), `pnProjectCPM`.
- **`pnProjectCPM(p)`** — pasada adelante/atrás con orden topológico. **No reprograma** las fechas
  capturadas: las usa como ancla y devuelve `{info:{stepId:{es,ef,ls,lf,slack,critical,atRisk,risk}},
  cycle, order}`. Un **ciclo se detecta y se reporta**, nunca cuelga; `_pnProjDescendants` evita
  que se capture uno desde el modal.
- **Campos nuevos del paso**, todos opcionales/retrocompatibles: `isMilestone`, `baselineTarget` +
  `baselineAt`, `startDate`, `durationDays`, `dependsOn[]`. La **línea de tiempo sigue sin
  guardarse**: el evento "fecha recorrida" se DERIVA comparando `baselineTarget` con `targetDate`.
- **Gráfica**: `window._pnProjSCurveChart` + wrapper `#pn-proj-scurve-wrapper` +
  `chartConfigBuildPanel('pn_proj_scurve', …)`. `_pnRenderProjectDetail` **destruye la instancia al
  salir de la vista** — sin eso Chart.js truena con "canvas is already in use" al volver.
- **Puente con HOY (conectar, no fusionar)**: `pnProjectStepAddQuick` y `pnProjectPickerOptions`
  alimentan el selector de proyecto del modal ➕ Actividad (`dashTaskModalOpen`/`dashTaskModalSave`
  en `app.js`); `pnPromoteTaskToProject` mueve una tarea suelta a un proyecto dejando tombstone.
  **`dashCollectActivities` ahora pasa `assignee`** en pasos de proyecto y mantenimientos — sin eso
  el filtro "Solo míos" (`!a.assignee || a.assignee === currentOp`) los dejaba pasar siempre.
  `dashRenderRow` admite `action2` (acción secundaria opcional en la fila).
- **Sync**: sin cambios — `_fbMergeProjectSubArray` mergea `steps[]`/`log[]` por id quedándose con
  el objeto ganador completo, así que los campos nuevos (incluido `dependsOn`) viajan solos.
  Verificado con un merge A/B real.

## v17.13 — Reporte de bugs con captura (`js/bugreport.js`)

Botón 🐞 flotante (`bugFabInit()`, llamado desde `initializeSystem()`) visible en toda la
plataforma. `bugCaptureStart()` carga **html2canvas diferido** (`_bugLoadHtml2Canvas`, copia literal
del patrón `_pnProjLoadXLSX`) y rasteriza SOLO el viewport; `bugModalOpen(dataUrl)` pide el
comentario y ofrece Enviar / **Descartar** (descartar no persiste nada en ningún lado).

- **La captura NUNCA se guarda si no se envía**: vive en `_bugPendingShot` mientras el modal está
  abierto y se anula al cerrarlo.
- **`bugBuildIssueBody(report, shotUrls)` es una función PURA** (sin DOM) — se puede probar en Node
  y es LA definición del cuerpo markdown del issue.
- **Las capturas van a la rama `bug-shots`, nunca a `main`** (`BUG_GH_BRANCH`), vía Contents API;
  `_bugEnsureBranch` la crea desde el HEAD de la rama por defecto la primera vez y tolera el 422
  de carrera entre dispositivos. Un fallo al subir la imagen NO cancela el issue.
- **Cola offline** `kia_bug_queue` (cap `BUG_QUEUE_MAX`=3). `_bugQueueSave` sacrifica las capturas
  más viejas antes de rendirse ante un `QuotaExceededError` — el texto del técnico es lo que no se
  puede perder. Reintentos: evento `online`, arranque (a los 6 s, tras `bugLoadSettings`) y botón
  manual. `bugTrySendAll` se auto-excluye con `_bugSending` para no duplicar issues.
- **Respaldo en Firestore**: helpers `fbBugs*` en `firebase-sync.js`, junto a los de Archivos y con
  su mismo esqueleto de fragmentos (`stations/KIA-EMLAB/bugreports/{id}` + `chunks/`). **Las reglas
  ya cubren cualquier subcolección de `stations/` — no hay `firestore.rules` que tocar.**
- **Los `fbBugs*` tienen DOS caminos, como `fbPush`/`fbPull`**: el SDK, y la **API REST** cuando
  el transporte del SDK está roto (el topbar lo muestra como "REST Sync"). Los primitivos REST
  (`_fbBugsRestSend/Url/DocToObj`) reusan `_fbIdTokenPromise`/`fbToFirestoreValue`. `fbBugsUpdateMeta`
  manda `updateMask.fieldPaths` en REST: sin él PATCH reemplaza el documento entero y marcar un
  issue como resuelto borraría el comentario y la captura.
- **NO basta con mirar `fbSync._useREST` para elegir camino**: ese flag se enciende recién cuando
  la prueba de conexión hace **timeout (12 s)**, así que en los primeros segundos el SDK puede
  estar roto y el flag seguir en `false`. **`_fbBugsSdkOrRest(sdkCall, onSdkOk, restCall)` es LA
  forma de llamar a Firestore en este módulo**: usa REST directo si el flag ya está puesto, y ante
  CUALQUIER fallo del SDK (rechazo, throw síncrono, o no devolver promesa) reintenta por REST en
  vez de rendirse. Sin eso, guardar el token justo al abrir la app fallaba definitivamente aunque
  el dispositivo cayera a modo REST un instante después. Todas las operaciones escriben por id con
  `set`/PATCH, así que reintentar es idempotente.
- **`fbBugsEnsureReady()`** es la condición de "listo" de este módulo (NO `fbFilesEnsureReady`, que
  exige el SDK y por eso deja fuera el modo REST).
- **Cada llamada al SDK va envuelta en `try/catch`**, no solo `.catch()`: el SDK a veces lanza
  `INTERNAL ASSERTION FAILED` de forma SÍNCRONA durante una reconexión, y ese throw se propagaba
  hasta `tabCacheSwitch` borrando la pestaña entera.
- **Token/repo compartidos** en `stations/KIA-EMLAB/settings/bugreports` (`fbBugsGetSettings`/
  `fbBugsSaveSettings`), con cache local `kia_bug_settings` para arrancar offline. El token **nunca**
  se escribe en la auditoría ni se muestra completo (`bugMaskToken`).
- **`window._bugRecentErrors`** (`app.js`, cap 20, solo RAM) lo llenan los listeners `error` y
  `unhandledrejection`; se adjuntan al issue. No se persiste ni se envía nada por su cuenta.
- La pestaña `pn-bugs` se registra en `panel.js` con guarda `typeof` (patrón de Proyectos v16.8);
  `pnRenderBugs` y los `pnBugs*` viven en bugreport.js.

## v17.14 — Homologación Europa (`js/homolog.js`)

Para vehículos **EUROPE**, los coeficientes de dinamómetro (f0/f1/f2/TM) y el CO₂ declarado vienen
del **ICMS de HMG**. Se importan como catálogo y se capturan **en el Alta**, no al preacondicionar.

- **`homoIsEurope(region)` es LA definición** de "este vehículo necesita ficha" (acepta EUROPE y
  EUROPA). El bloque del Alta (`#homo-alta-box`, en index.html) se muestra/oculta desde
  `homoAltaSync()`, llamada al final de **`renderCascadeTree()`** (cop15.js) — ahí es donde se
  entera de la región elegida.
- **La ficha se guarda en el VEHÍCULO** (`vehicle.homolog`), nunca en la configuración: es la
  evidencia de con qué coeficientes se corrió *ese* vehículo. `homoVehicleData(v)` es LA definición
  de leerla; se audita al registrar (`homologacion_capturada`).
- **`homoState.links`** (configCode → MC code) es lo que hace que del segundo vehículo de la misma
  config en adelante el Alta se autollene solo. Se escribe en `homoAltaPick` y al registrar.
- **El importador fusiona por MC code / Work Order**, así que las dos descargas del ICMS
  (coeficientes y CO₂) se pueden subir por separado y la segunda completa la primera —
  `homoImportApply` solo pisa campos que traen valor. Reimportar actualiza, no duplica.
  SheetJS se carga diferido reusando `_pnProjLoadXLSX` de projects.js (por eso homolog.js va
  después). Agregar un sinónimo a `HOMO_IMPORT_FIELDS` basta para reconocer un encabezado nuevo.
- **CO₂ NO entra al muestreo secuencial del CoP**: no tiene límite regulatorio fijo, su referencia
  es el valor declarado de cada vehículo. `homoCo2Deviation` y **`homoCo2Assess` son LA definición**
  del veredicto (promedio de desviaciones % vs `homoState.co2TolerancePct`). `cop_validator.js` solo
  pinta (`_copBuildCo2HTML`) — la lógica vive en homolog.js.
- **Sync**: `fbSyncModules.homolog`; el merge en `fbPullApply` empata filas por MC code / Work Order
  y se queda con la más reciente (`at`), y une los `links` de ambos lados.
- Alcance actual: **solo CO₂ combinado**. Las fases y el consumo se importan y guardan pero aún no
  se comparan.

## v18.0 — Planificador semanal (`js/testplan.js`, pestaña `tp-weekly`)

El generador llenaba la capacidad con **toda** la cola de arrastre antes de mirar el déficit fresco,
así que con capacidad 4 y cola de 20+ el paso de déficit **nunca corría**. Ahora la cola tiene techo.

- **`tpSelectWeeklyItems` sigue siendo LA definición** de la selección semanal, ahora en 4 pasos:
  obligatorias → **cola acotada por cuota** (`carryoverMaxPct`, piso de 1 con capacidad ≥ 2) →
  déficit fresco (que ya **siempre** corre) → relleno con cola si sobran huecos. `opts` nuevos y
  retrocompatibles: `exclude[]`, `dryRun`, `ignoreFilters`. Sigue siendo **pura respecto a
  `tpState`**, que es lo que permite llamarla en cada tecla para la vista previa.
- **`tpPlannerCfg()` es LA forma de leer la configuración del planificador**, nunca
  `tpState.plannerCfg.x` directo: `_fbPullSeed` (`firebase-sync.js`) hace `tpState = remoteData` y
  solo rellena una lista fija, así que un pull desde código viejo dejaría `plannerCfg` en
  `undefined` y la migración de arranque ya no vuelve a correr. El accesor reaplica defaults en cada
  lectura; `plannerCfg` y `autoPlanLastRun` se sumaron a la lista de preservación de `:1217`.
- **La caducidad de la cola es DERIVADA** (`tpBacklogEligible()` → `{eligible, expired, filtered}`):
  no guarda estado, sobrevive al sync, se autocorrige al cambiarla y **no toca `deficit`** — por eso
  `tpCoverageSummary()` no cambia. Caducar o descartar no es haber probado.
- **`tpPassesWeekFilter(cfg)`** reusa `_tpRuleMatchField`/`tpRuleFieldOptions` **sin modificarlos**:
  `plannerCfg.filters` tiene a propósito la forma de una regla de prioridad (vacío y `'*'` = comodín).
  Cero código de matching nuevo. Aplica al déficit fresco **y** a la cola; las obligatorias quedan
  exentas y se reportan en `outOfFilter`.
- **`tpAgingBoost` se acota a la caducidad**: si no, una config caducada que alguien fija conserva
  el empuje completo y le gana a todo. Sus sliders (`perWeek`/`max`) por fin existen — antes
  `tpState.agingBoost` se sincronizaba pero no tenía UI en ninguna pantalla.
- **UI**: `tpBuildPriorityKnobsHTML(opts)` es el builder único de las perillas de ranking, montado
  en `tp-weekly` **y** en `tp-rules` (`opts.onInput` decide qué se repinta). Las reglas de ratio se
  quedan solo en Reglas porque cambian `required`/`deficit` de todo el sistema.
  `tpRenderPlannerPreview()` escribe **solo** `#tp-planner-preview` (nunca `tpRender()`), se protege
  con `if (!host) return` porque el debounce puede caer tras cambiar de pestaña, y termina en
  `cascadeInjectTooltipsDeferred()`. El primer pintado va con doble RAF (tpRenderWeekly ya corre
  dentro del RAF de `tabCacheSwitch`). Patrón de sliders: `oninput` → mutar + `tpInvalidateCache()` +
  `_tpDebouncedPreview()`; `onchange` → `tpSave()`.
- **`tpAssignSchedule(items, workDays, {shuffle:false})`** para la vista previa (si no, los días
  bailan en cada tecla). **Nunca** llamarla sobre una semana ya publicada: baraja.
  `tpAssignSlotForItem(plan, item)` es lo que usa `tpAddToWeek` para ocupar el primer par libre.
- **El auto-plan ya NO acepta solo** (aceptar es lo que estampa `carryover` en `weekHistory`, y
  corría al cargar la página en cada dispositivo). Deja una propuesta con distintivo; su guard es
  `tpState.autoPlanLastRun` (sincronizado) y el dedupe mira cualquier plan de esa semana.
- **Deuda conocida**: `tpGenerateMonthly`, `tpRunSimulation` y `tpBuildRecoveryPlan` son copias
  cercanas del mismo lazo greedy y **no** conocen la cuota ni los filtros. La pantalla lo advierte.

## v18.1 — Almacenamiento local (`pnStorageScan`, `storageHousekeeping`)

El presupuesto es del **navegador** (~5 MB por origen) y lo comparte toda la app. **Firebase no lo
amplía**: la nube es la copia compartida, pero cada dispositivo trabaja primero contra su
localStorage. Confundir ambas cosas fue la duda del usuario cuando se llenó.

- **`pnStorageScan()` (panel.js) es LA definición** del uso de almacenamiento — todo consumidor
  nuevo debe llamarla en vez de recorrer `localStorage` por su cuenta. Antes había DOS lazos ad-hoc
  (panel y Centro de Reportes) que conocían 9 claves y metían el resto en un bucket ciego **"Otros"**;
  cuando el laboratorio se quedó sin espacio, "Otros" era el **90%** del uso y ninguna Herramienta de
  Limpieza lo tocaba.
- **`PN_STORAGE_REGISTRY` clasifica cada clave** en `core` (dato del laboratorio — nunca se ofrece
  para borrar), `cache` (se regenera solo; `pnReclaimSpace()` lo purga sin preguntar) y `review`
  (pesado y puede traer trabajo sin enviar — `pnStorageDeleteKey()`, uno por uno). **Toda clave
  nueva de localStorage agrega su entrada aquí**; sin ella cae en `review` y se lista con su nombre
  crudo.
- **Nunca guardar copias completas de `db`/`tpState`/`invState` en una lista.** Ese fue el bug:
  `kia_merge_history` guardaba 20 fusiones **cada una con un snapshot completo** (~500 KB → hasta
  10 MB) cuando `fbMergeUndo` solo lee el del último. `_fbMergeTrimHistory` conserva
  `FB_MERGE_SNAPSHOT_KEEP` (=1) y marca el resto `snapshotPurged`.
- **`storageHousekeeping()` (app.js) corre al inicio de `initializeSystem()`**, antes que nada: un
  localStorage lleno hace que todo lo de abajo falle en silencio. Purga snapshots de fusión
  ilegibles, borradores `kia_cop15_draft_*` caducados (la caducidad de 24 h de `v7RestoreDraft` solo
  se aplicaba **al abrir ese vehículo**, así que el borrador de un archivado no moría nunca) y
  `kia_fb_prerestore_snapshot` vencido (7 días; ahora sella `savedAt`).
- **Un `saveDB()` que devuelve `false` NO es cosmético.** `approveAndArchive`/`v7BatchRelease` lo
  ignoraban y seguían con `tpSave()`/`invSave()`, que escriben **claves distintas** y sí cabían: el
  plan quedaba marcado como cumplido y el gas descontado con el vehículo sin archivar. Todo código
  que escriba en varios módulos debe (1) llamar `_releasePreflightStorage(label[, bytes])` antes de
  mutar y (2) abortar la cascada si `saveDB()` devuelve `false`.

## v18.2 — Devolución al liberador + unidades de captura (`gasConvert`, `returnToReleaser`)

- **`gasConvert(v, from, to)` (app.js) es LA definición** de la conversión entre unidades de gas
  (base g/km; `g/mi` = 1/1.609344). Ante una unidad desconocida devuelve el valor **sin tocar**.
  `gasCaptureUnit(gas)` es LA forma de saber en qué unidad se teclea un gas.
- **`gas.captureUnit` es SOLO presentación.** El valor se guarda siempre en `gas.unit` (la del
  límite). `_libCollectGasValues` convierte en la frontera de lectura y `_libRenderGasEntry` en la
  de escritura — por eso comparación, PDF, SPC y CoP no cambiaron. **Todo código nuevo que lea un
  input de gas debe pasar por `_libCollectGasValues`**, nunca leer `input.value` directo. Un perfil
  sin `captureUnit` se comporta igual que antes de v18.2.
- **`_libNormalizeVal` usa cifras significativas (9), no decimales fijos.** Redondear a 3 decimales
  guardaba NOx `0.0013` como `0.001` y hacía que `0.0013` y `0.0014` se dieran por coincidentes en
  el doble ciego. No volver a redondear a decimales fijos: los gases viven en 1e-3 g/km.
- **No forzar mayúsculas en `gas.field`.** Los valores de cada vehículo están indexados por esa
  clave exacta (`NOx`), así que normalizarla a `NOX` deja huérfano el histórico.
- **`showModal` soporta `body` (HTML) + `buttons` (lista propia)** además de `message`/`confirmText`.
  El editor de Regulaciones ya llamaba con esa forma y salía **vacío** — el modal era inusable.
  Los llamadores cierran con `document.getElementById('globalModal').style.display='none'`; el
  overlay lleva ese id y se completa el cierre tras el `onclick`.
- **`returnToReleaser()`** (cop15.js) devuelve `pending-approval` → `ready-release`, borra
  `gasResults.liberador` y `signatures.releaser`, exige motivo ≥5 chars, y escribe
  `returnHistory[]` (permanente) + `pendingReturn` (aviso, se borra al reenviar). **El motivo no
  debe contener los valores del aprobador** — la UI lo advierte, porque dictarlos anula el doble
  ciego.

## v18.5 — Permisos de usuario (`_pnEnsureAdminExists`, `_authNormalizeRole`)

- **`AUTH_ROLE_PERMS` (auth.js) es LA definición de permisos** y los roles son fijos (no hay
  permisos sueltos por persona). *(Desde 2.1.0 las competencias ya NO otorgan permisos y los
  roles son otros — ver la sección 2.1.0.)*
- **Nunca comparar `op.role` contra el mapa directo.** `_authNormalizeRole(role)` es LA forma de
  empatar un rol (ignora mayúsculas, acentos y espacios) y `authRoleHas(role, perm)` la de
  preguntar sin sesión de por medio. El lookup literal dejaba a `'SUPERVISOR'` o `' Supervisor'`
  con **cero permisos en silencio**.
- **El laboratorio nunca debe quedar sin alguien con `users.manage`.** `_pnEnsureAdminExists()`
  (final de `pnInit`, que corre **antes** de `authInit`) lo garantiza: era un candado circular —
  todos nacen `Técnico`, pero cambiar un rol exige `users.manage`, así que nadie podía otorgar el
  permiso para otorgar permisos (issues #100/#103/#105). Es idempotente.
- **`authState.currentUser.role` es una COPIA** tomada al iniciar sesión. Todo código que cambie un
  rol debe llamar **`authRefreshCurrentRole()`** (lo hace `pnOpUpdate`), o el cambio no aplica hasta
  recargar. Y `can()` en el componente Alpine lee `_dataVersion` para que los `:disabled` se
  reevalúen.
- **El candado va en la capa de datos, no solo en la vista.** `pnOpAdd/Update/SetActive/Delete/
  UpdateProfile/SetSkill` llevan su propio `authRequire`; ocultar el botón es UX, no seguridad.
- **Nunca meter objetos de Alpine en `pnState`.** `_syncAndSave` hacía `pnState.operators =
  this.operators`, metiendo el Proxy reactivo: a partir de ahí las reasignaciones dejaban de
  disparar repintado (**sin lanzar errores**) y `pnSave` serializaba los hashes de PIN a través del
  proxy. Los `pnOp*` mutan `pnState` directamente; lo que venga de Alpine se desenvuelve primero.
- **La identidad de un operador es su `id`.** El merge de sync clava por id (antes `id|nombre`, y
  `'Jorge Nuñez'` vs `'Jorge Núñez'` sobrevivían duplicados mientras la sesión tomaba el primero);
  `_pnDedupeOperators()` repara los duplicados al arrancar, conservando PIN y competencias.

## v19.0 — CoP: tablero de conformidad (`js/cop_validator.js`)

El módulo pasó de calculadora de una familia a tablero con 4 vistas
(`copState.view`: `overview` | `validator` | `spc` | `dossier`; arranca en `overview`).

- **`copInScope(cfgOrVehicle)` es LA definición del alcance CoP** y todo filtra por ahí.
  `COP_SCOPE_DEFAULT` = EURO-5 / EURO-6E / PRE-EURO 7 en EUROPE y MIDDLE EAST (45 de las 173
  configuraciones). Esto **tapa un agujero real**: `COP_PI_LIMITS` tiene los límites Euro 6
  escritos a fuego y nunca consulta `getRegulationProfile()`; fuera del alcance eso juzgaba mal
  65 configuraciones (EURO-2/EURO-4 demasiado estricto; **SULEV 30 en g/km contra datos en
  g/mi**, que puede aprobar lo que falla). Dentro del alcance las tres normas comparten los
  mismos valores, así que no cambia ningún veredicto. **`copLimitsForFamily()` lo verifica en
  cada render** — si mañana entra una norma nueva al alcance, avisa en vez de juzgar mal en
  silencio. Lo que queda fuera **se declara** (`copOutOfScopeSummary()`), nunca se oculta.
- **El SPC NO se acota al alcance a propósito**: es control de proceso, no conformidad.
  `copSpcScanAlarms()` barre TODO (el Panel depende de esas alarmas) y marca cada una con
  `inScope`; `copSpcFamilies(opts)` sí filtra salvo `opts.allScopes`.
- **`copPortfolioRows()` es LA definición** del estado CoP de todas las familias — todo
  consumidor nuevo la llama en vez de recalcular. Une plan (`copFamilies`) + probado
  (`copSpcFamilies`), y **compone** `copCalcStats`/`copSpcStats`/`copSpcFlags`/`tpBuildFamilies`
  sin agregar matemática. **Memoizada obligatoriamente** (`_copRev`, `copInvalidateCache()`):
  `pnGetActiveAlerts` corre en cada render del Panel.
- **`copFamilyRisk(row)` es LA definición del semáforo y es PURA** (recibe la fila; testeable sin
  DOM). Es un **aviso interno anticipado, nunca un veredicto regulatorio**, y la UI lo dice con
  esas palabras. Con `n < 3` devuelve `sin-datos`, **jamás verde**. Margen delgado con veredicto
  PASS es ámbar, no rojo.
- **Mesa de trabajo por familia**: `copState.families[key]`. `copState.vehicles` sigue siendo un
  **alias vivo** del array de la familia abierta. **REGLA: nunca escribir `copState.vehicles = …`
  directo — siempre `_copSetVehicles(arr)`**, que es el único punto de reasignación y sella
  `updatedAt`. Al abrir una familia sin mesa guardada hay que **arrancar en limpio** o hereda los
  VINes de la anterior.
- **`copSyncVinsFromTests(key)` fusiona, no reemplaza**: filas manuales intactas y **una celda con
  valor NO se sobrescribe jamás** — se marca `staleAuto` y se ofrece `copAcceptLabValues(id)`.
- **Los juicios CONGELAN** límites, A(n)/B(n), estadística por contaminante, operador y
  `appVersion`: sin eso un registro deja de ser reproducible cuando cambia un perfil, y por tanto
  deja de ser evidencia. `_copTrimSaved()` **compacta en vez de borrar** (patrón `snapshotPurged`
  de v18.1) y nunca toca el juicio vigente de una familia.
- **`copFamilyHistory(key)` / `copVerdictAt(key, iso)` DERIVAN**, no guardan (patrón
  `pnProjectTimeline`). Un mes sin juicio se pinta **gris, nunca verde por omisión**.
- **Sync**: la rama `cop` de `fbPullApply` tomaba `remoteData` entero — `view`/`region`/
  `familyKey`/`vehicles`/`spc`/`present` son **estado de UI por dispositivo** y ahora gana el
  local (antes la pantalla saltaba porque otro técnico tocó la suya). `_fbMergeCopFamilies`
  fusiona por clave (gana `updatedAt`) uniendo VINes, y **renumera siempre** las filas.
- **CSS**: 82 clases `.cop-*` (antes CERO — era 100% `style=""` en línea). Modo presentación con
  alcance a **`body.cop-present`**: nunca subir la escala global. Migración de estilos en línea
  deliberadamente parcial — código nuevo con clases, lo viejo se convierte oportunísticamente.
- **`copFamilyPDF()`** separa **procedimiento** (R154/R83) de **norma de emisiones** (son dos
  cosas distintas) y sale marcado **PRELIMINAR** si no hay juicio guardado.
- **Ojo**: `undoPush('cop', …)` es un **no-op** — `undoPush` (app.js) solo conoce
  `cop15`/`testplan`/`inventory`. No llamarlo desde el CoP creyendo que hace algo.

## v19.1 — Familias de interpolación del WVTA (`js/homolog.js`)

`homoState.ipFamilies` = `[{id, code, members:[{variant,version}], tml, tmh, co2Low, co2High,
wvta, wvtaDate, type, commercialName, updatedAt}]`.

- **REGLA QUE NO SE ROMPE: f0/f1/f2 vienen del ICMS (`homoState.catalog`), NUNCA del WVTA.**
  El certificado sí los trae, pero solo los de los vehículos extremos **VL y VH** que acotan la
  familia — no los del vehículo que se va a ensayar, que salen de interpolar entre ambos, que es
  justo lo que el ICMS entrega ya resuelto por MC code. Por eso `ipFamilies` **no tiene campos
  f0/f1/f2** y no se le deben agregar. Del WVTA salen: identidad de la familia, miembros,
  TML/TMH y el rango de CO₂ VL–VH.
- **`homoIpFamilyForVehicle(v)` es LA definición** de la resolución: sello explícito
  (`vehicle.homolog.ipFamilyId`) → variante + versión → las del catálogo ICMS por MC code →
  variante sola **solo si no es ambigua** → `null`. **La variante sola NO basta**: en un
  certificado real `B5P22` está en dos familias según su versión. Ante ambigüedad devuelve
  `null`, no adivina. Solo resuelve para región Europa (`homoIsEurope`).
- **`homoIpParseWVTA(text)` es PURA** (sin DOM, testeable en Node) y lee el texto pegado del PDF.
  Dos rarezas del formato ya resueltas: los códigos se **parten entre renglones**
  (`IP-0401789-` / `3KP`, lo repara `_homoWvtaJoinSplitCodes`) y el encabezado de columnas del
  bloque 3.1 **no siempre se llama igual** (`Interpolation family` en una página, `Version(s)` en
  la siguiente), así que se toma como encabezado cualquier renglón con códigos IP que no sea el
  `IP Family` del bloque 0.2.3.1.
- **`homoIpMassCheck`/`homoIpCo2Check`/`homoIpScanOutliers`**: rango del WVTA contra valor del
  ICMS. Un vehículo fuera de rango es un problema de **evidencia**, no de emisiones — entra como
  motivo de atención en el Panorama y **no toca el veredicto**.
- **La clave de agrupación del CoP NO cambia**: sigue siendo `copVehicleFamilyKey`, que es la
  identidad de las series SPC y de todos los juicios guardados. `row.ipFamilies` es informativo.
  Si alguna vez se agrupa por IP, debe ir **encima** con prefijo `IP:`, nunca reemplazándola.
- **Sync**: `_mergedHomo` en `fbPullApply` se arma **desde cero**, así que toda clave nueva de
  `homoState` debe listarse ahí o se pierde en cada pull. `ipFamilies` mergea por código
  (gana `updatedAt`).
- **UI**: tras cambiar familias hay que llamar `_homoIpRepaint()`
  (`tabCacheInvalidate('pn','pn-homolog')` + `pnRender()`) — las pestañas del Panel están
  cacheadas y `pnRender()` solo no repinta la pestaña actual (patrón `_pnProjNav`, v16.8).

## v20.0 — Planificador semanal: overhaul (`js/testplan.js`, `js/app.js`)

El módulo pasó de un formulario de 223 líneas de `innerHTML` a un tablero por día. Dos
definiciones nuevas son la columna vertebral (mismo patrón que `copPortfolioRows`/`copFamilyRisk`
de v19):

- **`tpWeekBoardRows(opts)` es LA definición del estado de la semana** — plan + soak resuelto +
  vehículos de COP15 + `testedList` + riesgo. **Memoizada obligatoriamente** (`_tpBoardCache`,
  `tpBoardInvalidate()`, encadenada a `tpInvalidateCache()`): la lee HOY en cada render. Todo
  consumidor nuevo la llama en vez de rebuscar en `tpState.weeklyPlans`. Ya migrados:
  `dashCollectActivities` (app.js), `pnGetActiveAlerts`, `renderLabOverview`, `_pnReportWeeklyPlan`
  y el resumen de turno (panel.js) — todos leían `weeklyPlans[length-1]`, el último plan **creado**,
  que puede ser el de la semana que entra.
- **`tpWeekItemRisk(row, ctx)` es LA definición del semáforo de UNA prueba y es PURA** (recibe la
  fila; testeable en Node). Sin día asignado devuelve `atencion`, **jamás verde**. Es un aviso
  interno anticipado, no un juicio, y la UI lo dice con esas palabras.

### Modelo de días — reposo real, no un supuesto

- **`tpSoakHoursFor(cfg)` es LA definición de cuánto reposa una config** (familia → norma →
  laboratorio) y devuelve la procedencia, como `ruleInfo._matchType`. Vive en `tpState.soak`,
  **NO en `DEFAULT_REGULATION_PROFILES`**: esos perfiles son evidencia de emisiones (los congela
  cada juicio CoP) y el soak es ocupación de celda — mezclarlos invitaría a editar un perfil
  regulatorio para arreglar un calendario.
- `tpSlotsForSoak(horas, workDays)` reemplaza al motor que exigía días **consecutivos**
  (`dayOrder[i+1]`) asumiendo 12 h, cuando el default real de la app es **24 h**. Desfase =
  `Math.max(1, ceil(h/24))`. Lo que se derrama a la semana siguiente sale con `spillsNextWeek` y
  **se declara**, no se pierde. **`tpBuildTestSlots` queda como shim** sobre el soak default, así
  que Mes/Simulador/Recuperación heredan el modelo nuevo gratis y **con 24 h la salida es idéntica
  a la de v19**.
- **NO hay opción de "prohibir que repose el fin de semana"**: la semana se modela como un arreglo
  dom→sáb, así que un día intermedio de fin de semana exigiría preacondicionar antes del sábado y
  probar después del domingo — los dos extremos del arreglo. Es imposible por construcción. Una
  perilla que nunca puede hacer nada es peor que no tenerla.

### Ciclo de vida del plan

- **`tpPlanId(plan)` es la identidad; `weekNum` era un ÍNDICE DE ARRAY.** Tras un splice el
  histórico dejaba de corresponder. `tpMigrateWeekHistoryIds()` migra una sola vez (guarda en
  `tpState._migr.weekIds`, **preservado en `_fbPullSeed`** junto con `soak`), **deduplica** el daño
  de los dobles-aceptar y conserva como `orphan` lo que ya no tiene plan vivo — **no se tira**.
- `tpAcceptWeeklyPlan` es **idempotente**. `tpSyncWeekHistoryFor(planId)` re-sincroniza la foto
  archivada desde el plan vivo (antes se congelaba en `completed:false` para siempre). **Todo
  mutador del plan pasa por `_tpTouchPlan(weekIdx)`** — un helper único es lo que evita que se
  olvide uno.
- `tpUnacceptWeeklyPlan` / `tpDeleteWeeklyPlan` con `undoPush('testplan', …)` + `auditLog` +
  `authRequire('plan.manage')`. Borrar **se niega** sobre una semana aceptada.
- **`undoPush('tp', …)` es un no-op** — `undoPush` (app.js) solo conoce `cop15`/`testplan`/
  `inventory`. Siempre `'testplan'`. (La misma trampa que CLAUDE.md registra del CoP.)
- El merge de `weeklyPlans` en `firebase-sync.js` empataba por **`w.week`, campo que ningún
  generador escribe**: todos los planes colapsaban en un bucket. Ahora `tpPlanId`, con los items
  empatados por `desc + testDay` y `completed:true` ganando.

### La palomita manual

- `tpToggleWeeklyItem` escribe en `testedList` con `source:'plan-manual'`, `verified:false`,
  `planId` e `itemIdx`. **`verified` es OPT-OUT: su ausencia significa verificada** — así las ~500
  filas existentes no necesitan migración y un pull desde código viejo no las degrada.
- **Despalomear empata por `planId + itemIdx`, NUNCA por `desc`**: dos semanas comparten
  descripción.
- `tpAutoFeedFromRelease` **asciende** la declarada (la retira al llegar la liberación real): era
  un marcador de posición, no una segunda prueba.
- **`tpCoverageSummary()` sigue siendo LA definición** y solo se le AGREGARON `totalVerified`,
  `totalDeclared`, `okVerified`, `pctVerified`. `pct` y `deficit` **siguen contando las
  declaradas** —si no bajaran el déficit, la config volvería la semana siguiente y la palomita
  sería inútil— pero el número solo-verificadas va **al lado, siempre visible**.
- `tpGetAnalysis` devuelve además `testedVerified`/`testedDeclared`, y **su clave de cache incluye
  `_lastSave`**: quitar y agregar una prueba el mismo día la dejaba idéntica.

### Mover y sustituir

- **`tpMoveItemToDay(weekIdx, itemIdx, day, opts)`** — no existía NINGUNA función que cambiara el
  día de una prueba. Deriva el preacondicionamiento legal con `tpSlotsForSoak` y, si no hay
  ninguno, **rechaza con el motivo escrito**. Sobrecupo se consiente y queda **marcado**
  (`item.overCapacity`).
- **`plannedTestDay` es una SOMBRA**: se estampa una vez y jamás se reescribe. **"Movida" se
  DERIVA** (`tpItemMoved`), sin bandera que mantener sincronizada. `moves[]` es append-only, tope
  10. `soakHours`/`soakSource` se **congelan** al mover: si cambia la tabla, un plan publicado no
  debe empezar a mentir.
- **`tpSubstituteCandidatesFor(item)` / `tpSwapItemConfig`** son la dirección que faltaba ("el
  vehículo no llegó, ¿qué corro en su lugar?"). Reusan las MISMAS `_tpCoreFields`/`_tpFlexFields`
  que la liberación, así que las dos direcciones no se pueden desincronizar. **Sustituir NO marca
  como hecha** (`tpSubstituteItem`, que sí acredita, sigue siendo lo de la cascada de liberación —
  son dos cosas distintas y se quedan separadas).

### Enfoque de la semana

- **`tpSetFocus(key)` SUBE `weights.region` y redistribuye.** `tpState.weights.region` puede quedar
  legítimamente en **0** (la migración de arranque lo pone así) y con region=0 los 10 sliders de
  prioridad por región **no hacen absolutamente nada**: un chip que solo tocara `regionPriority`
  sería decorativo. Cuando el peso está en 0, la pantalla **lo dice**.
- `tpCurrentFocus()` **deriva** qué chip está activo; no hay bandera guardada. `⚙️ A medida` pasa
  `opts.openRegions` a `tpBuildPriorityKnobsHTML`, que ya lo aceptaba desde v18 sin que nadie se lo
  pasara.

### `gridDragInit` — un solo motor de arrastre + teclado (app.js)

Generaliza `invInitZoneDrag` (v16.5) con su alternativa de teclado (v17.8); `invInitZoneDrag` queda
como envoltura y `_invDrag`/`_invKbdMove` se mudaron a `_gridDrag`/`_gridKbd`.

- **El origen tiene que ser un `<button>`**: Enter/Espacio disparan un `click` con `detail === 0`
  (un clic real siempre trae `detail ≥ 1`). Ése es el truco que distingue teclado de tap. La
  tarjeta del tablero no puede serlo (contiene botones): el origen es el asa `.tp-week-grip`.
- **Origen y destino pueden ANIDAR** (el asa vive dentro de la columna) → `stopPropagation()` en
  `onPointerDown` y en el handler de teclado, o el mismo gesto se procesa dos veces y se cancela
  solo.
- La clase de selección viaja **con la selección** (`_gridKbd.cls`): listarlas en `gridKbdCancel`
  dejaba la marca pegada.
- `itemSelector` puede ser una LISTA separada por comas → pasar `refocusSelector` para el foco
  post-movimiento (`.a, .b[attr]` sólo filtra el último).
- Listeners de movimiento en `document` (si no, el arrastre se corta al salir del elemento);
  `touchmove` con `{passive:false}` (único modo en que `preventDefault` frena el scroll).

### Blindaje de `tpState` (v20, etapa 0)

**`_tpEnsureState()` corre al parsear testplan.js y repara `weights`, `rules`, `planData` y demás.**
`let tpState = safeParse(...) || {defaults}` hacía que los defaults **solo aplicaran en un
dispositivo virgen**: un pull de sync sin esos campos reventaba `tpPriorityScore` →
`tpGetAnalysis` → `tpCoverageSummary` → `tpUpdateBadges` → **`switchPlatform`**, o sea la
plataforma entera. Reproducido y corregido.

### Deuda conocida (heredada de v18.0)

`tpGenerateMonthly`, `tpRunSimulation` y `tpBuildRecoveryPlan` son copias cercanas del mismo lazo
greedy y **no** conocen la cuota ni los filtros. En Recuperación, `effCap` ya no ignora `slots`
(agendaba el doble), pero el lazo sigue duplicado.

## v20.1 — Mi semana: repetir, agregar y vincular (`js/testplan.js`)

- **Dos vehículos IDÉNTICOS en la misma semana estaban bloqueados en CUATRO sitios**: el Set
  `used` de `tpSelectWeeklyItems`, el `.includes()` de `tpAddManualPick`, el filtro del
  desplegable de `tpAddToWeek`, y —el peor— `tpWeekBoardRows`, que apuntaba las dos filas al
  MISMO vehículo. **Regla:** el generador AUTOMÁTICO sigue sin repetir por su cuenta (gasta
  capacidad que el déficit necesita); lo que se pide a mano SÍ se repite. `take()` recibe
  `allowRepeat` y sólo las obligatorias lo pasan.
- **`tpAddItemToWeekDay(weekIdx, desc, day, opts)` es LA definición de agregar una prueba al
  plan** desde el tablero — no filtra duplicados a propósito. `tpDuplicateItem` es el atajo
  ("⧉ Otra unidad igual"). Todo consumidor nuevo llama a `tpAddItemToWeekDay`, no empuja a
  `plan.items` directo (se perdería el soak congelado, el par legal y la auditoría).
- **`tpWeekBoardRows` REPARTE los vehículos** (`_usados`): cada vehículo acredita a lo sumo
  una fila. Las repetidas se numeran `dupIdx`/`dupTotal`.
- **`row.vehicle` sigue significando "vivo, en curso"** (de eso dependen el semáforo y la
  ETA); **`row.vehicleAny` es el vehículo RESUELTO**, archivado incluido. Con dos pruebas
  idénticas la segunda suele quedar cubierta por uno ya liberado y sin `vehicleAny` la
  tarjeta se veía vacía. Código nuevo que quiera "¿tiene vehículo?" usa `vehicleAny`.
- **`tpLinkableVehiclesFor` / `tpLinkVehicleToItem` / `tpUnlinkVehicleFromItem`** — el
  respaldo manual de `tpAutoFeedFromRelease`, que sólo acredita con `configCode` EXACTO y
  alta desde el plan. **Vincular es lo contrario de declarar**: si la fila venía declarada a
  mano se asciende y su placeholder se retira; si la configuración difiere se registra como
  SUSTITUCIÓN con diffs, nunca como si se hubiera corrido lo planeado. `item.linkedVehicleId`
  manda sobre la resolución automática. Desvincular NO borra la evidencia de `testedList`.
- **`TP_SUBST_SCOPES` (familia | norma | region) es LA definición de los alcances de
  sustitución.** Fuera de `familia` las diferencias se listan sobre `_tpCoreFields` TAMBIÉN
  (lo que cambia puede ser el motor), las candidatas que rompen el núcleo se marcan
  `breaksCore` y van al final, y **el nivel se GRABA en `substitution.scope`**: una
  sustitución "misma región" no es lo mismo que una equivalente.
- **El chip "↪ movida" NO se pinta en la tarjeta.** Que el plan se reacomode es normal, no una
  excepción que señalar a diario. El dato vive en `moves[]`, la auditoría, el menú ⋯ y el
  `title` del asa. No volver a agregarlo a `marcas`.

## v20.2 — CO₂ en el CoP: verificación estadística de familia (`js/cop_validator.js`)

El CO₂ pasó de un % de tolerancia inventado por la app a la prueba real de la norma. El Excel de
referencia (con el extracto oficial adjunto) corre DOS fórmulas en paralelo — se implementaron
las dos, no una:

- **`copCo2CalcStats(rows, fcf, evc)` es LA definición del veredicto de CO₂**, y devuelve AMBAS
  pruebas: `appendixI` (Reg. (UE) 2017/1151 Anexo XXI Ap.I §4, "A menos varianza" — `Xtests <
  A−VAR` / `Xtests > A−((n−3)/13)·VAR`, PRINCIPAL: es la que describe la conclusión) y `r154`
  (UN R154 §3.3.1, Tabla A2/3 con t por tamaño de muestra — CONFIRMACIÓN). Los campos de nivel
  superior (`decision`, `passBound`, `failBound`) son un alias de `appendixI` para que el resto
  de la pantalla (gauge, congelado del juicio) no necesite saber que hay dos pruebas. **Si las
  dos no coinciden, la conclusión lo declara en rojo — nunca se elige una en silencio.**
- **Verificado byte-exacto contra los valores CACHEADOS del Excel de referencia** (media,
  varianza, límites, decisión) — no es una aproximación de la fórmula, reproduce sus números
  dígito por dígito. `COP_CO2_TABLE` (n=3..16) es la Tabla A2/3 transcrita del extracto oficial;
  a n=16 las dos pruebas colapsan su banda exactamente al mismo punto (por diseño de la norma,
  no coincidencia) — por eso comparten tope de muestra.
- **`COP_CO2_A = 1,01` es fijo por la norma, NO configurable** — a diferencia del % de tolerancia
  que reemplaza (v17.14-v20.1, retirado). Lo que SÍ es de la familia y SÍ se configura son
  **FCF (Family Correction Factor) y Evolution Factor** (`copFamilyState(key).co2Fcf/.co2Evc`,
  `copCo2Factors()`/`copSetCo2Factors()`), editables directo en CoP → Validador — no en una
  pantalla de settings separada, a propósito: es donde se ve el efecto al instante.
  `x_i = (CO2_medido × EvC × FCF) / CO2_declarado`.
- **`_copBuildCo2HTML()` NO vive en `copBuildStatsHTML()`** — está un nivel arriba, en
  `copBuildValidatorHTML()`. `copSetCo2Factors()` llama a `copRender()` completo, NUNCA
  `copRenderStats()` (que solo repinta `#cop-stats-section`) — ese fue el bug real que apareció
  al construir esto: guardar el ajuste actualizaba el estado pero la tarjeta seguía mostrando el
  veredicto viejo, porque el repintado parcial no llegaba hasta ahí.
- **El juicio guardado (`copSaveJudgment`) congela `co2` con las DOS pruebas** (`appendixI` +
  `r154`, más `fcf`/`evc`/`mean`/`s`/`var`/`n` de cuando se decidió) — mismo principio que ya
  aplicaba a los gases: un registro debe ser reproducible aunque después cambie un ajuste. El
  PDF de expediente usa el congelado si hay juicio guardado, o lo calcula en vivo (PRELIMINAR)
  si no — mismo patrón que el resto del documento.
- **Se retiró `homoCo2Assess`/`homoState.co2TolerancePct`/`homoSaveTolerance`** (homolog.js) por
  quedar superados — sin usos que quedaran huérfanos, se confirmó con grep antes de borrar.
  **`homoCo2Deviation` SÍ se conserva**: la sigue usando la columna de desviación % por vehículo
  en la tabla, que es informativa y no decide el veredicto. La clave `co2TolerancePct` se quitó
  también de `_mergedHomo` en `fbPullApply` (se arma desde cero, así que basta con no listarla).

## v20.3 — Modal sin scroll y gráficas SPC en blanco

- **`.custom-modal-box` (styles.css) no tenía `overflow`**, solo `max-height:80vh` — cualquier
  `showModal({body:…})` con contenido largo (p. ej. **Mi semana → 🔄 Sustituir** con varias
  candidatas) se recortaba en silencio sin scroll. Ahora la caja es `flex column` con título y
  botones fijos y **`.custom-modal-message` es la única región que hace scroll** (`flex:1;
  overflow-y:auto`). Código nuevo que use `showModal` con `body` largo no necesita nada extra.
- **`copSpcRenderCharts()` (cop_validator.js) llamaba a `new Chart()` síncrono**, en el mismo
  tick en que `copRender()` acaba de pasar la pestaña de oculta a visible — Chart.js medía el
  canvas antes del reflow y lo creaba a 0×0 (cartas I-MR/MR en blanco). `copRender()` ahora la
  llama con `setTimeout(fn, 30)`, el mismo patrón que ya usa `pnProjSCurveRender` (projects.js,
  con el comentario "canvas is already in use" — ahí es el mismo problema de timing). **Toda
  gráfica nueva que se cree justo tras un cambio de pestaña/vista debe usar este patrón**, no
  `new Chart()` directo tras el `innerHTML`.

## v20.4 — Catálogo de configuraciones actualizado a producción

- **`CSV_CONFIGURATIONS` (`js/app.js`) se reemplazó con el CSV de producción más reciente**:
  173 → 248 configuraciones (10 descontinuadas, 85 nuevas, familia nueva **CL4MH**). Mismo
  formato/orden de columnas de siempre (`codigo_config_text,Modelo,MODEL YEAR (VIN),
  TRANSMISSION,ENVIRONMENT PACKAGE,EMISSION REGULATION,DRIVE TYPE,ENGINE CAPACITY,TIRE ASSY,
  REGION,BODY TYPE,ENGINE PACKAGE`) — el CSV de producción trae además `codigo_config` (id
  interno) y columnas de volumen mensual (`count_hist`, `Aug-26`…`Total_Calc`) que **no** son
  parte del catálogo y se descartan al hornear; esas mismas columnas de volumen sí alimentan el
  importador de producción del Plan (`tpImportPlanCSV`), pero eso el laboratorio lo sube desde
  la propia app, no se hornea.
- **Por qué se hornea en vez de usar el importador de la app (`kia_config_csv_raw`)**: ese
  importador guarda el CSV en `localStorage` de un solo dispositivo y **no está en la lista de
  sync de `firebase-sync.js`** — un catálogo importado ahí se ve en el equipo donde se subió y
  en ningún otro. Un catálogo nuevo que deba verse igual en todos los dispositivos va horneado
  en `CSV_CONFIGURATIONS` (vía código + `./build.sh`), no por el importador.

## v20.5 — Panorama: ocultar familias y Gantt de progreso semanal

- **`copState.ovHidden`** = `{familyKey: true}`, estado de UI POR DISPOSITIVO (se agregó a la
  misma lista de exclusión de `fbPullApply` que `view`/`region`/`ovFilter`/`spc` — v19.0: "gana
  el local"). `copHideFamily`/`copShowFamily`/`copShowAllFamilies` son los únicos mutadores.
  **Ocultar es declutter de la lectura, NUNCA del tracking**: `copPortfolioRows()` (KPIs,
  `pnGetActiveAlerts`, SPC) sigue viendo TODAS las familias — el filtro por `ovHidden` vive
  solo dentro de `copBuildOverviewHTML()`, al construir `visible`/`hidden` a partir de `shown`.
- **`_copFamCardHTML` pasó de `<button>` a `<div onclick=...>`** porque ahora lleva un
  `<button>` real anidado (🙈 ocultar, con `event.stopPropagation()`) — un `<button>` no puede
  contener otro. El teclado lo sigue manejando igual: `a11yClickables()` (ya se llama al final
  de `copRender()`) le pone `role="button"`/`tabindex` y el listener global de Enter/Espacio de
  app.js hace el resto. Patrón ya usado en otras filas clicables de la app (`event.
  stopPropagation()` en un botón anidado) — no es nuevo, solo su primer uso en una tarjeta CoP.
- **`tpFamilyWeeklyProgress(familyKey)`** (testplan.js) es LA definición de "qué semanas del
  plan tocan a esta familia": recorre `tpState.weeklyPlans` (vivo — las semanas aceptadas se
  quedan ahí, nunca se mudan a `weekHistory` solamente), resuelve cada item a su config vía
  `tpState.planData` (mismo patrón que `tpWeekBoardRows`, porque un item de un plan viejo solo
  trae `desc` + un puñado de campos) y agrupa por `tpFamilyKeyForCfg`. Devuelve `done`
  (completed, separado en `verified`/`declared`) y `planned` (sin completar todavía) por
  semana — **no reconcilia esto con `planTested`/cobertura** (que cuenta TODO `testedList`,
  incluida evidencia fuera de cualquier plan semanal): es a propósito una lente más angosta,
  "según lo que pasó por Mi semana".
- **`_copFamilyGanttHTML(rows)`** (cop_validator.js) consume lo anterior para las familias
  `visible` (no ocultas) del Panorama: eje de semanas COMPARTIDO entre todas las filas (unión
  de fechas con actividad, tope 12 columnas, se queda con las más recientes/próximas), y la
  columna final "En el Plan" suma sobre el arreglo COMPLETO de `tpFamilyWeeklyProgress` (sin el
  tope de 12), no solo lo visible, para que el total/pendiente no se lea mal cuando hay más de
  12 semanas de historia. No guarda nada — se recalcula en cada render de `copBuildOverviewHTML`.

## v20.8 — La carrocería es familia, y el candado de vinculación

- **`tpFamilyKeyForCfg` tiene 8 segmentos, no 7** — `body` entró a la identidad:
  `mod|eng|tx|my|reg|ep|engpkg|body`. Una 5DR y una WGN **no se prueban juntas**, así que
  son familias distintas con contador, tarjeta y veredicto propios. `tpBuildFamilies` ya
  no duplica la fórmula: llama a `tpFamilyKeyForCfg`. `copVehicleFamilyKey` (que replica
  la clave desde los headers crudos de `v.config`) suma `BODY TYPE` — **las dos definiciones
  tienen que cambiar juntas o las series SPC dejan de empatar con el plan.**
- **`_tpMigrateFamilyKeysBody()` (testplan.js) remapea lo guardado con clave vieja**
  (`familyOverrides`, `soak.byFamily`) duplicándolo a cada carrocería que esa familia
  agrupaba en el catálogo. Solo actúa sobre claves de 7 segmentos, así que es idempotente
  y **corre en `_tpEnsureState()` Y al principio de `tpBuildFamilies()`**: un pull de sync
  desde un dispositivo sin actualizar puede reintroducir claves viejas en cualquier momento.
- **Los juicios CoP guardados NUNCA se reescriben** — son evidencia congelada. Se empatan
  por prefijo con **`_copJudgmentMatchesFamily(j, key)`** (el juicio de la familia combinada
  cubría ambas carrocerías, así que sale en la historia de las dos). Todo consumidor nuevo
  de `copState.saved` debe usarla en vez de `j.familyKey === key`. Ya migrados:
  `copPortfolioRows`, `copFamilyHistory`, `copVerdictAt`.
- Las **mesas de trabajo** (`copState.families`) solo se adoptan a la clave nueva si la
  familia tenía UNA sola carrocería; con varias se quedan con la clave vieja, inofensivas —
  los VINes capturados son de una carrocería concreta y repartirlos sería inventar.
  `ovHidden` sí se duplica a todas: ocultar era una intención sobre el grupo entero.
- **`_copFamilyEmissionReg` lee `parts[4]`** (índice desde el inicio), así que sobrevivió al
  cambio. Cualquier parseo nuevo de la clave debe indexar desde el inicio, nunca desde el final.

### 🔒 Un vehículo acredita UNA prueba

- **`_tpVehicleLinksElsewhere(excludeItem)` es LA definición de "qué vehículos ya están
  vinculados"** y barre **TODOS** los `tpState.weeklyPlans`, no solo la semana abierta —
  ese era el bug: el mismo VIN se vinculaba otra vez en otra semana sin ningún aviso.
  La usan `tpLinkableVehiclesFor` (para no ofrecerlo), `tpLinkVehicleToItem` (para
  rechazarlo, diciendo en qué semana está) y `tpWeekBoardRows` (para reservarlo).
- **Un archivado solo respalda una fila YA completada** (`tpWeekBoardRows`): un liberado es
  una prueba que ocurrió, y si esta fila fuera esa prueba estaría marcada
  (`tpAutoMarkWeeklyCompletion` la marca al liberar). Prestárselo a una fila pendiente
  pintaba el mismo VIN "liberado" en dos semanas con una sola prueba real.
- Los vínculos explícitos se **reservan antes** de resolver ninguna fila: si no, una fila
  auto-resuelta que se procesa primero le gana el vehículo a una vinculada a mano.
- El candado impide el **descuido**, no el caso legítimo: dos pruebas que de verdad
  necesitan el mismo VIN se logran desvinculando la anterior primero.

## v20.9 — El REQ es de la familia, por lotes de producción

- **`tpFamilyRequired(vol)` (testplan.js) es LA definición del REQ de una familia** y todo
  consumidor nuevo debe llamarla en vez de sumar el REQ de las configuraciones. Regla:
  `TP_COP_LOT_TESTS` (3) ensayos por cada `TP_COP_LOT_UNITS` (5 000) unidades, con el
  escalón corrido `TP_COP_LOT_ROLLOVER` (2 500) hacia atrás — **no es `ceil(vol/5000)`**:
  el segundo lote entra al SUPERAR 7 501, no al pasar 5 000. `≤7 500 → 3 · 7 501–12 500 → 6`.
  Volumen 0 → 0 (misma regla que `tpCalcRequired`).
- **`tpCalcRequired` (por configuración) NO fue reemplazada** — son dos preguntas distintas
  y deben seguir separadas: cuántos ensayos exige la norma (familia, `f.totalRequired`) y
  qué variante conviene correr (configuración, `configs[].required`, lo que lee el
  planificador semanal vía `tpGetAnalysis`). La suma por variante se conserva en
  `f.configRequiredSum` — si algún consumidor viejo la necesitaba, está ahí.
- **`f.activeVol`** es el volumen que cuenta para el REQ: excluye las configuraciones
  `paused`, igual que ya hacía el REQ por configuración. Toda regla nueva de volumen a
  nivel familia debe usarlo, no `totalVol + totalHist` (que incluye pausadas).
- `f.coverage` se acota a 1: con el REQ de familia es normal correr de más.
- **`tpCoverageSummary()` sigue siendo otra cosa y NO cambió**: mide configuraciones
  vigentes con su REQ *por configuración* cumplido. No intentar reconciliar los dos números
  — miden unidades distintas a propósito.

## v20.10 — Una semana, un plan (el Gantt contaba doble)

- **`tpState.weeklyPlans` puede tener VARIOS planes de la misma `weekDate`** — cada
  "Generar" empuja uno nuevo, así que lo normal es el aceptado + N propuestas viejas.
  Todo consumidor que agregue por semana debe resolver el **plan vigente** primero:
  el/los `accepted`, y si no hay ninguno, la propuesta con `created` más reciente.
  `tpFamilyWeeklyProgress` ya lo hace y devuelve `proposal:true` cuando la semana no
  tiene plan aceptado. Antes devolvía **una fila por plan**, así que el Gantt pintaba
  la última (`byWeek[weekDate]` se sobrescribe) pero sumaba todas en el total.
- **`tpDeleteWeeklyPlan` ya está expuesta** (🗑 por propuesta en `tpBuildWeekIndexHTML`).
  Existía desde v20 sin ninguna UI que la llamara. Los planes aceptados no llevan botón:
  la función ya redirigía a desaceptar primero, y esa validación se respeta en la vista.
- Las filas de `tpBuildWeekIndexHTML` pasaron de `<button>` a `<div onclick>` porque
  llevan un `<button>` anidado — mismo patrón (y misma razón) que `_copFamCardHTML` en
  v20.5, con `a11yClickables(el)` al final de `tpRenderWeekly` para el teclado.

## v21.0 — El motor único de captura de lecturas (`js/inventory.js`)

- **`invAddReading(gasId, psi, opts)` e `invAddFuelReading(tankId, level, opts)` son LA
  definición de registrar una lectura.** Validan, deduplican por fecha, atribuyen operador
  (`by`), guardan, auditan, **reentrenan el modelo de consumo** y publican a la nube.
  **Nunca volver a empujar a `readings[]` directo** — había CUATRO caminos de gas y DOS de
  combustible haciéndolo, con tres políticas de deduplicación distintas y solo uno de los
  cuatro reentrenando el modelo. `opts`: `{date, by, source, silent, skipSave}`; devuelve
  `{ok, reading, replaced, warning}` o `{ok:false, reason}`.
- **Un cilindro/tanque tiene A LO MÁS una lectura HUMANA por fecha.** `invFindReadingOn`
  ignora a propósito las `auto:true` (puede haber varias por día, una por prueba corrida) y
  `_invDropAutoReadingsOn` las retira cuando llega la medición real: el manómetro manda
  sobre la estimación.
- **La auto-deducción por prueba (`invLogTestUsage`) NO pasa por el motor, y así debe
  quedarse**: sus filas llevan `auto:true`, que es lo que hace que `invCalcConsumptionRates`
  las excluya (`!r.auto`) y no envenene el aprendizaje con caídas sintéticas.
- **`invReadingWarning` / `invFuelReadingWarning` son PURAS** (sin DOM, testeables en Node) y
  **avisan sin bloquear**, igual que `GAS_PLAUSIBLE_BOUNDS` en la liberación. La nominal sale
  del **máximo histórico**, nunca de `readings[0]`: un cilindro estrenado a media carga hacía
  ver imposible toda recarga legítima (es el mismo defecto que `invGasLevel` sigue teniendo al
  medir el % contra la primera lectura — ahí no se corrigió).
- `invAddReading` **ordena `readings[]` por fecha** tras insertar: el orden cronológico es un
  supuesto de `invGasLevel`, del EWMA y de las gráficas, y la captura retrofechada lo rompería.

### La ronda (`invStartReadingRound`)

- **Nunca había corrido**: filtraba `status === 'active'`, estado que la app no escribe (los
  reales son `Stock|In use|Empty|Spare`), y guardaba un esquema **sin campo `date`** que
  habría reventado `invCalcConsumptionRates` (`a.date.localeCompare`), el nivel, HOY y las
  gráficas. Si se toca este código, **el filtro correcto es `status !== 'Empty'`** (el mismo
  que la pestaña Captura) y **se escribe por el motor**, nunca a mano.
- **`invRoundItems()` es LA definición de los puntos del recorrido**: gases ordenados por
  zona con `localeCompare(..., {numeric:true})` (para que A10 vaya después de A02) y el
  combustible al final. El orden en pantalla es el orden de la caminata.
- El avance vive en `kia_inv_round` (registrado en `PN_STORAGE_REGISTRY` como **`core`**: es
  trabajo del turno sin guardar). `_invRoundCancel` **conserva** la llave para poder retomar;
  solo `invRoundFinish` la limpia.
- La ronda escribe con `skipSave:true` y guarda **una sola vez** al final.

### Fase 2 — captura desde donde estés

- La fila `act-gasread` de HOY (`app.js:dashCollectActivities`) lanza la ronda directo; la
  retícula queda como `action2`. La app abre en HOY, así que es un toque hasta capturar.
- La retícula tiene **fecha de lote** (`#inv-capture-date`): retrofechar es el caso normal de
  quien pasa lo anotado en papel.
- **`invReadingStatusToday` busca la lectura de hoy en TODA la serie**, no solo en la última
  — con captura retrofechada la última puede ser de otro día y el contador se quedaba corto.
- Las superficies de captura salieron del **tema oscuro de v15.5** (`#0f172a`/`#1e293b`) a los
  tokens y a las utilidades `u-*`. No volver a propagar hex oscuros en este módulo.

## v21.1 — Nivel absoluto, un solo umbral, y la gasolina en la nube

- **`invGasLevel(g)` es LA definición del nivel y es ABSOLUTA**: el % va contra la presión
  nominal (`g.initialPsi` si está declarada, si no el **máximo histórico**), no contra
  `readings[0]`. Antes el % dependía de en qué estado se tomó la PRIMERA lectura: un
  cilindro al 13% real se reportaba al 63% y en verde. Devuelve
  `{pct, psi, nominal, status:'sinlecturas'|'critico'|'bajo'|'ok', text, color, bg}` —
  `color` es texto/relleno y `bg` el tinte; **no concatenar alfa a mano** (`color + '20'`
  reventaba en cuanto los colores pasaron a ser tokens).
- **`invGasIsLow(g)` es LA definición de "¿está bajo?"** y `INV_LEVEL_CRITICAL_PCT` /
  `INV_LEVEL_LOW_PCT` los únicos umbrales. Había **cinco criterios en conflicto** (15/30 en
  invGasLevel, 25/50 en `_invCylColor`, <20 en el dashboard, <10 en alertas proactivas, <15
  en HOY) más **PSI absolutos** (200/500) en `pnGetActiveAlerts` y en las alertas de app.js.
  Todo consumidor nuevo llama a estas dos, nunca compara PSI por su cuenta.
  **`reorderPSI`/`criticalPSI` ya no se usan en ningún lado** — nunca se escribieron.
- **`invGasBurnRate(g)` es LA definición del ritmo de consumo de UN cilindro** (diario,
  semanal, días a nivel bajo), calculada de sus lecturas **humanas** y descartando los tramos
  donde la presión sube (una recarga no es consumo negativo). Reemplaza a `weeklyPsi`/
  `dailyPsi`/`reposDays`/`limitPsi`, que venían en la semilla y **nunca se recalculaban**.
  No confundir con `invCalcConsumptionRates`, que es el consumo por TIPO DE PRUEBA.
- `initialPsi` por fin se escribe (campo opcional en el alta). Sin él nada se rompe: la
  nominal cae al máximo histórico.

### ⛽ El combustible en `firebase-sync.js`

- **`fuelTanks` no aparecía NI UNA VEZ en ese archivo.** Los tanques ahora entran a
  `_fbAnalyzeMerge` (`newFuelTanks` / `fuelUpdates`), al merge, a `hasWork` y al
  **`_fbPullLocalScore`** — sin lo último, un dispositivo cuyo único dato nuevo eran lecturas
  de gasolina puntuaba 0 y `_fbPullSeed` lo reemplazaba entero.
- **`_fbPullSeed` preserva subcampos locales de inventario** (`fuelTanks`, `assets`,
  `maintActivities`, `maintLog`, `consumption`, `f11Seed`) que un remoto de código viejo no
  trae — mismo patrón que ya tenía `testplan`. Toda clave nueva de `invState` debe listarse
  ahí o se pierde en cada pull.
- **`_fbMergeReadings(locales, remotas)` une series sin perder lecturas.** El conflicto de un
  cilindro hacía `invState.gases[idx] = c.remote`, tirando lo capturado en este dispositivo.
  Regla: una fecha aparece una sola vez, gana la **humana** sobre la `auto:true`, y entre dos
  humanas gana la **local**. El nivel autoritativo del tanque se recalcula de la última
  lectura de la serie ya unida.
- La `regulation` del tanque es un **selector** (`_invRegulationSelectHTML`), no texto libre:
  es la llave con la que `invLogTestUsage` decide de qué tanque descontar. Conserva como
  opción el valor heredado para no perder de vista uno que no empate con ningún perfil.

## v22.0 — Aire: densidad de la interfaz y tokens que por fin mandan

- **`uiPref(k[, v])` (app.js) es LA definición de las preferencias de interfaz** —
  `kia_ui_prefs` = `{density, onlyMine, searchScope, cards}`. Toda preferencia nueva de UI va
  ahí, NO en una clave propia. Reaplica defaults en **cada lectura** (patrón `tpPlannerCfg`,
  v18.0). **No se sincroniza a propósito** (criterio de `copState.ovHidden`, v20.5): el gusto
  de un técnico no le cambia la pantalla a otro.
- **`densityGet/Apply/Set` (app.js) + `data-density` en `<html>`**, tres modos
  (`compacto` | `comodo` | `amplio`), mismo patrón que `data-theme`. Se aplica **al parsear
  app.js**, no en `DOMContentLoaded`: esperar al bootstrap dejaba un parpadeo visible.
- **REGLA QUE NO SE ROMPE: un modo de densidad SOLO redeclara tokens, nunca reglas.** Nada de
  `calc()` ni multiplicadores — cada valor es un peldaño real de la rejilla de 4px, escrito a
  mano. Si una pantalla necesita una regla propia para caber en compacto, el problema es la
  pantalla, no la densidad.
- **`--fs-2xs` (12px) es el piso ABSOLUTO** y significa metadato verdadero. **`--fs-xs` es 13px
  y ése es su valor DEFINITIVO, no un parche** (v22.6): al categorizar sus 785 usos, 308 son
  metadato legítimo por la convención de la app (chico + color apagado = secundario), así que
  bajarlo a 12px empeoraría la lectura sin arreglar nada. La nota previa de "volver a 12px"
  partía de una premisa falsa.
- **La etiqueta de un control NUNCA va a `--fs-xs`.** Un `<button>` a tamaño de metadato es un
  defecto: v22.6 promovió 141 botones y 67 títulos en negrita a `--fs-sm`. Quedan ~269 usos sin
  clasificar que piden juicio caso por caso.
- **`.btn`/`.tp-btn` llevan `overflow: hidden`** (para el ripple), así que un botón que no cabe
  **recorta su etiqueta en silencio** — no se ve que falta espacio. Si una etiqueta crece, la
  corrección va en el LAYOUT (padding y `flex-wrap` en la fila), nunca bajando la tipografía.
- **`--lh-base` es la palanca barata**: `line-height` se hereda, así que subirlo da altura de
  caja a los ~900 sitios que fijan `font-size` en línea sin tocar ninguno.
- **PROHIBIDO px crudo en `padding`/`margin`/`gap`/`border-radius`**, en `styles.css` **y en el
  HTML que arma el JS** (v22.7 migró 2,256 sitios): usar la escala (`--space-*`, `--radius-*`).
  Quedan 71 excepciones en CSS y 196 en JS, todas deliberadas (valores negativos, dinámicos o
  fuera de tabla). **Si el espaciado de una pantalla se escribe en px, esa pantalla no responde
  a la densidad.**
- **Los colores de ESTADO no se migran a ciegas.** `#f59e0b`/`#ef4444`/`#10b981`… siguen crudos
  (~920 hexes) a propósito: su token correcto depende del ROL (`--warn-text` sobre fondo claro
  vs `--warn-fill` como relleno con texto blanco), y eso no se deduce de la propiedad. Los
  neutros (grises) sí están migrados.
- **Antes de cambiar un `color:` hay que mirar su fondo.** `color:#e2e8f0` aparece 47 veces y
  parece texto invisible sobre blanco, pero **siempre** viene con `background:#1e293b`/`#0f172a`:
  son modales de superficie oscura, auto-consistentes. Tocar solo el texto da oscuro sobre
  oscuro. El codemod de v22.7 salta cualquier `color:` cuyo mismo `style` pinte fondo oscuro.
- **Un `::before` CUENTA como ítem flex.** `.tp-card-title` tenía `justify-content:
  space-between` y los módulos le agregan una barrita de acento con `::before`: con un solo hijo
  real el título quedaba huérfano pegado a la derecha. La regla ahora es `flex-start` +
  `margin-left:auto` en un segundo hijo.
- **El chrome de navegación NO escala con la densidad.** `.platform-bar`, `.platform-tab`,
  `.topbar`, `.tbm-*`, `.bottom-nav` quedaron fuera del codemod a propósito: la barra mide
  ~1900px expandida y engordar su `padding: 14px 28px` trae de vuelta el envolvimiento a
  segunda fila que v17.9 corrigió. Verificar con `.platform-bar` a 50px de alto.
- **`pnRenderSystemHealth` NO pinta la pestaña `pn-system`.** Está registrada en
  `_pnGetRenderer`, pero `pn-system` vive en `_pnAlpineTabs` y la plantilla Alpine de
  `index.html` gana; esa función solo la llama una acción de limpieza. Todo contenido nuevo de
  una pestaña Alpine va a su plantilla en `index.html` y se puebla desde `pnSwitchTab`, como
  el slot del banner de ayuda y ahora `pnDensityRenderChoices()`.
- `var(--radius)` y `var(--shadow)` (sin sufijo) se **usaban sin estar declaradas** desde hacía
  meses — `.card` y `.tab-panel` con esquinas cuadradas. Ahora son alias de `--radius-lg` /
  `--shadow-md`. No volver a introducir un token sin declararlo: el CSS falla en silencio.

### v22.1 — Objetivos táctiles y color de fila

- **`.u-hit` es LA técnica para crecer un objetivo táctil sin crecer su caja**: la caja se queda
  del tamaño que se ve y un `::after` absoluto extiende el ÁREA, que se estira a `--target-min`
  solo bajo `@media (pointer: coarse)` (el escritorio conserva su densidad, la tablet gana el
  objetivo). **Va sobre un `<label>` u otro elemento normal, NUNCA sobre el `<input>`**: los
  pseudo-elementos no aplican a elementos reemplazados, así que `input.u-hit::after` es CSS
  muerto. Envolver el input en `<label>` además hace que toda el área alterne la casilla.
- **`*-tint` es un cuarto nivel de color, más claro que `*-bg`.** Regla: `*-bg` es el fondo del
  CHIP, `*-tint` el de la FILA que lo contiene. Una fila resaltada y un chip encima no pueden
  compartir token o el chip se queda sin contraste contra su propia fila.
- **`--dash-col-min` es un token de densidad** (380/440/520px), consumido por
  `.dash-group-rows`. Toda retícula nueva de tarjetas debe usarlo en vez de un `minmax()` fijo:
  con un mínimo fijo, subir la tipografía empeora el envolvimiento en vez de mejorarlo.
- **Campos de captura a `--fs-base` (16px) como mínimo**: por debajo de 16px iOS hace zoom
  automático al enfocar y no vuelve solo.
- **Al verificar en navegador**, dos trampas ya pagadas: el overlay del tour tapa la página y
  bloquea los clics — suprimirlo exige `kia_tour_done` **a secas** para el tour general (es un
  alias que NO sigue el patrón `kia_tour_done_<módulo>`); y `scrollIntoView` es animado por
  `scroll-behavior: smooth`, así que hay que esperar antes de medir o se lee la posición vieja.

### v22.2 — Lanzador (`uiNavRegistry`, `UI_CREATE_ACTIONS`)

- **`uiNavRegistry()` (app.js) es LA definición de los destinos navegables** y se **DERIVA DEL
  DOM**, nunca de una lista escrita a mano: un destino nuevo tiene que tener botón para ser
  alcanzable, y si tiene botón el escáner lo ve. Además da lo *alcanzable*, no lo declarado
  (`_tpTabs` declara 13 ids y solo 11 tienen botón). **No agregar una lista paralela.**
- **`dashGo(platform, tabId)` es LA primitiva de navegación profunda** y ya cubre las cinco
  plataformas, incluidas las dos sin `xxSwitchTab`: COP15 (click en `.tab[data-tab]`) y CoP
  (`copSetView`). Todo consumidor nuevo la llama en vez de encadenar `switchPlatform` + timeout.
- **`COP_VIEWS` (cop_validator.js) es LA definición de las vistas del CoP.** Vive a nivel de
  archivo porque la nav del CoP se pinta bajo demanda y no está en el DOM inicial.
- **`_uiFold(s)` es LA forma de comparar texto de búsqueda**: minúsculas y sin acentos. En el
  laboratorio se teclea "calibracion" mucho más que "calibración". Las marcas combinantes van
  como escapes `̀-ͯ`, nunca literales (invisibles en el editor, y un reencoding las
  rompe en silencio).
- **`UI_CREATE_ACTIONS` (app.js) es el menú del botón Crear.** Es la única lista literal del
  lanzador porque no hay DOM del que derivar un verbo de alta. **Toda pantalla nueva que dé de
  alta una entidad agrega su verbo ahí**, o queda invisible desde Crear. Guarda `typeof` por fila.
- Los destinos se enriquecen con `HELP_TABS[id].title + .text` para buscar por concepto — otra
  razón para mantener `HELP_TABS` al día además del banner de ayuda.
- **Los botones NO van en el topbar**: la barra mide ~1900px expandida. **v22.6**: viven en
  `.ui-bar`, una franja fija DEBAJO de `.platform-bar`, visible en todas las pantallas; se
  retiraron de HOY y del menú `⋯` para no tener el mismo botón en tres sitios. El "campo de
  búsqueda" de esa barra es un `<button>` que abre el lanzador, **no un `<input>`**: el campo
  real vive en el overlay y duplicarlo obligaría a sincronizar dos estados de texto.
- Al leer la etiqueta de un botón de navegación, **clonar y borrar los `<span>` en la copia**
  (`_uiCleanLabel`), no hacer `replace()` sobre `textContent`: la pestaña Pruebas lleva DOS
  badges y solo uno tiene la clase `.pt-badge`.

### v22.3 — `uiCard`, preferencias que persisten y "crear otro"

- **`uiCard(opts)` (app.js) es LA primitiva de tarjeta/widget** y es **PURA** (mismos opts →
  mismo string, sin tocar el DOM; testeable en Node). Toda tarjeta nueva la usa en vez de
  armar su propio `<details>` + encabezado. `opts`: `{id, icon, title, count:{n|label,tone},
  actions, body, bodyFlush, collapsible, open, defaultOpen, help, accent}`.
- **El chip del encabezado debe llevar el dato clave**, para que colapsar no sea perder
  información (pendientes, total de ponderación, "apagado"…). Es lo que hace usable el colapso.
- **Las acciones dentro del encabezado van envueltas en `event.stopPropagation()`**, o el clic
  además colapsa la tarjeta. `uiCard` ya lo hace con `opts.actions`.
- **El colapso vive en `uiPref('cards')[id]`** — NO agregar una clave de localStorage por
  tarjeta. `opts.open` (si viene) manda sobre lo guardado, para los casos donde el código
  necesita forzarla abierta (p. ej. `openRegions`).
- **`uiCreateAnotherHTML(id,label)` / `uiCreateAnotherChecked(id)`** son el patrón de "crear
  otro". **`uiCreateAnotherChecked` se llama ANTES de cerrar el modal** — cerrar lo destruye y
  con él la casilla; ese orden es lo que se rompe sin que se note. Recuerda la elección en
  `uiPref('createAnother')`. Al reabrir: conservar lo que se repite, limpiar lo que cambia.
- **Ninguna preferencia de UI vive en una global suelta.** `window._dashOnlyMine` era solo
  memoria y se perdía en cada recarga; ahora es `uiPref('onlyMine')` (`dashOnlyMine()` /
  `dashSetOnlyMine()`), con la global como alias de compatibilidad.

### v22.4 — Movimiento

- **PROHIBIDA una duración cruda en `animation`/`transition`**: usar `--dur-fast` (150ms),
  `--dur-base` (200ms) o `--dur-slow` (300ms). Quedan ~17 one-offs deliberados (micro-feedback
  de 0.1s, un rebote de 0.6s) y los bucles ambientales de 1–15s, que no son transiciones.
- **Todo `<details>` abierto anima su contenido** con `accordionOpen` — ya no hace falta la
  clase `.acc` (la regla la exigía y solo 5 de 41 la llevaban). **Se anima solo la apertura**:
  animar el cierre exige medir altura en JS y cerrar es una acción de descarte.
- **Nada de animar un contenedor con una gráfica dentro** — la regla ya excluye
  `details[open] > *:has(canvas)`. La animación solo toca `opacity`/`transform` (que no cambian
  la caja de layout), pero v20.3 ya costó una ronda por medir un canvas en mal momento.
- **Un chevron que cambia de estado se ROTA, no se sustituye.** `content` no se puede animar:
  intercambiar `▾` por `▸` se lee como dos símbolos parpadeando.
- **HAY UN SOLO bloque `*` de `prefers-reduced-motion`** (buscar "MOVIMIENTO REDUCIDO"). Había
  dos con `!important` y valores contradictorios de `transition-duration`; ganaba el posterior y
  el otro era código muerto que describía mal lo que hacía la app. Criterio vigente: se matan
  las animaciones de keyframes y `scroll-behavior`, pero se deja una transición de **120ms**
  porque un cambio de color o de opacidad no es movimiento y quitarlo hace del feedback un corte
  seco. **No agregar otro bloque `*`**; las excepciones por componente van en su propia regla.

### v22.5 — Filtros que sí filtran

- **`pnProjStepsFor(p)` (projects.js) es LA definición de los pasos visibles** de un proyecto:
  aplica `uiPref('onlyMine')`, el MISMO filtro de HOY, así que viaja entre pantallas. Se usa en
  Tabla y Kanban. **Gantt, Curva S, Línea de tiempo y Carga se quedan con TODOS los pasos a
  propósito**: son vistas analíticas y un Gantt con solo los pasos de uno miente sobre el
  proyecto — ahí el control ni se ofrece.
- **Un filtro activo que esconde cosas TIENE que decir cuántas.** Un filtro puesto y silencioso
  es una trampa; el chip "N de otros ocultos" es obligatorio en todo filtro nuevo.
- **NO se agregó "Solo míos" a Mi semana**: el plan semanal no tiene responsable por prueba
  (cero `assignee` en testplan.js), así que el control habría sido decorativo. **Antes de
  agregar un filtro, verificar que el dato exista** — es la misma trampa de v16.8 y la de los
  sliders de región con `weights.region` en 0.
- **`renderLabOverview` MEMOIZA su HTML** (`_labOverviewCache`). Todo estado de UI que afecte
  ese HTML —como el colapso de `uiCard`— debe entrar a `_labOverviewKey`, o el memo devuelve la
  versión vieja y el cambio se deshace solo en el siguiente render.
- `copBuildOverviewHTML` **sigue sin migrar a `uiCard`** a propósito: el CoP tiene su propio
  vocabulario de 82 clases `.cop-*` y `_copFamCardHTML` es un `<div onclick>` con `<button>`
  anidado (v20.5). Es una ronda propia.

## v23.0 — El plan de pruebas, de nuevo (`js/testplan.js`, `js/app.js`, `js/cop15.js`)

Ronda del issue #126. **El bug que el reporte describía —"los planes se aceptan
solos"— NO EXISTE**: en todo el repo hay UNA asignación de `accepted = true` y está
detrás de un botón. Lo que fallaba es a QUÉ plan apuntaba ese botón.

### REGLA NUEVA: la UI habla por IDENTIDAD, nunca por índice

Cada `onclick` generado llevaba un índice de `tpState.weeklyPlans`. Entre pintar la
pantalla y tocar el botón el arreglo puede crecer o reordenarse (un pull de sync), y
el índice pasa a apuntar a **otro plan**. Es la TERCERA vez que el repo paga esta
lección: `weekNum` (v20), `w.week` en el merge de sync (v20), y ahora la frontera de
la UI.

- **`item.uid`** es la identidad de una fila del plan. Lo sella `_tpMakeItem` y todos
  los constructores de item; `tpEnsureItemUids()` rellena lo guardado (guard
  `_migr.itemUids`) y arrastra la referencia de las declaraciones de `testedList`.
- **`_tpIdx(planRef, itemRef)` es LA forma de resolver los dos argumentos que toda la
  UI del tablero recibe.** Acepta AMBAS formas: un número es un índice
  (compatibilidad — `tabCacheSwitch` conserva pestañas ya pintadas con onclick
  numéricos), una cadena es `planId` / `item.uid`. Devuelve `null` cuando la
  referencia ya no existe, y `_tpRefLost()` lo dice; **nunca** cae en lo que quedó en
  esa posición. Todo mutador nuevo del plan empieza por aquí.
- Las declaraciones de `testedList` empatan por **`itemUid`**, no por `itemIdx`: un
  índice dentro de `plan.items` que cualquier `splice` invalida en silencio (y las
  filas auto-agregadas de Cascade se quitan a diario).
- El asa del arrastre lleva `data-drag-id="planId::uid"` y se parte por **`'::'`**,
  no por `':'`: un planId lleva fechas con guiones y un `Date.now()`.

### `tpWeekPlanFor(weekDate)` — LA definición del plan vigente

Una semana puede tener VARIOS planes (cada "Generar" empuja uno). Criterio: aceptado
primero (el de `acceptedDate` más reciente si hay varios), si no la propuesta con
`created` más reciente. Devuelve `{plan, planIdx, planId, accepted, proposal, plans,
otros}`; `plans` trae todos los aceptados porque una semana partida en dos es
legítima. Memoizada (`tpWeekPlanInvalidate()`, encadenada a `tpInvalidateCache()`).

**Todo consumidor que elija un plan por semana la llama.** Ya migrados:
`tpWeekBoardRows` (que elegía el ÚLTIMO del arreglo, no el aceptado — el tablero y el
Gantt mostraban semanas distintas), `tpAutoMarkWeeklyCompletion` (que marcaba en
CUALQUIER plan, incluidas propuestas sin aceptar y semanas futuras),
`tpFamilyWeeklyProgress` (de donde salió el criterio) y `_pnCollectCalendarEvents`.

### `tpWeeklyCapacityFor(weekDate, workDays)` — LA definición de cuántas caben

Había TRES nociones de capacidad y el generador usaba la peor. `tpState.capacity`
(8) existía y el generador semanal **no la usaba jamás**; los tres generadores leían
`#tp-weekly-cap` **del DOM**, y sin la pestaña montada eso daba 0 →
`tpSelectWeeklyItems` lo tomaba como "usa el máximo físico" → 4 pares × 10 vehículos
= **40**. De ahí el "6/40".

Reglas: la capacidad es **dato persistido** (`weekAvailability[lunes].capacity`, si
no `tpState.capacity`); el tope físico (`tpWeekCapacity().max`) **solo acota**, no es
un default; **un 0 nunca significa "el máximo"**; y **ningún generador lee el DOM** —
todos pasan por `tpPlannerOpts()`, donde el DOM es la última opción.
`tpMigrateCapacity()` acota una vez el default de fábrica al techo real (con
`vehiclesPerSlot=1` el tope son 4, no 8, y el campo diría 8 y daría 4).

### `tpCreditReleaseToWeek(vehicle)` — LA definición del crédito de una liberación

La comparten `approveAndArchive` y `v7BatchRelease` (que **descartaba** el resultado
del marcado). Evidencia → marcar la fila del plan vigente → si no hay fila, **crearla**
marcada `unplanned`.

- **La semana es la de la PRUEBA** (`_tpVehicleTestDate`: `testData.testDatetime` →
  `preconditioning.datetime` → `archivedAt`), no la de hoy. Una prueba del viernes
  aprobada el lunes acreditaba la semana siguiente.
- **NO se inventa un plan** si la semana no tiene ninguno: crear un plan como efecto
  secundario de archivar es la clase de bug del #126. El tablero lo declara en su
  estado vacío.
- El crédito va **DEBAJO de `saveDB()`** en `approveAndArchive`. Antes iba dentro del
  `try` y los dos caminos de reversión solo restauraban el vehículo: el plan quedaba
  diciendo "cumplida" con el vehículo sin archivar.
- `kpis.planeadas` cuenta **solo el compromiso**; lo auto-agregado va en
  `kpis.noPlaneadas`. `tpUnplanCreditedItem(ref)` lo saca del plan **sin tocar
  `testedList`**: sale de la semana, no de la cobertura.

### La evidencia deja de vivir en un texto libre

`testedList[]` tiene `vin` y `vehicleId`. **`tpTestedVin(t)` es LA forma de leer el
VIN** (campo primero, texto de `note` como respaldo). Antes había dos regex distintas
y un `note.includes('VIN: '+vin)` en cop15 **inseguro por prefijo** (borrar `KNA123`
se llevaba `KNA1234`). `_tpExtractVin` tenía además un respaldo que partía la nota
por el guion largo y devolvía **"Declarada en el plan" como si fuera un VIN**.

- `tpAutoFeedFromRelease` **deduplica por `vehicleId`** — rearchivar contaba dos veces.
- La promoción de una declarada está **acotada a la semana** de la prueba; empataba
  solo por `configText` y podía borrar la declaración de otra semana.
- El merge de `testedList` en `firebase-sync.js` incluye la identidad del vehículo en
  la clave: con `configText|date` a secas, dos unidades de la misma config el mismo
  día perdían la segunda.

### Guardas de migración VERSIONADAS

`_fbPullSeed` hace `tpState = remoteData` y **preserva `_migr`**: un pull desde
código viejo puede DESHACER los datos migrados y conservar la guarda que dice "ya
migré" — y la migración no vuelve a correr jamás. Por eso `_tpMigrPending(clave)` /
`_tpMigrDone(clave)` guardan un **número de versión** (`TP_MIGR_VERSIONS`), no `true`.
Toda migración nueva de `tpState` usa este par.

### Una sola pantalla: `tp-weekly` ya no existe

El armador vive **dentro de Mi semana** (`tpBuildArmarCardHTML`, `uiCard` plegable
sobre el tablero) con cuatro decisiones; `tpOpenArmar(weekDate)` es el punto de
entrada desde HOY, el índice de semanas y el estado vacío. `tpGenerarSemana()` es el
**único** generador — "⚡ Smart" era `opts.checkInventory` y nada más, ahora es una
casilla; "📅 Generar Mes" (que escribía CUATRO propuestas de un clic sin preguntar)
queda tras `showConfirmDialog`. Los 21 deslizadores de ranking viven solo en Reglas.

`tpRenderPlannerPreview` **no se tocó**: sigue escribiendo solo en
`#tp-planner-preview`. Pintar la propuesta como un segundo tablero de cinco columnas
junto al real es inusable en un teléfono, que es donde se opera.

También salen `tp-planactual` y `tp-planhistory`, declaradas en `_tpTabs` sin botón.

### `tpBuildDayColumnsHTML(b, opts)` — las columnas por día, compartidas

Extraída de `tpRenderMyWeek` para que HOY pinte la semana con EL MISMO marcado.
`opts.readOnly` quita asa, ＋ y acciones; `opts.extraByDay` inyecta actividades que
no son pruebas — y **solo HOY se lo pasa**: la pantalla del Plan muestra pruebas y
nada más.

### `dashCollectWeekActivities()` — qué hay esta semana y qué día

Lo que no existía: `dashCollectActivities` devuelve "lo de hoy" SIN FECHA. Compone
hitos de proyectos (`pnProjectMilestones`, que está acotada al MES — se pide por cada
mes que la semana toca), calibraciones (`equipment[].nextCalDate`), mantenimiento
(`invMaintDueThisWeek`, que devuelve la SEMANA y no el día) y tareas con fecha.

El selector Hoy | Esta semana vive en **`uiPref('dashRange')`**, nunca en una clave
propia. **El plan de pruebas aparece en HOY sólo una vez ACEPTADO**; una propuesta es
una sola línea, la de aceptarla.

Dos ramas **muertas** del calendario de Datos, arregladas: leía `plan.weekStart`
(campo que ningún generador escribe — todos escriben `weekDate`) y filtraba cilindros
por `g.status !== 'active'` (los reales son Stock/In use/Empty/Spare).

### Tocar para mover (`gridDragInit`, `js/app.js`)

En un teléfono de 427 px las columnas se apilan, el arrastre hace `preventDefault` en
`touchmove` (la página no se desplaza) y el destino se resuelve con
`elementFromPoint`, que **solo ve lo que está en pantalla**: mover del lunes al
viernes era imposible.

- **`opts.tapToMove`**: un toque en el asa selecciona y un toque en el día mueve,
  por el MISMO `canDrop`/`onDrop`. **Va en `click`, no en `touchend`**: en un
  contenedor que se desplaza en X el navegador dispara `touchcancel` y el `touchend`
  no llega nunca (medido a 427 px). `window._gridSuppressClick` evita que un arrastre
  cuente además como toque.
- **La barra de "moviendo" es `position: fixed` y cuelga de `<body>`.** Insertarla en
  el flujo empujaba el contenido y el `click` sintetizado tras el `touchend` caía en
  otro elemento — tocar el asa abría el modal de "Agregar prueba" (medido).
- **`opts.autoScroll`** para el arrastre real. Va detrás de una opción para no tocar
  `invInitZoneDrag`, cuya rejilla no se desplaza.
- De 400 a 900 px `.tp-week-board` es una fila de columnas con enganche, no cinco
  bloques apilados.
- Mover funciona igual con el plan **ya aceptado** — siempre fue así
  (`tpMoveItemToDay` nunca miró `accepted`), pero no se decía y no se podía.

### `item.purpose` — actividades de todos los tipos

Los 8 propósitos de Cascade (`TP_PURPOSES_VALID`) en una fila del plan, opcional y
retrocompatible. El chip **solo se pinta cuando NO es una prueba de emisiones**: el
caso normal no necesita etiqueta. `item.actualPurpose` guarda con cuál se corrió de
verdad.

> **✅ RESUELTO en v23.1: OBD II ya NO acredita el REQ de emisiones.**
> Lo que v23 dejó anotado ("los 8 propósitos acreditan por igual") se confirmó y se
> separó. Ver la sección **v23.1 → Qué acredita el REQ de emisiones**:
> `tpTestedCountsForReq` es LA definición y la lista es editable en Plan → Reglas.

### Pruebas en `tests/`

`plan.node.js` (16) y `credit.node.js` (12) corren en Node sin DOM cargando
`js/testplan.js` en un `vm` — `tpState` se declara con `let`, así que **no** queda en
el objeto global del contexto y hace falta un epílogo que lo exponga. `semana.e2e.js`
es un recorrido real en Chromium a 427×840, el dispositivo del reporte.

### Deuda conocida (heredada de v18.0) — CERRADA en v23.1

`tpGenerateMonthly` y `tpRunSimulation` eran copias del mismo lazo greedy y no
conocían la cuota de la cola ni los filtros. **v23.1 las unificó sobre
`tpPlanHorizon`** (ver esa sección). `tpBuildRecoveryPlan` se queda aparte a
propósito: explota el déficit en unidades y ordena por tier P1..P10, no por score,
así que no es el mismo lazo aunque lo parezca — lo que sí comparte ya es la
construcción de la fila (`_tpMakeItem`).

## v23.1 — OBD II fuera del REQ, un solo lazo greedy, y la pestaña que no repintaba

### 🏷 Qué acredita el REQ de emisiones

La advertencia de v23 se resolvió: **una prueba de OBD II ya NO baja el déficit de
emisiones**. Cuatro reglas que no se rompen:

1. **La evidencia NO se toca.** La fila se sigue escribiendo en `testedList` — la
   prueba ocurrió. Lo que cambia es quién la CUENTA. Filtrar en el conteo y no en la
   captura es lo que hace el cambio **reversible**: volver a marcar el propósito
   devuelve los números exactos de antes, sin recuperar nada.
2. **La ausencia de `purpose` CUENTA** (opt-out, patrón de `verified` en v20).
   `purpose` sólo se escribe desde v23; degradar lo histórico borraría años de
   cobertura real.
3. **`tpTestedCountsForReq(t)` es LA definición**, y `tpTestedForConfig(desc[, list])`
   / `tpTestedCountFor(desc[, list])` la forma de contar. Todo consumidor nuevo las
   llama en vez de filtrar por `configText` a secas. Ya migrados: `tpGetAnalysis`,
   `tpBuildFamilies` (conteo **y** VINes), la continuidad por MY, `tpBuildScoreDetail`,
   `_tpMakeItem`, Recuperación y el snapshot del generador.
4. **El plan es otra cosa.** Palomear una fila de OBD2 la marca como hecha: el
   compromiso de la semana se cumplió. Lo que no baja es el déficit de emisiones.

- **`tpReqPurposes()` es LA forma de leer la lista** — nunca `tpState.reqPurposes.x`
  directo (reaplica defaults en cada lectura, patrón `tpPlannerCfg` de v18.0). Es
  **editable** en Plan → Reglas (`tpSetReqPurpose`, se audita): `Correlacion`,
  `Investigacion` y `ND-Emisiones` acreditan por default. `reqPurposes` está en la
  lista de preservación de `_fbPullSeed`.
- **`const TP_PURPOSES_OBD` va JUNTO a `TP_PURPOSES_VALID`**, no más abajo:
  `_tpEnsureState()` corre al parsear el archivo y llama a `tpReqPurposes()`, así que
  una `var` posterior estaría hoisted pero en `undefined` y la app no arranca.
- **Lo excluido se declara, nunca se oculta**: `tpCoverageSummary()` suma
  `totalNoEmisiones`, `noReqPorProposito` y `totalRegistradas`; Probados pinta el
  desglose. `totalTested`/`pct`/`deficit` **sí cambian de valor** (cuentan sólo lo que
  acredita) — es el punto de la ronda.
- Dos bordes: la declaración a mano hereda el `purpose` del item (sin eso acreditaba
  por omisión), y **sólo una liberación que acredita retira la declarada** — una
  prueba de OBD2 no es la de emisiones que esa declaración prometía.

### `tpPlanHorizon` — el único lazo de varias semanas

Cierra la deuda de v18.0/v20/v23. `tpGenerateMonthly` y `tpRunSimulation` tenían su
propio `Map` de conteo simulado y **no conocían la cuota de la cola ni los filtros**,
así que el mes podía escribir cuatro semanas de puro arrastre y el simulador prometía
una curva que el generador real no iba a producir.

- **`opts.testedSeed` abre `tpSelectWeeklyItems` al horizonte**: la semana parte de
  donde quedó la anterior y devuelve la lista rodante en `R.tested`. Sigue **pura
  respecto a `tpState`**.
- **`_tpAnalyze(list)`** es el cálculo del análisis sobre una lista cualquiera;
  `tpGetAnalysis()` queda como su envoltorio memoizado sobre `tpState.testedList`.
- **`tpPlanHorizon(opts)` es LA definición del horizonte** y NO escribe nada. Las
  **obligatorias sólo aplican a la primera semana** (son de una semana concreta, o el
  mes repetiría el mismo vehículo fijado 4 veces). Una semana no disponible se salta y
  se declara; el simulador pasa `respectAvailability:false`.
- **Recuperación NO se unificó, a propósito**: explota el déficit en unidades y ordena
  por tier P1..P10, no por score — es empaquetado por prioridad, no el mismo lazo.
  Lo que sí comparte ahora es la fila: `tpMaterializeRecovery` usa `_tpMakeItem`.

### `tabCacheSwitch` repinta por DEFECTO (issue #110)

**El valor por defecto estaba invertido.** Sólo se repintaba si la pestaña estaba
"sucia", y quien la ensucia es `xxSave()`. Un control que cambia **sólo la vista** no
guarda nada, así que toda esa familia estaba muerta —filtros del Dashboard del Plan,
los 5 ajustes de su gráfica, Captura Manual / Importar JSON, filtros de Probados, el
año del Plan Maestro de Consumibles, sus 3 tipos de gráfica— **sin ningún error**.

- Ahora `tabCacheSwitch(moduleId, tabId, renderFn, opts)` repinta siempre y conserva el
  caché sólo con `opts.keepCache`. **El único que lo pasa es el salto de pestaña**:
  `tpSwitchTab`/`invSwitchTab`/`pnSwitchTab` → `xxRender({ keepCache: true })`.
- `tpRender`/`invRender`/`pnRender` aceptan `opts` y lo reenvían. Código nuevo que
  cambie sólo la vista llama `xxRender()` a secas y **ya funciona** — no hace falta
  `tabCacheInvalidate` ni un `xxSave()` de mentira.

### La tira "Siguiente: …" (issue #109)

- **`v7UpdateNextStepBanner` sólo la muestra dentro de Pruebas** (`_v7InCop15()` lee
  `.platform-section.active`). En `switchPlatform` se apaga **de inmediato** al salir
  sin leer el DOM y se reevalúa a los 320 ms: la rama de swipe difiere el toggle de
  `.active` 110 ms, así que leer ahí daría el estado viejo.
- `z-index: 1990` y `bottom: 62px` — **por debajo** de `.bottom-nav` (2000) y apoyada
  encima, no montada sobre ella. `body.has-next-step` reserva su altura y sube el 🐞 y
  el badge de soak (el `!important` del soak es deliberado: trae `bottom:68px` en un
  atributo `style` de index.html).
- Se apaga con su ✕ y la preferencia es **`uiPref('nextStep')`** — nunca una clave
  propia (v22.0) — y por eso **no se sincroniza**. Se vuelve a encender en
  Datos → Sistema, junto a la densidad (`pnDensityRenderChoices`).

### #113 (editar operadores) — ya estaba arreglado

Reportado contra la **v18.2**; lo cerró **v18.5** (`_pnEnsureAdminExists` +
`_authNormalizeRole`). Verificado en navegador contra el código actual y **sin código
nuevo**. Al revisar un reporte viejo, comparar primero la versión del reporte con las
rondas posteriores antes de tocar nada.

### Pruebas

`tests/plan.node.js` 16 → **33 casos**; `tests/credit.node.js` 12; **`tests/v231.e2e.js`**
(Chromium 753×1132, el dispositivo del #109) cubre la tira, el repintado y OBD II.
Los E2E necesitan `NODE_PATH` apuntando a un `node_modules` con playwright.

## v23.2 — El live-sync que nunca corrió, la identidad de los instrumentos, y las pruebas en CI

Ronda salida de una auditoría del estado del proyecto. El área más necesitada resultó ser
`firebase-sync.js`, y por un margen invisible desde fuera: **`fbAutoMerge` nunca se había
ejecutado**.

### `fbHandleRemoteChange` — el formato equivocado

`fbPush` (SDK) escribe `data: data`, un **objeto JS plano**, y el listener recibe
`change.doc.data()`, que el SDK compat ya devuelve **decodificado**.
`fbFromFirestoreValue` sólo entiende el **formato de cable REST**, así que devolvía
`null` y el `if (!parsedData) return` se tomaba SIEMPRE. Como tampoco hay pull periódico
(sólo conectar, reconectar y el botón manual), **dos técnicos con la app abierta no se
veían entre sí**. Al tocar este camino: es un merge que nunca se ejercitó, así que
arreglarlo va **al final**, después de todo lo que activa.

### Los DOS scores — no se pueden servir con el mismo número

- **`_fbPullLocalScore(col)`** responde *"¿vale la pena preservar lo local?"* y desde
  v23.2 cuenta también la CONFIGURACIÓN (reglas, pesos, soak, overrides, historial) y da
  puntaje real a `panel`/`cop`/`homolog`/`audit`, que devolvían `0` a secas.
- **`_fbPushDataScore(col)`** responde *"¿es SEGURO subir esto?"* y es **deliberadamente
  estricta**: sólo dato real de los tres módulos núcleo. `fbPush` escribe el documento
  ENTERO, así que subir un `tpState` con `planData` vacío **reemplaza el plan de todo el
  laboratorio** — es el cinturón anti-vaciado de v15.6.

**REGLA: el lado del PUSH (`fbPush`, `fbPushAll`, `_fbLocalIsEmpty`) y las comparaciones
remoto-vs-local (`_fbPullAdoptByCount`) usan `_fbPushDataScore`. Sólo el lado del PULL
(`_fbPullMergeModule`) usa `_fbPullLocalScore`.** Mezclarlos abre un agujero de pérdida de
datos en una dirección y bloquea el seed en la otra. Fijado con pruebas en
`tests/sync.node.js`.

### `_fbEquipKey(e)` es LA definición de la identidad de un instrumento

La clave era `serialNo || name` y sobre la semilla real del F11 **colisiona**: 11 de 31
instrumentos (35%) en dos cubetas, `"-"` ×7 y `"N/A"` ×4. `_fbMergeEquipConflict` resuelve
con `findIndex`, que devuelve siempre el primero → la calibración del instrumento remoto
#4 se escribía sobre el local #1. Orden: `id` → `f11Id` → serie real → nombre; `'-'` y
`'N/A'` **no son series**. Nunca volver a escribir `e.serialNo || e.name` a mano.

### Estado de UI por dispositivo: la lista de exclusión

La rama `panel` hacía `Object.assign(pnState, remoteData)`: `activeTab`, `matrixCols` y
`opsSchema` (guarda de migración) venían del remoto. Y en `cop` faltaban **`regulation`,
`fuelType` y `activePolls`** — que no son cosméticos: `copRenderStats` lee los límites por
`COP_FUEL_LIMITS[copState.fuelType]`, así que con `vehicles` conservado el técnico
evaluaba SUS filas contra la norma de otro. **Toda clave nueva de estado de pantalla va a
la lista de exclusión de su rama.**

### `_fbMergeByIdNewest(locales, remotas, cap)`

Une listas append-only por `id` quedándose con la más nueva. `shiftLog` (500 entradas) y
`shiftReports` se tomaban enteros del remoto y siempre tuvieron `id`: eran trivialmente
mezclables. **Toda lista con `id` estable se mezcla; no se reemplaza.**

### `_tpEnsureState` ya no revierte en silencio

`_fbPullSeed` preservaba 14 claves de `tpState` de ~36. Y `_fbTpUISync()` llama a
`_tpEnsureState()` justo después, que **resiembra** `rules` con `tpDefaultRules()` y
`weights`/`regionPriority` con literales: un pull no las dejaba vacías, las dejaba en
**valores de fábrica**. Se sumaron 14 claves (configuración e historial) y ahora resembrar
sobre un `tpState` con `planData` **avisa** (toast + `auditLog`). En inventario se sumaron
`usageLog`, `zones`, `gasTypes` y `lastReadingDate`.

### `_libVerifyApproverMatch` — el candado del doble ciego, en la capa de datos

`approveAndArchive()` estampaba `matchedLiberador: true` **hardcodeado**; la comparación
vivía sólo en un handler de `oninput` que habilita `#approve-archive-btn`. La integridad
del doble ciego descansaba en **un atributo `disabled`** — contra el principio de v18.5
(*"el candado va en la capa de datos"*), aplicado entonces a `pnOp*` y nunca al flujo de
más consecuencia. La función nueva es **pura** (se prueba en Node), la usan **las dos**
rutas, y `matchedLiberador` pasa a ser el **resultado** de la verificación.

### `npm test` existe y corre en CI

`plan` (33) + `credit` (12) + **`sync` (28)** + **`cop15` (30)** + la guardia de código
muerto, en **los dos workflows antes del deploy**.

- **`tests/deadcode.node.js`** falla el build ante una función de nivel superior sin
  referencias. Encontró **13**, dos de ellas (`tpAddToWeek`, `fbSetStation`) con
  comentarios que **afirmaban falsamente** tener llamadores. No cuenta menciones en
  comentarios; salta expresiones de función con nombre (un IIFE como `setupAltaValidation`
  **no** es huérfano). Excepciones legítimas: `ALLOWLIST` o `// @entrypoint`.
- **`cop15.js` SÍ entra al arnés `vm`** declarando los stubs de app.js (`db`, `tokenColor`,
  `escapeHtml`, `isEmissionsPurpose`, `debounce`…). Era el único módulo grande fuera.
- Los dos **E2E tenían CERO aserciones** — 304 líneas que no podían fallar. Ahora 11 y 23,
  con `process.exitCode`. El navegador sale de `CHROME_PATH`, no de una ruta clavada.

### Definiciones que se estaban esquivando (ruteadas)

`invGasLevel`/`invGasIsLow` tenían **5** consumidores con umbrales de 10/15/25/30% y PSI
absolutos de 200/500; `invCalStatus` **3**, uno con bug de zona horaria
(`new Date('2026-01-15')` parsea UTC, `invCalStatus` parsea local: un día de desfase en
UTC−6) más ventana de 30 días en vez de 60 y sin respetar `requiresCal === 'No'`.
`_invLevelColor(pct)` es el equivalente para los tanques de combustible, que **no** son
cilindros pero comparten umbrales.

### Dos filtros sobre valores que la app nunca escribe

`panel.js` filtraba gases por `g.status !== 'active'` (los reales son
`Stock | In use | Empty | Spare`), así que **"Gases bajos" del reporte de turno decía 0
desde siempre** — tercera aparición del mismo defecto. Y `g.status === 'Full'` aparecía
**una sola vez en todo el repo**: la propia comparación.

### "Descartadas" existe

`tpDismissCarryover` y `tpRestoreCarryover` estaban escritas, completas, con permiso y
auditoría, **y sin UI**, mientras el diálogo de "🧹 Vaciar la cola" y la ayuda prometían
poder restaurar. **Si una acción masiva puede enterrar el backlog de un clic, su inversa
también tiene que ser de un clic** (`tpRestoreAllCarryover`).

### Pendiente declarado

**`signature_pad` sigue en CDN** (`index.html`). La firma cierra `finishRelease()` **y**
`approveAndArchive()`: con el CDN bloqueado no se libera nada. Alpine y jsPDF ya están en
`vendor/` por lo mismo. No se pudo vendorizar (el entorno no alcanza cdnjs); el fallo al
menos **dejó de ser silencioso**.

### Deuda que NO se tocó, a propósito

- **Tombstones**: los borrados son filtros duros y las dos rutas de merge son aditivas, así
  que lo borrado resucita en el siguiente pull. Ronda propia, toca los cinco módulos.
- **`panel.js` con dos paradigmas de render**: 16 pestañas (6 Alpine + 10 `innerHTML`), el
  hack `_dataVersion`, `panelAlpineComponent` de 522 líneas. Mayor deuda estructural, pero
  riesgo alto sobre pantallas que hoy funcionan.

## v23.3 — PDF COP15-F05: una hoja, `_pdfSafe` y checklist de liberación (`js/cop15.js`)

- **El F05 tiene presupuesto vertical fijo** (carta horizontal, pie en `H - 10`). jsPDF no
  avisa al escribir fuera de la hoja: antes de agregar una fila, sumar alturas. Liberación
  va en tres columnas a la misma altura (inspección+objetos | evidencia | gases).
- **`_pdfSafe(s)` es LA forma de meter texto al PDF** (PURA). Helvetica de jsPDF solo trae
  WinAnsi; un `≤` o `₂` no solo sale como basura, espacia letra por letra la cadena entera.
  `generateCOP15PDF` la aplica en `cell()` y envolviendo `doc.text`.
- **`releaseChecklistRows(vehicle)` es LA definición del checklist de liberación**
  (`vehicle.testData.releaseChecklist`, `RELEASE_CHECKLIST`). **Nunca autollenar un
  "Retirado"/"Adjunto"**: lo afirma el liberador con su firma. Solo se derivan los "No aplica"
  por región y la fila F05, que dice **Completa** únicamente con `validatePdfCompleteness`
  sin ningún pendiente. `submitToApproval` bloquea con confirmaciones en blanco.
- **`PDF_REQUIRED_FIELDS[].when(td, vehicle)` y `.soft(td, vehicle)`** reciben el
  vehículo. Un campo obligatorio NUEVO debe ser **suave** para lo liberado antes de que
  existiera (patrón del SOC de prueba): `validatePdfCompleteness` lo devuelve en `soft[]`
  (se muestra en Completar como Opcional) y no en `missing[]` (lo que bloquea). Exentarlo
  con `when` lo esconde también de Completar y ya no hay forma de llenarlo.
- **Pruebas anteriores al checklist** (`releaseIsBeforeChecklist`, corte
  `RELEASE_CHECKLIST_SINCE`): sus filas vacías se **derivan** Retirado/Adjunto al leer —
  decisión explícita del laboratorio — nunca se escriben; el PDF lo declara en el pie y se
  corrigen en Historial → 📝 Completar. La fila F05 nunca se asienta sola.
- **`uiChipsEnhance(root)` (app.js) es LA forma de mostrar un `<select>` de opciones fijas
  como botones**: marcar el `<select>` con `data-chips` (+ `data-chips-other` para
  "Otro…" con texto libre que se guarda tal cual). El `<select>` sigue siendo la fuente
  de verdad: leer/escribir `select.value` como siempre; nunca leer el estado de los botones.
  Un modal que clone selects debe llamar `uiChipsEnhance(wrap)` **antes** de fijar valores.
- **`V7_BATCH_RELEASE_ON_HOLD`**: la liberación por lote está en pausa (archivaba sin
  checklist, firmas ni doble ciego). No reactivarla sin esas tres cosas.

## v23.4 — Cascade más simple (`js/cop15.js`, `js/app.js`)

- **`saveProgress` FUSIONA `vehicle.testData`, nunca lo reemplaza**: `testData` también
  guarda lo que no vive en el formulario (gases, firmas, checklist). Y **Operación no
  escribe sobre un vehículo en `pending-approval`/`archived`** (`_opIsReadOnlyStatus`):
  para corregir, el aprobador lo devuelve o se usa Historial → Completar.
- **Vacío es `null`, nunca 0**, en todo número del dinamómetro (`_dynoParse`, `_siMul`,
  `_dynoShow`). `null * k === 0` en JS: toda conversión de unidades pasa por `_siMul`.
  `PDF_REQUIRED_FIELDS[].zeroIsBlank` solo en ETW y A (f1/f2 = 0 es legítimo).
- **`uiNumEnhance(root)` (app.js) es LA forma de dar controles a un número**:
  `data-num="step|pct|big"` + `data-num-path` (dato guardado) + `data-num-si` (clave para
  `fromSI`). Las sugerencias las da `window.uiNumSuggestProvider` (cop15:
  `cascadeNumSuggest` → `cascadeFrequentValues`, pura). El input sigue siendo la fuente de
  verdad. En filas flex, un `<input>` necesita `width:0; flex:1` o desborda la cuadrícula.
- **Derivar, sugerir, nunca imponer**: `cascadeSoakHours`/`cascadePrecondVerdict` (puras),
  `cascadeDerivedRefresh` solo escribe en un campo vacío o que llenó el propio cálculo
  (`data-auto`). Europa: Target A/B/C ← f0/f1/f2 del ICMS; **ETW ← `homoWltpInertia`**
  (homolog.js, PURA, LA definición): **TM + MR**, los dos del ICMS. **El ETW NO es la TM**:
  sin MR no se calcula. Verificada contra el software del dinamómetro (1568 + 44.7 = 1612.7).
  `cascadeSetField(id, v)` escribe como si tecleara.
- **Un solo indicador por concepto**: `opSectionsRender` (en vivo, definición del PDF) es
  el estado de cada sección y reemplazó al contador `.smart-badge`; la tarjeta "Siguiente
  paso" (`OP_NEXT_STEPS`, pasa por `handleStatusChange`) manda en Operación y ahí se
  oculta la tira v7. No volver a sumar una segunda señal para lo mismo.
- **`p.ok` se guarda `'yes'`/`'no'`**: compararlo con `_precondIsOk`, nunca contra `'Si'`
  (cinco sitios lo hacían y nunca empataban).
- **`showModal({buttons})` usa `{label, cls:'btn-primary', onclick: función}`** y para
  cerrar desde fuera hay que QUITAR `#globalModal` del DOM, no solo ocultarlo (se apilan).
- **La guardia de código muerto ya lee regex** (veía 713 de 1,150 funciones): una función
  sin llamadores ahora sí falla CI. Una función que solo se llama a sí misma dentro de una
  cadena sigue contando como "usada" — revisar a mano los subsistemas enteros.
- Microcopy: el PDF imprime `cascadeValueLabel(kind, v)`, no el código guardado. La jerga
  del laboratorio (ETW, Soak, Speed Follow, Target/Dyno) se queda por decisión suya.

## v23.5 — El sync entre equipos (`js/firebase-sync.js`, `js/app.js`, `js/cop15.js`)

- **`stableStringify(v)` (app.js) es LA forma de comparar dos copias de un dato** cuando una
  puede venir de Firestore (devuelve las llaves en otro orden). `JSON.stringify(a) !==
  JSON.stringify(b)` contra un documento de la nube es SIEMPRE true — así nació el bucle del
  #132. Nunca volver a comparar con JSON.stringify crudo en el sync.
- **`stampRevisions(list, nowIso)` (app.js) sella `updatedAt` + `_rev`** en cada `saveDB()`
  (vehículos) y `tpSave()` (planes semanales). `_rev` = huella del contenido cuando se selló:
  lo que llega de la nube NO se re-sella. **Toda fusión que construya un objeto nuevo debe
  recalcular `_rev = revContentHash(obj)` sin tocar `updatedAt`**, o el próximo guardado lo
  tomará por una edición local más nueva.
- **`_fbMergeVehicle(local, remote)` es LA resolución de dos copias de un VIN** — edición más
  reciente gana; timeline/returnHistory se unen. **PURA y SIMÉTRICA**: si dos equipos
  eligieran distinto, se re-empujarían para siempre. Todo desempate nuevo debe ser
  determinista (nunca "gana lo local").
- **Live-sync (`fbAutoMerge`)**: `merge_all` silencioso (`fbMergeExecute(…, {quiet,
  noHistory, noPush})`), aviso ≤1/min/módulo solo si cambió la huella
  (`_fbModuleFingerprint`), y **re-empuje de UN módulo solo si `_fbLocalHasExtras`**.
  **Nunca `fbPushAll()` desde una fusión automática.** `_fbPushBack` tiene disyuntor.
- Filas del plan: empatan con **`_fbPlanItemKey`** (`uid`, respaldo desc+día).
- **Operación fusiona a tres bandas** (`cascadeThreeWay`, PURA) contra `_opLoadedBase` (lo
  guardado al llenar el formulario): lo que el técnico no tocó no pisa lo remoto. Todo
  campo nuevo del formulario debe **cargarse en `loadVehicle`** además de guardarse en
  `saveProgress`: `op_recep`/`op_datetime`/`op_notes` se guardaban y nunca se cargaban
  (#131), y el siguiente guardado los borraba.
- `saveDB()` **devuelve** el resultado (el envoltorio de autoBackup lo tiraba).
- `_renderDateSuggestion` escribe en el `.form-group`, nunca dentro de `.cascade-dt-row`.

## v24.0 — Auditoría UX: primitivas de interacción (`js/app.js`)

- **`uiEnhanceObserve()` hace que `data-chips` / `data-num` / `table.u-cards` funcionen en
  CUALQUIER HTML pintado después del arranque** (renders, repintados parciales, modales).
  Antes solo corrían al arrancar: marcar un select en Plan o Datos no hacía nada. Filtra por
  `_chips`/`_num` para no re-procesar (si no, repintar las fichas se dispararía en bucle).
- **`showToast(msg, type[, durMs][, undoFn])`**: el envoltorio de notificaciones reenvía
  TODOS los argumentos (antes tiraba el 3º y 4º: ningún "Deshacer" funcionó nunca). Error ≥ 8 s
  según largo — NO fijo: muchos "error" son validaciones. **`toastUndo(msg, fn)`** y
  **`undoableAction(módulo, etiqueta, fn)`** son LA forma de ofrecer deshacer; la segunda
  restaura ESA foto, no la última de la pila. `undoPush` ya cubre `'panel'`.
- **Borrar = confirmar Y deshacer** (decisión del laboratorio), nombrando lo que se borra.
  Consumibles tiene un solo camino: **`invConfirmDelete(kind, ref)`**.
- **`uiPrompt(opts)` reemplaza a `prompt()`** (Promise). No quedan `prompt()`/`alert()` en la app;
  el E2E v24 los intercepta y falla si aparece uno.
- **`uiLabel(kind, code)`** (`gasStatus`, `purpose`, `region`) — el VALOR guardado no cambia
  (hay ~20 filtros sobre `status === 'In use'`), solo lo que se lee.
- **`table.u-cards`** → tarjetas bajo 640 px; `uiTableCards` copia cada `<th>` a `data-label`.
  **`u-cards-grid`** para tablas de gases (primera celda a lo ancho, valores en 2 columnas).
- **Pestañas por grupos (`UI_TAB_GROUPS`, `uiTabGroupsInit/Sync/Go`)** en Plan, Consumibles y
  Datos. Los botones son LOS MISMOS (mismo id y onclick), solo se ocultan los de otros grupos:
  `xxSwitchTab`, `dashGo` y `uiNavRegistry` no cambian. **Toda pestaña nueva se agrega a un
  grupo en `UI_TAB_GROUPS`** (si no, cae en el último). `xxSwitchTab` queda envuelta para
  sincronizar el grupo; la última pestaña por grupo vive en `uiPref('tabGroups')`.
- **`tpWeightsRebalance(weights, key, value)`** (testplan.js, PURA): mover un peso reparte la
  diferencia para sumar 100. `tpSetWeightBalanced` es su mutador.
- Un `− / +` dentro de una `<td>` necesita `min-width` en el input (`td .ui-num-row > input`)
  o el número se corta en silencio ("1000" se veía "10").
- Texto nuevo: acentos, sin inglés, sin MAYÚSCULAS, "Ej.: …" en placeholders, y todo error
  dice qué hacer. `.label-title` es MAYÚSCULAS: no usarla para oraciones.

## v24.1 — La huella de revisión se fija al CARGAR (`revInitMissing`)

- **`revInitMissing(list)` (app.js)** da `_rev` a los registros que no la tienen, sin
  inventar fecha. **Tiene que correr al cargar, nunca en el primer guardado**: si la huella
  se toma en `saveDB()`, se toma con la edición adentro y esa edición no se sella como
  nueva — la siguiente fusión puede quedarse con la copia vieja de la nube (el checklist de
  Liberación "no dejaba hacer clic"). La llama `dedupeVehicleIds()`, que ya es el paso
  obligatorio tras toda carga de `db`. Toda lista nueva sellada con `stampRevisions` debe
  inicializarse igual al cargarse.
- Un botón que no puede registrar nada **lo dice** (`releaseChecklistSet`): un regreso
  silencioso se lee como "el botón no sirve".

## v24.2 — Borrar un vehículo deja marca (`db.deletedVehicles`)

- **La fusión de vehículos es aditiva**: sin marca, lo borrado vuelve en el siguiente sync.
  **Todo borrado de un vehículo que deba ser del laboratorio llama `vehicleTombstone(v)`
  ANTES de quitarlo de `db.vehicles`.** Las purgas de almacenamiento local no la llaman a
  propósito.
- `vehicleIsTombstoned` / `vehicleTombstonesUnion` son PURAS. Identidad: id + VIN, o VIN +
  `registeredAt` — **nunca el VIN solo** (un VIN re-ensayado tiene registros legítimos).
- `vehicleTombstonesApply()` corre dentro de `dedupeVehicleIds()`, que ya es el paso
  obligatorio tras toda carga de `db`: por eso cubre arranque, fusión, seed y restauración.
- Solo vehículos. Planes, inventario y tpState siguen sin tombstones (deuda de v23.2).

## v24.3 — Calibraciones desde Excel, consumibles como fuente, HOY sin encimarse

- **Filas de HOY (`dashRenderRow`)**: `.dash-row` es un CONTENEDOR (container query) y el grid
  vive en `.dash-row-in`. El acomodo depende del ancho de la CELDA, no de la ventana: con
  `@media` la fila ponía las acciones a la derecha en una celda de 450px y se desbordaba sobre
  la vecina. Todo hijo de grid que pueda crecer lleva `min-width:0` y los tracks flexibles son
  `minmax(0,1fr)`. `tests/v243.e2e.js` mide desbordes/cruces en 6 anchos × 3 densidades.
- **`invCalImportAnalyze(grid, equipment)` (PURA) es LA definición de qué cambia el Excel del
  F11.** Empate: No. del F11 → ID KMM → serie → descripción, las tres últimas **solo si son
  únicas** — en el F11 real un instrumento físico con dos magnitudes comparte KMM y serie.
  `'-'`, `N/A`, `S/N` no son identificadores. Una fecha del Excel más VIEJA que la de la app no
  se aplica (se lista). Sinónimos en `INV_F11_IMPORT_FIELDS`: los literales del F11 primero;
  nunca una palabra suelta como "laboratorio" (el F11 trae "Laboratorio (auto)").
- **v24.4 — el F11 real no trae "No."** (encabezados en inglés, frecuencia en
  `Internal`/`External`). El mapeo es `_invF11AutoMap` (exactos de TODOS los campos primero,
  contención ≥ 6 letras después — nunca campo por campo). La identidad sale de
  `_invCalMatchScore` (PURA: KMM/serie ±8, descripción, modelo, equipo padre) contra la
  SEMILLA `INV_CAL_SEED_F11`, que salió del mismo documento; umbral ≥ 8 y ventaja ≥ 3, si no
  es ambigua. "Más vieja" solo protege una fecha con registro en `calHistory`; la de la
  semilla se corrige. Fechas: año 2000–2100, "última" futura rechazada, d/m vs m/d por la
  hoja y, si no hay evidencia, por la próxima + frecuencia. El archivo real vive como fixture
  en `tests/fixtures/f11-plan-anual-2026-09-12.json`: si cambia el formato, agregar su fixture.
- **`_invApplyCalibration(eq, o)` es el ÚNICO escritor de una calibración** (lo usan
  `invCalRegister` y la importación); no duplica fecha+certificado en `calHistory`.
- `_pnProjDetectHeader(grid, fields)` / `_pnProjAutoMap(headers, fields)` aceptan un catálogo
  propio (default `PN_IMPORT_FIELDS`). Reúsalas para cualquier importador nuevo.
- **`invGasReorder(g)` es LA definición del punto de reorden** (el "Comprar" del correo):
  `weeklyPsi / 5 × invGasLeadDays(g) × INV_REORDER_SAFETY(1.3)`. **No reemplaza a
  `invGasIsLow`** — son dos preguntas (¿está bajo? vs ¿hay que pedirlo ya dado lo que tarda el
  proveedor?). Sin ritmo (menos de dos lecturas humanas con caída) es `sinritmo`, nunca `ok`.
  `invGasLeadDays` = `g.leadDays` → `g.reposDays` (semilla) → 44.
- **`invConsumablesReportRows()` es LA definición de los datos del reporte semanal**; la
  pantalla (`invRenderReport`) y el correo (`invConsumablesEmailHTML`, estilos LITERALES — nada
  de `var(--…)` en HTML que sale de la app) solo pintan. `invFuelWeeklyUsage` (PURA) no cuenta
  recargas ni lecturas `auto`.
- **Importar el reporte (`invConsImportOpen`)**: Excel/CSV, pegar (HTML primero: se expanden
  `rowspan/colspan`; TSV corto se alinea por la DERECHA) o imagen. Solo se GUARDA el inventario
  (vía `invAddReading`, `source:'importacion'`) y `leadDays`; lo derivado del correo se muestra
  al lado, nunca se guarda. `invMatchGasByLabel` (PURA) empata especie+concentración leyendo la
  especie ANTES de "balance"; el nombre del correo queda en `g.importAlias`.
- **OCR = respaldo, y así se queda.** Tesseract.js 5.1.1 diferido (`_invLoadTesseract`, versión
  fija en `INV_TESS`), nunca al arrancar. Leer la tabla completa de un jalón cambia dígitos
  plausibles (3300 → 2300): se detecta la cuadrícula (`_invOcrFindGrid`, PURA) y se lee celda
  por celda (PSM 7), releyendo con whitelist de dígitos las numéricas. Sin cuadrícula (foto del
  monitor) cae a renglones y normalmente no reconoce nada — se DICE. Otsu: tinta = gris `<=` umbral.
- **Sync de inventario**: `_fbMergeReadings` es de NIVEL SUPERIOR (estaba anidada en
  `fbMergeAnalyze` y la llamaba `fbMergeExecute`: `ReferenceError` tragado por el live-sync).
  `_fbInvItemDiffers` (contenido) decide el conflicto de un cilindro/tanque y
  `_fbMergeInvItem` lo resuelve SIMÉTRICO (gana `updatedAt`, desempate por contenido, lecturas
  unidas). Todo editor de un cilindro/tanque sella `updatedAt`.
- Utilidad nueva `.u-muted` (color apagado). Antes solo existía `.u-muted-xs`.

## 2.0.0 — Nueva numeración, un solo catálogo y HOY ejecutivo

- **`tpConfigCatalog()` (testplan.js) es LA definición de las configuraciones planeables**:
  `planData` ∪ `allConfigurations` por `desc`, gana la fila de producción; lo que solo está en el
  catálogo sale `_catalogOnly` (total 0). **`tpConfigByDesc(desc)` es LA forma de resolver un
  `desc`** en toda ruta MANUAL del plan (agregar, fijar, duplicar, mover, sustituir, vincular,
  acreditar, etiquetas). Nunca volver a `planData.find(…desc…)` ahí: el Alta ofrecía configs que
  el Plan no veía. **Lo automático sigue sobre `planData` a propósito** (`tpGetAnalysis`, REQ,
  cobertura, generador, Recuperación): el REQ es de producción. Una `_catalogOnly` se DECLARA
  (grupo "📦 … sin volumen" al final, chip en la tarjeta), nunca se mezcla en silencio.
- **Configs manuales = `db.manualConfigs`** (viajan con cop15), no `kia_manual_configs` (queda
  como legado de la migración). `getManualConfigs()` devuelve las vivas; `_saveManualConfigs(lista)`
  recibe la lista viva y reconcilia (sella `updatedAt`, marca `deleted` lo que falte).
  **`manualConfigsUnion` es LA fusión (PURA, simétrica)**; `manualConfigsAfterLoad()` corre en
  `dedupeVehicleIds()` y solo migra códigos que `db` no conoce. Borrar SIEMPRE deja marca.
- **HOY = Pulso → categorías → Lo siguiente.** `labPulseCompute(src)` (panel.js, PURA) es LA
  definición de los 5 indicadores y `labPulseData()` los junta de las definiciones únicas
  (`tpWeekBoardRows`, `tpCoverageSummary`, `pnGetActiveAlerts`, `invGasIsLow`, `invCalSummary`).
  Vive como sección `'pulse'` de `renderLabOverview` (una sola fuente de KPIs); HOY ya no pide
  `kpi`/`pipeline`, el Panel sí. El avance de la semana es contra el COMPROMISO (`planeadas`):
  las no planeadas no inflan lo hecho.
- **`dashNextUp(acts, n)` y `dashCatSummary(acts)` (app.js) son PURAS.** Los recuadros de
  categoría FILTRAN el bloque de abajo (`uiPref('dashOpenCat')`), no se apilan listas.
- **Nunca `data-help` en un `<button>`**: `cascadeInjectTooltips` mete otro `<button>` adentro.
  Por eso el Pulso lleva un solo `?` en su título y `title` en cada recuadro.
- **`./build.sh` publica el número de build en Firestore de producción** (`app/version`, un
  curl al final). Las estaciones ven "hay actualización" aunque el hosting no haya cambiado. Para
  compilar solo para verificar: **`SKIP_PUBLISH=1 ./build.sh`** (2.3.0). **No** usar el truco de
  `HTTPS_PROXY=http://127.0.0.1:9`: curl lee primero `https_proxy` en minúsculas y en el entorno
  de Claude Code publicó de verdad (pasó el 28-sep-2026).

## 2.1.0 — Roles del laboratorio y permisos que sí se cumplen (`js/auth.js`)

- **`AUTH_ROLES` es LA definición de los roles**, de menor a mayor: Practicante < Técnico <
  Especialista / Especialista Sr < Signatario < Assistant Manager / Manager. Las parejas con "/"
  son UN rol.
  - Toda lista de roles sale de ahí (`pnRoles()`). No volver a escribir una lista a mano: había
    tres copias.
  - `AUTH_ROLE_DEFAULT` = Practicante: sin rol o con uno inexistente se cae al MENOR privilegio.
- **Liberar (`test.release`) y aprobar (`test.approve`): solo Signatario y Assistant Manager /
  Manager.** Son idénticos por decisión del laboratorio (`['*']`).
- **`authCan` es SOLO por rol.** La matriz de competencias es registro de capacitación y **no da
  ni quita permisos**. Se eliminó `_authSkillGrants`; el campo `grants` del catálogo ya no tiene
  efecto.
- **No escribir "competencia vigente" (ni vigencia) en textos de roles o permisos.** Es decisión
  explícita del laboratorio: no debe generar preguntas de auditoría sobre una regla que no existe.
- **`AUTH_ROLE_ALIASES` + `_authNormalizeRole`**:
  - traducen los nombres anteriores (Supervisor, Coordinador, Ingeniero) y sus variantes;
  - `_pnEnsureAdminExists` aplica la traducción al roster al arrancar: sella `updatedAt` y audita
    `rol_migrado`;
  - todo rol nuevo o renombrado agrega aquí su alias, o el roster se degrada a Practicante.
- **`AUTH_PERM_LABELS` nombra cada permiso** para la matriz de Datos → Usuarios → Roles y
  permisos. Todo permiso nuevo agrega su etiqueta (`tests/roles.node.js` lo verifica).
- **Todo handler que escribe algo sensible empieza con `authRequire(perm, label)`**
  (`_cascadeGate` en cop15.js). Ocultar el botón es UX, no candado.
  - Ya cubiertos: alta, operación, todo lo de Liberación, borrar vehículos (`test.delete`),
    límites (`regulation.manage`, con auditoría antes/después), catálogo (`config.manage`),
    homologación (`homolog.manage`), juicio CoP, aceptar plan, importar producción, Consumibles,
    exportar auditoría y restaurar respaldos.
  - El autoguardado usa `_cascadeCan`, para no llenar de avisos.
- **Límite declarado**: el candado vive en la app y queda auditado. La base de datos comparte una
  cuenta del laboratorio y no distingue roles; para que la base lo haga cumplir hace falta una
  cuenta por persona. Ronda propia, no resuelta.

## 2.2.0 — Los gases de cada regulación, de la liberación al PDF (`js/cop15.js`, `js/app.js`)

- **`_libGasProfileForVehicle(vehicle)` es LA definición de los gases de un vehículo YA
  liberado** — la usan aprobación (`loadApproval`, `libOnApproverGasChange`,
  `approveAndArchive`), el PDF, `validatePdfCompleteness` e `histOpenCompleteModal`. Orden
  (núcleo PURO `_libPickGasProfile`): perfil **congelado** en `gasResults.liberador.profile` →
  perfil vigente si cubre lo capturado → versión de `REG_PROFILES_RETIRED` que lo cubra →
  derivado de los campos capturados (sin límites). **La captura nueva del liberador sigue sobre
  el perfil vigente**; al enviar se congela con `_libGasProfileSnapshot`.
- **Los perfiles de regulación NO se sincronizan** (`kia_regulations_v1` vive en cada equipo).
  Por eso la aprobación nunca debe releer `getRegulationProfile()`: el aprobador en otro equipo
  veía otros gases, o ninguno y aprobaba sin doble ciego. Sincronizarlos es ronda propia.
- **`_libVerifyReleaseValues(profile, values)` (PURA) es LA regla del liberador**: todo gas con
  límite capturado y ≤ límite. La usan el botón y `submitToApproval` (candado en la capa de
  datos, v23.2); `passedLimits` es su resultado, nunca `true` a secas.
- **`_libVerifyApproverMatch`**: faltante = gas con límite, o gas que el liberador capturó. Un
  informativo que nadie capturó no bloquea.
- **Emisiones sin perfil y sin valores no se aprueban** (antes el botón se habilitaba).
- **Cambiar los gases de un perfil exige**: (1) su versión anterior en `REG_PROFILES_RETIRED`
  (si no, lo liberado con ella se lee con los gases nuevos y sale "incompleto"); (2) una
  migración PURA en `regMigrateProfiles` con guarda versionada en `_regulationsData.migr`
  — `loadRegulations` da prioridad a lo guardado, así que corregir
  `DEFAULT_REGULATION_PROFILES` no llega a ningún equipo que ya tenga perfiles.
- **SULEV 30 = NMOG+NOx combinado ≤ 0.030 g/mi** (campo `NMOGNOx`) + CO ≤ 1.0 g/mi. PM/PN
  **fuera de toda regulación** por decisión del laboratorio. El laboratorio trabaja EURO-5,
  PRE-EURO 7 (Europa) y SULEV 30; los perfiles bajos (EURO-2/4) no se tocaron a propósito.
- `copSpcGases` agrega sin límite los campos con datos que el perfil ya no tiene: una serie
  histórica no desaparece porque el perfil cambió.

## 2.3.0 — La nube avisa antes de llenarse (`js/firebase-sync.js`)

- **Cada módulo viaja como UN documento** (`stations/KIA-EMLAB/{col}/current`) y un documento
  de Firestore tiene tope duro de 1 MiB. Con 42 vehículos, COP15 ya pesaba ~753 KB y **las
  firmas (PNG en base64 dentro de cada vehículo) son ~95 % de ese peso**. Cuando un módulo pasa
  el tope, `fbPush` deja de subirlo: el dispositivo sigue guardando local y los demás no ven
  nada. La solución de fondo es un documento por vehículo (**cambia el formato compartido →
  MAYOR**, todos los equipos actualizan el mismo día). No mover las firmas a otra colección
  sin eso: un equipo con código viejo vería vehículos sin firma y, en un empate de fusión,
  podría quedarse con la copia sin firma y propagarla. *(Hecho en 2.9.0 SIN día único: cada
  documento lleva el vehículo entero —firmas incluidas— y la copia completa se sigue escribiendo
  para los equipos viejos; ver 2.9.0.)*
- **`fbFirestoreDocSize` / `fbFirestoreValueSize` son LA definición del tamaño** (reglas de
  "Storage size calculations"; reproduce el ejemplo oficial de 147 bytes). **Nunca volver a
  medir con `JSON.stringify(x).length`.** `fbModuleDocBytes(col, data)` = el documento que
  escribe `fbPush`; `FB_DOC_SAFE_BYTES` (1 000 000) deja ~48 KB de margen.
- **`fbSyncCapacity()` es LA definición de la capacidad** — memoizada (60 s o hasta el
  siguiente `data:saved`) porque `pnGetActiveAlerts` corre en cada render. `fbVehicleWeight`,
  `fbCapacityRows`, `fbCapacityLevel` son PURAS. `fbSyncAlerts()` es la fuente de
  `pnGetActiveAlerts` para `Sincronización` y `Respaldo` (guarda `typeof`: firebase-sync carga
  después de panel). Un bloqueo por tamaño queda en `fbSync.sizeBlocked[col]` y el aviso sale a
  lo más cada 10 min.
- **Respaldo formato 2**: `backups/{fecha}` es el índice y **se escribe AL FINAL** (su
  existencia con `complete:true` = respaldo completo); los datos van como JSON en
  `backups/{fecha}/parts/{run}__{col}__{i}`. `run` separa dos equipos respaldando el mismo día
  (el índice apunta a una corrida; `_fbBackupPruneRuns` borra las demás). **`fbBackupAssemble`
  lanza si falta un fragmento: restaurar medio módulo es peor que no restaurar.** El formato 1
  (datos dentro del índice, hasta 2.2.0) se sigue leyendo en `_fbBackupLoad`.
- Los primitivos `_fbBkSet/Get/List/Delete` van por SDK y caen a REST (`_fbBugsSdkOrRest`),
  como los `fbBugs*`. `_fbBkErrText` traduce el error a algo que diga qué hacer — un técnico
  nunca debe leer "Failed to fetch".
- **`fbBackupCheck` espera `fbSync._pullCompleted`**: antes corría al conectar, en paralelo al
  pull, y podía respaldar un estado a medio fusionar.
- `fbBackupRetention(dates, today)` (PURA): diarios 30 días, luego el PRIMERO QUE EXISTA de
  cada mes hasta un año (no "el día 1": un día sin equipo encendido no tiene respaldo).
- **Toda clave nueva de un módulo sincronizado debe caber en el presupuesto del documento.**
  Antes de guardar algo pesado en `db`/`tpState`/`invState` (imágenes, archivos, exportaciones
  crudas), mirar Datos → Sistema → Capacidad. Lo pesado va en su propia colección (patrón
  Archivos/Bugs), nunca dentro del documento del módulo.
- `_pnStorageEntryFor` revisa **claves exactas antes que prefijos** (el prefijo `kia_fb_` se
  quedaba con `kia_fb_prerestore_snapshot`). Registro nuevo: `kia_fb_backup_status/cleanup/warned`.
- **Los vehículos guardan `registeredAt`**, no `timestamp`/`createdAt`. `_pnVehicleDate(v)` es
  la forma de leer la fecha de alta. Los vehículos **no se purgan por antigüedad** (son
  evidencia y, sin tombstone, el sync los traería de vuelta).
- **Candado del F05 — `tests/f05.e2e.js`**: genera el PDF real (reloj, zona
  `America/Mexico_City` e idioma congelados), quita CreationDate/ModDate/ID y compara la huella
  con `tests/fixtures/f05-golden.json`. Detecta un solo byte de diferencia. **Solo se regenera
  (`F05_UPDATE=1`) cuando el laboratorio aprueba un cambio al formato.**
- **Las reglas de `firestore.rules` NO están en producción** (verificado 28-sep-2026: una
  lectura sin sesión de `stations/KIA-EMLAB/*/current` responde 200). El paso de CI que las
  publica recibe 403 desde siempre y `continue-on-error` lo pintaba en verde; ahora deja
  anotación de error. Hasta que se publiquen, **nada que dependa de reglas protege nada** (p. ej.
  el historial solo-crear de la ronda de auditoría). Antes de publicarlas, confirmar que todos
  los equipos entran con la contraseña del laboratorio (proveedor `password`).
- **El workflow de PR compila con `SKIP_PUBLISH=1`**: antes cada push a un PR publicaba su build
  en `app/version` de producción y todas las estaciones veían "hay actualización".

## 2.4.0 — ✏️ Corregir alta (`js/cop15.js`)

- **`vehicleCorrectAlta(id, change, motivo, sig)` es LA forma de cambiar el VIN o la
  configuración de un vehículo registrado.** Nunca asignar `v.vin`/`v.config`/`v.configCode` a
  mano: lo que depende del vehículo (evidencia del plan, filas del plan, mesa CoP, usageLog, soak)
  quedaría apuntando al dato viejo. `vehicleAltaCorrectionPlan` (PURA) decide etapa, permiso,
  firma y bloqueos; el modal y la capa de datos usan la misma.
- **Reglas por etapa**: abierto → `test.register`, sin firma · enviado a aprobación →
  `test.release` + firma; si cambia la regulación, regresa a `ready-release` (borra captura y
  firma del liberador, escribe `returnHistory` + `pendingReturn`, como `returnToReleaser`) ·
  archivado → `test.retro_edit` + firma; **cambiar la regulación se bloquea**: el resultado se
  juzgó con el perfil congelado (2.2.0) de la regulación anterior y el F05 citaría otra.
  La regulación efectiva respeta `regulationOverride`.
- **Cambiar un VIN = marca `kind:'vin-corregido'`** (id + VIN viejo) en `db.deletedVehicles` +
  `vehicle.vinChanges[{from,to,at,by}]`. El sync empareja vehículos por VIN, así que la copia vieja
  llega como "otro vehículo" y la marca la retira en `dedupeVehicleIds` (que aplica marcas ANTES
  de reparar ids duplicados — no invertir ese orden). **`vehicleIsTombstoned` ignora una marca
  `vin-corregido` si el vehículo volvió a ese VIN después**: sin eso, corregir la corrección borra
  el vehículo en los demás equipos (reproducido en `livesync.node.js`).
- La evidencia NO se crea ni se borra al corregir: se reasigna (`tpOnVehicleAltaCorrected`). Las
  filas del plan que acredita se re-evalúan con `_tpConfigDiffs` (la misma de
  `tpLinkVehicleToItem`): sustitución si difiere de lo planeado, se quita si ahora coincide.
- **Mesa CoP**: al cambiar de familia salen las filas `source:'auto'` de la familia anterior;
  las `manual` se quedan (las decide una persona). **`copState.saved` no se toca nunca.**
- Los cambios van a la línea de tiempo con la forma `data.modified = [{campo, antes, despues,
  razon}]`, que `histShowTimelineModal` ya pinta como tabla. `campo` es el nombre legible
  (`ALTA_CORR_FIELD_LABELS`); la columna original viaja en `key`.

## 2.5.0 — Importar la prueba de STARS VETS (`js/vets.js`)

- **El `.xlsx` de VETS se lee con un lector propio** (ZIP + `DecompressionStream('deflate-raw')`),
  no con SheetJS: SheetJS viene de un CDN y la liberación no puede depender de internet. `vetsReadWorkbook(u8, hojas, inflate)` recibe el descompresor inyectado (Node usa
  `zlib`) y solo lee `VETS_SHEETS`. El archivo pesa ~1 MB; nunca se guarda.
- **Se lee SIEMPRE por nombre de campo y unidad, nunca por posición.** Las hojas visibles son el
  reporte y cambian de acomodo entre México y Europa; las ocultas (TestDetails, CycleResults,
  CustomFields, …) tienen renglón 1 = campo, 2 = unidad, 3+ = datos en los dos. `vetsTable(grid)`
  busca la columna sin distinguir mayúsculas (STARS escribe `BagNOxRegulated` y
  `BagNOXRegulated`). **`vetsExtract(sheets)` (PURA) es LA definición** del registro de una prueba.
- **Gases**: columna `Bag<Gas>Regulated` primero, la cruda después; su unidad es la de la hoja
  (g/mi, g/km, mg/km). **`vetsGasValue(rec, campo, unidad)` es LA conversión** a la unidad del
  perfil (`GAS_UNIT_FACTORS`); una unidad desconocida devuelve `null`, nunca un número inventado.
  El campo del perfil se normaliza (`NMOGNOx` → `NMOGNOX`).
- **Dinamómetro**: Target ← `Highway.RoadLoadCoefficientA/B/C`, Dyno ← `Dyno.RoadLoadCoefficient*`,
  ETW ← `Target.EffectiveInertia`; `vetsToSI` pasa lbf, lbf/mph, lbf/mph² y lb a SI (lo que guarda
  Operación).
- **El logger OBD (`OBD II Vehicle Info Logger`) escribe cada variable con su propia marca de
  tiempo** (microsegundos de diferencia dentro de una misma lectura): agrupar por tiempo exacto
  parte la lectura y pierde el VIN del ECU. Se toma el último valor no vacío de cada variable.
- **OBFCM: la exactitud es la que calcula VETS** (`OnBoardFuelConsumedAccuracy`, unidad `%`). No
  recalcularla: el signo de VETS es (medido − OBFCM)/OBFCM y la app no debe reinterpretar la
  norma por su cuenta. En el ejemplo real vale −0.0256 %, no −2.56 %.
- **Verificaciones (Limit Checks)**: definición en `PostTestMonitoredLimits`, resultado en las
  banderas `<Nombre>Pass` de `CycleLimitResults` / `SampleLimitResults`. Los FAIL frecuentes son
  verificaciones mal configuradas en VETS, así que la app **no decide sola**: `pnState.vetsChecks`
  (`{id: nombre, level, reason, by, timestamp}`) guarda Importante / Informativa / Desacreditada
  para todo el laboratorio; el pull del panel la fusiona con `_fbMergeByIdNewest` (gana la más
  reciente). Clasificar al liberar = `test.release`; cambiarla en Regulaciones = `regulation.manage`.
- **`vetsBlockers(view, decisiones)` (PURA) es EL candado** del botón y de `vetsApply` (capa de
  datos): VIN de otra prueba, prueba ya adjunta a otro vehículo, VIN distinto sin justificación,
  verificación sin clasificar, desacreditar sin motivo, Importante sin justificar.
- **`vetsApply` NO envía a aprobación ni toca `gasResults`**: llena la captura del liberador en
  pantalla y los campos de `testData` (dinamómetro, fecha). El liberador firma como siempre; el
  doble ciego no cambia. Si ya había un valor distinto se queda salvo que el liberador lo marque.
  Rechaza `pending-approval`/`archived` (para esos está 🔎 Comparar, que no modifica valores).
- **`vehicle.testData.vets` es un RESUMEN** (< 4 KB, `vetsSummary`): el documento de vehículos
  tiene tope (2.3.0). La copia completa va a `stations/KIA-EMLAB/vets/{testRef}` con `_fbBkSet`
  (solo con la sincronización encendida). `loadRelease` precarga la captura desde el resumen con
  `vetsGasValuesFor` cuando el liberador todavía no tiene valores.
- **El Test Reference de VETS (`Entity.ID`) acredita a UN vehículo** (`_vetsDuplicate`).
- `vetsVinCheck(alta, archivo, ecu)` usa `vinCheckDigit` (cop15.js, 2.4.0) cuando no hay ECU.
- Los fixtures `tests/fixtures/vets-*.json` son las hojas de dos exportaciones reales extraídas
  con un lector independiente (Python). Un formato nuevo de VETS = agregar su fixture.
- `.modal-btn-confirm:disabled` por fin tiene estilo: todos los diálogos con botón deshabilitado
  se veían activos.

## 2.6.0 — Historial de cambios inmutable (`js/app.js`, `js/firebase-sync.js`)

- **Cada evento es un documento de `stations/KIA-EMLAB/auditlog/{id}` y SOLO SE CREA.** Se escribe
  por REST `documents:commit` con `currentDocument: {exists:false}` (la base rechaza pisar uno
  existente) y `updateTransforms: serverTs ← REQUEST_TIME`. **Nunca escribir en `auditlog` con
  `set`/PATCH sin precondición**: con las reglas publicadas sería un `update` denegado y la bandeja
  se atoraría. `fbAuditCommitWrites` (PURA) es LA forma de armar esas escrituras.
- Un commit es **atómico**: si UN evento del lote ya existía, falla entero. `_fbAuditSend` entonces
  va uno por uno y cuenta como entregado lo que responde ALREADY_EXISTS / FAILED_PRECONDITION /
  409 (ya estaba: lo subió un intento anterior).
- **Primero la bandeja** (`kia_audit_outbox`), después la red. `auditLog` guarda cadena y bandeja
  **en el momento** (no con el debounce del caché): si el equipo se apaga, lo peor es un hueco
  visible, nunca un `seq` repetido. El caché `kia_audit_trail` sigue recortado a 2 000 / 90 días:
  ya no es la fuente, solo lo que pinta la pantalla.
- **Cadena por equipo**: `device`, `seq`, `prev` (huella del anterior del MISMO equipo), `hash`
  (`sha256Hex(auditCanonical(e))`, que excluye `hash`, `serverTs` y campos `_*`).
  **`auditVerifyChain(events)` (PURA) es LA verificación**: huecos, editados, cadena rota, números
  repetidos. Solo juzga el tramo que recibe (el primero de cada equipo no tiene con quién
  compararse). Un evento sin `v:2`/`seq` es heredado: se cuenta aparte, no es error.
- **No es una firma.** Quien tenga el código puede recalcular una cadena entera; lo que impide
  reescribirla son las reglas (solo-crear) — que **siguen sin publicarse** (ver 2.3.0). No
  presentar la cadena como prueba criptográfica.
- `sha256Hex` es propia y síncrona porque `auditLog` es síncrona y la llaman ~150 sitios;
  `crypto.subtle` es asíncrona. Verificada contra `crypto` de Node (acentos, emoji, bloques largos).
- **Toda acción crítica pasa `opts.before`/`opts.after`** (objetos chicos). Ya: límites
  (`_pnRegGasMap`), roles (`pnOpUpdate`), aprobación, devolución, `retro_edit`, `alta_corregida`,
  política VETS. Acción crítica nueva = con antes/después.
- **`_fbAuditStation()`** (nunca `fbSync.stationId` a secas): el flush puede correr antes de que la
  conexión fije la estación y escribiría en `stations//auditlog` (lo encontró el E2E).
- **Convivencia**: `audit/current` se sigue empujando como ESPEJO para equipos sin actualizar y su
  pull se sigue uniendo por id; `fbAuditQueueLegacy` sube lo que no tenga cadena, marcado
  `migrated`, tras consultar (solo el campo `id`) qué ya subió otro equipo. Retirar el espejo es
  parte de 3.0.0.
- Lo consultado por rango vive en memoria (`auditSetCloudRange`) y se ve con `auditGetView()`;
  **no entra al caché** (inflaría el espejo). Lo reciente de la nube sí (`auditMergeIntoCache`).
- `auditModGroup(mod)` (panel.js) agrupa códigos de módulo para el filtro: los llamadores usan
  `tp`/`testplan` y `pn`/`panel` para lo mismo.

## 2.7.0 — Límites de regulación compartidos (`js/app.js`, `js/firebase-sync.js`, `js/panel.js`)

- **Los perfiles SÍ se comparten desde 2.7.0** (lo que 2.2.0 decía "no se sincronizan" dejó de
  ser cierto), pero NO como un módulo más del sync: por **versiones publicadas**. La vigente vive en
  `stations/KIA-EMLAB/settings/regulations`; cada publicación CREA `regversions/v{n}` en el mismo
  commit con `currentDocument.exists=false`. Esa precondición es el candado de concurrencia: si
  dos equipos publican la n a la vez, el segundo falla (`_fbAuditAlreadyThere`) y se le pide revisar.
- **`regSyncState(local, shared)` (PURA) es LA definición** del estado de un equipo. La base es
  `_regulationsData.shared = {version, hash}` (la última versión que este equipo adoptó o
  publicó); "editado localmente" = la huella actual ≠ la de esa base. **Solo `atrasado` se
  adopta solo** (sin cambios propios, versión nueva). `distinto` (nunca conciliado), `conflicto`
  y `cambios-locales` los decide alguien con `regulation.manage`. **Nunca "gana el más reciente"**
  para límites: deciden PASA/FALLA.
- **`regProfilesHash` usa la forma canónica** (`regProfilesCanonical`: nombre, gases, unidad,
  límite, captura distinta de la unidad) — sin fechas ni orden. Todo campo nuevo de un perfil que
  cambie un juicio debe entrar ahí o dos equipos "iguales" juzgarían distinto sin aviso.
- **`regAdoptShared` conserva `migr`** (guardas locales de migración) y audita antes/después.
  `fbRegPublish` audita `regulacion_publicada` con antes/después (`regProfilesLimitMap`).
- **Con `shared` puesto, `loadRegulations` ya NO reinyecta perfiles de fábrica faltantes**: el
  conjunto del laboratorio manda. Sin esa excepción, un equipo que adoptó una versión sin SULEV 30
  se vería "distinto" para siempre.
- Editar/borrar en el editor de Regulaciones llama `pnRegAfterLocalEdit` → publica la versión
  siguiente si el laboratorio ya comparte límites y no hay conflicto; si no, lo dice y queda en la
  tarjeta. La primera publicación es siempre explícita (con motivo).
- La pestaña `pn-regulations` se conserva en caché: `pnSwitchTab` repinta la tarjeta y vuelve a
  consultar (`pnRegSharedRefresh`) al entrar, si no mostraría la versión de la visita anterior.
- **Siguen existiendo `REG_PROFILES_RETIRED` y el perfil congelado del liberador (2.2.0)**: lo ya
  liberado se lee con los límites con que se liberó, sin importar versiones posteriores. La copia
  congelada ahora lleva `labVersion` (o null si ese equipo no coincidía con el laboratorio).

## 2.8.0 — Revisión dirigida (`js/review.js`)

- **`reviewFlowFor(vehicle)` (PURA) es LA definición del flujo de aprobación**: `'dirigida'` solo
  si `vehicle.reviewFlow === 'dirigida'` **y** hay `testData.vets.testRef`; todo lo demás es
  `'doble-ciego'`. La usan `loadApproval`, `approveAndArchive`, `getNextStep` y la nota de
  Liberación. Nunca decidir el flujo por la fecha de hoy ni por la configuración vigente.
- **El sello se pone en el Alta** (`saveNewVehicle`, `reviewFlowSealFor(settings, registeredAt)`)
  y su **ausencia significa doble ciego** (opt-out, patrón de `verified` en v20): los vehículos
  existentes no se migran y un equipo con código viejo no puede "ascender" a nadie. Un vehículo
  termina con las reglas con las que empezó: desactivar la revisión dirigida NO quita sellos.
- **`reviewBlocks(vehicle, ctx)` es PURA**: todo lo externo llega en `ctx` (perfil congelado,
  otros vehículos, reposo requerido, inercia ICMS, `vetsVinCheck`, conversión de gases,
  plausibilidad). `reviewContextFor(vehicle)` arma el `ctx` real. Un ítem `hard` en rojo
  (gas sobre el límite, prueba duplicada, VIN de otra prueba, sin perfil) **no se acepta**: solo
  devolver.
- **`reviewReady(blocks, marks)` (PURA) es EL candado**: todo bloque aplicable marcado, ámbar/rojo
  con justificación ≥ 5, ningún rojo duro. `reviewApprovalCheck` lo corre en `approveAndArchive`
  contra el `db` de ese instante (si el vehículo cambió por sync, un bloque que pasó a ámbar exige
  justificación aunque ya estuviera marcado). Las marcas viven en memoria (`_reviewMarks`) y se
  borran al devolver al liberador.
- En revisión dirigida `gasResults.aprobador.values` = copia de los del liberador (SPC/CoP leen
  "aprobador→liberador"), con `method:'revision-dirigida'` y `matchedLiberador: null` —
  **nunca `true`**: no hubo doble ciego y el registro no debe afirmarlo.
- Activación en `pnState.reviewFlow = {active, since, procRef, by, at}` con permiso
  `regulation.manage`; la fecha efectiva no puede ser anterior a hoy. El pull del panel se queda con
  la de `at` más reciente (no `Object.assign` a ciegas).
- El F05 no lee nada de esto: `tests/f05.e2e.js` lo sigue fijando.

## 2.9.0 — Un documento por vehículo (`js/firebase-sync.js`)

- **Cada vehículo vive en `stations/KIA-EMLAB/vehicles/{fbVehDocId(v)}`** (`json` = el vehículo
  entero, más `vin`, `id`, `rev`, `deleted`, `writer`, `serverTs`). El id sale de `vehicle.id`,
  nunca del VIN. Lo que no es vehículo va en `cop15meta/current` (`fbVehMeta`, lista CERRADA
  `FB_VEH_META_KEYS`) en el MISMO commit — es lo que escucha el listener de los demás equipos.
  **Nunca meter en la meta algo propio de cada equipo** (`lastId`, `version`): dos equipos se
  re-escribirían la meta y se despertarían el uno al otro sin fin (lo atrapa `vehsync.node.js`).
- **`fbVehiclesSync()` es LA forma de sincronizar vehículos: traer y DESPUÉS subir**, un ciclo a
  la vez. Nunca subir sin haber fusionado antes lo de la nube. `fbVehiclesSyncSoon()` lo pide con
  debounce; lo llaman el gancho de `saveDB`, el listener de `cop15meta` y el final de
  `fbPullApply`. Sin listener (REST, file://) hay un ciclo cada 5 min con la app visible.
- **`fbVehPushPlan(vehicles, tombs, known)` (PURA) decide qué subir**: lo que la nube no tiene
  por `_rev`. Por eso **`_rev` tiene que estar al día** (lo sella `saveDB`/`stampRevisions`, lo
  inicializa `revInitMissing` al cargar): un vehículo mutado sin `saveDB()` no se sube.
- **La consulta es incremental** por `serverTs` (hora del servidor) con 5 min de relectura hacia
  atrás; sin marca de agua o sin vehículos locales se trae todo — una siembra nunca parte de una
  lista incompleta.
- `_fbPullMergeModule(col, remote, pulled, {noPushBack, noHistory})`: un remoto PARCIAL no debe
  disparar `_fbPushBack` (siempre "faltaría" algo), y un ciclo frecuente no escribe fotos en
  `kia_merge_history`.
- **`cop15/current` sigue escribiéndose como COPIA para los equipos sin actualizar.** Si ya no
  cabe, en un equipo 2.9.0 no hay toast; la alerta habla de los equipos viejos (`r.legacy` en
  `fbSyncCapacity`). Retirarla —y el espejo `audit/current`— es la 3.0.0, cuando no quede ningún
  equipo anterior.
- Toda clave nueva de `db` que deba verse en todos los equipos: a `FB_VEH_META_KEYS` **y** a la
  unión de `fbMergeExecute` (como `deletedVehicles` y `manualConfigs`).

## 2.10.0 — Nada falla en silencio (`js/app.js`, `js/bugreport.js`, `build.sh`)

- **`uiExplainDisabled(btn, motivo)` es LA forma de deshabilitar un botón de acción** (motivo
  vacío = habilitado). No volver a escribir `btn.disabled = cond` en un botón con candado: el
  técnico toca, no pasa nada y lo reporta como "no sirve". El motivo va en `data-why` + `title` y
  lo muestra un `pointerup` en el documento (un `click` sobre un control deshabilitado no llega).
- **Un error tras un toque (≤ 4 s) avisa con "Reportar"** (`_uiErrorNotice`, a lo más cada 10 s);
  sin toque reciente solo se registra. `bugIsNoise` (PURA) filtra red, ResizeObserver,
  extensiones y el `INTERNAL ASSERTION FAILED` del SDK. No prometer en el aviso qué se guardó: no
  se sabe.
- **El mapa de líneas del bundle depende de que NADA cambie el número de líneas del JS después de
  `// @@module`.** El quitado de `console.*` conserva los saltos a propósito; todo paso nuevo de
  `build.sh` que reescriba el JS debe hacerlo igual, y el mapa se escribe al FINAL (después de
  jsPDF y Alpine), en una sola línea. `tests/bugreport.node.js` lo vigila.
- El reporte guarda la ubicación ya traducida (`ctx.where`, `errors[].file/fileLine`), nunca la
  cadena cruda: la cola `kia_bug_queue` tiene tope. Los pasos previos (`window._bugCrumbs`) son
  solo la etiqueta del botón, con VINs enmascarados — **nunca valores de un campo**.

## 2.11.0 — Bienvenida sin parpadeo (`js/app.js`, `js/auth.js`, `index.html`)

- **`#auth-overlay` es la bienvenida Y el acceso**, visible desde el HTML (nunca se crea con JS:
  mientras el teléfono lee 3 MB de JS, lo que no está en el HTML no existe y se veía la app cruda).
  **Nunca volver a tocar `overlay.style.display`**: todo pasa por **`bootStage(etapa, info)`**
  (`arranque → pin → entrando → lista`; `bootStageAllowed` es PURA). Un `style` en línea le
  ganaría a las clases `is-leaving`/`is-gone`.
- Todo camino que termina en sesión pasa a `entrando` y el que termina de inicializar a `lista`.
  Algo nuevo que pida el PIN (bloqueo, cambio de usuario) llama `authShowLogin()`, que pasa a `pin`.
- **Una barra con % no se repinta mientras la inicialización ocupa el hilo**: la de la bienvenida
  es indeterminada y se mueve con `transform` (compositor). No volver a una barra de porcentaje.
- La salida se retira en `transitionend`, nunca con un reloj fijo (en un teléfono ocupado el reloj
  gana a la transición y el fundido se vuelve un corte).
- `manifest.json` `background_color` = `--bg`: es la pantalla nativa con la que Android abre la PWA.

## 2.12.0 — El error va en el campo (`js/app.js`, `js/cop15.js`)

- **`uiInvalid(el, msg)` es LA forma de rechazar un formulario por un campo**: `return
  uiInvalid(el, '…')` en el validador. **No volver a validar con `showToast(..., 'error')`
  cuando el problema es UN campo**: el toast se va y en el teléfono el campo queda lejos. El toast
  se queda solo para resúmenes y para lo que no tiene campo.
- El mensaje va con `role="alert"` y `aria-describedby`; el campo con `aria-invalid="true"` (el
  CSS pinta borde + ⚠: el color solo no basta). Se limpia con `input`/`change`.
- Un `<select data-chips>` está OCULTO: marcarlo pinta sus fichas, y enfocarlo debe enfocar una
  ficha (`uiFocusField`, `cascadeGoToField`). Enfocar el `<select>` no hace nada.
- **`cascadeOpenInOperation(vehicleId, fieldId)`** para ir a Operación desde otra pantalla. La
  pestaña es `data-tab="seguimiento"`, no "operacion".
- Todo faltante que venga de `PDF_REQUIRED_FIELDS` trae `refId`: una lista de faltantes debe
  llevar al campo, nunca solo nombrarlo.

## 2.13.0 — Operación en tarjetas (`js/opcards.js`)

- **Las tarjetas son los campos de siempre, en su lugar.** Nunca mover (reparentar) un campo de
  Operación fuera de `#op-content`: el autoguardado, `smartFormUpdateBadges` y los cálculos
  derivados escuchan `input`/`change` ahí, y fallarían EN SILENCIO. `body.op-cards` esconde el
  resto; `.oc-current` es la tarjeta visible.
- Una tarjeta = `OP_CARD_SELECTOR` (`.form-group`, `.etw-box`, `.target-row`,
  `[data-card-group]`, `#soak-timer-panel`) sin anidar. Para juntar campos en UNA tarjeta, marcar
  su contenedor con `data-card-group` (+ `data-card-title`), como los DTC. **Todo campo nuevo de
  Operación aparece solo como tarjeta** si vive en un `.form-group`.
- Los obligatorios salen de `PDF_REQUIRED_FIELDS` (mismo `refId`): no hay otra lista.
- Deslizar SOLO navega. No agregar un gesto que guarde o decida.
- Todo camino que saque de Operación debe salir del modo (`opCardsExit({keepPref:true})`): ya lo
  hacen `switchPlatform`, las pestañas de Pruebas y `opCardsAdvance` al ir a Liberación.
- Orden de carga: `… homolog.js → vets.js → review.js → opcards.js → bugreport.js`.

## 2.14.0 — ¿Se guardó? ¿Lo ven los demás? (`js/firebase-sync.js`)

- **`fbVehStateOf(v, known, st)` (PURA) es LA definición del estado en la nube de un vehículo**
  (`nube | por-subir | error | sin-sync`) y `fbVehStateLabel` su texto. Todo indicador nuevo de
  "¿se subió?" la usa; no volver a comparar `_rev` contra `known.docs` por fuera.
- **Cuándo y desde qué equipo** sale del documento de la nube (`serverTs`, `writer`) y vive en
  `kia_fb_veh_known.info`. **Nunca agregar al vehículo un campo de estado de sync**: cambiaría su
  huella (`_rev`) y lo re-subiría en cada ciclo.
- Un chip se pinta con `fbVehChipHTML(v, {compact, quiet})` y se actualiza solo
  (`fbVehChipsRefresh` por `data-veh-cloud`): no guardar referencias al elemento.
- Registro de equipos: `devices/{FB_DEVICE_ID}` (`fbDeviceBeat`). Un equipo anterior a 2.14.0 no
  se registra; `_fbWriterSeen` lo conoce por lo que escribe. **`fbDevicesView(...).blockers3` es
  lo que decide cuándo se puede hacer la 3.0.0** (retirar `cop15/current` y `audit/current`).
- Clave nueva `kia_fb_devices` (caché, en `PN_STORAGE_REGISTRY`).

## 2.15.0 — Avisos de relevo (`js/handoff.js`)

- **`handoffEventsFor(prev, next, user)` (PURA) es LA definición de un aviso de relevo**
  (aprobar / devuelto / aprobado). Todo aviso nuevo "te toca a ti" se agrega ahí, no con un
  `showToast` suelto en el flujo.
- **Un aviso nunca es de uno mismo**: se filtra por quién hizo el cambio con la identidad de la
  SESIÓN (`signatures.*.sessionUserName`, `pendingReturn.by`), nunca por el nombre escrito en la
  firma. Por eso da igual si el cambio llegó por la nube o se hizo aquí.
- **La foto base se toma al cargar el archivo** (`db` ya está leído): si se tomara al primer
  cambio, lo que llega de la nube al conectar no avisaría.
- Los ids de aviso son estables (tipo + vehículo + marca de tiempo del cambio) y `kia_handoff_log.seen`
  evita repetirlos. **El centro de notificaciones habla por `id`, nunca por posición** (regla de v23).
- **La campana cuenta solo lo accionable** (avisos de relevo + errores/advertencias sin leer).
- Orden de carga: `… review.js → opcards.js → handoff.js → bugreport.js`.

## 2.16.0 — Cada rol ve lo suyo (`js/app.js`)

- **`UI_TAB_VIEW` es LA definición de quién VE cada pestaña** (`{perms, label, why}`, basta con
  uno) y `uiTabVisibleFor(role, tabId, has)` (PURA) la forma de preguntar. Lo que no está en
  `UI_TAB_VIEW` lo ven todos. **Toda pestaña nueva que solo sirva a quien tiene un permiso se
  agrega ahí** (y `tests/roles.node.js` verifica que exista y que su permiso esté en
  `AUTH_PERM_LABELS`).
- **Se oculta lo que no se puede usar, nunca un dato que se necesita leer.** Y ocultar es UX: el
  candado sigue siendo `authRequire` en la capa de datos.
- Un enlace a una pestaña oculta **explica** (`uiTabExplainHidden`) en vez de abrir: el
  envoltorio de `xxSwitchTab` en `uiTabGroupsInit` lo intercepta. Un atajo fuera de las barras
  (como el 🕘 del topbar) lleva `data-needs-tab="<tabId>"` y se oculta solo.
- `uiTabRolesApply()` se llama desde `authUpdateUI` y `authRefreshCurrentRole`: todo código que
  cambie el rol de la sesión pasa por ahí.

## 2.17.0 — Arranque rápido

- **Medir antes de optimizar**: `bootMark(paso)` (app.js) cronometra `initializeSystem` en
  `window._bootMarks`. `tests/perf.e2e.js` es el presupuesto:
  - escenario: bundle de producción, 427×840, CPU ×4, ~1.4 MB de datos realistas;
  - HOY ≤ 2.5 s;
  - primera visita a Datos ≤ 2.5 s.

  **El número solo baja**: si una ronda lo rompe, se arregla la ronda.
- **`pnStorageScan()` está memoizado** (se invalida con `data:saved` y
  `pnStorageScanInvalidate()`). Se cumplen tres reglas:
  - todo código que borre claves de localStorage llama a `pnStorageScanInvalidate()`;
  - una decisión que dependa del espacio libre justo antes de escribir usa
    `pnStorageScan({fresh:true})`;
  - **nunca medir con `new Blob([...]).size`**: cada Blob viaja al proceso del navegador. Usar
    `pnUtf8Len`.
- **El panel Alpine de Datos (`#pn-alpine-root`) lleva `x-ignore` y se arma en la primera
  visita** (`pnAlpineEnsure`). Toda ruta nueva que muestre contenido Alpine de Datos debe pasar
  por `pnSwitchTab` o `switchPlatform('panel')`, que ya lo llaman. Ningún paso del arranque debe
  armarlo: `tests/perf.node.js` lo verifica en CI.
- **Una binding de Alpine que llama a una función se evalúa en cada `_bump()`**. Lo caro va
  memoizado (patrón de `pnStorageScan`), o cada guardado lo paga N veces.

## 2.17.1 — VETS: exportación con solo el reporte visible (`js/vets.js`)

- **Hay exportaciones de VETS sin las tablas de datos** (traen TestDetails y el reporte visible,
  pero no CycleResults, CustomFields, límites, Entity ni OBDIIResults). `vetsExtract` pasa a
  `vetsExtractFromReport` y el registro lleva `source: 'reporte'`. **La regla de 2.5.0 sigue
  valiendo con un matiz**: con tablas de datos se lee por nombre de campo; sin ellas, el reporte
  visible se lee por **etiqueta** (`vetsReportValue`, `vetsReportBlock`, `vetsReportChecks`),
  nunca por la posición de la celda.
- **El logger OBD trae un bloque por módulo** (`S09EcuNumber`). CALID/CVN/VIN salen del módulo
  del motor (`ECUNAME` con ECM/Engine) o, sin nombre, del de menor número. Nunca "el último
  valor de la hoja": en un 48V es la batería.
- Un formato nuevo de VETS = su fixture en `tests/fixtures/` extraído con un lector
  independiente (ya hay tres: MX FTP75, EU WLTC con tablas, EU WLTC solo reporte 48V).

## 2.18.0 — Adjunta el Técnico, decide el liberador (`js/vets.js`, `js/auth.js`)

- **`test.vets` (Técnico, Especialista) es adjuntar; `test.release` es decidir.** Adjuntar llena
  datos. Clasificar una falla para el laboratorio o justificar una Importante es decisión del
  liberador (acuerdo del laboratorio) y NO viaja con `test.vets`.
- **`vetsPendingDecisions(summary, policy)` es LA definición de lo pendiente.** Un `checksFail`
  con `level: null` es "por decidir", no "Importante": todo consumidor que pinte niveles debe
  distinguirlo (la Revisión dirigida ya lo hace). La política vigente resuelve sola lo que alguien
  clasificó después.
- **El candado va en la capa de datos**: `vetsApply` recalcula `vetsCanDecide()` y descarta
  decisiones que lleguen sin `test.release`; `vetsDecideApply` pide `test.release`;
  `submitToApproval` no envía con pendientes (después de los candados de F05 y checklist).

## 2.19.0 — El checklist lo llena quien retiró los objetos (`js/cop15.js`, `js/auth.js`)

- **`test.checklist` (Técnico, Especialista) es marcar el checklist; `test.release` es
  confirmarlo.** La confirmación es la firma del liberador en `submitToApproval`, que congela el
  checklist en la línea de tiempo. Esto matiza la regla de v23.3 ("lo afirma el liberador con
  su firma"): cualquiera con el permiso MARCA, solo el liberador AFIRMA. La app sigue sin
  autollenar un "Retirado"/"Adjunto".
- Preparar la liberación (VETS, checklist) y liberar son permisos distintos a propósito: un
  permiso nuevo del mismo tipo va separado, no se cuelga de `test.release`.

## 2.19.1 — El motivo de un botón bloqueado es el de QUIEN lo toca

- **Si la sesión no tiene el permiso de la acción, ése es el motivo, antes que cualquier dato
  faltante.** Decirle a un Técnico "decide la falla de VETS" (paso del liberador) fue leído como
  contradicción. `_libRoleWhy()` va primero en todos los caminos de `#release-archive-btn`.
- **La acción que desbloquea un botón va junto al botón.** `#lib-action-note` en la tarjeta
  Acción de Liberación; no mandar al usuario a buscar un botón en otra tarjeta.

## 2.20.0 — Libera el Técnico; las fallas de VETS las decide quien aprueba

**Reemplaza** lo que 2.1.0, 2.18.0 y 2.19.x dicen sobre quién libera y quién decide VETS.

- **`test.release` = Técnico y hacia arriba; `test.approve` = Signatario y Manager.** Ya no
  son idénticos (decisión del laboratorio, 29-sep-2026). Nadie aprueba lo que liberó
  (`authCanApproveVehicle`).
- **Las fallas de VETS se deciden AL APROBAR y solo las decide quien aprueba ESE vehículo**:
  `vetsCanDecideFor(v)` (estado `pending-approval` + `authCanApproveVehicle`). Al adjuntar
  nadie decide y quien adjunta/libera **no ve las fallas** (acuerdo explícito). El candado
  vive en `approveAndArchive`, no en `submitToApproval`.
- **Un permiso que antes era "de autoridad" puede bajar de rol**: antes de moverlo, buscar
  todo lo que lo usa para OTRA cosa. `test.release` decidía la longitud del PIN
  (`pnPinLenForRole`) y la visibilidad de Regulaciones; se separaron.
- **Cambiar de sesión repinta la pantalla abierta** (`authUpdateUI`). Aprobación es una
  sub-pestaña dentro de Liberación (`libSwitchSubtab`, `#lib-panel-aprobador`), no una
  pestaña propia.

## 2.21.0 — Una cosa a la vez, fuera de Operación (`js/uiflow.js`)

- **`uiFlowOpen(opts)` es LA forma de llevar al técnico por una lista de cosas una por una**
  (rondas, revisiones) en cualquier módulo que no sea Operación. Mismo lenguaje que
  `opcards.js`: encabezado con segmentos por sección, pie ‹ / Después / Guardar ▸, deslizar
  SOLO navega, Enter = Guardar, resumen final con "Seguir con lo que falta". **No agregar una
  tercera implementación de tarjetas**: la ronda de gases tenía la suya y se migró aquí.
- **uiFlow no guarda nada.** Cada paso `{key, section, title, render(host), save(host),
  onLater(), blocked()}` escribe con el escritor único de su módulo (`invAddReading`,
  `invCalRegister`, `invMaintMarkDone`…). `save` devuelve `{ok:false, field, msg}` para
  rechazar: el error va en el campo (`uiInvalid`, 2.12.0). `blocked()` devuelve el motivo y el
  botón lo dice (`uiExplainDisabled`, 2.10.0).
- **"Después" nunca afirma un dato** y cuenta como pendiente en `uiFlowModel`. Un valor vacío
  tampoco se guarda "por omisión": repetir la lectura anterior es un toque explícito (`= Igual`).
- `uiFlowModel` / `uiFlowNextIndex` son PURAS (`tests/uiflow.node.js`).
- **`opcards.js` NO usa uiFlow a propósito**: sus tarjetas son los campos de `#op-content` en
  su lugar (reparentarlos rompería el autoguardado). Cascade no se tocó en esta ronda.
- Capa `#ui-flow` a `z-index: 9500`: debajo de toasts y diálogos (9999), para que una
  confirmación se vea encima.
- **Ronda de gases**: `invStartReadingRound` sobre uiFlow; `kia_inv_round` sigue siendo la llave
  de la ronda a medias; las lecturas se escriben con `skipSave` y se guardan UNA vez al llegar
  al resumen **o al salir con ✕** (antes salir las dejaba solo en memoria).
- **Ronda de equipos**: `invEquipmentRoundPick(src)` (PURA) es LA definición de qué entra y en
  qué orden (mtto vencido → cal vencida → mtto de la semana → cal por vencer ≤
  `INV_EQ_ROUND_CAL_DAYS`). `invCalRegister`/`invMaintMarkDone` aceptan `opts.silent`.

## 2.22.0 — Revisar la semana y repasar proyectos (`js/testplan.js`, `js/projects.js`)

- **Una tarjeta = UNA decisión con fichas** (`.uf-choices` / `.uf-choice`, `role="radio"`), y
  Guardar aplica la elegida. Sin elegir, `save` rechaza por el grupo de fichas (`{ok:false, field}`),
  nunca decide por omisión — salvo que la opción sea "no cambiar nada" (✔ Así está).
- **Revisión de la semana**: solo sobre una PROPUESTA (`tpWeekPlanFor`); todo por `planId` + `uid`.
  La fila se relee viva en cada tarjeta (`tpWeekBoardRows({planId})`): el plan puede cambiar por
  sync a media revisión. Mover = `tpMoveItemToDay(…, {via:'revision'})`; quitar =
  `tpRemoveWeeklyItemNow` (ÚNICO escritor de quitar).
- **Deshacer dentro de una ronda NO usa `undoableAction`**: restaura la foto entera y se llevaría
  los cambios posteriores de la misma ronda. Se deshace la acción concreta (`tpRestoreWeeklyItem`
  reinserta ESE objeto, mismo `uid`).
- Aceptar sigue siendo `tpAcceptWeeklyPlan` con `plan.manage`; el botón del resumen lo explica si
  no hay permiso. Revisar NO es requisito para aceptar.
- **Proyectos**: `pnProjectsReviewPick` aplica "Solo míos" con el criterio de `pnProjStepsFor` y
  devuelve `hidden` (regla v22.5). Los escritores no llaman `_pnProjNav()` dentro de la ronda
  (`noNav`): se repinta al cerrar.
- Un solo botón principal por resumen: uiFlow degrada Terminar si `onFinal` trae un `btn-primary`.

## 2.23.0 — HOY: te toca (`js/app.js`)

- **`dashInbox(acts, ctx)` (PURA) es LA definición de "lo que le toca a esta persona"**. Toda fila
  nueva de `dashCollectActivities` cuyo siguiente paso pida un permiso declara `perm`; si no es para
  quien la mira (aprobar lo propio), `notForMe`. Sin `perm` la ven todos. Lo que se esconde por rol
  se CUENTA (`byRole`) y sigue en su categoría — regla v22.5.
- **Toda fila de HOY necesita un `id` ESTABLE** (nunca el índice de una lista): posponer se
  recuerda por id. `_dashHash(texto)` para las que no traen uno propio.
- **Posponer ≠ completar.** Solo esconde de la bandeja; la fila sigue en su categoría con
  `_snoozed`. `uiPref('dashSnooze')` va por persona (`_dashMe()`), no por equipo.
- **Un gesto horizontal dentro de una pantalla debe detener la propagación**: el deslizar global
  entre plataformas vive en `document` (150 px, < 600 ms) y dispararía en el mismo gesto
  (`dashInboxSwipeInit` lo hace; `.dash-inbox .dash-row` lleva `touch-action: pan-y`).

## 2.24.0 — La ficha universal (`js/ficha.js`)

- **`fichaModel(kind, ref)` compone, no calcula.** Cada parte sale de la definición única de su
  módulo (`cascadeVehicleStage`/`getNextStep`/`cascadeVehicleETA`, `copPortfolioRows`,
  `tpGetAnalysis`/`tpFamilyWeeklyProgress`, `invGasLevel`/`invGasBurnRate`/`invGasReorder`,
  `invCalStatus`, `pnProjectProgress`/`pnProjectTimeline`), con guarda `typeof`. Si una ficha
  necesita un número que no existe en ninguna definición, se agrega a la definición, no a la ficha.
- **La ficha no escribe nada.** Su acción siguiente NAVEGA a la pantalla de siempre (donde viven
  los candados). Cascade no se toca: el vehículo solo se lee y se abre con `v7GoToVehicle`.
- `null` = ya no existe; `{error:true}` = una definición tronó. Son mensajes distintos: decir "ya
  no existe" por un error de código haría que el técnico busque un vehículo borrado que no lo está.
- **`fichaHTML(m)` es PURA**; todo por identidad (`id`, `key`, `desc`), nunca por posición.
- Para que algo abra su ficha desde otra pantalla: `fichaLinkHTML(kind, ref, labelEscapado)`. En
  HOY basta con poner `ficha: {kind, ref}` en la actividad. Un tipo nuevo de cosa = entrada en
  `FICHA_KINDS` + su `_ficha<Tipo>` + su rama en `fichaModel` y en `fichaSearch`.
- Hoja a `z-index: 9400`: debajo de uiFlow (9500) y de toasts/diálogos (9999). Sus gestos llevan
  `stopPropagation` (el deslizar global entre plataformas escucha en `document`).
- **Lista del lanzador: nunca repintar en `mouseenter`** (`_cmdHover`). En un teléfono el navegador
  sintetiza mouseenter → mousedown → mouseup tras el toque; repintar en medio hace que el click
  caiga en el contenedor y el toque no haga nada.
- Orden de carga: `… opcards.js → handoff.js → ficha.js → bugreport.js`.

## 2.25.0 — Desde tu última vez (`js/relevo.js`)

- **`relevoDigest(src, since, me)` es PURA y es LA definición del relevo.** Sale de lo que ya
  viaja por el sync (`auditGetView()` y `db.vehicles`): **cero lecturas nuevas a Firestore**.
  No volver a proponer un "modo TV" o un tablero que consulte la nube por su cuenta.
- **Vehículos = cambio NETO de estado** desde `since` (`relevoVehicleStatusAt`, a partir de
  `timeline[].data.status`). **El `user` de `vehicle.timeline` es el operador del formulario, no
  quien tenía la sesión**: no usarlo para atribuir ni filtrar. Por eso varios avances de etapa no
  están en el historial y no hace falta tocar Cascade para verlos.
- **Historial = lista blanca `RELEVO_ACTIONS`.** Una acción nueva que un compañero deba enterarse
  al llegar se agrega ahí (grupo + cómo se dice + qué ficha abre). Lo que no esté, no es relevo.
  Lo propio se omite comparando el nombre sin acentos ni mayúsculas (`e.user` no trae id).
- `uiPref('lastSeen')[nombre]`: por persona y por equipo, **no se sincroniza** (la "última vez"
  es de este equipo; en otro equipo habrá la suya). Se sella al entrar, al ocultar y cada 5 min.
- Se decide en `bootStage('lista')` (también al cambiar de usuario) y al volver a primer plano.
  Espera `fbSync._pullCompleted` (máx. 20 s) y **no se abre encima** de uiFlow, un diálogo, otra
  ficha o el tour.
- La ficha (2.24.0) admite tipos registrados desde otro archivo: `FICHA_KINDS[kind] = {icon,
  label, model(ref)}`; `m.groups` (líneas que abren su ficha) y `m.nextAtEnd`.
- Orden de carga: `… handoff.js → ficha.js → relevo.js → bugreport.js`.

## 2.26.0 — Continuidad y momentos de cierre (`js/momentos.js`, `js/ficha.js`)

- **Un momento es una TRANSICIÓN vista en esta sesión**, nunca un estado: la línea base se toma
  al cargar y solo se muestra al pasar de "no" a "sí". Una semana ya cumplida al abrir la app no
  se celebra (ya lo dice el Pulso). Las condiciones son PURAS (`momentWeekFacts`,
  `momentCalFacts`, `momentCopFacts`) y salen de las definiciones únicas.
- **Información, no confeti**: cada momento dice qué se cerró y con qué salvedades (p. ej.
  pruebas palomeadas sin liberación). Un momento nuevo agrega su función PURA aquí y su disparo.
- `momentShow` una vez por clave (`uiPref('moments')`). No agregar un momento para la bandeja
  vacía: HOY ya lo dice en la pantalla y sería la misma señal dos veces.
- **`tp:saved`** es el aviso ligero de `tpSave`. No emitir `data:saved` desde `tpSave`: sus
  oyentes repintan HOY/Datos y disparan el sync de vehículos, y el plan se guarda en cada arrastre.
- **La ficha crece desde la fila tocada** (`_fichaGrowFrom`, Web Animations sobre `clip-path`).
  Nivel ELEMENTO, nunca sección (`startViewTransition` ya falló). Una lista nueva que abra fichas
  agrega su selector de fila a `FICHA_ORIGIN_SEL` y pasa `this` como origen.
- HOY: en una fila angosta (container query < 560px) el ⏰ va en la esquina (`position:absolute`)
  y `.dash-row-main` le reserva `--target-min` a la derecha.
- Orden de carga: `… ficha.js → relevo.js → momentos.js → bugreport.js`.

## 2.27.0 — Vincular pruebas con el plan (`js/testplan.js`)

Reemplaza lo que v20.1, v20.8 y v23 dicen sobre cómo se acredita una fila. Había CUATRO
lógicas para "¿qué fila cubre esta prueba?" y ninguna completa (el emparejador caminaba hacia
semanas pasadas, el alta perdía su fila al cambiar el rin, el modal de sustitución nunca se
abría, y Vincular escondía vehículos).

- **`tpConfigFit(real, planeada)` (PURA) es LA definición** de `exacta` | `variante` (mismo
  núcleo `_tpCoreFields`, cambian solo `_tpFlexFields`) | `otra`. `'0'`, `'-'`, `'N/A'` y vacío
  son lo mismo (`_tpFitNorm`): comparar `'0'` contra `''` como distintos convertía una exacta en
  variante. `_tpVehicleCfg(v)` da los campos cortos de un vehículo (catálogo, o su `config`).
- **`tpCreditCandidatesFor(vehicle)` es LA definición de "a qué fila le toca"**: filas ABIERTAS
  (`_tpRowOpen`: pendiente **o declarada**, sin `linkedVehicleId`) de los planes vigentes de la
  semana de la **prueba** — nunca otra semana. `auto` solo sin duda: la fila del alta
  (`fromPlanItem`, si el núcleo coincide), la exacta, o UNA variante ese día / en la semana. Con
  dos variantes posibles devuelve `why:'ambigua'` y se pregunta (`tpCreditChoiceOpen`).
- **`_tpCreditRow(plan, item, vehicle, opts)` es el ÚNICO escritor del crédito** (liberación,
  Vincular, Revisar). Variante u otra → `substitution` con `differences`, `linkedAt`, `via`; un
  `🔄 Sustituir` previo se conserva en `substitution.swap`. **La fila queda `completed` solo si
  el vehículo está liberado**: vincular uno en curso la deja "en curso" y la liberación la
  completa (`why:'ya-vinculada'`). Retira la declaración de ESA fila (`_tpUndeclareTested`).
- **`tpVehicleLinkIndex()` es LA definición de dónde está acreditado cada vehículo** y solo mira
  planes VIVOS (`_tpLivePlans` = el vigente de cada semana según `tpWeekPlanFor`). Un vínculo en
  una propuesta superada no reserva nada. `_tpVehicleLinksElsewhere` queda como envoltura.
- **Nada se esconde en Vincular**: `tpLinkableVehiclesFor` mide la semana con
  `_tpVehicleTestDate` (no `archivedAt`) y devuelve `taken` en vez de filtrar. Mover =
  `tpLinkVehicleToItem(…, {move:true})` → `_tpReleaseVehicleLinks`: la fila anterior vuelve a
  pendiente (`_tpClearLink`), o se QUITA si era una ⚡ no planeada de Cascade.
- **`tpWeekCreditSuggestions(weekDate)`** (no escribe) alimenta el aviso "🔗 Revisar" y el chip
  💡 de la tarjeta: liberados de la semana sueltos, ⚡ no planeados, o acreditando otra semana
  **por la máquina** (un vínculo con `linkedAt` y `linkedVia !== 'liberacion'` lo puso una persona
  y no se discute).
- **El alta conserva `fromPlanItem` si el NÚCLEO coincide** (`variantChanged:true`), no solo con
  `configCode` idéntico: el aviso del Alta pide cambiar la variante si hace falta.
- `tpCreditReleaseToWeek` devuelve `credited`, `fit`, `why`, `alternatives` (ya no
  `substitutionCandidates`). Se retiraron `tpAutoMarkWeeklyCompletion(FromVehicle)`,
  `tpFindFlexibleMatches`, `tpSubstituteItem` y `#substitutionModal`.
- `showModal({buttons})`: un botón sin `onclick` CIERRA (antes no hacía nada — "Cerrar" de
  todos los diálogos de Mi semana).
- Pruebas: `tests/vinculo.node.js` (15) y `tests/v2270.e2e.js` (1920×1017 y 427×840).

## 2.27.1 — Doble ciego a la precisión del valor más corto (`js/cop15.js`)

- **`_libValuesMatch` compara a k = clamp(min(cifras de a, cifras de b), 2, 3) cifras
  significativas** (`_libSigDigits`). Reemplaza las 3 cifras fijas de v18.2, que rechazaban
  6.4 (reporte) contra 6.389859 (VETS). **No bajarlo a 2 fijas**: en CO₂ haría 126 = 134.
  Los enteros cuentan sus ceros ("130" = 3 cifras).
- `_libVerifyApproverMatch` compara en la **unidad de captura** (`gasCaptureUnit`): en la
  unidad guardada las cifras tecleadas se pierden al convertir (6.4 g/mi → 3.97678… g/km).
  `vetsCompareValue` (VETS vs tecleado) es otra regla y no cambió.

## 2.27.3 — Las dos pruebas de CO₂ no siempre dicen lo mismo, y está bien (`js/cop_validator.js`)

- **`copCo2Agreement(stats)` (PURA) es LA definición** de cómo se relacionan el Apéndice I y
  UN R154: `coinciden` | `opuestas` (PASS contra FAIL, en rojo) | `r154-pide-mas` /
  `apendice-pide-mas` (una ya decidió y la otra sigue en muestreo, en ámbar). **Un "sin
  decidir" NO es una contradicción**: R154 usa `(tP1+tP2)·s` y el Apéndice I usa `VAR = s²`
  sobre un cociente (~1e-4), así que con pocos ensayos R154 casi siempre pide más.
- Apéndice I CONCORDANTE con R154 NO CONCORDANTE es **imposible** (X̄ < A − VAR contra
  X̄ > A + (tF1−tF2)·s ≥ A). "Opuestas" solo cabe como Apéndice I FAIL con R154 PASS.
- Lo que dice v20.2 ("a n=16 las dos colapsan exactamente al mismo punto") es inexacto: el
  Apéndice I colapsa en A − VAR y R154 en A.
- `tests/co2.node.js` fija el caso real de la familia CL4 5DR 48V. El texto de conclusión lo
  reusa el PDF del expediente (quitando etiquetas): todo cambio al mensaje se ve también ahí.

## 2.28.0 — CO₂ paso a paso (`js/cop_validator.js`)

- **`copCo2StepsHTML(stats, opts)` (PURA) solo MUESTRA `copCo2CalcStats`.** Los números
  intermedios que no vienen en `stats` (Σxᵢ, cada (xᵢ − X̄)²) se recomponen de `stats.x` /
  `stats.mean` para exhibirlos, pero ningún límite ni veredicto se calcula aquí. Si cambia la
  fórmula, cambia en `copCo2CalcStats` y el desglose la sigue.
- **El desglose en vivo NO es el veredicto.** `copCo2StepsLive()` (oninput de FCF/EvC) recalcula
  con lo tecleado y repinta solo `#cop-co2-steps`; el medidor, la conclusión, la tabla y el
  juicio congelado siguen con los factores GUARDADOS, y la nota de vista previa lo declara.
  No hacer que la vista previa mueva el medidor: un auditor leería un veredicto sin guardar.

## 2.28.1 — Chart.js viene con la app

- **Chart.js vive en `vendor/chart.umd.min.js`**, como jsPDF y Alpine: la red del trabajo
  bloquea CDNs. A diferencia de esos dos, **no se incrusta** en el bundle (pesa 200 KB y el
  arranque tiene presupuesto, 2.17.0): `deploy.sh` lo copia a `dist/vendor/` y el SW lo
  precarga (`LOCAL_ASSETS`). Una librería nueva que la liberación o una pantalla necesite
  para funcionar va a `vendor/`, nunca a un CDN.
- **Una gráfica que no se puede dibujar lo dice en su lugar** (`_copSpcChartFail`). Un
  `if (typeof Chart === 'undefined') return;` a secas deja una tarjeta en blanco que se
  reporta como "no carga nada".

## 2.29.0 — El ICMS por Work Order (`js/homolog.js`)

- **La identidad del catálogo es la WORK ORDER** (`homoRowKey`), no el MC code: varias WO comparten
  MC code con f0/TM/CO₂ distintos. `homoFindByKey(mc)` devuelve null si ese MC code es de varias
  filas: **nunca adivinar entre WO**. El merge de `homolog` en `fbPullApply` usa la misma clave.
- **`homoIcmsRows(grid)` (PURA) es LA lectura de un archivo del ICMS.** Los sinónimos de
  `HOMO_IMPORT_FIELDS` son EXACTOS: el archivo trae también los coeficientes NEDC con otros
  valores, y un sinónimo por "contiene" los tomaría. Lo fija `tests/homolog.node.js` con el
  archivo real (`tests/fixtures/icms/`). Un formato nuevo del ICMS = su fixture.
- **El VIN va en el nombre del archivo** (`homoIcmsVinTail`), no adentro. Es lo único que liga
  un archivo con un vehículo en el lote: la WO no basta (varias unidades comparten WO).
- **No autollenar el Alta con la unidad anterior de la misma configuración** (`homoAltaSync`
  solo sugiere): los valores cambian por WO.
- **El lote no reescribe una prueba enviada o liberada** con valores distintos
  (`HOMO_LOCKED_STATUS`); solo completa lo vacío. `homoIcmsBatchApply` recalcula el plan y
  aplica solo la acción que la persona vio. Cada cambio va a la línea de tiempo con
  `data.modified` y a la auditoría con antes/después.
- **Un .xlsx que el laboratorio sube se lee con `vetsReadWorkbook`** (vía `homoReadFileGrid`),
  nunca con SheetJS del CDN.
- **El DF (factor de deterioro) NO se aplica al veredicto de gases**, por decisión del
  laboratorio (2-oct-2026), aunque su Excel maestro sí lo hacía.

## 2.29.1 — Tooltips de Chart.js con `filter` (`js/cop_validator.js`)

- **Un `tooltip.filter` exige `interaction.mode: 'index'`** (o callbacks que toleren una lista
  vacía). Chart.js 4 decide mostrar el recuadro por los elementos ACTIVOS y filtra después: con
  `'nearest'` el activo puede ser una línea de referencia, el filtro la quita y `items[0]` es
  `undefined` (issue #173). Toda gráfica nueva con líneas de referencia + filtro usa `'index'`.

## 2.29.2 — Lo que Firestore no acepta (`js/firebase-sync.js`, `js/cop_validator.js`)

- **Firestore rechaza el documento ENTERO** por un solo `undefined` o un nombre de campo vacío
  (`''` como clave de un mapa), y el SDK lo lanza **síncrono**. En un módulo que viaja como un
  documento (`cop/current`, la copia `cop15/current`) eso apaga la subida de todo el módulo.
- **Nunca `obj.k = a || b` en un dato sincronizado** si las dos pueden faltar: crea la llave
  con `undefined`. Asignar solo si hay valor (`_fbMergeVehicle`, #175).
- **Nunca usar `''` como clave de un mapa sincronizado.** `copFamilyState('')` devuelve una
  mesa en memoria; `copCleanFamilies` limpia lo ya guardado.
- `ignoreUndefinedProperties: true` en los settings de Firestore es red de seguridad; el camino
  REST convierte `undefined` en `null`, así que no basta con ella.

## 2.30.0 — Pruebas anteriores a la plataforma (`js/historico.js`)

- **`vehicleIsLive(v)` (app.js) es LA definición de "vehículo en curso".** Nunca volver a
  escribir `status !== 'archived'` para eso: un histórico aparecería en HOY, la Cola, el plan
  y Operación. `tests/historico.node.js` lo vigila (solo acepta la forma "si no es archivado,
  salir", que significa "solo archivados"). `vehicleIsPastTest` = archivado o histórico;
  `vehicleListDate` = la fecha con que se lista (la de la prueba en un histórico).
- **Una prueba histórica es un vehículo con `status: 'historico'`** y `vehicle.historic =
  {state: 'pendiente'|'confirmado'|'rechazado', importedById, file:{name, sha256}, testRef,
  testDate, confirmation|rejection, history}`. Viaja por el sync de un documento por vehículo
  como cualquier otro. Todo estado nuevo de un vehículo necesita su etiqueta en
  `CONFIG.statusLabels`, su rama en `cascadeVehicleStage` y revisar `vehicleIsLive`.
- **Nada se fecha hacia atrás**: `registeredAt` es el día de la importación; la prueba ocurrió
  en `testData.testDatetime` (de VETS). Un histórico **nunca** emite Hoja COP15-F05
  (`generateCOP15PDF` y Completar lo rechazan): no hubo recepción, preacondicionamiento ni firmas.
- **Importar no es aprobar.** Confirma alguien con `test.approve` que **no** la importó
  (`importedById`), una firma por ronda (se copia en cada prueba con `batchId`/`batchCount`).
  `gasResults.aprobador.method = 'confirmacion-historico'` y `matchedLiberador: null`: no hubo
  doble ciego y el registro no debe afirmarlo. Solo una confirmada tiene `gasResults`, así que
  solo ella entra al SPC y a la mesa del CoP (`copSyncVinsFromTests` además la filtra).
- `historicoPlan`, `historicoConfigMatch`, `historicoBuildVehicle`, `historicoReviewModel`,
  `historicoDecisionCheck`, `historicoOutdatedDevices`, `historicoPendingSummary` son PURAS.
  Configuración: con menos de `HISTORICO_MIN_CFG_FIELDS` (3) campos útiles de VETS no se
  propone nada (un "LHD" solo empata con 222).
- **No se importa con equipos activos anteriores a `HISTORICO_SINCE`** (verían 'historico'
  como vehículo en curso y editable). Un estado nuevo que viaje por el sync necesita el mismo
  candado.
- Corregir alta de un histórico: pendiente → `test.vets` sin firma; confirmado → como
  archivado (firma, sin cambio de regulación).
- **Plantillas con acento grave anidadas** (`${c ? \`…\` : \`…\`}`) confunden al lector de
  `tests/deadcode.node.js`: usar concatenación dentro de `${}`.

## 2.31.0 — Aprobado y válido, y el CO₂ en orden de prueba (`js/vets.js`, `js/cop_validator.js`, `js/testplan.js`)

- **Al CoP entra un ensayo si `copTestCounts(v)`**: `copResultApproved(v)` (archivado o histórico
  confirmado — NUNCA `pending-approval`, cuyos valores del liberador aún pueden devolverse) **y**
  `copTestUsable(v).usable`. `_copFinalGasValues` ya solo devuelve valores aprobados: todo
  consumidor de resultados para conformidad o SPC pasa por ahí. `_copRawGasValues` es solo para
  comparar (p. ej. saber de qué prueba vino una fila).
- **`copTestUsable(vehicle)` es LA definición de "sirve para CoP"**; un motivo nuevo se agrega ahí
  (hoy `vetsDriveTraceInvalid`: IWR −2…+4 % y RMSSE ≤ 1.3 km/h de WLTP). **La clasificación de la
  falla en VETS decide si se APRUEBA, nunca si sirve para CoP.** Una FTP75 no se juzga por los
  índices del ciclo. Usado también por el REQ del plan (`tpTestedCountsForReq` →
  `tpTestedCopUnusable`, derivado del vehículo; `_tpCopUsableRev` entra a las claves de
  `tpGetAnalysis` y `_tpGetPlanHash`, y toda caché nueva que cuente probadas debe incluirlo).
- **Lo excluido se DECLARA** (`copExcludedTests`, `_copExcludedNoteHTML`, chip en Historial,
  ficha, aviso al aprobar). **Mesa**: una fila `auto` cuyos valores vienen de un ensayo que no
  cuenta se retira (`_copRowFromUnusable`); una vacía de una prueba en curso se queda (ahí cae su
  resultado al aprobarse); una `manual` se queda pero `copMesaRows()` la deja fuera. **Todo cálculo
  nuevo sobre la mesa usa `copMesaRows()`, no `copState.vehicles`.**
- **El CO₂ del CoP sale de `copCo2RowsFor(vins, key)`**: el CO₂ aprobado del ensayo que cuenta
  (el más reciente) + el declarado + la fecha. `homoCo2RowsForVins` se retiró (leía al liberador y
  tomaba cualquier prueba del VIN).
- **`copCo2Sequence(rows, fcf, evc)` (PURA) es la prueba de CO₂ como la corre la norma**: en orden
  de PRUEBA (no de la mesa), n = 3…16; `first.r154`/`first.appendixI` = el primer n que decidió (la
  decisión de la norma) y `continuedAfter` avisa si se siguió ensayando y el resultado con todos
  cambió. Fijada al dígito contra el Excel del laboratorio en `tests/iwr.node.js`.
- **`copCo2Combinations(rows, fcf, evc)` (PURA) es la iteración por combinaciones** que pidió el
  laboratorio (su Excel "statistika"): todo subconjunto de ≥ 3 vehículos que cuentan, numerados
  en orden de prueba, cada uno evaluado con la fila de la tabla de SU n; devuelve conteos por
  tamaño y por prueba, las concordantes (mejores primero, hasta `COP_CO2_COMBO_KEEP`) y las que
  más se acercan (`near`). Tope `COP_CO2_COMBO_MAX` = 18 vehículos (los más recientes; el resto
  en `dropped`, y se dice). Es análisis del laboratorio: **no cambia el veredicto de la familia
  ni el juicio**. Se calcula al ABRIR su tarjeta (`copCo2CombosPaint`, memo `_copComboMemo`),
  nunca en cada repintado del CoP. La prueba elegida para filtrar vive en `uiPref('copCombos')`.
- **`_copCo2Judge(xs)` es LA fórmula de las dos pruebas de CO₂**; `copCo2CalcStats`, la
  secuencia y las combinaciones la llaman. No volver a escribir las cotas en otro lado.
- **Un juicio guardado NUNCA se reescribe**: `copJudgmentStale(j)` lista los VINes con valores que
  hoy no cuentan y se avisa (Validador con botón para guardar de nuevo, tarjeta, Expediente, PDF).
  El juicio nuevo congela `excluded` y `co2.sequence`.

## 2.32.0 — El calendario por día de prueba y el libro de auditoría (`js/testplan.js`, `js/xlsxw.js`)

- **`tpCalendarTests(from, to)` es LA definición de "prueba realizada el día X"** y la usan el
  calendario del Plan, el de Datos y el libro de auditoría. **La fecha es SOLO
  `testData.testDatetime`**: nunca `archivedAt`, `completedDate` ni el día de aprobación
  (decisión del laboratorio: probada el martes y aprobada el jueves = martes). No usar
  `_tpVehicleTestDate` para esto: cae a `archivedAt`. Sin fecha → `undated`, que se DECLARA.
  Vehículos primero; `testedList` solo aporta filas sin vehículo en `db` (una declaración va a
  `weekDate + testDay` de su fila, no al día en que se palomeó).
- **Nunca `new Date('AAAA-MM-DD')` para un día de calendario** (lo lee en UTC: un día antes en
  México). `tpIsoAddDays` / `tpIsoWeekday` / `tpWeekDayIso` trabajan sobre la cadena.
- **`tpFamilyMonthlyRequired(vols, hist)` es LA definición del REQ mes por mes** (lotes
  acumulados). Su fórmula de Excel es `_tpAuditReqF`: si cambia `tpFamilyRequired`, cambian las dos.
- **`tpFamilyShortLabel(cfg)`**: el nombre de familia del libro (incluye carrocería, a diferencia
  de `tpFamilyLabel`). Es texto que el laboratorio teclea: no meterle separadores raros.
- **`xwBuild(spec)` (PURA) / `xwBuildCompressed(spec, deflate)` son LA forma de escribir un .xlsx.**
  No traer SheetJS para escribir: viene de un CDN (bloqueado) y la versión libre no da estilos.
  Toda fórmula se escribe CON su valor calculado (`v`) — los visores que no recalculan muestran
  ese valor —, y `fullCalcOnLoad` hace que Excel/LibreOffice la recalculen al abrir.
- **`tpAuditXlsxSpec(model)` es PURA y es LA definición del libro.** Plantilla y exportación salen
  de ella (por eso son idénticas); `tools/audit-calendar.node.js` la llama fuera de la app. La
  familia i vive en el renglón 5+i de Projection, de cada mes y de Summary: toda hoja nueva que
  referencie familias respeta ese renglón. Lo que no acredita el REQ va `[entre corchetes]` para
  que el `COUNTIF` de Tested no lo cuente.
- Al cambiar el libro, verificar con LibreOffice forzando el recálculo (`OOXMLRecalcMode = 0` en
  un perfil propio): los valores recalculados deben ser idénticos a los `v` que escribe la app.

## 2.32.1 — Planned y Tested del libro salen del calendario

- En las hojas del mes **Planned y Tested son fórmulas sobre el calendario**, no captura:
  Planned = la familia aparece (con o sin VIN), Tested = aparece **con VIN al lado** (COUNTIFS con
  el rango de familia y el de VIN corridos una columna). Escribir el VIN es lo que hace "probada"
  una entrada. No volver a poner Planned como celda amarilla: un mes sin plan quedaba en 0.
- La exportación pone lo pendiente de los planes ACEPTADOS sin VIN (`model.planned`); lo hecho sale
  una sola vez, como prueba con VIN.
- `TP_VIN_TAIL` (6) es el VIN corto en todos lados (`_tpCalVinTail`).

## 2.33.0 — El calendario es el plan; la semana es su zoom (`js/testplan.js`, `js/firebase-sync.js`)

- **Un plan borrado deja marca** (`tpState.deletedPlans`, por `planId`). La fusión de planes es
  ADITIVA: sin marca, lo borrado regresa en el siguiente pull (#181). Todo borrado de un plan pasa
  por `tpDeleteWeek` (o por la marca, como el reemplazo de `tpGenerarSemana`); nunca un `splice` o
  `filter` a secas sobre `weeklyPlans`. Toda fusión nueva de `testplan` une las marcas
  (`tpPlanTombstonesUnion`) y llama a `_tpNormalizePlans`.
- **`weekDate` es SIEMPRE un lunes.** `_tpNormalizePlans` lo garantiza en cada arranque y pull, y
  todo escritor usa `tpMondayIso`. Un plan con otra fecha era inalcanzable desde el tablero.
- **Una semana = un plan.** Un generador nuevo no empuja otra propuesta a una semana que ya tiene
  una: la reemplaza (con marca) o se niega si está aceptada o tiene trabajo encima.
- **`TP_WEEK_MAX_TESTS`** acota toda capacidad semanal. No agregar generadores de varias semanas de
  un toque: se retiraron "Generar mes" y la materialización de Recuperación a propósito.
- El calendario es la entrada (`tpCalendarOpenWeek` / `tpCalendarOpenMonthOf`): todo lo que se
  agregue a la planeación debe ser alcanzable desde ahí.

## Working with this project

- Edit `js/*.js` / `styles.css` / `index.html` → `SKIP_PUBLISH=1 ./build.sh` → `node --check` (file + bundle).
- **Toda ronda que cambia algo publica una versión** — ver **Versionado** abajo.
- New function: add to the right module file; global scope makes it cross-available.
- **Toda clave nueva de `localStorage` agrega su entrada a `PN_STORAGE_REGISTRY`** (v18.1) y, si
  vive dentro de `tpState`, a la lista de preservación de `_fbPullSeed` (v18.0/v20).
- Saving state: `tpSave()`, `invSave()`, `pnSave()`, `saveDB()`, `copPersist()`.
- Rendering: `tpRender()`, `invRender()`, `pnRender()`, `copRender()`, `refreshAllLists()`.
- Tab switching: `tpSwitchTab`, `invSwitchTab`, `pnSwitchTab`; platforms via `switchPlatform`.
- New chart: create Chart.js on `window._yourChartVar`; `chartConfigBuildPanel('id','_var',{rerenderFn})`;
  wrap canvas in `<div id="id-wrapper">`; config persists to `kia_chart_configs`.

## Versionado (desde 2.0.0)

**MAYOR.MENOR.PARCHE**, siempre tres números (`2.3.1`). Se decide así:

| Número | Sube cuando… |
|---|---|
| **MAYOR** | La versión nueva **no puede convivir** en el sync con la anterior (cambia el formato de los datos compartidos y todos los equipos deben actualizar juntos), o un rediseño obliga a re-capacitar al laboratorio. Raro (~1/año). MENOR y PARCHE vuelven a 0. |
| **MENOR** | Algo que el técnico **ve o usa**: pantalla, flujo, indicador, o una regla de cálculo (REQ, CoP, límites, cobertura). PARCHE vuelve a 0. |
| **PARCHE** | Solo arreglos o ajustes sin funcionalidad nueva. |

- **Un PR sube a lo más UN número.** Varias rondas el mismo día son una sola versión o parches
  de ella: la numeración vieja llegó a v24 en tres meses (8 "versiones" el 1 de sep) y dejó de
  decir algo.
- **Qué se actualiza en cada versión** (y `tests/version.node.js` lo verifica en CI):
  1. `APP_VERSION` en `js/app.js`;
  2. una entrada al PRINCIPIO de `APP_VERSION_HISTORY` con la forma exacta
     `{version, date, title, bullets}` — la plantilla de Datos → Sistema (`index.html`) lee esos
     campos; 12 entradas escritas como `{v, notes}` salieron vacías durante 23.0–24.5;
  3. la entrada `## X.Y.Z — Título (AAAA-MM-DD)` al principio de `CHANGELOG.md`, con
     **Nuevo / Cambió / Arreglado** en lenguaje del laboratorio y **Para desarrollo** con las
     definiciones técnicas;
  4. `"version"` en `package.json`;
  5. si trae reglas nuevas para quien programe, su sección `## X.Y.Z — …` al FINAL de la
     historia técnica de este archivo (orden cronológico).
- Lo anterior a 2.0.0 lleva `legacy: true` en `APP_VERSION_HISTORY` y vive bajo "Numeración
  anterior" en CHANGELOG. **No se renumera ni se reescribe.**
- Comentarios de código nuevos citan la versión con tres números: `// [2.1.0] …` (nunca `v2.1`,
  que se confundiría con el estilo viejo).
- **CASCADE tiene su propia versión** (`CASCADE_VERSION` + `CASCADE_VERSION_HISTORY`, app.js).
  Sube solo si la ronda cambia el procedimiento de la prueba (Alta, Operación, Liberación,
  Aprobación, F05): MAYOR = cómo se aprueba, MENOR = un paso/campo/regla, PARCHE = lo demás.
  Entrada `{version, date, app, title, bullets}` al principio, breve.
- **La versión no es el build.** `APP_BUILD` (fecha de compilación, la inyecta `build.sh`) es lo
  que usa el aviso de "hay actualización"; la versión dice qué trae. El topbar muestra las dos.

## Important Notes

- **Never edit `kia-emlab-unified.html`** — generated by `build.sh`.
- **Offline-first**; localStorage ~5MB limit (System Health in Panel; Results has compaction).
- **Firebase Sync**: enabled via `FIREBASE_CONFIG` in `firebase-sync.js`. **Shared workspace by default**
  — every device/user reads-writes `stations/KIA-EMLAB/...`, so all see the same data (no per-user
  namespacing). When unifying devices, open the one with the most complete data first (it seeds the
  cloud); merges prefer the more-complete/newer side to avoid data loss.
- **Auth (v15.6)**: muro de PIN por operador (SHA-256 `pinHash2` + lockout + auditoría) **y** login de
  dispositivo con contraseña de laboratorio (Firebase Email/Password) — juntos, no solo cosméticos.
  Las **Security Rules** (`firestore.rules`) son la protección real de los datos; el PIN es atribución
  fuerte. Ver README → "Seguridad — setup una sola vez". WebAuthn queda como acceso rápido opcional.
- **CDN deps**: JsBarcode, html5-qrcode, Firebase SDK (la firma es propia desde 3.24.1). **Excel**: se escribe con `js/xlsxw.js` (propio, 2.32.0). **Vendorizados** (`vendor/`): jsPDF, Alpine, Chart.js 4.4.7 (2.28.1), Tesseract.js 5.1.1 (`vendor/tess/`, diferido, 3.42.0), ZXing 2.2.4 (`vendor/zxing/`, diferido, 3.43.0).
- `CSV_CONFIGURATIONS` in `app.js` holds the embedded vehicle configuration catalog. Las
  configuraciones dadas de alta a mano (`kia_manual_configs`, Gestor de Configuraciones) se
  fusionan al final de **`parseCSV()`** vía `_mergeManualConfigsIntoAll()` — **v17.9**: antes solo
  se fusionaban al guardarlas, así que desaparecían de la cascada en la siguiente recarga.
  Cualquier código nuevo que reconstruya `allConfigurations` debe volver a llamarla. **v16.1**:
  regulaciones sin perfil son SELECCIONABLES en la cascada (⚡ EVs `220V`/`120V`/`EV` vía
  `_isEVRegulation`, ⚠ resto); celda de regulación vacía se autorrellena (`_normalizeRegulation`
  en cop15.js, reutilizada por `tpImportPlanCSV`): motor en KW → `EV`, si no → `N/A`.
- **Identidad de un vehículo (v17.12)**: `vehicle.id` debe ser único ENTRE DISPOSITIVOS —
  `nextVehicleId()` (app.js) es la única forma válida de emitir uno; nunca volver a usar
  `++db.lastId` (era un contador local y el sync fusiona por VIN conservando el id de origen, así
  que dos equipos emitían el mismo id). `dedupeVehicleIds()` repara duplicados al arrancar y tras
  CADA escritura de `db` venida de la nube; todo código nuevo que reemplace `db` debe llamarla.
  Al borrar un vehículo, filtrar por identidad del objeto, no por id.
- **Regulación de un vehículo (v17.10)**: `_libGetVehicleRegulation(vehicle)` (cop15.js) es **LA
  definición** de contra qué norma se comparan sus gases — antepone `vehicle.regulationOverride`
  (elegida a mano por el liberador: `{name, original, by, at}`, solo modificable en
  `ready-release`) al `config['EMISSION REGULATION']` del alta. Nunca leer el campo del config
  directo para validar/imprimir resultados (el PDF lo hacía y podía citar otra norma); sí se sigue
  usando el dato del alta para **identidad**: `copVehicleFamilyKey`, `tpFamilyKeyForCfg`. El alta
  manual (`_altaManualConfig()`, única definición de esa config) ofrece la regulación como
  selector de perfiles + "Otra" + "Definir al liberar", y un campo opcional de Transmisión.
- **Soak Timer** persists via `kia_soak_timer` + Notification API. **Command Palette** `Ctrl+K`.
  **Undo** `Ctrl+Z` (max 10 snapshots). **PWA** installable.

## Cascade Field Tooltips (`CASCADE_TOOLTIPS` in cop15.js)

Small `?` buttons next to Cascade form labels showing contextual help. Add via:
```js
CASCADE_TOOLTIPS.myFieldId = { title: 'Field name', text: 'Explicación en español.' };
```
The field needs an associated `<label>`. CSS: `.cascade-help-btn`, `.cascade-tooltip-overlay`,
`.cascade-tooltip-popup`, `.cascade-tooltip-title`, `.cascade-tooltip-text`, `.cascade-tooltip-close`.

## 2.34.0 — Historial: buscar, ordenar y agrupar (`js/cop15.js`)

- **`histApplyQuery(facts, f, sort, group)` (PURA) es LA definición de lo que muestra el
  Historial**: filtra, ordena, agrupa y cuenta las fichas de estado (cada ficha cuenta con los
  DEMÁS filtros puestos). Las filas salen de `histRowFacts(v)` (memo por `_rev`). Un filtro nuevo
  = campo en `histRowFacts` + condición en `_histPasses` + su ficha en `_histActiveHTML`.
- **Los filtros NO se persisten** (`window._histFilter*`, memoria de la sesión); el orden, el
  agrupado y lo plegado sí (`uiPref('hist')`, leer con `histPrefs()`). Un filtro guardado y
  olvidado escondería pruebas sin aviso.
- **La selección es `_histSel` (por id), nunca las casillas del DOM**: `histSelectedIds()` es lo
  que leen PDF en lote, eliminar y Excel. Lo que deja de pasar los filtros sale de la selección.
- Teclear en la búsqueda llama `histRefreshSoon()` → solo fichas + tabla. Un control que cambie
  las opciones de la barra (año → meses) repinta con `histRefresh(true)`.
- Agrupar por familia usa `copVehicleFamilyKey` (la identidad de CoP/SPC) y su 👪 Ficha.

## 2.35.0 — Revisar antes de subir (`js/firebase-sync.js`)

- **Un equipo atrasado (> `FB_STALE_DAYS` = 3 días sin sincronización completa) no sube solo
  lo que traía.** La nube sigue siendo la copia compartida: esto NO es un "equipo master" (se
  descartó a propósito: liberar y aprobar en equipos distintos exige que se vean al momento).
- **`fbReviewModel(src)` (PURA) es LA definición de qué se pregunta**: vehículos cuyo documento
  la nube no tiene (`known.docs`) y que existían al abrir la app (`_fbBootAt`), y lecturas de
  Consumibles que la nube no tiene (`older` si todas son anteriores a la última de la nube).
- **`kia_fb_veh_known.lastOkAt`** es la última sincronización completa; `_fbReviewStampOk` no
  la mueve mientras haya revisión. Sin ella el equipo cuenta como atrasado (la toma de
  `watermark` una vez, para los equipos anteriores).
- **`fbReviewHolds(col)` detiene TODA subida de `FB_REVIEW_MODULES`** (fbPush, la cola offline
  y la meta de vehículos). Toda ruta nueva que escriba esos módulos en la nube debe consultarla.
- Descartar NO deja marca de borrado: la nube nunca tuvo ese registro. Sí se lleva su evidencia
  en `testedList` y su `usageLog`, o Plan y Consumibles subirían lo descartado.
- Solo protege a equipos con esta versión: uno con código viejo sincroniza antes de actualizarse.

## 2.35.1 — La fecha del Historial es la de la prueba

- **`vehicleTestDate(v)` (app.js, PURA) es el día de la prueba** (`testData.testDatetime` →
  `'AAAA-MM-DD'`, o `''`). El Historial la usa para mostrar, ordenar, filtrar, agrupar por mes y
  exportar; sin ella la fila dice "sin fecha de prueba" y va al final en los dos sentidos.
  `vehicleListDate` (alta, o la prueba solo en un histórico) ya no la usa el Historial.

## 2.36.0 — Solo cuentan las reglas del laboratorio (`js/testplan.js`)

Reemplaza lo que v20.9 y 2.32.0 dicen sobre la REGLA del REQ de familia (los lotes fijos de 3
por 5 000), y lo que v16.2 dice del fallback de `tpGetRule`. Lo que v20.9 decidió sobre la
UNIDAD sigue en pie: el REQ es de la familia, no la suma de las variantes.

- **Sin regla NO cuenta.** `tpGetRule` ya no cae a un 1/1000 escrito a mano: devuelve ratio 0 y
  `_matchType: 'sin-regla'`. Plan → Reglas es la LISTA de lo que cuenta. Una regla "Todas /
  Todas" escrita por el laboratorio sí cuenta todo; el código nunca la inventa (ni
  `tpDefaultRules`, ni `+ Nueva`, que nace con ratio 0).
- **`tpReqRuleFor(cfg)` es LA regla con la que una configuración cuenta** (regla + exclusión de
  su familia). Todo cálculo de REQ, cobertura, generador o libro la usa; `tpGetRule` solo sirve
  para mostrar qué regla empata. Nunca volver a llamar `tpCalcRequired(cfg, tpGetRule(cfg))`.
- **`tpFamilyRate(items)` (PURA) es LA tasa de una familia**, de las configuraciones que cuentan.
  Una familia no lleva región en su clave: si junta regiones, solo entra el volumen de las que
  tienen regla (`f.reqVol`; lo demás en `f.uncountedVol`) y con varias reglas la tasa se pondera
  (`mixed`, "Weighted" en el libro, redondeada a 4 decimales y la app calcula con ESE número).
- **`tpFamilyRequired(vol, rate)` / `tpFamilyMonthlyRequired(vols, hist, rate)`**: 0 con ratio 0.
  `_tpAuditReqF(x, ratioRef, perRef)` es su fórmula de Excel: si cambia una, cambia la otra.
- **Familias fuera del conteo: `tpState.reqFamilies`**, por clave de familia, con `{excluded,
  at, by, reason}`. Regresar deja `excluded:false` (es la marca que gana por fecha; borrarla
  haría volver la exclusión vieja de otro equipo). Se une en el sync con `tpReqFamiliesUnion`
  (PURA, simétrica) en los mismos cinco puntos que `deletedPlans`. Toda marca nueva de `tpState`
  que deba viajar sigue ese patrón; `familyOverrides` NO se fusiona en `merge_all`.
- El libro escribe Rule / Tests / per units en Projection (D, E, F) y "Not counted"; lo que no
  cuenta lleva "NOT COUNTED" en D, que el formato condicional pinta en gris.

## 2.37.0 — Avisos del laboratorio (`js/digest.js`, `tools/daily-digest.node.js`)

- **El envío vive fuera de la app**: GitHub Actions (`.github/workflows/daily-digest.yml`, cada
  hora 13–23 UTC lun–vie) corre `tools/daily-digest.node.js`, que inicia sesión con la cuenta del
  laboratorio por REST, lee la nube y carga `js/` en un `vm` con **`tools/digest-env.js`** (el
  mismo entorno de `tests/digest.node.js`). Todo cálculo del aviso va en `js/digest.js`, nunca en
  el script: así la vista previa de la app y el correo no se separan.
- **`digestCompute(src, nowIso)` es LA definición del resumen** y es PURA: `src = {vehicles,
  planFor, statusLabels, settings, lastDigestAt, lastChangeAt}`. `planFor` es `tpWeekPlanFor`
  (se pasa, no se lee del global). `digestVehicles` = activos (`vehicleIsLive`) y escalados (**más
  de** `escalateDays` días naturales desde el alta, hasta APROBADO); `digestStageSince` = inicio de
  la última racha del estado actual en `timeline`; `digestNextWeekPlan` solo se muestra jueves y
  viernes; "listo" = **aceptado**.
- **Hora del laboratorio = UTC−6 fijo** (`DIGEST_TZ_OFFSET_MIN`; México sin horario de verano). El
  proceso corre en UTC: toda fecha del aviso pasa por `digestLocalParts`, nunca por `new Date()`
  local.
- **El correo nunca trae valores de gases ni VIN completo** (`digestVinShort`): sale por Gmail,
  fuera de KIA. Su HTML usa estilos LITERALES (nada de `var(--…)`; lo vigila el test).
- **Idempotencia**: `digest/state` = `{lastDigestDate, lastDigestAt, notifiedPlans:{planId:
  acceptedDate}, plansSeeded}`. El resumen sale una vez por día (la primera corrida ≥ 7:00) y se
  marca solo si el CORREO salió (o no hay destinatarios). Un plan se avisa por `planId +
  acceptedDate`; la primera corrida registra los ya aceptados **sin enviar**. Sin vehículos o con
  una lectura fallida **no se envía nada** (código 1).
- **Ajustes en `settings/digest`** (`fbDigestGetSettings/SaveSettings`, permiso `users.manage`,
  auditado con antes/después); leerlos con `digestSettingsNormalize`. `vapidPublic` lo escribe el
  proceso (desde el secreto `VAPID_PUBLIC`) con `updateMask`, y la app lo lee para suscribirse: la
  llave privada nunca toca el repo ni la app.
- **Web Push**: `pushsubs/{id}` (`fbPushSubSave/Delete`) guarda operador y rol, para que una ronda
  futura pueda avisar por EVENTO a quien le toca ("te toca aprobar") sin re-suscribir a nadie.
  `sw.js` muestra el payload `{title, body, url, tag}` y `notificationclick` enfoca/abre la app.
  Una suscripción que responde 404/410 se borra.
- `plan.acceptedBy` se sella al aceptar (`tpAcceptWeeklyPlan`) y se borra al desaceptar.

## 2.37.1 — Una copia por vehículo en la nube

- **Los documentos de `vehicles` NO son la lista de vehículos**: la app los junta por VIN y
  retira los borrados. Todo proceso fuera de la app que lea vehículos de la nube pasa por
  `digestCloudVehicles` (o hace lo mismo con `_fbMergeVehicle` + `vehicleIsTombstoned` contra
  `cop15meta.deletedVehicles`), o contará de más.
- `tools/digest-env.js` carga funciones del código real con `fnSrc(nombre, texto)`; una función de
  una sola línea se reconoce aparte (si no, la regex se traga la siguiente).
- **Un vehículo (VIN + fecha de alta desde 2.37.2) = un documento vivo en `vehicles`.** La fusión por VIN se queda con una copia y su id;
  la otra se RETIRA (`fbVehPushPlan` → `retires`, `fbVehWrites` con `updateMask`): `deleted` +
  `supersededBy`, conservando el `json`. **Retirar no es borrar**: no crea marca de borrado (el
  vehículo sigue vivo con el otro id) y nunca se retira sin conocer el VIN del documento
  (`known.info[docId].vin`). Todo pull junta las copias con `fbVehCollapseCopies` (antes `fbVehCollapseByVin`).
- `fbVehDupPlan` (PURA) + `tools/vehicle-dedupe.node.js` limpian lo heredado (Run workflow →
  Limpiar duplicados: revisar / aplicar). Los procesos fuera de la app usan `tools/fb-rest.js`.

## 2.37.2 — Un vehículo es VIN + fecha de alta; una firma no escribe en una copia suelta

- **`vehicleCopyKey(v)` (app.js, PURA) es LA identidad de un vehículo entre equipos**: VIN +
  `registeredAt`, la misma regla de las marcas de borrado (v24.2). Dos registros con la misma
  clave son COPIAS; un re-ensayo del VIN (otra fecha de alta) es otra prueba. **Nunca volver a
  empatar vehículos por VIN solo en el sync**: `fbMergeAnalyze`/`fbMergeExecute`,
  `_fbLocalHasExtras`, `fbVehCollapseCopies`, el retiro de `fbVehPushPlan` y `fbVehDupPlan` usan
  la clave. Con el VIN solo, un re-ensayo creado en un equipo hacía desaparecer la prueba
  archivada de ese VIN en el otro (lo fija `tests/livesync.node.js`).
- Retirar una copia exige conocer la fecha de alta del documento (`known.info[id].reg`, la
  escribe `fbVehParseDocs`): sin ella no se sabe si es copia o re-ensayo y no se toca.
- **`vehicleCollapseCopies()` corre en `dedupeVehicleIds()`**: junta las copias que un equipo
  guardaba de siembras anteriores a 2.37.1 (y que re-subía a la nube después de la limpieza).
  Se queda el PRIMER objeto con el contenido fusionado y el id del ganador; las referencias del
  id que se va pasan al que queda (`_vehicleIdRepairRefs` + `_vehicleIdRemapPlan`).
- **Una fusión de vehículos actualiza el objeto EN SU LUGAR** (`fbAssignInPlace`), nunca
  `db.vehicles[idx] = …`. Una firma tarda segundos y el sync corre a los 2.5 s de cada guardado:
  reemplazar el objeto dejaba a `submitToApproval` escribiendo en la copia vieja y el envío se
  perdía sin aviso (#189).
- **Todo lo que escribe en un vehículo al volver de una espera (firma, diálogo, `uiPrompt`)
  lo retoma con `cascadeVehicleAfterSign(ref, estadoEsperado)`**, no con la referencia que tomó
  antes de esperar. Si el vehículo ya no existe o cambió de estado, no se escribe y se dice por
  qué. Una siembra (`_fbPullSeed`) sigue reemplazando `db` entero: por eso hacen falta las dos
  cosas.
- Un equipo con código anterior a 2.37.2 sigue empatando por VIN solo: un re-ensayo convive bien
  solo cuando todos los equipos actualizaron.

## 2.37.3 — La copia completa que no cabe no es un error de este equipo

- **`fbSizeBlockToast` (PURA) decide si un módulo que no cabe avisa con toast.** Para `cop15`
  con vehículos por documento (`fbVehActive()`) nunca: la copia `cop15/current` solo la leen
  los equipos anteriores a 2.9.0 y eso lo dice `fbSyncAlerts`. No volver a condicionar ese
  aviso a `fbSync.vehPulled`: el primer empuje de la copia sale al conectar, antes del primer
  ciclo de vehículos, y el toast salía en cada arranque (#191).

## 3.0.0 — Una sola nube, una sola señal

Reemplaza lo que 2.6.0, 2.9.0 y 2.14.0 dicen de las copias completas (`cop15/current`,
`audit/current`): **ya no se escriben, no se leen al conectar y no se escuchan.**

- **`FB_RETIRED_DOCS` + `fbModuleDocRetired(col)`** es el único candado. `fbPush` de un módulo
  retirado no escribe: dispara su camino actual (`fbVehiclesSyncSoon` / `fbAuditFlushSoon`), así
  ningún llamador viejo revive la copia. **`fbPullCollections(enabled)`** (PURA) es lo que se lee
  al conectar. Un módulo que deje de viajar como documento se agrega a `FB_RETIRED_DOCS`, no se
  borra a mano de cada lista.
- Los documentos viejos se quedan en la nube; nadie con 3.0.0 los lee. Borrarlos es opcional y
  solo cuando ningún equipo activo sea anterior a 3.0.0.
- **`pnAlertGroups` (PURA) es LA definición de lo que se LEE de las alertas**: Datos → Alertas,
  Pulso, pestaña DATOS y Resumen del laboratorio cuentan GRUPOS. `pnGetActiveAlerts` sigue
  siendo la lista fila por fila (reporte exportado, filas de HOY). **Toda alerta nueva lleva
  `kind`** (con `_pnAlert`) y su entrada en `PN_ALERT_KINDS`; sin `kind` se agrupa por fuente +
  nivel y se muestra su propio mensaje.
- **Rojo (CRITICA) = detiene una prueba o un resultado**: doble ciego, cilindro crítico,
  calibración vencida de un instrumento de equipo `blocksTesting`, vehículo escalado (regla de
  `digestVehicles`) y módulo que ya no sube. Una alerta nueva que no detiene nada es ALTA o MEDIA.
- **Ordenar por nivel con `pnAlertLevelRank`**, nunca `ORDEN[nivel] || 9` (CRITICA = 0 es falso).
- **"Te toca" es lo de hoy.** Una actividad de HOY que sea deuda acumulada lleva `debt`
  (`cal` | `mtto` | `proy` | `ronda-equipos` | `ronda-proyectos`): `dashInbox` la pone en `.debt`
  y `_dashDebtHTML` la resume. Sigue en su categoría (los recuadros cuentan todo).

## 3.0.1 — Una sola medición del almacenamiento, y lo pesado fuera de localStorage

- Había DOS mediciones de localStorage: `pnStorageScan()` (UTF-8, la de Datos → Sistema) y
  `_getLocalStorageUsage()` (longitud × 2, el tamaño en UTF-16) contra el MISMO tope de 5 MiB. La
  segunda contaba el doble y avisaba "127%" en un equipo al ~60%. Se retiró: **todo aviso o barra de
  almacenamiento lee `pnStorageScan()`**. Un porcentaje > 100 es imposible (el navegador rechaza la
  escritura antes): si una medición lo da, la medición está mal.
- **La foto de "deshacer fusión" vive en IndexedDB** (`kia_emlab_merge_undo`, `_fbMergeSnapPut/
  Get/Delete`), no en `kia_merge_history`: era el 45% del almacenamiento y se reescribía en cada
  pull. La bitácora marca `snapshotIn: 'idb'` y la foto se empata por `id`. **Lo pesado y opcional
  (fotos, respaldos) va a IndexedDB**; localStorage queda para el dato que la app lee síncrono.

## 3.0.2 — Todo lugar donde se teclea un gas usa la unidad de captura

- **Historial → Completar teclea los gases en la unidad de captura** (`_histGasCaptureUnit`) y
  guarda en `g.unit` (`_histGasStoredValue`), igual que Liberación (`_libCollectGasValues`, v18.2).
  **Toda pantalla nueva donde se teclee un gas** convierte en la frontera de lectura con
  `gasConvert(typed, unidadCaptura, g.unit)`; nunca guarda lo tecleado tal cual.
- Un perfil congelado anterior a la unidad de captura no la trae: se toma la del perfil vigente
  para el mismo gas y la misma unidad guardada. Y la unidad queda **a la vista y elegible**
  (selector "Unidad del reporte"): un número en la unidad equivocada es 1000 veces otro.

## 3.1.0 — Captura por región: México son 4 gases en g/mi

- **`LAB_REGION_CAPTURE` (app.js) es LA regla de QUÉ se teclea y EN QUÉ unidad por región**,
  por encima del perfil de la regulación (México = CO, THC, NOx, NMHC en g/mi, opción g/km).
  **No cambia límites ni la unidad guardada**: el juicio sigue siendo el del perfil. Una región
  nueva con otro reporte = una entrada aquí, no un perfil de regulación duplicado.
- **`regProfileForRegion(perfil, región, valores)` (PURA) es LA forma de aplicarla**: conserva
  los gases ya capturados (la evidencia no desaparece) y marca `regionCapture`. Un perfil con
  `regionCapture` ya aplicado (congelado al liberar) pasa tal cual: manda la unidad del liberador.
- **El liberador captura con `_libCaptureProfileFor(vehicle)`**, nunca con
  `getRegulationProfile()` directo; lo ya liberado sigue con `_libGasProfileForVehicle`, que
  aplica la misma regla. Todo camino nuevo que pida gases usa una de las dos.
- **Toda lectura o escritura de un `.lib-gas-input` usa `_libCapUnitFor(g, contenedor)`**, no
  `gasCaptureUnit(g)`: el selector "Unidad del reporte" cambia la unidad por contenedor.
- El F05 imprime en la unidad de captura **solo** con `regionCapture` (México); Europa sigue en la
  unidad guardada y su huella (`tests/f05.e2e.js`) no cambia.

## 3.2.0 — México se juzga con la NOM-042 C-VP (la regla de región también elige la norma)

Matiza lo que dice 3.1.0 ("no cambia límites"): una regla de región puede además decir con QUÉ
norma se juzga, porque el alta de México nunca trae la correcta (la empresa los arma como EURO-5).

- **`LAB_REGION_CAPTURE[región].regulation = {from, to}` + `labRegionRegulation` (PURA)**.
  `_libGetVehicleRegulation` la aplica DESPUÉS de `regulationOverride` y ANTES del alta. **La
  regulación del alta sigue siendo la identidad** (`copVehicleFamilyKey`, `tpFamilyKeyForCfg`,
  `copInScope`, reglas del plan): nunca usar la de la región para agrupar.
- **Un perfil que una regla necesita va en `DEFAULT_REGULATION_PROFILES` y
  `getRegulationProfile` cae a `labRegionBuiltinProfile`** si el conjunto del laboratorio no lo
  tiene: con límites publicados, los de fábrica no se reinyectan (2.7.0) y sin respaldo la
  liberación de México quedaría sin perfil. Regulaciones ofrece agregarlo (`pnRegAddBuiltin`).
- **Lo que se CITA es `_libJudgedRegulation(vehicle)`** (nombre del perfil congelado, o el
  vigente): PDF y aprobación. Una prueba liberada con EURO-5 no se re-etiqueta como NOM-042.
- **Sin factor de deterioro**: se compara el valor crudo (decisión del laboratorio, igual que
  2.29.0). El reporte de certificación NOM-042 aplica DF e incertidumbre; eso no entra aquí.

## 3.2.1 — La fecha de "anterior al checklist" es la de la prueba

- **`releaseIsBeforeChecklist(v)` toma la fecha MÁS ANTIGUA** entre `testData.testDatetime`, la
  firma del liberador y `archivedAt`, y solo responde `true` en `pending-approval`/`archived`.
  **Una firma con `retro: true` (capturada en Completar) no fecha la liberación**: lleva el día en
  que se capturó. Antes una prueba de febrero archivada en octubre, o con firma retroactiva,
  dejaba el checklist del F05 en blanco.
- **Todo dato capturado en un llenado retroactivo debe marcarse `retro`**, y ninguna regla que
  dependa de "cuándo se liberó" debe leer una fecha `retro`.
- **El F05 ya no imprime la leyenda de checklist retroactivo** (decisión del laboratorio): lo
  asentado solo se declara en la app (Completar: "auto · anterior al checklist"), y lo
  confirmado queda en la línea de tiempo y la auditoría. Esto reemplaza "el PDF lo declara en el
  pie" de v23.3.
- **Completar cuenta el checklist** (`histRowFacts`: vacías → `miss`, asentadas solas → `soft`):
  sin eso el botón desaparecía en cuanto el formulario estaba completo. Elegir el valor de una
  fila asentada sola la CONFIRMA (`histChecklistSet`, `histChecklistConfirmAll`).
- El F05 no se imprime con huecos en el checklist: `generateCOP15PDF` lo rechaza como a un campo
  faltante (la fila F05 sigue siendo de `validatePdfCompleteness`).

## 3.2.2 — Firmas del F05 en pruebas capturadas después

- En una prueba anterior al checklist (`releaseIsBeforeChecklist`), el F05 imprime la firma del
  liberador **sin fecha** y la del aprobador como **"Registro en plataforma: dd/mm/aaaa"**
  (`_pdfDayDMY`, sin hora), por decisión del laboratorio. Las pruebas normales siguen con fecha y
  hora. **Nunca se cambia la fecha guardada de una firma**: las horas exactas quedan en
  `signatures.*.signedAt`, la línea de tiempo y la auditoría; esto solo decide qué imprime la hoja.

## 3.3.0 — Imprimir las hojas F05 en lote (`js/cop15.js`)

- **`f05Readiness(v)` es LA definición de "este vehículo puede emitir su Hoja COP15-F05"**
  (`{ok, why, text, missing}`): histórico, propósito, `validatePdfCompleteness`, checklist. La usa
  el gate de `generateCOP15PDF` y la impresión en lote; una regla nueva para emitir el F05 va ahí.
- **Un lote de F05 se arma con `generateCOP15PDF(id, {returnDoc, silent, intoDoc,
  intoDocHasPages})`**, nunca con una página "resumida" aparte (eso hacía el lote viejo y no era
  el F05). Con `intoDoc` la hoja numera solo sus páginas (`_p0`) y `doc.text` se envuelve una sola
  vez por documento (`doc._f05RawText`): envolverlo por hoja anidaría `_pdfSafe`.
- `returnDoc`/`silent` saltan el gate: todo llamador que junte hojas debe filtrar antes con
  `f05Readiness` (`histPrintPlan`), o imprimiría hojas con huecos.
- Imprimir = `iframe` oculto con `blob:` + `contentWindow.print()`; si falla, se abre o descarga.
  El lote se audita (`f05_lote`).

## 3.5.0 — Resumen por turno (`js/digest.js`, `tools/digest-check.node.js`)

- **`digestSlotDue(lp, state)` (PURA) es LA regla de qué resumen toca**: `inicio` (7:00–15:59) o
  `fin` (16:00+), uno de cada uno por día hábil (`DIGEST_SHIFT`, `digest/state.lastDigestSlot`).
  Si el de inicio no salió, a las 16:00 sale solo el de fin. Sin `lastDigestSlot` = inicio.
- El workflow intenta cada 5 min (7:00–7:55 y 16:00–16:55) porque GitHub omite y atrasa sus
  tareas programadas. Primero corre el verificador (`digest-check`, solo lee `digest/state`, sin
  instalar nada); si el turno ya salió, el envío no arranca. Ante un error de lectura responde
  "toca" y el envío vuelve a decidir con la misma regla.
- El estado se guarda **justo después** de enviar el correo, no al final: si algo falla después,
  la siguiente corrida no repite el correo.

## 3.6.0 — Instrumentos en calibración (`js/inventory.js`)

- **`eq.calOut = {at, by, expectedBack, provider, note}`** = enviado a calibrar. `invCalStatus`
  devuelve `encalibracion` (con `late` = días después del regreso esperado): NO es `vencido`, así
  que alertas, HOY, ronda y resumen lo dejan fuera solos. Con `late > 0` hay alerta `cal-regreso`
  (ALTA) y fila de HOY. Escritores: `invCalSendOut` / `invCalBack` (`inventory.manage`, auditados);
  **`_invApplyCalibration` lo termina** (también la importación del F11).
- Sync: el conflicto de un instrumento también compara `calOut`; `_fbMergeEquipCalOut` (PURA,
  simétrica) toma el lado con `updatedAt` más reciente —también si lo quitó— y lo descarta si hay
  una calibración del día del envío o posterior.

## 3.7.0 — Re-test copia la ficha del ICMS (`js/homolog.js`)

- **Matiza 2.29.0** ("no autollenar con la unidad anterior de la misma configuración"): eso sigue
  valiendo entre UNIDADES distintas. Para el **mismo VIN** (re-test) sí se copia: **la Work Order
  es fija por VIN y no cambia nunca** (confirmado por el laboratorio), así que su ICMS tampoco. Solo lo hace el botón "Copiar config" del aviso de
  re-test, nunca solo.
- `homoPreviousFichaForVin` (PURA) elige la prueba archivada más reciente con coeficientes. La
  ficha copiada se guarda con `source: 'retest'` + `fromVehicleId`: nunca se presenta como si se
  hubiera cargado el ICMS en esta prueba.

## 3.7.1 — El ICMS del re-test se llena solo (`js/homolog.js`)

- **`homoAltaAutoPrev()` es LA regla del autollenado**: VIN completo + Europa + bloque vacío +
  sin ICMS cargado ni fila del catálogo elegida → ficha de la prueba anterior del VIN. Lo llama
  `homoAltaSync`, y el listener `input` del VIN llama a `homoAltaSync` en cada tecla. Un camino
  nuevo que cambie el VIN o la región del Alta debe pasar por `homoAltaSync`.
- **Una ficha copiada pertenece a SU VIN** (`_homoAltaPrev.vin`): si el VIN cambia, se retira.
  "Quitar" marca ese VIN en `_homoAltaPrevOff` para no volver a llenarlo.

## 3.8.0 — Corregir una prueba de formato simple (`js/cop15.js`)

- **`histCompleteFields(vehicle)` es LA lista de campos que se completan o corrigen**:
  `PDF_REQUIRED_FIELDS` (emisiones) o `SIMPLE_REQUIRED_FIELDS` (todo propósito que no es de
  emisiones). Un campo nuevo del formato simple va en ese descriptor; nunca volver a escribir sus
  campos a mano en `validatePdfCompleteness`.
- **Un modal o una regla que sirva a "todas las pruebas" no puede suponer emisiones**: gases,
  checklist y firma del aprobador solo existen en emisiones (`isEm` en `histOpenCompleteModal`).
  Antes Completar solo se ofrecía para emisiones, y una OBD II archivada no se podía corregir.
- `vehicleTestDate` lee `testData.simple.datetime` como respaldo. `tpCalendarTests` sigue con
  `testDatetime` solo (2.32.0); llevar las pruebas de formato simple al calendario es otra decisión.

## 3.9.0 — Training (`js/app.js`, `js/cop15.js`)

- **`isTrainingPurpose(p)` (app.js)**. Training es formato simple y queda **fuera de
  `TP_PURPOSES_VALID` a propósito**: con eso `tpAutoFeedFromRelease` / `tpCreditReleaseToWeek` no
  dejan evidencia ni crédito, y el REQ y la cobertura no lo ven. No agregarlo a esa lista sin
  decidir antes qué cuenta (`tpPurposeCountsForReq` trata un propósito desconocido como "cuenta").
- **Su FE y su CO₂ viven en `testData.simple.training`, nunca en `gasResults`**: lo que está en
  `gasResults` lo leen el CoP, el SPC y el F05 como resultado verificado.
- `TRAINING_REQUIRED_FIELDS` es su descriptor (lo devuelve `histCompleteFields`); un campo con
  `when` se evalúa con `td = vehicle.testData`. Toda pantalla que pregunte qué es obligatorio en
  una prueba usa `histCompleteFields(vehicle)`, no `PDF_REQUIRED_FIELDS` directo.

## 3.9.1 — La revisión del F05 es la de su fecha (`js/cop15.js`)

- **`f05RevisionFor(día)` (PURA) es LA definición de qué revisión y fecha de emisión imprime el
  encabezado del F05** (`F05_REVISIONS`, `{rev, since, emission}`). Reemplaza lo que 2.1.2 dice
  ("revisión y fecha escritas en el encabezado"): nunca volver a escribir la revisión fija. Una
  revisión nueva = una entrada al final con el día en que entra en vigor; si cambia también el
  DISEÑO de la hoja, las pruebas anteriores tendrían que seguir saliendo con el diseño viejo
  (ronda propia, con aprobación del laboratorio y `F05_UPDATE=1`).
- **`f05RefDay(vehicle)`** = el día más antiguo de la hoja (recepción → archivado), sin firmas
  `retro` (regla de 3.2.1).

## 3.10.0 — El cuarto de gases en 3D (`js/cuarto.js`)

- **`INV_ROOM_LAYOUT` es LA definición de dónde está cada zona en el cuarto** (paredes, buffers,
  diablito, cuartito de inflamables, puertas, muros). Está horneado a propósito (criterio de
  v20.4): el cuarto no cambia entre equipos. **El plano no guarda nada propio**: la posición
  sigue siendo `gas.zone` y el número de posiciones `invState.zones[].slots`. Una zona de línea
  (`from`→`to`) reparte las que tenga; un buffer llena sus filas y luego los grandes; lo que no
  se puede dibujar sale en `extra` / `unplaced` y **se declara** (regla v22.5).
- La numeración de una pared va **de izquierda a derecha como se ve de frente** (A01 junto a la
  puerta de abajo, C01 al fondo). Si el laboratorio numera distinto, se invierte `from`/`to` de
  esa zona; nada más cambia.
- **`invRoomScene(layout, zones, gases)` es LA escena** y es PURA: todo consumidor que pregunte
  "¿qué cilindro está en qué lugar del cuarto?" la llama. `invRoomParseCode` empata con el id
  de zona más largo (una zona puede tener 2 letras); **`invZonePosition(code)` (inventory.js)**
  es la forma de sacar el número de posición — nunca `code.slice(1)`.
- **`invRoomProject(x, y, z, cam, centro)` es LA proyección** (giro `az`, inclinación `el`,
  90 = plano); `d` es la profundidad y la escena se pinta de menor a mayor (algoritmo del
  pintor). Zoom y desplazamiento NO reproyectan: son el `transform` de `#rm-cam`. Girar o
  inclinar sí repinta.
- Un muro cuya normal apunta lejos de quien mira es de fondo (sólido); el resto es translúcido
  (`invRoomWallIsBack`). **Todo lo decorativo del SVG lleva `pointer-events: none`**: el muro
  de frente se pinta encima de los cilindros y se quedaba con el toque. Y las clases del SVG no
  se comparten con las del DOM (`.rm-reg` es el tablero; `.rm-panel` el panel lateral).
- **Los escritores son los de Consumibles**: `invAddReading` (origen `'cuarto'`),
  `invDropCylinder` (con `authRequire`, auditoría `gas_moved` con antes/después, devuelve
  `true`/`false`) y **`invGasSetStatus(id, status, opts)`**, LA forma de cambiar el estatus
  fuera del formulario. El sello `updatedAt` lo pone `invSave()` (`stampRevisions`, v24.3): no
  hay que sellarlo a mano.
- **Recepción obligatoria**: `invRoomReceptionZones()` (kinds `cart`, `buffer`; diablito
  primero). El alta de un cilindro NUEVO solo ofrece esas zonas, propone la primera libre
  (`_invNextFreeSlotIn`) y nace `Stock`; `invSaveGas` lo rechaza en el campo si no.
  Las importaciones (F11, reporte de consumibles) no pasan por el formulario y no se tocaron.
- Gestos (`_invRoomBindStage`): con ratón, arrastrar un cilindro lo mueve; con el dedo,
  arrastrar desplaza la vista y **mantener presionado 320 ms** mueve (si no, no habría cómo
  desplazarse). Dos dedos = pellizco. El SVG lleva `touch-action: none`. Teclado: cilindros y
  posiciones son `tabindex=0`; Enter/Espacio = tocar, Esc = cancelar.
- **Conectados (kind `wall`) = barrita de nivel; el resto = etiqueta.** `invRoomLevelTone` es
  LA definición del color: anaranjado y rojo son `invGasLevel().status` (`bajo`/`critico`),
  nunca otros umbrales — el plano no puede decir "bien" de lo que las alertas dan por bajo
  (v21.1). El amarillo (`INV_ROOM_HALF_PCT`) es solo visual. `invRoomStockTag` es LA etiqueta
  de un no conectado: "Lleno" solo con ≥ `INV_ROOM_FULL_PCT` o sin lecturas; uno a medias dice
  su %. La tapa lleva el color (se ve aunque la fila tape las barritas) y va como `style`, no
  como atributo `fill`: la regla `.rm-dome` le ganaría al atributo.
- Etiqueta fija solo en los cilindros de pared: en buffers, diablito y cuartito van pegados y se
  enciman desde cualquier ángulo, así que ahí el nombre va en `<title>` (al pasar el ratón) y en
  el panel. `chipOffset` en el layout separa la etiqueta de una zona cuando choca con la vecina.
- El ciclo del cilindro (recepción → conectado → en uso → vacío) se **deriva**
  (`invRoomLifecycle`), nunca se guarda.
- Cámara, vista y etiquetas son preferencias del equipo (`uiPref('roomCam' | 'invMapView' |
  'roomLabels')`), no se sincronizan.
- **Entrar a una zona = la MISMA escena con otra cámara.** `zone.face` es el giro desde el que
  se ve de frente; `invRoomFocusCam` es LA cámara (en pantalla angosta, `opts.view/minGapPx`
  acerca más y arranca por la izquierda) y `_invRoomFly(from, to, onFrame, done)` la interpola
  (~820 ms, sin animación con movimiento reducido) repintando SOLO la escena. `onFrame(k)` mueve
  lo que acompaña al vuelo con el mismo `k`: `_invRoom.explode` (`{zona: 0..1}`, un buffer se
  abre mientras otro se cierra) y `_invRoom.offOpacity` (la variable CSS `--rm-off`: el resto se
  desvanece; NO con transición CSS, la escena se reconstruye en cada cuadro). **Nunca volver a
  una "vista de frente" dibujada aparte**: el cruce entre dos dibujos se leía como dos modelos
  (lo pidió así el laboratorio).
- **Durante el vuelo la escena va en modo ligero** (`opts.lite`): lo que se desvanece lleva
  solo cuerpo y tapa, sin posiciones vacías, tableros, marcadores, recuadros ni loseta, y no se
  mide el SVG (`getScreenCTM` fuerza recálculo de diseño). Es lo que da 60 cuadros/s en
  escritorio. Algo nuevo que se agregue a la escena debe saltarse en `lite` si no es de la zona.
- **Un buffer abierto queda en UNA fila** (`invRoomExplodeOffset`): la fila del fondo se
  desliza a un lado. Se probó separar las filas hacia el fondo y no sirve: la escena se hace
  honda, la cámara se aleja y los datos se enciman.
- **Los datos grandes** (`_invRoomFocusLabel`) tienen tamaño fijo en pantalla (la letra se
  divide entre `pxPerUnit`) y su detalle depende del espacio real entre cilindros (`full` ≥ 64
  px, `mid` ≥ 40, `min`); tras acercar o alejar a mano se vuelven a medir (`_invRoomApplyCam`).
- **El tablero mide la pantalla** (`_invRoomFitStage`): alto = ventana − lo que se queda pegado
  arriba (`.platform-bar` + la `.tp-header` de la sección) − la barra de abajo, y se alinea con
  `scrollIntoView` + `scroll-margin-top` (no `window.scrollTo`: el desplazamiento suave se
  interrumpía y en el teléfono no llegaba). Un `<svg>` absoluto necesita alto explícito:
  `height: auto` no lo estira entre `top` y `bottom`.
- **La ventana flotante** (`#rm-panel`, `_invRoomPlacePop`) se coloca junto al elemento
  elegido (derecha si cabe, si no izquierda) y se recoloca con cada movimiento de cámara; en
  el teléfono es una hoja abajo (CSS). Lo secundario va en `<details class="rm-more">`.
- En la vista general los no conectados NO llevan etiqueta suelta: la tapa da el color y el
  recuadro de la zona resume (`invRoomZoneSummary`). El recuadro es tocable (`.rm-chip`,
  `data-zone`) y entra a la zona; ojo, la ventana flotante puede taparlo (para eso están los
  botones de zona de la fila de arriba).
- Pendiente declarado: la gasolina todavía no está en el plano (se extiende si el diseño
  convence) y la ronda de lectura aún no confirma la posición ("¿sigue en A03?").

## 3.11.0 — El cuarto de gasolina (`js/cuarto.js`, `js/inventory.js`)

- **La misma escena sirve a los dos cuartos.** `_invRoomL()` es EL plano vigente
  (`INV_ROOM_LAYOUT` o `INV_FUEL_ROOM_LAYOUT`) y `_invRoomWhich()` el cuarto elegido
  (`uiPref('roomWhich')`, por equipo). En el código de pantalla nunca volver a escribir
  `INV_ROOM_LAYOUT` a secas: pasa por `_invRoomL()`. Las funciones PURAS reciben el plano
  (`opts.layout` en `invRoomSceneSVG`; olvidarlo pinta el cuarto de gases con los datos del otro).
  Cambiar de cuarto (`invRoomSwitch`) reinicia selección, zona abierta, filtro y cámara; cada
  cuarto guarda su cámara (`roomCam` / `roomCamFuel`).
- **El plano de gasolina está horneado** (criterio de 3.10.0): tarimas T1–T6 de 2 × 2
  (`_invFuelPallet(cx, cy, face, label)`; 1-2 atrás, 3-4 adelante, de izquierda a derecha
  vistas desde `face`) y las boyas como UN tambo (`B`, `kind: 'tote'`). Código de posición con
  separador (`layout.codeSep`: "T1-2"); `invRoomCode`/`invRoomParseCode` lo reciben. Las zonas
  salen del plano (`invFuelRoomZones`), no de `invState.zones`.
- `layout.item === 'drum'` dibuja tambos (radio/alto por zona, `def.base` = altura de la tarima;
  al abrirse bajan al piso). `layout.marks` son marcas del piso (el drenaje). Algo nuevo de la
  escena que no sea de la zona abierta se salta en `lite` (regla de 3.10.0).
- **`invRoomExplodeOffset` abre a lo largo de la fila del frente en cualquier dirección**
  (una tarima vista de lado corre en y); `def.openSp`/`openGap` la separan. Con filas en x es el
  mismo cálculo de 3.10.0 (lo fija `tests/gasolina.node.js`).
- **El recuadro de una tarima va en el piso, enfrente, y se pinta por profundidad** (en `solid`,
  no en `over`): encima de los tambos tapaba los de atrás y no dejaba tocarlos. `chipOffset`
  lo corre cuando hay otra tarima justo enfrente.
- **Un tambo es un `invState.fuelTanks[i]`**: posición `tank.pos`, tipo `tank.typeId`. El
  catálogo `invState.fuelTypes` lo decide el laboratorio; **`invFuelTypeOf(tank)` es LA forma de
  saber el tipo** (sin `typeId`, el de su `regulation`), **`invFuelTankLevel(t)` LA del nivel**
  (mismos umbrales que `invGasLevel`) y **`invFuelTypeTotals(types, tanks)` LA de los totales**
  por tipo; las tres son PURAS. Un tambo sin tipo va a "Sin tipo" y se declara.
- Escritores (nunca a mano): `invFuelTankCreate`, `invFuelMove`, `invFuelSetStatus`
  (`INV_FUEL_STATUSES`), `invFuelSetType`, `invFuelTypeSave`, `invFuelTypeDelete`. El tipo
  **manda sobre la regulación** del tambo, que es la llave del descuento de `invLogTestUsage`;
  con varios candidatos, el descuento sale del **Abierto**.
- **`invState.fuelTypes` es `undefined` hasta sembrarse** (`_invFuelTypesEnsure`, en
  `invPreloadData`): no darle default `[]` o la siembra no corre. Los sembrados llevan id
  estable (`invFuelTypeSeedId`) para que dos equipos no los dupliquen. Borrar deja `deleted`.
- Sync: `invFuelTypesUnion` (PURA, simétrica) en `merge_all` y `new`; `invFuelTypesNewTo` en
  `hasWork` y `_fbLocalHasExtras`; `fuelTypes` en `_fbPullSeed`, la huella y el puntaje local.
  Toda clave nueva del cuarto de gasolina que viaje sigue ese patrón.
- **Lo que existía antes de los tambos eran TOTALES por tipo** (decisión del laboratorio: "no hay
  ninguno de 400"). `_invFuelLegacyMark` los marca UNA vez (`legacyTotal: true` = sin `pos` al
  cargar; un tambo nuevo nace `false`) e `invFuelIsLegacyTotal(t)` es la forma de preguntarlo.
  Un total anterior **no es un tambo**: no va en el cuarto (`invFuelRoomItems`), ni en la ronda si
  su tipo ya tiene tambos, ni le gana el descuento a un tambo. `invFuelTypeTotals` lo usa solo
  mientras su tipo no tenga tambos (`fromLegacy`): nunca sumar los dos.
- **El reporte semanal, su correo, su importación y la alerta de comprar gasolina son POR TIPO**
  (`invConsumablesReportRows().fuel` sale de `invFuelTypeTotals`); el nivel de pedido es del tipo
  (`fuelType.reorderLevel`), no de un registro. El consumo semanal del tipo une la historia de los
  totales anteriores y de los tambos (`invFuelTypeWeeklyUsage`).
- **`invInstalledCylinders(gases, {wallZones, parse})` (PURA) es LA definición de "instalado"**
  (En uso, o en una pared con tablero y no vacío) **y de "hay stock del mismo"** (mismo
  `invGasConsumableKey` —especie + concentración— en `Stock`/`Spare`; vencido aparte).
- **El resumen por correo trae el cuarto** (`digestInventory(inv)`, compone las definiciones de
  Consumibles; sin inventario devuelve `{missing:true}` y el correo lo dice). `tools/daily-digest`
  lee `inventory/current` sin abortar si falla; `tools/digest-env` carga `inventory.js` y
  `cuarto.js` completos (las paredes con tablero salen de `INV_ROOM_LAYOUT`). Un registro de la
  nube sin `legacyTotal` se lee con la misma regla, en copia.
- Pendiente declarado: la ronda de lectura todavía no agrupa los tambos por tarima.

## 3.12.0 — CoP por año calendario y estatus semanal (`js/copreport.js`)

- **Corporativo cuenta el CoP por AÑO CALENDARIO**: lo producido de enero a diciembre por familia,
  todos los MY juntos. **`copYearKeyOf(familyKey, year)` es LA familia del año**: la misma clave de
  8 segmentos con el MY reemplazado por `CAL 2026`. Va ENCIMA de la de siempre (regla v19.1):
  `copVehicleFamilyKey`/`tpFamilyKeyForCfg`, las series SPC y los juicios guardados NO cambian, y
  `_copFamilyEmissionReg` (parts[4]) sigue sirviendo. `copYearOfKey(key)` dice si una clave es del año.
- **`copVehicleInFamily(v, key)` es LA forma de preguntar si un vehículo es de una familia** (por año
  modelo: igualdad de siempre; por año calendario: misma familia sin MY y fecha de prueba
  `vehicleTestDate` en ese año). Todo código del validador que filtre vehículos por familia la usa,
  nunca `copVehicleFamilyKey(v) === key` (ya migrados: mesa, `_copVinTests`, exclusiones, CO₂).
- **`copLotRequired(units)` es LA regla de corporativo** (3 ensayos hasta 7,500 u; +3 por cada 5,000
  o fracción después). **No reemplaza a `tpFamilyRequired`** (2.36.0, reglas del laboratorio para el
  Plan): son dos preguntas y se quedan separadas. Solo la usa el reporte CoP.
- **`copYearProduction(src)` (PURA) es LA producción del año**: suma los meses del plan importado
  (`tpMonths()` + `planData[].m`) que caen en el año; **un mes que el plan no trae, o que viene en
  cero para TODO el plan, es "sin dato" y se declara**, nunca se lee como cero. Lo capturado en
  `copState.yearProd[año][claveAño].m[i]` (real) manda sobre el plan, mes por mes. `count_hist`
  NO es producción del año (es acumulado): no usarlo para esto.
- **`copYearReportCompute(src)` (PURA) es LA definición del estatus semanal**: hechas = ensayos que
  cuentan (`copTestCounts`, alcance `copInScope`) con fecha de prueba ≤ corte; la semana anterior
  sale del corte GUARDADO (`copState.yearCuts[lunes]`, lo que se reportó) y si no hay se deriva por
  fecha y se dice; el avance suma `min(hechas, REQ)` por familia (lo que sobra en una no tapa otra);
  el veredicto lo da `verdictOf` (en la app, `_copRepVerdict` = mismos gases/límites que el Panorama).
- `copYearReportModel` (memo por corte + `_copRev` + `tpState._lastSave`) es lo que leen el
  Panorama, el reporte y el validador. **Abrir el estatus de la semana en curso guarda el corte**
  (`copRepRecordCut`, uno por semana: queda el último); un corte de otra fecha solo se consulta.
- **`copYearReportHTML(m)` es PURA y con estilos LITERALES** (sale por correo e impreso); sin VINs
  ni valores de gases. `copYearReportDocument` agrega `@page` y las reglas de pantalla angosta
  (tarjetas por familia). Lo mismo se ve en la app (iframe `srcdoc`), se imprime, se copia
  (`ClipboardItem` text/html) y se envía.
- **`copState.yearProd`, `yearCuts` y `yearExclude` son del laboratorio** (viajan en `cop/current`,
  van en `copPersist`/`copLoad`) y el pull los UNE (`copRepProdUnion`, `copRepCutsUnion` —tope
  `COP_REP_CUTS_KEEP` semanas—, `copRepExcludeUnion`; simétricas). Regresar una familia deja
  `excluded:false` (la marca que gana por fecha). `uiPref('copGroupBy')` ('cal' | 'my') es del equipo.
- Escribir producción real o excluir familias pide `plan.manage` en la capa de datos y se audita
  con antes/después (`produccion_real`, `reporte_familias`); el corte audita `cop_corte_semanal`
  una vez por semana.
- **Una familia sin producción en el año no va al reporte** (aunque tenga ensayos: `m.noProduction`),
  y **lo que queda fuera —sin producción, excluidas, fuera del alcance— NO se menciona en el HTML
  compartido** (decisión del laboratorio). Solo la app lo lista (`_copRepLeftOutHTML`, barra del visor).
- **Envío automático**: `digestCopDue(lp, state, settings)` (digest.js, PURA) → `{week, cut}` = el
  viernes más reciente desde las 7:00 (corte = ese viernes), una vez por semana
  (`digest/state.lastCopWeek`) y solo con `settings.copTo`. **Si falla se reintenta en cada corrida
  hasta que salga** (lunes–jueves siguen con el corte del viernes); sin `lastCopWeek` solo sale el
  mismo viernes, para no mandar una semana vieja al estrenarse. `tools/daily-digest`
  lee `cop/current` y `settings/regulations` (perfiles publicados → `__setRegProfiles`) y calcula
  con el código REAL (`tools/digest-env.js` carga `vets.js`, `cop_validator.js` y `copreport.js`):
  sus números son los de la app (lo fija `tests/digest.node.js`). No escribe en `cop/current`; si
  la app no guardó corte la semana pasada, compara contra `digest/state.copLastCut`. El verificador
  (`digest-check`, que también lee `settings/digest`) cuenta el estatus CoP.

## 3.13.0 — El CoP de corporativo en el reporte y en el Plan (`js/cop_validator.js`, `js/copreport.js`, `js/testplan.js`)

Reemplaza lo que v19.0 y 3.12.0 dicen del ALCANCE (normas × regiones) y de la regla del reporte
(lotes para todo).

- **`COP_HQ_RULES` es LA definición de qué entra al CoP**: parejas región + norma con su regla
  (`'lot'` = `copLotRequired`; `'one'` = 1 por familia con producción en el año). Europa
  PRE-EURO 7 y General EURO-6C → lotes; Medio Oriente EURO-5 → 1; Europa EURO-5 NO entra
  (decisión del laboratorio, 20-oct-2026). **`copHqRuleFor(x)`** (PURA) es la forma de
  preguntarlo; sin `copState.scope` personalizado, `copInScope` = tiene regla. Una pareja nueva
  = una fila ahí, no otra lista de normas. Los textos dicen el alcance con `copScopeLabel()`.
- **`copYearRequired(rule, units)`** (PURA) es el REQ de una regla; el reporte ya no llama
  `copLotRequired` directo. Cada familia lleva `rule` (de `copYearProduction`, `ruleOf`).
- **El Plan pide el REQ de corporativo para esas familias** (`tpState.copReqMode`, encendido
  salvo que se apague en Plan → Reglas; leerlo con `tpCopReqModeOn()`):
  - pendiente = REQ del año − ensayos que cuentan − en curso − declaradas
    (`copYearPlanPending`, PURA). REQ y hechas salen de **`copYearReportModel`**: el Plan y el
    estatus dan el mismo número por construcción (también respeta ⚙️ Familias y la producción
    real). No recalcularlo por otro lado.
  - en curso = vivos (`vehicleIsLive`, o histórico pendiente) del alcance, cuyo propósito
    acredita, con fecha de prueba (o de alta) en el año;
  - de la lista de probadas solo cuentan las **declaradas del año** y las filas que simula el
    horizonte (`source:'plan'`): lo demás ya está en `db.vehicles`;
  - el reparto (`copYearPlanSplit`, PURA) va solo a configuraciones sin pausar con producción
    en los meses que vienen; la que acredita lo cubierto (`rep`) lleva además las hechas, para
    que una familia cumplida cuente como cumplida en la cobertura.
- En el análisis, una fila con `copYear` tiene `required`/`deficit` de la familia del año y
  `testedN` de la configuración (evidencia). **No comparar `testedN >= required` para decir
  "cumplida"**: usar `deficit === 0` (el simulador se migró).
- Toda caché que cuente probadas incluye `tpCopReqRev()` (cambia con `_copRev` y el día).
- `copYearReportModel` carga el estado del CoP si nadie lo ha abierto (`copInitState`): el Plan
  lo pide desde el arranque.
- Sync del interruptor: `tpCopReqModeUnion` / `tpCopReqModeNewTo` (gana `at` más reciente) en
  `_fbPullSeed`, `merge_all`, `hasWork` y `_fbLocalHasExtras`.

## 3.14.0 — El laboratorio en el mapa (`js/sitio.js`)

- **`SITE_LAYOUT` es LA definición de lo fijo** de la celda y el acondicionamiento (muros,
  ventanales, dinamómetro, pared del túnel, los 5 lugares: `dino`, `c1`…`c4`). Horneado y
  **provisional** (salió de fotos, 20-oct-2026): si el laboratorio corrige la forma, se edita aquí.
  Orientación: el coche del dino mira al este (ventilador); control al sur; acondicionamiento al
  este tras el ventanal que se abre.
- **Los equipos NO son fijos**: `invState.siteItems` (viajan con Consumibles). `siteItemsEnsure`
  siembra `SITE_ITEMS_SEED` UNA vez (`undefined` = nunca sembrado; no darle default `[]`, patrón de
  `fuelTypes` 3.11.0). Todo cambio pasa por `siteItemSave` (permiso `inventory.manage`, auditoría
  con antes/después); quitar = `deleted:true`. Un equipo se liga a `invState.assets` por
  `assetId`; su color sale de `siteItemHealth` (peor `invCalStatus` de sus instrumentos +
  `invMaintOverdue`). Toda clave nueva del plano que viaje sigue el patrón de `siteListUnion`.
- **Las unidades se distinguen SOLO por VIN** (decisión del laboratorio): con alta, su lugar es
  `vehicle.site` (escritor `siteVehicleMove`); sin alta, `db.siteUnits` (`siteUnitSave`, en
  `FB_VEH_META_KEYS`). **No agregar un campo de "dueño"**: "nuestra" = su VIN tiene alta.
  `siteSpotsModel` (PURA) es LA definición de quién está en cada lugar y declara choques y lugares
  que el plano no tiene. Un lugar nuevo = una entrada en `SITE_LAYOUT.spots`.
- **El reposo se DERIVA** (`siteSoakStatus`: preacondicionamiento + `tpSoakHoursFor`), nunca se
  guarda; el temporizador local `kia_soak_timer` no se tocó.
- **"En curso" en sitio.js es `_siteLive`** (no `status !== 'archived'`: lo prohíbe
  `tests/historico.node.js`).
- **`uiPrompt` (app.js) usa el campo de SU diálogo** y lo quita del DOM al cerrar: con Enter el
  diálogo solo se escondía y el siguiente `getElementById('_ui_prompt')` leía el viejo.
- El selector de mapa es `_invRoomSwitchHTML()` (cuarto.js); `invRoomRender` delega a `siteRender`
  con `uiPref('roomWhich') === 'lab'`. Cámara del laboratorio: `uiPref('roomCamLab')`.

- **La forma de un equipo es solo su dibujo**: `siteItemShape(it)` (`SITE_SHAPES`; los sembrados
  sin `shape` la deducen de su id) y `siteItemFront(it)` (n/e/s/w, hacia dónde mira; un sembrado
  sin `front` toma el de `SITE_ITEMS_SEED`). Los detalles van en `_siteDeco` sobre la cara del
  frente (y algo en las otras, para reconocerlo desde cualquier ángulo); `_siteBoxSVG(…, deco)`
  ordena las caras por profundidad. Una forma nueva = entrada en `SITE_SHAPES` + su rama en
  `_siteDeco`. El auto es un perfil extruido (`SITE_CAR_PROFILE`); su color sale de `--st-car`
  por tono de estado. Los colores derivados usan `color-mix`, no `filter` (miles de polígonos).

## 3.14.1 — El teclado en pantalla no es un cambio de pantalla

- **Un oyente de `resize` que repinta debe ignorar un cambio SOLO de alto mientras se escribe**
  (`_invRoomTyping` en cuarto.js): en tableta y teléfono el teclado achica la ventana. Repintar ahí
  destruye el campo, cierra el teclado y vuelve a disparar `resize`: parpadeo sin fin (#213).
- **Un panel que se repinta con `innerHTML` y tiene campos conserva lo tecleado y el foco** si la
  selección es la misma (`_invRoomPanelKeep`/`data-key`); lo guardado se suelta antes de repintar
  (`_invRoomPanelForget`). Un sync que llega a media escritura no debe borrar lo que se teclea.
- Un contenedor con `overflow:auto` y `align-items:center` desborda por ARRIBA, fuera del scroll:
  centrar al hijo con `margin:auto` (`#auth-content`).

## 3.14.2 — Los gases son los del reporte semanal (`js/inventory.js`, `js/firebase-sync.js`)

- **`_fbGasKey(g)` es LA identidad de un cilindro entre equipos** (`id` → `controlNo` → `name`).
  El No. de control se EDITA (lote nuevo del proveedor): emparejar por él duplicaba el cilindro
  en el otro equipo. Todo código del sync que compare cilindros la usa.
- **`invGasRepair()`** (catálogo + `invGasesDedupe` + correcciones de la semilla) corre en
  `invPreloadData` y tras cada pull de inventario; es idempotente. `invGasesDedupe` es PURA y
  SIMÉTRICA (orden canónico): gana `updatedAt`, después la última fecha de `timeline`.
- **`INV_GAS_TYPES_SEED` es el catálogo de lo que compra el laboratorio** (el reporte semanal).
  Una concentración se escribe con la MISMA cadena que guarda el cilindro (`'1 %v'`): el alta la
  ofrece y el emparejador la compara. Un cambio al catálogo de fábrica agrega la versión anterior
  a `INV_GAS_TYPES_OLD`, para que `invGasTypesRepair` sepa qué es "de fábrica".
- **Un formulario de edición NO reemplaza el objeto**: `Object.assign({}, old, obj)`. Y un
  `<select>` de un catálogo debe ofrecer el valor guardado aunque el catálogo no lo traiga, o
  guardar lo deja en blanco.

## 3.14.3 — Conectar un equipo nuevo (`js/auth.js`, `js/firebase-sync.js`)

- **Sin sesión de operador, `initializeSystem` se detiene ANTES de `fbInit`**: en la pantalla
  de acceso no hay SDK iniciado ni sync. Todo lo que deba hablar con la nube desde ahí pasa por
  `fbConnectDevice(pw)`, que inicia la app, entra y arranca `fbInit()`.
- **Nada que se muestre durante la pantalla de acceso puede ir en un modal propio**:
  `#auth-overlay` está en z 10000, encima de `#fbModal`/`#globalModal`. Va dentro de
  `#auth-pin-area` (patrón de `_authShowConnectFirst`). `fbShowAuthPrompt` ya redirige si
  `_bootStage === 'pin'`.
- `tests/v3143.e2e.js` sirve la app por http y simula el SDK con `ctx.route` (la última ruta
  registrada manda: primero cortar lo de fuera, luego el SDK falso).

## 3.15.0 — La hoja de HQ y el método de gases de UN R154 (`js/cophq.js`, `js/cop_validator.js`)

Reemplaza lo que v15/v19.0 dicen del muestreo secuencial de gases (U contra A(n)/B(n) de R83) y lo
que v20.2/2.27.3 dicen de cuál prueba de CO₂ es la principal.

- **`copGasJudge(raw, limit, df, ki)` (PURA) es LA regla de gases del CoP** (UN R154 §2.1.1, la de
  la hoja de corporativo). Se calcula EM = raw × DF + KI y Xtests = promedio de EM; con eso:
  - pasa si Xtests < A·L − VAR/L;
  - falla si Xtests > A·L − ((n−3)/13)·VAR/L;
  - en medio, CONTINUE.

  A = `COP_GAS_A` (1.05) y n se acota a 16. `copCalcStats(raw, limit, dfo)` la envuelve: **todo
  consumidor pasa `copGasDf(gasId, fuelType)`** (`COP_ASSIGNED_DF`, los DF asignados de R83/R154;
  KI 0). Sin DF, se juzga con DF 1 sin aviso.
- **La regla no depende de unidades** (VAR/L escala igual que Xtests), así que la hoja de HQ puede
  ir en g/km aunque la mesa guarde otra unidad.
- **Juicios guardados**:
  - los nuevos congelan `method: 'r154-2.1.1'` y `stats[].{df, ki, A, passBound, failBound}`;
  - los anteriores traen `U/a/b` (sin `method`) y se leen e imprimen con su método. **Nunca
    reescribirlos.**
- **CO₂: la principal es UN R154 §3.3.1** (`copCo2CalcStats().principal === 'r154'`; los campos de
  nivel superior son de `r154`). El Apéndice I es la segunda prueba y `copCo2Agreement` no cambió.
  Los juicios nuevos congelan `co2.rows` (VIN, medido, declarado, fecha).
- **La hoja de HQ se rehace, no se copia**:
  - `copHqXlsxSpec(model)` es PURA y escribe las celdas, fórmulas y combinaciones del formato de
    corporativo, cada fórmula con su valor;
  - con n = 3 las direcciones son las de HQ (bloques de gases cada 5 filas desde la 6; CO₂ con la
    tabla en G16:K31) y con más vehículos crecen hacia abajo;
  - **nunca meter al repositorio el archivo de HQ** ni sus imágenes, sello o pie: el repo es
    público y el archivo es de uso restringido.
- **`copHqCheck(model)` (PURA) es lo que dice la hoja.** Gases: *Pass* o *Fail* (la hoja no tiene
  "otra medición"; `rule` lleva lo de la norma). CO₂: PASS / FAIL / ADD. `copHqModelFor(j)` avisa
  en tres casos:
  - si la hoja difiere del juicio;
  - si el juicio es del método anterior;
  - si falta un gas.
- **PM y PN no están en los perfiles de regulación.** Salen de la prueba de VETS adjunta
  (`copVetsPmPn`, solo con una prueba aprobada; `copResultValue` lo usa como respaldo). VETS lee
  PN (`VETS_GAS_COLUMNS.PN`).
- **Un cambio a la hoja se verifica con LibreOffice forzando el recálculo** (`tests/cophq.node.js`
  lo hace si hay `soffice`): cada fórmula debe dar el `v` que escribió la app.

## 3.16.0 — Dos lecturas al día, la Lista de consumibles y el COP Master

Matiza lo que v21.0 dice ("un cilindro tiene A LO MÁS una lectura HUMANA por fecha"): ahora es
**una por fecha y TURNO**.

- **La identidad de una lectura de gas es fecha + turno** (`reading.shift`: `'am'` | `'pm'`).
  - Una lectura sin `shift` (todo lo anterior a 3.16.0) es de la mañana; las nuevas siempre
    llevan el campo.
  - `invReadingKey` / `invReadingCmp` son LA identidad y LA orden: la serie se guarda SIEMPRE en
    orden (fecha, turno), porque `invGasLevel` y las gráficas leen la última del final.
  - **Nunca volver a ordenar lecturas de gas por `date` a secas**, ni a buscar "la del día" sin
    turno cuando se va a escribir.
  - `invFindReadingOn(gas, date, shift)`: con turno, la de ese turno; sin turno, la última del día.
  - `invAddReading(…, {shift})`: sin `shift`, el de la hora (`invShiftNow`, desde la 1 p. m. =
    tarde) si es hoy, o la mañana si es retrofechada.
  - Toda pantalla nueva que capture gas pasa el turno.
- **Los ritmos usan `invReadingDays(r)`** (mañana 9 h, tarde 17 h), no la diferencia de fechas:
  mañana → tarde es un tramo de 8 h.
  - El modelo por prueba (`invCalcConsumptionRates`) cuenta una prueba del día D a mediodía, en el
    tramo (t1, t2]. Antes los dos extremos eran inclusivos y la prueba del día de una lectura caía
    en dos tramos.
- **`_fbMergeReadings` empata por fecha + turno**:
  - las automáticas, una por fecha;
  - una automática se retira de un día que tiene alguna humana;
  - todo lo que compara series entre equipos (revisión de un equipo atrasado incluida) usa la misma
    llave;
  - un equipo con código anterior colapsa las dos del día: actualizar todos juntos.
- **`invState.consHistory` es el histórico semanal de la Lista de consumibles**: totales por
  consumible, NO lecturas de cilindro.
  - Meterlo como lecturas envenenaría el nivel y el ritmo de cada cilindro.
  - Un renglón = `{id (invConsRowKey del nombre), label, category, item, code, stockIni, stockAct,
    leadDays, limitText, weeks:{'AAAA-MM-Sk': psi}, layout:[ids declarados], updatedAt}`.
  - La semana es la "Semana k" del mes tal como la numera el laboratorio (no es regular), así que
    **nunca convertir esos ids a un lunes**.
  - Viaja con Consumibles: `invConsHistoryUnion` / `NewTo` en `_fbPullSeed`, `merge_all`, `new`,
    `hasWork`, `_fbLocalHasExtras`, la huella y el puntaje.
- **`invConsListModel(src)` (PURA) es LA definición de la lista del año**: diciembre anterior +
  enero a diciembre.
  - Un mes con histórico usa sus semanas; uno sin histórico, los lunes del mes.
  - Gana lo importado. Si no hay, la plataforma (`invConsAppValue`): la suma, por consumible, de la
    última lectura humana de cada cilindro hasta el cierre de la semana, de los cilindros leídos en
    los 30 días anteriores.
  - Consumo, promedio, límite y status replican las fórmulas del Excel del laboratorio.
  - **No reemplaza a `invGasReorder`**: ése es por cilindro y decide el "Comprar" del reporte;
    éste es la lista del laboratorio.
- **`invConsListXlsxSpec(model)` (PURA)**: cada fórmula se escribe con su valor y se verifica con
  LibreOffice (`tests/turnos.node.js`).
- **COP Master** (`js/cophq.js`):
  - `copMasterParse` lee la hoja Registro_COP por encabezado, y el bloque del ICMS con
    `homoIcmsRows`;
  - `copMasterPlan` (PURA) empata por VIN, y por fecha de prueba si hay re-test;
  - **PM/PN van a `vehicle.testData.extResults`, NUNCA a `gasResults`** (lo que firmaron).
    `copVetsPmPn` lee VETS primero y luego `extResults`;
  - la ficha del ICMS pasa por `homoIcmsBatchPlan` / `homoIcmsBatchApply`. Única excepción a
    "bloqueado": `reetiquetar` = la WO quedó en el campo MC code y la WO vacía (es la etiqueta, no
    un coeficiente). Un coeficiente distinto en una prueba cerrada se muestra y no se toca;
  - CO/THC/NOx/NMHC/CO₂ solo se comparan (`copMasterSameValue`, a la precisión capturada).
- **Nunca meter al repositorio el COP Master ni la Lista de consumibles reales**: traen VINes y
  datos del laboratorio. Las pruebas usan retículas sintéticas con el mismo acomodo.

## 3.17.0 — El estacionamiento de la flota Master y autos en 3D (`js/sitio.js`)

Matiza lo que 3.14.0 dice ("No agregar un campo de 'dueño'"): eso sigue valiendo para las
UNIDADES (una unidad es solo su VIN). La flota Master es otra cosa y vive aparte.

- **`db.siteMasters` es la flota Master**: los vehículos que se quedan con el laboratorio.
  - Cada registro es `{id, vin, name, body, paint, spot, since, updatedAt, by, deleted}`; `spot` es
    un lugar del estacionamiento (`p1`, `p2`…).
  - **El único escritor es `siteMasterSave`**: pide `test.register`, audita con antes/después y se
    deshace en memoria si `saveDB()` devuelve `false`.
  - Quitar de la flota = `deleted:true`, con confirmación y Deshacer. Nunca se borran sus pruebas.
  - Viaja en la meta de vehículos (`FB_VEH_META_KEYS`) y se une con `siteListUnion` **en cada punto
    donde se unen `siteUnits`** (`tests/sitio.node.js` cuenta que sean los mismos). Toda lista nueva
    de `db` que deba verse en todos los equipos sigue ese patrón.
- **`siteParkingModel(masters, model, stallIds)` (PURA) es LA definición de la flota en el
  estacionamiento**:
  - da el lugar de cada Master, los choques (dos en un lugar) y los que no tienen lugar;
  - `inLab` es la entrada de `siteSpotsModel` cuyo VIN es el del Master (en un cajón o en el
    dinamómetro);
  - con `inLab` su lugar se dibuja vacío (`_siteCarGhostSVG`) y dice dónde está. **No se guarda
    nada**: al sacarlo del laboratorio regresa solo.
- **Meter un Master al laboratorio** (↔ Mover a un cajón o al dinamómetro):
  - si su VIN tiene alta en curso, mueve ese vehículo (`siteVehicleMove`);
  - si no, crea una unidad sin alta con su VIN (`siteUnitSave`).
  - **Moverla de regreso** a su lugar la saca del laboratorio. Una unidad que no es de la flota y se
    lleva a un lugar de afuera se ofrece agregar a la flota, con confirmación.
- **`siteLayout(n)` (PURA) es el plano que se dibuja**:
  - `SITE_LAYOUT` es el fijo y **no cambia**: no lleva el estacionamiento;
  - `siteLayout` le agrega la base de la maqueta, pasto, árboles y `n` lugares (`siteLotCount`:
    todos los usados, uno libre, mínimo `SITE_LOT.min`).
  - P1 va junto al cuarto de acondicionamiento y los siguientes hacia el oeste. **El número de un
    lugar nunca cambia** cuando crece el estacionamiento.
  - Todo código de pantalla usa `_site.layout`, nunca `SITE_LAYOUT` para tocar, centrar o
    desproyectar.
- **`siteCenter(layout)`** es el eje de la cámara: el centro de la base, o del piso si no hay base.
  `invRoomCenter` sigue siendo el del cuarto de gases.
- **El auto es una malla** (`SITE_BODIES`: `sedan`, `hatch`, `wagon`, `suv`):
  - es una lista de estaciones `[u, zb, zs, zt, w, wt, tramo]`, y la distancia entre ejes es fija
    (`SITE_WHEEL_U` = 1.35, cae en los rodillos);
  - **`_siteCarSVG(ctx, cx, cy, heading, cls, attrs, title, {body, ring})` es PURA**. `ctx = {P, V}`,
    con `V = _siteViewVec(cam)` = hacia dónde está quien mira;
  - la normal de cada cara sale con Newell y se orienta hacia afuera desde el eje del auto. **Una cara
    que no ve a quien mira no se dibuja**: así, para una figura casi convexa, el orden del pintor
    sobra;
  - los costados de la estación 1 a la n−2 son UNA pieza por lado, para que las llantas y las puertas
    se dibujen encima de todo el costado (en piezas, la vecina tapaba media llanta);
  - la luz (`SITE_LIGHT`, fija en el mundo) se reparte en 11 tonos `st-c-b0…b10`, `color-mix` sobre
    `--st-car`. El tono sale del estado en el laboratorio y del color real (`SITE_PAINTS`) en el
    estacionamiento;
  - **`siteBodyFromConfig(cfg)` es LA carrocería de una configuración** (BODY TYPE). Una carrocería
    nueva = estaciones en `SITE_BODIES` + su regla aquí.
- **`_siteFloorText(P, x, y, texto, clase, alto, renglón)` (PURA)** es el texto pintado en el piso:
  - una `matrix()` lo pone sobre el plano del piso, por el eje que se ve más horizontal y nunca al
    revés (determinante positivo);
  - va en la capa del piso, así que lo que está encima lo tapa. Letrero nuevo de piso = esta función,
    nunca un `<text>` horizontal en la capa de encima.
- **`opts.ls`** escala la letra con la pantalla (la escena entera cabe en el tablero):
  - la calcula `_sitePaintScene` y viaja como `--ls` en las capas de piso y de encima;
  - **las píldoras miden su caja con `ls`**: una clase de letra nueva usa `calc(Npx * var(--ls, 1))`.
- **Muros**: los del fondo van completos (`st-wall-face--back`, cara de adentro); los de enfrente se
  cortan a `CUT` = 0.45 m (cara de afuera) para que nada quede detrás de un muro transparente. El
  grosor cierra las esquinas convexas con inglete (solo entre muros opacos). Los vidrios van
  completos con marco.
- **`.rm-floor-layer > :not(.rm-slot)` (cuarto.js) le quita el toque a todo el piso**: por eso los
  cajones no respondían al dedo ni al mouse. Un lugar nuevo en la capa del piso lleva `.st-spot`
  (que lo devuelve). Además, `_siteTap` resuelve un toque en el piso con `siteSpotAt`.
- `_invRoomFitStage(stageId, wrapId)` mide también el tablero del laboratorio, y su escucha de
  `resize` lo repinta.

## 3.18.0 — Un vehículo en dos equipos, y que nada regrese ni se pierda en silencio (`js/firebase-sync.js`)

Reemplaza lo que v21.1 dice de las lecturas ("entre dos humanas gana la local").

- **`_fbMergeReadings(..., opts)` es SIMÉTRICA entre equipos**: misma fecha + turno → gana `at`
  más reciente (hora de captura, la sellan `invAddReading`/`invAddFuelReading`), después el
  `updatedAt` del cilindro, después el contenido. Lo que no quedó va a `opts.conflicts` y se avisa
  solo en el equipo que lo perdió (`_fbReadingConflictsNotify`, auditoría `lectura_cruzada`). Una
  regla de fusión que diga "gana la local" hace que dos equipos no converjan nunca: no volver a
  escribir una.
- **`_fbLocalHasExtras` compara contenido, no solo claves**, en toda lista donde una entrada se
  pueda corregir: si no, la corrección nunca sube a la nube.
- **`fbHandleRemoteChange` descarta por documento (`fbRemoteDocKey`), nunca por reloj.** Un filtro
  de "lo mismo en N segundos" tira cambios reales.
- **Todo camino que saque una fila de `plan.items` llama `tpRowMarkSet(plan, uid, true)`**, y todo
  camino que la devuelva, `tpRowMarkSet(plan, uid, false)`. Las marcas (`plan.removedItems`) nunca
  se borran: gana la más reciente (`fbPlanRowMarksUnion`). Una restauración de foto
  (`_undoRestore`) pasa por `tpRowMarksAfterRestore`. Sin marca, la fusión aditiva revive la fila.
- **`fbVehMerge3(base, local, remote)` es LA fusión de un vehículo entre equipos** (PURA y
  SIMÉTRICA, campo por campo contra la base). `_fbMergeVehicle` queda como respaldo sin base y
  para juntar copias. Todo desempate nuevo debe ser determinista y simétrico.
- **La base de cada documento** (IndexedDB `kia_emlab_sync_base`) es la última versión de la nube
  que este equipo incorporó: se fija al traer y al subir, nunca al editar. Si se fija al editar,
  la edición deja de verse como propia y se pierde en la siguiente fusión.
- **Toda escritura de un vehículo a la nube lleva precondición** (`fbVehPushPreconditions`). Un
  camino nuevo que suba vehículos sin ella pisa lo que otro equipo escribió en medio.
- **Un valor que no quedó nunca se tira**: va a la línea de tiempo (`fbVehConflictEntry`), y quien
  lo perdió lo sabe por las entradas NUEVAS (`fbVehLostHere`), porque la fusión pudo hacerla otro.
- **Un paso que cambia la etapa de un vehículo pasa por `_cascadeCloudGateThen`** antes de pedir la
  firma. Sin red no detiene nada (trabajo sin red), **salvo Aprobar**, que pasa `{strict:true}`:
  en un equipo con sync de vehículos, sin red / sin respuesta / error de lectura no se aprueba
  (decisión del laboratorio, 22-oct-2026). Un 404 sí sigue (la nube no tiene ese vehículo). No
  pasar `strict` a otro paso sin decisión del laboratorio: el trabajo sin red es un requisito.
- **Presencia: dónde está este equipo se LEE DEL DOM** — el chip `fbPresenceChipHTML(entity,
  {here:true, screen, progress})` cuyo contenedor se ve (la capa uiFlow primero). Así no hay que
  avisar al salir por cada camino. **Toda pantalla nueva donde importe saber quién más está pone su
  chip `here`** (entidades: `veh:<id>`, `ronda:gases:<fecha>:<turno>`). Nunca bloquea; nunca se
  usa para decidir nada. Es la escritura de MENOR prioridad: se calla con la cuota arriba de 70 %,
  y solo se escucha la colección mientras este equipo está en algún lugar (cada escucha cuesta una
  lectura por cambio a cada equipo).
- **La ronda ya no guarda una sola vez** (matiza 2.21.0): guarda por tramos (`_invRoundTranche`)
  para que los demás vean el avance; el modelo de consumo se reentrena una sola vez, al final.
  Lo que otra persona leyó en el mismo turno se salta con `doneBy` (uiFlow, estado `'otro'`);
  releerlo es una corrección (regla de lecturas de esta misma versión).
- Siguiente fase del plan del 22-oct-2026 (velocidad y repintar en su lugar): se aprueba aparte.

## 3.19.0 — Repintar en su lugar y subir rápido lo puntual (`js/cop15.js`, `js/firebase-sync.js`)

Reemplaza lo que v23.5 dice de `cascadeOnRemoteVehicleChange` ("si hay cambios sin guardar, no se
toca nada"): ahora se repinta y lo tecleado se conserva.

- **`cascadeRepaintKeeping(sc, who)` es LA forma de repintar una pantalla de vehículo por un
  cambio remoto** (Operación, Liberación, Aprobación: `CASCADE_SCREENS`). Nunca volver a llamar
  `loadVehicle`/`loadRelease`/`loadApproval` a secas desde el sync: borraría lo tecleado sin
  guardar. `cascadeRepaintPlan` (PURA) decide `keep` / `flash` / `clash`.
- **"Sucio" = lo que la persona tocó desde que se cargó** (`_cascadeDirty`, listener de
  `input`/`change` en captura). Se limpia en cada carga (envoltura de los cargadores) y al guardar
  (`_opSetLoadedBase`). La llave de un campo es su `id`, o `idDelContenedor|data-field` (los gases
  no llevan id): **todo campo nuevo de esas pantallas lleva `id` o `data-field`**, o no se protege.
- Los cargadores se envuelven al parsear cop15.js (patrón de opcards con `loadVehicle`). Mientras
  se repinta (`_cascadeRepainting`) no se toma foto, no se marca sucio y `v7RestoreDraft` no corre.
- Repintar **no cambia el modo tarjetas** ni la tarjeta visible (`opCardsCurrentKey` /
  `opCardsGoToKey`).
- **`fbSaveDelay` decide la espera antes de subir**: tecleo reciente → la de siempre; acción
  puntual → 400 ms; ráfaga → 1.2 s. **No subir la espera de lo puntual a la de tecleo** "para
  ahorrar": el laboratorio pidió verlo en 1–2 s; la ráfaga ya junta las palomitas seguidas.
- Quién: `fbVehRemoteWho` (presencia del equipo que escribió → nombre del equipo → "otro equipo").
  Nunca el `user` de la línea de tiempo (2.25.0).
- Fuera, a propósito: escuchar en vivo Datos/CoP/Homologación (proxies de Alpine en `pnState`,
  v18.5) y la escucha directa de `vehicles` (cambia el formato del merge para ganar ~300 ms).


## 3.20.0 — La base del equipo vive en IndexedDB (`js/app.js`, bloque `dbStore*`)

Reemplaza lo que v18.1 ("cada dispositivo trabaja primero contra su localStorage"), 3.0.1
("localStorage queda para el dato que la app lee síncrono") e Important Notes ("localStorage ~5MB")
dicen de la base de COP15. Plan, inventario, panel, CoP y lo demás siguen en localStorage.

- **`dbPersist()` es el ÚNICO escritor de la base del equipo.** Nunca `localStorage.setItem/
  getItem/removeItem('kia_db_v11')` fuera del bloque `dbStore*` (`tests/perf.node.js` falla CI).
  Un camino que reemplace `db` llama `dedupeVehicleIds()` y luego `dbPersist()` (con guarda
  `typeof` en firebase-sync.js, que los arneses `vm` extraen por función).
- `saveDB()` sigue síncrona y sus ~50 llamadores no cambian. `false` ahora también significa
  "la base no está cargada" o "la escritura anterior falló" (error pegajoso, se reintenta solo).
- **La app nunca arranca sobre una base sin cargar**: `initializeSystem` espera a
  `dbStoreWhenReady`. Todo código nuevo que lea `db` al PARSEAR un archivo debe retomar su foto en
  el evento `db:loaded` (como `handoffWire`): la lectura de IndexedDB llega en paralelo.
- Si al arrancar hay `kia_db_v11` en localStorage, ESA es la verdad y se adopta (una pestaña con
  código anterior o una prueba que siembra). Por eso cada escritura en IndexedDB borra esa copia y
  las pruebas E2E pueden seguir sembrando `kia_db_v11` como siempre; para LEER lo guardado usan
  `await dbStoreFlush(); JSON.parse(await dbStoreReadRaw())`.
- Un camino que reemplaza la base y recarga (restaurar, borrar todo) usa `dbStoreReplaceRaw` /
  `dbStoreClear`, que congelan la base: sin eso el vaciado de `pagehide` escribiría la base vieja
  encima. Recargar por una actualización pasa por `appReloadSafely()` (vacía lo pendiente).
- Lo pesado y opcional sigue en IndexedDB propio: respaldos (`kia_emlab_backups`, ahora una foto
  cada `AUTO_BACKUP_EVERY_MS`), foto de fusión y **foto previa a restaurar** (`_fbPrerestorePut/
  Get/Delete`; en localStorage queda la marca `{savedAt, in:'idb'}`).
- `pnStorageScan()` sigue midiendo SOLO localStorage (es lo que compiten plan, inventario y
  auditoría); la base va aparte en `scan.db` / `scan.idb` / `scan.dbLine` y no suma a `total`.
- Regresar un equipo migrado a 3.19 lo resembraría desde la nube (lo no subido quedaría en
  IndexedDB hasta volver a actualizar). Dos pestañas siguen siendo "gana la última", como antes.

## 3.21.0 — Mapa regulatorio (`js/normas.js`)

- **`normaFacts(name, src)` (PURA) es LA descripción de una norma** y NO escribe ningún número a
  mano: todo sale de la constante o función que la app usa para juzgar. Si una regla nueva cambia
  un juicio (otro límite, otra regla de región, otro método CoP), el mapa la toma sola SIEMPRE que
  viva en una constante; una regla escrita dentro de un `if` no aparece en el mapa. Antes de
  escribir una regla regulatoria nueva, ponerla en una constante con nombre y agregarla a
  `normaSource()`. `tests/normas.node.js` carga las constantes del código REAL (no copias).
- **Las citas son solo las que ya están en comentarios del código** (`NORMAS_CITAS`). No inventar
  cláusulas.
- **Ninguna ayuda repite una regla con un número escrito.** El glosario decía "12 h" de reposo y
  el tour del CoP un alcance viejo; `normasFixHelp()` los genera de las constantes. Texto nuevo de
  ayuda que cite un número regulatorio se arma igual, o se enlaza a la ficha (`normaWhyHTML`).
- `normaWhyHTML(nombre, etiqueta)` es la forma de poner "¿Por qué?" junto a un veredicto: abre
  `FICHA_KINDS.norma` de la norma con que se JUZGÓ (`_libJudgedRegulation`, nunca la del alta).
- **El chat con la regulación no vive en la plataforma** (no hay servidor y Cloud Functions exige
  Blaze): `normasMarkdown` exporta las reglas para un asistente externo. Los procedimientos internos
  NO se suben a la nube mientras `firestore.rules` siga sin publicarse (2.3.0).
- Orden de carga: `… relevo.js → momentos.js → normas.js → digest.js …` (después de testplan,
  cop15, cop_validator, copreport, vets y ficha, de las que lee).

## 3.22.0 — El CoP cuenta lo que corporativo cuenta (`js/cop_validator.js`, `js/copreport.js`)

Reemplaza lo que 3.13.0 dice del alcance (General EURO-6C, Medio Oriente EURO-5 completo) y lo
que 3.12.0 dice de `count_hist` ("NO es producción del año").

- **Al CoP solo entra el propósito CoP · Emisiones** (`COP_PURPOSES`, `copPurposeCounts`, PURA).
  Lo decidió el laboratorio el 27-oct-2026. `copTestCounts` la exige; todo cálculo de conformidad
  pasa por ahí. En el REQ de corporativo del Plan, lo que está en curso y lo declarado también
  pasan por `copPurposeCounts`. Sin propósito NO cuenta ("solo lo marcado"). El SPC no se filtra,
  porque es control de proceso. **No confundir con `tpTestedCountsForReq`**: esa es la regla del
  Plan, editable, y sí acredita correlación e investigación.
- **`COP_HQ_RULES` admite `mod`**: una fila que vale para un solo modelo, como Medio Oriente
  EURO-5, que es solo BL7m. `_copRgnReg` lee `Modelo`/`mod`. Hoy PRE-EURO 7 y EURO 7 solo
  existen en EUROPE; si aparecen en otra región, se agrega una fila. No poner región comodín:
  metería México y EE. UU. en los selectores de región del CoP.
- **`count_hist` del CSV es lo producido de enero a la fecha del CSV, en el año en curso.** Lo
  confirmó el laboratorio. La producción del año es Σ `count_hist` + plan desde
  `tpState.planFirstMonth` (`copYearHistBoundary`). Las reglas:
  - los meses anteriores a ese límite son `'hist'`: no se capturan ni se suman (lo que un CSV
    viejo dejó ahí era pronóstico);
  - la fecha del acumulado es `cfg.histAsOf`, que sella `tpImportPlanCSV`;
  - una configuración retirada conserva la fecha de la importación donde salió, y sin fecha no se
    cuenta;
  - el acumulado de otro año no se usa.
- **`tpPurposeForCfg(cfg)` es LA forma de proponer el propósito** de una fila o un alta: el de la
  región, salvo que diga CoP y la configuración no sea CoP (fuera del alcance, o con la familia
  del año excluida). En ese caso propone EO. Nunca volver a `tpPurposeForRegion` directo.
- **El propósito se corrige con `vehicleCorrectAlta`** (`change.purpose`), solo dentro del mismo
  formato (`altaPurposeGroup`). Corregirlo actualiza `testedList[].purpose`,
  `item.actualPurpose` y la mesa del CoP. Los juicios guardados no cambian.
- `copRepYearAudit(year, model)` es la lista de revisión: todas las pruebas de familias del
  alcance y por qué no cuenta cada una. Se ve en la app (🔎 Ensayos del año), nunca en el reporte
  compartido.
- Los híbridos nuevos (CL4MH) vienen en el CSV **sin Modelo**. Se sacan del reporte con
  ⚙️ Familias y su motivo, no con una regla escrita en el código: cuando entren a producción en
  serie, sí van a pedir CoP.

## 3.23.0 — El estatus CoP, listo para la gerencia (`js/copreport.js`)

- **`copRepPace(m)` es LA definición del ritmo** y es PURA:
  - las 8 semanas que terminan en la del corte, contadas por la fecha de prueba (`vehicleTestDate`)
    de los ensayos que cuentan;
  - `recent` es el promedio de las últimas 4;
  - `needed` es lo pendiente ÷ las semanas con celda que quedan hasta el 31 dic (las que no tienen
    celda salen de `tpState.weekAvailability`, vía `_copRepWeekOff`);
  - `finish` es el viernes en que se terminaría.

  Nunca contar la semana por `archivedAt`: un ensayo cuenta en la semana en que se probó (2.32.0).
- **`copRepCritical(m)` es LA definición de "la familia más crítica"** (PURA, con orden por
  puntaje). Lo primero es que se acaben las unidades: con ensayos pendientes y menos de
  `COP_REP_SCARCE_UNITS` por producir, o sin producción en diciembre, hay que apartar una ya. Un
  criterio nuevo va aquí, con su texto en los dos idiomas de `COP_REP_TXT`. La tarjeta del
  Panorama la lee de `m.critical`; no recalcularla en otro lado.
- **El reporte tiene dos idiomas y UN modelo.** Todo texto nuevo del reporte va en
  `COP_REP_TXT.es` y `.en` a la vez (`tests/copreport.node.js` revisa los dos).
  `copYearReportHTML` tiene default `'es'` porque es PURA y sus pruebas leen español. Quien la llama
  pasa el idioma: la pantalla con `uiPref('copRepLang')` (`'en'`) y el correo con
  `settings/digest.copLang` (`'en'`). La nota de la semana NO se traduce: sale como se escribió.
- **El HTML del correo es para Outlook de escritorio**: tablas, `bgcolor`, anchos fijos y el
  envoltorio `<!--[if mso]>`. Están prohibidos `linear-gradient`, `position`, `display:flex/grid` y
  `div` con alto para dibujar: Outlook usa el motor de Word y los ignora (la prueba lo vigila). Las
  barras son `_crBar` (dos celdas de ancho fijo) y las gráficas `_crPaceChart` (celdas con alto).
  Lo de teléfono va solo en el `<style>` de `copYearReportDocument`, que el correo ignora.
- **`copRepShortName(f)`** es el nombre de una familia en el reporte. Las etiquetas salen de
  `COP_REP_ENGINE_TAGS` / `COP_REP_PKG_TAGS`, y lo que no reconoce se deja como viene. La
  carrocería NO va en el nombre (es el grupo); donde no hay grupo (puntos clave), se agrega al
  pintar.
- `copState.yearNotes` es del laboratorio. Sigue el patrón de `yearCuts`: está en
  `copPersist`/`copLoad` y se une con `copRepNotesUnion` en la rama `cop` de `fbPullApply`.

## 3.24.0 — Bloques de la celda (`js/bloques.js`)

- **Un bloque es un lugar de prueba de la capacidad INSTALADA**: los pares preacondicionar →
  probar de lunes a viernes con el reposo default (`tpSlotsForSoak`) × `tpState.vehiclesPerSlot`.
  `tpBlockLayout` es la capacidad y `tpBlocksCompute(src)` (PURA) es LA definición de los bloques
  de una semana. `tpBlocksForWeek(weekDate, {today})` le pasa los datos.
- **No es `tpWeeklyCapacityFor`.** Ésa dice cuántas pruebas se PLANEAN (práctica, acotada); los
  bloques dicen qué se hizo con la capacidad física. No mezclarlas. Un día no laborable de una
  semana NO quita bloques: los deja con motivo automático, para que se vea qué se perdió.
- **Los bloques se calculan; solo el motivo se guarda** (`tpState.blockNotes`, por
  `lunes|día|n`). Un motivo nuevo va en `TP_BLOCK_REASONS`, que es la lista CERRADA, con su
  `audit` en `TP_AUDIT_ACTIVITIES`; `tests/bloques.node.js` lo verifica. Nunca texto libre como
  motivo: la nota es aparte.
- Una prueba llena un bloque por su **fecha de prueba**: `tpCalendarTests`, más `vehicleTestDate`
  para el formato simple. Busca primero los bloques sin motivo y, si hay más pruebas, la prueba
  manda sobre el motivo. Lo que no cabe va a `extra` y se declara.
- Orden de un bloque vacío: motivo del signatario → automático (`_tpBlockAuto`: semana sin celda,
  día o preacondicionamiento no laborable, mantenimiento o calibración de un `blocksTesting`) →
  planeada / libre / hoy / **sin explicar**.
- **El motivo lo escribe solo `tpBlockExplain`** (`test.approve`, auditado con antes y después).
  Quitar deja `reason: null`, la marca que gana por fecha. Se une con
  `tpBlockNotesUnion`/`tpBlockNotesNewTo` en los cinco puntos de `reqFamilies` (siembra, `hasWork`,
  `_fbLocalHasExtras`, `merge_all` y la huella).
- El reporte CoP recibe los bloques ya empacados y SIN VIN (`model.cell`, `_copRepCell`). Toda
  sección nueva del correo que hable de pruebas pasa por ese mismo empaque.
- Orden de carga: `… testplan.js → bloques.js → panel.js …`; `tools/digest-env.js` también lo
  carga.
- **CoP: la fecha de un ensayo es la de la PRUEBA.** `_copSpcDate` usa `testDatetime` (o
  `testData.simple.datetime`) y solo sin ella cae al día de captura del aprobador. Ese día es el
  que ordenaba la carta I-MR y la secuencia de CO₂, y no es el día de la prueba.
  - `copTestDate(v)` → `{date, approx}` es LA fecha que se muestra;
  - `copMesaRowDate(row, key)` es la de una fila: la del laboratorio si el VIN es suyo (no se
    teclea), o `row.testDate` si es manual;
  - el juicio la congela por VIN.
- **Guía de color en tablas de captura**: azul = viene de la plataforma, amarillo punteado = vacío
  (teclea aquí), blanco = tecleado a mano. Siempre con su leyenda (`_copMesaLegendHTML`).
  - Las clases van con prefijo `input.`: la regla global `input:valid { border-color: success }`
    le gana a una clase sola.
  - Un `.label-title` (MAYÚSCULAS) no lleva oraciones de guía: va `.cop-guide`.

## 3.24.1 — La firma sin CDN (`js/signatures.js`)

- **`SigPad` es LA captura de firma.** No volver a traer una librería de firma de un CDN: la
  firma cierra la liberación y la aprobación, y la red del laboratorio bloquea CDNs.
- Interfaz: `isEmpty()`, `clear()`, `toDataURL(tipo)`, `off()`. Los trazos se guardan en
  coordenadas LÓGICAS (el tamaño con que se abrió el lienzo).
- **La imagen guardada es de tamaño lógico (≤ 560×180)**, nunca × devicePixelRatio: las firmas
  son casi todo el peso de un vehículo en la nube (2.3.0).
- Un lienzo que se cierra suelta sus oyentes (`_sigPadRelease`).
- Las pruebas E2E que firman dibujan en el lienzo (`tests/v3241.e2e.js`). Ya no se simula
  `window.SignaturePad`.

## 3.25.0 — Una prueba que falla, la carta de la celda y comparar al aprobar (`js/cop15.js`, `js/cop_validator.js`)

- **Una prueba con un gas sobre el límite se REGISTRA, nunca se borra.**
  - El liberador la envía declarada: `gasResults.liberador.failDeclared` + `failing`.
  - El aprobador la decide después del doble ciego, y eso queda en `testData.failure`.
  - `libFailDeclWhy` / `aprFailDecisionWhy` (PURAS) son el candado en la capa de datos.
  - No volver a bloquear el envío por un gas sobre el límite: eso dejaba fuera del CoP justo
    las mediciones que más importan.
- **La decisión se muestra SOLO después de que los valores coinciden** (`aprFailBoxSync` dentro de la
  rama "concordantes" de `libOnApproverGasChange`). Antes de eso, decirle al aprobador "el liberador
  declaró una falla en NOx" filtraría el resultado del liberador y rompería el doble ciego.
- **Falla válida cuenta; inválida no.** `copTestUsable` es la única que lo decide, y con eso el
  validador, el SPC, el Panorama, el estatus del año y el REQ del plan la siguen solos. No agregar
  otro filtro por `failure` en un consumidor.
- **`requestRetest` pide el motivo y guarda lo tecleado** (`timeline[].data.discardedValues`).
  Repetir para borrar un resultado no se justifica ante un auditor.
- **Las tablas de gases buscan sus filas DENTRO de su contenedor** (`_libGasRowEl`,
  `_libGasStatusEl`, `data-gasrow`, `data-gasstatus`). El id `lib-gas-row-*` solo existe en la de
  Liberación. Toda tabla de gases nueva usa `_libRenderGasEntry` con su propio contenedor y nunca
  `getElementById('lib-gas-row-…')`.
- **`copFamilyCheck` es LA comparación contra la familia y es PURA.** Usa la misma serie y la misma
  σ que la carta I-MR, y necesita `COP_SPC_MIN` ensayos. Es un aviso: NUNCA bloquea la aprobación.
  Lo que se vio se congela en `gasResults.aprobador.familyCheck`.
- **Vehículos Master:**
  - `copMasterFamilies` / `copMasterScanAlarms` arman "familias" con clave `MASTER:<id>`, con las
    pruebas aprobadas que sirven, de su VIN, en orden de prueba. En la celda el CO₂ SÍ alarma.
  - Sus gases de formato simple van en `testData.simple.master`, **NUNCA en `gasResults`**: eso lo
    leen el CoP, el SPC de familias y el F05 como resultado verificado.
  - `masterGasSync` corre en CADA `loadVehicle` (antes de la rama de formato), para que un
    vehículo de emisiones no herede el bloque.
- `copState.spc.source` / `masterKey` son estado de pantalla por equipo (viajan dentro de `spc`, que
  ya está en la lista de exclusión de `fbPullApply`).

## 3.26.0 — Tabla de prioridad por puntos; una familia del WVTA para todas las carrocerías (`js/testplan.js`, `js/cop_validator.js`)

Matiza v20.8 ("la carrocería es familia") SOLO para el CoP del año calendario.

- **`COP_WVTA_SHARED_BODY` es LA lista de modelos cuya familia del WVTA cubre todas sus
  carrocerías** (hoy `CL4MH`, confirmado con el WVTA el 30-oct-2026). `copYearKeyOf` deja vacío
  el segmento de carrocería de esos modelos. **No tocar `tpFamilyKeyForCfg` /
  `copVehicleFamilyKey`**: la clave por año modelo, las series SPC y los juicios siguen por
  carrocería. Un modelo nuevo con familia compartida = una entrada en la lista.
- **Toda familia del año toma modelo y carrocería de su clave** (`copYearProduction`,
  `copYearReportCompute`), nunca de la primera configuración que entró.
- **El CSV de producción puede traer `Modelo` vacío** (CL4MH). `tpInferModel(cfg, catalog)`
  (PURA) lo deduce del catálogo del Alta (desc → prefijo del desc → único modelo con los mismos
  campos; con dos posibles devuelve `''`). `tpRepairPlanModels()` lo aplica a `planData` y marca
  `modInferred`; corre al importar, tras `parseCSV()` en el arranque y en `_tpEnsureState` (pull).
- **`copRepCritical` ya no avisa "pocas unidades por producir"** (decisión del laboratorio,
  30-oct-2026: era ruido). Reemplaza el primer criterio que describe 3.23.0. No volver a meter
  un aviso que dependa de lo que FALTA por producir: el plan de producción suele venir incompleto
  y el aviso sale en familias que sí se producen.

### Tabla de prioridad (reemplaza lo que v18.0, v20 y v24.0 dicen de pesos, región, enfoque y empuje)

- **`tpScoreCompute(facts, table)` es LA definición del score y es PURA**: una SUMA de puntos, sin
  porcentajes ni pesos. Devuelve `{total, parts:[{k, label, pts, why}]}`: toda pantalla que diga
  "por qué" usa `parts` (`tpScoreReason`), nunca recalcula.
- **`tpScoreTable()` es LA forma de leer la tabla** (`tpState.scoreTable`, reaplica la de fábrica
  en cada lectura). Sin tabla guardada, la Familia sale de la criticidad vieja (crítico 10, alto 8).
  Viaja con `tpScoreTableUnion`/`tpScoreTableNewTo` (gana `updatedAt`) en los cinco puntos del
  sync. **Toda escritura sella `updatedAt` y `by`, pide `plan.manage` y audita `tabla_prioridad`.**
- **`tpScoreFacts(cfg, testedN, ctx)` arma los hechos**; `ctx = {deficit, hasReq, list}`. Pásale el
  `deficit` del análisis: en una familia de corporativo el pendiente es el reparto del año, no
  `req − testedN`. Familia, días sin probar y probadas en el año salen de `_tpScoreIndex(list)`
  (evidencia que acredita el REQ, por clave de familia); con la lista del horizonte, la semana
  siguiente rota a otra familia en vez de repetir la misma.
- **Regulación = la norma con que se juzga** (`labRegionRegulation`: México → NOM-042), no la del
  alta. **Auditoría** = `copInScope(cfg).ok` o región MIDDLE EAST. **Actividad = `tpActivityFor`**:
  OBD-II solo con el año modelo más reciente del modelo en el plan y sin prueba OBD-II registrada
  (testedList o `db.vehicles`); si no, `tpPurposeForCfg`. Solo puntúa: el propósito de la fila que
  arma el generador no cambia.
- **La UI edita un BORRADOR** (`_tpScoreDraft`) y la vista previa compara lo guardado contra él;
  nunca escribir `tpState.scoreTable` desde un control de la tarjeta, solo `tpScoreTableSave` (o
  `tpScoreSetFamilyLevel` desde Plan → Familias). Los tableros usan `gridDragInit` con
  `tapToMove`: ids `kind::clave`, celdas `kind::nivel`.
- Retirados: `tpWeightsRebalance`, `tpSetWeightBalanced`, `TP_FOCUS`/`tpSetFocus`/`tpCurrentFocus`,
  `tpRegionPriorityValue`, `tpAgingBoost`. `tpState.weights`/`regionPriority`/`agingBoost` quedan en
  el estado sin efecto (los traen plantillas y equipos viejos). **No volver a meter un factor con
  porcentaje**: un factor nuevo es una entrada en `tpScoreTableDefault` + su línea en
  `tpScoreCompute` + su control en `tpScoreUiHTML`.

## 3.27.0 — La familia del score junta años modelo donde corporativo los junta (`js/testplan.js`)

- **`tpScoreFamKey(cfg)` es LA familia del score.** Donde `tpScoreMergesMy(cfg)`
  (`TP_SCORE_MY_MERGE`: Europa PRE-EURO 7 / EURO 7 y todo Middle East, decisión del laboratorio
  30-oct-2026) el segmento del MY es `MY*` y la carrocería compartida del WVTA se une. Todo factor
  de familia del score (nivel, días sin probar, probadas en el año, pendientes, volumen, nueva,
  postergada) se calcula sobre esa clave; **la Actividad sigue por año modelo** (OBD-II del MY
  nuevo). `tpFamilyKeyForCfg` (Plan → Familias, overrides, soak, SPC) **no cambia**.
- **Los pendientes de una familia unida son la suma de sus configuraciones**: `_tpAnalyze` calcula
  el score en una SEGUNDA pasada y deja `row.scoreCtx` (`famDeficit`, `famHasReq`). Todo
  consumidor que pinte el desglose de una fila del análisis pasa `a.scoreCtx`, o el número no
  coincide con el que ordenó.
- `tpScoreFamilyLevel(clave, claveVieja)` / `famKeyOld` en los hechos: un nivel guardado con la
  clave por año modelo se sigue leyendo hasta que se guarde el de la familia unida.


## 3.28.0 — Armar la semana día por día (`js/testplan.js`)

Reemplaza lo que v23.0 dice de la capacidad del armador ("`tpWeeklyCapacityFor` es LA definición
de cuántas caben") para el ARMADOR: la capacidad de una semana que se arma sale de su definición
por día. `tpWeeklyCapacityFor` sigue siendo el valor con el que nace una semana sin definir.

- **`tpWeekSetupModel(setup, {soakHours, perSlot})` es LA semana por día y es PURA.** Un día prueba
  solo si su día de preacondicionar (tantos días antes como pide el reposo) se trabaja y no es
  asueto: si no, sus pruebas cuentan 0 y `why` lo dice. Más pruebas que lo instalado se AVISA
  (`over`), no se impide. Todo consumidor nuevo de "cuántas pruebas y qué días" la llama.
- **El setup vive en `tpState.weekAvailability[lunes].setup`** = `{days:{dia:{off, work, tests,
  corr, acts, note}}, masterId}`. Sin setup, la semana se DERIVA (`tpWeekSetupDefault`: los días
  de siempre y la capacidad práctica repartida). Escribir solo con `tpWeekSetupSet` y compañía:
  materializan la derivada, escriben `workDays` (lo leen bloques y tablero), actualizan una
  PROPUESTA (nunca un plan aceptado) y sellan `updatedAt`/`by` (`_tpWeekAvTouch`). **Todo escritor
  de `weekAvailability` sella con `_tpWeekAvTouch`**: el sync une por semana con `tpWeekAvUnion`
  (gana `updatedAt`), en los cinco puntos de `reqFamilies`.
- **Las actividades del día (`TP_DAY_ACTS`) usan los ids de `TP_BLOCK_REASONS`**: un día sin
  pruebas con una actividad explica sus bloques solo (`_tpBlockAuto`). Una actividad nueva que
  deba explicar bloques necesita su motivo en `TP_BLOCK_REASONS`.
- **Una fila de correlación es una ACTIVIDAD, no una configuración** (`activity: 'correlacion'`,
  `purpose: 'Correlacion'`, `required: 0`, `desc` que no es código; `tpWeekCorrRows`). No cuenta
  para el REQ (su `desc` no empata con `planData`) ni para el CoP (`copPurposeCounts`).
  `tpCreditCandidatesFor` acredita una liberación de propósito Correlación SOLO a filas de
  correlación de su semana (mismo día primero, luego mismo Master), y una prueba de emisiones
  nunca toma una de correlación. `tpStartTestFromPlan` precarga el VIN del Master, nunca el
  `desc`. **Todo código que recorra `plan.items` como configuraciones salta
  `tpItemIsActivity(item)`.**
- **`tpPlannerOpts` pasa `capacityExact`**: la capacidad es la de la semana y **0 es 0**
  (`tpSelectWeeklyItems` sin `capacityExact` sigue tomando 0 como "el máximo", por los demás
  llamadores). `tpAssignWeekDays(items, model)` reparte en orden de prioridad respetando el reposo
  de cada fila; lo que no cabe queda `unscheduled`.
- **`tpPickerModel(configs, picks, levels)` (PURA) es el selector en cascada** (`TP_PICK_LEVELS`,
  orden del Alta). Un nivel con una sola opción se toma solo. Elegir = `window._tpWeeklyManualPicks`.
- **`plannerCfg.markets`** (lista de regiones; vacía = todas) se cumple en `tpPassesWeekFilter`
  aparte de `filtersOn`, y la pantalla cuenta lo que deja fuera (`tpMarketsModel`, regla v22.5).
- Se retiraron `tpSetWorkDay` y `tpAddManualPick`.

## 3.29.0 — Estatus CoP: plan al 31 dic (`js/copreport.js`)

- **`copRepOutlookCompute(m, input)` (PURA) es LA definición de "cómo se llega al 31 dic"**.
  Por familia del reporte cubre el REQ en orden y nunca de más: hechas → en curso → agendadas
  (plan ACEPTADO) → en propuesta → sin agendar. Lo agendado de más (`over`), lo de familias que
  no están en el reporte (`unmatched`), las semanas sin plan y las filas abiertas cuyo día ya pasó
  (`late`, NO cuentan como agendadas) se DECLARAN. Correlación y otros propósitos van aparte.
- **`_copRepOutlookInput(m)` es lo único que lee el estado** (no PURA): de la semana del corte al
  31 dic, el plan VIGENTE de cada semana (`tpWeekPlanFor`: los aceptados, o la propuesta). Una
  fila es de CoP si su propósito (`actualPurpose` → `purpose` → `tpPurposeForCfg`) pasa
  `copPurposeCounts` y su configuración `copInScope`; la familia es
  `copYearKeyOf(tpFamilyKeyForCfg(cfg), año)`, la misma que `_tpCopReqPlan`. Una fila hecha o
  vinculada a un vehículo NO se cuenta aquí: ya cuenta por su vehículo (registradas / en curso).
- **`model.outlook` es diferido y no enumerable** (patrón de `model.cell`): no viaja en el corte
  guardado. `copYearReportHTML(m, {outlook:false})` lo omite.
- **`copYearInFlight(vehs, year)` es LA definición de "en curso" para el CoP del año** (vivo o
  histórico pendiente, alcance, propósito CoP, fecha en el año). `tpCopReqBase` la usa; no volver a
  escribir ese filtro en otro lado.
- `_crStack(parts, total, {h, px})` es la barra apilada del correo (Outlook: celdas con ancho en %
  o px, nada de `div` con alto). Colores en `_CR_OUT`.
- **`tpPlanRowsUntil(desde, hasta)` (testplan.js) es LA definición de "lo que dice el plan" entre
  dos fechas**: el plan VIGENTE de cada semana y cada fila con `status` (`done` · `inflight` ·
  `late` · `open`) y `proposal`. El plan al 31 dic (`_copRepOutlookInput`) y la proyección del score
  la usan; todo consumidor nuevo que pregunte "qué está agendado" pasa por ahí.

### Resumen del año y prioridad proyectada (`js/resumen.js`, Plan → 🧮 Resumen del año)

- **`tpProjectedAnalysis({asOf, proposals})` es LA proyección del score**: `_tpAnalyze` sobre
  `testedList` + una fila simulada (`source:'plan'`, la forma del horizonte) por cada prueba
  agendada (abierta o en curso; sin actividades; sin las que el CoP ya cuenta en curso), evaluada el
  `asOf` (31 dic). `_tpAnalyze(list, {asOf})` pone `asOf` en `scoreCtx` y `tpScoreFacts` lo usa
  para los días sin probar y la fecha límite. **No escribe nada.**
- **Un análisis sobre otra lista guarda esa lista en `scoreCtx.list` (no enumerable)**: todo
  desglose (`tpScoreBreakdown(r, r.testedN, r.scoreCtx)`) de una fila así lee la misma lista que
  produjo su total. Sin eso, el "por qué" contradecía al número.
- **`tpYearSummaryModel(src)` (PURA) es el resumen**: lo probado sale de `tpCalendarTests` (día de
  prueba, la misma definición del calendario) y lo agendado de `tpPlanRowsUntil`; agrupa por un
  campo de `YS_DIMS`. "Cuentan para el REQ" = `tpTestedCountsForReq` (correlación incluida si el
  laboratorio la acredita); "Solo CoP" = `copPurposeCounts` + `copInScope`.
- **`tpYearScoreCompare(now, proj, opts)` (PURA)** compara por familia del score (`tpScoreFamKey`),
  con la configuración de mayor score de cada una. Las preferencias de la pantalla viven en
  `uiPref('yearSum')` (por equipo).
- Orden de carga: `… testplan.js → bloques.js → resumen.js → panel.js …`.

## 3.29.1 — Buscar en cualquier orden (`js/testplan.js`)

- **`tpSearchMatch(texto, búsqueda)` (PURA) es LA regla de un buscador de texto del Plan**: cada
  palabra tiene que aparecer, en cualquier orden, sin acentos ni mayúsculas (`_uiFold`). La usan la
  tabla de prioridad (familias), el Dashboard del Plan y el filtro de Agregar prueba. Un buscador
  nuevo la llama; no volver a comparar la frase completa con `indexOf`/`includes` (así "cl4 wgn" no
  encontraba "CL4 … WGN").

## 3.29.2 — La vista previa del score es por familia

- **`tpScoreFamLabel(cfg)` es LA forma de nombrar una familia del score** ("MY26+27" donde
  `tpScoreMergesMy`, sin carrocería donde `copBodySharedFor`). La usan el tablero de familias,
  "Cómo queda el orden" y el Resumen del año; no volver a armar el nombre a mano.
- **"Cómo queda el orden" (`_tpScorePreviewHTML`) agrupa por `tpScoreFamKey`** y cada familia la
  representa su configuración de mayor score. Toda lista nueva que muestre el score para que el
  laboratorio decida se lee por familia, no por configuración: el generador sigue eligiendo
  configuraciones, pero el laboratorio prioriza familias.

## 3.30.0 — El rin no separa pruebas (`js/testplan.js`)

Decisión del laboratorio (3-nov-2026): en todas las familias, los rines van juntos. Matiza lo que
2.27.0 dice de la llanta como "variante" y lo que 3.28.0 dice del selector en cascada.

- **`tpTireGroupKey(cfg)` es LA configuración para planear**: todos los campos menos la llanta
  (`TP_TIRE_FREE_FIELDS`). `tpFamilyKeyForCfg` no cambia (ya no traía el rin).
- **`tpTireGroupsCompute(configs, counts, ruleFor)` (PURA) es LA definición del REQ por
  configuración**: volumen de las llantas sin pausar, probadas de TODAS, el pendiente lo lleva la
  de más volumen (`rep`); las demás piden 0 y llevan `tireOf`. `tpTireGroupFor(cfg, list)` para
  una sola. Nunca volver a `tpCalcRequired(cfg, …)` de una configuración suelta para decidir
  cuánto falta. Con un solo rin el resultado es el de antes.
- En el análisis `testedN` sigue siendo la evidencia de la configuración; contra el REQ se compara
  **`reqTested`** (y `reqVerified`). Todo "¿está cumplida?" nuevo usa `deficit === 0` o
  `reqTested`, nunca `testedN >= required`.
- **`tpConfigFit` ignora la llanta**: otro rin es `exacta`, sin sustitución. Entre exactas gana
  el mismo `desc` (`sameDesc` en `_tpCandCmp`).
- El generador no repite por clave sin rin (`used` en `tpSelectWeeklyItems`); fijar a mano sí.
- Selector: `tpPickerRows` / `tpPickerVaryFields` (PURAS). Dos renglones con el mismo nombre
  deben decir qué los distingue, nunca verse idénticos sin aviso.
- CoP corporativo: `_tpTireCollapseSplit` junta las llantas antes de `copYearPlanSplit`.

## 3.31.0 — El selector usa el catálogo de Cascade (`js/testplan.js`)

- **`tpPickerSource()` es LA fuente de "Elegir otra"**: el catálogo del Alta (`allConfigurations`,
  que ya incluye las manuales), con la fila de `planData` encimada por `desc` (volumen, pausa) y
  los campos de identidad del CATÁLOGO (TP_TIRE_FREE_FIELDS + tire): el CSV de producción puede
  traer `Modelo` vacío (CL4MH). Lo solo-producción no se ofrece y se cuenta (`planOnly`). Matiza
  2.0.0 para este selector: `tpConfigCatalog` sigue siendo el universo de las demás rutas manuales.
- **El buscador usa `tpSearchMatch` sobre `tpPickerHay(c)`**; un sinónimo nuevo (como "hibrido")
  va en `tpPickerHay`. Un campo de texto junto a un bloque que se repinta con `innerHTML` va FUERA
  de ese bloque (`#tp-pick-q`), o pierde el foco en cada tecla.

## 3.32.0 — El calendario como imagen (`js/testplan.js`)

- **La imagen del mes se DIBUJA con Canvas desde los datos** (`tpCalendarTests` +
  `tpCalendarPlanned`), nunca se fotografía la pantalla: html2canvas viene de un CDN (bloqueado en
  el laboratorio) y la foto dependería del ancho del equipo. `tpCalendarImageLayout(model,
  measure)` es PURA (se prueba con un `measure` falso); el canvas solo pinta lo que ella acomoda.
  Toda exportación nueva de una vista como imagen sigue este patrón.
- `tpCalendarWeekendUsed` (PURA) decide si sábado y domingo se angostan; la pantalla y la imagen
  usan la misma regla. Las pastillas del calendario se parten en renglones (`white-space: normal`):
  no volver a `nowrap` + `ellipsis`, que cortaba el nombre de la familia.

## 3.32.1 — Resumen del año por familia del score (`js/resumen.js`)

- **La dimensión Familia del Resumen del año es la familia del SCORE**: agrupa por
  `tpScoreFamKey` (`tpYearDimKey`) y nombra con `tpScoreFamLabel` (`_ysFam`). Toda pantalla que
  muestre familias para que el laboratorio decida usa la del score (regla de 3.29.2), y agrupa
  por la CLAVE, nunca por el texto del nombre.
- `_ysTestCfg(t)` resuelve la configuración de una prueba: catálogo → su vehículo → clave de
  familia. La clave no trae región: con ella sola `tpScoreMergesMy` da `false` y los MY no se juntan.

## 3.33.0 — Resumen del año en inglés (`js/resumen.js`)

- **`YS_TXT` (`es`/`en`) + `tpYearText(lang, k, vars)` (PURA) son LOS textos del Resumen del año.**
  Todo texto nuevo de esa pantalla va en los dos idiomas a la vez (`tests/plan.node.js` compara las
  claves). Solo cambia lo que se lee: modelo, claves y datos son los mismos.
- El idioma es `uiPref('yearSum').lang` (por equipo, no se sincroniza). Un factor nuevo del score
  agrega su nombre en `YS_TXT.en.parts` por su clave `k`; si falta, sale el de español.

## 3.34.0 — Pestañas fusionadas (`js/app.js`)

- **`UI_TAB_MERGED` es LA definición de qué pestañas son SECCIONES de otra.** En la barra queda
  la anfitriona (`host`) y una fila de fichas (`#ui-subtabs-<mod>`) elige la sección. Una
  pantalla nueva que sea "otra vista de lo mismo" se agrega ahí, no a la barra.
- **Los ids no cambian**: cada sección conserva su botón (oculto con `.ui-merged-hidden`), su
  renderer, su caché y su entrada en `HELP_TABS`. `xxSwitchTab('inv-fuel')`, `dashGo` y el
  lanzador siguen igual. Nunca quitar del DOM el botón de una sección: de ahí la lee
  `uiNavRegistry` (con `data-nav-label`).
- Todas las secciones van en el MISMO grupo de `UI_TAB_GROUPS` que su anfitriona.
- **La anfitriona debe ser una sección que vean todos los roles** que ven alguna (por eso la de
  Regulaciones es `pn-normas` y no `pn-regulations`): la anfitriona se muestra si el rol ve
  alguna sección, y `UI_TAB_VIEW` sigue decidiendo cada una.
- Tocar la anfitriona se intercepta en captura sobre la barra (`uiTabMergedTarget`): abre la
  última sección usada (`uiPref('tabSections')`). El `active` de la anfitriona lo pone
  `_uiTabMergedSync`, no `xxSwitchTab`.
- Un módulo con un solo grupo no pinta la fila de grupos (Consumibles).

## 3.35.0 — Tablas en teléfono: medir antes de convertir (`js/app.js`)

- **Una tabla se pasa a `u-cards` solo si de verdad no cabe a 427 px.** Una tabla corta de 4-5
  columnas cabe como tabla y en tarjetas se lee peor (30 filas × 5 renglones). El barrido de
  3.35.0 encontró una sola que lo necesitaba (la estadística del CoP); contar `<table` sin
  `u-cards` en el código no dice nada.
- **Una matriz (semanas, Gantt, roles × permisos) NO se convierte a tarjetas**: se queda con
  desplazamiento horizontal dentro de un contenedor `overflow-x:auto`.
- **`uiScrollHints` avisa solo**: todo contenedor que se desplace en horizontal con una tabla
  adentro recibe `.u-xscroll` y `data-more`. No hace falta marcar nada a mano; sí hace falta
  que el desplazamiento esté en un contenedor, nunca en la página.
- Una celda con `colspan` que no es un valor de columna lleva `data-label=""` para que
  `uiTableCards` no le ponga el nombre de la columna donde empieza.

## 3.36.0 — ☁️ Nube (`js/firebase-sync.js`)

- **`fbCloudStatus(src)` (PURA) es LA definición de lo que se le dice a una persona sobre la
  nube** (`{level, title, detail, action}`), y `_fbCloudSrc()` junta sus datos. Un estado nuevo
  de sincronización se agrega ahí, con su acción en `fbCloudAct`. Orden: sin nube → sin
  contraseña → sin internet → error → apagada → conectando → equipo atrasado → equipo vacío →
  módulo que no cabe → pendientes → al día.
- **Ningún texto de sincronización que vea un técnico dice merge, sync, push, seed, REST,
  Firebase ni estación** (`tests/v3360.e2e.js` lo vigila en `fbCloudStatus`). Se dice subir,
  bajar, juntar, equipo, nube.
- Las pantallas de la nube usan clases `.fb-*` y tokens. **No volver a escribir `#0f172a` /
  `#1e293b` / `#334155` en un `style`**: eran restos del tema oscuro de 15.5.
- `#fbModal` va en z 9600: debajo de avisos y confirmaciones (9999), encima de uiFlow (9500).
  Todo lo que se abra DESDE una pantalla de la nube y deba verse encima usa `showConfirmDialog`
  o `showModal`.
- **Forzar subir, bajar o descartar pide `data.sync_admin` en la capa de datos**
  (`fbCloudPushAll`, `fbCloudPullAllConfirm`, `fbCloudClearQueue`). `fbPullAll`/`fbPushAll` a
  secas no llevan candado: los llama el propio sync. Un botón nuevo que los dispare a mano pasa
  por esas envolturas.
- Nunca mostrar en la app instrucciones de consola de Firebase ni reglas de ejemplo.

## 3.37.0 — Liberar y aprobar por pasos (`js/pasos.js`)

- **Los pasos son las tarjetas de Liberación y Aprobación en su lugar**, marcadas con
  `data-step="clave"` en `index.html` (una tarjeta puede ser de dos pasos: el checklist es
  `objetos evidencia`). `LIB_STEP_DEFS` es el orden y el título. Nunca mover un campo a otra
  capa: los candados y `cascadeRepaintKeeping` leen esos elementos.
- **Toda tarjeta nueva de `#lib-content` o `#appr-content` lleva `data-step`**, o en el
  teléfono no se ve en ningún paso (`body.lib-steps` esconde lo que no es `.ls-current`).
- **`pasos.js` no escribe en ningún vehículo ni llama a `submitToApproval` /
  `approveAndArchive`** (`tests/pasos.node.js` lo vigila). "Siguiente" solo cambia de paso.
- Lo pendiente de un paso se LEE de la regla que ya decide: `_libVerifyReleaseValues`,
  `libFailDeclWhy`, `releaseChecklistRows`, y en Aprobación el `data-why` del botón
  (`uiExplainDisabled`). Un candado nuevo se refleja solo si vive en una de esas.
- **En Aprobación nada de lo que cop15.js muestra después de coincidir sale a un paso
  propio** (decisión de falla, comparación con la familia): verlo antes rompe el doble ciego.
- Un repintado (`loadRelease` / `loadApproval` por cambio remoto o VETS) conserva el paso
  (`_lsKeep`). Si el vehículo deja el estado del modo (enviado, aprobado, devuelto), se sale
  solo (`_lsRefresh`, escucha `data:saved`).
- La preferencia es `uiPref('cardMode')`, la misma de Operación. En automático entra solo en
  teléfono, con cualquier rol (Operación en automático sigue siendo solo Practicante y Técnico).
- El gesto global de deslizar entre plataformas no corre con `body.op-cards` ni
  `body.lib-steps`.
- Orden de carga: `… review.js → opcards.js → pasos.js → handoff.js …`.

## 3.38.0 — Movimiento fluido (`styles.css`, `js/app.js`)

- **`uiPillSync(barra, selectorActivo)` es LA pastilla que se desliza** (`.ui-pill`, absoluta,
  `aria-hidden`); `uiPillBox` es PURA. Una barra de opciones nueva la llama después de marcar su
  activo. **La pastilla solo DIBUJA**: el estado sigue siendo la clase `active`, y los estilos
  `.<barra>.has-pill` le quitan el fondo al activo para que no se pinte dos veces.
- **Una barra con pastilla no se reescribe con `innerHTML` si sus opciones son las mismas**
  (`_uiTabMergedSync` compara `row._sig`): reescribirla destruye la pastilla y no hay de dónde
  deslizarla. Si se reescribe, poner `barra._pill = null`.
- `.has-pill` pone `position: relative` **salvo en `.bottom-nav`**, que es `fixed`: cambiarlo la
  sacaba de la pantalla. Una barra `fixed` o `sticky` nueva con pastilla necesita la misma excepción.
- **La respuesta al toque es UNA regla** al final de `styles.css` (lista de selectores con
  `transform … var(--ease-spring)` y su `:active { scale(0.96) }`). Un control nuevo que se toque
  se agrega a las dos listas y a la de movimiento reducido; no escribirle su propio `:active`.
  Su `transition` es un superconjunto y gana por posición: por eso el bloque va al final.
- **La barra de abajo ocupa 62 px desde el borde** (6 de separación + 56 de alto). La tira
  "Siguiente", el 🐞 y el aviso de reposo se apoyan en ese número: si cambia, cambian con él.
- **No agregar `backdrop-filter` nuevos.** Esta ronda no agregó ninguno; la barra de abajo ya
  lo tenía.
- Movimiento reducido: la excepción va por componente, al final del bloque (regla de 22.4).
- **En una fila flex en columna, `flex-basis` es el ALTO.** El aviso de ayuda traía
  `flex: 1 1 220px` y en teléfono (columna) dejaba 220 px de hueco.
- **Dos reglas de igual peso: gana la de más abajo en el archivo.** `.ls-foot` perdía contra
  `.oc-foot`; se escribe `.oc-foot.ls-foot`.

## 3.38.1 — Radios de contenedor y colores que html2canvas no lee

- **`--radius-full` es solo para lo que mide UNA línea** (chip, insignia, campo, botón corto).
  Un contenedor que crece con su contenido usa `--radius-xl` / `--radius-2xl`: con 9999 px un
  bloque de varias líneas se recorta en óvalo (con `overflow: hidden`, se come el contenido). La
  3.26.0 cambió 35 radios de 8 px por `--radius-full` en un reemplazo masivo y deformó el Alta.
  **Nunca reemplazar un token de radio en bloque**: se decide regla por regla.
- **El 🐞 dibuja con html2canvas 1.4.1, que no lee `color(…)`, `color-mix(…)`, `oklch`, `lab`…**
  y ante uno solo visible falla la captura ENTERA. `bugCloneSafeColors(doc)` (onclone) los traduce
  a rgba en la copia; `bugColorUnsupported` es PURA. Se puede usar `color-mix` en CSS: el 🐞 lo
  cubre. Una propiedad nueva que pueda llevar color va a `BUG_COLOR_PROPS`.

## 3.38.2 — Operadores, doble ciego y línea de tiempo (`js/cop15.js`)

- **`operatorSelectsSync()` es LA forma de llenar las listas de operador** (`OPERATOR_SELECT_IDS`),
  desde `operatorNamesFor(roster, respaldo, sesión)` (PURA). `CONFIG.operators` es solo el respaldo
  de un equipo sin operadores. Una lista de operador nueva se agrega a `OPERATOR_SELECT_IDS` y su
  `<select>` lleva **`data-chips-keep`**: conserva un valor guardado que ya no está en la lista.
- **`autoFillOperators(ids)` propone a quien tiene la SESIÓN y solo en la etapa en curso.** Nunca
  llenar al cargar el responsable de una etapa que todavía no ocurre.
- **`vehicleBlindPending(v)` es LA definición de "doble ciego en curso"** (por aprobar, de
  emisiones y sin revisión dirigida). Mientras sea true, ninguna pantalla fuera de Aprobación dice
  qué capturó el liberador, ni siquiera "sobre el límite". Toda pantalla, exportación o evento
  nuevo que lea `gasResults.liberador` o diga su resultado la consulta primero.
  - El texto de un evento se lee con `vehicleTimelineText(v, t)`, nunca `t.action` directo.
  - La auditoría se enmascara AL PINTAR (`auditBlindView`, acciones en `BLIND_AUDIT_ACTIONS`): el
    evento guardado y su cadena de huellas no se tocan.
- **La línea de tiempo se acorta solo con `timelineTrim`**, que suelta únicamente
  `TIMELINE_ROUTINE`. Nunca `slice(-n)`: borraba el alta y los re-test. Un guardado que no cambia
  nada no agrega evento, ni fecha, ni revisión (`_opContentKey`).
- **Una prueba automática no depende del día en que corre**: con fechas relativas a hoy, el fin de
  año cae en otro año. Fijar el corte desde la misma fecha relativa que usan los datos.

## 3.39.0 — Operación en seis pasos (`js/opcards.js`, `js/cop15.js`)

Reemplaza lo que 2.13.0 dice de "una tarjeta = un campo" y de a quién se le abre solo. Sigue en pie
lo demás: los campos NO se mueven de `#op-content`, deslizar solo navega, la preferencia es
`uiPref('cardMode')`.

- **`OP_STEPS` es LA definición de los pasos**: `ask` (se pregunta), `auto` (lo pone la app), `extra`
  (opcional). `opStepsFrom` (PURA) decide preguntas y pendientes. Un campo nuevo que nadie liste sale
  como pregunta en el paso de su sección; un obligatorio nuevo del F05 sin paso falla en
  `tests/opcards.node.js`.
- **Un campo `auto` necesita de dónde salir**: `opProposals` (PURA). Sin propuesta, se pregunta.
  Lo que se repite sale de `cascadeUsualValue` (las últimas 3 pruebas liberadas, y solo si TODAS
  coinciden): **nunca escribir un valor "típico" en el código**.
- **Lo que pone la app se escribe SOLO en el toque de Guardar** (`_opcFillAuto`), nunca al abrir ni
  al navegar, y va arriba de las preguntas: quien firma tiene que haberlo visto.
- **Un reposo corto nunca se da por bueno**: solo se propone el "Sí". Si VETS corrige la hora y ya no
  cumple, el "Sí" se quita y se pregunta (`opCardsAfterVets`).
- **"Todo conforme" (`cascadeCellAllOk`) solo llena lo vacío** y se afirma al Guardar, con su renglón
  en la línea de tiempo (`saveProgress({event})`). Lo conforme de cada punto vive en
  `cascadeCellConforms(region)`.
- `_opc.sticky` mantiene un campo a la vista mientras se contesta; `_opcKept` conserva el paso y lo
  hecho cuando un cambio remoto repinta; `_opcOff` recuerda el ✕ de ese vehículo.
- **`activeVehicleId` es compartido por Operación, Liberación y Aprobación.** Manda la pantalla que se
  usa: `cascadeClaimScreen(root)` (al tocarla) y `cascadeClaimVisible()` (al cambiar de pestaña).
  Una pantalla de vehículo nueva se agrega a `CASCADE_SCREENS`; un control suyo fuera de su raíz (un
  pie fijo) se agrega a `_cascadeTouch`. `saveProgress` escribe siempre en el vehículo de su
  formulario.
- Un contenedor `position: fixed; left: 50%` se angosta a media pantalla si no lleva
  `width: max-content`.

## 3.40.0 — Hoy y mañana, y el alta por el VIN (`js/diaria.js`, `js/cop15.js`)

- **El laboratorio decide a diario**: lo que se prepara hoy es lo que se prueba mañana. "Mañana" NO se
  captura ni se planea: `diaModel` (PURA) lo deriva del preacondicionamiento guardado y del reposo.
  No agregar un campo "va mañana": sería una segunda verdad que alguien tendría que mantener.
  - Día en que se prueba = día del preacondicionamiento + `tpSoakGapDays(horas)`, recorrido al
    siguiente día que se trabaja (`tpWeekSetupModelFor`, asuetos incluidos).
  - Una unidad en `testing` sigue en "hoy" aunque ya tenga su hora de prueba.
- **`diaNeed(cfg, propósito, exceptId)` es LA respuesta a "¿hace falta esta unidad?"**. Compone
  `tpCopReqSummary` (corporativo, por año) o `tpTireGroupFor` (reglas del laboratorio) más lo que está
  en proceso; no calcula ningún REQ. **Una unidad registrada pasa su id**, o se contaría contra sí misma.
- **`cascadeRegisterVehicle(d)` es el ÚNICO escritor de un alta.** Valida, guarda, audita y no toca
  pantallas; si `saveDB()` devuelve `false`, la unidad no queda en memoria. Un camino nuevo que dé de
  alta lo llama; nunca `db.vehicles.push` de un vehículo nuevo por fuera (salvo históricos de VETS).
- **El Alta exige una configuración completa** (`altaConfigMissing`, PURA). Lo que no está en el
  catálogo va por Ingreso Manual, que es el único camino legítimo a `configCode: 'MANUAL'`.
- **El VIN propone, no decide.** `diaVinProposals` aprende de lo ya registrado (posiciones 1–8, 10 y
  11) y agrupa por `tpTireGroupKey`: el VIN no dice la llanta, así que se pregunta. No prometer más de
  lo que mide `diaVinHits`, que se calcula con los datos del propio laboratorio y se muestra.
  - `diaVinYearFrom`: manda lo registrado; si se contradice, `null`. Filtra el selector y se ve.
- **Lo que sale en "Hoy y mañana" no se repite en "Te toca"** (`inboxGrouped` por `vehicleId`); en su
  categoría sí está.
- Las unidades de la tarjeta son las REGISTRADAS en Cascade, nunca las del mapa (cruzar el mapa con el
  plan está descartado).
- Orden de carga: `… momentos.js → diaria.js → normas.js …`.

## 3.40.1 — Nunca se prepara antes de un día sin trabajo (`js/diaria.js`)

- **El laboratorio nunca prepara en viernes para probar en lunes** (lo confirmó el 22-dic-2026), así que
  el lunes no hay prueba. `m.canPrep` / `diaPrepToday()` deciden si se ofrece "Preparar"; no volver a
  ofrecerlo ese día ni a decir "el lunes se prueba" sin una unidad preparada.
- **La app no tiene un reposo MÁXIMO**: `soakedH` solo dice cuántas horas lleva una unidad que se quedó.
  Si el laboratorio confirma su máximo, va en una constante (regla de 3.21.0) y entra a `siteSoakStatus`,
  no a la tarjeta.

## 3.41.0 — CoP de Europa con respaldo del COC (`js/copeu.js`, `js/homolog.js`, `js/cop_validator.js`)

Reemplaza lo que 2.31.0 dice del ensayo de un VIN ("el más reciente"), lo que 2.5.0 dice de la fórmula del
OBFCM (el denominador es el consumo WLTP: exactitud = (WLTP − OBFCM) / WLTP) y lo que 3.40.1 deja pendiente
del reposo máximo. Textos verificados: Reg. (UE) 2017/1151 y 2025/1706 (Euro 7), Anexo I 4.1.2; los dos remiten
a UN R154 §8 y sus Apéndices.

- **`homoCocCheck(v)` es LA respuesta a "¿se usaron los datos del COC?"** (`na`, `comprobado`, `sin-icms`,
  `incompleto`, `sin-coeficientes`, `no-coincide`). Compara la ficha con lo que corrió el dinamómetro
  (`homoTestCoefs`: VETS, o lo capturado). **Tener la ficha cargada NO basta**: tiene que coincidir, dentro de
  `HOMO_COC_TOL`. La resistencia se compara como FUERZA a cada velocidad, nunca coeficiente por coeficiente.
- **`vetsEvidence(v)` es LA forma de leer lo que VETS dice de una prueba para CoP** (dinamómetro, PM/PN, OBFCM,
  trazo): la adjunta (`testData.vets`) o, en una cerrada, la comparada que COINCIDIÓ en todos sus gases
  (`testData.vetsValidation.data`). Nunca leer `testData.vets` directo en un cálculo de conformidad. `data` no se
  guarda si algo no coincide, si el VIN no es el suyo o si esa prueba ya respalda a otro vehículo.
- `copTestCounts` / `copTestWhyNot` la incluyen: todo cálculo de conformidad la sigue solo. No agregar otro
  filtro en un consumidor. El SPC de familias no se filtra (es control de proceso).
- **Nada se da por bueno por fecha.** Una prueba anterior al ICMS se respalda cargando su archivo
  (`homoIcmsBatchPlan`), nunca con una excepción. Una Work Order sugerida (`homoCocSuggest`) la confirma una
  persona: coincidir en coeficientes no prueba que sea la de esa unidad.
- **Una prueba cerrada solo cambia su FICHA, y solo si el archivo coincide con lo que corrió**
  (`corregir-ficha`). Lo que corrió el dinamómetro no se toca nunca.
- **`copFamilyCriteria(key, vehs, reg)` es LA decisión de una familia** (UN R154 §8.2.3.2): una falla manda;
  concordante solo con todos los gases y, en Europa, CO₂. PM/PN entran con 3 datos o más. El OBFCM va aparte
  (`copObfcmCalc`): es otro requisito, no un gas. Sin FCF capturado el CO₂ queda abierto, no se supone 1.
- El juicio guarda `decision` (familia), `gasDecision` y `co2Open`. La hoja de HQ de gases se compara contra
  `gasDecision || decision`.
- **`_copVinBestTest` toma la PRIMERA prueba que cuenta de un VIN** (no se repite hasta que salga). Un VIN
  es un ensayo del año (`copRepYearTests`).
- **`TP_SOAK_MIN_H` (12) y `TP_SOAK_MAX_H` (36) son lo que se JUZGA**; `TP_SOAK_DEFAULT_H` (24), con lo que se
  planea. `cascadeSoakRequired` → `{hours, max}`. Pasar de 36 h se avisa y se muestra; no excluye el ensayo
  del CoP (falta que el laboratorio lo decida).
- Qué se compara contra la norma y qué no puede ver la app: `COP_EU_GROUPS` y `COP_EU_NOT_CHECKED`.
- Una función global definida dos veces falla en CI: gana la última en cargar y la otra miente.
- Orden de carga: `… cophq.js → copeu.js → homolog.js …`.

## 3.42.0 — ICMS por foto y números para el dinamómetro (`js/icmsfoto.js`, `js/homolog.js`)

- **`icmsEnergyCheck(r)` (PURA) es LA respuesta a "¿se leyó bien?"**: recalcula la energía del ciclo WLTC clase 3b
  (`ICMS_WLTC_B62`, UN R154 Anexo B7 §5) con f0/f1/f2/TM y la compara con la que muestra el ICMS. Nada que venga de una
  foto o de los dedos se guarda sin `icmsReview(...).ready`. Verificada contra el Excel real del repositorio y contra una
  pantalla real: todo dígito mal leído que aún cuadra mueve la resistencia ≤ 0.4 % (tolerancia del COC: 0.5 %).
  - La pantalla puede mostrar f2 con 3 decimales: se resuelve el resto con la energía (`f2Solved`).
  - MR = 3 % de (CVW + 100) y CO₂ combinado = fases por distancia: comprueban lo que la energía no ve.
  - **La Work Order no tiene dígito verificador**: solo su forma (`ICMS_SHAPES`). Si el lector dudó, `doubt.workOrder`
    obliga a que una persona elija. No quitar ese paso.
- **Dos fotos de Work Order distintas nunca se mezclan** (`icmsSameWo`, PURA): dos Work Order seguidas cambian en un solo dígito,
  así que solo un 0/1 dudoso puede ser la misma. Y la pantalla no trae el VIN: `ifo-st-wo` pide confirmarlo.
- Una ficha sin CO₂ se retoma desde lo guardado (`icmsRecFromFicha`, `opts.have`); completar no cambia la procedencia de los
  coeficientes.
- **Entre varias lecturas escoge la física** (`icmsPick`), no la confianza del lector. Si no cierra, `icmsReadPhoto` relee con
  otra nitidez antes de preguntar. **Una foto nueva que falle se arregla con más lecturas o mejor recorte, nunca
  aflojando la tolerancia.**
- `ICMS_ANCHORS` / `ICMS_CELLS` son el molde de la pantalla (dónde está cada letrero y cada valor). Si el ICMS cambia de
  acomodo, se editan ahí; una foto que no empata dice "no se reconoció", no se fuerza.
- **La foto no se guarda ni se sube**, y **ninguna foto real del ICMS entra al repositorio** (es público): las pruebas dibujan
  una pantalla inventada.
- `homolog.source` = `icms` | `icms-foto` | `icms-tecleado`; `homolog.photo` guarda con qué se comprobó. **El Excel manda
  sobre la foto** en el catálogo (`_homoCatalogUpsert`): la foto solo llena lo vacío.
- **`homoDynoFor(v)` (PURA) es LA respuesta a "¿qué se teclea en el dinamómetro?"**: Target A/B/C = f0/f1/f2 e
  inercia = TM + MR, los cuatro o ninguno. El *Dyno set* no sale de aquí: es el resultado del dinamómetro y lo trae VETS.
- El lector (`vendor/tess/`, ~7 MB) se pide al usarse; `sw.js` lo guarda en su propia caché (`TESS_CACHE`), que no se borra
  con cada versión. Cambiar de versión del lector = cambiar ese nombre.

## 3.43.0 — El reporte de VETS por códigos QR (`js/vetsqr.js`, `tools/vets-qr/`)

La PC de VETS no se conecta a nada y a la tableta no le entra una USB: la pantalla y la cámara son el único puente.

- **`vetsBegin(mode, id)` + `vetsOnRecord(rec, meta)` son LA entrada de una prueba de VETS**, venga del Excel o del QR. Un
  camino nuevo (otra forma de traer el reporte) termina ahí; nunca toca `_vetsCtx` ni `vetsPreviewOpen` por su cuenta.
- **`vqMatch(rec, vehicles, preferId)` (PURA) es LA respuesta a "¿de qué unidad es este reporte?"**. Lo que no es claro se
  pregunta (`vqRoute`); nunca se elige la primera que empata. Una enviada a aprobación no se compara: sigue el doble ciego.
- **`vets-qr.html` es GENERADA** con el código real: `js/vets.js` hasta `@@vets-lector-fin` y `js/vetsqr.js` hasta
  `@@vetsqr-formato-fin`. Lo que quede arriba de esas marcas corre en la PC de VETS: sin DOM, sin globales de la app y sin
  flechas, `let` ni plantillas (puede ser un navegador viejo). La página lleva una CSP que le prohíbe conectarse: no aflojarla.
- **La página vive copiada en una computadora que no se actualiza sola.** Por eso:
  - cambiar lo que se LEE de un reporte sube **`VETS_EXTRACT_VERSION`** (la prueba lo exige) y la tableta avisa si la página
    es anterior;
  - **`VQ_DICTS` no se edita**: un texto distinto deja ilegible lo que emite la página ya copiada. Mejorarlo = una entrada
    nueva y `VQ_FORMAT`; las anteriores se quedan.
- El reporte va completo y sin redondear: lo leído es idéntico a `vetsExtract` del Excel, y `sha256` es la del Excel.
  `testData.vets.via` = `qr` | `excel`.
- **El lector es ZXing, no jsQR** (medido con una cámara simulada: 40 de 48 cuadros contra 1 de 48). Se precarga en su propia
  caché (`ZXING_CACHE`): junto al dinamómetro puede no haber red. Cambiar de versión = cambiar ese nombre.
- Lo que llega tarde de la cámara o del lector se descarta con `run`/`live()`: cambiar de etapa siempre pasa por `_vqStop()`.

## 3.44.0 — En vivo (`js/envivo.js`)

Reemplaza lo que v23.2/v23.5 dicen del live-sync (`fbHandleRemoteChange`, `_fbLocalHasExtras`, `_fbPushBack`), lo que 3.18.0 dice
de `fbRemoteDocKey`, y lo que 3.19.0 deja fuera ("escuchar en vivo Datos/CoP/Homologación"). Los vehículos siguen con su propio ciclo.

- **`liveRun(col)` es LA forma de sincronizar un módulo** (`LIVE_COLS`): lee → junta contra la BASE → sube con precondición. Si otro
  escribió en medio, relee y repite. **Nunca escribir `{col}/current` por fuera**, ni con `set` a secas. `fbPush(col)` es la entrada
  de siempre y solo la pide: el `data` que reciba no se usa, se sube el estado de ese instante.
- **`liveMerge3(col, base, local, remote, opts)` es LA fusión y es PURA.** Una lista nueva con identidad propia agrega su llave en
  `liveItemKey`; sin llave, `id`/`planId`/`uid` y al final el contenido. **Un dato nuevo de un módulo ya viaja solo**: no hace falta tocar
  `_fbPullSeed`, `hasWork` ni la huella. Lo que decide un choque es la hora del registro (`updatedAt` | `at` | `timestamp`): todo escritor la sella.
- **Un borrado se toma como borrado solo con una base confiable** (mismo `chain` y sello `_syncBase` igual al guardado dentro del módulo).
  Sin ella (equipo nuevo, almacenamiento perdido, o escribió un equipo anterior a 3.44.0) se SUMA con la fusión de siempre (`_liveJoin`). Las marcas de
  borrado (`deletedPlans`, `removedItems`…) siguen haciendo falta por eso.
- **Estado de pantalla o propio del equipo → `LIVE_LOCAL_KEYS`.** Si no, viaja y le mueve la pantalla a otro. Una clave nueva de `copState` además
  va en `copPersist`/`copLoad`.
- `_liveIntegrate` es síncrona a propósito: entre leer el estado y escribir el resultado no debe caber un guardado.
- **Un repintado causado por la nube se marca con `liveMarkRemote('tp'|'inv'|'pn')` antes de `xxRender()`**: `tabCacheSwitch` espera a que se suelte
  el campo y devuelve lo tecleado sin guardar. Un campo sin `id` ni `data-*` se empata por posición.
- **«En vivo» = lo confirmó el servidor** (`metadata.fromCache` falso), nunca "la escucha está puesta". `fbIndicatorModel` es PURA. Sin escucha
  pregunta `liveTick` (20 s lo que se ve, 60 s todo), solo con la app a la vista, y casi siempre por la versión (`mask`), no por el documento.
- **Restaurar o deshacer = `liveForce(cols)`**, o la fusión juntaría lo restaurado con lo que se quiso reemplazar.
- La cola guarda QUÉ módulo falta, nunca sus datos. **No volver a encender `enablePersistence`**: repetía escrituras viejas al volver la red.
- Consumibles sembrado de fábrica (`invState._factory`) se reemplaza en la primera conexión, no se suma.

## 3.45.0 — La ronda sobre el mapa y los tres renders (`js/ronda.js`, `js/cuarto.js`, `js/sitio.js`)

El laboratorio anotaba en papel porque la plataforma tardaba más. **La medida de esta pantalla son los toques por
cilindro**: `tests/v3450.e2e.js` fija 23 cilindros en 23 toques y < 400 ms de pantalla por cilindro. Lo que agregue un toque
o un diálogo a la ronda se justifica o no entra.

- **`invReadsDaily(g, wall)` / `invFuelReadsDaily(t)` (PURAS) son LA definición de qué se lee cada turno**: conectado (En uso, o
  en una pared con tablero) y tambo abierto o a medias. HOY, el indicador y el filtro del cuarto y la ronda usan la misma. Nunca
  volver a contar `status !== 'Empty'` para "lo que falta leer": con el almacén adentro la toma no se completaba nunca.
- **`invRoundItems(scope)`**: `'diario'` | `'almacen'`; sin alcance, todo. El almacén se ofrece a los `INV_ROUND_STORAGE_DAYS`
  (21), que debe quedar por debajo de `INV_CONS_STALE_DAYS` (30): a los 30 la Lista de consumibles deja de sumarlo.
- **Lo que se ofrece con un toque sale de `invRoundQuickValues`**: la última, 50 menos y 100 menos (`INV_ROUND_STEP_PSI`). Medido contra
  la hoja de papel del laboratorio (dic-2026): cubre 53 de 56 lecturas. Sigue siendo una afirmación: el resumen dice cuántas quedaron iguales.
- **`INV_SHEET_ROWS` (hoja.js) es LA hoja de papel**: 28 renglones, su orden y sus nombres. **`invSheetRow(g)` es la forma de nombrar un
  gas para quien captura** (el propano va en ppm de carbono: 50 = 16.66 × 3); el `concNominal` guardado no cambia. Un tipo de cilindro
  nuevo = su renglón ahí (`tests/ronda.node.js` compara contra `INV_GAS_TYPES_SEED`).
- **La hoja no guarda lecturas propias**: lee `invFindReadingOn` y escribe `invAddReading` (`source: 'hoja'`). Vaciar una celda no borra. Lo
  único suyo es `gas.sheetNotes[lunes]`. Fotos o datos reales de la hoja no entran al repositorio.
- **`invRoundAutoReady` decide el avance automático** y solo dice que sí cuando no hay duda (mismas cifras, igual o hasta 25 %
  abajo, sin aviso). No aflojarla para ganar velocidad: guardaría "185" por "1850".
- **La ronda sigue sobre uiFlow** (`cls`, `stageHTML`, `footHTML`; un pie propio DEBE traer `.uf-save`, `.uf-later` y `.uf-back`) y
  escribe por `invAddReading`/`invAddFuelReading`. `ronda.js` no guarda nada propio. Su campo es de texto con `inputmode="none"`: un
  `number` borra un "12." a medio escribir.
- **El mapa de la ronda es la MISMA escena** (`invRoomSceneSVG`) con otra cámara (`invRoundView`): dentro de una pared solo se mueve el
  `viewBox`; entre paredes vuela repintando en `lite`. Dos dibujos a la vez necesitan `opts.uid` (los ids de degradados y recortes
  son globales en la página). `opts.only` pinta una sola zona: dentro de una zona ya no hay fantasmas (reemplaza el 0.1 de 3.10.0).
- **`invRoomDeclutter(lista)` (PURA) es LA regla de los letreros de los tres mapas**: `box` + `pri` compiten, `tries` son otros
  lugares donde también se entiende. Un letrero nuevo en la capa de encima lleva su `box`, o se encimará.
- **Los degradados del cuerpo van como `style`** en cada cilindro (la clase no puede saber el `uid`).
- **Laboratorio**: `siteSpotCandidates` (PURA) ofrece unidades por VIN registrado; `siteSpotSet(spot, 'veh:id'|'unit:id'|'master:id'|''|'otro')`
  es la forma de decir quién está en un lugar (intercambia si las dos estaban adentro) y escribe con `siteVehicleMove`/`siteUnitSave`.
  Sigue sin cruzarse con el plan (descartado).
- **`APP_SHORTCUTS` (app.js) atiende los `shortcuts` de `manifest.json`**: uno nuevo en el manifiesto necesita su entrada ahí.

## 3.46.0 — El cambio de año (`js/copreport.js`, `js/testplan.js`, `js/inventory.js`, `js/digest.js`)

Matiza lo descartado el 10-nov-2026 ("cierre del año como registro congelado y pruebas del cambio de año"): se retomó porque
simulado al 1 de enero había fallas concretas, y el laboratorio pidió arreglarlas. No es un registro firmado ni inmutable.

- **`tpHistInfo(st)` (PURA) es LA respuesta a "¿de cuándo es el acumulado?"** (`count_hist`). No es la fecha de la importación: el
  primer CSV de enero puede traer el del año anterior, y entonces las configuraciones llevan `histAsOf` = 31 dic.
  `tpHistYearDoubt` (PURA) decide si se pregunta; `tpImportPlanCSV(texto, {histYear})` lleva la respuesta. Nunca adivinar en silencio.
- **`tpState.prodArchive[año]` es la producción de un año cerrado** (`tpProdSnapshot`): la guarda la importación que reemplaza el
  acumulado. `_copRepProduction` la usa solo si el plan vigente ya es de otro año. Se une con `tpProdArchiveUnion`.
- **`copRepYear()` es el año que se VE; `copRepThisYear()` el de hoy.** El Plan y el correo no siguen al que se ve.
  `copRepCutFor(año, hoy)` es el corte con que se lee un año. El año elegido vive en memoria (`_copYearView`), no en `uiPref`.
- **Una semana es del año de su LUNES**: por eso el viernes 1 de enero cierra el año anterior (`digestCopDue`) y
  `copRepRecordCut` no guarda un corte del año nuevo en esa semana.
- **`copRepExclusionFor(ex, clave)` (PURA) es LA forma de saber si una familia está fuera del reporte**: hereda la decisión del año
  anterior. Nunca leer `yearExclude[clave]` directo.
- **`_tpCopReqAt`**: mientras corre `tpSelectWeeklyItems` para una semana del año que entra, el REQ de corporativo es el de ese
  año. Entra a las cachés por `tpCopReqRev()`: toda caché que cuente pendientes lo incluye. Una fila simulada lleva `week`.
- `invMaintOverdue()` incluye lo que quedó sin hacer el año pasado (`year` en la fila); el texto sale de `invMaintWeekText(o)`.
  Nada anterior a `INV_MTTO_SINCE` (2026): la app no lo registraba.
- **Código nuevo que use `getFullYear()` se prueba en `tests/anio.node.js`** con fechas fijas de diciembre y enero.

## 3.47.0 — Más contenido y menos marco (`styles.css`, `js/app.js`, `js/panel.js`)

Reemplaza lo que v16.0 dice de los banners por pestaña, lo que v22.6 dice de la `.ui-bar` "visible en todas las pantallas" y lo que
3.38.0 dice de la barra de abajo en escritorio.

- **Ninguna pantalla agrega una banda propia arriba de su contenido** (título del módulo, contadores, avisos fijos). El presupuesto lo fija
  `tests/v3470.e2e.js`: a 427×840 el contenido empieza en el 25 % de la pantalla o antes. Lo secundario va al pie o al "?".
- **La ayuda de una pantalla es su entrada en `HELP_TABS` y se abre con el "?"** (`helpScreenOpen`; `helpCurrentTab` dice cuál es). No hay
  banners: quien cambie de pantalla llama `helpBtnSync()`. Una vista nueva del CoP usa la clave `cop-<vista>`.
- **Un menú por tamaño**: ≤1024 px la barra de abajo; desde 1025 px las 5 pestañas de arriba (la de abajo solo en pantalla completa).
  Buscar, crear y ayuda: `.topbar-quick` hasta 1024 px, `.ui-bar` desde 1025. Un botón global nuevo va en los dos, o en ⋯.
- **El rojo es un problema.** Lo que se toca o está elegido usa `--primary`; un texto que lleva a otro lado, `--link`; `--danger-*` es solo para
  algo mal o para borrar. `--kia-red` es de la marca (`tests/aspecto.node.js` lo vigila). Los `--accent-*` distinguen categorías, no módulos.
- **Un número de alertas**: todo contador sale de `pnActiveAlertGroups()` y su frase de `pnAlertCountsText()`. No volver a contar filas por
  fuera ni a escribir "N alertas críticas". Lo de Consumibles es `pnAlertGroupsOfInventory`.
- Una barra de pestañas nueva se agrega a `UI_NAV_BARS` (borde que se desvanece y la abierta a la vista).
- Los avisos (`#toast-container`) van abajo; con un diálogo abierto, arriba, para no tapar sus botones.

## 3.48.0 — Equipos: primero lo que necesita atención (`js/inventory.js`)

- **`invEquipModel(src)` (PURA) es LA definición de lo que muestra Equipos** y `invEquipAttention(st, blocks)` la de qué pide atención
  (`detiene` | `atender` | `pronto`): el mismo criterio que Datos → Alertas. Si cambia el nivel de una alerta de calibración, cambian las dos.
- **Una lista larga abre en lo pendiente y dice cuánto dejó fuera** (regla v22.5): "39 de 43 vigentes · Ver los 49". Con pocos
  (`INV_EQ_OPEN_MAX`) se ven de una vez; con más, un renglón por grupo. Es el patrón para la siguiente pantalla larga.
- **Al buscar se ignora el filtro** y se dice "buscando en todos": con el filtro puesto, lo que está al día "no existiría". El buscador va
  fuera de lo que se repinta (`_invEqPaint`), regla de 3.31.0.
- **`invEquipOpen(filtro)` es la forma de mandar a alguien a Equipos** desde una alerta o desde HOY.
- El estado para leer se dice con `invCalText(st)`; `st.label` se queda para reportes y fichas.

## 3.49.0 — Plan → Reglas (`js/reglas.js`)

Reemplaza lo que v23.1/v24 dicen de Reglas como tarjetas plegables. La tabla de prioridad (`tp-score-*`) sigue en testplan.js.

- **`tpRulesModel(src)` (PURA) es LA definición de lo que muestra Reglas.** `pending` = con producción, sin regla y sin que la lleve
  corporativo; un eléctrico o lo que no se produce no se pregunta. Una regla con `ratio: 0` es una DECISIÓN ("no se le piden pruebas"),
  distinta de no tener regla: así lo ya decidido no vuelve a salir. En el REQ las dos dan 0.
- **`tpRuleSave(id, datos)` es el ÚNICO escritor de una regla** (`plan.manage`, `updatedAt`, antes/después). Nunca volver a poner
  `tpState.rules[i].x = …` en un `oninput`: no pedía permiso, no quedaba en el historial y hablaba por posición.
- **Lo que pide una regla se calcula con `tpTireGroupsCompute`** (la cuenta del plan) y **sin** lo que lleva corporativo (`row.copYear`):
  sumarlo haría creer que cambiar la regla de Europa mueve lo que propone el armador.
- `tpRuleMatch(rules, cfg)` (PURA) es el empate; `tpGetRule` es su envoltura sobre las guardadas.
- `tpDefaultRules()` es la única lista de fábrica, y no trae comodín.
- **Con la tabla cerrada se ve el orden VIGENTE**, aunque haya un borrador; un borrador sin guardar se avisa.
- `gridDragInit({dropOnItem: true})`: una ficha vale por la celda que la contiene. Úsalo en todo tablero donde la celda pueda llenarse.

## 3.50.0 — El árbol de configuraciones (`js/arbol.js`)

- **`arbolTree(o)` es EL árbol en pantalla**, y hay dos: el del Alta (`_arAlta`, su estado es `_ar`) y el de Plan → Elegir otra
  (`_tpPickTreeGet`, testplan.js). Un selector de configuraciones nuevo es otra llamada con sus datos, no otra copia; cada uno guarda su
  elección aparte. Si su pantalla se repinta con `innerHTML`, basta volver a llamar `render()`: se arma donde iba, sin animar.
- En el Plan un punto es una configuración SIN rin (`tpPickTreeRows`), azul si le faltan pruebas (`tone`). Lo elegido es `window._tpPick`, con
  los nombres de campo del catálogo, y lo automático lo llena `arbolFill` (PURA). Cerrado no calcula nada.
- **`arbol.js` solo DIBUJA.** En el Alta lo elegido vive en `cascadeSelections`/`currentFilters` (cop15.js) y se cambia con `selectCascadeChip`,
  `deselectCascadeLevel`, `cascadePickConfig` y `resetCascadeTree`. `renderCascadeTree()` sigue siendo la entrada: todo código que cambie la
  selección la llama.
- **`arbolModel(configs, sel, fields)` (PURA) es LA definición de qué se pregunta**: una decisión es un campo con dos opciones o más en lo que
  queda. Un campo con una sola opción es `auto` y no es un paso. `arbolNext` es lo que abriría una opción.
- **Todo el movimiento sale de UNA cámara** (`_ar.cam.x`, en decisiones) con un resorte: posición, giro, opacidad y lo que se abre o se
  cierra son función de la distancia a la cámara (`arbolPlace`). Elegir, regresar o arrastrar solo cambian su destino, así que se puede
  interrumpir. No agregar transiciones CSS de `transform` ahí: pelean con la cámara (y con movimiento reducido van tarde).
- Los puntos van en un `<canvas>` encima; `arbolProject` repite la perspectiva del CSS (`AR_PERSP` = `perspective` de `.ar-world`: cambian juntas).
- **En reposo no pinta** (`_ar.raf === 0`) y con la pestaña oculta tampoco: un `ResizeObserver` lo despierta. Presupuesto medido con CPU ×4:
  60 cuadros/s, ~2 ms de JS por cuadro.
- `ARBOL_FIELDS` (nombre y pregunta) y `arbolValue` (cómo se lee) son LA forma de nombrar un campo del catálogo en el Alta.
- `[data-config-code]` en `#cfg_result` es de donde el Plan lee la configuración elegida.

## 3.51.0 — El árbol en cualquier pantalla, y Recuperación fuera (`js/arbol.js`, `js/testplan.js`)

Reemplaza lo que v15, v18.0, v20 y 23.1 dicen de Recuperación, y lo que v20.1 dice de elegir el alcance antes de sustituir.

- **`cfgPickOpen(o)` es LA forma de pedir una configuración fuera del Alta** (hoja con buscador, lista y árbol); `cfgPicker(o).mount(el)` es lo mismo
  dentro de otra pantalla (Llegó una unidad). No volver a poner un `<select>` del catálogo ni un campo de texto libre. Sus filas son las de
  `tpPickTreeRows()` (una por configuración SIN rin), filtradas si hace falta.
- Donde la llanta importa (es una unidad concreta) va `tires: true`: el botón ES la llanta. En el plan no: el rin no separa pruebas (3.30.0).
- `quick()` son los renglones que contestan sin recorrer nada; cada pantalla pone los suyos. `foot(fila)` es lo que hay que saber ANTES de elegir.
- `pick(desc)` puede devolver `false` para no cerrar la hoja. La hoja va al mismo nivel que `showModal`: puede abrirse encima de un diálogo y Escape
  cierra solo la de arriba.
- **Sustituir ofrece toda la región**; el alcance lo calcula y lo graba `tpSwapItemConfig` (`TP_SUBST_SCOPES`), no la persona.
- **`tpWeekClosedSet` es el ÚNICO escritor de "semana sin celda"** (`weekAvailability[lunes].available`), que leen bloques.js, `tpPlanHorizon`, el
  presupuesto del año y el estatus CoP. Antes solo se podía poner desde Recuperación.
- Una pestaña que se retire: `tpSwitchTab` y `tpRender` caen en `tp-calendar` si el id no está en `_tpTabs`.
- `priorityRules`, `maxTiers` y `recoveryUntil` siguen en `tpState` y en la lista del sync sin que nadie los lea. No borrarlos ni reusarlos: un equipo sin
  actualizar todavía los usa.
- Las filas de `testedList` se quitan por `_tpTestedKey(t)`, nunca por posición.

## 3.52.0 — El archivo de Consumibles (`js/archivo.js`)

El documento de un módulo tiene tope (2.3.0). Consumibles era el que más crecía: 23 cilindros × 2 tomas al día, y una foto de los cilindros por prueba.

- **Nada que crezca con el uso se queda completo para siempre en el documento de un módulo.** Un dato nuevo que se agregue por turno, por día o por prueba dice de
  entrada a dónde va lo viejo. **`tests/carga.node.js` es la prueba de carga**: dos años de laboratorio con la app completa en varios equipos. Un dato nuevo así se agrega ahí.
- **`invArchPlan` (PURA) es LA definición de qué sale y qué se queda**: completos el mes en curso y el anterior; de cada mes archivado, la lectura que cierra cada
  semana de la Lista de consumibles (`invConsWeekEnd`), `INV_ARCH_WEEKLY_DAYS` (400) días; las últimas 3 de cada cilindro, siempre. Lo que se queda lleva `arch` = su versión:
  si se corrige, se vuelve a archivar.
- **Primero a la nube, luego se comprueba, y hasta entonces se quita** (`_archApply` solo quita lo que encuentra igual en el archivo). Es idempotente: lo que otro
  equipo regrese se junta por identidad (`invArchMerge`) y se vuelve a quitar.
- **`invState.gases[].readings` ya no es toda la historia.** Para leer un día viejo: `invArchHas(mes)` + `invArchLoad(mes)` + `invArchGasesFor(días)`. Para el uso por
  prueba: `invArchUsage()`. Un registro de uso con `arch` trae `formulas`, no `cylinders`.
- **`invGasPeak(g)` es LA presión más alta de un cilindro** (`g.peak` = la de lo archivado). No dejar una lectura vieja suelta para "conservar el máximo": el tramo de
  un año hasta la siguiente bajaba 40 % el ritmo de consumo, y con él el aviso de comprar.
- Una caché nueva con lecturas archivadas nunca se escribe a `invState`: volvería a llenar el documento.
- `tests/varios-equipos.js` = la app completa en varios equipos contra una nube falsa. Toda prueba de sincronización nueva lo usa.
- Medido y dentro de presupuesto con 750 vehículos y 130 semanas: arranque 2.5 s (CPU ×4), documento del Plan ~320 KB.
