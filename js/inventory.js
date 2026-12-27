// ╔══════════════════════════════════════════════════════════════════════╗
// ║  KIA EmLab — Lab Inventory Module                                  ║
// ╚══════════════════════════════════════════════════════════════════════╝

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M30] LAB INVENTORY — Gas Cylinders, Equipment, Readings         ║
// ╚══════════════════════════════════════════════════════════════════════╝

// ── [Fase 2.1] Debounced render wrapper for search/filter inputs ──
// v16.6: invalida la pestaña activa antes de renderizar — tabCacheSwitch solo
// vuelve a llamar al renderFn si dirty[tab] está marcado; sin esto, un filtro o
// búsqueda cambiaba el estado pero la pestaña ya renderizada se quedaba igual
// hasta cambiar de pestaña y regresar (bug real, encontrado con pruebas en navegador).
var _invDebouncedRender = debounce(function() {
    if (typeof tabCacheInvalidate === 'function') tabCacheInvalidate('inv', invState.activeTab);
    invRender();
}, 250);

const INV_LS_KEY = 'kia_lab_inventory';
let invState = safeParse(INV_LS_KEY, null) || {
    gases: [],       // {id, controlNo, cylinderNo, formula, gasType, concNominal, concReal, traceability, validUntil, zone, position, status, regDate, gasCategory, readings:[], barcode}
    equipment: [],   // {id, name, type, serialNo, location, lastCalDate, nextCalDate, calCertNo, status, notes}
    zones: [
        {id:'A',label:'Zona A',slots:12,type:'online'},
        {id:'B',label:'Zona B',slots:4,type:'online'},
        {id:'C',label:'Zona C',slots:12,type:'offline'},
        {id:'D',label:'Zona D',slots:2,type:'special'},
        {id:'E',label:'Zona E',slots:14,type:'offline'},
        {id:'F',label:'Zona F',slots:14,type:'offline'},
        {id:'G',label:'Zona G',slots:2,type:'special'},
        {id:'H',label:'Zona H',slots:4,type:'offline'}
    ],
    // [3.14.2] El catálogo es el del reporte semanal de consumibles (lo que de verdad
    // compra el laboratorio): CO₂ en %v, no en ppm. La fuente es INV_GAS_TYPES_SEED.
    gasTypes: [],
    activeTab: 'inv-dashboard',
    usageLog: [], // {date, gasId, psiUsed, testsRun, regulation}
    fuelTanks: [], // {id, name, fuelType, octane, supplier, capacity, currentLevel, unit, readings, pos, typeId}
    // fuelTypes [3.11.0]: catálogo de tipos de gasolina; se siembra en invPreloadData (no aquí:
    // `undefined` es lo que dice "todavía no se sembró").
    // ── COP15-F11 Plan Maestro de Mantenimiento y Calibración (v16.4) ──
    assets: [],          // {id:'E-001', name, lab, brand, model, serialNo, status, notes, blocksTesting}
    maintActivities: [], // {id:'A-01', assetId, desc, freq, startWeek, responsible, active}
    maintLog: [],        // {id, date, assetId, activityId, by, hours, comments, createdAt}
    f11Seed: 0            // guard de migración (=3 cuando ya se aplicó la rev 03 del F11)
};

// Listas cerradas del formato COP15-F11 (hoja "Listas")
var INV_CAL_FREQ_DAYS = { Semestral: 182, Anual: 365, Bianual: 730 };
var INV_MTTO_FREQ_WEEKS = { Semanal: 1, Quincenal: 2, Mensual: 4, Bimestral: 8, Trimestral: 13, Semestral: 26, Anual: 52 };
var INV_LABS = ['Emisiones', 'Materiales', 'Calibración'];
var INV_CAL_PLACES = ['En sitio', 'Externo Nacional', 'Externo USA'];
var INV_CAL_TYPES = ['Interna', 'Externa'];

// [v20] El estado del arrastre y de la selección por teclado del mapa de zonas se mudó a
// `_gridDrag`/`_gridKbd` en app.js, junto con el motor: el tablero de "Mi semana" necesitaba
// exactamente lo mismo y dos copias del mismo arrastre táctil se habrían desincronizado.
var _invUndoStack = [];
var _invUndoMaxSize = 5;

function invSave() {
    // [v24.3] Sella `updatedAt` en los cilindros y tanques editados AQUÍ (patrón de
    // saveDB/tpSave, v23.5): desde v24.3 el sync detecta y resuelve sus conflictos por
    // `updatedAt` (_fbMergeInvItem), así que una edición sin sello —mover de zona, marcar
    // vacío— perdería contra la copia vieja del otro equipo.
    if (typeof stampRevisions === 'function') {
        var _now = new Date().toISOString();
        stampRevisions(invState.gases, _now);
        stampRevisions(invState.fuelTanks, _now);
    }
    try { localStorage.setItem(INV_LS_KEY, JSON.stringify(invState)); }
    catch(e) {
        console.warn('INV: localStorage full, trying compact save');
        invCompactReadings();
        try { localStorage.setItem(INV_LS_KEY, JSON.stringify(invState)); }
        catch(e2) { showToast('Almacenamiento lleno. Elimina datos antiguos.', 'error'); }
    }
    tabCacheInvalidate('inv');
    // [R6] Notify Alpine components of data change
    window.dispatchEvent(new CustomEvent('data:saved', { detail: { module: 'inventory' } }));
}

// ── [Fase 5.3] Compact old fuel readings (keep last 30 per tank) ──
function invCompactReadings() {
    if (!invState || !invState.fuelTanks) return;
    var compacted = 0;
    invState.fuelTanks.forEach(function(t) {
        if (t.readings && t.readings.length > 30) {
            compacted += t.readings.length - 30;
            t.readings = t.readings.slice(-30);
        }
    });
    // Also compact equipment calibration history
    if (invState.equipment) {
        invState.equipment.forEach(function(eq) {
            if (eq.calibrationHistory && eq.calibrationHistory.length > 20) {
                compacted += eq.calibrationHistory.length - 20;
                eq.calibrationHistory = eq.calibrationHistory.slice(-20);
            }
        });
    }
    if (compacted > 0) { console.log('INV: Compacted ' + compacted + ' old readings'); }
}


// [v24.3] Huella de revisión de cilindros y tanques. Tiene que tomarse al CARGAR (v24.1):
// si se toma en el primer guardado, se toma con la edición adentro y esa edición no se
// sella. La llaman invPreloadData (arranque) y el sync tras reemplazar/fusionar invState.
function _invRevInit() {
    if (typeof revInitMissing !== 'function' || !invState) return;
    revInitMissing(invState.gases);
    revInitMissing(invState.fuelTanks);
}

function invPreloadData() {
    _invRevInit();
    var deFabrica = invState.gases.length === 0 && invState.equipment.length === 0 && !invState._syncBase;
    if (invState.gases.length === 0) {
        invState.gases = [{"id": "g_ch420", "controlNo": "CH4-20", "cylinderNo": "", "formula": "CH4/Air", "gasType": "Metano/Aire", "concNominal": "20 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "A01", "position": 1, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CH4-20*", "readings": [{"date": "2026-02-01", "psi": 1266}, {"date": "2026-02-06", "psi": 1250}, {"date": "2026-02-13", "psi": 1233}, {"date": "2026-02-20", "psi": 1216}, {"date": "2026-02-27", "psi": 1200}], "weeklyPsi": 16.7, "dailyPsi": 3.3, "reposDays": 44, "limitPsi": 190.67}, {"id": "g_ch410", "controlNo": "CH4-10", "cylinderNo": "", "formula": "CH4/Air", "gasType": "Metano/Aire", "concNominal": "10 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "A02", "position": 2, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CH4-10*", "readings": [{"date": "2026-02-01", "psi": 2505}, {"date": "2026-02-06", "psi": 2492}, {"date": "2026-02-13", "psi": 2478}, {"date": "2026-02-20", "psi": 2464}, {"date": "2026-02-27", "psi": 2450}], "weeklyPsi": 13.8, "dailyPsi": 2.8, "reposDays": 44, "limitPsi": 158.21}, {"id": "g_ch405", "controlNo": "CH4-05", "cylinderNo": "", "formula": "CH4/Air", "gasType": "Metano/Aire", "concNominal": "5 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "A03", "position": 3, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CH4-05*", "readings": [{"date": "2026-02-01", "psi": 1479}, {"date": "2026-02-06", "psi": 1472}, {"date": "2026-02-13", "psi": 1465}, {"date": "2026-02-20", "psi": 1457}, {"date": "2026-02-27", "psi": 1450}], "weeklyPsi": 7.4, "dailyPsi": 1.5, "reposDays": 44, "limitPsi": 85.19}, {"id": "g_ch402", "controlNo": "CH4-02", "cylinderNo": "", "formula": "CH4/Air", "gasType": "Metano/Aire", "concNominal": "2 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "A04", "position": 4, "status": "Spare", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CH4-02*", "readings": [{"date": "2026-02-01", "psi": 1400}, {"date": "2026-02-06", "psi": 1400}, {"date": "2026-02-13", "psi": 1400}, {"date": "2026-02-20", "psi": 1400}, {"date": "2026-02-27", "psi": 1400}], "weeklyPsi": 0, "dailyPsi": 0, "reposDays": 44, "limitPsi": 0}, {"id": "g_c3h81666", "controlNo": "C3H8-1666", "cylinderNo": "", "formula": "C3H8/Air", "gasType": "Propano/Aire", "concNominal": "16.66 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "B01", "position": 1, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*C3H8-1666*", "readings": [{"date": "2026-02-01", "psi": 2929}, {"date": "2026-02-06", "psi": 2922}, {"date": "2026-02-13", "psi": 2915}, {"date": "2026-02-20", "psi": 2907}, {"date": "2026-02-27", "psi": 2900}], "weeklyPsi": 7.4, "dailyPsi": 1.5, "reposDays": 44, "limitPsi": 85.19}, {"id": "g_c3h8333", "controlNo": "C3H8-333", "cylinderNo": "", "formula": "C3H8/Air", "gasType": "Propano/Aire", "concNominal": "3.33 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "B02", "position": 2, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*C3H8-333*", "readings": [{"date": "2026-02-01", "psi": 2429}, {"date": "2026-02-06", "psi": 2422}, {"date": "2026-02-13", "psi": 2415}, {"date": "2026-02-20", "psi": 2407}, {"date": "2026-02-27", "psi": 2400}], "weeklyPsi": 7.4, "dailyPsi": 1.5, "reposDays": 44, "limitPsi": 85.19}, {"id": "g_c3h8166", "controlNo": "C3H8-166", "cylinderNo": "", "formula": "C3H8/Air", "gasType": "Propano/Aire", "concNominal": "1.66 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "B03", "position": 3, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*C3H8-166*", "readings": [{"date": "2026-02-01", "psi": 1234}, {"date": "2026-02-06", "psi": 1226}, {"date": "2026-02-13", "psi": 1217}, {"date": "2026-02-20", "psi": 1209}, {"date": "2026-02-27", "psi": 1200}], "weeklyPsi": 8.5, "dailyPsi": 1.7, "reposDays": 44, "limitPsi": 97.36}, {"id": "g_c3h8066", "controlNo": "C3H8-066", "cylinderNo": "", "formula": "C3H8/Air", "gasType": "Propano/Aire", "concNominal": "0.66 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "B04", "position": 4, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*C3H8-066*", "readings": [{"date": "2026-02-01", "psi": 1462}, {"date": "2026-02-06", "psi": 1459}, {"date": "2026-02-13", "psi": 1456}, {"date": "2026-02-20", "psi": 1453}, {"date": "2026-02-27", "psi": 1450}], "weeklyPsi": 3.2, "dailyPsi": 0.6, "reposDays": 44, "limitPsi": 36.51}, {"id": "g_co100", "controlNo": "CO-100", "cylinderNo": "", "formula": "CO/N2", "gasType": "Monoxido de Carbono/Nitrogeno", "concNominal": "100 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C01", "position": 1, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO-100*", "readings": [{"date": "2026-02-01", "psi": 3321}, {"date": "2026-02-06", "psi": 3316}, {"date": "2026-02-13", "psi": 3311}, {"date": "2026-02-20", "psi": 3306}, {"date": "2026-02-27", "psi": 3300}], "weeklyPsi": 5.3, "dailyPsi": 1.1, "reposDays": 44, "limitPsi": 60.85}, {"id": "g_co50", "controlNo": "CO-50", "cylinderNo": "", "formula": "CO/N2", "gasType": "Monoxido de Carbono/Nitrogeno", "concNominal": "50 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C02", "position": 2, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO-50*", "readings": [{"date": "2026-02-01", "psi": 3146}, {"date": "2026-02-06", "psi": 3135}, {"date": "2026-02-13", "psi": 3123}, {"date": "2026-02-20", "psi": 3111}, {"date": "2026-02-27", "psi": 3100}], "weeklyPsi": 11.7, "dailyPsi": 2.3, "reposDays": 44, "limitPsi": 133.87}, {"id": "g_co20", "controlNo": "CO-20", "cylinderNo": "", "formula": "CO/N2", "gasType": "Monoxido de Carbono/Nitrogeno", "concNominal": "20 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C03", "position": 3, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO-20*", "readings": [{"date": "2026-02-01", "psi": 1105}, {"date": "2026-02-06", "psi": 1092}, {"date": "2026-02-13", "psi": 1078}, {"date": "2026-02-20", "psi": 1064}, {"date": "2026-02-27", "psi": 1050}], "weeklyPsi": 13.8, "dailyPsi": 2.8, "reposDays": 44, "limitPsi": 158.21}, {"id": "g_co10", "controlNo": "CO-10", "cylinderNo": "", "formula": "CO/N2", "gasType": "Monoxido de Carbono/Nitrogeno", "concNominal": "10 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C04", "position": 4, "status": "Spare", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO-10*", "readings": [{"date": "2026-02-01", "psi": 3500}, {"date": "2026-02-06", "psi": 3500}, {"date": "2026-02-13", "psi": 3500}, {"date": "2026-02-20", "psi": 3500}, {"date": "2026-02-27", "psi": 3500}], "weeklyPsi": 0, "dailyPsi": 0, "reposDays": 44, "limitPsi": 0}, {"id": "g_no02", "controlNo": "NO-02", "cylinderNo": "", "formula": "NO/N2", "gasType": "Oxido Nitrico/Nitrogeno", "concNominal": "2 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C05", "position": 5, "status": "Spare", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*NO-02*", "readings": [{"date": "2026-02-01", "psi": 2000}, {"date": "2026-02-06", "psi": 2000}, {"date": "2026-02-13", "psi": 2000}, {"date": "2026-02-20", "psi": 2000}, {"date": "2026-02-27", "psi": 2000}], "weeklyPsi": 0, "dailyPsi": 0, "reposDays": 44, "limitPsi": 0}, {"id": "g_no05", "controlNo": "NO-05", "cylinderNo": "", "formula": "NO/N2", "gasType": "Oxido Nitrico/Nitrogeno", "concNominal": "5 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C06", "position": 6, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*NO-05*", "readings": [{"date": "2026-02-01", "psi": 1388}, {"date": "2026-02-06", "psi": 1379}, {"date": "2026-02-13", "psi": 1369}, {"date": "2026-02-20", "psi": 1360}, {"date": "2026-02-27", "psi": 1350}], "weeklyPsi": 9.6, "dailyPsi": 1.9, "reposDays": 44, "limitPsi": 109.53}, {"id": "g_no10", "controlNo": "NO-10", "cylinderNo": "", "formula": "NO/N2", "gasType": "Oxido Nitrico/Nitrogeno", "concNominal": "10 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C07", "position": 7, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*NO-10*", "readings": [{"date": "2026-02-01", "psi": 2588}, {"date": "2026-02-06", "psi": 2579}, {"date": "2026-02-13", "psi": 2569}, {"date": "2026-02-20", "psi": 2560}, {"date": "2026-02-27", "psi": 2550}], "weeklyPsi": 9.6, "dailyPsi": 1.9, "reposDays": 44, "limitPsi": 109.53}, {"id": "g_no50", "controlNo": "NO-50", "cylinderNo": "", "formula": "NO/N2", "gasType": "Oxido Nitrico/Nitrogeno", "concNominal": "50 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C08", "position": 8, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*NO-50*", "readings": [{"date": "2026-02-01", "psi": 1612}, {"date": "2026-02-06", "psi": 1609}, {"date": "2026-02-13", "psi": 1606}, {"date": "2026-02-20", "psi": 1603}, {"date": "2026-02-27", "psi": 1600}], "weeklyPsi": 3.2, "dailyPsi": 0.6, "reposDays": 44, "limitPsi": 36.51}, {"id": "g_co205p", "controlNo": "CO2-05p", "cylinderNo": "", "formula": "CO2/N2", "gasType": "Bioxido de Carbono/Nitrogeno", "concNominal": "0.5 %v", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C09", "position": 9, "status": "Spare", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO2-05p*", "readings": [{"date": "2026-02-01", "psi": 1600}, {"date": "2026-02-06", "psi": 1600}, {"date": "2026-02-13", "psi": 1600}, {"date": "2026-02-20", "psi": 1600}, {"date": "2026-02-27", "psi": 1600}], "weeklyPsi": 0, "dailyPsi": 0, "reposDays": 44, "limitPsi": 0}, {"id": "g_co21p", "controlNo": "CO2-1p", "cylinderNo": "", "formula": "CO2/N2", "gasType": "Bioxido de Carbono/Nitrogeno", "concNominal": "1 %v", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C10", "position": 10, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO2-1p*", "readings": [{"date": "2026-02-01", "psi": 684}, {"date": "2026-02-06", "psi": 676}, {"date": "2026-02-13", "psi": 667}, {"date": "2026-02-20", "psi": 659}, {"date": "2026-02-27", "psi": 650}], "weeklyPsi": 8.5, "dailyPsi": 1.7, "reposDays": 44, "limitPsi": 97.36}, {"id": "g_co22p", "controlNo": "CO2-2p", "cylinderNo": "", "formula": "CO2/N2", "gasType": "Bioxido de Carbono/Nitrogeno", "concNominal": "2 %v", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C11", "position": 11, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*CO2-2p*", "readings": [{"date": "2026-02-01", "psi": 2888}, {"date": "2026-02-06", "psi": 2879}, {"date": "2026-02-13", "psi": 2869}, {"date": "2026-02-20", "psi": 2860}, {"date": "2026-02-27", "psi": 2850}], "weeklyPsi": 9.6, "dailyPsi": 1.9, "reposDays": 44, "limitPsi": 109.53}, {"id": "g_n2o05", "controlNo": "N2O-05", "cylinderNo": "", "formula": "N2O/N2", "gasType": "Oxido Nitroso/Nitrogeno", "concNominal": "0.5 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "C12", "position": 12, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*N2O-05*", "readings": [{"date": "2026-02-01", "psi": 1554}, {"date": "2026-02-06", "psi": 1553}, {"date": "2026-02-13", "psi": 1552}, {"date": "2026-02-20", "psi": 1551}, {"date": "2026-02-27", "psi": 1550}], "weeklyPsi": 1.1, "dailyPsi": 0.2, "reposDays": 44, "limitPsi": 12.17}, {"id": "g_n2o25", "controlNo": "N2O-25", "cylinderNo": "", "formula": "N2O/N2", "gasType": "Oxido Nitroso/Nitrogeno", "concNominal": "2.5 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "D01", "position": 1, "status": "Spare", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*N2O-25*", "readings": [{"date": "2026-02-01", "psi": 1750}, {"date": "2026-02-06", "psi": 1750}, {"date": "2026-02-13", "psi": 1750}, {"date": "2026-02-20", "psi": 1750}, {"date": "2026-02-27", "psi": 1750}], "weeklyPsi": 0, "dailyPsi": 0, "reposDays": 44, "limitPsi": 0}, {"id": "g_n2o5", "controlNo": "N2O-5", "cylinderNo": "", "formula": "N2O/N2", "gasType": "Oxido Nitroso/Nitrogeno", "concNominal": "5 ppm", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "D02", "position": 2, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Referencia", "barcode": "*N2O-5*", "readings": [{"date": "2026-02-01", "psi": 1554}, {"date": "2026-02-06", "psi": 1553}, {"date": "2026-02-13", "psi": 1552}, {"date": "2026-02-20", "psi": 1551}, {"date": "2026-02-27", "psi": 1550}], "weeklyPsi": 1.1, "dailyPsi": 0.2, "reposDays": 21, "limitPsi": 5.81}, {"id": "g_n255", "controlNo": "N2-55", "cylinderNo": "", "formula": "N2", "gasType": "Nitrogeno 5.5", "concNominal": "99.9995%", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E01", "position": 1, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*N2-55*", "readings": [{"date": "2026-02-01", "psi": 3987}, {"date": "2026-02-06", "psi": 3941}, {"date": "2026-02-13", "psi": 3894}, {"date": "2026-02-20", "psi": 3847}, {"date": "2026-02-27", "psi": 3800}], "weeklyPsi": 46.8, "dailyPsi": 9.4, "reposDays": 21, "limitPsi": 255.57}, {"id": "g_n248", "controlNo": "N2-48", "cylinderNo": "", "formula": "N2", "gasType": "Nitrogeno 4.8", "concNominal": "99.998%", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E02", "position": 2, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*N2-48*", "readings": [{"date": "2026-02-01", "psi": 3825}, {"date": "2026-02-06", "psi": 3819}, {"date": "2026-02-13", "psi": 3813}, {"date": "2026-02-20", "psi": 3806}, {"date": "2026-02-27", "psi": 3800}], "weeklyPsi": 6.4, "dailyPsi": 1.3, "reposDays": 21, "limitPsi": 34.85}, {"id": "g_zeroair", "controlNo": "ZERO-AIR", "cylinderNo": "", "formula": "ZERO", "gasType": "Aire Cero Emision Vehicular", "concNominal": "AIR O2 rojo", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E03", "position": 3, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*ZERO-AIR*", "readings": [{"date": "2026-02-01", "psi": 4219}, {"date": "2026-02-06", "psi": 4190}, {"date": "2026-02-13", "psi": 4160}, {"date": "2026-02-20", "psi": 4130}, {"date": "2026-02-27", "psi": 4100}], "weeklyPsi": 29.8, "dailyPsi": 6.0, "reposDays": 21, "limitPsi": 162.64}, {"id": "g_zeron219", "controlNo": "ZERO-N2-19", "cylinderNo": "", "formula": "ZERO", "gasType": "Balance Nitrogeno con Impurezas", "concNominal": "O 19-12%", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E04", "position": 4, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*ZERO-N2-19*", "readings": [{"date": "2026-02-01", "psi": 3998}, {"date": "2026-02-06", "psi": 3974}, {"date": "2026-02-13", "psi": 3949}, {"date": "2026-02-20", "psi": 3925}, {"date": "2026-02-27", "psi": 3900}], "weeklyPsi": 24.5, "dailyPsi": 4.9, "reposDays": 44, "limitPsi": 279.91}, {"id": "g_o243", "controlNo": "O2-43", "cylinderNo": "", "formula": "O2/N2", "gasType": "Oxigeno Ultra Alta Pureza", "concNominal": "4.3", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E05", "position": 5, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*O2-43*", "readings": [{"date": "2026-02-01", "psi": 2468}, {"date": "2026-02-06", "psi": 2451}, {"date": "2026-02-13", "psi": 2434}, {"date": "2026-02-20", "psi": 2417}, {"date": "2026-02-27", "psi": 2400}], "weeklyPsi": 17.0, "dailyPsi": 3.4, "reposDays": 21, "limitPsi": 92.94}, {"id": "g_h2he", "controlNo": "H2-He", "cylinderNo": "", "formula": "H2/He", "gasType": "Mezcla FID Hidrogeno/Helio", "concNominal": "40%v", "concReal": "", "traceability": "EPA", "validUntil": "2026-12-31", "zone": "E06", "position": 6, "status": "In use", "regDate": "2026-01-01", "gasCategory": "Trabajo", "barcode": "*H2-He*", "readings": [{"date": "2026-02-01", "psi": 3944}, {"date": "2026-02-06", "psi": 3908}, {"date": "2026-02-13", "psi": 3872}, {"date": "2026-02-20", "psi": 3836}, {"date": "2026-02-27", "psi": 3800}], "weeklyPsi": 36.2, "dailyPsi": 7.2, "reposDays": 21, "limitPsi": 197.49}];
        console.log('INV: Preloaded ' + invState.gases.length + ' gases');
    }
    if (!invState.fuelTanks || invState.fuelTanks.length === 0) {
        invState.fuelTanks = [{"id": "fuel_carblev3", "name": "CARB LEV III Regular", "fuelType": "Gasolina Referencia", "octane": "87 AKI", "supplier": "Haltermann Carless", "capacity": 400, "currentLevel": 315, "unit": "L", "regulation": "CARB LEV III", "readings": [{"date": "2026-02-20", "level": 315}], "regDate": "2026-01-01"}, {"id": "fuel_eurovi_prev", "name": "EURO VI (Orden Anterior)", "fuelType": "Gasolina Referencia", "octane": "95 RON", "supplier": "Haltermann Carless", "capacity": 400, "currentLevel": 379.5, "unit": "L", "regulation": "EURO VI", "readings": [{"date": "2026-02-20", "level": 379.5}], "regDate": "2025-10-01"}, {"id": "fuel_eurovi_act", "name": "EURO VI (Orden Actual)", "fuelType": "Gasolina Referencia", "octane": "95 RON", "supplier": "Haltermann Carless", "capacity": 400, "currentLevel": 400, "unit": "L", "regulation": "EURO VI", "readings": [{"date": "2026-02-20", "level": 400}], "regDate": "2026-02-01"}];
        console.log('INV: Preloaded ' + invState.fuelTanks.length + ' fuel tanks');
    }
    // [3.11.0] Catálogo de tipos de gasolina (una sola vez, de las regulaciones de los tambos).
    _invFuelTypesEnsure();
    // [3.14.0] Los equipos del plano del laboratorio (una sola vez; js/sitio.js).
    if (typeof siteItemsEnsure === 'function') siteItemsEnsure();
    if (invState.equipment.length === 0) {
        invState.equipment = [{"id": "eq_th0033", "name": "Termohigrometro HVAC", "type": "Thermometer/Humidity", "serialNo": "N/A", "kmmId": "TH-0033", "brand": "Kimo", "model": "TH210B0SP", "traceability": "EMA", "calLab": "METROLAB", "location": "HVAC Room", "magnitude": "Temperature/Humidity", "lastCalDate": "2025-02-21", "nextCalDate": "2026-02-21", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th004301", "name": "Sensor Hum/Temp VETS 1", "type": "Humidity sensor", "serialNo": "W4754750", "kmmId": "TH-0043-01", "brand": "Vaisala", "model": "INDIGO520", "traceability": "EMA", "calLab": "Vaisala", "location": "VETS", "magnitude": "Hum y Temp", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th004302", "name": "Barometro VETS 1", "type": "Barometer", "serialNo": "W3850023", "kmmId": "TH-0043-02", "brand": "Vaisala", "model": "INDIGO520", "traceability": "EMA", "calLab": "Vaisala", "location": "VETS", "magnitude": "Presion", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th004303", "name": "Transmisor VETS 1", "type": "Barometer", "serialNo": "W4831243", "kmmId": "TH-0043-03", "brand": "Vaisala", "model": "INDIGO520", "traceability": "EMA", "calLab": "Vaisala", "location": "VETS", "magnitude": "Transmisor corriente", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th004401", "name": "Sensor Hum/Temp VETS 2", "type": "Humidity sensor", "serialNo": "W4917201", "kmmId": "TH-0044-01", "brand": "Vaisala", "model": "INDIGO520", "traceability": "EMA", "calLab": "Vaisala", "location": "VETS", "magnitude": "Hum y Temp", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th004402", "name": "Barometro VETS 2", "type": "Thermometer", "serialNo": "W3850033", "kmmId": "TH-0044-02", "brand": "Vaisala", "model": "INDIGO520", "traceability": "EMA", "calLab": "Vaisala", "location": "VETS", "magnitude": "Presion", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_pr018", "name": "Propane Injection CFO", "type": "Propane injection", "serialNo": "7005035500", "kmmId": "PR-018", "brand": "Horiba", "model": "5102514973", "traceability": "ANAB", "calLab": "Horiba USA", "location": "CFO", "magnitude": "Flux", "lastCalDate": "2024-05-31", "nextCalDate": "2025-05-31", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_ot0038", "name": "Gas Divider", "type": "Gas Divider", "serialNo": "S2001362117000020", "kmmId": "OT-0038", "brand": "Horiba", "model": "ONE", "traceability": "ANAB", "calLab": "Horiba USA", "location": "GDC", "magnitude": "Flux", "lastCalDate": "2024-11-19", "nextCalDate": "2025-11-19", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_bubbler", "name": "Heater Bubbler", "type": "Heater bubbler", "serialNo": "8001005048", "kmmId": "", "brand": "Horiba", "model": "Heated Bubler", "traceability": "NIST", "calLab": "Horiba USA", "location": "Emission Room", "magnitude": "", "lastCalDate": "2024-06-19", "nextCalDate": "2025-06-19", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th0036", "name": "Termopar RMT1", "type": "Thermocouple", "serialNo": "N/A", "kmmId": "TH-0036", "brand": "N/A", "model": "S1-8", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room RMT1", "magnitude": "Temperature", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_pr0017", "name": "Manometro RMT1", "type": "Pressure gauge", "serialNo": "N/A", "kmmId": "PR-0017", "brand": "ManoStar", "model": "WO801", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room RMT1", "magnitude": "Abs Pressure", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_pr0016", "name": "Manometro CVS Out", "type": "Pressure gauge", "serialNo": "N/A", "kmmId": "PR-0016", "brand": "ManoStar", "model": "WO81", "traceability": "EMA", "calLab": "CIDESI", "location": "CVS", "magnitude": "Abs Pressure", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_dw", "name": "Dinamometro Dead Weight", "type": "Dead Weight", "serialNo": "-", "kmmId": "", "brand": "A&G", "model": "CDE4200-002", "traceability": "T-EMA", "calLab": "Emissions Lab", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-03-01", "nextCalDate": "2026-03-01", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_roller_f", "name": "Dyno Roller Diameter Front", "type": "Roller diameter", "serialNo": "-", "kmmId": "OT-0032", "brand": "A&G", "model": "CDE 4200-002 Front", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room Dyno", "magnitude": "Dimensional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_roller_r", "name": "Dyno Roller Diameter Rear", "type": "Roller diameter", "serialNo": "-", "kmmId": "", "brand": "A&G", "model": "CDE 4200-002 Rear", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room Dyno", "magnitude": "Dimensional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_arm", "name": "Dyno Arm", "type": "Arm", "serialNo": "-", "kmmId": "", "brand": "A&G", "model": "CDE4200-002", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Dimensional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_speed_f", "name": "Dyno Angular Speed Front", "type": "Angular speed", "serialNo": "-", "kmmId": "OT-0037", "brand": "A&G", "model": "CDE 4200-002 Front", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Tachometer", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_torque_f", "name": "Dyno Torque Front", "type": "Torque", "serialNo": "-", "kmmId": "", "brand": "A&G", "model": "CDE 4200-002 Front", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Torque", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_dyno_torque_r", "name": "Dyno Torque Rear", "type": "Torque", "serialNo": "-", "kmmId": "", "brand": "A&G", "model": "CDE 4200-002 Rear", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Torque", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_th0020", "name": "Termometro FLUKE Lab", "type": "Thermometer", "serialNo": "30850092WS", "kmmId": "TH-0020", "brand": "FLUKE", "model": "52 II", "traceability": "EMA", "calLab": "CIDESI", "location": "Control Room", "magnitude": "Electrical", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_pr0002", "name": "Manometro Inspeccion", "type": "Pressure gauge", "serialNo": "PS 055 497", "kmmId": "PR-0002", "brand": "GRIPPER", "model": "SA-1U1A1E1J2", "traceability": "EMA", "calLab": "CIDESI", "location": "Inspection Room", "magnitude": "Pressure", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_01", "name": "Dyno Mass 1", "type": "Mass", "serialNo": "1", "kmmId": "WE-0016-01", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_02", "name": "Dyno Mass 2", "type": "Mass", "serialNo": "2", "kmmId": "WE-0016-02", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_03", "name": "Dyno Mass 3", "type": "Mass", "serialNo": "3", "kmmId": "WE-0016-03", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_04", "name": "Dyno Mass 4", "type": "Mass", "serialNo": "4", "kmmId": "WE-0016-04", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_05", "name": "Dyno Mass 5", "type": "Mass", "serialNo": "5", "kmmId": "WE-0016-05", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_06", "name": "Dyno Mass 6", "type": "Mass", "serialNo": "6", "kmmId": "WE-0016-06", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_07", "name": "Dyno Mass 7", "type": "Mass", "serialNo": "7", "kmmId": "WE-0016-07", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_08", "name": "Dyno Mass 8", "type": "Mass", "serialNo": "8", "kmmId": "WE-0016-08", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_09", "name": "Dyno Mass 9", "type": "Mass", "serialNo": "9", "kmmId": "WE-0016-09", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}, {"id": "eq_mass_10", "name": "Dyno Mass 10", "type": "Mass", "serialNo": "10", "kmmId": "WE-0016-10", "brand": "A&G", "model": "-", "traceability": "EMA", "calLab": "CIDESI", "location": "Emission Room", "magnitude": "Mass", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calFreq": "Anual", "critical": "Si"}];
        console.log('INV: Preloaded ' + invState.equipment.length + ' equipment');
    }
    // v16.5: el mapa dejó de ser un plano SVG editable — el layout manual ya no se usa
    if (invState.zoneLayout) delete invState.zoneLayout;
    invGasRepair();
    invSave();
    _invMigrateF11();
    // [3.44.0] Lo de fábrica no es del laboratorio: al conectarse por primera vez se reemplaza, no se suma
    // (si se sumaba, un equipo nuevo revivía los cilindros e instrumentos que el laboratorio ya eliminó).
    if (deFabrica) { invState._factory = invFactoryHash(); invSave(); }
}

/** Huella de lo sembrado: si alguien ya capturó algo, cambia. */
function invFactoryHash() {
    return strHash(JSON.stringify([invState.gases, invState.equipment, invState.fuelTanks, invState.usageLog || [], invState.maintLog || []],
        function(k, v) { return k === 'updatedAt' || k === '_rev' ? undefined : v; }));
}

// ══════════════════════════════════════════════════
// [3.14.2] Catálogo de gases y cilindros, contra el reporte semanal de consumibles
// ══════════════════════════════════════════════════
// INV_GAS_TYPES_SEED es LA lista de tipos de cilindro que compra el laboratorio, tal como
// la trae el reporte semanal (28 renglones). Las concentraciones se escriben con la MISMA
// cadena que guardan los cilindros: el alta las ofrece y el emparejador las compara.
var INV_GAS_TYPES_SEED = [
    {name:'Metano/Aire', formula:'CH4/Air', concs:['2 ppm','5 ppm','10 ppm','20 ppm']},
    {name:'Propano/Aire', formula:'C3H8/Air', concs:['0.66 ppm','1.66 ppm','3.33 ppm','16.66 ppm']},
    {name:'Monoxido de Carbono/Nitrogeno', formula:'CO/N2', concs:['10 ppm','20 ppm','50 ppm','100 ppm']},
    {name:'Oxido Nitrico/Nitrogeno', formula:'NO/N2', concs:['2 ppm','5 ppm','10 ppm','50 ppm']},
    {name:'Bioxido de Carbono/Nitrogeno', formula:'CO2/N2', concs:['0.5 %v','1 %v','2 %v']},
    {name:'Oxido Nitroso/Nitrogeno', formula:'N2O/N2', concs:['0.5 ppm','2.5 ppm','5 ppm']},
    {name:'Nitrogeno', formula:'N2', concs:['99.9995%','99.998%']},
    {name:'Aire Cero Emision Vehicular', formula:'ZERO', concs:['AIR O2 rojo']},
    {name:'Oxigeno/Nitrogeno con impurezas (Zero Air)', formula:'O2/N2', concs:['19-12%']},
    {name:'Oxigeno 4.3 Ultra Alta Pureza', formula:'O2', concs:['99.993%']},
    {name:'Mezcla FID Hidrogeno/Helio', formula:'H2/He', concs:['40%v']}
];
// Lo que sembraba la app hasta 3.14.x (por fórmula). Una entrada guardada IDÉNTICA a ésta
// es la de fábrica y se reemplaza; una que alguien editó se respeta.
var INV_GAS_TYPES_OLD = {
    'CH4/Air': {name:'Metano/Aire', concs:['2 ppm','5 ppm','10 ppm','20 ppm']},
    'C3H8/Air': {name:'Propano/Aire', concs:['0.66 ppm','1.66 ppm','3.33 ppm','16.66 ppm']},
    'CO/N2': {name:'Monoxido de Carbono/Nitrogeno', concs:['10 ppm','20 ppm','50 ppm','1000 ppm']},
    'NO/N2': {name:'Oxido Nitrico/Nitrogeno', concs:['0.5 ppm','5 ppm','10 ppm','90 ppm']},
    'CO2/N2': {name:'Bioxido de Carbono/Nitrogeno', concs:['0.5 ppm','1 ppm','3 ppm','15 ppm']},
    'N2O/N2': {name:'Oxido Nitroso/Nitrogeno', concs:['0.5 ppm','5 ppm']},
    'ZERO': {name:'Aire Cero', concs:['-']},
    'H2/He': {name:'Hidrogeno/Helio', concs:['40%']},
    'O2/N2': {name:'Oxigeno/Nitrogeno', concs:['21%','99.99%']}
};
// Dos cilindros de la semilla quedaron con la fórmula equivocada: el emparejador no los
// encontraba en el reporte. Se corrigen solo si siguen EXACTAMENTE como se sembraron.
var INV_GAS_SEED_FIXES = [
    {id:'g_zeron219', from:{formula:'ZERO', gasType:'Balance Nitrogeno con Impurezas', concNominal:'O 19-12%'},
        to:{formula:'O2/N2', gasType:'Oxigeno/Nitrogeno con impurezas (Zero Air)', concNominal:'19-12%'}},
    {id:'g_o243', from:{formula:'O2/N2', gasType:'Oxigeno Ultra Alta Pureza', concNominal:'4.3'},
        to:{formula:'O2', gasType:'Oxigeno 4.3 Ultra Alta Pureza', concNominal:'99.993%'}}
];

/** [3.14.2] Catálogo corregido. PURA: devuelve {list, changed}. Idempotente. */
function invGasTypesRepair(list) {
    var same = function(a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    if (!Array.isArray(list) || !list.length) return { list: JSON.parse(JSON.stringify(INV_GAS_TYPES_SEED)), changed: true };
    var seedBy = {};
    INV_GAS_TYPES_SEED.forEach(function(t) { seedBy[t.formula] = t; });
    var changed = false;
    var out = list.map(function(t) {
        var old = t && INV_GAS_TYPES_OLD[t.formula];
        if (old && t.name === old.name && same(t.concs, old.concs) && seedBy[t.formula]
            && !(t.name === seedBy[t.formula].name && same(t.concs, seedBy[t.formula].concs))) {
            changed = true;
            return JSON.parse(JSON.stringify(seedBy[t.formula]));
        }
        return t;
    });
    INV_GAS_TYPES_SEED.forEach(function(t) {
        if (!out.some(function(x) { return x && x.formula === t.formula; })) { out.push(JSON.parse(JSON.stringify(t))); changed = true; }
    });
    return { list: out, changed: changed };
}

/**
 * [3.14.2] Une los cilindros repetidos por `id`. PURA y SIMÉTRICA: gana la copia editada
 * más recientemente (`updatedAt`) y, empatadas, la mayor por contenido SIN `_rev` ni lecturas
 * (así dos equipos eligen la misma); las lecturas de todas las copias se unen. Nacían
 * porque el sync emparejaba cilindros por No. de control: cambiarlo en un equipo hacía
 * que el otro lo tomara por un cilindro nuevo. @returns {{list, merged:[{id, kept, dropped}]}}
 */
function invGasesDedupe(gases) {
    var ss = (typeof stableStringify === 'function') ? stableStringify : JSON.stringify;
    var groups = {}, order = [];
    (gases || []).forEach(function(g) {
        var k = g && g.id ? 'id:' + g.id : null;
        if (!k) { order.push({ one: g }); return; }
        if (!groups[k]) { groups[k] = []; order.push({ key: k }); }
        groups[k].push(g);
    });
    var merged = [];
    var list = order.map(function(o) {
        if (o.one) return o.one;
        var copies = groups[o.key];
        if (copies.length === 1) return copies[0];
        var cmp = function(g) { var c = Object.assign({}, g); delete c.readings; delete c._rev; return ss(c); };
        // Orden canónico: el mismo resultado sin importar en qué orden llegaron las copias.
        copies = copies.slice().sort(function(x, y) { var a = ss(x), b = ss(y); return a < b ? -1 : a > b ? 1 : 0; });
        var lastEdit = function(g) { return (g.timeline || []).reduce(function(m, t) { return t && t.date > m ? t.date : m; }, ''); };
        var win = copies.reduce(function(a, b) {
            var au = a.updatedAt || '', bu = b.updatedAt || '';
            if (au !== bu) return au > bu ? a : b;
            // `updatedAt` empatado (lo re-sellaron juntos): la editada más recientemente.
            var ae = lastEdit(a), be = lastEdit(b);
            if (ae !== be) return ae > be ? a : b;
            return cmp(a) >= cmp(b) ? a : b;
        });
        var losers = copies.filter(function(c) { return c !== win; });
        // Los campos que la ganadora no trae salen de las otras (la edición de antes de 3.14.2
        // reemplazaba el cilindro entero y perdía categoría, ritmo, alias…).
        var out = Object.assign.apply(null, [{}].concat(losers.slice().reverse(), [win]));
        var readings = win.readings || [];
        if (typeof _fbMergeReadings === 'function') losers.forEach(function(c) { readings = _fbMergeReadings(readings, c.readings); });
        out.readings = readings;
        var tl = {}, timeline = [];
        copies.forEach(function(c) { (c.timeline || []).forEach(function(t) { var k = (t && t.date) + '|' + (t && t.action); if (!tl[k]) { tl[k] = 1; timeline.push(t); } }); });
        if (timeline.length) out.timeline = timeline.sort(function(x, y) { return String(x.date).localeCompare(String(y.date)); });
        delete out._rev;
        merged.push({ id: win.id, kept: win.controlNo || '', dropped: losers.map(function(c) { return c.controlNo || ''; }) });
        return out;
    });
    return { list: list, merged: merged };
}

/**
 * [3.14.2] Repara catálogo y cilindros. Se llama al cargar (invPreloadData) y tras cada pull
 * de inventario (un equipo con código viejo puede volver a subir lo anterior).
 * Devuelve true si cambió algo; quien llama guarda.
 */
function invGasRepair() {
    var changed = false;
    var cat = invGasTypesRepair(invState.gasTypes);
    if (cat.changed) { invState.gasTypes = cat.list; changed = true; }
    var d = invGasesDedupe(invState.gases);
    if (d.merged.length) {
        invState.gases = d.list; changed = true;
        if (typeof auditLog === 'function') d.merged.forEach(function(m) {
            auditLog('inv', 'gas_duplicado_unido', { type: 'gas', id: m.id, label: m.kept },
                'Copias repetidas unidas; se quedó el No. de control ' + m.kept + ' (se retiraron: ' + m.dropped.join(', ') + ')',
                { before: { controlNo: [m.kept].concat(m.dropped) }, after: { controlNo: m.kept } });
        });
    }
    INV_GAS_SEED_FIXES.forEach(function(fx) {
        (invState.gases || []).forEach(function(g) {
            if (g.id !== fx.id) return;
            var hit = Object.keys(fx.from).every(function(k) { return g[k] === fx.from[k]; });
            if (!hit) return;
            Object.assign(g, fx.to);
            g.updatedAt = new Date().toISOString();
            changed = true;
        });
    });
    return changed;
}

// ══════════════════════════════════════════════════
// COP15-F11 — Plan Maestro de Mantenimiento y Calibración (v16.4)
// Seeds de la rev. 03 del formato oficial + migración única e idempotente.
// ══════════════════════════════════════════════════
var INV_ASSETS_SEED_F11 = [{"id": "E-001", "name": "HVAC", "lab": "Emisiones", "brand": "Kimo", "model": "Varios (ver Calibración)", "serialNo": "2F150708994", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-002", "name": "VETS", "lab": "Emisiones", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "Varios", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-003", "name": "Clean Cham", "lab": "Emisiones", "brand": "Shynyei", "model": "Varios (ver Calibración)", "serialNo": "Varios", "status": "Activo", "notes": "", "blocksTesting": true}, {"id": "E-004", "name": "CFO", "lab": "Emisiones", "brand": "Horiba", "model": "5102514973", "serialNo": "7005035500", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-005", "name": "CPC-100", "lab": "Emisiones", "brand": "Horiba", "model": "CPC-100", "serialNo": "C100152302", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-006", "name": "Rack", "lab": "Emisiones", "brand": "Horiba", "model": "Rack con venturi", "serialNo": "69161", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-007", "name": "Venturi", "lab": "Emisiones", "brand": "Horiba", "model": "cilindro venturi", "serialNo": "69015", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-008", "name": "GDC", "lab": "Emisiones", "brand": "Horiba", "model": "ONE", "serialNo": "S2001362117000020", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-009", "name": "Bubbler", "lab": "Emisiones", "brand": "Horiba", "model": "Heated Bubler", "serialNo": "8001005048", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-010", "name": "RMT1-TS", "lab": "Emisiones", "brand": "", "model": "S1-8", "serialNo": "", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-011", "name": "Manometer 1", "lab": "Emisiones", "brand": "ManoStar", "model": "WO801", "serialNo": "", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-012", "name": "Manometer 2", "lab": "Emisiones", "brand": "ManoStar", "model": "WO81", "serialNo": "", "status": "Activo", "notes": "", "blocksTesting": false}, {"id": "E-013", "name": "Dynamometer", "lab": "Emisiones", "brand": "A&G", "model": "Varios (ver Calibración)", "serialNo": "Varios", "status": "Activo", "notes": "", "blocksTesting": true}, {"id": "E-014", "name": "Laboratorio", "lab": "Emisiones", "brand": "FLUKE", "model": "Varios (ver Calibración)", "serialNo": "Varios", "status": "Activo", "notes": "", "blocksTesting": false}];
var INV_CAL_SEED_F11 = [{"f11Id": "C-001", "assetId": "E-001", "name": "Thermometer HVAC", "type": "Thermometer", "magnitude": "Thermometer", "brand": "Kimo", "model": "TH210-B0SP", "serialNo": "2F150708994", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "-20…+80°C", "rangeUse": "0…+50°C", "maxError": "± 0.25°C", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-002", "assetId": "E-001", "name": "Humidity sensor HVAC", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Kimo", "model": "TH210-B0SP", "serialNo": "2F150708994", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "0…100%HR", "rangeUse": "0…100%HR", "maxError": "± 1.5 %RH", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-003", "assetId": "E-001", "name": "Thermometer HVAC", "type": "Thermometer", "magnitude": "Thermometer", "brand": "Kimo", "model": "TH210B0SP", "serialNo": "", "kmmId": "TH-0033", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "METROLAB", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-02-21", "nextCalDate": "2026-02-21", "calCertNo": "T-2199-2023", "rangeMax": "-20…+80°C", "rangeUse": "0…+50°C", "maxError": "± 0.25°C", "location": "Soaking Room", "critical": "Si", "comments": ""}, {"f11Id": "C-004", "assetId": "E-001", "name": "Humidity sensor HVAC", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Kimo", "model": "TH210B0SP", "serialNo": "", "kmmId": "TH-0033", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "METROLAB", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-02-21", "nextCalDate": "2026-02-21", "calCertNo": "H-0438-2023", "rangeMax": "0…100%HR", "rangeUse": "0…100%HR", "maxError": "± 1.5 %RH", "location": "Soaking Room", "critical": "Si", "comments": ""}, {"f11Id": "C-005", "assetId": "E-002", "name": "Barometer VETS", "type": "Barometer", "magnitude": "Barometer", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W4831243", "kmmId": "TH-0043-03", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "0-20 mA / 0-10 V", "rangeUse": "95%", "maxError": "±0.004 mA /± 0.0002 V", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-006", "assetId": "E-002", "name": "Thermometer VETS", "type": "Thermometer", "magnitude": "Thermometer", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W3850023", "kmmId": "TH-0043-02", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "500-1100hPa", "rangeUse": "95%", "maxError": "± 0.7hPa", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-007", "assetId": "E-002", "name": "Humidity sensor VETS", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W4754750", "kmmId": "TH-0043-01", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "0-100%HR/20°C", "rangeUse": "95%", "maxError": "± 0.5 %RH/0.10°C", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-008", "assetId": "E-002", "name": "Barometer VETS", "type": "Barometer", "magnitude": "Barometer", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W4831244", "kmmId": "TH-0044-03", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "0-20 mA / 0-10 V", "rangeUse": "95%", "maxError": "±0.004 mA /± 0.0002 V", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-009", "assetId": "E-002", "name": "Thermometer VETS", "type": "Thermometer", "magnitude": "Thermometer", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W3850033", "kmmId": "TH-0044-02", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "500-1100hPa", "rangeUse": "95%", "maxError": "± 0.7hPa", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-010", "assetId": "E-002", "name": "Humidity sensor VETS", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Vaisala", "model": "INDIGO520", "serialNo": "W4917201", "kmmId": "TH-0044-01", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Vaisala", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-05-01", "nextCalDate": "2026-05-01", "calCertNo": "", "rangeMax": "0-100%HR/20°C", "rangeUse": "95%", "maxError": "± 0.5 %RH/0.10°C", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-011", "assetId": "E-003", "name": "Humidity sensor Clean Cham", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Shynyei", "model": "DewStar S-BS-4C", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "Anual", "calLab": "TECHMASTER", "traceability": "ANAB", "calPlace": "En sitio", "lastCalDate": "2018-03-16", "nextCalDate": "2019-03-16", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-012", "assetId": "E-003", "name": "Barometer Clean Cham", "type": "Barometer", "magnitude": "Barometer", "brand": "Vaisala", "model": "PTB330", "serialNo": "L2540408", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-013", "assetId": "E-003", "name": "Thermometer Clean Cham", "type": "Thermometer", "magnitude": "Thermometer", "brand": "Horiba", "model": "TH-0027 Clean Chamber", "serialNo": "K-150019C", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "Anual", "calLab": "CALMET", "traceability": "ILAC - MRA", "calPlace": "", "lastCalDate": "2017-11-17", "nextCalDate": "2018-11-17", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-014", "assetId": "E-003", "name": "Humidity sensor Clean Cham", "type": "Humidity sensor", "magnitude": "Humidity sensor", "brand": "Horiba", "model": "TH-0027 Clean Chamber", "serialNo": "K-150019C", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-015", "assetId": "E-003", "name": "Barometer Clean Cham", "type": "Barometer", "magnitude": "Barometer", "brand": "Horiba", "model": "TH-0027 Clean Chamber", "serialNo": "K-150019C", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-016", "assetId": "E-003", "name": "Bascula Digital Clean Cham", "type": "Bascula Digital", "magnitude": "Bascula Digital", "brand": "Mettler Toledo", "model": "XP2U", "serialNo": "B8601948655", "kmmId": "", "requiresCal": "Si", "calType": "Interna", "calFreq": "Anual", "calLab": "KIA Cal Lab", "traceability": "OIML", "calPlace": "En sitio", "lastCalDate": "2018-04-18", "nextCalDate": "2019-04-18", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-017", "assetId": "E-004", "name": "Propane injection CFO", "type": "Propane injection", "magnitude": "Propane injection", "brand": "Horiba", "model": "5102514973", "serialNo": "7005035500", "kmmId": "PR-018", "requiresCal": "Si", "calType": "Externa", "calFreq": "Bianual", "calLab": "Horiba USA", "traceability": "ANAB", "calPlace": "Externo USA", "lastCalDate": "2024-05-31", "nextCalDate": "2026-05-31", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": "EN CALIBRACION"}, {"f11Id": "C-018", "assetId": "E-005", "name": "Particle counter CPC-100", "type": "Particle counter", "magnitude": "Particle counter", "brand": "Horiba", "model": "CPC-100", "serialNo": "C100152302", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "", "calLab": "Horiba USA", "traceability": "TSI", "calPlace": "Externo USA", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-019", "assetId": "E-006", "name": "Subsonic venturi Rack", "type": "Subsonic venturi", "magnitude": "Subsonic venturi", "brand": "Horiba", "model": "Rack con venturi", "serialNo": "69161", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "Bianual", "calLab": "Horiba USA", "traceability": "NVLAP", "calPlace": "", "lastCalDate": "2022-05-05", "nextCalDate": "2024-05-04", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-020", "assetId": "E-007", "name": "Subsonic venturi Venturi", "type": "Subsonic venturi", "magnitude": "Subsonic venturi", "brand": "Horiba", "model": "cilindro venturi", "serialNo": "69015", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "Bianual", "calLab": "Horiba USA", "traceability": "NVLAP", "calPlace": "", "lastCalDate": "2022-05-20", "nextCalDate": "2024-05-19", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-021", "assetId": "E-008", "name": "Gas Divider GDC", "type": "Gas Divider", "magnitude": "Gas Divider", "brand": "Horiba", "model": "ONE", "serialNo": "S2001362117000020", "kmmId": "OT-0038", "requiresCal": "Si", "calType": "Externa", "calFreq": "Bianual", "calLab": "Horiba USA", "traceability": "ANAB", "calPlace": "Externo USA", "lastCalDate": "2024-11-19", "nextCalDate": "2026-11-19", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": "EN CALIBRACION"}, {"f11Id": "C-022", "assetId": "E-009", "name": "Heater bubbler Bubbler", "type": "Heater bubbler", "magnitude": "Heater bubbler", "brand": "Horiba", "model": "Heated Bubler", "serialNo": "8001005048", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "Horiba USA", "traceability": "NIST", "calPlace": "Externo USA", "lastCalDate": "2024-06-19", "nextCalDate": "2025-06-19", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-023", "assetId": "E-010", "name": "Thermocouple RMT1-TS", "type": "Thermocouple", "magnitude": "Thermocouple", "brand": "", "model": "S1-8", "serialNo": "", "kmmId": "TH-0036", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "20 - 30°C", "rangeUse": "20 °C", "maxError": "0.01", "location": "Emission Room RMT1", "critical": "Si", "comments": ""}, {"f11Id": "C-024", "assetId": "E-011", "name": "RMT1 Manometer 1", "type": "RMT1", "magnitude": "RMT1", "brand": "ManoStar", "model": "WO801", "serialNo": "", "kmmId": "PR-0017", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "50 - 500 Pa", "rangeUse": "70 kPa", "maxError": "1", "location": "Emission Room RMT1", "critical": "Si", "comments": ""}, {"f11Id": "C-025", "assetId": "E-012", "name": "CVS Out Manometer 2", "type": "CVS Out", "magnitude": "CVS Out", "brand": "ManoStar", "model": "WO81", "serialNo": "", "kmmId": "PR-0016", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "3 - 30kPa", "rangeUse": "30 Kpa", "maxError": "1", "location": "Emission Room CVS", "critical": "Si", "comments": ""}, {"f11Id": "C-026", "assetId": "E-013", "name": "Cooling Fan Dynamometer", "type": "Cooling Fan", "magnitude": "Cooling Fan", "brand": "A&G", "model": "HS185KR209", "serialNo": "15F-496E13-001BFT", "kmmId": "", "requiresCal": "Si", "calType": "", "calFreq": "", "calLab": "CALMET", "traceability": "ILAC * MRA", "calPlace": "En sitio", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "No", "comments": ""}, {"f11Id": "C-027", "assetId": "E-013", "name": "Death Weight Dynamometer", "type": "Death Weight", "magnitude": "Death Weight", "brand": "A&G", "model": "CDE4200-002", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Interna", "calFreq": "Anual", "calLab": "Emissions Lab", "traceability": "T-EMA", "calPlace": "En sitio", "lastCalDate": "2025-03-01", "nextCalDate": "2026-03-01", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-028", "assetId": "E-013", "name": "Roller diameter Dynamometer", "type": "Roller diameter", "magnitude": "Roller diameter", "brand": "A&G", "model": "CDE 4200-002 Front", "serialNo": "", "kmmId": "OT-0032", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room Dyno", "critical": "Si", "comments": ""}, {"f11Id": "C-029", "assetId": "E-013", "name": "Roller diameter Dynamometer", "type": "Roller diameter", "magnitude": "Roller diameter", "brand": "A&G", "model": "CDE 4200-002 Rear", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room Dyno", "critical": "", "comments": ""}, {"f11Id": "C-030", "assetId": "E-013", "name": "Arm Dynamometer", "type": "Arm", "magnitude": "Arm", "brand": "A&G", "model": "CDE4200-002", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "En sitio", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-031", "assetId": "E-013", "name": "Mass 1 Dynamometer", "type": "Mass 1", "magnitude": "Mass 1", "brand": "A&G", "model": "", "serialNo": "1", "kmmId": "WE-0016-01", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-032", "assetId": "E-013", "name": "Mass 2 Dynamometer", "type": "Mass 2", "magnitude": "Mass 2", "brand": "A&G", "model": "", "serialNo": "2", "kmmId": "WE-0016-02", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-033", "assetId": "E-013", "name": "Mass 3 Dynamometer", "type": "Mass 3", "magnitude": "Mass 3", "brand": "A&G", "model": "", "serialNo": "3", "kmmId": "WE-0016-03", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-034", "assetId": "E-013", "name": "Mass 4 Dynamometer", "type": "Mass 4", "magnitude": "Mass 4", "brand": "A&G", "model": "", "serialNo": "4", "kmmId": "WE-0016-04", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-035", "assetId": "E-013", "name": "Mass 5 Dynamometer", "type": "Mass 5", "magnitude": "Mass 5", "brand": "A&G", "model": "", "serialNo": "5", "kmmId": "WE-0016-05", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-036", "assetId": "E-013", "name": "Mass 6 Dynamometer", "type": "Mass 6", "magnitude": "Mass 6", "brand": "A&G", "model": "", "serialNo": "6", "kmmId": "WE-0016-06", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-037", "assetId": "E-013", "name": "Mass 7 Dynamometer", "type": "Mass 7", "magnitude": "Mass 7", "brand": "A&G", "model": "", "serialNo": "7", "kmmId": "WE-0016-07", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-038", "assetId": "E-013", "name": "Mass 8 Dynamometer", "type": "Mass 8", "magnitude": "Mass 8", "brand": "A&G", "model": "", "serialNo": "8", "kmmId": "WE-0016-08", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-039", "assetId": "E-013", "name": "Mass 9 Dynamometer", "type": "Mass 9", "magnitude": "Mass 9", "brand": "A&G", "model": "", "serialNo": "9", "kmmId": "WE-0016-09", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-040", "assetId": "E-013", "name": "Mass 10 Dynamometer", "type": "Mass 10", "magnitude": "Mass 10", "brand": "A&G", "model": "", "serialNo": "10", "kmmId": "WE-0016-10", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-09-18", "nextCalDate": "2026-09-18", "calCertNo": "", "rangeMax": "22.8kg 50 lb", "rangeUse": "22.8kg", "maxError": "+0.01g", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-041", "assetId": "E-013", "name": "D center to load cell Dynamometer", "type": "D center to load cell", "magnitude": "D center to load cell", "brand": "A&G", "model": "CDE 4200-002 Front", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-042", "assetId": "E-013", "name": "D center to load cell Dynamometer", "type": "D center to load cell", "magnitude": "D center to load cell", "brand": "A&G", "model": "CDE 4200-002 Rear", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-043", "assetId": "E-013", "name": "Angular speed Dynamometer", "type": "Angular speed", "magnitude": "Angular speed", "brand": "A&G", "model": "CDE 4200-002 Front", "serialNo": "", "kmmId": "OT-0037", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-044", "assetId": "E-013", "name": "Angular speed Dynamometer", "type": "Angular speed", "magnitude": "Angular speed", "brand": "A&G", "model": "CDE 4200-002 Rear", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-045", "assetId": "E-013", "name": "Torque Dynamometer", "type": "Torque", "magnitude": "Torque", "brand": "A&G", "model": "CDE 4200-002 Front", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-046", "assetId": "E-013", "name": "Torque Dynamometer", "type": "Torque", "magnitude": "Torque", "brand": "A&G", "model": "CDE 4200-002 Rear", "serialNo": "", "kmmId": "", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Emission Room", "critical": "Si", "comments": ""}, {"f11Id": "C-047", "assetId": "E-014", "name": "Thermometer Laboratorio", "type": "Thermometer", "magnitude": "Thermometer", "brand": "FLUKE", "model": "52 II", "serialNo": "30850092WS", "kmmId": "TH-0020", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Control Room", "critical": "Si", "comments": ""}, {"f11Id": "C-048", "assetId": "E-014", "name": "Pressure gauge Laboratorio", "type": "Pressure gauge", "magnitude": "Pressure gauge", "brand": "GRIPPER", "model": "SA-1U1A1E1J2", "serialNo": "PS 055 497", "kmmId": "PR-0002", "requiresCal": "Si", "calType": "Externa", "calFreq": "Anual", "calLab": "CIDESI", "traceability": "EMA", "calPlace": "Externo Nacional", "lastCalDate": "2025-10-07", "nextCalDate": "2026-10-07", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Inspection Room", "critical": "Si", "comments": ""}, {"f11Id": "C-049", "assetId": "E-014", "name": "Thermometer Laboratorio", "type": "Thermometer", "magnitude": "Thermometer", "brand": "TRUPER", "model": "METE-500", "serialNo": "", "kmmId": "", "requiresCal": "No", "calType": "", "calFreq": "", "calLab": "", "traceability": "", "calPlace": "", "lastCalDate": "", "nextCalDate": "", "calCertNo": "", "rangeMax": "", "rangeUse": "", "maxError": "", "location": "Control Room", "critical": "No", "comments": ""}];
var INV_MTTO_ACT_SEED_F11 = [{"id": "A-01", "assetId": "E-013", "desc": "Limpieza (soplado)", "freq": "Mensual", "startWeek": 2, "responsible": "Técnico", "active": true}, {"id": "A-02", "assetId": "E-001", "desc": "Inspección general de filtros", "freq": "Trimestral", "startWeek": 1, "responsible": "Técnico", "active": true}, {"id": "A-03", "assetId": "E-003", "desc": "Reemplazo (componentes)", "freq": "Semestral", "startWeek": 26, "responsible": "General", "active": true}];
// invState.equipment[].id (legado) -> f11Id (C-xxx) de los 31 instrumentos ya capturados
var INV_F11_LEGACY_MAP = {"eq_th0033": "C-003", "eq_th004303": "C-005", "eq_th004302": "C-006", "eq_th004301": "C-007", "eq_th004402": "C-009", "eq_th004401": "C-010", "eq_pr018": "C-017", "eq_ot0038": "C-021", "eq_bubbler": "C-022", "eq_th0036": "C-023", "eq_pr0017": "C-024", "eq_pr0016": "C-025", "eq_dyno_dw": "C-027", "eq_dyno_roller_f": "C-028", "eq_dyno_roller_r": "C-029", "eq_dyno_arm": "C-030", "eq_dyno_torque_f": "C-045", "eq_dyno_torque_r": "C-046", "eq_th0020": "C-047", "eq_pr0002": "C-048", "eq_mass_01": "C-031", "eq_mass_02": "C-032", "eq_mass_03": "C-033", "eq_mass_04": "C-034", "eq_mass_05": "C-035", "eq_mass_06": "C-036", "eq_mass_07": "C-037", "eq_mass_08": "C-038", "eq_mass_09": "C-039", "eq_mass_10": "C-040", "eq_dyno_speed_f": "C-043"};

function _invMigrateF11() {
    if (invState.f11Seed >= 3) return;
    var linked = 0, created = 0;

    if (!invState.assets || invState.assets.length === 0) {
        invState.assets = JSON.parse(JSON.stringify(INV_ASSETS_SEED_F11));
    }

    var f11ByLegacy = {};
    Object.keys(INV_F11_LEGACY_MAP).forEach(function(lid) { f11ByLegacy[INV_F11_LEGACY_MAP[lid]] = lid; });

    var byF11Id = {}, byKmm = {}, bySerial = {};
    invState.equipment.forEach(function(eq) {
        if (eq.f11Id) byF11Id[eq.f11Id] = eq;
        if (eq.kmmId) byKmm[eq.kmmId] = eq;
        if (eq.serialNo && eq.serialNo !== 'N/A' && eq.serialNo !== '-' && eq.serialNo !== 'Varios') bySerial[eq.serialNo] = eq;
    });

    INV_CAL_SEED_F11.forEach(function(seed) {
        var legacyId = f11ByLegacy[seed.f11Id];
        var target = byF11Id[seed.f11Id]
            || (legacyId ? invState.equipment.find(function(e) { return e.id === legacyId; }) : null)
            || (seed.kmmId ? byKmm[seed.kmmId] : null)
            || (seed.serialNo ? bySerial[seed.serialNo] : null);

        if (target) {
            // Consumir el objetivo de los mapas de respaldo: dos filas de Calibración pueden
            // compartir KMM ID/serie (un mismo instrumento físico mide dos magnitudes, p.ej.
            // TH-0033 = termómetro + higrómetro) — sin esto, la segunda fila reclamaría de
            // nuevo el mismo equipo ya enlazado en vez de darse de alta como registro propio.
            if (target.kmmId && byKmm[target.kmmId] === target) delete byKmm[target.kmmId];
            if (target.serialNo && bySerial[target.serialNo] === target) delete bySerial[target.serialNo];
            target.f11Id = seed.f11Id;
            if (!target.assetId) target.assetId = seed.assetId;
            Object.keys(seed).forEach(function(k) {
                if (k === 'f11Id' || k === 'assetId') return;
                if (target[k] === undefined || target[k] === null || target[k] === '') target[k] = seed[k];
            });
            if (!target.calHistory) target.calHistory = [];
            byF11Id[seed.f11Id] = target;
            linked++;
        } else {
            var neu = JSON.parse(JSON.stringify(seed));
            neu.id = 'eq_f11_' + seed.f11Id.toLowerCase().replace('-', '');
            neu.status = 'active';
            neu.calHistory = [];
            invState.equipment.push(neu);
            created++;
        }
    });

    if (!invState.maintActivities || invState.maintActivities.length === 0) {
        invState.maintActivities = JSON.parse(JSON.stringify(INV_MTTO_ACT_SEED_F11));
    }

    invState.f11Seed = 3;
    invSave();
    if (typeof auditLog === 'function') auditLog('inv', 'f11_migrado', { type: 'equipment', label: 'COP15-F11 rev03' }, linked + ' enlazados, ' + created + ' nuevos');
    console.log('INV: F11 migrado — ' + linked + ' enlazados, ' + created + ' nuevos');
}

// ══════════════════════════════════════════════════
// COP15-F11 — Derivadas de calibración y mantenimiento (una sola definición cada una)
// ══════════════════════════════════════════════════

// Estatus de calibración de un instrumento — semáforo del F11 (umbral 60 días).
function invCalStatus(eq) {
    if (!eq) return { code: 'noaplica', days: null, color: '#94a3b8', label: 'N/A' };
    if (eq.requiresCal === 'No') return { code: 'noaplica', days: null, color: '#94a3b8', label: 'No aplica' };
    // [3.6.0] Enviado a calibrar y aún no regresa: no es "vencido" (ya se atendió), pero si
    // pasa la fecha de regreso esperada se dice (`late`). Lo limpia registrar la calibración.
    if (eq.calOut && eq.calOut.at) {
        var back = eq.calOut.expectedBack || '';
        var late = back ? Math.round((new Date(localToday() + 'T00:00:00') - new Date(back + 'T00:00:00')) / 86400000) : 0;
        if (late > 0) return { code: 'encalibracion', late: late, days: null, color: '#f59e0b', label: 'En calibración · regreso atrasado ' + late + 'd' };
        return { code: 'encalibracion', late: 0, days: null, color: '#3b82f6',
                 label: 'En calibración' + (back ? ' · regresa ' + back.slice(8, 10) + '/' + back.slice(5, 7) : '') };
    }
    if (!eq.nextCalDate) return { code: 'sinregistro', days: null, color: '#64748b', label: 'Sin registro' };
    var days = Math.round((new Date(eq.nextCalDate + 'T00:00:00') - new Date(localToday() + 'T00:00:00')) / 86400000);
    if (days < 0) return { code: 'vencido', days: days, color: '#ef4444', label: 'Vencido ' + Math.abs(days) + 'd' };
    if (days <= 60) return { code: 'porvencer', days: days, color: '#f59e0b', label: 'Vence en ' + days + 'd' };
    return { code: 'vigente', days: days, color: '#10b981', label: 'Vigente ' + days + 'd' };
}

// Próxima fecha de calibración a partir de la última y la frecuencia (hoja Listas).
function invCalNextDate(lastISO, freq) {
    if (!lastISO) return '';
    var days = INV_CAL_FREQ_DAYS[freq] || 365;
    var d = new Date(lastISO + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Réplica viva de la hoja Dashboard del F11 (sección Calibración).
function invCalSummary() {
    var total = invState.equipment.length, requiere = 0, vigentes = 0, porVencer = 0, vencidos = 0, sinRegistro = 0, enCalibracion = 0;
    invState.equipment.forEach(function(eq) {
        if (eq.requiresCal === 'No') return;
        requiere++;
        var st = invCalStatus(eq);
        if (st.code === 'vigente') vigentes++;
        else if (st.code === 'porvencer') porVencer++;
        else if (st.code === 'vencido') vencidos++;
        else if (st.code === 'sinregistro') sinRegistro++;
        else if (st.code === 'encalibracion') enCalibracion++;
    });
    var pct = requiere > 0 ? Math.round((vigentes / requiere) * 1000) / 10 : 0;
    return { total: total, requiere: requiere, vigentes: vigentes, porVencer: porVencer, vencidos: vencidos, sinRegistro: sinRegistro, enCalibracion: enCalibracion, pct: pct };
}

// Semana del año (1-52), partición simple estilo Excel WEEKNUM (semana 1 = la que contiene el 1-ene).
// Límite conocido: el lunes de la semana 1 puede caer en diciembre del año anterior (p.ej. si el
// 1-ene es jueves); invWeekOfYear sobre esa fecha usará el año calendario de diciembre, no el de la
// matriz. Afecta como mucho la última semana de diciembre / primera de enero — sin impacto el resto del año.
function invWeekOfYear(dateISO) {
    var d = new Date(dateISO + 'T00:00:00');
    var year = d.getFullYear();
    var jan1 = new Date(year, 0, 1);
    var jan1MonOffset = (jan1.getDay() + 6) % 7; // 0 = jan1 es lunes
    var daysSinceJan1 = Math.round((d - jan1) / 86400000);
    var week = Math.floor((daysSinceJan1 + jan1MonOffset) / 7) + 1;
    if (week < 1) week = 1;
    if (week > 52) week = 52;
    return week;
}
// Lunes (ISO date string) de la semana N de un año, inverso de invWeekOfYear.
function invMondayOfWeek(year, week) {
    var jan1 = new Date(year, 0, 1);
    var jan1MonOffset = (jan1.getDay() + 6) % 7;
    var firstMonday = new Date(year, 0, 1 - jan1MonOffset);
    var monday = new Date(firstMonday);
    monday.setDate(firstMonday.getDate() + (week - 1) * 7);
    return monday.getFullYear() + '-' + String(monday.getMonth() + 1).padStart(2, '0') + '-' + String(monday.getDate()).padStart(2, '0');
}

// Semanas planeadas (1-52) de una actividad de mantenimiento según su frecuencia.
function invMaintWeeksFor(act, year) {
    var weeks = [];
    var freqW = INV_MTTO_FREQ_WEEKS[act.freq] || 4;
    var w = act.startWeek || 1;
    while (w <= 52) { weeks.push(w); w += freqW; }
    return weeks;
}

// Matriz de 52 semanas del Plan Maestro — SIEMPRE calculada, nunca guardada.
function invMaintMatrix(year) {
    var acts = (invState.maintActivities || []).filter(function(a) { return a.active !== false; });
    var log = invState.maintLog || [];
    var curYear = new Date().getFullYear();
    var curWeek = invWeekOfYear(localToday());
    var _lun1 = invMondayOfWeek(year, 1);
    return acts.map(function(act) {
        var asset = (invState.assets || []).find(function(a) { return a.id === act.assetId; });
        var plannedWeeks = invMaintWeeksFor(act, year);
        var doneWeeks = {};
        log.forEach(function(l) {
            if (l.activityId === act.id && l.date && l.date.slice(0, 4) === String(year)) doneWeeks[invWeekOfYear(l.date)] = true;
            // [3.46.0] La semana 1 empieza en diciembre: lo hecho esos días también es de ella.
            else if (l.activityId === act.id && l.date && l.date >= _lun1 && l.date < year + '-01-01') doneWeeks[1] = true;
        });
        var weeks = [];
        for (var n = 1; n <= 52; n++) {
            var planned = plannedWeeks.indexOf(n) >= 0;
            var done = !!doneWeeks[n];
            var overdue = planned && !done && (year < curYear || (year === curYear && n < curWeek));
            weeks.push({ n: n, planned: planned, done: done, overdue: overdue });
        }
        return { act: act, asset: asset, weeks: weeks };
    });
}

// Cumplimiento de mantenimiento — réplica viva de la hoja Dashboard del F11.
function invMaintCompliance(year) {
    var matrix = invMaintMatrix(year);
    var planned = 0, doneOnWeek = 0, byAsset = {};
    matrix.forEach(function(row) {
        var assetName = row.asset ? row.asset.name : (row.act.assetId || '?');
        if (!byAsset[assetName]) byAsset[assetName] = { name: assetName, plan: 0, real: 0 };
        row.weeks.forEach(function(w) {
            if (w.planned) { planned++; byAsset[assetName].plan++; }
            if (w.planned && w.done) { doneOnWeek++; byAsset[assetName].real++; }
        });
    });
    var logged = (invState.maintLog || []).filter(function(l) { return l.date && l.date.slice(0, 4) === String(year); }).length;
    var pct = planned > 0 ? Math.round((doneOnWeek / planned) * 1000) / 10 : 0;
    var byAssetArr = Object.keys(byAsset).map(function(k) {
        var b = byAsset[k];
        b.pct = b.plan > 0 ? Math.round((b.real / b.plan) * 1000) / 10 : null;
        return b;
    });
    return { planned: planned, doneOnWeek: doneOnWeek, logged: logged, pct: pct, byAsset: byAssetArr };
}

// Mantenimientos programados para la semana actual y aún no marcados.
function invMaintDueThisWeek() {
    var year = new Date().getFullYear();
    var curWeek = invWeekOfYear(localToday());
    var matrix = invMaintMatrix(year);
    var result = [];
    matrix.forEach(function(row) {
        var wk = row.weeks[curWeek - 1];
        if (wk && wk.planned && !wk.done) result.push({ act: row.act, asset: row.asset, week: curWeek });
    });
    return result;
}

// [3.46.0] El Plan Maestro se registra en la app desde 2026: de un año anterior no hay con qué
// saber si se hizo, así que no se reclama.
var INV_MTTO_SINCE = 2026;

// Actividades con semanas planeadas ya pasadas y sin registrar (una fila por actividad).
function invMaintOverdue() {
    var year = new Date().getFullYear();
    var matrix = invMaintMatrix(year);
    var result = [];
    matrix.forEach(function(row) {
        var overdueWeeks = row.weeks.filter(function(w) { return w.overdue; }).map(function(w) { return w.n; });
        if (overdueWeeks.length > 0) {
            result.push({ act: row.act, asset: row.asset, weeks: overdueWeeks, count: overdueWeeks.length, lastWeek: overdueWeeks[overdueWeeks.length - 1] });
        }
    });
    // [3.46.0] Lo que quedó sin hacer el año pasado sigue pendiente hasta que se registre: la
    // matriz es por año y el 1 de enero todo vencido desaparecía sin que nadie lo hiciera.
    var ya = {};
    result.forEach(function(r) { ya[r.act.id] = true; });
    if (year - 1 >= INV_MTTO_SINCE) invMaintMatrix(year - 1).forEach(function(row) {
        var act = row.act;
        if (ya[act.id] || (act.createdAt && Number(String(act.createdAt).slice(0, 4)) >= year)) return;
        var last = (invState.maintLog || []).reduce(function(m, l) { return l.activityId === act.id && l.date > m ? l.date : m; }, '');
        var weeks = row.weeks.filter(function(w) { return w.overdue && invMondayOfWeek(year - 1, w.n) > last; }).map(function(w) { return w.n; });
        if (weeks.length) result.push({ act: act, asset: row.asset, weeks: weeks, count: weeks.length, lastWeek: weeks[weeks.length - 1], year: year - 1 });
    });
    return result;
}

/** «semana 48» o «semana 48 de 2026» si viene del año pasado. PURA. */
function invMaintWeekText(o) { return 'semana ' + o.lastWeek + (o.year ? ' de ' + o.year : ''); }

// Actividades planeadas para la semana de un lunes dado (integración con Plan → Disponibilidad).
function invMaintPlannedForWeek(mondayISO) {
    var d = new Date(mondayISO + 'T00:00:00');
    var year = d.getFullYear();
    var week = invWeekOfYear(mondayISO);
    var matrix = invMaintMatrix(year);
    var result = [];
    matrix.forEach(function(row) {
        var wk = row.weeks[week - 1];
        if (wk && wk.planned) result.push({ act: row.act, asset: row.asset, week: week });
    });
    return result;
}

// Registrar un mantenimiento ejecutado — un toque desde HOY, Mantenimiento o el Plan Maestro.
function invMaintMarkDone(activityId, opts) {
    opts = opts || {};
    var act = (invState.maintActivities || []).find(function(a) { return a.id === activityId; });
    if (!act) { if (typeof showToast === 'function') showToast('Actividad no encontrada', 'error'); return null; }
    var by = opts.by || ((typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || 'Laboratorio');
    var entry = {
        id: invGenId(), date: opts.date || localToday(), assetId: act.assetId, activityId: activityId,
        by: by, hours: opts.hours || null, comments: opts.comments || '', createdAt: new Date().toISOString()
    };
    invState.maintLog.push(entry);
    invSave();
    if (typeof auditLog === 'function') auditLog('inv', 'mtto_ejecutado', { type: 'maintenance', id: activityId, label: act.desc }, by + (entry.comments ? ' — ' + entry.comments : ''));
    if (!opts.silent && typeof showToast === 'function') showToast('Mantenimiento registrado', 'success');
    return entry;
}

// Registrar una calibración — dos toques: fecha + certificado; calcula la próxima fecha sola.
function invCalRegister(eqId, opts) {
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'registrar calibraciones')) return false;
    opts = opts || {};
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq) { if (typeof showToast === 'function') showToast('Instrumento no encontrado', 'error'); return null; }
    var date = opts.date || localToday();
    var certNo = opts.certNo || '';
    var provider = opts.provider || eq.calLab || '';
    // v24.3: un solo escritor de calibraciones, compartido con la importación del F11.
    // El certificado se asigna tal cual (vacío incluido): dos toques = fecha + certificado.
    eq.calCertNo = certNo;
    _invApplyCalibration(eq, { date: date, certNo: certNo, provider: provider,
        by: (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || 'Laboratorio' });
    invSave();
    if (typeof auditLog === 'function') auditLog('inv', 'calibracion_registrada', { type: 'equipment', id: eqId, label: eq.name }, 'Cert: ' + (certNo || '-') + ' · próxima: ' + eq.nextCalDate);
    if (typeof fbPostCalibration === 'function') fbPostCalibration(eq.name);
    if (!opts.silent && typeof showToast === 'function') showToast('Calibración registrada', 'success');
    return eq;
}

// [3.6.0] Enviado a calibrar: quita la alerta de vencido mientras el instrumento está fuera.
// `eq.calOut = {at, by, expectedBack, provider, note}`. Lo limpia registrar la calibración
// (_invApplyCalibration) o "Regresó sin calibrar" (invCalBack).
function invCalSendOut(eqId, opts) {
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'enviar a calibrar')) return null;
    opts = opts || {};
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq) return null;
    var who = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || 'Laboratorio';
    var out = { at: opts.date || localToday(), by: who };
    if (opts.expectedBack) out.expectedBack = opts.expectedBack;
    if (opts.provider) out.provider = opts.provider;
    if (opts.note) out.note = opts.note;
    eq.calOut = out;
    eq.updatedAt = new Date().toISOString();
    invSave();
    if (typeof auditLog === 'function') auditLog('inv', 'enviado_a_calibrar', { type: 'equipment', id: eqId, label: eq.name },
        (out.provider ? out.provider + ' · ' : '') + (out.expectedBack ? 'regresa ' + out.expectedBack : 'sin fecha de regreso'));
    return eq;
}

/** Regresó sin registrar calibración (o se canceló el envío): vuelve a su semáforo normal. */
function invCalBack(eqId) {
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'marcar que regresó')) return null;
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq || !eq.calOut) return null;
    delete eq.calOut;
    eq.updatedAt = new Date().toISOString();
    invSave();
    if (typeof auditLog === 'function') auditLog('inv', 'regreso_sin_calibrar', { type: 'equipment', id: eqId, label: eq.name }, 'Sin registrar calibración');
    return eq;
}

function invShowCalOutModal(eqId) {
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:380px;margin:60px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;" aria-label="Cerrar">✕</button>' +
        '<h3 style="margin:0 0 4px;color:var(--text);">🚚 Enviar a calibrar</h3>' +
        '<div style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-lg);">' + escapeHtml(eq.name) + (eq.magnitude ? ' — ' + escapeHtml(eq.magnitude) : '') +
        '<br>Mientras esté fuera no aparece como vencido. Al regresar, toca ✅ Calibrado.</div>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label for="inv-calout-date" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Fecha de envío</label><input id="inv-calout-date" type="date" value="' + localToday() + '" max="' + localToday() + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label for="inv-calout-back" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Regreso esperado <small>(opcional)</small></label><input id="inv-calout-back" type="date" value="" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label for="inv-calout-prov" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Proveedor</label><input id="inv-calout-prov" value="' + escapeHtml(eq.calLab || '') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveCalOut(\x27' + eqId + '\x27)" style="flex:1;padding: var(--space-md);background:#1d4ed8;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Enviar</button>' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
}

function invSaveCalOut(eqId) {
    var date = document.getElementById('inv-calout-date').value;
    var back = document.getElementById('inv-calout-back').value;
    if (!date) return uiInvalid(document.getElementById('inv-calout-date'), 'Pon la fecha en que salió.');
    if (back && back < date) return uiInvalid(document.getElementById('inv-calout-back'), 'El regreso no puede ser antes del envío.');
    if (!invCalSendOut(eqId, { date: date, expectedBack: back, provider: document.getElementById('inv-calout-prov').value.trim() })) return;
    document.getElementById('invModal').style.display = 'none';
    showToast('Marcado como en calibración', 'success');
    invRender(); invUpdateBadges();
}

function invCalBackConfirm(eqId) {
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq) return;
    showConfirmDialog({ title: '↩ Regresó sin calibrar', type: 'warning', confirmText: 'Sí, regresó', cancelText: 'Cancelar',
        message: (eq.name || 'El instrumento') + ' vuelve a su estado normal (vencido si ya pasó su fecha). Si sí lo calibraron, mejor toca ✅ Calibrado.' })
        .then(function(ok) { if (ok && invCalBack(eqId)) { showToast('Regresó: vuelve a su estado normal', 'info'); invRender(); invUpdateBadges(); } });
}

// ══════════════════════════════════════════════════════════════════════
// [2.21.0] RONDA DE EQUIPOS — calibraciones y mantenimientos pendientes, uno por uno
// Mismo lenguaje que la ronda de gases (uiFlow). Cada tarjeta escribe con el
// escritor de siempre: invCalRegister (→ _invApplyCalibration) e invMaintMarkDone.
// ══════════════════════════════════════════════════════════════════════
var INV_EQ_ROUND_CAL_DAYS = 14;   // una calibración entra a la ronda si vence en ≤ 14 días

/**
 * Qué entra a la ronda y en qué orden. PURA (todo llega en `src`).
 * src: {equipment, statusOf(eq), overdue:[{act, asset, lastWeek}], dueThisWeek:[{act, asset}], calDays}
 * Orden: lo vencido primero (mantenimiento, luego calibración), después lo de esta semana
 * y al final las calibraciones por vencer, de la más próxima a la más lejana.
 */
function invEquipmentRoundPick(src) {
    src = src || {};
    var days = typeof src.calDays === 'number' ? src.calDays : INV_EQ_ROUND_CAL_DAYS;
    var statusOf = src.statusOf || function() { return { code: 'noaplica' }; };
    var out = [], seen = {};
    (src.overdue || []).forEach(function(o) {
        if (!o || !o.act || seen['m:' + o.act.id]) return;
        seen['m:' + o.act.id] = true;
        out.push({ kind: 'mtto', id: o.act.id, section: 'Vencido', overdue: true, act: o.act, asset: o.asset || null, week: o.lastWeek, year: o.year });
    });
    var cals = (src.equipment || []).filter(function(e) { return e && e.requiresCal !== 'No'; })
        .map(function(e) { return { eq: e, st: statusOf(e) || {} }; });
    cals.filter(function(c) { return c.st.code === 'vencido'; })
        .sort(function(a, b) { return (a.st.days || 0) - (b.st.days || 0); })
        .forEach(function(c) { out.push({ kind: 'cal', id: c.eq.id, section: 'Vencido', overdue: true, eq: c.eq, st: c.st }); });
    (src.dueThisWeek || []).forEach(function(d) {
        if (!d || !d.act || seen['m:' + d.act.id]) return;
        seen['m:' + d.act.id] = true;
        out.push({ kind: 'mtto', id: d.act.id, section: 'Esta semana', overdue: false, act: d.act, asset: d.asset || null, week: d.week });
    });
    cals.filter(function(c) { return c.st.code === 'porvencer' && typeof c.st.days === 'number' && c.st.days <= days; })
        .sort(function(a, b) { return a.st.days - b.st.days; })
        .forEach(function(c) { out.push({ kind: 'cal', id: c.eq.id, section: 'Por vencer', overdue: false, eq: c.eq, st: c.st }); });
    return out;
}

/** Los pendientes de la ronda con el estado vivo del inventario. */
function invEquipmentRoundItems() {
    return invEquipmentRoundPick({
        equipment: invState.equipment || [],
        statusOf: invCalStatus,
        overdue: typeof invMaintOverdue === 'function' ? invMaintOverdue() : [],
        dueThisWeek: typeof invMaintDueThisWeek === 'function' ? invMaintDueThisWeek() : []
    });
}

var _invEqRound = null;   // {cal:[nombres], mtto:[nombres]} — lo registrado en esta ronda

/** Botón de la ronda con cuántos pendientes hay (Equipos y Mtto). Sin pendientes, no estorba. */
function _invEqRoundButtonHTML() {
    var n = invEquipmentRoundItems().length;
    if (!n) return '';
    return '<button class="tp-btn tp-btn-primary" onclick="invStartEquipmentRound()" style="font-size: var(--fs-sm);" ' +
           'title="Calibraciones y mantenimientos pendientes, uno por uno">🧭 Hacer la ronda (' + n + ')</button>';
}

function invStartEquipmentRound() {
    var items = invEquipmentRoundItems();
    if (!items.length) {
        showToast('Equipos al día: no hay calibraciones ni mantenimientos pendientes.', 'success');
        return;
    }
    _invEqRound = { cal: [], mtto: [] };
    uiFlowOpen({
        id: 'eqRound',
        title: '🧭 Ronda de equipos',
        saveLabel: 'Registrar ▸',
        steps: items.map(_invEqRoundStep),
        onFinal: _invEqRoundFinalHTML,
        onClose: function() {
            _invEqRound = null;
            if (typeof invRender === 'function') invRender();
            if (typeof invUpdateBadges === 'function') invUpdateBadges();
        }
    });
}

function _invEqRoundStep(it) {
    var isCal = it.kind === 'cal';
    return {
        key: it.kind + ':' + it.id,
        section: it.section,
        title: isCal ? (it.eq.name || 'Instrumento') : (it.act.desc || 'Mantenimiento'),
        // La calibración pide 'inventory.manage' (invCalRegister): sin él, el botón lo dice.
        blocked: isCal ? function() {
            return (typeof authCan === 'function' && !authCan('inventory.manage'))
                ? 'Tu rol no permite registrar calibraciones. Toca "Después" para seguir.' : '';
        } : null,
        render: function(host) { isCal ? _invEqRoundCalCard(host, it) : _invEqRoundMttoCard(host, it); },
        save: function(host) { return isCal ? _invEqRoundCalSave(host, it) : _invEqRoundMttoSave(host, it); }
    };
}

function _invEqRoundDateField(id, label) {
    return '<label class="uf-field"><span>' + label + '</span>' +
           '<input type="date" id="' + id + '" value="' + localToday() + '" max="' + localToday() + '"></label>';
}

function _invEqRoundCalCard(host, it) {
    var eq = it.eq, st = invCalStatus(eq);
    var asset = (invState.assets || []).find(function(a) { return a.id === eq.assetId; });
    host.innerHTML =
        '<div class="uf-kicker"><span class="uf-badge ' + (st.code === 'vencido' ? 'is-bad' : 'is-warn') + '">' + escapeHtml(st.label) + '</span>' +
        (asset ? ' · ' + escapeHtml(asset.name) : '') + '</div>' +
        '<div class="uf-q">✅ ' + escapeHtml(eq.name || 'Instrumento') + (eq.magnitude ? ' <small class="u-muted">— ' + escapeHtml(eq.magnitude) + '</small>' : '') + '</div>' +
        '<div class="uf-note">' + (eq.kmmId ? 'KMM ' + escapeHtml(eq.kmmId) + ' · ' : '') +
        (eq.nextCalDate ? 'tocaba el ' + escapeHtml(eq.nextCalDate) : 'sin fecha') + '</div>' +
        _invEqRoundDateField('uf-cal-date', 'Fecha de la calibración') +
        '<label class="uf-field"><span>No. de certificado <small>(opcional)</small></span>' +
        '<input type="text" id="uf-cal-cert" autocomplete="off" placeholder="Ej.: T-2199-2026"></label>' +
        '<label class="uf-field"><span>Proveedor</span>' +
        '<input type="text" id="uf-cal-prov" autocomplete="off" value="' + escapeHtml(eq.calLab || '') + '"></label>';
}

function _invEqRoundCalSave(host, it) {
    var d = host.querySelector('#uf-cal-date');
    var date = d ? d.value : '';
    if (!date) return { ok: false, field: d, msg: 'Pon la fecha en que se calibró.' };
    if (date > localToday()) return { ok: false, field: d, msg: 'La fecha no puede ser futura.' };
    var cert = (host.querySelector('#uf-cal-cert') || {}).value || '';
    var prov = (host.querySelector('#uf-cal-prov') || {}).value || '';
    var eq = invCalRegister(it.id, { date: date, certNo: cert.trim(), provider: prov.trim(), silent: true });
    if (!eq) return { ok: false, msg: 'No se pudo registrar la calibración.' };
    if (_invEqRound) _invEqRound.cal.push(eq.name || it.id);
    return { ok: true };
}

function _invEqRoundMttoCard(host, it) {
    var act = it.act;
    host.innerHTML =
        '<div class="uf-kicker"><span class="uf-badge ' + (it.overdue ? 'is-bad' : 'is-warn') + '">' +
        (it.overdue ? 'Vencido desde la ' + escapeHtml(invMaintWeekText({ lastWeek: it.week || '?', year: it.year })) : 'Esta semana') + '</span>' +
        (act.responsible ? ' · ' + escapeHtml(act.responsible) : '') + '</div>' +
        '<div class="uf-q">🛠️ ' + (it.asset ? escapeHtml(it.asset.name) + ' — ' : '') + escapeHtml(act.desc || '') + '</div>' +
        _invEqRoundDateField('uf-mtto-date', 'Fecha en que se hizo') +
        '<label class="uf-field"><span>Horas <small>(opcional)</small></span>' +
        '<input type="number" id="uf-mtto-hours" inputmode="decimal" step="0.5" min="0" placeholder="Ej.: 1.5"></label>' +
        '<label class="uf-field"><span>Comentarios <small>(opcional)</small></span>' +
        '<input type="text" id="uf-mtto-comments" autocomplete="off" placeholder="Ej.: se cambió el filtro"></label>';
}

function _invEqRoundMttoSave(host, it) {
    var d = host.querySelector('#uf-mtto-date');
    var date = d ? d.value : '';
    if (!date) return { ok: false, field: d, msg: 'Pon la fecha en que se hizo.' };
    if (date > localToday()) return { ok: false, field: d, msg: 'La fecha no puede ser futura.' };
    var hours = parseFloat((host.querySelector('#uf-mtto-hours') || {}).value) || null;
    var comments = String((host.querySelector('#uf-mtto-comments') || {}).value || '').trim();
    var entry = invMaintMarkDone(it.id, { date: date, hours: hours, comments: comments, silent: true });
    if (!entry) return { ok: false, msg: 'No se pudo registrar el mantenimiento.' };
    if (_invEqRound) _invEqRound.mtto.push((it.asset ? it.asset.name + ': ' : '') + (it.act.desc || ''));
    return { ok: true };
}

/** El cierre dice cómo quedó el laboratorio, no solo cuántos toques hubo. */
function _invEqRoundFinalHTML(model) {
    var r = _invEqRound || { cal: [], mtto: [] };
    var sum = invCalSummary();
    var left = model.cards.filter(function(c) { return c.status !== 'hecho'; });
    var h = '<div class="uf-final-title">' + (left.length
        ? 'Quedan ' + left.length + ' para después'
        : '✅ Equipos al día') + '</div>';
    h += '<div class="uf-stats">' +
        '<div class="uf-stat"><b class="is-ok">' + r.cal.length + '</b><span>Calibraciones</span></div>' +
        '<div class="uf-stat"><b class="is-ok">' + r.mtto.length + '</b><span>Mantenimientos</span></div>' +
        '<div class="uf-stat"><b class="' + (sum.vencidos ? 'is-bad' : 'is-ok') + '">' + sum.pct + '%</b><span>Calibraciones vigentes</span></div>' +
        '</div>';
    if (r.cal.length || r.mtto.length) {
        h += '<div class="uf-list is-ok"><b>Registrado</b>' + r.cal.concat(r.mtto).map(function(x) {
            return '<div>' + escapeHtml(x) + '</div>';
        }).join('') + '</div>';
    }
    if (left.length) {
        h += '<div class="uf-list"><b>Para después</b>' + left.map(function(c) {
            return '<div>' + escapeHtml(c.title) + ' <span class="u-muted">· ' + escapeHtml(c.section) + '</span></div>';
        }).join('') + '</div>';
    }
    if (sum.vencidos) {
        h += '<div class="uf-list is-bad">Siguen ' + sum.vencidos + ' calibración(es) vencida(s) en el laboratorio.</div>';
    }
    return h;
}


var _invTabs = ['inv-dashboard','inv-gases','inv-equipment','inv-maint','inv-sheet','inv-readings','inv-predict','inv-fuel','inv-zonemap','inv-charts','inv-config','inv-report','inv-trace'];

// [v17.3] #invModal es reutilizado por ~20 funciones distintas (invShowAddGas,
// invAddEquipment, invShowZoneModal, invAddMaintActivity, escáner de código de barras...)
// que lo abren/cierran fijando `style.display` directo, sin pasar por una función común.
// En vez de tocar cada uno de esos cierres, se observa el propio contenedor: cuando se hace
// visible se activa a11yDialog (trampa de foco + Escape + devuelve el foco), y cuando se
// oculta — sin importar qué botón lo haya hecho — se libera el listener de teclado.
(function () {
    var modal = document.getElementById('invModal');
    if (!modal || typeof a11yDialog !== 'function') return;
    var closeFn = null;
    var guard = false;
    function isVisible() {
        var d = modal.style.display;
        return !!d && d !== 'none';
    }
    var mo = new MutationObserver(function () {
        if (guard) return;
        var visible = isVisible();
        if (visible && !closeFn) {
            closeFn = a11yDialog(modal, { onClose: function () {
                guard = true;
                modal.style.display = 'none';
                guard = false;
            }});
        } else if (!visible && closeFn) {
            var fn = closeFn; closeFn = null;
            guard = true;
            fn();
            guard = false;
        }
    });
    mo.observe(modal, { attributes: true, attributeFilter: ['style'] });
})();

function invSwitchTab(tabId) {
    invState.activeTab = tabId;
    localStorage.setItem('kia_inv_activeTab', tabId);
    document.querySelectorAll('#inv-tabs-bar .tp-tab').forEach(function(b){b.classList.remove('active');});
    // Resaltar el botón por su tabId (robusto en llamadas programáticas como dashGo,
    // donde el `event` global no corresponde al tab). event.target solo de respaldo.
    var targetBtn = document.querySelector('#inv-tabs-bar .tp-tab[onclick*="' + tabId + '"]');
    if (targetBtn) targetBtn.classList.add('active');
    else if (typeof event !== 'undefined' && event && event.target && event.target.classList && event.target.classList.contains('tp-tab')) event.target.classList.add('active');
    if (typeof a11yTablist === 'function') a11yTablist(document.getElementById('inv-tabs-bar'));
    if (typeof a11yTablistSync === 'function') {
        a11yTablistSync(document.getElementById('inv-tabs-bar'), targetBtn || document.querySelector('#inv-tabs-bar .tp-tab.active'));
    }
    // keepCache solo al saltar de pestana — todo lo demas repinta (issue #110).
    invRender({ keepCache: true });
}
function invRestoreTab() {
    var saved = localStorage.getItem('kia_inv_activeTab');
    if (saved) { invSwitchTab(saved); }
    else if (typeof invRender === 'function') { invRender(); } // sin tab guardado: render del tab por defecto (no dejar en blanco)
}

// Proactive alerts on module open (runs once per session)
var _invAlertShown = false;
function invCheckProactiveAlerts() {
    if (_invAlertShown) return;
    _invAlertShown = true;
    // [3.47.0] Las MISMAS alertas agrupadas de Datos → Alertas y solo si algo detiene pruebas. Antes
    // contaba por su lado, fila por fila ("41 alertas críticas"), y Alertas decía "1 detiene pruebas".
    if (typeof pnActiveAlertGroups !== 'function') return;
    var stop = pnAlertGroupsOfInventory(pnActiveAlertGroups()).filter(function(g) { return g.level === 'CRITICA'; });
    if (!stop.length) return;
    showToast('Detiene pruebas: ' + stop.map(function(g) { return g.title.charAt(0).toLowerCase() + g.title.slice(1); }).join(' · '), 'warning', 7000,
        function() { dashGo('panel', 'pn-alerts'); }, 'Ver');
}

function _invGetRenderer(tabId) {
    if (tabId === 'inv-dashboard') return invRenderDashboard;
    if (tabId === 'inv-gases') return invRenderGases;
    if (tabId === 'inv-equipment') return invRenderEquipment;
    if (tabId === 'inv-maint') return invRenderMaint;
    if (tabId === 'inv-sheet') return invRenderSheet;
    if (tabId === 'inv-readings') return invRenderReadings;
    if (tabId === 'inv-predict') return invRenderPredict;
    if (tabId === 'inv-fuel') return invRenderFuel;
    if (tabId === 'inv-zonemap') return invRenderZoneMap;
    if (tabId === 'inv-charts') return invRenderCharts;
    if (tabId === 'inv-config') return invRenderConfig;
    if (tabId === 'inv-report') return invRenderReport;
    if (tabId === 'inv-trace') return invRenderTrace;
    return null;
}

function invRender(opts) {
    if (!document.getElementById('inv-content')) return;
    if (!_tabCache['inv']) tabCacheInit('inv', _invTabs);
    invCheckProactiveAlerts();
    var tab = invState.activeTab;
    var renderer = _invGetRenderer(tab);
    if (renderer) tabCacheSwitch('inv', tab, renderer, opts);
    // v16.0: banners/tooltips de ayuda — tabCacheSwitch puede diferir el render real a un RAF
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
    if (typeof helpBtnSync === 'function') helpBtnSync();   // [3.47.0]
    // [v17.3] Mismo problema de RAF diferido: los <div onclick> de la pestaña activa
    // (mapa de zonas, tarjetas de equipo/mantenimiento) necesitan quedar alcanzables
    // por teclado sin importar qué pestaña se acabe de renderizar.
    if (typeof a11yClickables === 'function') {
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                var content = document.getElementById('inv-content');
                if (content) a11yClickables(content);
            });
        });
    }
}

function invUpdateBadges() {
    var b = document.getElementById('inv-count-badge');
    if (b) b.textContent = invState.gases.length + ' gases' + ((invState.fuelTanks||[]).length > 0 ? ', ' + invState.fuelTanks.length + ' tambos' : '');
}

function invGenId() { return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

// Generate unique barcode serial: KIA-YYYYMMDD-XXXX (deterministic from controlNo, or unique for new)
function invGenerateSerial(controlNo) {
    // Format: KIA-{date}-{seq} where seq is a 4-char alphanumeric from controlNo hash
    var hash = 0;
    var str = controlNo + 'kia-emlab';
    for (var i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    var hex = Math.abs(hash).toString(36).toUpperCase().slice(0, 4);
    while (hex.length < 4) hex = '0' + hex;
    // Check for collisions with existing serials
    var serial = 'KIA-' + controlNo.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() + '-' + hex;
    var existing = invState.gases.map(function(g) { return g.barcode; });
    if (existing.indexOf(serial) >= 0) {
        // Add random suffix to break collision
        serial += Math.random().toString(36).slice(2, 4).toUpperCase();
    }
    return serial;
}

function invAutoControlNo() {
    var today = localToday().replace(/-/g,'');
    var todayCount = invState.gases.filter(function(g){ return g.controlNo && g.controlNo.startsWith(today); }).length;
    return today + '-' + String(todayCount + 1).padStart(2,'0');
}

// v16.5: autollenado — primera posición libre (menor interacción al dar de alta un cilindro)
function _invNextFreeSlot() {
    for (var zi = 0; zi < invState.zones.length; zi++) {
        var z = invState.zones[zi];
        for (var i = 1; i <= z.slots; i++) {
            var code = z.id + (i < 10 ? '0' : '') + i;
            if (!invState.gases.some(function(g) { return g.zone === code; })) return code;
        }
    }
    return '';
}
// [3.10.0] Primer hueco libre recorriendo las zonas EN EL ORDEN dado (recepción).
function _invNextFreeSlotIn(zoneIds) {
    for (var k = 0; k < zoneIds.length; k++) {
        var z = invState.zones.find(function(x) { return x.id === zoneIds[k]; });
        if (!z) continue;
        for (var i = 1; i <= z.slots; i++) {
            var code = z.id + (i < 10 ? '0' : '') + i;
            if (!invState.gases.some(function(g) { return g.zone === code; })) return code;
        }
    }
    return '';
}
// v16.5: autollenado — trazabilidad/proveedor del último cilindro dado de alta
function _invLastGasTraceSupplier() {
    if (!invState.gases.length) return { traceability: 'EPA', supplier: '' };
    var last = invState.gases[invState.gases.length - 1];
    return { traceability: last.traceability || 'EPA', supplier: last.supplier || '' };
}

// Gas status helpers
function invGasExpiry(g) {
    if (!g.validUntil) return {status:'unknown',text:'Sin fecha',days:0,color:'#94a3b8'};
    var now = new Date(); var exp = new Date(g.validUntil);
    var days = Math.round((exp - now) / (1000*60*60*24));
    if (days < 0) return {status:'expired',text:'Vencido hace ' + Math.abs(days) + 'd',days:days,color:'#ef4444'};
    if (days < 30) return {status:'warning',text:'Vence en ' + days + 'd',days:days,color:'#f59e0b'};
    return {status:'ok',text:'Vigente ' + days + 'd',days:days,color:'#10b981'};
}

// [v21.1] LOS umbrales de nivel. Había CINCO criterios distintos para la misma
// pregunta ("¿este cilindro está bajo?"): 15/30 en invGasLevel, 25/50 en _invCylColor,
// <20 en el dashboard, <10 en las alertas proactivas y 200/500 psi absolutos en el
// Panel. Un cilindro podía verse verde en el mapa y rojo en las alertas a la vez.
var INV_LEVEL_CRITICAL_PCT = 15;   // rojo: hay que reponer ya
var INV_LEVEL_LOW_PCT      = 30;   // ámbar: pedir reposición

/**
 * LA definición del nivel de un cilindro. Todo consumidor (mapa, dashboard, alertas,
 * Panel, pronóstico) debe llamarla en vez de comparar PSI por su cuenta.
 *
 * El % es ABSOLUTO, contra la presión nominal del cilindro — antes era relativo a
 * `readings[0]`, así que un cilindro cuya PRIMERA lectura se tomó a media carga se
 * veía al 100% para siempre. La nominal sale de `initialPsi` si está declarada, y si
 * no del máximo histórico (el cilindro estuvo al menos así de lleno alguna vez).
 *
 * @returns {{pct, psi, nominal, status:'sinlecturas'|'critico'|'bajo'|'ok', text, color}}
 */
function invGasLevel(g) {
    if (!g || !g.readings || g.readings.length === 0) {
        return { pct: 100, psi: null, nominal: null, status: 'sinlecturas', text: 'Sin lecturas', color: 'var(--muted)', bg: 'var(--surface-alt)' };
    }
    var last = g.readings[g.readings.length - 1];
    var nominal = (typeof g.initialPsi === 'number' && g.initialPsi > 0) ? g.initialPsi : 0;
    if (!nominal) nominal = invGasPeak(g);
    if (!nominal) nominal = INV_PSI_NOMINAL_FALLBACK;

    var pct = Math.round((last.psi / nominal) * 100);
    if (pct > 100) pct = 100;
    if (pct < 0) pct = 0;

    var status = pct < INV_LEVEL_CRITICAL_PCT ? 'critico' : pct < INV_LEVEL_LOW_PCT ? 'bajo' : 'ok';
    // color = texto/relleno; bg = tinte de fondo. Son los tres roles del sistema de
    // diseño, no un color con alfa concatenado a mano.
    var color = status === 'critico' ? 'var(--danger-text)' : status === 'bajo' ? 'var(--warn-text)' : 'var(--ok-text)';
    var bg    = status === 'critico' ? 'var(--danger-bg)'   : status === 'bajo' ? 'var(--warn-bg)'   : 'var(--ok-bg)';
    return { pct: pct, psi: last.psi, nominal: nominal, status: status,
             text: last.psi + ' psi (' + pct + '%)', color: color, bg: bg };
}

/**
 * La presión más alta que ha tenido un cilindro. PURA. [3.52.0] `g.peak` = la más alta de lo que ya se
 * archivó; si después se corrige ESA lectura, la corregida vuelve a estar aquí y manda.
 */
function invGasPeak(g) {
    var p = g && g.peak, max = p && !(g.readings || []).some(function(r) { return r && !r.auto && invReadingKey(r) === p.key; }) ? p.psi : 0;
    ((g && g.readings) || []).forEach(function(r) { if (r && r.psi > max) max = r.psi; });
    return max;
}

/** ¿Está por debajo del umbral de reposición? Un solo criterio para toda la app. */
function invGasIsLow(g) {
    var s = invGasLevel(g).status;
    return s === 'critico' || s === 'bajo';
}

/**
 * [v23.2] Color del semáforo a partir de un % de nivel, para lo que NO es un
 * cilindro (los tanques de combustible: su % sale de capacidad/nivel, no de una
 * presión nominal, así que `invGasLevel` no aplica). Los UMBRALES sí son los
 * mismos y salen de las constantes — antes estaban escritos a mano como 15/30 en
 * dos sitios más, que es como se llegó a tener cinco criterios en conflicto.
 */
function _invLevelColor(pct) {
    if (pct < INV_LEVEL_CRITICAL_PCT) return '#ef4444';
    if (pct < INV_LEVEL_LOW_PCT) return '#f59e0b';
    return '#10b981';
}

/**
 * [v21.1] LA definición del ritmo de consumo de UN cilindro, calculada de sus lecturas.
 *
 * Los campos `weeklyPsi`/`dailyPsi`/`reposDays`/`limitPsi` venían en la semilla y **nunca
 * se recalculaban**: todo cilindro dado de alta en la app mostraba 0.0 en el reporte
 * mientras el modelo de consumo sí tenía los números buenos.
 *
 * Solo mira lecturas HUMANAS (`!r.auto`) — igual que invCalcConsumptionRates — y descarta
 * los tramos donde la presión sube (una recarga no es consumo negativo).
 *
 * @returns {{dailyPsi, weeklyPsi, daysToLow, lowPsi, n, span}} — ceros si no hay con qué.
 */
function invGasBurnRate(g) {
    var vacio = { dailyPsi: 0, weeklyPsi: 0, daysToLow: null, lowPsi: 0, n: 0, span: 0 };
    if (!g || !g.readings) return vacio;
    var rs = g.readings.filter(function(r) { return r && !r.auto && r.date && typeof r.psi === 'number'; })
                       .sort(invReadingCmp);
    if (rs.length < 2) return vacio;

    var caida = 0, dias = 0;
    for (var i = 1; i < rs.length; i++) {
        // [3.16.0] Mañana y tarde del mismo día también son un tramo (8 h).
        var d = invReadingDays(rs[i]) - invReadingDays(rs[i - 1]);
        if (!(d > 0)) continue;
        var drop = rs[i - 1].psi - rs[i].psi;
        if (drop < 0) continue;          // recarga: no es consumo
        caida += drop; dias += d;
    }
    if (!(dias > 0)) return vacio;

    var daily = caida / dias;
    var lvl = invGasLevel(g);
    var lowPsi = (lvl.nominal || INV_PSI_NOMINAL_FALLBACK) * (INV_LEVEL_LOW_PCT / 100);
    var actual = rs[rs.length - 1].psi;
    var daysToLow = daily > 0 ? Math.max(0, Math.round((actual - lowPsi) / daily)) : null;

    return { dailyPsi: daily, weeklyPsi: daily * 7, daysToLow: daysToLow,
             lowPsi: lowPsi, n: rs.length, span: dias };
}

// ══════════════════════════════════════════════════════════════════════
// [v24.3] Punto de reorden — el criterio con el que el laboratorio COMPRA
//
// El reporte semanal por correo decide "Comprar" con:
//     Límite inferior = consumo diario × tiempo de reposición × 1.3
// donde "consumo diario" es el SEMANAL entre 5 días hábiles (8.33/5 = 1.7) y el
// tiempo de reposición es lo que tarda el PROVEEDOR (44 días; 21 para N₂O 5 ppm y
// N₂). Verificado contra la tabla del correo: Metano 20 ppm 8.33/5×44×1.3 = 95.33,
// N₂ 175/5×21×1.3 = 955.5. La semilla de la app traía `reposDays`/`limitPsi` con esa
// fórmula, pero v21.1 los dejó de usar y el reporte pasó a poner "días hasta nivel
// bajo" en la columna de reposición y el 30% de la nominal en la de límite — por eso
// la app nunca coincidía con el correo.
//
// Son DOS preguntas y se quedan separadas:
//   · invGasIsLow   — ¿el cilindro está físicamente bajo? (% de la nominal)
//   · invGasReorder — ¿hay que pedirlo YA, dado lo que tarda en llegar?
// ══════════════════════════════════════════════════════════════════════
var INV_REORDER_SAFETY = 1.3;       // margen del laboratorio sobre el tiempo de entrega
var INV_LEAD_DAYS_DEFAULT = 44;     // días del proveedor cuando el cilindro no dice otra cosa
var INV_WORKDAYS_PER_WEEK = 5;      // el "consumo diario" del correo es por día hábil

/** Días de reposición del proveedor para un cilindro: el capturado, el de la semilla, o 44. */
function invGasLeadDays(g) {
    var d = parseFloat(g && g.leadDays);
    if (d > 0) return d;
    var r = parseFloat(g && g.reposDays);     // semilla (formato del correo)
    if (r > 0) return r;
    return INV_LEAD_DAYS_DEFAULT;
}

/**
 * [v24.3] LA definición del punto de reorden de UN cilindro. Se construye sobre
 * invGasBurnRate (ritmo) e invGasLevel (PSI actual) sin cambiarlos.
 * @returns {{psi, weeklyPsi, workDayPsi, leadDays, reorderPsi, needsPurchase, status:'sinlecturas'|'sinritmo'|'comprar'|'ok'}}
 *   Sin al menos dos lecturas humanas con caída no hay ritmo: 'sinritmo', NUNCA 'ok'.
 */
function invGasReorder(g) {
    var lvl = invGasLevel(g);
    var br = invGasBurnRate(g);
    var lead = invGasLeadDays(g);
    var weekly = br.weeklyPsi || 0;
    var workDay = weekly / INV_WORKDAYS_PER_WEEK;
    var reorderPsi = workDay * lead * INV_REORDER_SAFETY;
    var out = { psi: lvl.psi, weeklyPsi: weekly, workDayPsi: workDay, leadDays: lead,
                reorderPsi: reorderPsi, needsPurchase: false, status: 'ok' };
    if (lvl.psi === null || lvl.psi === undefined) { out.status = 'sinlecturas'; return out; }
    if (!(weekly > 0)) { out.status = 'sinritmo'; return out; }
    out.needsPurchase = lvl.psi <= reorderPsi;
    out.status = out.needsPurchase ? 'comprar' : 'ok';
    return out;
}

/** Nombre del consumible como lo escribe el correo ("METANO 20 PPM BALANCE AIRE").
 *  Si el cilindro ya se empató con una fila importada, se usa ESE texto. */
function invGasReportLabel(g) {
    if (!g) return '';
    if (g.importAlias) return g.importAlias;
    var parts = String(g.gasType || g.formula || 'Gas').split('/');
    var lbl = parts[0].trim().toUpperCase() + ' ' + String(g.concNominal || '').toUpperCase();
    if (parts[1]) lbl += ' BALANCE ' + parts[1].trim().toUpperCase();
    return lbl.replace(/\s+/g, ' ').trim();
}

// Lunes (ISO local) de la semana de una fecha 'YYYY-MM-DD'.
function _invMondayOf(iso) {
    var d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/**
 * [v24.3] Litros consumidos por semana de un tanque. PURA.
 * Solo lecturas humanas; una SUBIDA es una recarga y no cuenta como consumo (antes el
 * reporte restaba primera − última lectura aunque en medio se hubiera rellenado). La
 * caída entre dos lecturas se asigna a la semana de la lectura posterior.
 * @returns {{weeks:[{monday, liters}], avgWeekly:number, n:number}}  (las últimas `weeks` semanas con lectura)
 */
function invFuelWeeklyUsage(tank, weeks) {
    var max = weeks || 8;
    var rs = ((tank && tank.readings) || []).filter(function(r) { return r && !r.auto && r.date && typeof r.level === 'number'; })
        .sort(function(a, b) { return a.date.localeCompare(b.date); });
    var by = {};
    for (var i = 1; i < rs.length; i++) {
        var drop = rs[i - 1].level - rs[i].level;
        var wk = _invMondayOf(rs[i].date);
        if (!(wk in by)) by[wk] = 0;
        if (drop > 0) by[wk] += drop;
    }
    var keys = Object.keys(by).sort().slice(-max);
    var list = keys.map(function(k) { return { monday: k, liters: Math.round(by[k] * 10) / 10 }; });
    var total = list.reduce(function(s, w) { return s + w.liters; }, 0);
    return { weeks: list, avgWeekly: list.length ? total / list.length : 0, n: list.length };
}

/** Nivel de reorden de un tanque (L). Solo si está capturado — no se inventa. */
function invFuelReorder(t) {
    var lvl = parseFloat(t && t.currentLevel);
    var ro = parseFloat(t && t.reorderLevel);
    var has = ro > 0;
    return { level: isFinite(lvl) ? lvl : null, reorderLevel: has ? ro : null,
             needsPurchase: has && isFinite(lvl) && lvl <= ro };
}

/**
 * [v24.3] LA definición de los DATOS del reporte semanal de consumibles. Sin HTML: la
 * pantalla (invRenderReport) y el correo (invConsumablesEmailHTML) son dos maneras de
 * pintar lo mismo, así que no pueden contradecirse.
 */
function invConsumablesReportRows() {
    var gases = (invState.gases || []).filter(function(g) { return g && g.status !== 'Empty'; }).map(function(g) {
        var ro = invGasReorder(g);
        return { gas: g, label: invGasReportLabel(g), category: g.gasCategory || 'Referencia',
                 psi: ro.psi, weeklyPsi: ro.weeklyPsi, workDayPsi: ro.workDayPsi, leadDays: ro.leadDays,
                 reorderPsi: ro.reorderPsi, status: ro.status, spare: g.status === 'Spare' };
    });
    // [3.11.0] Combustible POR TIPO (invFuelTypeTotals): lo que hay de cada gasolina entre todos sus
    // tambos. Antes era un renglón por registro, y los registros eran totales (de ahí los "400 L").
    // Un tipo sin nada registrado solo sale si tiene nivel de pedido (0 L con pedido = comprar).
    var fuel = (typeof invFuelTypeTotals === 'function' ? invFuelTypeTotals(invState.fuelTypes, invState.fuelTanks) : [])
        .filter(function(r) { return r.drums || r.legacy || r.reorderLevel; })
        .map(function(r) {
            return { typeId: r.id, label: r.name, color: r.color, unit: 'L', capacity: r.capacity, level: r.liters,
                     used: Math.max(0, Math.round((r.capacity - r.liters) * 10) / 10), pct: r.pct,
                     reorderLevel: r.reorderLevel, needsPurchase: r.needsPurchase, usage: r.usage,
                     drums: r.drums, fromLegacy: r.fromLegacy, low: r.low };
        });
    var cal = (invState.equipment || []).map(function(e) { return { eq: e, st: invCalStatus(e) }; })
        .filter(function(x) { return x.st.code === 'vencido' || x.st.code === 'porvencer'; })
        .sort(function(a, b) { return (a.st.days || 0) - (b.st.days || 0); });
    return { gases: gases, fuel: fuel, calibration: cal };
}

// Daily reading status for the reception dashboard ("Hoy").
// Returns { inUseTotal, capturedToday, daysSinceLast } — null-safe even if
// the inventory module / localStorage has not been initialized yet.
function invReadingStatusToday() {
    var safe = { inUseTotal: 0, capturedToday: 0, daysSinceLast: null, shiftNow: 'am', capturedAm: 0, capturedPm: 0 };
    if (typeof invState === 'undefined' || !invState) return safe;
    var todayISO = localToday();
    // [3.45.0] Se cuentan los que se leen a diario (los conectados), no los del almacén: con
    // los guardados adentro la toma nunca llegaba a completa.
    var wall = typeof invWallZoneIds === 'function' ? invWallZoneIds() : [];
    var inUse = (invState.gases || []).filter(function(g) { return typeof invReadsDaily === 'function' ? invReadsDaily(g, wall) : g.status !== 'Empty'; });
    // v21: busca la lectura de HOY en toda la serie, no solo en la última. Con la
    // captura retrofechada (pasar la libreta de ayer) la última lectura puede ser de
    // otro día aunque la de hoy exista, y el contador de HOY se quedaba corto.
    // [3.16.0] Por turno: lo que cuenta HOY es el turno en curso (mañana o tarde).
    var shiftNow = invShiftNow();
    var hasShift = function(g, sh) { return !!invFindReadingOn(g, todayISO, sh); };
    var capturedAm = inUse.filter(function(g) { return hasShift(g, 'am'); }).length;
    var capturedPm = inUse.filter(function(g) { return hasShift(g, 'pm'); }).length;
    var capturedToday = shiftNow === 'pm' ? capturedPm : capturedAm;

    // Most recent reading date: prefer lastReadingDate, else scan readings.
    var lastDate = invState.lastReadingDate || null;
    if (!lastDate) {
        (invState.gases || []).forEach(function(g){
            (g.readings || []).forEach(function(r){ if (r.date && (!lastDate || r.date > lastDate)) lastDate = r.date; });
        });
        (invState.fuelTanks || []).forEach(function(t){
            (t.readings || []).forEach(function(r){ if (r.date && (!lastDate || r.date > lastDate)) lastDate = r.date; });
        });
    }
    var daysSinceLast = null;
    if (lastDate) {
        var diff = (new Date(todayISO) - new Date(lastDate)) / 86400000;
        daysSinceLast = Math.max(0, Math.round(diff));
    }
    return { inUseTotal: inUse.length, capturedToday: capturedToday, daysSinceLast: daysSinceLast,
             shiftNow: shiftNow, capturedAm: capturedAm, capturedPm: capturedPm };
}

// ══════════════════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════════════════
function invRenderDashboard(el) {
    var gases = invState.gases;
    var equip = invState.equipment;
    var expired = gases.filter(function(g){ return invGasExpiry(g).status === 'expired'; }).length;
    var warning = gases.filter(function(g){ return invGasExpiry(g).status === 'warning'; }).length;
    var lowLevel = gases.filter(invGasIsLow).length;   // v21.1: criterio único
    var eqExpired = equip.filter(function(e){ return invCalStatus(e).code === 'vencido'; }).length;   // [3.47.0] LA definición: el mismo número que Equipos y Alertas

    var html = '<div style="display:flex;justify-content:flex-end;margin-bottom: var(--space-sm);"><button class="tp-btn tp-btn-ghost" onclick="switchPlatform(\'panel\');if(typeof pnSwitchTab===\'function\')pnSwitchTab(\'pn-dashboard\');" style="font-size: var(--fs-sm);" title="Resumen cross-módulo del laboratorio">📊 Ver Resumen del Lab →</button></div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap: var(--space-sm);margin-bottom: var(--space-md);">';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">' + gases.length + '</div><div class="tp-metric-label">Cilindros</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">' + expired + '</div><div class="tp-metric-label">Vencidos</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">' + warning + '</div><div class="tp-metric-label">Por vencer</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--danger-text)">' + lowLevel + '</div><div class="tp-metric-label">Nivel bajo</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">' + equip.length + '</div><div class="tp-metric-label">Equipos</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:' + (eqExpired > 0 ? 'var(--tp-red)' : 'var(--tp-green)') + '">' + eqExpired + '</div><div class="tp-metric-label">Cal. vencida</div></div>';
    html += '</div>';

    // v15.9: Consumo proyectado (modelo aprendido) — ¿alcanza para las pruebas pendientes?
    var forecast = (typeof invForecastGasNeeds === 'function') ? invForecastGasNeeds() : [];
    if (forecast.length > 0) {
        html += '<div class="tp-card" style="border-left:3px solid ' + (forecast.some(function(f) { return f.severidad === 'critical'; }) ? 'var(--tp-red)' : 'var(--tp-amber)') + ';">';
        html += '<div class="tp-card-title"><span>⛽ Consumo proyectado — faltantes</span>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invSwitchTab(\'inv-predict\')" style="font-size: var(--fs-sm);">Ver predicción</button></div>';
        forecast.slice(0, 5).forEach(function(f) {
            var color = f.severidad === 'critical' ? 'var(--tp-red)' : 'var(--tp-amber)';
            html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);">';
            html += '<span style="font-size:13px;">' + (f.kind === 'fuel' ? '⛽' : '🧪') + '</span>';
            html += '<div style="flex:1;"><div style="font-weight:700;font-size: var(--fs-sm);">' + f.name + ' <span style="font-weight:400;color:var(--tp-dim);">(' + (f.scope === 'semana' ? 'esta semana' : 'plan completo') + ')</span></div>';
            html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">Requerido ~' + f.requerido + ' ' + f.unit + ' para ' + f.pruebasPend + ' pruebas · disponible ' + f.disponible + '</div></div>';
            html += '<div style="font-weight:800;font-size: var(--fs-sm);color:' + color + ';">−' + f.deficit + ' ' + f.unit + '</div>';
            html += '</div>';
        });
        html += '</div>';
    }

    // Top 3 cilindros a reponer (menor nivel)
    var refill = gases.filter(function(g){ return g.status !== 'Empty'; })
        .map(function(g){ return { g: g, lvl: invGasLevel(g) }; })
        .filter(function(x){ return x.lvl.pct >= 0; })
        .sort(function(a,b){ return a.lvl.pct - b.lvl.pct; })
        .slice(0, 3);
    if (refill.length > 0) {
        html += '<div class="tp-card"><div class="tp-card-title"><span>🔻 Top 3 a Reponer</span>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invSwitchTab(\'inv-readings\')" style="font-size: var(--fs-sm);">Capturar</button></div>';
        refill.forEach(function(x){
            html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);">';
            html += '<div style="flex:1;"><div style="font-weight:700;font-size: var(--fs-sm);">' + x.g.formula + ' #' + x.g.controlNo + '</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + (x.g.zone||'?') + ' · ' + x.lvl.text + '</div></div>';
            html += '<div style="min-width:70px;"><div class="u-bar"><span style="width:' + Math.max(2, x.lvl.pct) + '%;background:' + x.lvl.color + ';"></span></div></div>';
            html += '<div style="font-weight:800;font-size: var(--fs-sm);color:' + x.lvl.color + ';min-width:38px;text-align:right;">' + x.lvl.pct + '%</div>';
            html += '</div>';
        });
        html += '</div>';
    }

    // [3.47.0] Alertas: los mismos recuadros (y el mismo número) de Datos → Alertas, solo lo de Consumibles.
    if (typeof pnActiveAlertGroups === 'function') {
        var invGroups = pnAlertGroupsOfInventory(pnActiveAlertGroups());
        if (invGroups.length) {
            html += '<div class="inv-al-head"><b>Alertas de Consumibles</b> <span class="u-muted">' + pnAlertCountsText(pnAlertGroupCounts(invGroups)) + '</span></div>' + pnAlertGroupsHTML(invGroups);
        } else if (gases.length > 0) {
            html += '<div class="tp-card" style="border-left:3px solid var(--tp-green);text-align:center;padding: var(--space-xl);color:var(--ok-text);">Sin alertas: gases, equipos y mantenimiento en orden.</div>';
        }
    }

    // Anomaly detection banner
    html += invRenderAnomalyBanner();

    // Reorder alerts (projected depletion)
    html += invRenderReorderAlerts();

    // Zone map (simplified visual)
    html += '<div class="tp-card"><div class="tp-card-title"><span>Mapa de Zonas</span></div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap: var(--space-sm);">';
    invState.zones.forEach(function(z) {
        var zGases = gases.filter(function(g){ return g.zone && g.zone.startsWith(z.id); });
        var occupied = zGases.length;
        var hasAlert = zGases.some(function(g){ var e = invGasExpiry(g); return e.status==='expired'; });
        var borderClr = hasAlert ? 'var(--tp-red)' : occupied > 0 ? 'var(--tp-green)' : 'var(--tp-border)';
        html += '<div style="padding: var(--space-sm);border:2px solid ' + borderClr + ';border-radius: var(--radius-xl);background:var(--tp-card);cursor:pointer;" onclick="invShowZone(\'' + z.id + '\')">';
        html += '<div style="font-weight:800;font-size:13px;margin-bottom: var(--space-2xs);">' + z.id + '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + z.label + ' (' + z.type + ')</div>';
        html += '<div style="font-size: var(--fs-sm);font-weight:700;color:' + (occupied > 0 ? 'var(--tp-amber)' : 'var(--tp-dim)') + ';">' + occupied + '/' + z.slots + '</div>';
        // Mini dots
        html += '<div style="display:flex;flex-wrap:wrap;gap: var(--space-2xs);margin-top: var(--space-2xs);">';
        for (var s = 1; s <= z.slots; s++) {
            var slotGas = zGases.find(function(g){ return g.position === s; });
            var dotClr = '#334155';
            if (slotGas) { var ex = invGasExpiry(slotGas); dotClr = ex.color; }
            html += '<div style="width:8px;height:8px;border-radius:50%;background:' + dotClr + ';"></div>';
        }
        html += '</div></div>';
    });
    html += '</div></div>';

    if (gases.length === 0) {
        html += '<div class="tp-card" style="text-align:center;padding: var(--space-2xl);color:var(--tp-dim);">Sin cilindros registrados.<br><button class="tp-btn tp-btn-primary" onclick="invSwitchTab(\'inv-gases\')" style="margin-top: var(--space-md);">➕ Agregar Gas</button></div>';
    }

    el.innerHTML = html;
}

// ══════════════════════════════════════════════════
// GASES MANAGEMENT
// ══════════════════════════════════════════════════
function invRenderGases(el) {
    var gases = invState.gases;
    var filterZone = window._invGasFilterZone || 'ALL';
    var allZones = invState.zones.map(function(z){return z.id;});
    var filtered = filterZone === 'ALL' ? gases : gases.filter(function(g){ return g.zone && g.zone.startsWith(filterZone); });

    var _invGasCompact = getViewMode('inv-gases') === 'compact';
    var html = '<div class="tp-card"><div class="tp-card-title" data-help="inv-gases-help"><span>Gestión de Cilindros (' + gases.length + ')</span>';
    html += '<div style="display:flex;gap: var(--space-xs);align-items:center;">' + renderViewModeToggle('inv-gases', false);
    html += '<button class="tp-btn tp-btn-primary" onclick="invShowAddGas()" style="font-size: var(--fs-sm);">+ Nuevo Cilindro</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invExportGases()" style="font-size: var(--fs-sm);">Exportar</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invImportGases()" style="font-size: var(--fs-sm);">Importar</button></div></div>';
    html += '<input type="file" id="inv-import-file" accept=".json" style="display:none;" onchange="invHandleImport(event)">';

    // Filters
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-sm);flex-wrap:wrap;">';
    html += '<select class="tp-select" onchange="window._invGasFilterZone=this.value;_invDebouncedRender();" style="font-size: var(--fs-base);"><option value="ALL">Todas zonas</option>';
    allZones.forEach(function(z){ html += '<option value="' + z + '" ' + (z===filterZone?'selected':'') + '>' + z + '</option>'; });
    html += '</select></div>';

    if (filtered.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Sin cilindros' + (filterZone !== 'ALL' ? ' en zona ' + filterZone : '') + '</div>';
    } else {
        html += '<div class="inv-row-list-2col ' + (_invGasCompact ? 'list-compact' : '') + '" style="max-height:500px;overflow-y:auto;">';
        filtered.sort(function(a,b){ return (a.zone||'').localeCompare(b.zone||''); }).forEach(function(g) {
            var exp = invGasExpiry(g);
            var lvl = invGasLevel(g);
            html += '<div style="position:relative;display:flex;justify-content:space-between;align-items:center;padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);border-left:3px solid ' + exp.color + ';background:var(--tp-card);flex-wrap:wrap;gap: var(--space-xs);">';
            if (exp.status === 'expired') {
                html += '<div style="position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(239,68,68,0.08);pointer-events:none;border-radius: var(--radius-lg);"></div>';
                html += '<div style="position:absolute;top:2px;right:8px;font-size: var(--fs-xs);font-weight:900;color:var(--danger-text);transform:rotate(-12deg);opacity:0.6;">VENCIDO</div>';
            }
            html += '<div style="flex:1;min-width:180px;">';
            html += '<div style="font-weight:700;font-size: var(--fs-sm);">' + g.formula + ' <span style="color:var(--tp-dim);font-weight:400;">' + (g.concNominal||'') + '</span></div>';
            html += '<div class="compact-hide" style="font-size: var(--fs-xs);color:var(--tp-dim);">#' + g.controlNo + ' | Cil: ' + (g.cylinderNo||'?') + ' | ' + (g.zone||'?') + '</div>';
            html += '</div>';
            html += '<div style="display:flex;gap: var(--space-sm);align-items:center;">';
            html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:' + exp.color + '20;color:' + exp.color + ';border:1px solid ' + exp.color + '30;">' + exp.text + '</span>';
            html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius:var(--radius-md);background:' + lvl.bg + ';color:' + lvl.color + ';">' + lvl.text + '</span>';
            html += '<button class="tp-btn tp-btn-ghost" onclick="invEditGas(\'' + g.id + '\')" style="font-size: var(--fs-sm);" title="Editar" aria-label="Editar cilindro">\u270F</button>';
            if (g.readings && g.readings.length >= 2) html += '<button class="tp-btn tp-btn-ghost" onclick="invShowTrendChart(\'' + g.id + '\')" style="font-size: var(--fs-sm);" title="Tendencia" aria-label="Ver tendencia de consumo">&#x1F4C8;</button>';
            html += '<button class="tp-btn tp-btn-ghost" onclick="invShowBarcode(\'' + g.id + '\')" style="font-size: var(--fs-sm);" title="C\u00F3digo de barras" aria-label="Ver c\u00F3digo de barras">\u{1F4CB}</button>';
            html += '</div></div>';
        });
        html += '</div>';
    }
    html += '</div>';
    el.innerHTML = html;
}

// ══════════════════════════════════════════════════
// ADD/EDIT GAS MODAL
// ══════════════════════════════════════════════════
function invShowAddGas(editId) {
    var g = editId ? invState.gases.find(function(x){return x.id===editId;}) : null;
    var isEdit = !!g;
    var title = isEdit ? 'Modificar Cilindro' : 'Nuevo Cilindro';
    // [3.10.0] Recepción obligatoria: un cilindro NUEVO nace en el diablito o en un
    // buffer (decisión del laboratorio) y de ahí se acomoda en 🗺️ Cuarto.
    var recZones = (!isEdit && typeof invRoomReceptionZones === 'function') ? invRoomReceptionZones(invState.zones) : [];
    var nextFree = isEdit ? '' : (recZones.length ? _invNextFreeSlotIn(recZones) : _invNextFreeSlot());
    var lastTS = isEdit ? { traceability: g.traceability, supplier: g.supplier } : _invLastGasTraceSupplier();
    var inpStyle = 'width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);';
    var lblStyle = 'font-size: var(--fs-sm);color:var(--muted);font-weight:600;';

    var zoneList = recZones.length
        ? recZones.map(function(id) { return invState.zones.find(function(z) { return z.id === id; }); }).filter(Boolean)
        : invState.zones;
    var zoneOpts = zoneList.map(function(z) {
        var opts = '';
        for (var i = 1; i <= z.slots; i++) {
            var code = z.id + (i<10?'0':'') + i;
            var occupied = invState.gases.some(function(x){ return x.zone === code && (!isEdit || x.id !== g.id); });
            var selected = g ? g.zone === code : code === nextFree;
            opts += '<option value="' + code + '" ' + (selected?'selected':'') + ' ' + (occupied?'disabled':'') + '>' + code + (occupied?' (ocupado)':'') + '</option>';
        }
        return opts;
    }).join('');

    var gasTypeOpts = (invState.gasTypes || []).map(function(gt) {
        return '<option value="' + gt.name + '" ' + (g && g.gasType===gt.name?'selected':'') + '>' + gt.name + ' (' + gt.formula + ')</option>';
    }).join('');
    // [3.14.2] Un cilindro cuyo tipo no está en el catálogo ("Nitrogeno 5.5") conserva el suyo:
    // antes el selector caía en "Seleccionar…" y guardar dejaba tipo, fórmula y concentración vacíos.
    if (g && g.gasType && !(invState.gasTypes || []).some(function(t) { return t.name === g.gasType; })) {
        gasTypeOpts = '<option value="' + escapeHtml(g.gasType) + '" data-formula="' + escapeHtml(g.formula || '') + '" selected>' +
            escapeHtml(g.gasType) + (g.formula ? ' (' + escapeHtml(g.formula) + ')' : '') + ' · no está en el catálogo</option>' + gasTypeOpts;
    }

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:460px;margin:30px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;max-height:90vh;overflow-y:auto;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>' +
        '<h3 style="margin:0 0 12px;">' + title + '</h3>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="' + lblStyle + '">Tipo de Gas *</label><select id="inv-g-type" onchange="invUpdateConcOpts()" style="' + inpStyle + '"><option value="">Seleccionar\u2026</option>' + gasTypeOpts + '</select></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);">' +
        '<div><label style="' + lblStyle + '">Conc. Nominal</label><select id="inv-g-conc" style="' + inpStyle + '"></select></div>' +
        '<div><label for="inv-g-zone" style="' + lblStyle + '">' + (recZones.length ? 'Recepci\u00f3n *' : 'Zona + Posici\u00f3n *') + '</label><select id="inv-g-zone" style="' + inpStyle + '"><option value="">Seleccionar\u2026</option>' + zoneOpts + '</select></div>' +
        '</div>' +
        (recZones.length ? '<div style="font-size: var(--fs-sm);color:var(--muted);">Llega al diablito o a un buffer. Despu\u00e9s se acomoda en su lugar desde \ud83d\uddfa\ufe0f Cuarto.' +
            (nextFree ? '' : ' <b style="color:var(--danger-text);">No hay lugar libre en recepci\u00f3n: acomoda un cilindro primero.</b>') + '</div>' : '') +
        '<div><label style="' + lblStyle + '">Vigencia</label><input id="inv-g-valid" type="date" value="' + (g?g.validUntil:'') + '" style="' + inpStyle + '"></div>' +
        '</div>' +
        '<details style="margin-top: var(--space-md);"><summary style="font-size: var(--fs-sm);color:var(--muted);font-weight:700;cursor:pointer;padding:6px 0;">M\u00e1s detalles (control, estatus, lote, trazabilidad\u2026)</summary>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);margin-top: var(--space-sm);">' +
        '<div style="grid-column:1/-1;"><label style="' + lblStyle + '">No. Control <button onclick="document.getElementById(\x27inv-g-control\x27).value=invAutoControlNo()" style="font-size: var(--fs-sm);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-md);padding: var(--space-2xs) var(--space-sm);cursor:pointer;">Auto-ID</button></label><input id="inv-g-control" value="' + (g?g.controlNo:invAutoControlNo()) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Estatus</label><select id="inv-g-status" data-chips style="' + inpStyle + '">' + ['In use', 'Stock', 'Spare', 'Empty'].map(function(st) {
            // [v24] El valor guardado sigue en inglés (lo filtran ~20 sitios); se lee en español.
            // [3.10.0] Lo que llega a recepción está en almacén, no conectado.
            var on = g ? g.status === st : st === (recZones.length ? 'Stock' : 'In use');
            return '<option value="' + st + '"' + (on ? ' selected' : '') + '>' + uiLabel('gasStatus', st) + '</option>';
        }).join('') + '</select></div>' +
        '<div><label style="' + lblStyle + '">No. Cilindro</label><input id="inv-g-cylinder" value="' + (g?g.cylinderNo:'') + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Conc. Real</label><input id="inv-g-concreal" value="' + (g?g.concReal:'') + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Trazabilidad</label><select id="inv-g-trace" data-chips style="' + inpStyle + '"><option ' + (lastTS.traceability==='EPA'?'selected':'') + '>EPA</option><option ' + (lastTS.traceability==='CENAM'?'selected':'') + '>CENAM</option><option ' + (lastTS.traceability==='NIST'?'selected':'') + '>NIST</option></select></div>' +
        '<div><label style="' + lblStyle + '">Fecha recibido</label><input id="inv-g-regdate" type="date" value="' + (g?g.regDate:localToday()) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Presión nominal (psi)</label><input id="inv-g-initpsi" type="number" inputmode="numeric" min="0" value="' + (g && g.initialPsi ? g.initialPsi : '') + '" placeholder="' + INV_PSI_NOMINAL_FALLBACK + ' (lleno de fábrica)" style="' + inpStyle + '"></div>' +
        '<div><label for="inv-g-lead" style="' + lblStyle + '">Días de reposición</label><input id="inv-g-lead" type="number" inputmode="numeric" min="1" value="' + (g && g.leadDays ? g.leadDays : '') + '" placeholder="' + (g ? invGasLeadDays(g) : INV_LEAD_DAYS_DEFAULT) + ' (lo que tarda el proveedor)" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">No. Lote</label><input id="inv-g-lot" value="' + (g?g.lotNumber||'':'') + '" placeholder="Lote del proveedor" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Proveedor</label><input id="inv-g-supplier" value="' + (g ? (g.supplier||'') : (lastTS.supplier||'')) + '" placeholder="Nombre del proveedor" style="' + inpStyle + '"></div>' +
        '</div></details>' +
        // v22.3 — "Crear otro": dar de alta cilindros es lo más repetitivo del
        // laboratorio. Solo en el alta, no al editar.
        (isEdit || typeof uiCreateAnotherHTML !== 'function' ? '' :
            '<div style="margin-top:var(--space-md);">' + uiCreateAnotherHTML('gas', 'Dar de alta otro al guardar') + '</div>') +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveGas(\x27' + (editId||'') + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invConfirmDelete(\x27gas\x27,\x27' + editId + '\x27)">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';

    if (g) {
        invUpdateConcOpts();
        var _cs = document.getElementById('inv-g-conc');
        // [3.14.2] La concentración guardada se ofrece aunque el catálogo no la traiga.
        if (g.concNominal && !Array.prototype.some.call(_cs.options, function(o) { return o.value === g.concNominal; })) {
            var _o = document.createElement('option'); _o.value = g.concNominal; _o.textContent = g.concNominal;
            _cs.appendChild(_o);
        }
        _cs.value = g.concNominal || '';
    }
    else { invUpdateConcOpts(); }
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invEditGas(id) { invShowAddGas(id); }

function invUpdateConcOpts() {
    var sel = document.getElementById('inv-g-type');
    var concSel = document.getElementById('inv-g-conc');
    if (!sel || !concSel) return;
    var gt = invState.gasTypes.find(function(t){ return t.name === sel.value; });
    concSel.innerHTML = '<option value="">--</option>';
    if (gt) gt.concs.forEach(function(c){ concSel.innerHTML += '<option value="' + c + '">' + c + '</option>'; });
}

function invSaveGas(editId) {
    var controlNo = document.getElementById('inv-g-control').value.trim();
    var zone = document.getElementById('inv-g-zone').value;
    if (!controlNo) { showToast('No. Control es requerido', 'error'); return; }
    if (!editId && typeof invRoomReceptionZones === 'function') {
        var _rec = invRoomReceptionZones(invState.zones);
        var _zp = typeof invRoomParseCode === 'function' ? invRoomParseCode(zone, invState.zones.map(function(z) { return z.id; })) : null;
        if (_rec.length && (!_zp || _rec.indexOf(_zp.zone) < 0)) {
            return uiInvalid(document.getElementById('inv-g-zone'), _invNextFreeSlotIn(_rec)
                ? 'Elige su lugar en recepción (diablito o buffer).'
                : 'No hay lugar libre en el diablito ni en los buffers: acomoda o retira un cilindro primero.');
        }
    }

    var gasType = document.getElementById('inv-g-type').value;
    var gt = (invState.gasTypes || []).find(function(t){ return t.name === gasType; });
    var _prev = editId ? invState.gases.find(function(g){ return g.id === editId; }) : null;
    if (!gasType) return uiInvalid(document.getElementById('inv-g-type'), 'Elige el tipo de gas.');

    var obj = {
        controlNo: controlNo,
        cylinderNo: document.getElementById('inv-g-cylinder').value.trim(),
        gasType: gasType,
        formula: gt ? gt.formula : (_prev && _prev.gasType === gasType ? (_prev.formula || '') : ''),
        concNominal: document.getElementById('inv-g-conc').value,
        concReal: document.getElementById('inv-g-concreal').value.trim(),
        traceability: document.getElementById('inv-g-trace').value,
        validUntil: document.getElementById('inv-g-valid').value,
        zone: zone,
        position: invZonePosition(zone),
        status: document.getElementById('inv-g-status').value,
        regDate: document.getElementById('inv-g-regdate').value,
        barcode: invGenerateSerial(controlNo),
        lotNumber: document.getElementById('inv-g-lot').value.trim(),
        supplier: document.getElementById('inv-g-supplier').value.trim()
    };
    // v21.1: la presión nominal es la referencia del % de nivel. Es OPCIONAL: sin ella
    // invGasLevel cae al máximo histórico, que es lo que hacen todos los cilindros ya
    // capturados. Se guarda sólo si trae número, para no sembrar ceros.
    var _initPsi = parseFloat((document.getElementById('inv-g-initpsi') || {}).value);
    if (isFinite(_initPsi) && _initPsi > 0) obj.initialPsi = Math.round(_initPsi);
    // v24.3: tiempo de entrega del proveedor — entra al límite inferior (invGasReorder).
    // Opcional: vacío = el de la semilla o INV_LEAD_DAYS_DEFAULT.
    var _lead = parseFloat((document.getElementById('inv-g-lead') || {}).value);
    if (isFinite(_lead) && _lead > 0) obj.leadDays = Math.round(_lead);
    else if (document.getElementById('inv-g-lead')) obj.leadDays = null;   // vaciar = volver al default
    obj.updatedAt = new Date().toISOString();

    if (editId) {
        var idx = invState.gases.findIndex(function(g){ return g.id === editId; });
        if (idx >= 0) {
            var old = invState.gases[idx];
            // [3.14.2] Lo que el formulario no muestra (categoría, alias del reporte, ritmo,
            // recepción…) se conserva: antes editar reemplazaba el cilindro entero.
            obj = Object.assign({}, old, obj);
            if (!(isFinite(_initPsi) && _initPsi > 0)) delete obj.initialPsi;   // vaciar = quitarla
            obj.id = old.id;
            obj.readings = old.readings || [];
            obj.timeline = old.timeline || [];
            // Log status change
            if (old.status !== obj.status) {
                obj.timeline.push({date:new Date().toISOString(),action:'Cambio estatus: ' + old.status + ' → ' + obj.status});
            }
            if (old.zone !== obj.zone) {
                obj.timeline.push({date:new Date().toISOString(),action:'Reubicado: ' + (old.zone||'?') + ' → ' + obj.zone});
            }
            obj.timeline.push({date:new Date().toISOString(),action:'Modificado'});
            invState.gases[idx] = obj;
            auditLog('inv', 'gas_modified', {type:'gas', id:obj.id, label:obj.controlNo}, 'Formula: ' + obj.formula);
        }
    } else {
        obj.id = invGenId();
        obj.readings = [];
        obj.timeline = [{date:new Date().toISOString(),action:'Alta — Recibido'}];
        invState.gases.push(obj);
        auditLog('inv', 'gas_created', {type:'gas', id:obj.id, label:obj.controlNo}, 'Formula: ' + obj.formula);
    }

    // v22.3 — Leer ANTES de cerrar: el modal se destruye y con él la casilla.
    var _again = (!editId && typeof uiCreateAnotherChecked === 'function') ? uiCreateAnotherChecked('gas') : false;

    invSave(); invPreloadData(); invRender(); invUpdateBadges();
    document.getElementById('invModal').style.display = 'none';

    // Reabrir en limpio: los helpers de autollenado de v16.5 (_invNextFreeSlot,
    // _invLastGasTraceSupplier) ya proponen el siguiente hueco y el proveedor
    // anterior, así que la segunda alta arranca casi llena sola.
    if (_again && typeof invShowAddGas === 'function') {
        setTimeout(function() { try { invShowAddGas(); } catch (e) {} }, 140);
    }
}

function invDeleteGas(id) {
    var _delGas = invState.gases.find(function(g){ return g.id === id; });
    if (_delGas) auditLog('inv', 'gas_deleted', {type:'gas', id:id, label:_delGas.controlNo}, 'Formula: ' + _delGas.formula);
    invState.gases = invState.gases.filter(function(g){ return g.id !== id; });
    invSave(); invPreloadData(); invRender(); invUpdateBadges();
    document.getElementById('invModal').style.display = 'none';
}

function invShowBarcode(id) {
    var g = invState.gases.find(function(x){return x.id===id;});
    if (!g) return;

    // Ensure barcode serial exists (backfill for old cylinders)
    if (!g.barcode || g.barcode.startsWith('*')) {
        g.barcode = invGenerateSerial(g.controlNo);
        invSave();
    }

    var exp = invGasExpiry(g);
    var lvl = invGasLevel(g);
    var lastR = g.readings && g.readings.length > 0 ? g.readings[g.readings.length - 1] : null;

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';

    // ── Print-optimized layout: barcode label strip + data sheet ──
    var html = '<div id="inv-print-page" style="max-width:700px;margin:20px auto;background:#fff;border-radius: var(--radius-2xl);padding:0;color:var(--text);">';

    // === BARCODE LABEL STRIP (designed to be cut out) ===
    html += '<div id="inv-barcode-label" style="border:2px dashed #94a3b8;border-radius: var(--radius-xl);padding: var(--space-md) var(--space-xl);margin: var(--space-xl);page-break-after:auto;">';
    html += '<div style="display:flex;align-items:center;gap: var(--space-lg);">';
    // Left: barcode
    html += '<div id="inv-barcode-container" style="flex-shrink:0;"></div>';
    // Right: key info for the label
    html += '<div style="flex:1;border-left:1px solid var(--border);padding-left: var(--space-lg);">';
    html += '<div style="font-size:16px;font-weight:800;">' + g.formula + ' <span style="font-weight:400;color:var(--muted);">' + (g.concNominal || '') + '</span></div>';
    html += '<div style="font-size: var(--fs-sm);color:var(--text);margin-top: var(--space-2xs);">' + (g.gasType || '') + '</div>';
    html += '<table style="font-size: var(--fs-xs);margin-top: var(--space-sm);border-collapse:collapse;">';
    html += '<tr><td style="color:var(--muted);padding-right: var(--space-sm);">Control:</td><td style="font-weight:700;">' + g.controlNo + '</td></tr>';
    html += '<tr><td style="color:var(--muted);padding-right: var(--space-sm);">Cilindro:</td><td style="font-weight:700;">' + (g.cylinderNo || '—') + '</td></tr>';
    html += '<tr><td style="color:var(--muted);padding-right: var(--space-sm);">Zona:</td><td style="font-weight:700;">' + (g.zone || '—') + '</td></tr>';
    html += '<tr><td style="color:var(--muted);padding-right: var(--space-sm);">Vence:</td><td style="font-weight:700;color:' + (exp.days < 30 ? '#dc2626' : '#0f172a') + ';">' + (g.validUntil || '—') + '</td></tr>';
    html += '</table>';
    html += '</div></div>';
    html += '<div style="text-align:center;margin-top: var(--space-xs);font-size: var(--fs-xs);color:var(--muted);letter-spacing:1px;">✂ RECORTAR POR LINEA PUNTEADA ✂</div>';
    html += '</div>';

    // === FICHA DE RECEPCION DE CILINDRO ===
    html += '<div style="padding:0 24px 24px;">';

    // Header
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom: var(--space-md);border-bottom:2px solid #0f172a;padding-bottom: var(--space-sm);">';
    html += '<div>';
    html += '<div style="font-size:20px;font-weight:800;">KIA Emissions Lab</div>';
    html += '<div style="font-size: var(--fs-sm);color:var(--muted);">Ficha de Recepción de Cilindro de Gas</div>';
    html += '</div>';
    html += '<div style="text-align:right;font-size: var(--fs-sm);color:var(--muted);font-weight:600;">';
    html += '<div>Fecha recepcion: <strong style="color:var(--text);font-size:12px;">' + (g.regDate || localToday()) + '</strong></div>';
    html += '<div>Folio: ' + g.controlNo + '</div>';
    html += '</div></div>';

    // Identification table
    html += '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-xs);color:var(--text);">1. Identificacion del Cilindro</div>';
    html += '<table style="width:100%;border-collapse:collapse;margin-bottom: var(--space-md);border:1px solid var(--border);">';
    var idFields = [
        ['Formula / Gas', g.formula],
        ['Tipo de Gas', g.gasType || '—'],
        ['No. Control Interno', g.controlNo],
        ['No. Cilindro (proveedor)', g.cylinderNo || '—'],
        ['Conc. Nominal', g.concNominal || '—'],
        ['Conc. Real (certificado)', g.concReal || '—'],
        ['Trazabilidad / Lote', g.traceability || '—'],
        ['Serial Barcode', g.barcode],
        ['Zona Asignada', g.zone || '—'],
        ['Fecha de Vigencia', g.validUntil || '—']
    ];
    for (var i = 0; i < idFields.length; i += 2) {
        html += '<tr>';
        html += '<td style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);color:var(--muted);border:1px solid var(--border);width:22%;background:var(--surface-alt);">' + idFields[i][0] + '</td>';
        html += '<td style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);font-weight:600;border:1px solid var(--border);width:28%;">' + idFields[i][1] + '</td>';
        if (i + 1 < idFields.length) {
            html += '<td style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);color:var(--muted);border:1px solid var(--border);width:22%;background:var(--surface-alt);">' + idFields[i+1][0] + '</td>';
            html += '<td style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);font-weight:600;border:1px solid var(--border);width:28%;">' + idFields[i+1][1] + '</td>';
        } else {
            html += '<td colspan="2" style="border:1px solid var(--border);"></td>';
        }
        html += '</tr>';
    }
    html += '</table>';

    // Checklist de recepcion
    html += '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-xs);color:var(--text);">2. Checklist de Recepción</div>';
    html += '<table style="width:100%;border-collapse:collapse;margin-bottom: var(--space-md);border:1px solid var(--border);font-size: var(--fs-xs);">';
    html += '<thead><tr style="background:var(--surface-alt);"><th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);text-align:left;width:60%;">Verificación</th><th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);width:10%;">OK</th><th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);width:10%;">N/A</th><th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);text-align:left;">Observaciones</th></tr></thead><tbody>';
    var checks = [
        'Cilindro sin dano visible (golpes, corrosion, abolladuras)',
        'Valvula en buenas condiciones y cierra correctamente',
        'Etiqueta del proveedor legible y coincide con certificado',
        'Certificado de analisis recibido y archivado',
        'Concentracion real dentro de tolerancia vs nominal',
        'Fecha de vigencia vigente al momento de recepción',
        'Presión inicial registrada (ver sección 3)',
        'Regulador/adaptador compatible verificado',
        'Zona de almacenamiento asignada y etiquetada'
    ];
    checks.forEach(function(c) {
        html += '<tr><td style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);">' + c + '</td>';
        html += '<td style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);text-align:center;">&#9744;</td>';
        html += '<td style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);text-align:center;">&#9744;</td>';
        html += '<td style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);"></td></tr>';
    });
    html += '</tbody></table>';

    // Presion inicial
    html += '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-xs);color:var(--text);">3. Presión Inicial</div>';
    html += '<table style="width:100%;border-collapse:collapse;margin-bottom: var(--space-md);border:1px solid var(--border);font-size: var(--fs-xs);">';
    html += '<tr>';
    html += '<td style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);width:30%;background:var(--surface-alt);">Presión al recibir (psi):</td>';
    html += '<td style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);width:20%;font-size:14px;font-weight:700;min-height:24px;">&nbsp;</td>';
    html += '<td style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);width:25%;background:var(--surface-alt);">Fecha de lectura:</td>';
    html += '<td style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);width:25%;">' + (g.regDate || '') + '</td>';
    html += '</tr></table>';

    // Bitacora de lecturas (blank rows to fill by hand)
    html += '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-xs);color:var(--text);">4. Bitácora de Lecturas de Presión</div>';
    html += '<table style="width:100%;border-collapse:collapse;margin-bottom: var(--space-md);border:1px solid var(--border);font-size: var(--fs-xs);">';
    html += '<thead><tr style="background:var(--surface-alt);">';
    html += '<th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);width:18%;">Fecha</th>';
    html += '<th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);width:14%;">PSI</th>';
    html += '<th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);width:14%;">Temp. (&deg;C)</th>';
    html += '<th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);">Operador</th>';
    html += '<th style="padding: var(--space-2xs) var(--space-sm);border:1px solid var(--border);">Observaciones</th>';
    html += '</tr></thead><tbody>';
    for (var r = 0; r < 15; r++) {
        html += '<tr>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--border);height:18px;">&nbsp;</td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--border);">&nbsp;</td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--border);">&nbsp;</td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--border);">&nbsp;</td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--border);">&nbsp;</td>';
        html += '</tr>';
    }
    html += '</tbody></table>';

    // Firmas
    html += '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-sm);color:var(--text);">5. Firmas de Recepción</div>';
    html += '<div style="display:flex;gap: var(--space-xl);margin-bottom: var(--space-lg);">';
    html += '<div style="flex:1;border:1px solid var(--border);border-radius: var(--radius-lg);padding: var(--space-sm);text-align:center;">';
    html += '<div style="height:50px;"></div>';
    html += '<div style="border-top:1px solid #0f172a;padding-top: var(--space-xs);font-size: var(--fs-xs);color:var(--muted);">Recibio — Nombre y firma</div></div>';
    html += '<div style="flex:1;border:1px solid var(--border);border-radius: var(--radius-lg);padding: var(--space-sm);text-align:center;">';
    html += '<div style="height:50px;"></div>';
    html += '<div style="border-top:1px solid #0f172a;padding-top: var(--space-xs);font-size: var(--fs-xs);color:var(--muted);">Verifico — Nombre y firma</div></div>';
    html += '</div>';

    // Notas
    html += '<div style="border:1px solid var(--border);border-radius: var(--radius-lg);padding: var(--space-sm);min-height:40px;">';
    html += '<div style="font-size: var(--fs-xs);color:var(--muted);">Notas / Observaciones:</div>';
    html += '</div>';

    html += '</div>'; // end data sheet

    // === ACTION BUTTONS (hidden on print) ===
    html += '<div class="inv-no-print" style="display:flex;gap: var(--space-sm);justify-content:center;padding:0 24px 24px;">';
    html += '<button onclick="invPrintBarcodePage()" style="padding: var(--space-md) var(--space-xl);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Imprimir</button>';
    html += '<button onclick="invDownloadBarcode(\'' + g.id + '\')" style="padding: var(--space-md) var(--space-xl);background:#3b82f6;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Descargar Barcode</button>';
    html += '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md) var(--space-xl);background:var(--surface-alt);color:var(--text);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cerrar</button>';
    html += '</div>';

    html += '</div>'; // end inv-print-page
    modal.innerHTML = html;

    // Render real barcode using JsBarcode
    var container = document.getElementById('inv-barcode-container');
    if (typeof JsBarcode !== 'undefined') {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'inv-barcode-svg';
        container.appendChild(svg);
        try {
            JsBarcode(svg, g.barcode, {
                format: 'CODE128',
                width: 2,
                height: 50,
                displayValue: true,
                fontSize: 12,
                font: 'monospace',
                textMargin: 3,
                margin: 5,
                background: '#ffffff',
                lineColor: '#000000'
            });
        } catch(e) {
            container.innerHTML = '<div style="font-size:28px;font-family:monospace;letter-spacing:3px;">' + g.barcode + '</div>' +
                '<div style="font-size: var(--fs-xs);color:var(--danger-text);">Error: ' + e.message + '</div>';
        }
    } else {
        container.innerHTML = '<div style="font-size:28px;font-family:monospace;letter-spacing:3px;">' + g.barcode + '</div>' +
            '<div style="font-size: var(--fs-xs);color:var(--warn-text);">JsBarcode no cargado.</div>';
    }
}

function invPrintBarcodePage() {
    // Add print styles dynamically
    var styleId = 'inv-print-styles';
    if (!document.getElementById(styleId)) {
        var style = document.createElement('style');
        style.id = styleId;
        style.textContent = '@media print { body > *:not(#invModal) { display:none !important; } #invModal { position:static !important; background:#fff !important; overflow:visible !important; } .inv-no-print { display:none !important; } #inv-print-page { margin:0 !important; border-radius:0 !important; box-shadow:none !important; } #inv-barcode-label { border:2px dashed #999 !important; } }';
        document.head.appendChild(style);
    }
    window.print();
}

function invDownloadBarcode(id) {
    var g = invState.gases.find(function(x){return x.id===id;});
    if (!g) return;
    var svg = document.getElementById('inv-barcode-svg');
    if (!svg) { showToast('No se pudo generar imagen', 'error'); return; }

    // Convert SVG to canvas then download as PNG
    var svgData = new XMLSerializer().serializeToString(svg);
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var img = new Image();
    img.onload = function() {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        var link = document.createElement('a');
        link.download = 'barcode-' + g.controlNo + '.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
}


function invShowTimeline(id) {
    var g = invState.gases.find(function(x){return x.id===id;});
    if (!g) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    var tl = g.timeline || [];
    var exp = invGasExpiry(g);
    var lvl = invGasLevel(g);
    var html = '<div style="max-width:450px;margin:30px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);max-height:85vh;overflow-y:auto;position:relative;">';
    html += '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>';
    html += '<h3 style="margin:0 0 4px;color:var(--text);">' + g.formula + ' ' + (g.concNominal||'') + '</h3>';
    html += '<div style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-md);">Control: ' + g.controlNo + ' | Cilindro: ' + (g.cylinderNo||'?') + ' | Zona: ' + (g.zone||'?') + '</div>';
    // Status badges
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;">';
    var statusClr = g.status==='In use'?'#dcfce7;color:#16a34a':g.status==='Empty'?'#fef2f2;color:var(--danger-text)':'#fef9c3;color:#ca8a04';
    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-2xl);background:' + statusClr + ';">' + uiLabel('gasStatus', g.status) + '</span>';
    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-2xl);background:' + exp.color + '20;color:' + exp.color + ';">' + exp.text + '</span>';
    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius:var(--radius-full);background:' + lvl.bg + ';color:' + lvl.color + ';">' + lvl.text + '</span>';
    html += '</div>';
    // Info grid
    html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-xs);font-size: var(--fs-xs);margin-bottom: var(--space-md);color:var(--text);">';
    html += '<div><span style="color:var(--muted);">Recibido:</span> ' + (g.regDate||'?') + '</div>';
    html += '<div><span style="color:var(--muted);">Vigencia:</span> ' + (g.validUntil||'?') + '</div>';
    html += '<div><span style="color:var(--muted);">Trazabilidad:</span> ' + (g.traceability||'?') + '</div>';
    html += '<div><span style="color:var(--muted);">Conc. Real:</span> ' + (g.concReal||'?') + '</div>';
    html += '</div>';
    // Timeline
    html += '<div style="font-size: var(--fs-sm);font-weight:700;color:var(--text);margin-bottom: var(--space-sm);">Historial</div>';
    if (tl.length === 0) { html += '<div style="font-size: var(--fs-xs);color:var(--muted);">Sin historial.</div>'; }
    else {
        tl.slice().reverse().forEach(function(e) {
            var d = new Date(e.date);
            html += '<div style="display:flex;gap: var(--space-sm);padding:4px 0;border-bottom:1px solid var(--border);">';
            html += '<div style="font-size: var(--fs-xs);color:var(--muted);min-width:70px;">' + d.toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'2-digit'}) + '</div>';
            html += '<div style="font-size: var(--fs-xs);color:var(--text);">' + e.action + '</div>';
            html += '</div>';
        });
    }
    // Last 5 readings
    if (g.readings && g.readings.length > 0) {
        html += '<div style="font-size: var(--fs-sm);font-weight:700;color:var(--text);margin:10px 0 6px;">Últimas Lecturas</div>';
        g.readings.slice(-5).reverse().forEach(function(r) {
            html += '<div style="display:flex;justify-content:space-between;padding:2px 0;font-size: var(--fs-xs);color:var(--text);border-bottom:1px solid #f8fafc;">';
            html += '<span>' + r.date + '</span><span style="font-weight:700;">' + r.psi + ' psi</span>';
            html += '</div>';
        });
    }
    // Quick reading inline form
    html += '<div style="margin-top: var(--space-md);border-top:1px solid var(--border);padding-top: var(--space-md);">';
    html += '<button onclick="invMapQuickRead(\'' + g.id + '\')" id="inv-map-read-btn" style="width:100%;padding: var(--space-md);background:#8b5cf6;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;font-size:12px;">Registrar Lectura</button>';
    html += '<div id="inv-map-read-area" style="display:none;margin-top: var(--space-sm);">';
    html += '<div style="display:flex;gap: var(--space-sm);align-items:center;">';
    html += '<input id="inv-map-psi" type="number" inputmode="numeric" placeholder="psi" style="flex:1;padding: var(--space-md);font-size:16px;font-weight:700;text-align:center;border:2px solid #8b5cf6;border-radius: var(--radius-xl);background:var(--surface-alt);color:var(--text);">';
    html += '<input id="inv-map-date" type="date" value="' + localToday() + '" style="padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-xl);font-size: var(--fs-base);color:var(--text);">';
    html += '</div>';
    html += '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-sm);">';
    html += '<button onclick="document.getElementById(\'inv-map-read-area\').style.display=\'none\';document.getElementById(\'inv-map-read-btn\').style.display=\'block\';" style="flex:1;padding: var(--space-sm);background:var(--surface-alt);color:var(--text);border:none;border-radius: var(--radius-lg);cursor:pointer;font-size: var(--fs-sm);">Cancelar</button>';
    html += '<button onclick="invMapQuickReadSave(\'' + g.id + '\')" style="flex:2;padding: var(--space-sm);background:#8b5cf6;color:#fff;border:none;border-radius: var(--radius-lg);cursor:pointer;font-weight:700;font-size:12px;">Guardar</button>';
    html += '</div></div></div>';
    html += '</div>';
    modal.innerHTML = html;
}

function invMapQuickRead(gasId) {
    var area = document.getElementById('inv-map-read-area');
    var btn = document.getElementById('inv-map-read-btn');
    if (area) area.style.display = 'block';
    if (btn) btn.style.display = 'none';
    setTimeout(function() { var inp = document.getElementById('inv-map-psi'); if (inp) inp.focus(); }, 100);
}

function invMapQuickReadSave(gasId) {
    var inp = document.getElementById('inv-map-psi');
    var dateInp = document.getElementById('inv-map-date');
    if (!inp || !inp.value) { showToast('Ingresa la presión', 'error'); return; }

    var psi = parseFloat(inp.value);
    var date = dateInp ? dateInp.value : localToday();
    var gas = invState.gases.find(function(g) { return g.id === gasId; });
    if (!gas) { showToast('Cilindro no encontrado', 'error'); return; }

    // v21: validar/deduplicar/auditar/reentrenar vive en invAddReading. Aquí solo
    // queda la decisión de UI: preguntar antes de pisar la lectura de ese día.
    var shift = date === localToday() ? invShiftNow() : 'am';
    var existing = invFindReadingOn(gas, date, shift);
    function _doSaveMapRead() {
        var res = invAddReading(gasId, psi, { date: date, shift: shift, source: 'mapa' });
        if (!res.ok) { showToast(res.reason, 'error'); return; }
        invShowTimeline(gasId);
    }

    if (existing) {
        showConfirmDialog({ title: '⚠️ Lectura duplicada', message: 'Ya existe la lectura de la ' + invShiftLabel(shift).toLowerCase() + ' del ' + date + ' (' + existing.psi + ' psi). ¿Reemplazar?', type: 'warning', confirmText: 'Reemplazar', cancelText: 'Cancelar' }).then(function(ok) { if (ok) _doSaveMapRead(); });
    } else {
        _doSaveMapRead();
    }
}

function invShowZone(zoneId) {
    window._invGasFilterZone = zoneId;
    invState.activeTab = 'inv-gases';
    localStorage.setItem('kia_inv_activeTab', 'inv-gases');
    document.querySelectorAll('#inv-tabs-bar .tp-tab').forEach(function(b){b.classList.remove('active');});
    var btn = document.querySelector('#inv-tabs-bar .tp-tab[onclick*="inv-gases"]');
    if (btn) btn.classList.add('active');
    invRender();
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v21.0] EL MOTOR ÚNICO DE CAPTURA — invAddReading / invAddFuelReading
//
// Antes había CUATRO caminos de captura de gas (captura diaria, escaneo, mapa,
// ronda) y DOS de combustible, y ninguno compartía nada: reimplementaban validar →
// deduplicar → guardar → auditar, y discrepaban en los cuatro pasos. Tres políticas
// de deduplicación distintas, dos acciones de auditoría, y **solo uno de los cuatro
// reentrenaba el modelo de consumo** — así que capturar por el camino rápido dejaba
// la predicción desactualizada hasta la siguiente captura diaria.
//
// Estas dos funciones son LA definición de registrar una lectura. Todo camino nuevo
// las llama; nadie vuelve a empujar a `readings[]` directo.
//
// Patrón `opts.x || <default>` tomado de invMaintMarkDone: la llamada de un toque
// es `invAddReading(id, psi)` y la forma larga usa los mismos parámetros.
// ═══════════════════════════════════════════════════════════════════════════════

// Presión nominal de referencia cuando el cilindro no declara `initialPsi`.
var INV_PSI_NOMINAL_FALLBACK = 2200;

/**
 * Aviso de captura — ADVIERTE, NO BLOQUEA. Lo usa el guardado por lote, donde el
 * motor corre en silencio y los avisos se resumen al final en un solo mensaje.
 */
function invWarnReading(msg, title) {
    if (typeof showToast === 'function') showToast('⚠ ' + (title ? title + ' — ' : '') + msg, 'warning');
}

// ══════════════════════════════════════════════════════════════════════
// [3.16.0] Dos lecturas por día: mañana y tarde (inicio y fin de turno)
//
// La identidad de una lectura es FECHA + TURNO. Una lectura sin `shift` (todas las
// anteriores a 3.16.0) cuenta como de la mañana: así lo ya capturado no cambia de lugar
// y la tarde de ese día se puede agregar sin pisarla. La serie se guarda SIEMPRE en
// orden (fecha, turno): invGasLevel, las gráficas y el resto leen "la última" del final.
// ══════════════════════════════════════════════════════════════════════
var INV_SHIFTS = { am: { label: 'Mañana', short: 'Mañ.', hour: 9 }, pm: { label: 'Tarde', short: 'Tarde', hour: 17 } };
var INV_SHIFT_PM_FROM_HOUR = 13;    // desde la 1 p. m. una lectura nueva es de la tarde

/** Turno de una lectura ('am' | 'pm'). Sin turno = mañana. PURA. */
function invReadingShift(r) { return r && r.shift === 'pm' ? 'pm' : 'am'; }
/** Llave de identidad de una lectura humana: 'AAAA-MM-DD|am'. PURA. */
function invReadingKey(r) { return String((r && r.date) || '') + '|' + invReadingShift(r); }
/** Orden cronológico de dos lecturas (fecha, después turno). PURA. */
function invReadingCmp(a, b) { return invReadingKey(a).localeCompare(invReadingKey(b)); }
/** Momento aproximado de una lectura en días (para ritmos): mañana 9 h, tarde 17 h. PURA. */
function invReadingDays(r) {
    var t = Date.parse(String((r && r.date) || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(t)) return NaN;
    return t / 86400000 + INV_SHIFTS[invReadingShift(r)].hour / 24;
}
/** Turno que corresponde a una captura nueva hecha ahora. */
function invShiftNow(date) {
    var h = (date instanceof Date ? date : new Date()).getHours();
    return h >= INV_SHIFT_PM_FROM_HOUR ? 'pm' : 'am';
}
function invShiftLabel(sh) { return (INV_SHIFTS[sh] || INV_SHIFTS.am).label; }

/**
 * La lectura HUMANA de ese día, si existe.
 *
 * Un mismo día puede tener varias filas `auto:true` (una auto-deducción por prueba
 * corrida) además de la lectura del técnico. La medición real manda sobre las
 * estimaciones, así que este buscador ignora las automáticas: lo que se reemplaza
 * al recapturar es la lectura humana, y las estimaciones de ese día se retiran
 * (ver `_invDropAutoReadingsOn`) porque ya quedaron superadas por el manómetro.
 */
function invFindReadingOn(gas, date, shift) {
    if (!gas || !gas.readings) return null;
    // [3.16.0] Con turno: la de ESE turno. Sin turno: cualquiera del día (la más reciente).
    var del = gas.readings.filter(function(r) { return r && r.date === date && !r.auto; });
    if (shift) return del.find(function(r) { return invReadingShift(r) === shift; }) || null;
    return del.length ? del[del.length - 1] : null;
}

/** Retira las estimaciones automáticas de una fecha: ya hay medición real de ese día. */
function _invDropAutoReadingsOn(owner, date) {
    if (!owner || !owner.readings) return 0;
    var antes = owner.readings.length;
    owner.readings = owner.readings.filter(function(r) { return !(r && r.date === date && r.auto); });
    return antes - owner.readings.length;
}

/**
 * Banda de cordura — PURA (sin DOM), testeable en Node.
 *
 * AVISA, NUNCA BLOQUEA: misma semántica que GAS_PLAUSIBLE_BOUNDS en la liberación
 * (cop15.js). El técnico decide; el aviso queda en la auditoría. Es lo que evita
 * que un dedazo (12660 por 1266) se acepte en silencio y reaparezca días después
 * como una falsa alarma de "posible FUGA".
 *
 * Las dos direcciones del dedazo quedan cubiertas: un dígito de más SUBE la lectura
 * (regla 1) y un dígito de menos la DERRUMBA (regla 2).
 *
 * @returns {string|null} el motivo del aviso, o null si la lectura es plausible.
 */
function invReadingWarning(gas, psi, date, shift) {
    if (!gas || typeof psi !== 'number' || !isFinite(psi)) return null;
    var prev = null;
    // [3.16.0] La anterior es la de antes en (fecha, turno): la mañana cuenta para la tarde.
    var me = { date: date, shift: shift || 'am' };
    (gas.readings || []).forEach(function(r) {
        if (!r || !r.date || r.auto) return;
        if (invReadingCmp(r, me) < 0 && (!prev || invReadingCmp(r, prev) > 0)) prev = r;
    });

    // La nominal sale del MÁXIMO histórico, no de la primera lectura: si el cilindro
    // se estrenó a media carga, tomar esa primera lectura como tope haría que toda
    // recarga legítima se viera imposible. (Es el mismo defecto que invGasLevel tiene
    // hoy al medir el % contra readings[0] — aquí no se repite.)
    var nominal = (typeof gas.initialPsi === 'number' && gas.initialPsi > 0) ? gas.initialPsi : 0;
    if (!nominal) {
        nominal = invGasPeak(gas);
    }
    if (!nominal) nominal = INV_PSI_NOMINAL_FALLBACK;

    // Orden deliberado. Un valor MUY por encima de la nominal es un dedazo, no una
    // recarga, y merece decirlo así; una subida moderada sí puede ser una recarga real
    // (la app no tiene evento de recarga, así que se pregunta en vez de suponer).
    if (psi > nominal * 2) {
        return 'Muy por encima de la presión nominal (~' + Math.round(nominal) + ' psi): revisa si sobra un dígito.';
    }
    if (prev && prev.psi > 0) {
        if (psi > prev.psi * 1.02) {
            return 'Subió respecto a la lectura del ' + prev.date + ' (' + prev.psi + ' psi). ¿Se recargó o se cambió el cilindro?';
        }
        if (psi < prev.psi * 0.5) {
            return 'Cayó más de la mitad de golpe (' + prev.psi + ' → ' + psi + ' psi).';
        }
    }
    return null;
}

/**
 * LA definición de registrar una lectura de gas.
 *
 * Valida, deduplica por fecha (un cilindro tiene A LO MÁS una lectura por día),
 * atribuye operador, guarda, audita, REENTRENA EL MODELO y publica a la nube.
 *
 * @param {string} gasId
 * @param {number|string} psi
 * @param {object} [opts] {date, by, source, silent, skipSave, skipRender}
 * @returns {{ok:boolean, reason?:string, reading?:object, replaced?:object, warning?:string}}
 */
function invAddReading(gasId, psi, opts) {
    opts = opts || {};
    var gas = (invState.gases || []).find(function(g) { return g && g.id === gasId; });
    if (!gas) return { ok: false, reason: 'Cilindro no encontrado' };

    var val = (typeof psi === 'number') ? psi : parseFloat(psi);
    if (psi === '' || psi === null || psi === undefined || isNaN(val)) return { ok: false, reason: 'Presión inválida' };
    if (val < 0) return { ok: false, reason: 'La presión no puede ser negativa' };

    var date = opts.date || localToday();
    // [3.16.0] Turno: el que se eligió; si no, el de la hora (hoy) o la mañana (retrofechada).
    var shift = opts.shift === 'pm' || opts.shift === 'am' ? opts.shift : (date === localToday() ? invShiftNow() : 'am');
    var by = opts.by || ((typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('Laboratorio') : 'Laboratorio');
    var warning = invReadingWarning(gas, val, date, shift);

    if (!gas.readings) gas.readings = [];
    var existing = invFindReadingOn(gas, date, shift);
    _invDropAutoReadingsOn(gas, date);   // la medición real sustituye a las estimaciones del día
    var replaced = null;
    var reading;

    if (existing) {
        // Reemplaza en vez de duplicar. La captura diaria SÍ duplicaba (creaba un par
        // con caída 0 que el EWMA leía como consumo real); ahora ningún camino puede.
        replaced = { date: existing.date, psi: existing.psi, by: existing.by || '', shift: invReadingShift(existing) };
        existing.psi = val;
        existing.by = by;
        existing.shift = shift;
        existing.at = new Date().toISOString();   // [3.18.0] cuándo se capturó: decide entre equipos
        if (opts.source) existing.source = opts.source;
        reading = existing;
    } else {
        reading = { date: date, psi: val, by: by, at: new Date().toISOString() };
        reading.shift = shift;
        if (opts.source) reading.source = opts.source;
        gas.readings.push(reading);
        // El orden cronológico es un supuesto de invGasLevel, del EWMA y de las gráficas;
        // retrofechar (capturar de papel) insertaría fuera de orden sin esto.
        gas.readings.sort(invReadingCmp);
    }

    if (!invState.lastReadingDate || date > invState.lastReadingDate) invState.lastReadingDate = date;

    if (!opts.skipSave) {
        // El modelo se reentrena en TODOS los caminos, no solo en la captura diaria.
        if (typeof invUpdateConsumptionModel === 'function') invUpdateConsumptionModel();
        invSave();
    }

    if (typeof auditLog === 'function') {
        auditLog('inv', 'gas_reading', { type: 'gas', id: gas.id, label: gas.controlNo },
                 gas.formula + ': ' + val + ' psi (' + date + ' ' + invShiftLabel(shift).toLowerCase() + ') · ' + by +
                 (replaced ? ' · reemplaza ' + replaced.psi + ' psi' : '') +
                 (warning ? ' · ⚠ ' + warning : ''));
    }
    // fbPostGasReading espera el PSI; los tres llamadores viejos le pasaban la fecha,
    // así que el feed compartido decía "CH4-20: 2026-08-30 PSI".
    if (typeof fbPostGasReading === 'function') {
        try { fbPostGasReading(gas.formula + ' ' + gas.controlNo, val); } catch (e) {}
    }

    if (!opts.silent && typeof showToast === 'function') {
        showToast(gas.formula + ' #' + gas.controlNo + ': ' + val + ' psi · ' + invShiftLabel(shift).toLowerCase() + (replaced ? ' (reemplazada)' : '') +
                  (warning ? ' · ⚠ ' + warning : ''), warning ? 'warning' : 'success');
    }
    return { ok: true, reading: reading, replaced: replaced, warning: warning, gas: gas, shift: shift };
}

/** Banda de cordura del combustible. Pura, misma lógica y mismo criterio que el gas. */
function invFuelReadingWarning(tank, level, date) {
    if (!tank || typeof level !== 'number' || !isFinite(level)) return null;
    var prev = null;
    (tank.readings || []).forEach(function(r) {
        if (!r || !r.date || r.date === date) return;
        if (r.date < date && (!prev || r.date > prev.date)) prev = r;
    });
    var cap = parseFloat(tank.capacity);
    if (isFinite(cap) && cap > 0 && level > cap * 1.02) {
        return 'Excede la capacidad del tanque (' + cap + ' ' + (tank.unit || 'L') + ').';
    }
    if (prev && prev.level > 0) {
        if (level > prev.level * 1.02) {
            return 'Subió respecto a la lectura del ' + prev.date + ' (' + prev.level + '). ¿Se rellenó el tanque?';
        }
        if (level < prev.level * 0.5) {
            return 'Cayó más de la mitad de golpe (' + prev.level + ' → ' + level + ').';
        }
    }
    return null;
}

/**
 * LA definición de registrar una lectura de combustible. Gemela de invAddReading,
 * con las mismas garantías — incluida la de reentrenar el modelo, que la captura
 * desde la pestaña ⛽ Combustible NO hacía.
 */
function invAddFuelReading(tankId, level, opts) {
    opts = opts || {};
    var tank = (invState.fuelTanks || []).find(function(t) { return t && t.id === tankId; });
    if (!tank) return { ok: false, reason: 'Tanque no encontrado' };

    var val = (typeof level === 'number') ? level : parseFloat(level);
    if (level === '' || level === null || level === undefined || isNaN(val)) return { ok: false, reason: 'Nivel inválido' };
    if (val < 0) return { ok: false, reason: 'El nivel no puede ser negativo' };

    var date = opts.date || localToday();
    var by = opts.by || ((typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('Laboratorio') : 'Laboratorio');
    var warning = invFuelReadingWarning(tank, val, date);

    if (!tank.readings) tank.readings = [];
    var existing = tank.readings.find(function(r) { return r && r.date === date && !r.auto; }) || null;
    _invDropAutoReadingsOn(tank, date);
    var replaced = null;
    var reading;

    if (existing) {
        replaced = { date: existing.date, level: existing.level, by: existing.by || '' };
        existing.level = val;
        existing.by = by;
        existing.at = new Date().toISOString();   // [3.18.0] cuándo se capturó: decide entre equipos
        if (opts.source) existing.source = opts.source;
        reading = existing;
    } else {
        reading = { date: date, level: val, by: by, at: new Date().toISOString() };
        if (opts.source) reading.source = opts.source;
        tank.readings.push(reading);
        tank.readings.sort(function(a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
    }

    // El nivel autoritativo y la serie no pueden divergir: se escriben juntos, siempre.
    tank.currentLevel = val;
    if (!invState.lastReadingDate || date > invState.lastReadingDate) invState.lastReadingDate = date;

    if (!opts.skipSave) {
        if (typeof invUpdateConsumptionModel === 'function') invUpdateConsumptionModel();
        invSave();
    }

    if (typeof auditLog === 'function') {
        auditLog('inv', 'fuel_reading', { type: 'fuel', id: tank.id, label: (tank.name || tank.id) },
                 val + ' ' + (tank.unit || 'L') + ' (' + date + ') · ' + by +
                 (replaced ? ' · reemplaza ' + replaced.level : '') +
                 (warning ? ' · ⚠ ' + warning : ''));
    }
    if (!opts.silent && typeof showToast === 'function') {
        showToast((tank.name || 'Combustible') + ': ' + val + ' ' + (tank.unit || 'L') + (replaced ? ' (reemplazada)' : '') +
                  (warning ? ' · ⚠ ' + warning : ''), warning ? 'warning' : 'success');
    }
    return { ok: true, reading: reading, replaced: replaced, warning: warning, tank: tank };
}

// ══════════════════════════════════════════════════
// READINGS (Daily pressure readings)
// ══════════════════════════════════════════════════
function invRenderReadings(el) {
    var gases = invState.gases.filter(function(g){ return g.status !== 'Empty'; });
    var html = invRenderAnomalyBanner();
    html += '<div class="tp-card"><div class="tp-card-title" data-help="inv-readings-help"><span>Captura Diaria — Gases (psi)</span>';
    html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    html += '<button class="tp-btn tp-btn-primary" onclick="invStartReadingRound()" style="font-size: var(--fs-sm);">🔄 Hacer la ronda</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invStartReadingRound({scope:\'almacen\',fresh:true})" style="font-size: var(--fs-sm);" title="Los cilindros guardados y los tambos cerrados, uno por uno">📦 Leer el almacén</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invScanBarcode()" style="font-size: var(--fs-sm);">📷 Escanear</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invConsImportOpen()" style="font-size: var(--fs-sm);" title="Cargar el reporte semanal (Excel, tabla copiada del correo o imagen)">📥 Importar reporte</button>';
    html += '</div></div>';
    // v21: los dos modos reales del laboratorio, dichos con todas sus letras — la
    // ronda para el recorrido con el celular, esta retícula para pasar la libreta.
    html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-bottom: var(--space-md);line-height:1.5;">' +
            '<strong data-help="inv-ronda">¿Vas al cuarto de gases?</strong> Usa <strong>🔄 Hacer la ronda</strong>: el mapa te enseña cuál toca y lo tecleas ahí mismo. Pide solo los conectados; lo guardado va aparte, en 📦. ' +
            '<strong>¿Lo anotaste en papel?</strong> Tecléalo en <strong>📋 Hoja de la semana</strong>, que tiene los mismos renglones. Aquí abajo se captura por lote cualquier fecha, también lo del almacén y el combustible.</div>';
    // La fecha del lote: capturar de papel casi siempre ocurre después del recorrido.
    html += '<div class="u-flex-between" style="flex-wrap:wrap;gap: var(--space-sm);margin-bottom: var(--space-md);padding: var(--space-sm) var(--space-md);background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-lg);">' +
            '<label for="inv-capture-date" style="font-size: var(--fs-sm);font-weight:700;color:var(--text);">📅 Fecha de estas lecturas</label>' +
            '<input type="date" id="inv-capture-date" value="' + localToday() + '" max="' + localToday() + '" ' +
            'class="tp-input" style="width:auto;min-height:var(--target-min);font-size: var(--fs-base);">' +
            // [3.16.0] Dos lecturas por día: la de la mañana y la de la tarde.
            '<label for="inv-capture-shift" style="font-size: var(--fs-sm);font-weight:700;color:var(--text);">Turno</label>' +
            '<select id="inv-capture-shift" data-chips data-help="inv-capture-shift" class="tp-input" style="width:auto;">' +
            ['am', 'pm'].map(function(sh) { return '<option value="' + sh + '"' + (sh === invShiftNow() ? ' selected' : '') + '>' + invShiftLabel(sh) + '</option>'; }).join('') +
            '</select>' +
            '</div>';

    if (invState.gases.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Aún no hay cilindros registrados. <button class="tp-btn tp-btn-primary" onclick="invSwitchTab(\'inv-gases\')" style="font-size: var(--fs-sm);margin-left: var(--space-sm);">🔴 Dar de alta un cilindro →</button></div>';
    } else if (gases.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Todos los cilindros están marcados como vacíos.</div>';
    } else {
        // [v24] Primero los que están EN USO (los que se leen a diario); los de almacén y
        // reserva van plegados abajo. Antes salían todos revueltos en una caja de 500 px
        // con scroll propio — un scroll dentro de otro en el teléfono.
        var enUso = gases.filter(function(g) { return !g.status || g.status === 'In use'; });
        var reserva = gases.filter(function(g) { return g.status && g.status !== 'In use'; });
        var _row = function(g) {
            var r = '';
            var lastR = g.readings.length > 0 ? g.readings[g.readings.length-1] : null;
            var lvl = invGasLevel(g);
            r += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-sm) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);flex-wrap:wrap;">';
            r += '<div style="min-width:100px;"><div style="font-weight:700;font-size: var(--fs-sm);">' + g.formula + ' ' + (g.concNominal||'') + '</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">#' + g.controlNo + ' · ' + (g.zone||'?') + (g.status && g.status !== 'In use' ? ' · ' + uiLabel('gasStatus', g.status) : '') + '</div></div>';
            r += '<div style="flex:1;min-width:180px;display:flex;gap: var(--space-2xs);flex-wrap:wrap;">';
            var last5 = (g.readings||[]).slice(-5);
            if (last5.length > 0) {
                // Restos del tema oscuro: `color:#fff` sobre fondo claro = el número de la
                // última lectura era INVISIBLE.
                last5.forEach(function(x){ r += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:var(--surface-alt);border:1px solid var(--tp-border);color:var(--tp-dim);">' + x.date.slice(5) + (x.auto ? '' : ' ' + INV_SHIFTS[invReadingShift(x)].short) + ': <strong style="color:var(--text);">' + x.psi + '</strong></span>'; });
            } else { r += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">Sin lecturas</span>'; }
            r += '</div>';
            r += '<input type="number" inputmode="numeric" enterkeyhint="next" onkeydown="invCaptureNext(event)" id="inv-rd-' + g.id + '" placeholder="psi" aria-label="Presión de ' + escapeHtml(g.controlNo || g.id) + '" class="tp-input" style="width:7.5rem;text-align:center;font-weight:700;font-size: var(--fs-base);">';
            r += '</div>';
            return r;
        };
        html += enUso.length ? enUso.map(_row).join('') : '<div style="color:var(--tp-dim);padding: var(--space-sm);">Ningún cilindro marcado en uso.</div>';
        if (reserva.length) {
            html += '<details style="margin-top: var(--space-sm);"><summary style="cursor:pointer;font-weight:700;padding: var(--space-sm) 0;">En almacén o reserva (' + reserva.length + ')</summary>' +
                    reserva.map(_row).join('') + '</details>';
        }
    }
    html += '</div>';

    // ── Fuel tanks capture (unified daily capture) ──
    var tanks = invState.fuelTanks || [];
    html += '<div class="tp-card"><div class="tp-card-title" data-help="inv-readings-fuel-help"><span>⛽ Captura Diaria — Combustible</span></div>';
    if (tanks.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-lg);color:var(--tp-dim);">Sin tanques configurados.</div>';
    } else {
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Registra el nivel actual de cada tanque.</div>';
        tanks.forEach(function(t) {
            var lastR = (t.readings && t.readings.length) ? t.readings[t.readings.length-1] : null;
            html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-sm) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);flex-wrap:wrap;">';
            html += '<div style="min-width:120px;"><div style="font-weight:700;font-size: var(--fs-xs);">' + (t.name||'Tanque') + '</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">Actual: ' + (t.currentLevel!=null?t.currentLevel:'?') + ' ' + (t.unit||'L') + (lastR?(' | '+lastR.date.slice(5)):'') + '</div></div>';
            html += '<input type="number" inputmode="decimal" enterkeyhint="next" onkeydown="invCaptureNext(event)" id="inv-fuel-rd-' + t.id + '" placeholder="' + (t.unit||'L') + '" aria-label="Nivel de ' + escapeHtml(t.name || t.id) + '" class="tp-input" style="width:7.5rem;text-align:center;font-weight:700;font-size: var(--fs-base);">';
            html += '</div>';
        });
    }
    html += '</div>';
    // [v24] Un solo "Guardar", pegado abajo mientras se captura (antes estaba arriba, lejos
    // de los campos, y había que subir para encontrarlo después de la última lectura).
    if (invState.gases.length || tanks.length) {
        html += '<div class="inv-capture-savebar"><button class="tp-btn tp-btn-primary" onclick="invSaveDailyCapture()">💾 Guardar lo capturado</button></div>';
    }

    // Recent readings history
    html += '<div class="tp-card"><div class="tp-card-title"><span>Últimas lecturas</span></div>';
    var allReadings = [];
    invState.gases.forEach(function(g) {
        (g.readings||[]).forEach(function(r) { allReadings.push({gas:g.formula+' '+g.controlNo, date:r.date, shift:invReadingShift(r), auto:!!r.auto, psi:r.psi, zone:g.zone}); });
    });
    allReadings.sort(function(a,b){ return invReadingCmp(b, a); });
    if (allReadings.length > 0) {
        html += '<div style="max-height:200px;overflow-y:auto;"><table class="tp-table" style="width:100%;"><thead><tr><th>Fecha</th><th>Turno</th><th>Gas</th><th>Zona</th><th>psi</th></tr></thead><tbody>';
        allReadings.slice(0,30).forEach(function(r) {
            html += '<tr><td style="font-size: var(--fs-xs);">' + r.date + '</td><td style="font-size: var(--fs-xs);">' + (r.auto ? 'auto' : invShiftLabel(r.shift)) + '</td><td style="font-size: var(--fs-sm);">' + r.gas + '</td><td style="font-size: var(--fs-sm);">' + (r.zone||'') + '</td><td style="font-weight:700;">' + r.psi + '</td></tr>';
        });
        html += '</tbody></table></div>';
    } else { html += '<div style="text-align:center;padding: var(--space-lg);color:var(--tp-dim);">Sin lecturas registradas.</div>'; }
    html += '</div>';
    el.innerHTML = html;
}

/** [3.45.0] Pasar la libreta sin soltar el teclado: Enter lleva al siguiente renglón (el último, a Guardar). */
function invCaptureNext(e) {
    if (!e || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    var all = Array.prototype.filter.call(document.querySelectorAll('input[id^="inv-rd-"], input[id^="inv-fuel-rd-"]'), function(x) { return x.offsetParent !== null; });
    var nx = all[all.indexOf(e.target) + 1] || document.querySelector('.inv-capture-savebar button');
    if (nx) { nx.focus(); if (nx.scrollIntoView) nx.scrollIntoView({ block: 'center' }); }
}

// Unified daily capture: saves gas PSI + fuel levels in a single action.
function invSaveDailyCapture() {
    // v21: la fecha del LOTE es editable — quien captura de una libreta suele hacerlo
    // al día siguiente, y antes esto clavaba localToday() sin manera de retrofechar.
    var dEl = document.getElementById('inv-capture-date');
    var date = (dEl && dEl.value) ? dEl.value : localToday();
    var sEl = document.getElementById('inv-capture-shift');
    var shift = (sEl && (sEl.value === 'pm' || sEl.value === 'am')) ? sEl.value : invShiftNow();
    var count = 0, fuelCount = 0, avisos = [];

    (invState.gases || []).filter(function(g){ return g.status !== 'Empty'; }).forEach(function(g) {
        var inp = document.getElementById('inv-rd-' + g.id);
        if (!inp || inp.value === '') return;
        // silent + skipSave: un solo guardado y un solo toast al final del lote.
        var res = invAddReading(g.id, inp.value, { date: date, shift: shift, source: 'captura', silent: true, skipSave: true });
        if (res.ok) { count++; if (res.warning) avisos.push(g.controlNo + ': ' + res.warning); }
    });
    (invState.fuelTanks || []).forEach(function(t) {
        var inp = document.getElementById('inv-fuel-rd-' + t.id);
        if (!inp || inp.value === '') return;
        var res = invAddFuelReading(t.id, inp.value, { date: date, source: 'captura', silent: true, skipSave: true });
        if (res.ok) { fuelCount++; if (res.warning) avisos.push((t.name || 'Combustible') + ': ' + res.warning); }
    });

    if (count === 0 && fuelCount === 0) { showToast('No se ingresaron capturas', 'warning'); return; }
    if (typeof auditLog === 'function') auditLog('inv', 'daily_capture', {type:'reading', label:date + ' ' + invShiftLabel(shift).toLowerCase()}, count + ' gases, ' + fuelCount + ' combustibles');
    invUpdateConsumptionModel(); // v15.9: re-aprender con la información nueva del día
    invSave(); invRender();
    if (avisos.length) invWarnReading(avisos.join(' · '), avisos.length + ' lectura(s) con aviso');
    showToast(count + ' lecturas de gas y ' + fuelCount + ' de combustible guardadas (' + date + ', ' + invShiftLabel(shift).toLowerCase() + ')', 'success');
}

// ══════════════════════════════════════════════════
// BARCODE SCANNER + QUICK READING
// ══════════════════════════════════════════════════

function invScanBarcode() {
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';

    var hasCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    var hasLib = typeof Html5Qrcode !== 'undefined';

    var html = '<div style="max-width:420px;margin:20px auto;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-xl);padding:var(--space-lg);position:relative;color:var(--text);box-shadow:var(--shadow-xl);">';
    html += '<button onclick="invScanStop();document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);">\u2715</button>';
    html += '<h3 style="margin:0 0 10px;color:#8b5cf6;">Lectura Rapida</h3>';

    if (hasCamera && hasLib) {
        html += '<div id="inv-scan-area" style="position:relative;margin-bottom: var(--space-md);">';
        html += '<div id="inv-scan-reader" style="width:100%;border-radius: var(--radius-xl);overflow:hidden;"></div>';
        html += '<div id="inv-scan-status" style="text-align:center;font-size: var(--fs-xs);color:#8b5cf6;margin-top: var(--space-sm);">Apunta al código de barras...</div>';
        html += '</div>';
    } else if (!hasLib) {
        html += '<div style="padding: var(--space-md);background:var(--warn-bg);border:1px solid var(--warn-fill);border-radius:var(--radius-lg);margin-bottom: var(--space-md);font-size: var(--fs-xs);color:var(--warn-text);">Librería de escaneo no cargada. Usa la búsqueda rápida de abajo.</div>';
    } else {
        html += '<div style="padding: var(--space-md);background:var(--warn-bg);border:1px solid var(--warn-fill);border-radius:var(--radius-lg);margin-bottom: var(--space-md);font-size: var(--fs-xs);color:var(--warn-text);">Cámara no disponible. Usa la búsqueda rápida de abajo.</div>';
    }

    // Quick search fallback (always shown)
    html += '<div style="margin-bottom: var(--space-md);">';
    html += '<label style="font-size: var(--fs-xs);color:var(--muted);">Busqueda rapida (No. Control, cilindro o formula)</label>';
    html += '<input id="inv-scan-search" aria-label="Buscar cilindro" placeholder="Escribe para buscar..." oninput="_debouncedInvScanFilter()" class="tp-input" style="width:100%;margin-top: var(--space-xs);">';
    html += '</div>';

    // Search results
    html += '<div id="inv-scan-results" style="max-height:250px;overflow-y:auto;"></div>';

    html += '</div>';
    modal.innerHTML = html;

    // Show all in-use gases initially
    invScanFilter();

    // Start camera scanner if available
    if (hasCamera && hasLib) {
        invScanStart();
    }
}

var _invHtml5Scanner = null;

function invScanStart() {
    var readerEl = document.getElementById('inv-scan-reader');
    if (!readerEl) return;

    _invHtml5Scanner = new Html5Qrcode('inv-scan-reader');

    _invHtml5Scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 100 }, formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.QR_CODE
        ]},
        function onSuccess(code) {
            var statusEl = document.getElementById('inv-scan-status');
            if (statusEl) statusEl.textContent = 'Detectado: ' + code;

            // Find matching gas cylinder
            var gas = invState.gases.find(function(g) {
                return g.barcode === code || g.controlNo === code || g.cylinderNo === code;
            });

            if (gas) {
                invScanStop();
                invQuickReadPopup(gas);
            } else {
                if (statusEl) statusEl.textContent = 'Codigo ' + code + ' — no encontrado en inventario';
            }
        },
        function onError() {
            // Silence continuous scan misses
        }
    ).catch(function(err) {
        console.warn('Camera scanner failed:', err);
        var statusEl = document.getElementById('inv-scan-status');
        if (statusEl) statusEl.textContent = 'Error de camara: ' + (err.message || err);
        var area = document.getElementById('inv-scan-area');
        if (area) area.style.display = 'none';
    });
}

function invScanStop() {
    if (_invHtml5Scanner) {
        _invHtml5Scanner.stop().then(function() {
            _invHtml5Scanner.clear();
            _invHtml5Scanner = null;
        }).catch(function() {
            _invHtml5Scanner = null;
        });
    }
}

function invScanFilter() {
    var input = document.getElementById('inv-scan-search');
    var container = document.getElementById('inv-scan-results');
    if (!container) return;
    var q = input ? input.value.toLowerCase().trim() : '';

    var gases = invState.gases.filter(function(g) { return g.status !== 'Empty'; });
    if (q.length > 0) {
        gases = gases.filter(function(g) {
            return (g.controlNo || '').toLowerCase().includes(q) ||
                   (g.cylinderNo || '').toLowerCase().includes(q) ||
                   (g.formula || '').toLowerCase().includes(q) ||
                   (g.gasType || '').toLowerCase().includes(q) ||
                   (g.barcode || '').toLowerCase().includes(q);
        });
    }

    if (gases.length === 0) {
        container.innerHTML = '<div style="text-align:center;padding: var(--space-lg);color:var(--muted);font-size: var(--fs-sm);">Sin resultados</div>';
        return;
    }

    var html = '';
    gases.forEach(function(g) {
        var lastR = g.readings && g.readings.length > 0 ? g.readings[g.readings.length - 1] : null;
        var lvl = invGasLevel(g);
        html += '<button onclick="invScanStop();invQuickReadPopup(invState.gases.find(function(x){return x.id===\x27' + g.id + '\x27}))" style="display:block;width:100%;padding: var(--space-md);margin-bottom: var(--space-xs);background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-lg);cursor:pointer;text-align:left;color:var(--text);min-height:var(--target-min);">';
        html += '<div style="display:flex;justify-content:space-between;align-items:center;">';
        html += '<div><strong style="font-size:12px;">' + g.formula + '</strong> <span style="font-size: var(--fs-xs);color:var(--muted);">' + (g.concNominal || '') + '</span>';
        html += '<div style="font-size: var(--fs-xs);color:var(--muted);">#' + g.controlNo + ' | Cil: ' + (g.cylinderNo || '?') + ' | ' + (g.zone || '?') + '</div></div>';
        html += '<div style="text-align:right;">';
        if (lastR) {
            html += '<div style="font-size:14px;font-weight:700;color:' + lvl.color + ';">' + lastR.psi + ' psi</div>';
            html += '<div style="font-size: var(--fs-xs);color:var(--muted);">' + lastR.date + '</div>';
        } else {
            html += '<div style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Sin lecturas</div>';
        }
        html += '</div></div></button>';
    });
    container.innerHTML = html;
}

function invQuickReadPopup(g) {
    if (!g) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';

    var lastR = g.readings && g.readings.length > 0 ? g.readings[g.readings.length - 1] : null;
    var lvl = invGasLevel(g);
    var today = localToday();

    // v21: esta tarjeta era del tema oscuro que se eliminó en v15.5 — un popup negro
    // dentro de una app clara. Ahora vive en los tokens, como el resto de la app.
    var html = '<div style="max-width:400px;margin:30px auto;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-xl);padding:var(--space-xl);position:relative;color:var(--text);box-shadow:var(--shadow-xl);">';
    html += '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" aria-label="Cerrar" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);">\u2715</button>';

    html += '<div style="text-align:center;margin-bottom: var(--space-lg);">';
    html += '<div style="font-size: var(--fs-md);font-weight:700;">' + escapeHtml(g.formula || '') + ' <span style="color:var(--muted);font-weight:400;">' + escapeHtml(g.concNominal || '') + '</span></div>';
    html += '<div style="font-size: var(--fs-sm);color:var(--muted);">' + escapeHtml(g.gasType || '') + '</div>';
    html += '<div style="display:flex;justify-content:center;gap: var(--space-sm);margin-top: var(--space-sm);flex-wrap:wrap;">';
    html += '<span class="u-chip u-chip--neutral">Control: <strong>' + escapeHtml(g.controlNo || '') + '</strong></span>';
    html += '<span class="u-chip u-chip--neutral">Cil: <strong>' + escapeHtml(g.cylinderNo || '?') + '</strong></span>';
    html += '<span class="u-chip u-chip--neutral">Zona: <strong>' + escapeHtml(g.zone || '?') + '</strong></span>';
    html += '</div></div>';

    html += '<div style="background:var(--surface-alt);border-radius:var(--radius-lg);padding: var(--space-lg);margin-bottom: var(--space-lg);border:1px solid var(--border);">';
    html += '<div style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;margin-bottom: var(--space-sm);">Lectura anterior</div>';
    if (lastR) {
        html += '<div style="display:flex;justify-content:space-between;align-items:baseline;">';
        html += '<span style="font-size: var(--fs-lg);font-weight:700;color:' + lvl.color + ';">' + lastR.psi + ' <span style="font-size: var(--fs-sm);font-weight:400;">psi</span></span>';
        html += '<span style="font-size: var(--fs-sm);color:var(--muted);">' + escapeHtml(lastR.date || '') + '</span>';
        html += '</div>';
        html += '<div class="u-bar" style="margin-top: var(--space-sm);"><span style="width:' + Math.min(lvl.pct, 100) + '%;background:' + lvl.color + ';"></span></div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-top: var(--space-2xs);">' + escapeHtml(lvl.text) + '</div>';
    } else {
        html += '<div style="font-size: var(--fs-sm);color:var(--muted);">Sin lecturas previas</div>';
    }
    html += '</div>';

    html += '<div style="background:var(--info-bg);border:2px solid var(--info-fill);border-radius:var(--radius-lg);padding: var(--space-lg);margin-bottom: var(--space-lg);">';
    html += '<label for="inv-quick-psi" style="display:block;font-size: var(--fs-sm);color:var(--info-text);font-weight:700;margin-bottom: var(--space-sm);">Nueva lectura</label>';
    html += '<div style="display:flex;gap: var(--space-md);align-items:flex-start;flex-wrap:wrap;">';
    html += '<div style="flex:1;min-width:140px;">';
    html += '<input id="inv-quick-psi" type="number" inputmode="numeric" placeholder="0" autofocus class="tp-input" style="width:100%;font-size: var(--fs-lg);font-weight:700;text-align:center;">';
    html += '<div style="text-align:center;font-size: var(--fs-sm);color:var(--muted);font-weight:600;margin-top: var(--space-2xs);">psi</div>';
    html += '</div>';
    html += '<div><label for="inv-quick-date" style="display:block;font-size: var(--fs-xs);color:var(--muted);margin-bottom: var(--space-2xs);">Fecha</label>';
    html += '<input id="inv-quick-date" type="date" value="' + today + '" max="' + today + '" class="tp-input" style="width:auto;"></div>';
    html += '</div>';
    // Aviso en vivo: informa mientras teclea, nunca impide guardar.
    html += '<div id="inv-quick-warn" style="min-height:16px;font-size: var(--fs-sm);color:var(--warn-text);font-weight:700;margin-top: var(--space-sm);"></div>';
    html += '</div>';

    html += '<div style="display:flex;gap: var(--space-sm);">';
    html += '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" class="tp-btn tp-btn-ghost" style="flex:1;min-height:var(--target-min);">Cancelar</button>';
    html += '<button onclick="invQuickReadSave(\x27' + g.id + '\x27)" class="tp-btn tp-btn-primary" style="flex:2;min-height:var(--target-min);font-weight:700;">Guardar Lectura</button>';
    html += '</div>';
    html += '<button onclick="invScanBarcode()" class="tp-btn tp-btn-ghost" style="width:100%;margin-top: var(--space-sm);min-height:var(--target-min);">📷 Escanear otro cilindro</button>';

    html += '</div>';
    modal.innerHTML = html;

    setTimeout(function() {
        var inp = document.getElementById('inv-quick-psi');
        if (!inp) return;
        inp.focus();
        inp.oninput = function() {
            var w = document.getElementById('inv-quick-warn');
            var d = document.getElementById('inv-quick-date');
            if (!w) return;
            var v = parseFloat(inp.value);
            if (isNaN(v)) { w.textContent = ''; return; }
            var msg = invReadingWarning(g, v, (d && d.value) || today);
            w.textContent = msg ? '⚠ ' + msg : '';
        };
        // Enter guarda: en el cuarto de gases se captura con una mano.
        inp.onkeydown = function(e) { if (e.key === 'Enter') invQuickReadSave(g.id); };
    }, 100);
}

function invQuickReadSave(gasId) {
    var inp = document.getElementById('inv-quick-psi');
    var dateInp = document.getElementById('inv-quick-date');
    if (!inp || !inp.value) { showToast('Ingresa la presión', 'error'); return; }

    var psi = parseFloat(inp.value);
    var date = dateInp ? dateInp.value : localToday();
    var gas = invState.gases.find(function(g) { return g.id === gasId; });
    if (!gas) { showToast('Cilindro no encontrado', 'error'); return; }

    var shift = date === localToday() ? invShiftNow() : 'am';
    var existingToday = invFindReadingOn(gas, date, shift);
    function _doSaveQuickRead() {
        var res = invAddReading(gasId, psi, { date: date, shift: shift, source: 'escaneo' });
        if (!res.ok) { showToast(res.reason, 'error'); return; }
        invRender();
        document.getElementById('invModal').style.display = 'none';
    }

    if (existingToday) {
        showConfirmDialog({ title: '⚠️ Lectura duplicada', message: 'Ya existe la lectura de la ' + invShiftLabel(shift).toLowerCase() + ' del ' + date + ' (' + existingToday.psi + ' psi). ¿Reemplazar?', type: 'warning', confirmText: 'Reemplazar', cancelText: 'Cancelar' }).then(function(ok) { if (ok) _doSaveQuickRead(); });
    } else {
        _doSaveQuickRead();
    }
}

// ══════════════════════════════════════════════════
// EQUIPMENT — Equipos y Calibración (COP15-F11, v16.4)
// ══════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════
// [3.48.0] EQUIPOS: primero lo que necesita atención
// La pantalla abría con los 49 instrumentos desplegados (14 pantallas de teléfono) y los
// críticos vencidos dos veces. Ahora abre en "Pendientes", en tres bloques —lo que detiene
// pruebas, lo que hay que atender y lo que vence pronto—, un renglón por equipo.
// ══════════════════════════════════════════════════════════════════════
var INV_EQ_OPEN_MAX = 6;   // hasta aquí se ven los instrumentos de una vez; con más, un renglón por equipo

/** Cuántos días, como se dicen: '99 días', '8 meses', '8 años'. PURA. */
function invDaysText(n) {
    n = Math.abs(Math.round(n || 0));
    if (n < 60) return n + (n === 1 ? ' día' : ' días');
    if (n < 730) return Math.round(n / 30.4) + ' meses';
    return Math.floor(n / 365) + ' años';
}
/** El estado de un instrumento en una frase. Sale de invCalStatus. PURA. */
function invCalText(st) {
    if (!st) return '';
    if (st.code === 'vencido') return 'Venció hace ' + invDaysText(st.days);
    if (st.code === 'porvencer') return st.days === 0 ? 'Vence hoy' : 'Vence en ' + invDaysText(st.days);
    if (st.code === 'vigente') return 'Vigente ' + invDaysText(st.days) + ' más';
    if (st.code === 'sinregistro') return 'Sin fecha de calibración';
    return st.label || '';
}
/** Qué atención pide: 'detiene' | 'atender' | 'pronto' | ''. Mismo criterio que Datos → Alertas. PURA. */
function invEquipAttention(st, blocks) {
    if (!st) return '';
    if (st.code === 'vencido') return blocks ? 'detiene' : 'atender';
    if (st.code === 'sinregistro' || (st.code === 'encalibracion' && st.late > 0)) return 'atender';
    return st.code === 'porvencer' ? 'pronto' : '';
}

var INV_EQ_FILTERS = [
    ['pendientes', 'Pendientes'], ['vencido', 'Vencidos'], ['porvencer', 'Por vencer'], ['sinregistro', 'Sin fecha'],
    ['encalibracion', 'En calibración'], ['vigente', 'Vigentes'], ['noaplica', 'No aplica'], ['all', 'Todos']
];
var INV_EQ_SECTIONS = [
    ['detiene', 'Detienen pruebas', 'bad'], ['atender', 'Por atender', 'warn'], ['pronto', 'Vencen en los próximos 60 días', 'soon']
];

/**
 * LA definición de lo que muestra Equipos. PURA.
 * src: {equipment, assets, statusOf(eq), filter, q, match(texto, búsqueda)}
 * Al buscar se busca en TODOS: con el filtro puesto, un instrumento vigente "no existiría".
 */
function invEquipModel(src) {
    var assets = {}, order = {};
    (src.assets || []).forEach(function(a, i) { assets[a.id] = a; order[a.id] = i; });
    var q = String(src.q || '').trim(), filter = q ? 'all' : (src.filter || 'pendientes');
    var counts = { all: 0, pendientes: 0 };
    INV_EQ_FILTERS.forEach(function(f) { counts[f[0]] = counts[f[0]] || 0; });
    var rows = [], next = null;
    (src.equipment || []).forEach(function(e) {
        var st = src.statusOf(e), a = assets[e.assetId] || null, att = invEquipAttention(st, !!(a && a.blocksTesting));
        counts.all++; counts[st.code]++; if (att) counts.pendientes++;
        if (st.code === 'vigente' && (!next || st.days < next.st.days)) next = { eq: e, st: st };
        if (q ? !src.match([e.name, e.magnitude, e.type, e.kmmId, e.serialNo, e.brand, e.model, a && a.name].join(' '), q)
              : (filter === 'pendientes' ? !att : (filter !== 'all' && st.code !== filter))) return;
        rows.push({ eq: e, st: st, asset: a, att: att });
    });
    // Lo más vencido arriba; lo que no tiene fecha, al final de lo suyo.
    var peso = function(r) { return typeof r.st.days === 'number' ? r.st.days : (r.att ? 0.5 : 1e6); };
    var group = function(list, sec) {
        var by = {}, out = [];
        list.forEach(function(r) {
            var k = r.asset ? r.asset.id : '-';
            if (!by[k]) { by[k] = { key: sec + ':' + k, asset: r.asset, name: r.asset ? r.asset.name : 'Sin equipo padre', items: [] }; out.push(by[k]); }
            by[k].items.push(r);
        });
        out.forEach(function(g) {
            g.items.sort(function(x, y) { return peso(x) - peso(y); });
            g.worst = peso(g.items[0]);
            g.vencidos = g.items.filter(function(r) { return r.st.code === 'vencido'; }).length;
            g.req = g.items.filter(function(r) { return r.st.code !== 'noaplica'; }).length;   // a lo que no aplica no se le pide vigencia
            g.vigentes = g.items.filter(function(r) { return r.st.code === 'vigente'; }).length;
            g.tone = g.items.some(function(r) { return r.att === 'detiene'; }) ? 'bad' : g.items.some(function(r) { return r.att === 'atender'; }) ? 'warn'
                   : g.items.some(function(r) { return r.att === 'pronto'; }) ? 'soon' : g.vigentes ? 'ok' : 'mute';
        });
        return out;
    };
    var sections;
    if (filter === 'pendientes') {
        sections = INV_EQ_SECTIONS.map(function(s) {
            var list = rows.filter(function(r) { return r.att === s[0]; });
            return { key: s[0], title: s[1], tone: s[2], n: list.length,
                     criticos: list.filter(function(r) { return r.eq.critical === 'Si' && r.st.code === 'vencido'; }).length,
                     groups: group(list, s[0]).sort(function(x, y) { return x.worst - y.worst; }) };
        }).filter(function(s) { return s.n; });
    } else {
        sections = rows.length ? [{ key: filter, title: '', tone: '', n: rows.length, criticos: 0, groups: group(rows, filter).sort(function(x, y) {
            return (x.asset ? order[x.asset.id] : 1e6) - (y.asset ? order[y.asset.id] : 1e6); }) }] : [];
    }
    return { filter: filter, q: q, counts: counts, sections: sections, shown: rows.length, next: next, open: rows.length <= INV_EQ_OPEN_MAX };
}

var _invEqOpen = {};   // lo que la persona abrió o cerró a mano: un repintado no se lo cambia
function _invEqModel() {
    return invEquipModel({ equipment: invState.equipment, assets: invState.assets, statusOf: invCalStatus, filter: window._invEqFilter, q: window._invEqSearch,
        match: typeof tpSearchMatch === 'function' ? tpSearchMatch : function(t, q) { return t.toLowerCase().indexOf(q.toLowerCase()) >= 0; } });
}

function invRenderEquipment(el) {
    var sum = invCalSummary();
    var h = '<div class="tp-card eq"><div class="tp-card-title" data-help="inv-equipment-help"><span>🔧 Equipos y calibración</span></div>' +
        '<div class="eq-top">' + _invEqRoundButtonHTML() +
        '<button class="tp-btn tp-btn-ghost" onclick="invCalImportOpen()" title="Subir el COP15-F11 actualizado (.xlsx o .csv): fechas, certificados y próxima calibración">📥 Subir Excel</button>' +
        '<button class="tp-btn tp-btn-ghost" onclick="invAddEquipment()">＋ Instrumento</button></div>';
    // Mismo criterio que Datos → Alertas: tantos a la vez casi siempre son fechas sin traer.
    if (sum.vencidos >= 5 && sum.vencidos / sum.requiere >= 0.5) {
        h += '<div class="eq-note">' + sum.vencidos + ' de ' + sum.requiere + ' instrumentos aparecen vencidos. ¿Falta subir el F11 más reciente? ' +
             'Con <b>📥 Subir Excel</b> se actualizan todos de una vez.</div>';
    }
    h += '<input type="search" id="inv-eq-q" class="eq-q" aria-label="Buscar instrumento, KMM, serie o equipo" placeholder="Nombre, KMM, serie o equipo" value="' +
         escapeHtml(window._invEqSearch || '') + '" oninput="window._invEqSearch=this.value;_invEqPaint()">' +
         '<div id="inv-eq-body"></div></div>';
    el.innerHTML = h;
    _invEqPaint();
}

/** Pinta fichas y lista. El buscador queda fuera: repintarlo le quitaría el foco en cada letra. */
function _invEqPaint() {
    var host = document.getElementById('inv-eq-body'); if (!host) return;
    host.innerHTML = _invEqBodyHTML(_invEqModel());
    if (typeof uiNavHints === 'function') uiNavHints(host);
}
function invEqSetFilter(f) {
    window._invEqFilter = f; window._invEqSearch = '';
    var q = document.getElementById('inv-eq-q'); if (q) q.value = '';
    _invEqPaint();
}
/** Abrir Equipos ya filtrado: lo usan las alertas y HOY. */
function invEquipOpen(filter) {
    window._invEqFilter = filter || 'pendientes'; window._invEqSearch = '';
    dashGo('inventory', 'inv-equipment');
}

function _invEqBodyHTML(m) {
    var c = m.counts, req = c.all - c.noaplica;
    var h = '<div class="eq-filters" role="group" aria-label="Qué instrumentos ver">' + INV_EQ_FILTERS.filter(function(f) {
        return c[f[0]] || f[0] === 'pendientes' || f[0] === 'all' || f[0] === m.filter;
    }).map(function(f) {
        var on = m.filter === f[0];
        return '<button type="button" class="hist-chip' + (on ? ' is-on active' : '') + '" aria-pressed="' + on + '" onclick="invEqSetFilter(\'' + f[0] + '\')">' + f[1] + ' <span class="hist-chip-n">' + c[f[0]] + '</span></button>';
    }).join('') + '</div>';
    if (m.q) h += '<p class="eq-line">' + (m.shown ? m.shown + (m.shown === 1 ? ' instrumento coincide' : ' instrumentos coinciden') + ', buscando en todos.'
                                                    : 'Ningún instrumento coincide con «' + escapeHtml(m.q) + '». Prueba con menos letras o con su KMM.') + '</p>';
    else if (m.filter === 'pendientes' && !m.shown) {
        h += '<div class="eq-done"><b>✅ Equipos al día</b><span>Nada vencido ni por vencer en los próximos 60 días.' +
             (m.next ? ' El siguiente es ' + escapeHtml(m.next.eq.name) + ', en ' + invDaysText(m.next.st.days) + '.' : '') + '</span></div>';
    } else if (!m.shown) h += '<p class="eq-line">No hay instrumentos en este grupo.</p>';
    m.sections.forEach(function(s) {
        if (s.title) h += '<h3 class="eq-sec eq-tone-' + s.tone + '">' + s.title + ' <span>' + s.n + '</span></h3>';
        if (s.criticos) h += '<p class="eq-line eq-crit">' + (s.criticos === 1 ? '1 es crítico: identifícalo' : s.criticos + ' son críticos: identifícalos') + ' como NO OPERABLE.</p>';
        h += '<div class="eq-groups">' + s.groups.map(function(g) { return _invEqGroupHTML(g, m.open || (m.q && m.shown <= 12)); }).join('') + '</div>';
    });
    if (m.filter === 'pendientes' && !m.q && c.all) {
        h += '<p class="eq-line">' + c.vigente + ' de ' + req + ' calibraciones vigentes' + (req ? ' (' + Math.round(c.vigente / req * 100) + ' %)' : '') +
             '. <button type="button" class="eq-link" onclick="invEqSetFilter(\'all\')">Ver los ' + c.all + ' instrumentos</button></p>';
    }
    return h;
}

function _invEqGroupHTML(g, open) {
    var one = g.items.length === 1 ? g.items[0] : null, sin = g.items.filter(function(r) { return r.st.code === 'sinregistro'; }).length;
    var sub = one ? escapeHtml(one.eq.name) + ' · ' + escapeHtml(invCalText(one.st))
        : g.vencidos ? g.vencidos + ' de ' + g.req + (g.vencidos === 1 ? ' vencido' : ' vencidos') + ' · el más viejo hace ' + invDaysText(g.worst)
        : g.tone === 'soon' ? 'El primero vence en ' + invDaysText(g.worst)
        : sin === g.items.length ? 'Sin fecha de calibración'
        : g.tone === 'mute' ? 'No requieren calibración' : g.vigentes + ' de ' + g.req + ' vigentes';
    // Con pocos a la vista, un equipo de un solo instrumento va directo: abrirlo repetiría el nombre.
    if (one && open) return '<div class="eq-group eq-tone-' + g.tone + '">' + _invEqItemHTML(one, g.name) + '</div>';
    if (Object.prototype.hasOwnProperty.call(_invEqOpen, g.key)) open = _invEqOpen[g.key];
    return '<details class="eq-group eq-tone-' + g.tone + '"' + (open ? ' open' : '') + ' ontoggle="_invEqOpen[\'' + escapeHtml(g.key) + '\']=this.open">' +
        '<summary><span class="eq-g-txt"><b>' + escapeHtml(g.name) + '</b><span>' + sub + '</span></span><span class="eq-g-n">' + g.items.length + '</span></summary>' +
        g.items.map(function(r) { return _invEqItemHTML(r); }).join('') +
        (g.asset ? '<button type="button" class="eq-link eq-g-edit" onclick="invAddAsset(\'' + g.asset.id + '\')">✏️ Editar el equipo ' + escapeHtml(g.asset.name) + '</button>' : '') +
        '</details>';
}

function _invEqItemHTML(r, equipo) {
    var e = r.eq, st = r.st, id = escapeHtml(e.id), cal = e.requiresCal !== 'No';
    var sub = [equipo && String(e.name || '').indexOf(equipo) < 0 ? equipo : '', e.magnitude && e.magnitude !== e.name ? e.magnitude : '', e.kmmId ? 'KMM ' + e.kmmId : '', e.serialNo && !/^(-|n\/a|s\/n)$/i.test(e.serialNo) ? 'serie ' + e.serialNo : ''].filter(Boolean).join(' · ');
    var facts = [e.lastCalDate ? 'Última: ' + e.lastCalDate : '', e.nextCalDate ? (st.code === 'vencido' ? 'Tocaba: ' : 'Toca: ') + e.nextCalDate : '', e.calCertNo ? 'Certificado ' + e.calCertNo : '', e.calLab || '', e.calFreq || ''].filter(Boolean).join(' · ');
    return '<div class="eq-item"><div class="eq-i-txt"><b>' + escapeHtml(e.name || e.type || 'Instrumento') + (e.critical === 'Si' ? ' <span class="eq-i-crit">Crítico</span>' : '') + '</b>' +
        (sub ? '<span class="eq-i-sub">' + escapeHtml(sub) + '</span>' : '') +
        '<span class="eq-i-st eq-tone-' + (r.att === 'detiene' || st.code === 'vencido' ? 'bad' : r.att === 'atender' ? 'warn' : r.att === 'pronto' ? 'soon' : st.code === 'vigente' ? 'ok' : 'mute') + '">' + escapeHtml(invCalText(st)) + '</span></div>' +
        (cal ? '<button type="button" class="tp-btn tp-btn-ghost" onclick="invShowCalRegisterModal(\'' + id + '\')">✅ Calibrado</button>' : '') +
        '<button type="button" class="tp-btn tp-btn-ghost eq-i-more" aria-expanded="false" aria-label="Más opciones de ' + escapeHtml(e.name || 'este instrumento') + '" onclick="invEqMore(this)">⋯</button>' +
        '<div class="eq-i-acts" hidden>' + (facts ? '<span class="eq-i-sub">' + escapeHtml(facts) + '</span>' : '') +
            // [3.6.0] Fuera a calibrar: "Regresó" en lugar de "Se fue a calibrar".
            (!cal ? '' : st.code === 'encalibracion'
                ? '<button type="button" class="tp-btn tp-btn-ghost" onclick="invCalBackConfirm(\'' + id + '\')">↩ Regresó sin calibrar</button>'
                : '<button type="button" class="tp-btn tp-btn-ghost" onclick="invShowCalOutModal(\'' + id + '\')">🚚 Se fue a calibrar</button>') +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="invEditEquipment(\'' + id + '\')">✏️ Editar</button>' +
            (typeof fichaOpen === 'function' ? '<button type="button" class="tp-btn tp-btn-ghost" onclick="fichaOpen(\'instrumento\',\'' + id + '\')">🔎 Historia</button>' : '') +
        '</div></div>';
}
function invEqMore(btn) {
    var acts = btn.parentNode.querySelector('.eq-i-acts'), abrir = acts.hidden;
    acts.hidden = !abrir;
    btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
}

// ── Modal mínimo de calibración diaria: fecha + certificado + proveedor ──
function invShowCalRegisterModal(eqId) {
    var eq = invState.equipment.find(function(e) { return e.id === eqId; });
    if (!eq) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:380px;margin:60px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>' +
        '<h3 style="margin:0 0 4px;color:var(--text);">✅ Calibración realizada</h3>' +
        '<div style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-lg);">' + escapeHtml(eq.name) + (eq.magnitude ? ' — ' + escapeHtml(eq.magnitude) : '') + '</div>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Fecha</label><input id="inv-calreg-date" type="date" value="' + localToday() + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">No. de Certificado</label><input id="inv-calreg-cert" value="" placeholder="Ej. T-2199-2026" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Proveedor</label><input id="inv-calreg-prov" value="' + escapeHtml(eq.calLab || '') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveCalRegister(\x27' + eqId + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveCalRegister(eqId) {
    var date = document.getElementById('inv-calreg-date').value;
    var certNo = document.getElementById('inv-calreg-cert').value.trim();
    var provider = document.getElementById('inv-calreg-prov').value.trim();
    if (!date) return uiInvalid(document.getElementById('inv-calreg-date'), 'Pon la fecha en que se calibró.');
    if (date > localToday()) return uiInvalid(document.getElementById('inv-calreg-date'), 'La fecha no puede ser futura.');
    if (!invCalRegister(eqId, { date: date, certNo: certNo, provider: provider })) return;
    document.getElementById('invModal').style.display = 'none';
    invRender(); invUpdateBadges();
}

// Recalcula "Próxima Cal." al cambiar fecha/frecuencia — sigue siendo editable a mano después.
function invEqRecalcNext() {
    var last = document.getElementById('inv-eq-lastcal');
    var freq = document.getElementById('inv-eq-freq');
    var next = document.getElementById('inv-eq-nextcal');
    if (!last || !freq || !next || !last.value) return;
    next.value = invCalNextDate(last.value, freq.value);
}

// v16.5: último instrumento capturado del mismo equipo padre — fuente del autollenado
function _invLastInstrumentOfAsset(assetId) {
    if (!assetId) return null;
    var matches = invState.equipment.filter(function(e) { return e.assetId === assetId; });
    return matches.length ? matches[matches.length - 1] : null;
}
// Al elegir el equipo padre, hereda marca/proveedor/trazabilidad/lugar/frecuencia del último
// instrumento capturado de ese mismo equipo — menos que teclear en instrumentos que se repiten.
function invEqAutofillFromAsset() {
    var assetSel = document.getElementById('inv-eq-asset');
    if (!assetSel) return;
    var last = _invLastInstrumentOfAsset(assetSel.value);
    if (!last) return;
    var setVal = function(id, val) { var el = document.getElementById(id); if (el && val) el.value = val; };
    setVal('inv-eq-brand', last.brand);
    setVal('inv-eq-model', last.model);
    setVal('inv-eq-callab', last.calLab);
    setVal('inv-eq-trace', last.traceability);
    setVal('inv-eq-place', last.calPlace);
    setVal('inv-eq-freq', last.calFreq);
}

function invAddEquipment(editId) {
    var e = editId ? invState.equipment.find(function(x) { return x.id === editId; }) : null;
    var isEdit = !!e;
    var v = function(f, d) { return e ? (e[f] != null && e[f] !== '' ? e[f] : (d || '')) : (d || ''); };
    var assets = invState.assets || [];
    var assetOpts = '<option value="">— sin equipo padre —</option>' + assets.map(function(a) {
        return '<option value="' + a.id + '" ' + (v('assetId') === a.id ? 'selected' : '') + '>' + escapeHtml(a.name) + '</option>';
    }).join('');
    var freqOpts = Object.keys(INV_CAL_FREQ_DAYS).map(function(f) {
        return '<option value="' + f + '" ' + (v('calFreq', 'Anual') === f ? 'selected' : '') + '>' + f + '</option>';
    }).join('');
    var reqOpts = ['Si', 'No'].map(function(o) { return '<option value="' + o + '" ' + (v('requiresCal', 'Si') === o ? 'selected' : '') + '>' + (o === 'Si' ? 'Sí' : 'No') + '</option>'; }).join('');
    var typeOpts = '<option value=""></option>' + INV_CAL_TYPES.map(function(o) { return '<option value="' + o + '" ' + (v('calType') === o ? 'selected' : '') + '>' + o + '</option>'; }).join('');
    var placeOpts = '<option value=""></option>' + INV_CAL_PLACES.map(function(o) { return '<option value="' + o + '" ' + (v('calPlace') === o ? 'selected' : '') + '>' + o + '</option>'; }).join('');
    var critOpts = ['No', 'Si'].map(function(o) { return '<option value="' + o + '" ' + (v('critical', 'No') === o ? 'selected' : '') + '>' + (o === 'Si' ? 'Sí' : 'No') + '</option>'; }).join('');
    var inpStyle = 'width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);';
    var lblStyle = 'font-size: var(--fs-sm);color:var(--muted);font-weight:600;';

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:560px;margin:24px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;max-height:92vh;overflow-y:auto;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>' +
        '<h3 style="margin:0 0 12px;color:var(--text);">' + (isEdit ? 'Editar Instrumento' : 'Nuevo Instrumento') + '</h3>' +

        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="' + lblStyle + '">Nombre *</label><input id="inv-eq-name" value="' + escapeHtml(v('name')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Equipo padre</label><select id="inv-eq-asset" onchange="invEqAutofillFromAsset()" style="' + inpStyle + '">' + assetOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-magnitude">Magnitud</label><input id="inv-eq-magnitude" value="' + escapeHtml(v('magnitude')) + '" placeholder="Ej. Thermometer" style="' + inpStyle + '"></div>' +
        '</div>' +

        '<details style="margin-top: var(--space-md);"><summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">🏷️ Identificación</summary>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);padding-top: var(--space-sm);">' +
        '<div><label style="' + lblStyle + '">Marca</label><input id="inv-eq-brand" value="' + escapeHtml(v('brand')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Modelo</label><input id="inv-eq-model" value="' + escapeHtml(v('model')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">No. Serie</label><input id="inv-eq-serial" value="' + escapeHtml(v('serialNo')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">KMM ID</label><input id="inv-eq-kmmid" value="' + escapeHtml(v('kmmId')) + '" style="' + inpStyle + '"></div>' +
        '</div></details>' +

        '<details style="margin-top: var(--space-sm);"><summary data-help="inv-eq-calsection" style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">📏 Calibración</summary>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);padding-top: var(--space-sm);">' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-requires">¿Requiere calibración?</label><select id="inv-eq-requires" data-chips style="' + inpStyle + '">' + reqOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-caltype">Tipo</label><select id="inv-eq-caltype" data-chips style="' + inpStyle + '">' + typeOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-freq">Frecuencia</label><select id="inv-eq-freq" onchange="invEqRecalcNext()" style="' + inpStyle + '">' + freqOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '">Proveedor</label><input id="inv-eq-callab" value="' + escapeHtml(v('calLab')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-trace">Trazabilidad</label><input id="inv-eq-trace" value="' + escapeHtml(v('traceability', 'EMA')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-place">Lugar</label><select id="inv-eq-place" data-chips style="' + inpStyle + '">' + placeOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '">Última Cal.</label><input id="inv-eq-lastcal" type="date" value="' + v('lastCalDate') + '" onchange="invEqRecalcNext()" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Próxima Cal.</label><input id="inv-eq-nextcal" type="date" value="' + v('nextCalDate') + '" style="' + inpStyle + '"></div>' +
        '<div style="grid-column:1/-1;"><label style="' + lblStyle + '">No. Certificado</label><input id="inv-eq-cert" value="' + escapeHtml(v('calCertNo')) + '" style="' + inpStyle + '"></div>' +
        '</div></details>' +

        '<details style="margin-top: var(--space-sm);"><summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">🔬 Metrología</summary>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);padding-top: var(--space-sm);">' +
        '<div><label style="' + lblStyle + '">Rango máximo</label><input id="inv-eq-rangemax" value="' + escapeHtml(v('rangeMax')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Rango de uso</label><input id="inv-eq-rangeuse" value="' + escapeHtml(v('rangeUse')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-maxerror">Error máx. permitido</label><input id="inv-eq-maxerror" value="' + escapeHtml(v('maxError')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Ubicación física</label><input id="inv-eq-loc" value="' + escapeHtml(v('location')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-eq-critical">Crítico NMX</label><select id="inv-eq-critical" data-chips style="' + inpStyle + '">' + critOpts + '</select></div>' +
        '<div style="grid-column:1/-1;"><label style="' + lblStyle + '">Comentarios</label><input id="inv-eq-comments" value="' + escapeHtml(v('comments')) + '" style="' + inpStyle + '"></div>' +
        '</div></details>' +

        (isEdit || typeof uiCreateAnotherHTML !== 'function' ? '' :
            '<div style="margin-top:var(--space-md);">' + uiCreateAnotherHTML('equipment', 'Dar de alta otro al guardar') + '</div>') +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveEquipment(\x27' + (editId || '') + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invConfirmDelete(\x27equipment\x27,\x27' + editId + '\x27)">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveEquipment(editId) {
    var magnitude = document.getElementById('inv-eq-magnitude').value.trim();
    var obj = {
        name: document.getElementById('inv-eq-name').value.trim(),
        assetId: document.getElementById('inv-eq-asset').value,
        magnitude: magnitude,
        type: magnitude,
        brand: document.getElementById('inv-eq-brand').value.trim(),
        model: document.getElementById('inv-eq-model').value.trim(),
        serialNo: document.getElementById('inv-eq-serial').value.trim(),
        kmmId: document.getElementById('inv-eq-kmmid').value.trim(),
        requiresCal: document.getElementById('inv-eq-requires').value,
        calType: document.getElementById('inv-eq-caltype').value,
        calFreq: document.getElementById('inv-eq-freq').value,
        calLab: document.getElementById('inv-eq-callab').value.trim(),
        traceability: document.getElementById('inv-eq-trace').value.trim(),
        calPlace: document.getElementById('inv-eq-place').value,
        lastCalDate: document.getElementById('inv-eq-lastcal').value,
        nextCalDate: document.getElementById('inv-eq-nextcal').value,
        calCertNo: document.getElementById('inv-eq-cert').value.trim(),
        rangeMax: document.getElementById('inv-eq-rangemax').value.trim(),
        rangeUse: document.getElementById('inv-eq-rangeuse').value.trim(),
        maxError: document.getElementById('inv-eq-maxerror').value.trim(),
        location: document.getElementById('inv-eq-loc').value.trim(),
        critical: document.getElementById('inv-eq-critical').value,
        comments: document.getElementById('inv-eq-comments').value.trim()
    };
    if (!obj.name) { showToast('Nombre requerido', 'error'); return; }
    if (editId) {
        var e = invState.equipment.find(function(x) { return x.id === editId; });
        if (e) {
            var oldCalDate = e.lastCalDate;
            Object.assign(e, obj);
            if (obj.lastCalDate && obj.lastCalDate !== oldCalDate && typeof fbPostCalibration === 'function') fbPostCalibration(obj.name);
            auditLog('inv', 'equipment_modified', { type: 'equipment', id: editId, label: obj.name }, 'S/N: ' + (obj.serialNo || ''));
        }
    } else {
        obj.id = invGenId();
        obj.status = 'active';
        obj.calHistory = [];
        invState.equipment.push(obj);
        auditLog('inv', 'equipment_created', { type: 'equipment', id: obj.id, label: obj.name }, 'S/N: ' + (obj.serialNo || ''));
    }
    // v22.5 — Leer ANTES de cerrar: el modal se destruye y con él la casilla.
    var _againEq = (!editId && typeof uiCreateAnotherChecked === 'function') ? uiCreateAnotherChecked('equipment') : false;

    invSave(); invRender(); invUpdateBadges();
    document.getElementById('invModal').style.display = 'none';
    // invEqAutofillFromAsset / _invLastInstrumentOfAsset (v16.5) rellenan el equipo
    // padre y sus campos del anterior, así que la segunda alta arranca casi llena.
    if (_againEq && typeof invAddEquipment === 'function') {
        setTimeout(function() { try { invAddEquipment(); } catch (e) {} }, 140);
    }
}

function invEditEquipment(id) { invAddEquipment(id); }

// ── Registro de equipos padre (sección 4.4 del plan): se administra desde la tarjeta de grupo ──
function invAddAsset(editId) {
    var a = editId ? (invState.assets || []).find(function(x) { return x.id === editId; }) : null;
    var isEdit = !!a;
    var v = function(f, d) { return a ? (a[f] != null && a[f] !== '' ? a[f] : (d || '')) : (d || ''); };
    var labOpts = INV_LABS.map(function(l) { return '<option value="' + l + '" ' + (v('lab', 'Emisiones') === l ? 'selected' : '') + '>' + l + '</option>'; }).join('');
    var statusOpts = ['Activo', 'Inactivo', 'Fuera de servicio'].map(function(s) { return '<option value="' + s + '" ' + (v('status', 'Activo') === s ? 'selected' : '') + '>' + s + '</option>'; }).join('');
    var inpStyle = 'width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);';
    var lblStyle = 'font-size: var(--fs-sm);color:var(--muted);font-weight:600;';

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:420px;margin:50px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>' +
        '<h3 style="margin:0 0 12px;">' + (isEdit ? 'Editar Equipo' : 'Nuevo Equipo') + '</h3>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="' + lblStyle + '">Nombre *</label><input id="inv-asset-name" value="' + escapeHtml(v('name')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Laboratorio</label><select id="inv-asset-lab" style="' + inpStyle + '">' + labOpts + '</select></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);"><div><label style="' + lblStyle + '">Marca</label><input id="inv-asset-brand" value="' + escapeHtml(v('brand')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Modelo</label><input id="inv-asset-model" value="' + escapeHtml(v('model')) + '" style="' + inpStyle + '"></div></div>' +
        '<div><label style="' + lblStyle + '">No. Serie</label><input id="inv-asset-serial" value="' + escapeHtml(v('serialNo')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Estatus</label><select id="inv-asset-status" data-chips style="' + inpStyle + '">' + statusOpts + '</select></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);display:flex;align-items:center;gap: var(--space-sm);"><input type="checkbox" id="inv-asset-blocks" ' + (v('blocksTesting') ? 'checked' : '') + '> Si está en mantenimiento, bloquea pruebas</label></div>' +
        '<div><label style="' + lblStyle + '">Notas</label><input id="inv-asset-notes" value="' + escapeHtml(v('notes')) + '" style="' + inpStyle + '"></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveAsset(\x27' + (editId || '') + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invConfirmDelete(\x27asset\x27,\x27' + editId + '\x27)">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveAsset(editId) {
    var obj = {
        name: document.getElementById('inv-asset-name').value.trim(),
        lab: document.getElementById('inv-asset-lab').value,
        brand: document.getElementById('inv-asset-brand').value.trim(),
        model: document.getElementById('inv-asset-model').value.trim(),
        serialNo: document.getElementById('inv-asset-serial').value.trim(),
        status: document.getElementById('inv-asset-status').value,
        blocksTesting: document.getElementById('inv-asset-blocks').checked,
        notes: document.getElementById('inv-asset-notes').value.trim(),
        updatedAt: new Date().toISOString()
    };
    if (!obj.name) { showToast('Nombre requerido', 'error'); return; }
    if (editId) {
        var a = (invState.assets || []).find(function(x) { return x.id === editId; });
        if (a) { Object.assign(a, obj); auditLog('inv', 'asset_modified', { type: 'asset', id: editId, label: obj.name }, ''); }
    } else {
        obj.id = invGenId();
        invState.assets.push(obj);
        auditLog('inv', 'asset_created', { type: 'asset', id: obj.id, label: obj.name }, '');
    }
    invSave(); invRender();
    document.getElementById('invModal').style.display = 'none';
}

// ══════════════════════════════════════════════════
// MANTENIMIENTO — Plan Maestro 52 semanas (COP15-F11, v16.4)
// ══════════════════════════════════════════════════
function invRenderMaint(el) {
    var year = window._invMaintYear || new Date().getFullYear();
    var overdue = invMaintOverdue();
    var dueThisWeek = invMaintDueThisWeek();
    var compliance = invMaintCompliance(year);
    var curWeek = invWeekOfYear(localToday());

    var html = '<div class="tp-card"><div class="tp-card-title" data-help="inv-maint-help"><span>🛠️ Mantenimiento</span>'
        + '<span style="display:flex;flex-wrap:wrap;gap: var(--space-xs);margin-left:auto;">' + _invEqRoundButtonHTML()
        + '<button class="tp-btn tp-btn-ghost" onclick="invCalImportOpen()" style="font-size: var(--fs-sm);" title="Subir el COP15-F11 actualizado (.xlsx o .csv)">📥 Calibraciones desde Excel</button></span></div></div>';

    // v16.6: banner de proyecto abierto ligado a un equipo (ej. "Reparación del Dinamómetro")
    if (typeof pnActiveProjectForAsset === 'function') {
        var linkedProjects = (invState.assets || []).map(function(a) {
            return { asset: a, project: pnActiveProjectForAsset(a.id) };
        }).filter(function(x) { return x.project; });
        if (linkedProjects.length > 0) {
            html += '<div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-md);">';
            linkedProjects.forEach(function(x) {
                var prog = typeof pnProjectProgress === 'function' ? pnProjectProgress(x.project) : { done: 0, total: 0, pct: 0 };
                html += '<div style="display:flex;justify-content:space-between;align-items:center;gap: var(--space-sm);flex-wrap:wrap;padding:3px 0;">';
                html += '<span style="font-size: var(--fs-sm);"><b>' + escapeHtml(x.asset.name) + '</b>: 🗂️ Proyecto abierto — ' + escapeHtml(x.project.name) + ' (' + prog.done + '/' + prog.total + ' pasos, ' + prog.pct + '%)</span>';
                html += '<button class="tp-btn tp-btn-ghost" onclick="window._pnSelectedProject=\'' + x.project.id + '\';dashGo(\'panel\',\'pn-projects\')" style="font-size: var(--fs-sm);">Ver →</button>';
                html += '</div>';
            });
            html += '</div>';
        }
    }

    if (overdue.length > 0) {
        html += '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius: var(--radius-xl);padding: var(--space-md);margin-bottom: var(--space-md);">';
        html += '<div style="font-weight:800;color:#b91c1c;font-size: var(--fs-sm);margin-bottom: var(--space-sm);">⚠️ ' + overdue.length + ' mantenimiento(s) vencido(s)</div>';
        overdue.forEach(function(o) {
            html += '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #fecaca;flex-wrap:wrap;gap: var(--space-xs);">';
            html += '<div><div style="font-size: var(--fs-sm);font-weight:700;">' + escapeHtml(o.asset ? o.asset.name : '?') + ' — ' + escapeHtml(o.act.desc) + '</div>';
            html += '<div style="font-size: var(--fs-xs);color:#7f1d1d;">Vencido desde ' + invMaintWeekText(o) + ' (' + o.count + ' semana' + (o.count > 1 ? 's' : '') + ' sin registrar)</div></div>';
            html += '<button class="tp-btn tp-btn-danger" onclick="invMaintMarkDone(\'' + o.act.id + '\');invRender();" style="font-size: var(--fs-sm);padding: var(--space-xs) var(--space-md);">✔ Hecho</button>';
            html += '</div>';
        });
        html += '</div>';
    }

    html += '<div class="tp-card" style="margin-bottom: var(--space-md);"><div class="tp-card-title"><span>📅 Semana ' + curWeek + ' · ' + dueThisWeek.length + ' programado(s)</span></div>';
    if (dueThisWeek.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-md);color:var(--tp-dim);font-size: var(--fs-sm);">Sin mantenimientos programados esta semana.</div>';
    } else {
        dueThisWeek.forEach(function(d) {
            html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-sm) var(--space-xs);border-bottom:1px solid var(--tp-border);flex-wrap:wrap;gap: var(--space-xs);">';
            html += '<div><div style="font-size: var(--fs-sm);font-weight:700;">' + escapeHtml(d.asset ? d.asset.name : '?') + ' — ' + escapeHtml(d.act.desc) + '</div>';
            html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + escapeHtml(d.act.responsible || '') + '</div></div>';
            html += '<div style="display:flex;gap: var(--space-xs);">';
            html += '<button class="tp-btn tp-btn-primary" onclick="invMaintMarkDone(\'' + d.act.id + '\');invRender();" style="font-size: var(--fs-sm);padding: var(--space-xs) var(--space-md);">✔ Hecho</button>';
            html += '<button class="tp-btn tp-btn-ghost" onclick="invShowMaintDetailModal(\'' + d.act.id + '\')" style="font-size: var(--fs-sm);">…con detalle</button>';
            html += '</div></div>';
        });
    }
    html += '</div>';

    html += '<div class="tp-card" style="margin-bottom: var(--space-md);"><div class="tp-card-title" data-help="inv-maint-compliance-help"><span>📊 Cumplimiento ' + year + '</span></div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(85px,1fr));gap: var(--space-sm);margin-bottom: var(--space-sm);">';
    html += '<div class="tp-metric"><div class="tp-metric-val">' + compliance.planned + '</div><div class="tp-metric-label">Planeados</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--ok-text)">' + compliance.doneOnWeek + '</div><div class="tp-metric-label">En semana</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val">' + compliance.logged + '</div><div class="tp-metric-label">Registros (año)</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:' + (compliance.pct >= 80 ? '#10b981' : compliance.pct >= 50 ? '#f59e0b' : '#ef4444') + '">' + compliance.pct + '%</div><div class="tp-metric-label">% Cumplimiento</div></div>';
    html += '</div>';
    if (compliance.byAsset.length > 0) {
        html += '<div style="overflow-x:auto;"><table style="width:100%;font-size: var(--fs-xs);border-collapse:collapse;"><thead><tr style="text-align:left;color:var(--tp-dim);"><th style="padding: var(--space-xs);">Equipo</th><th style="padding: var(--space-xs);">Plan</th><th style="padding: var(--space-xs);">Real</th><th style="padding: var(--space-xs);">%</th></tr></thead><tbody>';
        compliance.byAsset.forEach(function(b) {
            html += '<tr style="border-top:1px solid var(--tp-border);"><td style="padding: var(--space-xs);">' + escapeHtml(b.name) + '</td><td style="padding: var(--space-xs);">' + b.plan + '</td><td style="padding: var(--space-xs);">' + b.real + '</td><td style="padding: var(--space-xs);">' + (b.pct !== null ? b.pct + '%' : '—') + '</td></tr>';
        });
        html += '</tbody></table></div>';
    }
    html += '</div>';

    var matrix = invMaintMatrix(year);
    var monthNames = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    html += '<details class="ui-card ui-card--inventory"><summary class="ui-card-head" data-help="inv-maint-plan-help"><span class="ui-card-icon">🗓️</span><span class="ui-card-title">Plan Maestro</span><span class="u-chip u-chip--neutral">52 semanas</span><span class="ui-card-spacer"></span></summary><div class="ui-card-body ui-card-body--flush">';
    html += '<div style="padding: var(--space-sm);">';
    html += '<div style="margin-bottom: var(--space-sm);"><label style="font-size: var(--fs-xs);color:var(--tp-dim);">Año: </label><select onchange="window._invMaintYear=parseInt(this.value);invRender();" style="padding: var(--space-xs) var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-lg);font-size: var(--fs-sm);">';
    for (var yy = year - 1; yy <= year + 1; yy++) html += '<option value="' + yy + '" ' + (yy === year ? 'selected' : '') + '>' + yy + '</option>';
    html += '</select></div>';
    if (matrix.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-lg);color:var(--tp-dim);font-size: var(--fs-sm);">Sin actividades activas. Agrega el catálogo abajo.</div>';
    } else {
        html += '<div style="overflow-x:auto;"><table style="border-collapse:collapse;font-size: var(--fs-xs);min-width:900px;">';
        html += '<tr><td style="min-width:130px;position:sticky;left:0;background:var(--tp-bg);"></td>';
        var wk = 1;
        while (wk <= 52) {
            var mon = new Date(invMondayOfWeek(year, wk) + 'T00:00:00').getMonth();
            var span = 0, w2 = wk;
            while (w2 <= 52 && new Date(invMondayOfWeek(year, w2) + 'T00:00:00').getMonth() === mon) { span++; w2++; }
            html += '<td colspan="' + span + '" style="text-align:center;padding: var(--space-2xs);color:var(--tp-dim);text-transform:uppercase;">' + monthNames[mon] + '</td>';
            wk = w2;
        }
        html += '</tr><tr><td style="position:sticky;left:0;background:var(--tp-bg);"></td>';
        for (var n = 1; n <= 52; n++) {
            html += '<td style="text-align:center;padding: var(--space-2xs);color:var(--tp-dim);' + (n === curWeek ? 'background:rgba(15,118,110,0.15);font-weight:800;' : '') + '">' + n + '</td>';
        }
        html += '</tr>';
        matrix.forEach(function(row) {
            html += '<tr><td style="position:sticky;left:0;background:var(--tp-card);padding: var(--space-2xs) var(--space-sm);white-space:nowrap;font-weight:600;border-top:1px solid var(--tp-border);">' + escapeHtml(row.asset ? row.asset.name : '?') + '<div style="font-weight:400;color:var(--tp-dim);">' + escapeHtml(row.act.desc) + '</div></td>';
            row.weeks.forEach(function(w) {
                var cell = w.done ? '✓' : (w.planned ? 'P' : '');
                var bg = w.overdue ? 'background:#fecaca;' : (w.done ? 'background:#d1fae5;' : '');
                var clickable = w.planned && !w.done;
                html += '<td style="text-align:center;padding: var(--space-2xs);border-top:1px solid var(--tp-border);' + bg + (w.n === curWeek ? 'outline:1px solid #0f766e;' : '') + (clickable ? 'cursor:pointer;' : '') + '"' + (clickable ? ' onclick="invMaintMarkDone(\'' + row.act.id + '\',{date:\'' + invMondayOfWeek(year, w.n) + '\'});invRender();" title="Marcar hecho"' : '') + '>' + cell + '</td>';
            });
            html += '</tr>';
        });
        html += '</table></div>';
    }
    html += '</div></div></details>';

    html += '<details class="ui-card ui-card--inventory"><summary class="ui-card-head" data-help="inv-maint-catalog-help"><span class="ui-card-icon">🔧</span><span class="ui-card-title">Catálogo de actividades</span><span class="u-chip u-chip--neutral">' + (invState.maintActivities || []).length + '</span><span class="ui-card-spacer"></span></summary><div class="ui-card-body ui-card-body--flush">';
    html += '<div style="padding: var(--space-sm);">';
    html += '<div style="text-align:right;margin-bottom: var(--space-sm);"><button class="tp-btn tp-btn-primary" onclick="invAddMaintActivity()" style="font-size: var(--fs-sm);">+ Actividad</button></div>';
    (invState.maintActivities || []).forEach(function(a) {
        var asset = (invState.assets || []).find(function(x) { return x.id === a.assetId; });
        html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-sm) var(--space-xs);border-bottom:1px solid var(--tp-border);flex-wrap:wrap;gap: var(--space-xs);' + (a.active === false ? 'opacity:0.5;' : '') + '">';
        html += '<div><div style="font-size: var(--fs-sm);font-weight:700;">' + escapeHtml(asset ? asset.name : '?') + ' — ' + escapeHtml(a.desc) + '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + a.freq + ' · desde sem ' + a.startWeek + ' · ' + escapeHtml(a.responsible || '') + (a.active === false ? ' · INACTIVA' : '') + '</div></div>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invAddMaintActivity(\'' + a.id + '\')" style="font-size: var(--fs-sm);">✏️</button>';
        html += '</div>';
    });
    html += '</div></div></details>';

    var log = (invState.maintLog || []).slice().sort(function(a, b) { return (b.date || '').localeCompare(a.date || ''); }).slice(0, 50);
    html += '<details class="ui-card ui-card--inventory"><summary class="ui-card-head"><span class="ui-card-icon">📋</span><span class="ui-card-title">Historial</span><span class="u-chip u-chip--neutral">' + (invState.maintLog || []).length + '</span><span class="ui-card-spacer"></span></summary><div class="ui-card-body ui-card-body--flush">';
    html += '<div style="padding: var(--space-sm);">';
    if (log.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-md);color:var(--tp-dim);font-size: var(--fs-sm);">Sin mantenimientos registrados.</div>';
    } else {
        log.forEach(function(l) {
            var act = (invState.maintActivities || []).find(function(a) { return a.id === l.activityId; });
            var asset = act ? (invState.assets || []).find(function(x) { return x.id === act.assetId; }) : null;
            html += '<div style="display:flex;justify-content:space-between;padding: var(--space-xs) var(--space-xs);border-bottom:1px solid var(--tp-border);font-size: var(--fs-xs);flex-wrap:wrap;gap: var(--space-xs);">';
            html += '<div>' + l.date + ' — ' + escapeHtml(asset ? asset.name : '?') + ' — ' + escapeHtml(act ? act.desc : '?') + '</div>';
            html += '<div style="color:var(--tp-dim);">' + escapeHtml(l.by || '') + (l.hours ? ' · ' + l.hours + 'h' : '') + '</div>';
            html += '</div>';
        });
    }
    html += '</div></div></details>';

    el.innerHTML = html;
}

function invShowMaintDetailModal(activityId) {
    var act = (invState.maintActivities || []).find(function(a) { return a.id === activityId; });
    if (!act) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:380px;margin:60px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>' +
        '<h3 style="margin:0 0 4px;">✔ Registrar mantenimiento</h3>' +
        '<div style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-lg);">' + escapeHtml(act.desc) + '</div>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Fecha</label><input id="inv-mdet-date" type="date" value="' + localToday() + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Horas</label><input id="inv-mdet-hours" type="number" data-num="step" inputmode="decimal" step="0.5" min="0" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Comentarios</label><input id="inv-mdet-comments" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveMaintDetail(\x27' + activityId + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveMaintDetail(activityId) {
    var date = document.getElementById('inv-mdet-date').value;
    var hours = parseFloat(document.getElementById('inv-mdet-hours').value) || null;
    var comments = document.getElementById('inv-mdet-comments').value.trim();
    invMaintMarkDone(activityId, { date: date, hours: hours, comments: comments });
    document.getElementById('invModal').style.display = 'none';
    invRender();
}

function invAddMaintActivity(editId) {
    var a = editId ? (invState.maintActivities || []).find(function(x) { return x.id === editId; }) : null;
    var isEdit = !!a;
    var v = function(f, d) { return a ? (a[f] != null ? a[f] : (d != null ? d : '')) : (d != null ? d : ''); };
    var assets = invState.assets || [];
    var assetOpts = assets.map(function(x) { return '<option value="' + x.id + '" ' + (v('assetId') === x.id ? 'selected' : '') + '>' + escapeHtml(x.name) + '</option>'; }).join('');
    var freqOpts = Object.keys(INV_MTTO_FREQ_WEEKS).map(function(f) { return '<option value="' + f + '" ' + (v('freq', 'Mensual') === f ? 'selected' : '') + '>' + f + '</option>'; }).join('');
    var inpStyle = 'width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);';
    var lblStyle = 'font-size: var(--fs-sm);color:var(--muted);font-weight:600;';

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:420px;margin:50px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>' +
        '<h3 style="margin:0 0 12px;">' + (isEdit ? 'Editar Actividad' : 'Nueva Actividad') + '</h3>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);">' +
        '<div><label style="' + lblStyle + '">Equipo *</label><select id="inv-mact-asset" style="' + inpStyle + '">' + assetOpts + '</select></div>' +
        '<div><label style="' + lblStyle + '">Descripción *</label><input id="inv-mact-desc" value="' + escapeHtml(v('desc')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '" data-help="inv-mtto-freq">Frecuencia</label><select id="inv-mact-freq" style="' + inpStyle + '">' + freqOpts + '</select></div>' +
        '</div>' +
        '<details style="margin-top: var(--space-md);"><summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">Más detalles (semana, responsable…)</summary>' +
        '<div style="display:flex;flex-direction:column;gap: var(--space-md);padding-top: var(--space-sm);">' +
        '<div><label style="' + lblStyle + '" data-help="inv-mtto-startweek">Semana inicio (1-52)</label><input id="inv-mact-startweek" type="number" data-num="step" inputmode="numeric" min="1" max="52" value="' + v('startWeek', isEdit ? 1 : invWeekOfYear(localToday())) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="' + lblStyle + '">Responsable</label><input id="inv-mact-resp" value="' + escapeHtml(v('responsible', (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '')) + '" style="' + inpStyle + '"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);display:flex;align-items:center;gap: var(--space-sm);"><input type="checkbox" id="inv-mact-active" ' + (v('active', true) !== false ? 'checked' : '') + '> Activa</label></div>' +
        '</div></details>' +
        (editId || typeof uiCreateAnotherHTML !== 'function' ? '' :
            '<div style="margin-top:var(--space-md);">' + uiCreateAnotherHTML('maint', 'Crear otra al guardar') + '</div>') +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveMaintActivity(\x27' + (editId || '') + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invConfirmDelete(\x27activity\x27,\x27' + editId + '\x27)">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveMaintActivity(editId) {
    var obj = {
        assetId: document.getElementById('inv-mact-asset').value,
        desc: document.getElementById('inv-mact-desc').value.trim(),
        freq: document.getElementById('inv-mact-freq').value,
        startWeek: Math.max(1, Math.min(52, parseInt(document.getElementById('inv-mact-startweek').value) || 1)),
        responsible: document.getElementById('inv-mact-resp').value.trim(),
        active: document.getElementById('inv-mact-active').checked,
        updatedAt: new Date().toISOString()
    };
    if (!obj.desc) { showToast('Descripción requerida', 'error'); return; }
    if (editId) {
        var a = (invState.maintActivities || []).find(function(x) { return x.id === editId; });
        if (a) { Object.assign(a, obj); auditLog('inv', 'mtto_actividad_modificada', { type: 'maintenance', id: editId, label: obj.desc }, ''); }
    } else {
        obj.id = 'A-' + invGenId();
        obj.createdAt = obj.updatedAt;
        invState.maintActivities.push(obj);
        auditLog('inv', 'mtto_actividad_creada', { type: 'maintenance', id: obj.id, label: obj.desc }, '');
    }
    var _againMa = (!editId && typeof uiCreateAnotherChecked === 'function') ? uiCreateAnotherChecked('maint') : false;

    invSave(); invRender();
    document.getElementById('invModal').style.display = 'none';
    if (_againMa && typeof invAddMaintActivity === 'function') {
        setTimeout(function() { try { invAddMaintActivity(); } catch (e) {} }, 140);
    }
}

// ══════════════════════════════════════════════════
// PREDICTIONS
// ══════════════════════════════════════════════════
function invRenderPredict(el) {
    var gases = invState.gases.filter(function(g) { return g.readings && g.readings.length >= 2 && g.status === 'In use'; });
    var log = invState.usageLog || [];
    var rates = invCalcConsumptionRates();

    // ── Get test plan data for forward projection ──
    var tpAnalysis = [];
    var pendingByReg = {};
    try {
        if (typeof tpGetAnalysis === 'function') {
            tpAnalysis = tpGetAnalysis();
            tpAnalysis.forEach(function(a) {
                if (a.deficit > 0) {
                    var reg = (a.reg || a.desc.split(' ')[0] || 'General');
                    pendingByReg[reg] = (pendingByReg[reg] || 0) + a.deficit;
                }
            });
        }
    } catch (e) { /* Test Plan not loaded */ }
    var totalPending = Object.keys(pendingByReg).reduce(function(s, k) { return s + pendingByReg[k]; }, 0);

    // ── Count unique tests by regulation ──
    var regTestCounts = {};
    var seenVins = {};
    log.forEach(function(l) {
        var key = l.date + '|' + l.vin;
        if (seenVins[key]) return;
        seenVins[key] = true;
        var reg = l.regulation || 'General';
        regTestCounts[reg] = (regTestCounts[reg] || 0) + 1;
    });

    var html = '';

    // ═══════════════════════════════════════════════
    // 1. LEARNING STATUS HEADER
    // ═══════════════════════════════════════════════
    var hasAdaptiveData = rates.dataPoints > 0;
    var confidenceLabel = rates.dataPoints >= 20 ? 'Alta' : rates.dataPoints >= 5 ? 'Media' : rates.dataPoints > 0 ? 'Baja' : 'Sin datos';
    var confidenceClr = rates.dataPoints >= 20 ? '#10b981' : rates.dataPoints >= 5 ? '#f59e0b' : '#ef4444';

    html += '<div class="tp-card" style="border-left:3px solid ' + (hasAdaptiveData ? '#8b5cf6' : 'var(--tp-border)') + ';">';
    html += '<div class="tp-card-title" data-help="inv-predict-model"><span>Predicción Activa de Consumo</span>';
    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);background:' + confidenceClr + '20;color:' + confidenceClr + ';border:1px solid ' + confidenceClr + '30;">Confianza: ' + confidenceLabel + ' (' + rates.dataPoints + ' pts)</span></div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Modelo adaptativo: aprende del consumo real por regulación. Se actualiza con cada lectura y liberación de vehículo.</div>';
    if (!hasAdaptiveData) {
        html += '<div style="text-align:center;padding: var(--space-lg);color:var(--tp-dim);font-size: var(--fs-sm);">Aún no hay suficientes lecturas para predecir. La predicción aprende de tus capturas diarias reales. <button class="tp-btn tp-btn-primary" onclick="invSwitchTab(\'inv-readings\')" style="font-size: var(--fs-sm);margin-left: var(--space-sm);">📏 Ir a Capturar →</button></div>';
    }

    // Regulation test count badges
    var regKeys = Object.keys(regTestCounts);
    if (regKeys.length > 0) {
        html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;margin-bottom: var(--space-md);">';
        regKeys.forEach(function(r) {
            html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:rgba(139,92,246,0.1);border:1px solid rgba(139,92,246,0.2);color:#a78bfa;">' + r + ': ' + regTestCounts[r] + ' veh.</span>';
        });
        html += '</div>';
    }
    html += '</div>';

    // ═══════════════════════════════════════════════
    // 2. PER-REGULATION CONSUMPTION RATES
    // ═══════════════════════════════════════════════
    var allRegs = {};
    Object.keys(rates.gas).forEach(function(f) {
        Object.keys(rates.gas[f]).forEach(function(r) { allRegs[r] = true; });
    });
    Object.keys(rates.fuel).forEach(function(r) { allRegs[r] = true; });

    if (Object.keys(allRegs).length > 0) {
        html += '<div class="tp-card" style="border-left:3px solid #8b5cf6;">';
        html += '<div class="tp-card-title"><span>Consumo por Regulación (EWMA)</span></div>';

        Object.keys(allRegs).sort().forEach(function(reg) {
            var pending = pendingByReg[reg] || 0;
            html += '<div style="margin-bottom: var(--space-md);padding: var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:rgba(139,92,246,0.03);">';
            html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom: var(--space-sm);">';
            html += '<span style="font-weight:800;font-size:12px;color:#a78bfa;">' + reg + '</span>';
            if (pending > 0) html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:rgba(59,130,246,0.1);color:var(--tp-blue);border:1px solid rgba(59,130,246,0.2);">' + pending + ' pruebas pendientes</span>';
            html += '</div>';

            // Gas rates for this regulation
            var gasFormulas = Object.keys(rates.gas).filter(function(f) { return rates.gas[f][reg]; });
            if (gasFormulas.length > 0) {
                html += '<div style="font-size: var(--fs-xs);font-weight:700;color:var(--tp-dim);margin-bottom: var(--space-2xs);">Gas (psi/prueba):</div>';
                html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap: var(--space-2xs);">';
                gasFormulas.forEach(function(f) {
                    var r = rates.gas[f][reg];
                    var conf = r.n >= 10 ? '#10b981' : r.n >= 3 ? '#f59e0b' : '#94a3b8';
                    html += '<div style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:var(--tp-card);border:1px solid var(--tp-border);">';
                    html += '<span style="color:var(--tp-dim);">' + f + ':</span> <strong style="color:var(--tp-amber);">' + r.ewma.toFixed(1) + '</strong> psi';
                    html += ' <span style="font-size: var(--fs-xs);color:' + conf + ';">(' + r.n + ' obs)</span>';
                    html += '</div>';
                });
                html += '</div>';
            }

            // Fuel rate for this regulation
            if (rates.fuel[reg] && rates.fuel[reg].ewma > 0) {
                html += '<div style="font-size: var(--fs-xs);font-weight:700;color:var(--tp-dim);margin-top: var(--space-xs);margin-bottom: var(--space-2xs);">Combustible (' + (rates.fuel[reg].unit || 'L') + '/prueba):</div>';
                html += '<div style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:var(--tp-card);border:1px solid var(--tp-border);display:inline-block;">';
                html += '<span style="color:var(--tp-dim);">' + (rates.fuel[reg].tankName || reg) + ':</span> <strong style="color:#f97316;">' + rates.fuel[reg].ewma.toFixed(1) + '</strong> ' + (rates.fuel[reg].unit || 'L');
                html += ' <span style="font-size: var(--fs-xs);color:' + (rates.fuel[reg].n >= 5 ? '#10b981' : '#f59e0b') + ';">(' + rates.fuel[reg].n + ' obs)</span>';
                html += '</div>';
            }

            html += '</div>';
        });
        html += '</div>';
    }

    // ═══════════════════════════════════════════════
    // 3. FORWARD PROJECTION (Test Plan Integration)
    // ═══════════════════════════════════════════════
    if (totalPending > 0 && hasAdaptiveData) {
        html += '<div class="tp-card" style="border-left:3px solid var(--tp-blue);">';
        html += '<div class="tp-card-title"><span>Proyeccion: Plan de Pruebas (' + totalPending + ' pendientes)</span></div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Consumo estimado para completar las pruebas pendientes del Test Plan.</div>';

        // Gas projection
        html += '<div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-amber);margin-bottom: var(--space-xs);">Gases</div>';
        var gasAlerts = [];
        invState.gases.filter(function(g) { return g.status === 'In use' && g.readings && g.readings.length > 0; }).forEach(function(g) {
            var lastPsi = g.readings[g.readings.length - 1].psi;
            var totalNeeded = 0;
            Object.keys(pendingByReg).forEach(function(reg) {
                if (rates.gas[g.formula] && rates.gas[g.formula][reg]) {
                    totalNeeded += rates.gas[g.formula][reg].ewma * pendingByReg[reg];
                }
            });
            if (totalNeeded > 0) {
                var sufficient = lastPsi >= totalNeeded;
                var pctUsed = Math.round((totalNeeded / lastPsi) * 100);
                var clr = sufficient ? (pctUsed > 70 ? '#f59e0b' : '#10b981') : '#ef4444';
                html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border-radius: var(--radius-md);border:1px solid ' + clr + '30;background:' + clr + '08;">';
                html += '<span style="font-size: var(--fs-xs);">' + g.formula + ' ' + (g.concNominal || '') + ' <span style="color:var(--tp-dim);">#' + g.controlNo + '</span></span>';
                html += '<span style="font-size: var(--fs-xs);">necesita <strong>' + totalNeeded.toFixed(0) + '</strong> / tiene <strong>' + lastPsi + '</strong> psi';
                html += ' <span style="font-weight:700;color:' + clr + ';">' + (sufficient ? 'OK' : 'INSUFICIENTE') + '</span></span>';
                html += '</div>';
                if (!sufficient) gasAlerts.push(g.formula + ' ' + (g.concNominal || ''));
            }
        });

        // Fuel projection
        var fuelRegs = Object.keys(rates.fuel).filter(function(r) { return rates.fuel[r].ewma > 0 && pendingByReg[r]; });
        if (fuelRegs.length > 0) {
            html += '<div style="font-size: var(--fs-sm);font-weight:700;color:#f97316;margin-top: var(--space-sm);margin-bottom: var(--space-xs);">Combustible</div>';
            fuelRegs.forEach(function(reg) {
                var needed = rates.fuel[reg].ewma * pendingByReg[reg];
                (invState.fuelTanks || []).filter(function(t) { return t.regulation === reg; }).forEach(function(t) {
                    var sufficient = t.currentLevel >= needed;
                    var clr = sufficient ? '#10b981' : '#ef4444';
                    html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border-radius: var(--radius-md);border:1px solid ' + clr + '30;background:' + clr + '08;">';
                    html += '<span style="font-size: var(--fs-xs);">' + t.name + '</span>';
                    html += '<span style="font-size: var(--fs-xs);">necesita <strong>' + needed.toFixed(1) + '</strong> / tiene <strong>' + t.currentLevel + '</strong> ' + (t.unit || 'L');
                    html += ' <span style="font-weight:700;color:' + clr + ';">' + (sufficient ? 'OK' : 'INSUFICIENTE') + '</span></span>';
                    html += '</div>';
                });
            });
        }

        if (gasAlerts.length > 0) {
            html += '<div style="margin-top: var(--space-sm);padding: var(--space-sm) var(--space-md);border-radius: var(--radius-lg);background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);font-size: var(--fs-xs);color:#fca5a5;">Atencion: ' + gasAlerts.join(', ') + ' no alcanzan para completar el plan.</div>';
        }
        html += '</div>';
    } else if (totalPending > 0 && !hasAdaptiveData) {
        html += '<div class="tp-card" style="border-left:3px solid var(--tp-border);"><div class="tp-card-title"><span>Proyección Plan (' + totalPending + ' pendientes)</span></div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);padding: var(--space-md);">El modelo aún no tiene suficientes datos. Conforme se liberen vehículos y se registren lecturas, las predicciones por regulación apareceran aquí.</div></div>';
    }

    // ═══════════════════════════════════════════════
    // 3.5 WEEKLY PLAN FORECAST (Mejora D)
    // ═══════════════════════════════════════════════
    var weeklyForecast = invForecastForWeeklyPlan(rates);
    if (weeklyForecast && weeklyForecast.items.length > 0) {
        var wf = weeklyForecast;
        var criticalCount = wf.items.filter(function(i) { return i.needsReorder; }).length;
        var borderColor = criticalCount > 0 ? '#ef4444' : '#10b981';
        html += '<div class="tp-card" style="border-left:3px solid ' + borderColor + ';">';
        html += '<div class="tp-card-title"><span>🗓 Forecast Semanal: ' + wf.planLabel + '</span>';
        if (criticalCount > 0) html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);background:rgba(239,68,68,0.15);color:var(--danger-text);border:1px solid rgba(239,68,68,0.3);">⚠ ' + criticalCount + ' requieren reorden</span>';
        html += '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Consumo estimado para el plan semanal aceptado (' + wf.testCount + ' pruebas). Basado en tasas EWMA aprendidas.</div>';

        // Gas forecast table
        var gasItems = wf.items.filter(function(i) { return i.type === 'gas'; });
        if (gasItems.length > 0) {
            html += '<div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-amber);margin-bottom: var(--space-xs);">Gases</div>';
            gasItems.forEach(function(item) {
                var clr = item.needsReorder ? '#ef4444' : item.pctUsage > 50 ? '#f59e0b' : '#10b981';
                html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border-radius: var(--radius-md);border:1px solid ' + clr + '30;background:' + clr + '08;flex-wrap:wrap;gap: var(--space-xs);">';
                html += '<span style="font-size: var(--fs-xs);">' + item.name + '</span>';
                html += '<div style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;">';
                html += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">Actual: <strong>' + item.currentLevel + '</strong> psi</span>';
                html += '<span style="font-size: var(--fs-xs);color:var(--tp-amber);">Uso plan: <strong>' + item.estimatedUsage.toFixed(0) + '</strong> psi</span>';
                html += '<span style="font-size: var(--fs-xs);color:' + clr + ';">Post-plan: <strong>' + item.postPlanLevel.toFixed(0) + '</strong> psi</span>';
                html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + clr + ';">' + item.recommendation + '</span>';
                html += '</div></div>';
            });
        }

        // Fuel forecast table
        var fuelItems = wf.items.filter(function(i) { return i.type === 'fuel'; });
        if (fuelItems.length > 0) {
            html += '<div style="font-size: var(--fs-sm);font-weight:700;color:#f97316;margin-top: var(--space-sm);margin-bottom: var(--space-xs);">Combustible</div>';
            fuelItems.forEach(function(item) {
                var clr = item.needsReorder ? '#ef4444' : item.pctUsage > 50 ? '#f59e0b' : '#10b981';
                html += '<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border-radius: var(--radius-md);border:1px solid ' + clr + '30;background:' + clr + '08;flex-wrap:wrap;gap: var(--space-xs);">';
                html += '<span style="font-size: var(--fs-xs);">' + item.name + '</span>';
                html += '<div style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;">';
                html += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">Actual: <strong>' + item.currentLevel + '</strong> ' + (item.unit || 'L') + '</span>';
                html += '<span style="font-size: var(--fs-xs);color:var(--tp-amber);">Uso plan: <strong>' + item.estimatedUsage.toFixed(1) + '</strong> ' + (item.unit || 'L') + '</span>';
                html += '<span style="font-size: var(--fs-xs);color:' + clr + ';">Post-plan: <strong>' + item.postPlanLevel.toFixed(1) + '</strong> ' + (item.unit || 'L') + '</span>';
                html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + clr + ';">' + item.recommendation + '</span>';
                html += '</div></div>';
            });
        }

        // Export button
        html += '<div style="margin-top: var(--space-sm);display:flex;gap: var(--space-sm);">';
        html += '<button onclick="invExportWeeklyForecast()" class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);">📤 Exportar CSV</button>';
        html += '</div>';
        html += '</div>';
    }

    // ═══════════════════════════════════════════════
    // 4. INDIVIDUAL GAS PREDICTIONS
    // ═══════════════════════════════════════════════
    if (gases.length === 0) {
        html += '<div class="tp-card" style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Necesitas al menos 2 lecturas en cilindros activos para ver predicciones individuales.</div>';
    } else {
        html += '<div class="tp-card"><div class="tp-card-title"><span>Estado Individual de Cilindros</span></div>';
        var predictions = gases.map(function(g) {
            var rdgs = g.readings;
            var first = rdgs[0]; var last = rdgs[rdgs.length - 1];
            var daysDiff = Math.max(1, Math.round((new Date(last.date) - new Date(first.date)) / (1000 * 60 * 60 * 24)));
            var psiDrop = first.psi - last.psi;
            var dailyRate = psiDrop / daysDiff;

            // Use adaptive rate if available, otherwise fallback to linear
            var adaptiveRateLabel = '';
            var adaptivePsiPerTest = 0;
            if (rates.gas[g.formula]) {
                var regRates = rates.gas[g.formula];
                var regs = Object.keys(regRates);
                if (regs.length > 0) {
                    // Weighted average across regulations based on pending tests
                    var totalW = 0; var sumW = 0;
                    regs.forEach(function(r) {
                        var w = pendingByReg[r] || regTestCounts[r] || 1;
                        sumW += regRates[r].ewma * w;
                        totalW += w;
                    });
                    adaptivePsiPerTest = totalW > 0 ? sumW / totalW : 0;
                    adaptiveRateLabel = regs.map(function(r) {
                        return r + ': ' + regRates[r].ewma.toFixed(1);
                    }).join(', ');
                }
            }

            // Estimate tests remaining
            var testsRemaining = adaptivePsiPerTest > 0 ? Math.floor(last.psi / adaptivePsiPerTest) : 0;
            var weeklyRate = dailyRate * 7;
            var daysLeft = dailyRate > 0 ? Math.round(last.psi / dailyRate) : 999;
            var emptyDate = new Date(); emptyDate.setDate(emptyDate.getDate() + daysLeft);
            var pctLeft = first.psi > 0 ? Math.round((last.psi / first.psi) * 100) : 0;

            return { g: g, dailyRate: dailyRate, weeklyRate: weeklyRate, daysLeft: daysLeft, emptyDate: emptyDate, pctLeft: pctLeft, adaptivePsiPerTest: adaptivePsiPerTest, adaptiveRateLabel: adaptiveRateLabel, testsRemaining: testsRemaining, lastPsi: last.psi, readings: rdgs.length };
        }).sort(function(a, b) { return a.daysLeft - b.daysLeft; });

        predictions.forEach(function(p) {
            var g = p.g;
            var borderClr = p.daysLeft < 14 ? '#ef4444' : p.daysLeft < 30 ? '#f59e0b' : '#10b981';
            html += '<div style="padding: var(--space-md);margin-bottom: var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-xl);border-left:3px solid ' + borderClr + ';background:var(--tp-card);">';
            html += '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-xs);">';
            html += '<div><span style="font-weight:700;font-size: var(--fs-sm);">' + g.formula + ' ' + (g.concNominal || '') + '</span> <span style="font-size: var(--fs-xs);color:var(--tp-dim);">#' + g.controlNo + ' (' + (g.zone || '?') + ')</span></div>';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + borderClr + ';">' + (p.daysLeft > 365 ? '>1 año' : '~' + p.daysLeft + ' días') + '</span>';
            html += '</div>';
            html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(85px,1fr));gap: var(--space-xs);margin-top: var(--space-sm);">';
            html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">Actual:</span> <strong>' + p.lastPsi + ' psi</strong></div>';
            html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">psi/dia:</span> <strong>' + p.dailyRate.toFixed(1) + '</strong></div>';
            html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">psi/sem:</span> <strong>' + p.weeklyRate.toFixed(0) + '</strong></div>';
            if (p.adaptivePsiPerTest > 0) {
                html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">psi/prueba:</span> <strong style="color:#a78bfa;">' + p.adaptivePsiPerTest.toFixed(1) + '</strong></div>';
                html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">Pruebas rest.:</span> <strong style="color:var(--tp-amber);">' + p.testsRemaining + '</strong></div>';
            }
            html += '<div style="font-size: var(--fs-xs);"><span style="color:var(--tp-dim);">Vacio:</span> <strong>' + (p.daysLeft > 365 ? '>1 ano' : p.emptyDate.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })) + '</strong></div>';
            html += '</div>';
            // Per-regulation breakdown
            if (p.adaptiveRateLabel) {
                html += '<div style="font-size: var(--fs-xs);color:#a78bfa;margin-top: var(--space-2xs);">Tasa adaptativa: ' + p.adaptiveRateLabel + ' psi/prueba</div>';
            }
            html += '<div class="tp-bar" style="width:100%;margin-top: var(--space-xs);height:6px;"><div class="tp-bar-fill" style="width:' + p.pctLeft + '%;background:' + (p.pctLeft < 15 ? '#ef4444' : p.pctLeft < 30 ? '#f59e0b' : '#10b981') + ';"></div></div>';
            html += '</div>';
        });
        html += '</div>';
    }

    // ═══════════════════════════════════════════════
    // 5. FUEL PREDICTIONS
    // ═══════════════════════════════════════════════
    var fuelTanks = invState.fuelTanks || [];
    var fuelWithReadings = fuelTanks.filter(function(t) { return t.readings && t.readings.length >= 1; });
    if (fuelWithReadings.length > 0) {
        html += '<div class="tp-card"><div class="tp-card-title"><span>Predicción Combustible</span></div>';
        fuelWithReadings.forEach(function(t) {
            var rdgs = t.readings;
            var last = rdgs[rdgs.length - 1];
            var pct = t.capacity > 0 ? Math.round((last.level / t.capacity) * 100) : 0;
            var dailyRate = 0; var daysLeft = 999;
            if (rdgs.length >= 2) {
                var first = rdgs[0];
                var daysDiff = Math.max(1, Math.round((new Date(last.date) - new Date(first.date)) / (1000 * 60 * 60 * 24)));
                var drop = first.level - last.level;
                dailyRate = drop / daysDiff;
                daysLeft = dailyRate > 0 ? Math.round(last.level / dailyRate) : 999;
            }
            var adaptiveFuelPerTest = (t.regulation && rates.fuel[t.regulation]) ? rates.fuel[t.regulation].ewma : 0;
            var testsRemaining = adaptiveFuelPerTest > 0 ? Math.floor(last.level / adaptiveFuelPerTest) : 0;
            var clr = daysLeft < 14 ? '#ef4444' : daysLeft < 30 ? '#f59e0b' : '#10b981';
            html += '<div style="padding: var(--space-sm);margin-bottom: var(--space-xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);border-left:3px solid ' + clr + ';background:var(--tp-card);">';
            html += '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;">';
            html += '<div><strong>' + t.name + '</strong> <span style="font-size: var(--fs-xs);color:var(--tp-dim);">(' + (t.regulation || t.fuelType || '') + ')</span></div>';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + clr + ';">' + (daysLeft > 365 ? '>1 ano' : '~' + daysLeft + ' dias') + '</span>';
            html += '</div>';
            html += '<div style="display:flex;gap: var(--space-md);font-size: var(--fs-xs);margin-top: var(--space-xs);flex-wrap:wrap;">';
            html += '<span>Nivel: <strong>' + last.level + '/' + t.capacity + ' ' + (t.unit || 'L') + '</strong></span>';
            if (dailyRate > 0) html += '<span>' + (t.unit || 'L') + '/dia: <strong>' + dailyRate.toFixed(1) + '</strong></span>';
            if (dailyRate > 0) html += '<span>' + (t.unit || 'L') + '/sem: <strong>' + (dailyRate * 7).toFixed(1) + '</strong></span>';
            if (adaptiveFuelPerTest > 0) {
                html += '<span style="color:#f97316;">' + (t.unit || 'L') + '/prueba: <strong>' + adaptiveFuelPerTest.toFixed(1) + '</strong></span>';
                html += '<span style="color:var(--tp-amber);">Pruebas rest.: <strong>' + testsRemaining + '</strong></span>';
            }
            html += '</div>';
            html += '<div class="tp-bar" style="width:100%;margin-top: var(--space-xs);height:6px;"><div class="tp-bar-fill" style="width:' + pct + '%;background:' + _invLevelColor(pct) + ';"></div></div>';
            html += '</div>';
        });
        html += '</div>';
    }

    el.innerHTML = html;
}

// ══════════════════════════════════════════════════
// EXPORT / IMPORT
// ══════════════════════════════════════════════════
function invExportGases() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(invState, null, 2)], {type:'application/json'}));
    a.download = 'kia_inventory_' + localToday() + '.json';
    a.click();
}
function invImportGases() { document.getElementById('inv-import-file').click(); }
function invHandleImport(event) {
    var f = event.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function(e) {
        try {
            var data = JSON.parse(e.target.result);
            if (data.gases) invState.gases = data.gases;
            if (data.equipment) invState.equipment = data.equipment;
            if (data.zones) invState.zones = data.zones;
            if (data.usageLog) invState.usageLog = data.usageLog;
            if (data.fuelTanks) invState.fuelTanks = data.fuelTanks;
            invSave(); invPreloadData(); invRender(); invUpdateBadges();
            showToast('Importado: ' + (invState.gases.length) + ' gases, ' + (invState.equipment.length) + ' equipos', 'success');
        } catch(err) { showToast('Error: ' + err.message, 'error'); }
    };
    r.readAsText(f);
    event.target.value = '';
}


// ══════════════════════════════════════════════════
// INVENTORY: CASCADE USAGE LOGGING
// ══════════════════════════════════════════════════
// opts.skipSave: el llamador (cascada de liberación) hace un único invSave al final
function invLogTestUsage(vehicle, opts) {
    if (!vehicle) return;
    var date = localToday();
    var regulation = vehicle.configCode ? vehicle.configCode.split(' ')[0] : '';

    // Capture specific cylinders "In use" with full traceability
    var inUseCylinders = invState.gases.filter(function(g) { return g.status === 'In use'; });
    var cylinderSnapshot = inUseCylinders.map(function(g) {
        var lastPsi = (g.readings && g.readings.length > 0) ? g.readings[g.readings.length - 1].psi : null;
        return {
            id: g.id,
            controlNo: g.controlNo,
            formula: g.formula,
            lotNumber: g.lotNumber || '',
            supplier: g.supplier || '',
            concNominal: g.concNominal || '',
            psi: lastPsi,
            validUntil: g.validUntil || ''
        };
    });

    // PSI snapshot (maintain backward compatibility for consumption rate calc)
    var psiSnapshot = {};
    inUseCylinders.forEach(function(g) {
        if (g.readings && g.readings.length > 0) {
            psiSnapshot[g.formula] = g.readings[g.readings.length - 1].psi;
        }
    });

    // Snapshot fuel levels for matching regulation
    var fuelSnapshot = {};
    (invState.fuelTanks || []).forEach(function(t) {
        if (t.regulation === regulation || !t.regulation) {
            fuelSnapshot[t.id] = t.currentLevel;
        }
    });

    // v15.9: modelo fresco ANTES de registrar esta prueba (aprende de lo anterior; esta
    // prueba entra al aprendizaje cuando lleguen las siguientes lecturas manuales)
    var model = invUpdateConsumptionModel();
    var typeRates = (model.perType && model.perType[regulation]) || null;

    var entry = {
        date: date,
        vin: vehicle.vin || '',
        configCode: vehicle.configCode || '',
        purpose: vehicle.purpose || '',
        regulation: regulation,
        cycle: (vehicle.testData && vehicle.testData.preconditioning && vehicle.testData.preconditioning.cycle) || '',
        timestamp: new Date().toISOString(),
        cylinders: cylinderSnapshot,
        psiSnap: psiSnapshot,
        fuelSnap: fuelSnapshot
    };

    // [V7-A2 → v15.9] Descuento de PSI APRENDIDO por tipo de prueba (regulación) y fórmula.
    // Fallback INV_PSI_FALLBACK (50) mientras n=0. Un estimado de 0 es legítimo ("este gas
    // no se consume en este tipo de prueba") y no genera lectura.
    var gasDeducted = {};
    inUseCylinders.forEach(function(g) {
        if (g.readings && g.readings.length > 0) {
            var lastReading = g.readings[g.readings.length - 1];
            var currentPsi = lastReading.psi;
            if (typeof currentPsi === 'number' && currentPsi > 0) {
                var learned = typeRates && typeRates.gases[g.formula] && typeRates.gases[g.formula].n > 0;
                var psiDeduct = Math.max(0, Math.round(learned ? typeRates.gases[g.formula].est : INV_PSI_FALLBACK));
                gasDeducted[g.formula] = psiDeduct;
                if (psiDeduct === 0) return;
                var newPsi = Math.max(0, currentPsi - psiDeduct);
                g.readings.push({
                    date: date,
                    psi: newPsi,
                    note: 'Auto-deducción por prueba (' + psiDeduct + ' psi ' + (learned ? 'aprendido' : 'estimado') + ') VIN:' + (vehicle.vin || '').slice(-4),
                    auto: true
                });
                // [v23.2] Antes: `g.initialPsi || 2200` (un 2200 mágico en vez de
                // INV_PSI_NOMINAL_FALLBACK) y un umbral de 25% inventado aquí — una de
                // las cinco definiciones de "está bajo" que convivían con 10/15/30% y
                // con PSI absolutos. `invGasLevel`/`invGasIsLow` son LA definición y ya
                // resuelven la nominal (declarada, o el máximo histórico).
                var lvl = invGasLevel(g);
                if (invGasIsLow(g)) {
                    showToast(g.formula + ' #' + g.controlNo + ' al ' + Math.round(lvl.pct) + '% - Considere reemplazo', 'warning');
                    if (typeof emitEvent === 'function') emitEvent('inventory:lowGas', { gas: g, pct: lvl.pct });
                }
            }
        }
    });
    entry.gasDeducted = gasDeducted;
    // v21.1: la auto-deducción de gas ahora se audita, como ya hacía su gemela de
    // combustible (`fuel_auto_deduct`). Descontar inventario sin dejar rastro era el
    // único movimiento de existencias invisible en el historial de cambios.
    var _gasDedList = Object.keys(gasDeducted).filter(function(k) { return gasDeducted[k] > 0; });
    if (_gasDedList.length && typeof auditLog === 'function') {
        auditLog('inv', 'gas_auto_deduct', { type: 'reading', label: (vehicle.vin || vehicle.id || '') },
                 _gasDedList.map(function(k) { return k + ' −' + gasDeducted[k] + ' psi'; }).join(', ') +
                 ' · prueba ' + regulation);
    }

    // v15.9: AUTO-DESCUENTO DE GASOLINA al tanque de la regulación de la prueba (el de
    // registro más reciente con nivel > 0 — resuelve tanques duplicados orden anterior/actual).
    var fuelDeducted = null;
    var tankCandidates = (invState.fuelTanks || []).filter(function(t) {
        return t.regulation === regulation && (t.currentLevel || 0) > 0;
    });
    if (tankCandidates.length) {
        // [3.11.0] Con varios tambos de la misma gasolina, el ABIERTO es del que se está
        // sirviendo; si no hay uno abierto, el de registro más reciente (como antes).
        // [3.11.0] Un tambo antes que un total anterior (el total solo, si el tipo no tiene tambos).
        if (tankCandidates.some(function(t) { return !invFuelIsLegacyTotal(t); })) tankCandidates = tankCandidates.filter(function(t) { return !invFuelIsLegacyTotal(t); });
        tankCandidates.sort(function(a, b) {
            var ao = a.fuelStatus === 'Abierto' ? 0 : 1, bo = b.fuelStatus === 'Abierto' ? 0 : 1;
            if (ao !== bo) return ao - bo;
            return String(b.regDate || '').localeCompare(String(a.regDate || ''));
        });
        var tank = tankCandidates[0];
        var fuelLearned = typeRates && typeRates.fuelL && typeRates.fuelL.n > 0;
        var liters = Math.round((fuelLearned ? typeRates.fuelL.est : INV_FUEL_FALLBACK_L) * 10) / 10;
        if (liters > 0) {
            tank.currentLevel = Math.max(0, Math.round((tank.currentLevel - liters) * 10) / 10);
            if (!tank.readings) tank.readings = [];
            tank.readings.push({
                date: date,
                level: tank.currentLevel,
                auto: true,
                note: 'Auto-descuento por prueba (' + liters + ' L ' + (fuelLearned ? 'aprendido' : 'estimado') + ') VIN:' + (vehicle.vin || '').slice(-4)
            });
            fuelDeducted = { tankId: tank.id, tankName: tank.name, liters: liters, learned: !!fuelLearned };
            if (typeof auditLog === 'function') {
                auditLog('inv', 'fuel_auto_deduct', { type: 'fuel', id: tank.id, label: tank.name },
                    liters + ' L (' + (fuelLearned ? 'aprendido' : 'estimado inicial') + ') · VIN ' + (vehicle.vin || ''));
            }
        }
    }
    entry.fuelDeducted = fuelDeducted;

    invState.usageLog.push(entry);

    // Keep log manageable
    if (invState.usageLog.length > 3000) invState.usageLog = invState.usageLog.slice(-2000);
    if (typeof emitEvent === 'function') emitEvent('inventory:consumption', { regulation: regulation, gasDeducted: gasDeducted, fuelDeducted: fuelDeducted });
    if (!(opts && opts.skipSave)) invSave();
}

// ══════════════════════════════════════════════════
// GAS LOT → TEST TRACEABILITY
// ══════════════════════════════════════════════════

/** [3.52.0] Los registros de uso, con los archivados que ya se trajeron. */
function _invUsageAll() { return typeof invArchUsage === 'function' ? invArchUsage() : (invState.usageLog || []); }

// Find all tests where a specific cylinder was used
function invTraceByGas(gasId) {
    return _invUsageAll().filter(function(entry) {
        if (!entry.cylinders) return false;
        return entry.cylinders.some(function(c) { return c.id === gasId; });
    });
}

// Find all tests linked to a specific lot number
function invTraceByLot(lotNumber) {
    if (!lotNumber) return [];
    var lot = lotNumber.trim().toLowerCase();
    return _invUsageAll().filter(function(entry) {
        if (!entry.cylinders) return false;
        return entry.cylinders.some(function(c) { return (c.lotNumber || '').toLowerCase() === lot; });
    });
}

// Find which cylinders were used for a specific VIN
function invTraceByVin(vin) {
    if (!vin) return [];
    var vinUp = vin.trim().toUpperCase();
    return _invUsageAll().filter(function(entry) {
        return (entry.vin || '').toUpperCase().indexOf(vinUp) !== -1 && entry.cylinders;
    });
}

// Traceability tab renderer
function invRenderTrace(el) {
    var html = '<div class="tp-card" style="margin-bottom: var(--space-md);">' +
        '<div class="tp-card-title"><span>🔗 Trazabilidad Gas ↔ Prueba</span></div>' +
        '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;align-items:flex-end;">' +
        '<div style="flex:1;min-width:140px;">' +
        '<label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;display:block;margin-bottom: var(--space-2xs);">Buscar por</label>' +
        '<select id="inv-trace-mode" data-chips onchange="invTraceSearch()" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);">' +
        '<option value="gas">Cilindro</option><option value="lot">No. Lote</option><option value="vin">VIN</option></select></div>' +
        '<div style="flex:2;min-width:200px;" id="inv-trace-input-wrap">' +
        '<label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;display:block;margin-bottom: var(--space-2xs);">Valor</label>' +
        '<input id="inv-trace-q" aria-label="Buscar en trazabilidad" placeholder="Escribe para buscar..." onkeyup="invTraceSearch()" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);">' +
        '</div>' +
        '<button onclick="invTraceSearch()" class="tp-btn tp-btn-primary" style="padding: var(--space-sm) var(--space-lg);">Buscar</button>' +
        '</div></div>' +
        '<div id="inv-trace-results" style="font-size:12px;"></div>';

    // Also show gas dropdown for "gas" mode
    html += '<div id="inv-trace-gas-select" style="display:none;margin-bottom: var(--space-sm);">' +
        '<select id="inv-trace-gas-id" onchange="invTraceSearch()" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);">' +
        '<option value="">— Seleccionar cilindro —</option>';
    invState.gases.forEach(function(g) {
        html += '<option value="' + g.id + '">' + g.controlNo + ' — ' + g.formula + (g.lotNumber ? ' (Lote: ' + g.lotNumber + ')' : '') + '</option>';
    });
    html += '</select></div>';

    el.innerHTML = html;

    // Wire up mode switching to show/hide gas dropdown
    var modeEl = document.getElementById('inv-trace-mode');
    if (modeEl) {
        modeEl.addEventListener('change', function() {
            var gasSelect = document.getElementById('inv-trace-gas-select');
            var inputWrap = document.getElementById('inv-trace-input-wrap');
            if (this.value === 'gas') {
                gasSelect.style.display = 'block';
                inputWrap.style.display = 'none';
            } else {
                gasSelect.style.display = 'none';
                inputWrap.style.display = 'block';
                document.getElementById('inv-trace-q').placeholder = this.value === 'lot' ? 'Número de lote...' : 'VIN completo o parcial...';
            }
        });
        // Trigger initial state
        modeEl.dispatchEvent(new Event('change'));
    }
}

function invTraceSearch() {
    var mode = document.getElementById('inv-trace-mode').value;
    var results = [];

    if (mode === 'gas') {
        var gasId = document.getElementById('inv-trace-gas-id').value;
        if (gasId) results = invTraceByGas(gasId);
    } else if (mode === 'lot') {
        var lot = document.getElementById('inv-trace-q').value;
        if (lot.trim()) results = invTraceByLot(lot);
    } else {
        var vin = document.getElementById('inv-trace-q').value;
        if (vin.trim()) results = invTraceByVin(vin);
    }

    var el = document.getElementById('inv-trace-results');
    if (!el) return;

    if (results.length === 0) {
        el.innerHTML = '<div class="tp-card" style="text-align:center;padding: var(--space-xl);color:var(--muted);">Sin resultados' + (mode === 'gas' && !document.getElementById('inv-trace-gas-id').value ? ' — selecciona un cilindro' : '') + '</div>' + _invTraceMore();
        return;
    }

    var html = '<div style="margin-bottom: var(--space-sm);font-weight:600;color:var(--accent-results);">' + results.length + ' prueba' + (results.length !== 1 ? 's' : '') + ' encontrada' + (results.length !== 1 ? 's' : '') + '</div>';

    results.sort(function(a, b) { return (b.timestamp || b.date || '').localeCompare(a.timestamp || a.date || ''); });

    results.forEach(function(entry) {
        html += '<div class="tp-card" style="padding: var(--space-md) var(--space-md);margin-bottom: var(--space-sm);">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-weight:600;">VIN: ' + (entry.vin || '?') + '</span>' +
            '<span style="font-size: var(--fs-xs);color:var(--muted);">' + (entry.date || (entry.timestamp || '').slice(0,10)) + '</span></div>' +
            '<div style="font-size: var(--fs-sm);color:var(--muted);margin-top: var(--space-2xs);">Config: ' + (entry.configCode || '?') + ' · ' + (entry.purpose || '') + '</div>';

        // Show cylinders
        if (entry.cylinders && entry.cylinders.length > 0) {
            html += '<div style="margin-top: var(--space-sm);display:flex;flex-wrap:wrap;gap: var(--space-xs);">';
            entry.cylinders.forEach(function(c) {
                var highlight = '';
                if (mode === 'gas' && c.id === document.getElementById('inv-trace-gas-id').value) highlight = 'border:2px solid #0f766e;';
                if (mode === 'lot' && (c.lotNumber || '').toLowerCase() === (document.getElementById('inv-trace-q').value || '').trim().toLowerCase()) highlight = 'border:2px solid #0f766e;';
                html += '<div style="background:#f0fdf4;border-radius: var(--radius-lg);padding: var(--space-xs) var(--space-sm);font-size: var(--fs-xs);' + highlight + '">' +
                    '<strong>' + c.controlNo + '</strong> ' + c.formula +
                    (c.lotNumber ? ' <span style="color:var(--accent-results);">Lote: ' + c.lotNumber + '</span>' : '') +
                    (c.psi !== null ? ' · ' + c.psi + ' PSI' : '') +
                    '</div>';
            });
            html += '</div>';
        }

        html += '</div>';
    });

    el.innerHTML = html + _invTraceMore();
}
function _invTraceMore() { return typeof invArchTraceHTML === 'function' ? invArchTraceHTML() : ''; }

// ══════════════════════════════════════════════════
// ACTIVE PREDICTION ENGINE — Consumption Rate Calculator
// ══════════════════════════════════════════════════
// v15.9 — Fallbacks del modelo de consumo (mientras no hay aprendizaje suficiente, n=0)
var INV_PSI_FALLBACK = 50;    // PSI/prueba (mismo valor que el descuento fijo histórico)
var INV_FUEL_FALLBACK_L = 15; // L de gasolina/prueba

function invCalcConsumptionRates() {
    var rates = { gas: {}, fuel: {}, lastCalc: new Date().toISOString(), dataPoints: 0 };
    var log = invState.usageLog || [];
    if (log.length === 0) return rates;

    var ALPHA = 0.3; // EWMA weight for newest observation

    // ── GAS RATES: correlate readings with test events ──
    var gasFormulas = {};
    invState.gases.forEach(function(g) {
        if (g.status !== 'In use' || !g.readings || g.readings.length < 2) return;
        if (!gasFormulas[g.formula]) gasFormulas[g.formula] = [];
        gasFormulas[g.formula].push(g);
    });

    Object.keys(gasFormulas).forEach(function(formula) {
        var formulaLog = log.filter(function(l) {
            // Backward compat: old entries have gasFormula, new entries have cylinders[]
            if (l.gasFormula) return l.gasFormula === formula;
            if (l.formulas) return l.formulas.indexOf(formula) >= 0;   // [3.52.0] ya archivada: solo dice qué gases
            if (l.cylinders) return l.cylinders.some(function(c) { return c.formula === formula; });
            return false;
        });
        if (formulaLog.length === 0) return;

        // Use primary cylinder for rate calc.
        // v15.9: SOLO lecturas manuales — las lecturas auto (descuento por prueba) generan
        // drops sintéticos que envenenan el aprendizaje. Las caídas entre lecturas manuales
        // sí reflejan consumo real aunque en medio haya lecturas auto.
        var g = gasFormulas[formula][0];
        var readings = (g.readings || []).filter(function(r) { return !r.auto; })
            .slice().sort(invReadingCmp);
        if (readings.length < 2) return;

        // EWMA en línea, cronológico. est[reg] = estimado vigente (para reparto proporcional
        // en días con tipos mezclados); bootstrap = INV_PSI_FALLBACK.
        var est = {};
        var getEst = function(reg) { return est[reg] !== undefined ? est[reg] : INV_PSI_FALLBACK; };
        var pushObs = function(reg, ppt, cnt, d1, d2) {
            if (!rates.gas[formula]) rates.gas[formula] = {};
            if (!rates.gas[formula][reg]) rates.gas[formula][reg] = { obs: [], ewma: 0, n: 0 };
            var r = rates.gas[formula][reg];
            r.obs.push({ ppt: ppt, cnt: cnt, d1: d1, d2: d2 });
            est[reg] = (r.n === 0) ? ppt : (ALPHA * ppt + (1 - ALPHA) * est[reg]);
            r.ewma = est[reg];
            r.n += cnt;
            rates.dataPoints += cnt;
        };

        for (var i = 0; i < readings.length - 1; i++) {
            var d1 = readings[i].date;
            var d2 = readings[i + 1].date;
            // [3.16.0] Una prueba del día D cuenta a mediodía: cae entre la lectura de la mañana
            // y la de la tarde de ese día, y en UN solo tramo (antes, con los dos extremos
            // incluidos, una prueba del día de la lectura se contaba en dos tramos seguidos).
            var t1 = invReadingDays(readings[i]), t2 = invReadingDays(readings[i + 1]);
            var psiDrop = readings[i].psi - readings[i + 1].psi;
            // v15.9: drop de 0 CON pruebas en medio = observación legítima de consumo cero
            // ("este gas no se usa en este tipo de prueba") — antes se descartaba y el gas
            // sin consumo seguía descontando el fallback de 50. Negativo = recarga, se omite.
            if (psiDrop < 0) continue;

            var testsBetween = formulaLog.filter(function(l) {
                var tt = Date.parse(String(l.date || '').slice(0, 10) + 'T12:00:00Z') / 86400000;
                return tt > t1 && tt <= t2;
            });
            if (testsBetween.length === 0) continue;

            // Group by regulation
            var regCounts = {};
            testsBetween.forEach(function(l) {
                var reg = l.regulation || 'General';
                regCounts[reg] = (regCounts[reg] || 0) + 1;
            });
            var totalTests = testsBetween.length;
            var regKeys = Object.keys(regCounts);

            if (regKeys.length === 1) {
                // Un solo tipo — medición directa
                pushObs(regKeys[0], psiDrop / totalTests, totalTests, d1, d2);
            } else {
                // Tipos mezclados — reparto proporcional a los estimados vigentes
                // (la suma de las porciones cierra exactamente con el drop observado)
                var sumW = 0;
                regKeys.forEach(function(reg) { sumW += regCounts[reg] * getEst(reg); });
                regKeys.forEach(function(reg) {
                    var share = sumW > 0
                        ? psiDrop * (regCounts[reg] * getEst(reg)) / sumW
                        : psiDrop / regKeys.length;
                    pushObs(reg, share / regCounts[reg], regCounts[reg], d1, d2);
                });
            }
        }
    });

    // ── FUEL RATES: correlate fuel readings with test events ──
    (invState.fuelTanks || []).forEach(function(t) {
        if (!t.readings || !t.regulation) return;
        // v15.9: solo lecturas manuales (las auto del descuento por prueba no enseñan nada nuevo)
        var readings = t.readings.filter(function(r) { return !r.auto; })
            .slice().sort(function(a, b) { return a.date.localeCompare(b.date); });
        if (readings.length < 2) return;
        var reg = t.regulation;

        // Deduplicate tests by date+vin (one release = one fuel usage)
        var regTests = log.filter(function(l) { return l.regulation === reg; });
        var uniqueTests = [];
        var seen = {};
        regTests.forEach(function(l) {
            var key = l.date + '|' + l.vin;
            if (!seen[key]) { seen[key] = true; uniqueTests.push(l); }
        });

        if (!rates.fuel[reg]) rates.fuel[reg] = { obs: [], ewma: 0, n: 0, unit: t.unit || 'L', tankName: t.name };

        for (var i = 0; i < readings.length - 1; i++) {
            var d1 = readings[i].date;
            var d2 = readings[i + 1].date;
            var levelDrop = readings[i].level - readings[i + 1].level;
            if (levelDrop < 0) continue; // negativo = recarga; 0 con pruebas = consumo cero legítimo

            var testsBetween = uniqueTests.filter(function(l) { return l.date >= d1 && l.date <= d2; });
            if (testsBetween.length === 0) continue;

            rates.fuel[reg].obs.push({ fpt: levelDrop / testsBetween.length, cnt: testsBetween.length, d1: d1, d2: d2 });
        }

        // EWMA for fuel
        if (rates.fuel[reg].obs.length > 0) {
            rates.fuel[reg].obs.sort(function(a, b) { return a.d1.localeCompare(b.d1); });
            var ewma = rates.fuel[reg].obs[0].fpt;
            for (var j = 1; j < rates.fuel[reg].obs.length; j++) {
                ewma = ALPHA * rates.fuel[reg].obs[j].fpt + (1 - ALPHA) * ewma;
            }
            rates.fuel[reg].ewma = ewma;
            rates.fuel[reg].n = rates.fuel[reg].obs.reduce(function(s, v) { return s + v.cnt; }, 0);
            rates.dataPoints += rates.fuel[reg].n;
        }
    });

    return rates;
}

// v15.9 — Modelo de consumo persistido en invState.consumption. Es un CACHE DETERMINISTA
// derivado de usageLog + readings (ambos ya sincronizados): cada dispositivo lo recomputa
// tras capturas/pruebas/pull — nunca se mergea. Consumidores: descuento por prueba
// (invLogTestUsage), predicción (invForecastGasNeeds), tablero HOY y alertas del Panel.
function invUpdateConsumptionModel() {
    var rates = invCalcConsumptionRates();
    var perType = {};
    Object.keys(rates.gas).forEach(function(formula) {
        Object.keys(rates.gas[formula]).forEach(function(reg) {
            var r = rates.gas[formula][reg];
            if (!perType[reg]) perType[reg] = { gases: {}, fuelL: null };
            perType[reg].gases[formula] = { est: Math.round(r.ewma * 10) / 10, n: r.n };
        });
    });
    Object.keys(rates.fuel).forEach(function(reg) {
        var r = rates.fuel[reg];
        if (r.n === 0) return;
        if (!perType[reg]) perType[reg] = { gases: {}, fuelL: null };
        perType[reg].fuelL = { est: Math.round(r.ewma * 10) / 10, n: r.n, unit: r.unit || 'L', tankName: r.tankName || '' };
    });
    invState.consumption = {
        perType: perType,
        updatedAt: new Date().toISOString(),
        dataPoints: rates.dataPoints,
        version: 1
    };
    return invState.consumption;
}

// ══════════════════════════════════════════════════
// INVENTORY: FUEL MANAGEMENT
// ══════════════════════════════════════════════════
function invRenderFuel(el) {
    if (!invState.fuelTanks) invState.fuelTanks = [];
    var tanks = invState.fuelTanks;

    var html = '<div class="tp-card"><div class="tp-card-title" data-help="inv-fuel-help"><span>Combustible de Referencia</span>';
    html += '<button class="tp-btn tp-btn-primary" onclick="invAddFuelTank()" style="font-size: var(--fs-sm);">+ Agregar Tambo</button></div>';

    if (tanks.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Sin tambos registrados. Agrega tus tambos de gasolina, diesel, etc.</div>';
    } else {
        tanks.forEach(function(t) {
            var pct = t.capacity > 0 ? Math.round((t.currentLevel / t.capacity) * 100) : 0;
            var clr = _invLevelColor(pct);
            html += '<div style="padding: var(--space-md);margin-bottom: var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-xl);border-left:3px solid ' + clr + ';background:var(--tp-card);">';
            html += '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-xs);">';
            html += '<div><span style="font-weight:700;font-size:12px;">' + escapeHtml(t.name || '') + '</span>' +
                (invFuelIsLegacyTotal(t) ? ' <span class="u-chip u-chip--info" title="Lo que había de este tipo entre todos sus tambos, antes de registrarlos uno por uno. Cuenta solo mientras su tipo no tenga tambos.">Total anterior · no es un tambo</span>'
                    : (t.pos ? ' <span class="u-chip">' + escapeHtml(t.pos) + '</span>' : ' <span class="u-chip u-chip--warn">sin lugar en el cuarto</span>'));
            html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + (t.fuelType||'') + ' | ' + (t.octane||'') + ' | ' + (t.supplier||'') + '</div></div>';
            html += '<div style="display:flex;gap: var(--space-sm);align-items:center;">';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + clr + ';">' + t.currentLevel + '/' + t.capacity + ' ' + (t.unit||'L') + ' (' + pct + '%)</span>';
            html += '<button class="tp-btn tp-btn-ghost" onclick="invEditFuelTank(\x27' + t.id + '\x27)" style="font-size: var(--fs-sm);" title="Editar" aria-label="Editar tanque">\u270F</button>';
            html += '<button class="tp-btn tp-btn-ghost" onclick="invFuelReading(\x27' + t.id + '\x27)" style="font-size: var(--fs-sm);" title="Registrar lectura" aria-label="Registrar lectura de nivel">\u{1F4CF}</button>';
            html += '</div></div>';
            // Progress bar
            html += '<div class="tp-bar" style="width:100%;margin-top: var(--space-xs);height:8px;"><div class="tp-bar-fill" style="width:' + pct + '%;background:' + clr + ';"></div></div>';
            // Readings mini history
            if (t.readings && t.readings.length > 0) {
                html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-xs);">Ultimas: ' + t.readings.slice(-5).map(function(r){return r.date + ': ' + r.level + (t.unit||'L');}).join(' | ') + '</div>';
            }
            html += '</div>';
        });
    }
    html += '</div>';
    el.innerHTML = html;
}

/**
 * [v21.1] Las regulaciones como lista cerrada. `regulation` es la LLAVE con la que
 * `invLogTestUsage` decide de qué tanque descontar la gasolina de una prueba: en texto
 * libre, un espacio o un guion de más rompía el descuento sin decir nada. Se ofrecen los
 * perfiles reales de la app y se conserva como opción lo que el tanque ya tuviera escrito,
 * para no perder de vista un valor viejo que no empate con ningún perfil.
 */
function _invRegulationSelectHTML(id, actual) {
    var nombres = [];
    try {
        var reg = (typeof loadRegulations === 'function') ? loadRegulations() : null;
        (reg && reg.profiles ? reg.profiles : []).forEach(function(p) { if (p && p.name) nombres.push(p.name); });
    } catch (e) {}
    if (actual && nombres.indexOf(actual) === -1) nombres.unshift(actual);   // valor heredado
    var h = '<select id="' + id + '" class="tp-select" style="width:100%;">';
    h += '<option value=""' + (actual ? '' : ' selected') + '>— Sin regulación —</option>';
    nombres.forEach(function(n) {
        h += '<option value="' + escapeHtml(n) + '"' + (n === actual ? ' selected' : '') + '>' + escapeHtml(n) + '</option>';
    });
    return h + '</select>';
}

/** Borrar un tanque, con deshacer y auditoría — era la única acción destructiva sin ambos. */
function invDeleteFuelTank(tankId) {
    var t = (invState.fuelTanks || []).find(function(x) { return x.id === tankId; });
    if (!t) return;
    var nLect = (t.readings || []).length;
    showConfirm('¿Eliminar "' + (t.name || tankId) + '"?' + (nLect ? '\n\nSe borran también sus ' + nLect + ' lectura(s) de nivel.' : ''), function() {
        if (typeof undoPush === 'function') undoPush('inventory', 'Eliminar tanque de combustible');
        invState.fuelTanks = invState.fuelTanks.filter(function(x) { return x.id !== tankId; });
        invSave(); invRender();
        var m = document.getElementById('invModal'); if (m) m.style.display = 'none';
        if (typeof auditLog === 'function') {
            auditLog('inv', 'fuel_deleted', { type: 'fuel', id: tankId, label: (t.name || tankId) },
                     nLect + ' lectura(s) · ' + (t.regulation || 'sin regulación'));
        }
        showToast('Tanque eliminado', 'success', null, (typeof undoPop === 'function') ? undoPop : null);
    }, { title: 'Eliminar tanque', type: 'danger', confirmText: 'Eliminar' });
}

function invAddFuelTank(editId) {
    var t = editId ? (invState.fuelTanks||[]).find(function(x){return x.id===editId;}) : null;
    var isEdit = !!t;
    var v = function(f,d){ return t ? (t[f]||'') : (d||''); };
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:450px;margin:30px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;max-height:90vh;overflow-y:auto;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>' +
        '<h3 style="margin:0 0 12px;color:var(--text);">' + (isEdit ? 'Editar Tambo' : 'Nuevo Tambo') + '</h3>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap: var(--space-sm);">' +
        '<div style="grid-column:1/-1;"><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nombre *</label><input id="inv-ft-name" value="' + v('name','Tambo') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Tipo combustible</label><input id="inv-ft-type" value="' + v('fuelType','Gasolina Referencia') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label for="inv-ft-reg" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Regulación</label>' + _invRegulationSelectHTML('inv-ft-reg', v('regulation')) + '</div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Octanaje/Spec</label><input id="inv-ft-octane" value="' + v('octane','87 AKI') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Proveedor</label><input id="inv-ft-supplier" value="' + v('supplier') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Capacidad</label><input id="inv-ft-cap" type="number" inputmode="decimal" value="' + v('capacity','400') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nivel actual</label><input id="inv-ft-level" type="number" inputmode="decimal" value="' + v('currentLevel','400') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label for="inv-ft-reorder" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nivel de reorden</label><input id="inv-ft-reorder" type="number" inputmode="decimal" min="0" value="' + v('reorderLevel','') + '" placeholder="Ej.: 200" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Unidad</label><select id="inv-ft-unit" data-chips style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"><option ' + (v('unit')==='L'?'selected':'') + '>L</option><option ' + (v('unit')==='gal'?'selected':'') + '>gal</option></select></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Fecha recepción</label><input id="inv-ft-date" type="date" value="' + v('regDate',localToday()) + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Estatus</label><select id="inv-ft-status" data-chips style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);">' + INV_FUEL_STATUSES.map(function(st){ return '<option ' + (v('fuelStatus')===st?'selected':'') + '>' + st + '</option>'; }).join('') + '</select></div>' +
        // [3.11.0] Tipo del catálogo (cuántos tipos hay lo decide el laboratorio, en el cuarto de gasolina).
        '<div style="grid-column:1/-1;"><label for="inv-ft-typeid" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Tipo de gasolina</label><select id="inv-ft-typeid" class="tp-select" style="width:100%;"><option value="">— Sin tipo —</option>' +
            invFuelTypesLive().map(function(ft){ var cur = t ? invFuelTypeOf(t) : null; return '<option value="' + escapeHtml(ft.id) + '"' + (cur && cur.id === ft.id ? ' selected' : '') + '>' + escapeHtml(ft.name) + '</option>'; }).join('') + '</select></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveFuelTank(\x27' + (editId||'') + '\x27)" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invDeleteFuelTank(\x27' + editId + '\x27)">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function invSaveFuelTank(editId) {
    var obj = {
        name: document.getElementById('inv-ft-name').value.trim(),
        fuelType: document.getElementById('inv-ft-type').value.trim(),
        regulation: document.getElementById('inv-ft-reg').value.trim(),
        octane: document.getElementById('inv-ft-octane').value.trim(),
        supplier: document.getElementById('inv-ft-supplier').value.trim(),
        capacity: parseFloat(document.getElementById('inv-ft-cap').value) || 0,
        currentLevel: parseFloat(document.getElementById('inv-ft-level').value) || 0,
        unit: document.getElementById('inv-ft-unit').value,
        regDate: document.getElementById('inv-ft-date').value,
        fuelStatus: document.getElementById('inv-ft-status').value,
        typeId: ((document.getElementById('inv-ft-typeid') || {}).value) || null,
        // v24.3: por debajo de este nivel el reporte dice "Comprar" (opcional)
        reorderLevel: parseFloat((document.getElementById('inv-ft-reorder') || {}).value) || null,
        updatedAt: new Date().toISOString()
    };
    if (!obj.name) { showToast('Nombre requerido', 'error'); return; }
    // [3.11.0] El tipo manda sobre la regulación (es la llave del auto-descuento por prueba).
    var _ft = obj.typeId ? invFuelTypesLive().find(function(x) { return x.id === obj.typeId; }) : null;
    if (_ft && _ft.regulation) obj.regulation = _ft.regulation;
    var nivelCambio = false, nivelNuevo = obj.currentLevel;
    if (editId) {
        var t = (invState.fuelTanks||[]).find(function(x){return x.id===editId;});
        if (t) {
            nivelCambio = (t.currentLevel !== obj.currentLevel);
            if (!t.timeline) t.timeline = [];
            if (t.fuelStatus !== obj.fuelStatus) t.timeline.push({date:new Date().toISOString(),action:'Estatus: ' + (t.fuelStatus||'?') + ' → ' + obj.fuelStatus});
            t.timeline.push({date:new Date().toISOString(),action:'Modificado'});
            Object.assign(t, obj);
            t.readings = t.readings || [];
            auditLog('inv', 'fuel_modified', {type:'fuel', id:editId, label:obj.name}, obj.fuelType + ' ' + obj.octane);
        }
    } else {
        if (!invState.fuelTanks) invState.fuelTanks = [];
        obj.id = invGenId();
        obj.readings = [];
        obj.legacyTotal = false;   // [3.11.0] lo que se da de alta ahora es un tambo
        obj.timeline = [{date:new Date().toISOString(),action:'Recepcion'}];
        invState.fuelTanks.push(obj);
        auditLog('inv', 'fuel_created', {type:'fuel', id:obj.id, label:obj.name}, obj.fuelType + ' ' + obj.octane);
        nivelCambio = true;   // el nivel de alta es la primera lectura del tanque
    }
    // v21.1: editar el nivel aquí DEBE dejar lectura. Antes este formulario escribía
    // `currentLevel` a secas, así que el nivel autoritativo y la serie podían divergir
    // sin que el modelo de consumo (que solo lee `readings`) se enterara de la corrección.
    if (nivelCambio) {
        invAddFuelReading(editId || obj.id, nivelNuevo, { source: 'alta-tanque', silent: true, skipSave: true });
    }
    invSave(); invRender();
    document.getElementById('invModal').style.display = 'none';
}

function invEditFuelTank(id) { invAddFuelTank(id); }

function invFuelReading(tankId) {
    var t = (invState.fuelTanks||[]).find(function(x){return x.id===tankId;});
    if (!t) return;
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:360px;margin:40px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>' +
        '<h3 style="margin:0 0 12px;color:var(--text);">Lectura: ' + t.name + '</h3>' +
        '<div><label for="inv-fuel-level" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nivel actual (' + (t.unit||'L') + ')</label>' +
        '<input id="inv-fuel-level" type="number" inputmode="decimal" step="0.1" value="' + (t.currentLevel||0) + '" class="tp-input" style="width:100%;font-size: var(--fs-lg);font-weight:700;text-align:center;margin-top: var(--space-xs);"></div>' +
        '<div style="margin-top: var(--space-md);"><label for="inv-fuel-read-date" style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Fecha</label>' +
        '<input id="inv-fuel-read-date" type="date" value="' + localToday() + '" max="' + localToday() + '" class="tp-input" style="width:100%;margin-top: var(--space-xs);"></div>' +
        '<button onclick="invSaveFuelReading(\x27' + tankId + '\x27)" class="tp-btn tp-btn-primary" style="width:100%;margin-top: var(--space-lg);min-height:var(--target-min);font-weight:700;">Guardar Lectura</button>' +
        '</div>';
    setTimeout(function(){ var inp = document.getElementById('inv-fuel-level'); if(inp) inp.focus(); }, 100);
}

function invSaveFuelReading(tankId) {
    var t = (invState.fuelTanks||[]).find(function(x){return x.id===tankId;});
    if (!t) return;
    var lvlEl = document.getElementById('inv-fuel-level');
    var dEl = document.getElementById('inv-fuel-read-date');
    // v21: por invAddFuelReading — antes este camino NO reentrenaba el modelo, así que
    // capturar desde la pestaña ⛽ dejaba el pronóstico de combustible desactualizado.
    var res = invAddFuelReading(tankId, lvlEl ? lvlEl.value : '', {
        date: (dEl && dEl.value) ? dEl.value : localToday(), source: 'combustible'
    });
    if (!res.ok) { showToast(res.reason, 'error'); return; }
    invRender();
    document.getElementById('invModal').style.display = 'none';
}

// ══════════════════════════════════════════════════
// INVENTORY: CONFIGURATION
// ══════════════════════════════════════════════════

// ══════════════════════════════════════════════════
// INVENTORY: WEEKLY REPORT (email-style)
// ══════════════════════════════════════════════════
// [v24.3] Semana del reporte (lunes–viernes de hoy), en inglés como el correo.
function _invReportWeekLabel() {
    var mon = new Date(_invMondayOf(localToday()) + 'T12:00:00');
    var fri = new Date(mon); fri.setDate(mon.getDate() + 4);
    var m1 = mon.toLocaleDateString('en-US', { month: 'long' }), m2 = fri.toLocaleDateString('en-US', { month: 'long' });
    return m1 + ' ' + mon.getDate() + ' - ' + (m2 !== m1 ? m2 + ' ' : '') + fri.getDate() + ', ' + fri.getFullYear();
}
function _invWeekShort(mondayIso) {
    var mon = new Date(mondayIso + 'T12:00:00'), fri = new Date(mon); fri.setDate(mon.getDate() + 4);
    var m = mon.toLocaleDateString('en-US', { month: 'short' });
    return m + ' ' + mon.getDate() + '-' + (fri.getMonth() !== mon.getMonth() ? fri.toLocaleDateString('en-US', { month: 'short' }) + ' ' : '') + fri.getDate();
}
function _invFmtNum(v, dec) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return (Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec)).toFixed(dec);
}
var INV_REPORT_STATUS = {
    ok:          { txt: 'OK',        cls: 'u-chip--ok',      mail: '#92d050' },
    comprar:     { txt: 'Comprar',   cls: 'u-chip--warn',    mail: '#ffff00' },
    sinritmo:    { txt: 'Sin ritmo', cls: 'u-chip--neutral', mail: '#e5e7eb' },
    sinlecturas: { txt: 'Sin lecturas', cls: 'u-chip--neutral', mail: '#e5e7eb' }
};

function invRenderReport(el) {
    var R = invConsumablesReportRows();
    var html = '<div class="tp-card"><div class="tp-card-title" data-help="inv-report-help"><span>Reporte Semanal de Consumibles</span>'
        + '<span style="display:flex;flex-wrap:wrap;gap: var(--space-xs);margin-left:auto;">'
        + '<button class="tp-btn tp-btn-ghost" onclick="invConsImportOpen()" style="font-size: var(--fs-sm);">📥 Importar reporte</button>'
        + '<button class="tp-btn tp-btn-primary" onclick="invCopyConsumablesEmail()" style="font-size: var(--fs-sm);" title="Copia las tablas para pegarlas en Outlook">📋 Copiar para correo</button>'
        + '<button class="tp-btn tp-btn-ghost" onclick="invExportReport()" style="font-size: var(--fs-sm);">⬇ HTML</button>'
        + '</span></div>';
    html += '<div class="u-muted" style="font-size: var(--fs-xs);margin-bottom: var(--space-sm);">Semana: ' + _invReportWeekLabel()
        + ' · Límite inferior = consumo por día hábil × días de reposición × ' + INV_REORDER_SAFETY + '</div>';

    // ── 1. Combustible ──
    html += '<h3 style="margin: var(--space-md) 0 var(--space-xs);font-size: var(--fs-sm);">1. Reference fuel consumption status</h3>';
    if (!R.fuel.length) html += '<div class="u-muted">Sin gasolina registrada: define los tipos y da de alta los tambos en Consumibles → 🗺️ Cuarto → ⛽ Gasolina.</div>';
    else html += '<div class="u-muted" style="font-size: var(--fs-xs);margin-bottom: var(--space-xs);">Por tipo de gasolina: la suma de todos sus tambos.</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap: var(--space-md);">';
    R.fuel.forEach(function(f) {
        var cap = f.capacity || 1, H = 120;
        var hRem = Math.max(0, Math.min(H, f.level / cap * H)), hUsed = H - hRem;
        var roY = f.reorderLevel ? H - Math.min(H, f.reorderLevel / cap * H) : null;
        html += '<div style="border:1px solid var(--border);border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);">'
            + '<div style="display:flex;align-items:center;gap: var(--space-xs);font-weight:700;"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + escapeHtml(f.color || '#94a3b8') + ';"></span> ' + escapeHtml(f.label)
            + (f.needsPurchase ? '<span class="u-chip u-chip--warn">Comprar</span>' : '') + '</div>'
            + '<div class="u-muted" style="font-size: var(--fs-xs);">' + (f.fromLegacy ? 'Total anterior: este tipo todavía no tiene tambos registrados'
                : f.drums + (f.drums === 1 ? ' tambo' : ' tambos') + (f.low ? ' · ' + f.low + ' bajo(s)' : '')) + '</div>'
            + '<div style="display:flex;gap: var(--space-md);align-items:flex-end;margin-top: var(--space-xs);">'
            + '<div style="position:relative;width:64px;height:' + H + 'px;border:1px solid var(--border);border-radius: var(--radius-sm);overflow:hidden;flex-shrink:0;" title="Restante / usado">'
            + '<div style="height:' + hUsed + 'px;background:var(--danger-fill);"></div>'
            + '<div style="height:' + hRem + 'px;background:var(--ok-fill);"></div>'
            + (roY !== null ? '<div style="position:absolute;left:0;right:0;top:' + roY + 'px;border-top:2px dashed var(--warn-fill);" title="Nivel de reorden"></div>' : '')
            + '</div>'
            + '<div style="font-size: var(--fs-sm);line-height:1.6;">'
            + 'Restante: <strong>' + _invFmtNum(f.level, 1) + ' ' + f.unit + '</strong><br>'
            + 'Usado: <strong>' + _invFmtNum(f.used, 1) + ' ' + f.unit + '</strong> de ' + f.capacity + '<br>'
            + 'Reorden: <strong>' + (f.reorderLevel ? f.reorderLevel + ' ' + f.unit : '<span class="u-muted">sin definir</span>') + '</strong><br>'
            + 'Consumo/sem: <strong>' + (f.usage.n ? _invFmtNum(f.usage.avgWeekly, 1) + ' ' + f.unit : '—') + '</strong>'
            + '</div></div>';
        if (f.usage.n) {
            var mx = Math.max.apply(null, f.usage.weeks.map(function(w) { return w.liters; }).concat([1]));
            html += '<div style="display:flex;align-items:flex-end;gap: var(--space-2xs);height:70px;margin-top: var(--space-sm);" title="Litros consumidos por semana">'
                + f.usage.weeks.map(function(w) {
                    return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0;">'
                        + '<span style="font-size: var(--fs-2xs);">' + _invFmtNum(w.liters, 0) + '</span>'
                        + '<div style="width:100%;background:var(--danger-fill);height:' + Math.max(2, w.liters / mx * 44) + 'px;border-radius:2px 2px 0 0;"></div>'
                        + '<span class="u-muted" style="font-size: var(--fs-2xs);white-space:nowrap;overflow:hidden;max-width:100%;">' + _invWeekShort(w.monday) + '</span></div>';
                }).join('') + '</div>';
        } else {
            html += '<div class="u-muted" style="font-size: var(--fs-xs);margin-top: var(--space-xs);">Las barras semanales aparecen desde la segunda lectura.</div>';
        }
        html += '</div>';
    });
    html += '</div>';

    // ── 2. Gases de referencia ──
    html += '<h3 style="margin: var(--space-lg) 0 var(--space-xs);font-size: var(--fs-sm);">2. Reference gas consumption status</h3>';
    html += '<div style="overflow-x:auto;"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-sm);">'
        + '<thead><tr style="text-align:center;"><th style="text-align:left;">Consumible</th><th>Inventario (PSI)</th><th>Consumo semanal (PSI)</th>'
        + '<th>Consumo diario (PSI)</th><th>Reposición (días)</th><th>Límite inferior (PSI)</th><th>Status</th></tr></thead><tbody>';
    R.gases.forEach(function(r) {
        var st = INV_REPORT_STATUS[r.status] || INV_REPORT_STATUS.ok;
        var ritmo = r.status === 'ok' || r.status === 'comprar';
        html += '<tr style="border-top:1px solid var(--border);text-align:center;">'
            + '<td style="text-align:left;">' + escapeHtml(r.label) + '<div class="u-muted" style="font-size: var(--fs-xs);">#' + escapeHtml(r.gas.controlNo || '') + (r.spare ? ' · reserva' : '') + '</div></td>'
            + '<td style="font-weight:700;">' + _invFmtNum(r.psi, 0) + '</td>'
            + '<td>' + (ritmo ? _invFmtNum(r.weeklyPsi, 1) : '—') + '</td>'
            + '<td>' + (ritmo ? _invFmtNum(r.workDayPsi, 1) : '—') + '</td>'
            + '<td>' + r.leadDays + '</td>'
            + '<td>' + (ritmo ? _invFmtNum(r.reorderPsi, 2) : '—') + '</td>'
            + '<td><span class="u-chip ' + st.cls + '">' + st.txt + '</span></td></tr>';
    });
    html += '</tbody></table></div>';
    if (R.gases.some(function(r) { return r.status === 'sinritmo'; })) {
        html += '<div class="u-muted" style="font-size: var(--fs-xs);margin-top: var(--space-xs);">"Sin ritmo": hacen falta dos lecturas con caída para calcular el consumo — no se da por OK.</div>';
    }

    // ── 3. Calibración ── (invCalStatus es LA definición del semáforo)
    html += '<h3 style="margin: var(--space-lg) 0 var(--space-xs);font-size: var(--fs-sm);">3. Equipment calibration status</h3>';
    if (R.calibration.length) {
        html += '<div style="overflow-x:auto;"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-sm);">'
            + '<thead><tr><th style="text-align:left;">Equipo</th><th>ID</th><th>Vencimiento</th><th>Estatus</th></tr></thead><tbody>';
        R.calibration.forEach(function(c) {
            html += '<tr style="border-top:1px solid var(--border);"><td>' + escapeHtml(c.eq.name || '') + '</td><td>' + escapeHtml(c.eq.f11Id || c.eq.kmmId || c.eq.serialNo || '') + '</td>'
                + '<td>' + escapeHtml(c.eq.nextCalDate || '') + '</td><td style="color:' + c.st.color + ';font-weight:700;">' + escapeHtml(c.st.label) + '</td></tr>';
        });
        html += '</tbody></table></div>';
    } else {
        html += '<div style="padding: var(--space-md);color:var(--ok-text);">Todas las calibraciones vigentes (más de 60 días).</div>';
    }
    html += '</div>';
    // [3.16.0] La Lista de consumibles del laboratorio: tendencia semanal + Excel en su formato.
    if (typeof invConsListCardHTML === 'function') {
        try { html += invConsListCardHTML(); } catch (e) { html += '<div class="tp-card u-muted">No se pudo armar la lista de consumibles: ' + escapeHtml(e && e.message || String(e)) + '</div>'; }
    }
    el.innerHTML = html;
}

/**
 * [v24.3] El reporte como HTML para correo: tablas con estilos LITERALES. Outlook no
 * entiende variables CSS ni flex, y el exportador anterior mandaba `var(--space-xl)`
 * dentro de un HTML suelto donde esas variables no existen.
 */
function invConsumablesEmailHTML() {
    var R = invConsumablesReportRows();
    var TD = 'border:1px solid #000;padding:3px 8px;font-family:Calibri,Arial,sans-serif;font-size:11pt;';
    var TH = TD + 'background:#bdd7ee;font-weight:bold;text-align:center;';
    var h = '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;">';
    h += '<p><b>KMX Emissions Laboratory Consumables Status ' + escapeHtml(_invReportWeekLabel()) + '</b></p>';
    h += '<p><b>1. Reference fuel consumption status</b></p>';
    h += '<table style="border-collapse:collapse;"><tr><th style="' + TH + '">Fuel</th><th style="' + TH + '">Drums</th><th style="' + TH + '">Capacity</th><th style="' + TH + '">Used</th><th style="' + TH + '">Remaining</th><th style="' + TH + '">Reorder level</th><th style="' + TH + '">Weekly avg.</th><th style="' + TH + '">Status</th></tr>';
    R.fuel.forEach(function(f) {
        var st = f.reorderLevel ? (f.needsPurchase ? INV_REPORT_STATUS.comprar : INV_REPORT_STATUS.ok) : null;
        h += '<tr><td style="' + TD + '">' + escapeHtml(f.label) + '</td><td style="' + TD + 'text-align:center;">' + (f.fromLegacy ? '—' : f.drums) + '</td><td style="' + TD + 'text-align:center;">' + _invFmtNum(f.capacity, 0) + ' ' + f.unit + '</td>'
           + '<td style="' + TD + 'text-align:center;">' + _invFmtNum(f.used, 1) + '</td><td style="' + TD + 'text-align:center;"><b>' + _invFmtNum(f.level, 1) + '</b></td>'
           + '<td style="' + TD + 'text-align:center;">' + (f.reorderLevel || '—') + '</td><td style="' + TD + 'text-align:center;">' + (f.usage.n ? _invFmtNum(f.usage.avgWeekly, 1) : '—') + '</td>'
           + '<td style="' + TD + 'text-align:center;background:' + (st ? st.mail : '#fff') + ';">' + (st ? st.txt : '—') + '</td></tr>';
    });
    h += '</table>';
    R.fuel.forEach(function(f) {
        if (!f.usage.n) return;
        h += '<p style="margin:10px 0 2px;">Liters consumed (' + escapeHtml(f.label) + ')</p><table style="border-collapse:collapse;"><tr>'
           + f.usage.weeks.map(function(w) { return '<th style="' + TH + '">' + _invWeekShort(w.monday) + '</th>'; }).join('') + '</tr><tr>'
           + f.usage.weeks.map(function(w) { return '<td style="' + TD + 'text-align:center;">' + _invFmtNum(w.liters, 0) + '</td>'; }).join('') + '</tr></table>';
    });
    h += '<p><b>2. Reference gas consumption status</b></p>';
    h += '<table style="border-collapse:collapse;"><tr><th style="' + TH + '">Consumible</th><th style="' + TH + '">Actual Inventory</th><th style="' + TH + '">Consumo semanal promedio (PSI)</th><th style="' + TH + '">Consumo diario promedio (PSI)</th><th style="' + TH + '">Tiempo de reposición (días)</th><th style="' + TH + '">Límite inferior (PSI)</th><th style="' + TH + '">Status</th></tr>';
    R.gases.forEach(function(r) {
        // Una reserva se omite solo si ya hay otro cilindro activo del mismo gas y
        // concentración: el correo reporta un renglón por consumible. Si la reserva es
        // el ÚNICO de ese consumible, sí va (si no, el consumible desaparece del correo).
        if (r.spare && R.gases.some(function(o) { return !o.spare && o.gas.formula === r.gas.formula && o.gas.concNominal === r.gas.concNominal; })) return;
        var st = INV_REPORT_STATUS[r.status] || INV_REPORT_STATUS.ok;
        var ritmo = r.status === 'ok' || r.status === 'comprar';
        h += '<tr><td style="' + TD + 'font-style:italic;">' + escapeHtml(r.label) + '</td><td style="' + TD + 'text-align:center;"><b>' + _invFmtNum(r.psi, 0) + '</b></td>'
           + '<td style="' + TD + 'text-align:center;">' + (ritmo ? _invFmtNum(r.weeklyPsi, 1) : '—') + '</td><td style="' + TD + 'text-align:center;">' + (ritmo ? _invFmtNum(r.workDayPsi, 1) : '—') + '</td>'
           + '<td style="' + TD + 'text-align:center;">' + r.leadDays + '</td><td style="' + TD + 'text-align:center;">' + (ritmo ? _invFmtNum(r.reorderPsi, 2) : '—') + '</td>'
           + '<td style="' + TD + 'text-align:center;background:' + st.mail + ';">' + st.txt + '</td></tr>';
    });
    h += '</table>';
    h += '<p><b>3. Equipment calibration status</b></p>';
    if (R.calibration.length) {
        h += '<table style="border-collapse:collapse;"><tr><th style="' + TH + '">Equipment</th><th style="' + TH + '">ID</th><th style="' + TH + '">Due date</th><th style="' + TH + '">Status</th></tr>';
        R.calibration.forEach(function(c) {
            h += '<tr><td style="' + TD + '">' + escapeHtml(c.eq.name || '') + '</td><td style="' + TD + '">' + escapeHtml(c.eq.f11Id || c.eq.kmmId || '') + '</td><td style="' + TD + '">' + escapeHtml(c.eq.nextCalDate || '') + '</td>'
               + '<td style="' + TD + 'background:' + (c.st.code === 'vencido' ? '#ff7c80' : '#ffff00') + ';">' + (c.st.code === 'vencido' ? 'Overdue ' + Math.abs(c.st.days) + 'd' : 'Due in ' + c.st.days + 'd') + '</td></tr>';
        });
        h += '</table>';
    } else {
        h += '<p>All calibrations current (&gt; 60 days).</p>';
    }
    return h + '</div>';
}

/** Copia el reporte como tabla HTML (se pega como tabla en Outlook); sin permiso de portapapeles, lo descarga. */
function invCopyConsumablesEmail() {
    var html = invConsumablesEmailHTML();
    var tmp = document.createElement('div'); tmp.innerHTML = html;
    var text = tmp.innerText || tmp.textContent || '';
    var fallback = function() { invExportReport(); showToast('No se pudo copiar: se descargó el HTML (ábrelo y cópialo desde el navegador).', 'warning'); };
    try {
        if (navigator.clipboard && window.ClipboardItem) {
            navigator.clipboard.write([new ClipboardItem({
                'text/html': new Blob([html], { type: 'text/html' }),
                'text/plain': new Blob([text], { type: 'text/plain' })
            })]).then(function() { showToast('Reporte copiado — pégalo en el correo (Ctrl+V).', 'success'); }, fallback);
            return;
        }
    } catch (e) {}
    fallback();
}

function invExportReport() {
    var blob = new Blob(['<!DOCTYPE html><html><head><meta charset="utf-8"><title>Consumables Status</title></head><body>'
        + invConsumablesEmailHTML() + '</body></html>'], { type: 'text/html' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'consumables_report_' + localToday() + '.html';
    a.click();
    showToast('Reporte HTML descargado', 'success');
}

// ══════════════════════════════════════════════════════════════════════
// [v24.3] Importar el reporte semanal de consumibles (gases + gasolina)
//
// La app es la FUENTE del reporte (invConsumablesReportRows); esto es la puerta de
// entrada para cargar lo que hoy vive en el Excel/correo del laboratorio. Tres
// entradas que terminan en la MISMA cuadrícula y la MISMA vista previa:
//   1. Excel / CSV       — recomendado: exacto.
//   2. Pegar la tabla    — Ctrl+C en Outlook o Excel. Se prefiere el HTML (conserva
//                          celdas combinadas); si no, texto con tabuladores.
//   3. Imagen (OCR)      — respaldo. Tesseract.js corre en el navegador, sin API, y se
//                          carga diferido. Una captura de pantalla sale bien; una foto
//                          del monitor con el celular, no.
// Solo se GUARDA el inventario (una lectura por el motor único invAddReading) y los
// días de reposición. Consumo semanal/diario, límite y status NO se importan: la app
// los calcula, y guardar los del correo crearía dos verdades. Sí se muestran al lado
// de los calculados, para ver que coinciden.
// Todo lo que analiza es PURO (tests/inventory-import.node.js).
// ══════════════════════════════════════════════════════════════════════
var INV_CONS_IMPORT_FIELDS = {
    label:     { label: 'Consumible',          syn: ['consumible', 'consumable', 'gas', 'descripcion', 'cilindro'] },
    inventory: { label: 'Inventario (PSI)',    syn: ['actual inventory', 'inventario actual', 'inventario', 'presion actual', 'psi actual', 'inventory'] },
    weekly:    { label: 'Consumo semanal',     syn: ['consumo semanal promedio psi', 'consumo semanal promedio', 'consumo semanal', 'weekly consumption'] },
    daily:     { label: 'Consumo diario',      syn: ['consumo diario promedio psi', 'consumo diario promedio', 'consumo diario', 'daily consumption'] },
    lead:      { label: 'Reposición (días)',   syn: ['tiempo de reposicion dias', 'tiempo de reposicion', 'dias de reposicion', 'reposicion', 'lead time'] },
    limit:     { label: 'Límite inferior',     syn: ['limite inferior psi', 'limite inferior', 'punto de reorden', 'reorder point'] },
    status:    { label: 'Status',              syn: ['status', 'estatus', 'estado'] }
};

// Número tal como llega de Excel, del correo o del OCR: "1,000" / "95,33" / "O.8" / "1 300".
function _invConsNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim();
    if (!s) return null;
    s = s.replace(/[Oo](?=[\d.,])|(?<=[\d.,])[Oo]/g, '0').replace(/[lI](?=\d)|(?<=\d)[lI]/g, '1');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');   // 1,000.5
    else s = s.replace(',', '.');                                          // 95,33
    s = s.replace(/\s+/g, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null;
}
function _invConsStatus(v) {
    var k = String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!k) return '';
    if (/^(ok|0k|oк|o)$/.test(k)) return 'ok';
    if (/^(compra|comprar|buy|reorder|pedir)/.test(k)) return 'comprar';
    return '';
}

/**
 * Tokens de un renglón (celdas o palabras del OCR) → fila. El nombre del consumible
 * lleva números adentro ("METANO 20 PPM", "NITRÓGENO 5.5 (99.9995 %)"), así que se lee
 * DESDE EL FINAL: status opcional, luego los 5 números en orden
 * inventario · semanal · diario · reposición · límite, y lo que sobra al frente es el nombre.
 * tokens: [{text, conf?}]
 */
function _invConsParseTokens(tokens) {
    var t = (tokens || []).map(function(x) { return typeof x === 'object' ? x : { text: String(x) }; })
        .map(function(x) { return { text: String(x.text == null ? '' : x.text).trim(), conf: x.conf }; })
        .filter(function(x) { return x.text && !/^[|¦:;_—–-]+$/.test(x.text); });
    if (t.length < 6) return null;
    var status = '';
    var st = _invConsStatus(t[t.length - 1].text);
    if (st) { status = st; t = t.slice(0, -1); }
    var nums = [];
    while (t.length && nums.length < 5) {
        var n = _invConsNum(t[t.length - 1].text);
        if (n === null) break;
        nums.unshift({ v: n, conf: t[t.length - 1].conf });
        t = t.slice(0, -1);
    }
    if (nums.length < 5) return null;
    var label = t.map(function(x) { return x.text; }).join(' ')
        .replace(/^gases?\s+de\s+referencia\s*/i, '').replace(/\s+/g, ' ').trim();
    if (!label || !/[a-zA-ZÁÉÍÓÚÑáéíóúñ]{3}/.test(label)) return null;
    return { label: label, inventory: nums[0].v, weekly: nums[1].v, daily: nums[2].v, lead: nums[3].v, limit: nums[4].v,
             status: status, conf: { inventory: nums[0].conf } };
}

/**
 * Autocomprobación con la propia fórmula del correo. Delata dígitos mal leídos en las
 * columnas derivadas (sobre todo del OCR). El inventario —lo único que se guarda— no
 * tiene fórmula que lo verifique: por eso se compara aparte con la última lectura.
 * @returns {string[]} avisos
 */
function invConsRowCheck(r) {
    var w = [];
    if (!r) return w;
    if (r.weekly > 0 && r.daily !== null) {
        var d = r.weekly / INV_WORKDAYS_PER_WEEK;
        if (Math.abs(r.daily - d) > Math.max(0.15, d * 0.05)) w.push('Consumo diario ≠ semanal / ' + INV_WORKDAYS_PER_WEEK + ' (' + d.toFixed(1) + ')');
    }
    if (r.weekly > 0 && r.lead > 0 && r.limit !== null) {
        var lim = r.weekly / INV_WORKDAYS_PER_WEEK * r.lead * INV_REORDER_SAFETY;
        var lim2 = (r.daily || 0) * r.lead * INV_REORDER_SAFETY;
        var tol = function(x) { return Math.max(1, x * 0.03); };
        if (Math.abs(r.limit - lim) > tol(lim) && Math.abs(r.limit - lim2) > tol(lim2)) w.push('Límite ≠ diario × reposición × ' + INV_REORDER_SAFETY + ' (' + lim.toFixed(2) + ')');
    }
    if (r.status && r.limit !== null && r.inventory !== null) {
        var debe = r.inventory <= r.limit ? 'comprar' : 'ok';
        if (debe !== r.status) w.push('El status no cuadra con inventario vs. límite');
    }
    if (r.conf && typeof r.conf.inventory === 'number' && r.conf.inventory < 80) w.push('OCR poco seguro del inventario (' + Math.round(r.conf.inventory) + '%)');
    return w;
}

/**
 * Cuadrícula (Excel, CSV o tabla pegada) → filas. Con encabezados reconocibles se usa el
 * mapeo; una fila MÁS CORTA que el encabezado (celda combinada "GASES DE REFERENCIA" que
 * el texto plano omite) se alinea por la DERECHA. Sin encabezados, se lee cada renglón
 * con el mismo lector que el OCR.
 */
function invConsParseGrid(grid) {
    var rows = [], hdr = null;
    if (typeof _pnProjAutoMap === 'function') {
        for (var i = 0; i < Math.min((grid || []).length, 30); i++) {
            var m = _pnProjAutoMap(grid[i] || [], INV_CONS_IMPORT_FIELDS);
            if (m.label !== undefined && m.inventory !== undefined && Object.keys(m).length >= 3) { hdr = { row: i, map: m, len: (grid[i] || []).length }; break; }
        }
    }
    for (var r = hdr ? hdr.row + 1 : 0; r < (grid || []).length; r++) {
        var row = (grid[r] || []).map(function(c) { return c == null ? '' : c; });
        if (!row.some(function(c) { return String(c).trim() !== ''; })) continue;
        var parsed = null;
        if (hdr) {
            var off = row.length < hdr.len ? hdr.len - row.length : 0;
            var cell = function(f) { var ix = hdr.map[f]; return ix === undefined ? '' : row[ix - off]; };
            var lbl = String(cell('label') || '').replace(/\s+/g, ' ').trim();
            var inv = _invConsNum(cell('inventory'));
            if (lbl && inv !== null && /[a-zA-Z]{3}/.test(lbl)) {
                parsed = { label: lbl, inventory: inv, weekly: _invConsNum(cell('weekly')), daily: _invConsNum(cell('daily')),
                           lead: _invConsNum(cell('lead')), limit: _invConsNum(cell('limit')), status: _invConsStatus(cell('status')), conf: {},
                           invCol: hdr.map.inventory - off };
            }
        }
        if (!parsed) {
            var toks = [];
            row.forEach(function(c) { String(c).split(/\s+/).forEach(function(p) { if (p) toks.push({ text: p }); }); });
            parsed = _invConsParseTokens(toks);
        }
        if (parsed) { parsed.rowNo = r + 1; rows.push(parsed); }
    }
    return rows;
}

/** Renglones del OCR ([{text, words:[{text, confidence}]}] o texto) → filas. PURA. */
function invConsParseOcrLines(lines) {
    var out = [];
    (lines || []).forEach(function(l, i) {
        var toks;
        if (l && typeof l === 'object' && Array.isArray(l.words) && l.words.length) {
            toks = [];
            l.words.forEach(function(w) {
                String(w.text || '').split(/[|¦]+/).forEach(function(p) { if (p.trim()) toks.push({ text: p, conf: w.confidence }); });
            });
        } else {
            toks = String(l && l.text !== undefined ? l.text : l).replace(/[|¦]/g, ' ').split(/\s+/).map(function(p) { return { text: p }; });
        }
        var r = _invConsParseTokens(toks);
        if (r) { r.rowNo = i + 1; out.push(r); }
    });
    return out;
}

// "metano 20 ppm balance aire" → {species:'CH4', conc:20, unit:'ppm'}
function _invConsFold(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
var INV_CONS_SPECIES = [
    // [3.14.2] Primero: "AIRE CERO … (AIR O2)" lleva "O2" en el nombre y no es oxígeno.
    [/aire cero|zero air/, 'ZERO'],
    [/monoxido de carbono|\bco\b(?!2)/, 'CO'], [/[bd]ioxido de carbono|\bco2\b/, 'CO2'],
    [/oxido nitroso|\bn2o\b/, 'N2O'], [/oxido nitrico|\bno\b/, 'NO'],
    [/metano|\bch4\b/, 'CH4'], [/propano|\bc3h8\b/, 'C3H8'],
    [/hidrogeno|\bh2\b/, 'H2'], [/oxigeno|\bo2\b/, 'O2'], [/nitrogeno|\bn2\b/, 'N2']
];
function _invConsParseSpecies(label) {
    var f = _invConsFold(label);
    var head = f.split(/\bbalance\b/)[0];      // "…balance nitrógeno" es el balance, no la especie
    var sp = null;
    for (var i = 0; i < INV_CONS_SPECIES.length; i++) { if (INV_CONS_SPECIES[i][0].test(head)) { sp = INV_CONS_SPECIES[i][1]; break; } }
    var m = head.match(/(\d+(?:[.,]\d+)?)\s*(ppm|%)/);
    var nums = (head.match(/\d+(?:[.,]\d+)?/g) || []).map(function(x) { return parseFloat(x.replace(',', '.')); });
    return { species: sp, conc: m ? parseFloat(m[1].replace(',', '.')) : null, unit: m ? m[2] : null, nums: nums };
}

var INV_GAS_STATUS_RANK = { 'In use': 0, 'Stock': 1, 'Spare': 2 };
/**
 * [v24.3] Empata el nombre de un consumible del correo con un cilindro. PURA.
 * Primero el alias recordado (g.importAlias), luego especie + concentración. Nunca un
 * cilindro vacío; entre varios, el que está en uso. @returns {{gas, candidates, why}}
 */
function invMatchGasByLabel(label, gases) {
    var list = (gases || []).filter(function(g) { return g && g.status !== 'Empty'; });
    var rank = function(a, b) { return (INV_GAS_STATUS_RANK[a.status] !== undefined ? INV_GAS_STATUS_RANK[a.status] : 0) - (INV_GAS_STATUS_RANK[b.status] !== undefined ? INV_GAS_STATUS_RANK[b.status] : 0); };
    var key = _invConsFold(label).replace(/\s+/g, ' ').trim();
    var byAlias = list.filter(function(g) { return g.importAlias && _invConsFold(g.importAlias).replace(/\s+/g, ' ').trim() === key; }).sort(rank);
    if (byAlias.length) return { gas: byAlias[0], candidates: byAlias, why: 'alias' };
    var p = _invConsParseSpecies(label);
    if (!p.species) return { gas: null, candidates: [], why: 'no reconozco el gas' };
    var same = list.filter(function(g) { return String(g.formula || '').split('/')[0].trim().toUpperCase() === p.species; });
    var hit = same.filter(function(g) {
        var q = _invConsParseSpecies(g.concNominal || '');
        return p.conc !== null && q.conc !== null && Math.abs(p.conc - q.conc) < 1e-6 && (!p.unit || !q.unit || p.unit === q.unit);
    });
    if (!hit.length) {
        // Sin concentración que cuadre ("NITRÓGENO 5.5", o un "%" mal leído por el OCR):
        // el grado del nombre en el tipo del cilindro ("Nitrogeno 5.5"), solo si es único.
        var porGrado = same.filter(function(g) {
            var gt = _invConsParseSpecies(g.gasType || '').nums;
            return p.nums.some(function(n) { return gt.indexOf(n) !== -1; });
        });
        var formulas = {};
        porGrado.forEach(function(g) { formulas[g.gasType + '|' + g.concNominal] = true; });
        if (Object.keys(formulas).length === 1) hit = porGrado;
    }
    if (!hit.length && p.conc === null) {
        // [3.14.2] El nombre no trae concentración ("AIRE CERO … (rojo)") y de ese gas solo
        // hay UNA clase de cilindro: es ésa. Con dos o más no se adivina.
        var clases = {};
        same.forEach(function(g) { clases[(g.gasType || '') + '|' + (g.concNominal || '')] = true; });
        if (Object.keys(clases).length === 1) hit = same.slice();
    }
    hit = hit.sort(rank);
    if (hit.length) return { gas: hit[0], candidates: hit, why: 'gas+concentración' };
    return { gas: null, candidates: same.sort(rank), why: same.length ? 'no encontré esa concentración' : 'no hay cilindros de ese gas' };
}

// Tabla HTML pegada → cuadrícula, expandiendo rowspan/colspan (Outlook combina la
// columna "Tipo de consumible" en una sola celda vertical).
function _invHtmlTableToGrid(table) {
    var grid = [], rows = table.rows || [];
    for (var r = 0; r < rows.length; r++) {
        grid[r] = grid[r] || [];
        var c = 0;
        Array.prototype.forEach.call(rows[r].cells, function(cell) {
            while (grid[r][c] !== undefined) c++;
            var txt = (cell.innerText || cell.textContent || '').replace(/\s+/g, ' ').trim();
            var rs = Math.max(1, cell.rowSpan || 1), cs = Math.max(1, cell.colSpan || 1);
            for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) {
                grid[r + i] = grid[r + i] || [];
                grid[r + i][c + j] = (i === 0 && j === 0) ? txt : '';
            }
            c += cs;
        });
    }
    return grid.map(function(row) { var out = []; for (var k = 0; k < row.length; k++) out.push(row[k] === undefined ? '' : row[k]); return out; });
}

// ── OCR (respaldo) ──
// Versiones fijas: si jsdelivr cambia "latest", el laboratorio no se entera de un
// modelo nuevo a media semana. ~5 MB la primera vez (motor + español); después, caché.
var INV_TESS_VER = '5.1.1';
var INV_TESS = {
    script: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + INV_TESS_VER + '/dist/tesseract.min.js',
    worker: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + INV_TESS_VER + '/dist/worker.min.js',
    core:   'https://cdn.jsdelivr.net/npm/tesseract.js-core@' + INV_TESS_VER,
    lang:   'https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa/4.0.0_best_int'
};
// Mismo patrón que _pnProjLoadXLSX: nunca al arrancar, solo al elegir "Imagen".
function _invLoadTesseract(cb) {
    if (window.Tesseract) { cb(true); return; }
    if (window._invTessLoading) { window._invTessLoading.push(cb); return; }
    window._invTessLoading = [cb];
    var done = function(ok) {
        var q = window._invTessLoading || []; window._invTessLoading = null;
        q.forEach(function(f) { try { f(ok); } catch (e) {} });
    };
    var s = document.createElement('script');
    s.src = INV_TESS.script;
    s.onload = function() { done(!!window.Tesseract); };
    s.onerror = function() { done(false); };
    document.head.appendChild(s);
}

// Umbral de Otsu sobre una imagen en grises (Uint8Array 0..255). PURA. Devuelve el
// último tono de la clase oscura: tinta = gris <= umbral.
function _invOtsu(g) {
    var h = new Array(256).fill(0), n = g.length, sum = 0, sB = 0, wB = 0, best = -1, thr = 128;
    for (var i = 0; i < n; i++) h[g[i]]++;
    for (var t = 0; t < 256; t++) sum += t * h[t];
    for (var k = 0; k < 256; k++) {
        wB += h[k]; if (!wB) continue;
        var wF = n - wB; if (!wF) break;
        sB += k * h[k];
        var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
        if (v > best) { best = v; thr = k; }
    }
    return thr;
}

/**
 * [v24.3] Cuadrícula de una tabla con bordes. PURA (sin DOM): `ink` = Uint8Array W×H,
 * 1 = tinta. Una línea horizontal es un renglón de píxeles con un tramo continuo de
 * tinta ≥ 40% del ancho; una vertical, un tramo ≥ 60% del alto de la tabla. Con menos
 * de 3 de cada una no hay tabla reconocible (una foto torcida del monitor): null.
 * Las líneas quedan BORRADAS de `ink` (valor 2) para que no se lean como "1" o "|".
 * @returns {{rows:[[y0,y1]], cols:[[x0,x1]]}|null}
 */
function _invOcrFindGrid(ink, W, H) {
    var group = function(marks) {
        var out = [], start = -1;
        for (var i = 0; i <= marks.length; i++) {
            if (i < marks.length && marks[i]) { if (start < 0) start = i; }
            else if (start >= 0) { out.push([start, i - 1]); start = -1; }
        }
        return out;
    };
    var hm = new Array(H).fill(false), minH = Math.max(40, W * 0.4);
    for (var y = 0; y < H; y++) {
        var run = 0, mx = 0;
        for (var x = 0; x < W; x++) { if (ink[y * W + x]) { run++; if (run > mx) mx = run; } else run = 0; }
        if (mx >= minH) hm[y] = true;
    }
    var hl = group(hm);
    if (hl.length < 3) return null;
    var top = hl[0][0], bot = hl[hl.length - 1][1], minV = Math.max(20, (bot - top) * 0.6);
    var vm = new Array(W).fill(false);
    for (var x2 = 0; x2 < W; x2++) {
        var run2 = 0, mx2 = 0;
        for (var y2 = top; y2 <= bot; y2++) { if (ink[y2 * W + x2]) { run2++; if (run2 > mx2) mx2 = run2; } else run2 = 0; }
        if (mx2 >= minV) vm[x2] = true;
    }
    var vl = group(vm);
    if (vl.length < 3) return null;
    // borrar las líneas
    hl.forEach(function(l) { for (var yy = l[0]; yy <= l[1]; yy++) for (var xx = 0; xx < W; xx++) if (ink[yy * W + xx]) ink[yy * W + xx] = 2; });
    vl.forEach(function(l) { for (var xx = l[0]; xx <= l[1]; xx++) for (var yy = top; yy <= bot; yy++) if (ink[yy * W + xx]) ink[yy * W + xx] = 2; });
    var cells = function(lines, minGap) {
        var out = [];
        for (var i = 1; i < lines.length; i++) { var a = lines[i - 1][1] + 1, b = lines[i][0] - 1; if (b - a >= minGap) out.push([a, b]); }
        return out;
    };
    var rows = cells(hl, 8), cols = cells(vl, 8);
    return (rows.length >= 2 && cols.length >= 3) ? { rows: rows, cols: cols } : null;
}

// Imagen → canvas en blanco y negro (×2, Otsu) + tinta para buscar la cuadrícula.
function _invOcrPrepare(blob) {
    return new Promise(function(resolve, reject) {
        var url = URL.createObjectURL(blob), img = new Image();
        img.onload = function() {
            var k = Math.min(2, 3200 / Math.max(img.width, 1));
            var cv = document.createElement('canvas');
            var W = cv.width = Math.round(img.width * k), H = cv.height = Math.round(img.height * k);
            var ctx = cv.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, W, H);
            var d = ctx.getImageData(0, 0, W, H), p = d.data, n = W * H, g = new Uint8Array(n);
            for (var i = 0; i < n; i++) g[i] = Math.round(0.299 * p[4 * i] + 0.587 * p[4 * i + 1] + 0.114 * p[4 * i + 2]);
            var thr = _invOtsu(g), ink = new Uint8Array(n);
            for (var j = 0; j < n; j++) ink[j] = g[j] <= thr ? 1 : 0;   // Otsu devuelve el último tono de la clase OSCURA
            var grid = _invOcrFindGrid(ink, W, H);
            for (var q = 0; q < n; q++) { var v = ink[q] === 1 ? 0 : 255; p[4 * q] = p[4 * q + 1] = p[4 * q + 2] = v; p[4 * q + 3] = 255; }
            ctx.putImageData(d, 0, 0);
            URL.revokeObjectURL(url);
            resolve({ canvas: cv, grid: grid, ink: ink, W: W });
        };
        img.onerror = function() { URL.revokeObjectURL(url); reject(new Error('La imagen no se pudo abrir.')); };
        img.src = url;
    });
}

/**
 * OCR de una imagen de la tabla. Dos modos:
 *  · CELDA POR CELDA si se encontró la cuadrícula (tabla con bordes, como la del
 *    correo): cada celda se lee sola como un renglón (PSM 7) y las que parecen número
 *    se RELEEN con solo dígitos. Leer la tabla completa de un jalón mezclaba columnas y
 *    cambiaba dígitos que pasan cualquier revisión (3300 → 2300).
 *  · POR RENGLONES si no hay cuadrícula (foto torcida): mucho menos confiable.
 * Resuelve {mode:'celdas', grid:[[texto]], conf:[[%]]} o {mode:'renglones', lines:[…]}.
 */
function _invOcrImage(blob, onProgress) {
    var tick = function(msg, p) { if (onProgress) onProgress(msg, p); };
    return new Promise(function(resolve, reject) {
        _invLoadTesseract(function(ok) {
            if (!ok) { reject(new Error('No se pudo descargar el lector de imágenes (sin conexión o bloqueado por la red). Usa el Excel o pega la tabla.')); return; }
            var worker = null, prep = null;
            var fin = function(v) { if (worker) try { worker.terminate(); } catch (e) {} resolve(v); };
            var fail = function(err) { if (worker) try { worker.terminate(); } catch (e) {} reject(err); };
            _invOcrPrepare(blob).then(function(pp) {
                prep = pp;
                return Tesseract.createWorker('spa', 1, {
                    workerPath: INV_TESS.worker, corePath: INV_TESS.core, langPath: INV_TESS.lang,
                    logger: function(m) { if (m && typeof m.progress === 'number' && m.status !== 'recognizing text') tick('Cargando el lector', m.progress); }
                });
            }).then(function(w) {
                worker = w;
                if (!prep.grid) {
                    return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' })
                        .then(function() { tick('Leyendo la imagen', 0.5); return w.recognize(prep.canvas); })
                        .then(function(res) {
                            fin({ mode: 'renglones', lines: ((res.data && res.data.lines) || []).map(function(l) {
                                return { text: l.text, confidence: l.confidence, words: (l.words || []).map(function(x) { return { text: x.text, confidence: x.confidence }; }) };
                            }) });
                        });
                }
                var G = prep.grid, W = prep.W, ink = prep.ink, jobs = [];
                var text = G.rows.map(function() { return G.cols.map(function() { return ''; }); });
                var conf = G.rows.map(function() { return G.cols.map(function() { return null; }); });
                G.rows.forEach(function(ry, r) {
                    G.cols.forEach(function(cx, c) {
                        var x0 = cx[0] + 2, x1 = cx[1] - 2, y0 = ry[0] + 2, y1 = ry[1] - 2, tinta = 0;
                        for (var y = y0; y <= y1 && tinta < 6; y += 2) for (var x = x0; x <= x1 && tinta < 6; x += 2) if (ink[y * W + x] === 1) tinta++;
                        if (tinta >= 6 && x1 > x0 && y1 > y0) jobs.push({ r: r, c: c, rect: { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } });
                    });
                });
                var total = jobs.length, hechos = 0;
                var pasada = function(lista, params, cb) {
                    return w.setParameters(params).then(function() {
                        return lista.reduce(function(pr, j) {
                            return pr.then(function() {
                                return w.recognize(prep.canvas, { rectangle: j.rect }).then(function(res) {
                                    cb(j, String((res.data && res.data.text) || '').replace(/\s+/g, ' ').trim(), res.data && res.data.confidence);
                                    hechos++; tick('Leyendo celdas', Math.min(1, hechos / (total * 1.6)));
                                });
                            });
                        }, Promise.resolve());
                    });
                };
                return pasada(jobs, { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' }, function(j, t, cf) { text[j.r][j.c] = t; conf[j.r][j.c] = cf; })
                    .then(function() {
                        // Relectura con solo dígitos de las celdas que parecen número
                        var nums = jobs.filter(function(j) { var t = text[j.r][j.c]; return t && /\d/.test(t) && !/[a-zA-ZÁÉÍÓÚÑáéíóúñ]{3}/.test(t); });
                        return pasada(nums, { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,' }, function(j, t, cf) {
                            if (t) { text[j.r][j.c] = t; conf[j.r][j.c] = cf; }
                        });
                    })
                    .then(function() { fin({ mode: 'celdas', grid: text, conf: conf }); });
            }).catch(fail);
        });
    });
}

// ── UI ──
var _invConsImp = null;   // {source, rows:[{...parsed, gasId, match, warnings}]}

function invConsImportOpen() {
    _invConsImp = null;
    // [3.11.0] Gasolina POR TIPO, como el reporte: el nivel de pedido es del tipo; el nivel solo se
    // captura aquí si el tipo todavía no tiene tambos y tiene UN total anterior (con tambos, se mide
    // tambo por tambo en el cuarto de gasolina).
    var fuelRows = (typeof invFuelTypeTotals === 'function' ? invFuelTypeTotals(invState.fuelTypes, invState.fuelTanks) : [])
        .filter(function(r) { return r.id; }).map(function(r) {
        var single = r.fromLegacy && r.tankIds.length === 1 ? r.tankIds[0] : null;
        return '<div style="display:grid;grid-template-columns:minmax(0,1fr) 110px 110px;gap: var(--space-xs);align-items:center;">'
            + '<span>⛽ ' + escapeHtml(r.name) + ' <span class="u-muted" style="font-size: var(--fs-xs);">(' + (r.fromLegacy ? 'total anterior' : r.drums + (r.drums === 1 ? ' tambo' : ' tambos')) + ' · ' + _invFmtNum(r.liters, 0) + ' L)</span></span>'
            + (single ? '<input type="number" inputmode="decimal" step="0.1" min="0" class="tp-input" data-fuel-level="' + escapeHtml(single) + '" placeholder="Restante" aria-label="Restante ' + escapeHtml(r.name) + '">'
                      : '<span class="u-muted" style="font-size: var(--fs-xs);">' + (r.drums ? 'por tambo, en el cuarto' : '—') + '</span>')
            + '<input type="number" inputmode="decimal" step="1" min="0" class="tp-input" data-fuel-type-reorder="' + escapeHtml(r.id) + '" value="' + (r.reorderLevel || '') + '" placeholder="Reorden" aria-label="Nivel de pedido ' + escapeHtml(r.name) + '">'
            + '</div>';
    }).join('');
    showModal({
        title: 'Importar reporte de consumibles',
        type: 'info',
        body: '<div class="inv-consimp" style="display:flex;flex-direction:column;gap: var(--space-sm);">'
            + '<div style="display:flex;flex-wrap:wrap;gap: var(--space-xs);align-items:center;">'
            + '<label class="tp-btn tp-btn-primary" style="display:inline-flex;cursor:pointer;">📂 Excel / CSV <span class="u-chip u-chip--ok" style="margin-left: var(--space-xs);">recomendado</span>'
            + '<input type="file" accept=".xlsx,.xls,.xlsm,.csv" style="display:none;" onchange="invConsImportFile(event)"></label>'
            + '<label class="tp-btn tp-btn-ghost" style="display:inline-flex;cursor:pointer;">🖼️ Imagen (OCR)'
            + '<input type="file" accept="image/*" style="display:none;" onchange="invConsImportImage(event)"></label>'
            + '</div>'
            + '<textarea id="inv-cons-paste" class="tp-input" rows="3" placeholder="…o pega aquí la tabla (Ctrl+V): selecciónala en el correo o en Excel y cópiala. También puedes pegar una captura de pantalla." style="width:100%;font-size: var(--fs-sm);"></textarea>'
            + '<div class="u-muted" style="font-size: var(--fs-xs);">La imagen es el camino menos exacto: usa una <strong>captura de pantalla</strong> (Win+Shift+S), no una foto del monitor, y revisa las filas marcadas.</div>'
            + '<label style="display:flex;gap: var(--space-sm);align-items:center;font-size: var(--fs-sm);">📅 Fecha de las lecturas <input type="date" id="inv-cons-date" class="tp-input" value="' + localToday() + '" max="' + localToday() + '" style="width:auto;"></label>'
            + '<div id="inv-cons-preview"></div>'
            + (fuelRows ? '<details open><summary style="font-weight:700;">⛽ Gasolina por tipo (se captura a mano: las gráficas del correo no se leen bien)</summary>'
                + '<div style="display:grid;grid-template-columns:minmax(0,1fr) 110px 110px;gap: var(--space-xs);margin-top: var(--space-xs);font-size: var(--fs-xs);" class="u-muted"><span></span><span>Restante</span><span>Reorden</span></div>'
                + '<div style="display:flex;flex-direction:column;gap: var(--space-xs);">' + fuelRows + '</div></details>' : '')
            + '</div>',
        buttons: [
            { label: 'Cancelar', onclick: function() { _invConsImp = null; _invCloseGlobalModal(); } },
            { label: '✅ Aplicar', cls: 'btn-primary', onclick: function() { invConsImportApply(); } }
        ]
    });
    var ta = document.getElementById('inv-cons-paste');
    if (ta) ta.addEventListener('paste', invConsImportPaste);
}

function _invConsSetStatus(html) {
    var host = document.getElementById('inv-cons-preview');
    if (host) host.innerHTML = html;
}

function invConsImportPaste(e) {
    var cd = e.clipboardData || window.clipboardData;
    if (!cd) return;
    var items = cd.items || [];
    for (var i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && /^image\//.test(items[i].type)) {
            e.preventDefault();
            _invConsRunOcr(items[i].getAsFile());
            return;
        }
    }
    var html = cd.getData && cd.getData('text/html');
    if (html && /<table/i.test(html)) {
        e.preventDefault();
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var grid = [];
        Array.prototype.forEach.call(doc.querySelectorAll('table'), function(t) {
            // Tablas anidadas: solo las de más afuera
            if (t.parentElement && t.parentElement.closest('table')) return;
            grid = grid.concat(_invHtmlTableToGrid(t));
        });
        _invConsShow(invConsParseGrid(grid), 'tabla pegada');
        return;
    }
    var text = cd.getData && cd.getData('text/plain');
    if (text) {
        e.preventDefault();
        e.target.value = text;
        var g = typeof _pnProjParseDelimited === 'function' ? _pnProjParseDelimited(text) : text.split('\n').map(function(l) { return l.split('\t'); });
        _invConsShow(invConsParseGrid(g), 'texto pegado');
    }
}

function invConsImportFile(ev) {
    var f = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!f) return;
    _invConsSetStatus('<p class="u-muted">Leyendo ' + escapeHtml(f.name) + '…</p>');
    var fail = function(msg) { _invConsSetStatus('<p style="color:var(--danger-text);">' + escapeHtml(msg) + '</p>'); };
    if (/\.csv$/i.test(f.name)) {
        var rd = new FileReader();
        rd.onload = function(e) { _invConsShow(invConsParseGrid(_pnProjParseDelimited(String(e.target.result || '').replace(/^﻿/, ''))), f.name); };
        rd.readAsText(f);
    } else {
        if (typeof _pnProjLoadXLSX !== 'function') { fail('El lector de Excel no está disponible.'); return; }
        _pnProjLoadXLSX(function(ok) {
            if (!ok) { fail('Sin conexión para cargar el lector de Excel. Copia la tabla y pégala en el recuadro.'); return; }
            var rd = new FileReader();
            rd.onload = function(e) {
                try {
                    var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    // La hoja buena es la que más filas de gases produce.
                    var best = [];
                    wb.SheetNames.forEach(function(n) {
                        var rows = invConsParseGrid(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true }));
                        if (rows.length > best.length) best = rows;
                    });
                    _invConsShow(best, f.name);
                } catch (err) { fail('No se pudo leer el Excel: ' + (err && err.message || err)); }
            };
            rd.readAsArrayBuffer(f);
        });
    }
    ev.target.value = '';
}

function invConsImportImage(ev) {
    var f = ev && ev.target && ev.target.files && ev.target.files[0];
    if (f) _invConsRunOcr(f);
    if (ev && ev.target) ev.target.value = '';
}

function _invConsRunOcr(blob) {
    _invConsSetStatus('<p class="u-muted" id="inv-cons-ocr-msg">Preparando el lector de imágenes… (la primera vez descarga ~5 MB)</p>');
    _invOcrImage(blob, function(status, p) {
        var el = document.getElementById('inv-cons-ocr-msg');
        if (el) el.textContent = status + '… ' + Math.round(p * 100) + '%';
    }).then(function(res) {
        var rows;
        if (res.mode === 'celdas') {
            rows = invConsParseGrid(res.grid);
            // Confianza del OCR en la celda del inventario (lo único que se guarda)
            rows.forEach(function(r) {
                var cf = r.invCol !== undefined && res.conf[r.rowNo - 1] ? res.conf[r.rowNo - 1][r.invCol] : null;
                if (typeof cf === 'number') r.conf = { inventory: cf };
            });
            _invConsShow(rows, 'imagen (OCR por celdas)', res.grid.length);
        } else {
            rows = invConsParseOcrLines(res.lines);
            _invConsShow(rows, 'imagen (OCR por renglones — poco confiable)', res.lines.length);
        }
    }, function(err) {
        _invConsSetStatus('<p style="color:var(--danger-text);">' + escapeHtml(err && err.message || String(err)) + '</p>');
    });
}

function _invConsShow(rows, source, ocrLines) {
    var gases = invState.gases || [];
    var date = (document.getElementById('inv-cons-date') || {}).value || localToday();
    var usados = {};
    var list = rows.map(function(r) {
        var m = invMatchGasByLabel(r.label, gases);
        // Dos filas no pueden escribir en el mismo cilindro
        var gas = m.gas && !usados[m.gas.id] ? m.gas : null;
        if (gas) usados[gas.id] = true;
        var warnings = invConsRowCheck(r);
        if (gas && r.inventory !== null && typeof invReadingWarning === 'function') {
            var rw = invReadingWarning(gas, r.inventory, date);
            if (rw) warnings.push(rw);
        }
        return Object.assign({}, r, { gasId: gas ? gas.id : '', matchWhy: gas ? m.why : (m.gas ? 'ese cilindro ya lo usa otra fila' : m.why), warnings: warnings });
    });
    _invConsImp = { source: source, rows: list, ocr: /OCR/.test(source) };
    invConsRenderPreview(ocrLines);
}

function invConsRenderPreview(ocrLines) {
    var host = document.getElementById('inv-cons-preview');
    if (!host || !_invConsImp) return;
    var S = _invConsImp, gases = (invState.gases || []).filter(function(g) { return g.status !== 'Empty'; });
    if (!S.rows.length) {
        host.innerHTML = '<p style="color:var(--danger-text);">No encontré filas de gases en ' + escapeHtml(S.source) + '.'
            + (S.ocr ? ' El lector vio ' + (ocrLines || 0) + ' renglones pero ninguno con nombre + 5 números. Prueba con una captura más nítida o con el Excel.' : ' Se buscan las columnas Consumible, Inventario, Consumo semanal, Consumo diario, Reposición y Límite.')
            + '</p>';
        return;
    }
    var opts = function(sel) {
        return '<option value="">— no importar —</option>' + gases.map(function(g) {
            return '<option value="' + escapeHtml(g.id) + '"' + (g.id === sel ? ' selected' : '') + '>' + escapeHtml(invGasReportLabel(g) + ' · #' + (g.controlNo || '') + (g.status && g.status !== 'In use' ? ' (' + (typeof uiLabel === 'function' ? uiLabel('gasStatus', g.status) : g.status) + ')' : '')) + '</option>';
        }).join('');
    };
    var nOk = S.rows.filter(function(r) { return r.gasId; }).length, nWarn = S.rows.filter(function(r) { return r.warnings.length; }).length;
    var h = '<div style="display:flex;flex-wrap:wrap;gap: var(--space-xs);margin-bottom: var(--space-xs);">'
        + '<span class="u-chip u-chip--neutral">' + S.rows.length + ' filas · ' + escapeHtml(S.source) + '</span>'
        + '<span class="u-chip u-chip--ok">' + nOk + ' con cilindro</span>'
        + (S.rows.length - nOk ? '<span class="u-chip u-chip--danger">' + (S.rows.length - nOk) + ' sin cilindro</span>' : '')
        + (nWarn ? '<span class="u-chip u-chip--warn">' + nWarn + ' por revisar</span>' : '')
        + '</div>'
        + '<div class="u-muted" style="font-size: var(--fs-xs);margin-bottom: var(--space-xs);">Se guarda solo el <strong>inventario</strong> (como lectura) y los <strong>días de reposición</strong>. Consumo, límite y status los calcula la app; la columna "la app" muestra con qué datos.</div>';
    h += '<div style="overflow-x:auto;"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-sm);">'
        + '<thead><tr><th style="text-align:left;">Del reporte</th><th style="text-align:left;">Cilindro</th><th>Inventario</th><th>Reposición</th><th>Correo: semanal · límite</th><th>La app: semanal · límite</th></tr></thead><tbody>';
    S.rows.forEach(function(r, i) {
        var g = gases.find(function(x) { return x.id === r.gasId; });
        var ro = g ? invGasReorder(g) : null;
        var warn = r.warnings.length;
        h += '<tr style="border-top:1px solid var(--border);' + (warn ? 'background:var(--warn-tint, var(--warn-bg));' : '') + '">'
            + '<td>' + escapeHtml(r.label) + (r.status ? ' <span class="u-chip ' + (r.status === 'comprar' ? 'u-chip--warn' : 'u-chip--ok') + '">' + (r.status === 'comprar' ? 'Comprar' : 'OK') + '</span>' : '')
            + (warn ? '<div style="color:var(--warn-text);font-size: var(--fs-xs);">⚠ ' + r.warnings.map(escapeHtml).join(' · ') + '</div>' : '')
            + (!r.gasId ? '<div style="color:var(--danger-text);font-size: var(--fs-xs);">' + escapeHtml(r.matchWhy || '') + '</div>' : '') + '</td>'
            + '<td><select class="tp-input" data-cons-gas="' + i + '" style="max-width:260px;">' + opts(r.gasId) + '</select></td>'
            + '<td><input type="number" inputmode="decimal" min="0" class="tp-input" data-cons-psi="' + i + '" value="' + (r.inventory !== null ? r.inventory : '') + '" style="width:96px;"></td>'
            + '<td><input type="number" inputmode="numeric" min="1" class="tp-input" data-cons-lead="' + i + '" value="' + (r.lead || '') + '" style="width:72px;"></td>'
            + '<td style="text-align:center;">' + _invFmtNum(r.weekly, 1) + ' · ' + _invFmtNum(r.limit, 2) + '</td>'
            + '<td style="text-align:center;">' + (ro && ro.status !== 'sinritmo' && ro.status !== 'sinlecturas' ? _invFmtNum(ro.weeklyPsi, 1) + ' · ' + _invFmtNum(ro.reorderPsi, 2) : '<span class="u-muted">sin ritmo aún</span>') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    host.innerHTML = h;
    if (typeof uiTableCards === 'function') { try { uiTableCards(host); } catch (e) {} }
}

function invConsImportApply() {
    var box = document.getElementById('globalModal');
    if (!box) return;
    var date = (document.getElementById('inv-cons-date') || {}).value || localToday();
    var todo = [];
    if (_invConsImp) _invConsImp.rows.forEach(function(r, i) {
        var gid = (box.querySelector('[data-cons-gas="' + i + '"]') || {}).value;
        var psi = parseFloat((box.querySelector('[data-cons-psi="' + i + '"]') || {}).value);
        var lead = parseFloat((box.querySelector('[data-cons-lead="' + i + '"]') || {}).value);
        if (gid && isFinite(psi)) todo.push({ gid: gid, psi: psi, lead: lead, label: r.label });
    });
    var fuel = [];
    Array.prototype.forEach.call(box.querySelectorAll('[data-fuel-level]'), function(inp) {
        var id = inp.getAttribute('data-fuel-level');
        var lvl = parseFloat(inp.value);
        var t = (invState.fuelTanks || []).find(function(x) { return x.id === id; });
        if (t && isFinite(lvl)) fuel.push({ t: t, level: lvl });
    });
    // [3.11.0] El nivel de pedido es del TIPO.
    var typeReo = [];
    Array.prototype.forEach.call(box.querySelectorAll('[data-fuel-type-reorder]'), function(inp) {
        var ty = invFuelTypesLive().find(function(x) { return x.id === inp.getAttribute('data-fuel-type-reorder'); });
        var ro = inp.value === '' ? null : parseFloat(inp.value);
        if (ty && (ro === null || isFinite(ro)) && (ro || null) !== (ty.reorderLevel || null)) typeReo.push({ ty: ty, reorder: ro || null });
    });
    var ids = todo.map(function(x) { return x.gid; });
    if (ids.some(function(id, i) { return ids.indexOf(id) !== i; })) { showToast('Dos filas apuntan al mismo cilindro. Corrige el selector antes de aplicar.', 'error'); return; }
    if (!todo.length && !fuel.length && !typeReo.length) { showToast('No hay nada que aplicar: carga el reporte o captura la gasolina.', 'warning'); return; }
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'importar el reporte de consumibles')) return;
    if (typeof undoPush === 'function') undoPush('inventory', 'Importar reporte de consumibles');

    var src = _invConsImp ? _invConsImp.source : 'captura';
    var nGas = 0, nLead = 0, nFuel = 0, avisos = 0;
    todo.forEach(function(x) {
        var res = invAddReading(x.gid, x.psi, { date: date, source: 'importacion', silent: true, skipSave: true });
        if (!res.ok) return;
        nGas++; if (res.warning) avisos++;
        var g = res.gas;
        if (x.lead > 0 && Math.round(x.lead) !== invGasLeadDays(g)) { g.leadDays = Math.round(x.lead); nLead++; }
        // El nombre del correo se recuerda: el próximo reporte empata solo y la app lo
        // imprime con las mismas palabras que el laboratorio.
        g.importAlias = String(x.label).replace(/\s+/g, ' ').trim().toUpperCase();
        g.updatedAt = new Date().toISOString();
    });
    fuel.forEach(function(f) {
        var r = invAddFuelReading(f.t.id, f.level, { date: date, source: 'importacion', silent: true, skipSave: true }); if (r.ok) nFuel++;
    });
    typeReo.forEach(function(x) { x.ty.reorderLevel = x.reorder; x.ty.updatedAt = new Date().toISOString(); });
    if (typeof invUpdateConsumptionModel === 'function') invUpdateConsumptionModel();
    invSave(); invRender(); invUpdateBadges();
    if (typeof auditLog === 'function') auditLog('inv', 'reporte_consumibles_importado', { type: 'gas', label: 'Reporte semanal' },
        nGas + ' lecturas de gas, ' + nFuel + ' de combustible, ' + nLead + ' tiempos de reposición · ' + date + ' · ' + src + (avisos ? ' · ' + avisos + ' con aviso' : ''));
    _invConsImp = null;
    _invCloseGlobalModal();
    showToast(nGas + ' lecturas de gas y ' + nFuel + ' de gasolina importadas' + (avisos ? ' (' + avisos + ' con aviso — revisa el historial)' : ''), avisos ? 'warning' : 'success');
}

// ══════════════════════════════════════════════════
// ZONE VISUAL MAP
// ══════════════════════════════════════════════════
// ══════════════════════════════════════════════════
// SVG FLOOR PLAN — Interactive Zone Map
// ══════════════════════════════════════════════════

// ══════════════════════════════════════════════════
// ZONE MAP — retícula responsiva (v16.5)
// Reemplaza el plano SVG editable: cada tarjeta de zona crece solo lo que
// necesitan sus slots (una zona de 2 no ocupa lo mismo que una de 14), sin
// espacio muerto y con objetivos táctiles de tamaño real (≥44px). El
// arrastre de cilindros (invInitZoneDrag/invDropCylinder/invUndoLastMove,
// más abajo) es el mismo motor que ya existía — solo dejó de tener quien
// emitiera `.inv-zone-slot` desde que el mapa pasó a SVG.
// ══════════════════════════════════════════════════
function _invCylColor(gas) {
    var expiry = invGasExpiry(gas);
    if (expiry.status === 'expired') return 'expired';
    // v21.1: usa los umbrales únicos (invGasLevel), no otros propios — el mapa pintaba
    // verde un cilindro que las alertas ya daban por bajo.
    var st = invGasLevel(gas).status;
    return st === 'critico' ? 'low' : st === 'bajo' ? 'mid' : 'ok';
}

function invRenderZoneMap(el) {
    // [3.10.0] La vista por defecto es el cuarto isométrico (js/cuarto.js); la retícula
    // de tarjetas se queda como alternativa de un toque.
    // [3.11.0] El cuarto de gasolina no tiene retícula: si es el elegido, siempre el plano.
    if (typeof invRoomRender === 'function' && (typeof uiPref !== 'function' || uiPref('invMapView') !== 'reticula' || uiPref('roomWhich') === 'gasolina' || uiPref('roomWhich') === 'lab')) {
        invRoomRender(el);
        return;
    }
    var search = (window._invZoneMapSearch || '').toLowerCase();

    var html = '<div class="inv-zonemap-toolbar" data-help="inv-zonemap-help">';
    if (typeof invRoomRender === 'function') {
        html += '<button type="button" class="tp-btn tp-btn-ghost" onclick="invRoomSetView(\'cuarto\')" style="white-space:nowrap;">🗺️ Ver el cuarto</button>';
    }
    html += '<input type="text" aria-label="Buscar cilindro, fórmula o zona" placeholder="Buscar cilindro, fórmula, zona…" value="' + escapeHtml(window._invZoneMapSearch || '') + '" oninput="window._invZoneMapSearch=this.value;_invDebouncedRender();" style="flex:1;min-width:140px;padding: var(--space-sm) var(--space-md);border:1px solid var(--tp-border);border-radius: var(--radius-xl);font-size:12px;">';
    if (_invUndoStack.length > 0) {
        html += '<button class="tp-btn tp-btn-ghost" onclick="invUndoLastMove()" style="font-size: var(--fs-sm);white-space:nowrap;">↶ Deshacer (' + _invUndoStack.length + ')</button>';
    }
    html += '</div>';

    html += '<div class="inv-zonemap-grid">';
    invState.zones.forEach(function(z) {
        var zGases = invState.gases.filter(function(g) { return g.zone && g.zone.startsWith(z.id); });
        var occPct = z.slots > 0 ? Math.round((zGases.length / z.slots) * 100) : 0;
        var tone = occPct > 80 ? 'danger' : occPct > 50 ? 'warn' : 'ok';

        html += '<div class="inv-zone-card inv-zone-card--' + tone + '">';
        html += '<div class="inv-zone-card-header"><span>' + escapeHtml(z.id) + ' · ' + escapeHtml(z.label) + '</span><span>' + zGases.length + '/' + z.slots + ' · ' + occPct + '%</span></div>';
        if (z.type) html += '<div class="inv-zone-card-type">' + escapeHtml(z.type) + '</div>';
        html += '<div class="inv-zone-slots">';
        for (var s = 1; s <= z.slots; s++) {
            var code = z.id + (s < 10 ? '0' : '') + s;
            var slotGas = zGases.find(function(g) { return g.zone === code; });
            if (slotGas) {
                var hay = (slotGas.formula + ' ' + (slotGas.controlNo || '') + ' ' + code).toLowerCase();
                var isMatch = !!search && hay.indexOf(search) >= 0;
                var isDim = !!search && !isMatch;
                var status = _invCylColor(slotGas);
                var lvl = invGasLevel(slotGas);
                html += '<button type="button" class="inv-zone-slot inv-zone-slot--' + status + (isMatch ? ' inv-zone-slot--match' : '') + (isDim ? ' inv-zone-slot--dim' : '') + '" data-zone-code="' + code + '" data-gas-id="' + slotGas.id + '" aria-label="' + code + ': ' + escapeHtml(slotGas.formula) + (slotGas.concNominal ? ' ' + escapeHtml(slotGas.concNominal) : '') + ', ' + lvl.pct + '%. Enter para seleccionar y mover." title="' + escapeHtml(slotGas.formula) + (slotGas.concNominal ? ' ' + escapeHtml(slotGas.concNominal) : '') + ' — ' + lvl.pct + '%">';
                html += '<span class="inv-zone-slot-formula">' + escapeHtml(slotGas.formula.split('/')[0]) + '</span>';
                html += '<span class="inv-zone-slot-meta">' + lvl.pct + '%</span>';
                html += '</button>';
            } else {
                html += '<button type="button" class="inv-zone-slot inv-zone-slot--empty" data-zone-code="' + code + '" aria-label="' + code + ': posición vacía">' + s + '</button>';
            }
        }
        html += '</div></div>';
    });
    html += '</div>';

    el.innerHTML = html;
    invInitZoneDrag(el);
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}


// ══════════════════════════════════════════════════
// LEGACY ZONE MAP (fallback)
// ══════════════════════════════════════════════════
function invShowZoneSlotDetail(code) {
    var gas = invState.gases.find(function(g){ return g.zone === code; });
    if (gas) {
        invShowTimeline(gas.id);
    } else {
        showToast('Posicion ' + code + ' libre', 'info');
    }
}

// ── Zone Map: Drag-and-Drop ──
/**
 * [v20] Envoltura sobre `gridDragInit` (app.js). Este motor NACIÓ aquí (v16.5, con la
 * alternativa de teclado añadida en v17.8) y era el único de la plataforma; al aparecer
 * el tablero de "Mi semana" hacían falta exactamente las mismas dos cosas, así que se
 * generalizó en vez de copiarlo. El comportamiento del mapa de gases no cambia: mismo
 * long-press de 380 ms, mismo umbral de 15 px, mismo Enter/Espacio con `detail === 0`,
 * misma clase `.inv-zone-slot--kbdsel`.
 */
function invInitZoneDrag(container) {
    if (typeof gridDragInit !== 'function') return;   // app.js carga antes; guarda por si acaso
    gridDragInit(container, {
        ns: 'inv-zone',
        itemSelector: '.inv-zone-slot',
        idAttr: 'data-gas-id',
        cellAttr: 'data-zone-code',
        selectedClass: 'inv-zone-slot--kbdsel',
        ghostWidth: 52,
        label: function(gasId) {
            var g = (invState.gases || []).find(function(x) { return x.id === gasId; });
            return g ? (g.formula + (g.controlNo ? ' #' + g.controlNo : '')) : 'Cilindro';
        },
        // Sólo las posiciones VACÍAS aceptan: es la regla que el mapa siempre tuvo.
        canDrop: function(gasId, from, to, el) { return !!to && to !== from && el && !el.getAttribute('data-gas-id'); },
        onDrop: function(gasId, from, to) { invDropCylinder(gasId, from, to); },
        onTap: function(code) { if (code) invShowZoneSlotDetail(code); }
    });
}



function invDropCylinder(gasId, sourceCode, targetCode) {
    var gas = invState.gases.find(function(g) { return g.id === gasId; });
    if (!gas || !targetCode || gas.zone === targetCode) return false;
    // [3.10.0] El candado va en la capa de datos (lo llaman la retícula y el cuarto).
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'mover cilindros')) return false;

    // Check if target is occupied
    var occupant = invState.gases.find(function(g) { return g.zone === targetCode; });
    if (occupant) {
        showToast('Posicion ' + targetCode + ' ocupada', 'warning');
        return false;
    }

    // Push to undo stack before moving
    _invUndoStack.push({ gasId: gasId, fromZone: sourceCode, toZone: targetCode, formula: gas.formula });
    if (_invUndoStack.length > _invUndoMaxSize) _invUndoStack.shift();

    // Move cylinder
    gas.zone = targetCode;
    gas.position = invZonePosition(targetCode);
    // Timeline entry
    if (!gas.timeline) gas.timeline = [];
    gas.timeline.push({ date: new Date().toISOString(), action: 'Reubicado: ' + (sourceCode || 'sin posición') + ' → ' + targetCode });
    if (typeof auditLog === 'function') {
        auditLog('inv', 'gas_moved', { type: 'gas', id: gas.id, label: gas.controlNo }, (gas.formula || '') + ': ' + (sourceCode || 'sin posición') + ' → ' + targetCode,
                 { before: { zone: sourceCode || '' }, after: { zone: targetCode } });
    }

    invSave();
    invRender();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    showToast(gas.formula + ' movido a ' + targetCode, 'success');
    return true;
}

/** [3.10.0] Número de posición de un código (A03 → 3, AB12 → 12). Una zona puede tener
 *  dos letras (invSaveZoneModal lo permite) y `code.slice(1)` daba NaN. */
function invZonePosition(code) {
    var m = /(\d+)$/.exec(String(code || ''));
    return m ? parseInt(m[1], 10) : 0;
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.11.0 — Tambos de gasolina: tipos, totales por tipo y escritores   ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Un tambo es un `invState.fuelTanks[i]` (los de siempre): su posición en el cuarto de
// gasolina es `tank.pos` ("T1-2") y su tipo `tank.typeId`, que apunta al catálogo
// `invState.fuelTypes` = [{id, name, color, regulation, reorderLevel, updatedAt, deleted}].
// El catálogo lo decide el laboratorio (cuántos tipos hay y cómo se llaman); un tambo sin
// `typeId` cae al tipo cuya `regulation` coincide con la suya, para que lo capturado antes
// de 3.11.0 se agrupe solo. Borrar un tipo deja marca (`deleted`): la fusión es aditiva.

var INV_FUEL_TYPE_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#0891b2', '#ea580c', '#ca8a04', '#db2777'];
var INV_FUEL_STATUSES = ['Cerrado', 'Abierto', 'Vacío'];
var INV_FUEL_DRUM_L = 225;          // capacidad de un tambo nuevo (se puede cambiar)
var INV_FUEL_GAL_L = 3.785411784;

/** Id estable de un tipo sembrado: dos equipos que siembran lo mismo no lo duplican. */
function invFuelTypeSeedId(name) {
    return 'ft_' + String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

/** Tipos sembrados de las regulaciones que ya traían los tambos. PURA. */
function invFuelTypesFromTanks(tanks) {
    var out = [], seen = {};
    (tanks || []).forEach(function(t) {
        var reg = t && String(t.regulation || '').trim();
        if (!reg || seen[reg]) return;
        seen[reg] = true;
        // [3.11.0] El nivel de pedido del tipo = el de sus totales anteriores (la suma, si eran varios).
        var reo = (tanks || []).filter(function(x) { return x && String(x.regulation || '').trim() === reg; })
            .reduce(function(s, x) { var v = parseFloat(x.reorderLevel); return s + (v > 0 ? v : 0); }, 0);
        out.push({ id: invFuelTypeSeedId(reg), name: reg, color: INV_FUEL_TYPE_COLORS[out.length % INV_FUEL_TYPE_COLORS.length], regulation: reg,
                   reorderLevel: reo > 0 ? reo : null });
    });
    return out;
}

/** Los tipos vivos (sin los borrados), en el orden del catálogo. */
function invFuelTypesLive(types) {
    return ((types || (typeof invState !== 'undefined' && invState && invState.fuelTypes)) || []).filter(function(t) { return t && t.id && !t.deleted; });
}

/** El tipo de un tambo: su `typeId`, o el tipo de su regulación, o null. PURA (recibe el catálogo). */
function invFuelTypeOf(tank, types) {
    if (!tank) return null;
    var live = invFuelTypesLive(types);
    if (tank.typeId) {
        var t = live.find(function(x) { return x.id === tank.typeId; });
        if (t) return t;
    }
    var reg = String(tank.regulation || '').trim();
    return reg ? (live.find(function(x) { return x.regulation === reg; }) || null) : null;
}

/** Litros de un tambo (los que se capturaron en galones se pasan a litros para sumar). */
function _invFuelLiters(v, unit) {
    var n = parseFloat(v);
    if (!isFinite(n)) return null;
    return unit === 'gal' ? n * INV_FUEL_GAL_L : n;
}

/**
 * LA definición del nivel de UN tambo. PURA. Mismos umbrales que los cilindros
 * (INV_LEVEL_CRITICAL_PCT / INV_LEVEL_LOW_PCT, como `_invLevelColor`): el cuarto no puede
 * decir "bien" de lo que el semáforo de Consumibles da por bajo.
 */
function invFuelTankLevel(t) {
    var cap = _invFuelLiters(t && t.capacity, t && t.unit);
    var lvl = _invFuelLiters(t && t.currentLevel, t && t.unit);
    var hasReading = !!(t && (t.readings || []).some(function(r) { return r && typeof r.level === 'number'; }));
    if (!(cap > 0) || lvl === null || (!hasReading && !(lvl > 0))) {
        return { pct: null, liters: lvl, capacity: cap > 0 ? cap : null, status: 'sinlecturas' };
    }
    var pct = Math.max(0, Math.min(100, Math.round(lvl / cap * 100)));
    var status = pct < INV_LEVEL_CRITICAL_PCT ? 'critico' : pct < INV_LEVEL_LOW_PCT ? 'bajo' : 'ok';
    return { pct: pct, liters: Math.round(lvl * 10) / 10, capacity: Math.round(cap * 10) / 10, status: status };
}

/** [3.11.0] Clave de "el mismo cilindro": especie y concentración, sin espacios ni mayúsculas. PURA. */
function invGasConsumableKey(g) {
    var f = String((g && (g.formula || g.gasType)) || '').toUpperCase().replace(/\s+/g, '');
    var c = String((g && g.concNominal) || '').toUpperCase().replace(/\s+/g, '').replace(/,/g, '.');
    return f + '|' + c;
}

/**
 * [3.11.0] LA definición de los cilindros INSTALADOS y de si hay stock del mismo. PURA.
 * Instalado = marcado "En uso", o en una pared con tablero (`opts.wallZones`, del plano del
 * cuarto) y no vacío. Stock = otro cilindro del mismo gas y concentración en almacén o reserva
 * (`Stock`/`Spare`), no instalado ni vacío; uno vencido se cuenta aparte (no sirve para cambiar).
 * @param gases invState.gases · opts {wallZones:[ids], parse(code)→{zone}}
 * @returns {rows:[{id, code, label, controlNo, pct, psi, level, expired, stock:[…], stockOk,
 *           stockExpired}], counts:{installed, critico, bajo, sinStock}}
 */
function invInstalledCylinders(gases, opts) {
    opts = opts || {};
    var walls = {};
    (opts.wallZones || []).forEach(function(z) { walls[String(z).toUpperCase()] = true; });
    var zoneOf = function(code) {
        if (opts.parse) { var p = opts.parse(code); return p ? p.zone : ''; }
        var m = /^([A-Za-z]+)/.exec(String(code || '').trim()); return m ? m[1].toUpperCase() : '';
    };
    var live = (gases || []).filter(function(g) { return g && g.id && g.status !== 'Empty'; });
    var isInst = function(g) { return g.status === 'In use' || (!!g.zone && !!walls[zoneOf(g.zone)]); };
    var inst = live.filter(isInst), spare = live.filter(function(g) { return !isInst(g) && (g.status === 'Stock' || g.status === 'Spare'); });
    var counts = { installed: inst.length, critico: 0, bajo: 0, sinStock: 0 };
    var rows = inst.map(function(g) {
        var lv = invGasLevel(g), key = invGasConsumableKey(g);
        var st = spare.filter(function(o) { return invGasConsumableKey(o) === key; }).map(function(o) {
            var ol = invGasLevel(o), ex = invGasExpiry(o);
            return { id: o.id, controlNo: o.controlNo || '', zone: o.zone || '', pct: ol.status === 'sinlecturas' ? null : ol.pct, expired: ex.status === 'expired' };
        });
        var ok = st.filter(function(x) { return !x.expired; }).length;
        if (lv.status === 'critico') counts.critico++;
        else if (lv.status === 'bajo') counts.bajo++;
        if (!ok) counts.sinStock++;
        return { id: g.id, code: g.zone || '', label: invGasReportLabel(g), controlNo: g.controlNo || '',
                 pct: lv.status === 'sinlecturas' ? null : lv.pct, psi: lv.psi, level: lv.status,
                 expired: invGasExpiry(g).status === 'expired', stock: st, stockOk: ok, stockExpired: st.length - ok };
    });
    rows.sort(function(a, b) { return String(a.code || '~').localeCompare(String(b.code || '~'), 'es', { numeric: true }); });
    return { rows: rows, counts: counts };
}

/**
 * [3.11.0] ¿Es un TOTAL ANTERIOR? Antes de registrar tambos, cada registro de ⛽ Combustible
 * era lo que había de un tipo entre todos sus tambos (por eso "400 L": no existe un tambo de
 * 400). Esos registros se marcan una vez (`legacyTotal: true`, `_invFuelLegacyMark`) y no son
 * tambos: no van en el cuarto ni cuentan como "sin lugar". Solo dan el total de su tipo
 * MIENTRAS ese tipo no tenga tambos registrados; sus lecturas siguen siendo la historia de
 * consumo del tipo. Un tambo nuevo nace con `legacyTotal: false`.
 */
function invFuelIsLegacyTotal(t) { return !!(t && t.legacyTotal === true); }

/** Litros consumidos por semana de VARIOS registros juntos (los de un tipo). PURA. */
function invFuelTypeWeeklyUsage(tanks, weeks) {
    var by = {};
    (tanks || []).forEach(function(t) {
        invFuelWeeklyUsage(t, 520).weeks.forEach(function(w) { by[w.monday] = (by[w.monday] || 0) + w.liters; });
    });
    var keys = Object.keys(by).sort().slice(-(weeks || 8));
    var list = keys.map(function(k) { return { monday: k, liters: Math.round(by[k] * 10) / 10 }; });
    var total = list.reduce(function(s, w) { return s + w.liters; }, 0);
    return { weeks: list, avgWeekly: list.length ? total / list.length : 0, n: list.length };
}

/**
 * LA definición de los totales por tipo de gasolina (lo que hay de cada una entre todos sus
 * tambos). PURA. Un tambo sin tipo va al grupo `id: null` ("Sin tipo"), que se declara.
 * Un tipo sin tambos registrados toma su total de sus TOTALES ANTERIORES (`fromLegacy`);
 * en cuanto tiene un tambo, los totales anteriores dejan de contar (no se suman dos veces).
 * @returns [{id, name, color, regulation, liters, capacity, pct, drums, legacy, fromLegacy,
 *            open, low, empty, reorderLevel, needsPurchase, tankIds, usage}]
 */
function invFuelTypeTotals(types, tanks) {
    var live = invFuelTypesLive(types);
    var mk = function(t) {
        return { id: t ? t.id : null, name: t ? t.name : 'Sin tipo', color: t ? (t.color || '#64748b') : '#94a3b8', regulation: t ? (t.regulation || '') : '',
                 liters: 0, capacity: 0, pct: null, drums: 0, legacy: 0, fromLegacy: false, open: 0, low: 0, empty: 0,
                 reorderLevel: t && parseFloat(t.reorderLevel) > 0 ? parseFloat(t.reorderLevel) : null, needsPurchase: false,
                 tankIds: [], _drums: [], _legacy: [] };
    };
    var rows = live.map(mk), none = mk(null);
    (tanks || []).forEach(function(tk) {
        if (!tk || !tk.id) return;
        var ty = invFuelTypeOf(tk, live);
        var row = ty ? rows.find(function(r) { return r.id === ty.id; }) : none;
        (invFuelIsLegacyTotal(tk) ? row._legacy : row._drums).push(tk);
    });
    var all = (none._drums.length || none._legacy.length) ? rows.concat([none]) : rows;
    all.forEach(function(r) {
        r.drums = r._drums.length;
        r.legacy = r._legacy.length;
        r.fromLegacy = !r.drums && r.legacy > 0;
        var use = r.drums ? r._drums : r._legacy;
        use.forEach(function(tk) {
            var lv = invFuelTankLevel(tk);
            r.tankIds.push(tk.id);
            if (lv.liters > 0) r.liters += lv.liters;
            if (lv.capacity) r.capacity += lv.capacity;
            if (tk.fuelStatus === 'Abierto') r.open++;
            if (!r.fromLegacy && (lv.status === 'critico' || lv.status === 'bajo')) r.low++;
            if (!r.fromLegacy && (tk.fuelStatus === 'Vacío' || lv.liters === 0)) r.empty++;
        });
        // El consumo por semana es la historia del TIPO: totales anteriores + tambos.
        r.usage = invFuelTypeWeeklyUsage(r._legacy.concat(r._drums), 8);
        delete r._drums; delete r._legacy;
        r.liters = Math.round(r.liters * 10) / 10;
        r.capacity = Math.round(r.capacity * 10) / 10;
        r.pct = r.capacity > 0 ? Math.round(r.liters / r.capacity * 100) : null;
        r.needsPurchase = r.reorderLevel !== null && r.liters <= r.reorderLevel;
    });
    return all;
}

/** Fusión del catálogo de tipos de dos equipos. PURA y SIMÉTRICA: por id, gana `updatedAt`. */
function invFuelTypesUnion(a, b) {
    var ss = (typeof stableStringify === 'function') ? stableStringify : JSON.stringify;
    var map = {}, order = [];
    (a || []).concat(b || []).forEach(function(t) {
        if (!t || !t.id) return;
        var prev = map[t.id];
        if (!prev) { map[t.id] = t; order.push(t.id); return; }
        var pu = prev.updatedAt || '', tu = t.updatedAt || '';
        if (tu > pu || (tu === pu && ss(t) > ss(prev))) map[t.id] = t;
    });
    return order.map(function(id) { return map[id]; });
}

/** ¿`incoming` trae algún tipo nuevo o más reciente que `base`? PURA (decide si hay que fusionar). */
function invFuelTypesNewTo(base, incoming) {
    var m = {};
    (base || []).forEach(function(t) { if (t && t.id) m[t.id] = t; });
    return (incoming || []).some(function(t) {
        if (!t || !t.id) return false;
        var b = m[t.id];
        return !b || (t.updatedAt || '') > (b.updatedAt || '');
    });
}

/** Siembra una sola vez el catálogo (de las regulaciones de los tambos que ya existen). */
function _invFuelTypesEnsure() {
    if (!invState) return;
    _invFuelLegacyMark();
    if (!Array.isArray(invState.fuelTypes)) invState.fuelTypes = invFuelTypesFromTanks(invState.fuelTanks);
}

/**
 * [3.11.0] Marca UNA vez cada registro: lo que existía sin posición en el cuarto era un total
 * por tipo (decisión del laboratorio: "no hay ninguno de 400"). Un registro ya marcado no se
 * vuelve a tocar, así que es idempotente; dos equipos marcan lo mismo.
 */
function _invFuelLegacyMark() {
    (invState.fuelTanks || []).forEach(function(t) {
        if (!t || t.legacyTotal !== undefined) return;
        t.legacyTotal = !t.pos;
        if (t.legacyTotal) {
            if (!t.timeline) t.timeline = [];
            t.timeline.push({ date: new Date().toISOString(), action: 'Marcado como total anterior (no es un tambo)' });
        }
    });
}

function _invFuelTank(id) { return (invState.fuelTanks || []).find(function(t) { return t && t.id === id; }) || null; }

/** Alta o edición de un tipo de gasolina. Devuelve {ok, type} o {ok:false, reason, field}. */
function invFuelTypeSave(o) {
    o = o || {};
    _invFuelTypesEnsure();
    var name = String(o.name || '').trim();
    if (!name) return { ok: false, reason: 'Escribe el nombre del tipo (Ej.: EURO VI).', field: 'name' };
    var live = invFuelTypesLive();
    var dup = live.find(function(t) { return t.id !== o.id && t.name.toLowerCase() === name.toLowerCase(); });
    if (dup) return { ok: false, reason: 'Ya hay un tipo con ese nombre.', field: 'name' };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'editar los tipos de gasolina')) return { ok: false, reason: 'Sin permiso' };
    var now = new Date().toISOString();
    var t = o.id ? invState.fuelTypes.find(function(x) { return x.id === o.id; }) : null;
    var before = t ? { name: t.name, color: t.color, regulation: t.regulation || '', reorderLevel: t.reorderLevel || null } : null;
    var reo = parseFloat(o.reorderLevel);
    if (!t) {
        t = { id: 'ft_' + invGenId(), name: name, color: o.color || INV_FUEL_TYPE_COLORS[live.length % INV_FUEL_TYPE_COLORS.length] };
        invState.fuelTypes.push(t);
    }
    t.name = name;
    if (o.color) t.color = o.color;
    t.regulation = String(o.regulation || '').trim();
    t.reorderLevel = reo > 0 ? reo : null;
    t.updatedAt = now;
    // Los tambos de este tipo descuentan por la regulación del tipo (es la llave de invLogTestUsage).
    var tocados = 0;
    if (t.regulation) (invState.fuelTanks || []).forEach(function(tk) {
        if (tk.typeId === t.id && tk.regulation !== t.regulation) { tk.regulation = t.regulation; tocados++; }
    });
    if (typeof auditLog === 'function') {
        auditLog('inv', before ? 'fuel_type_modified' : 'fuel_type_created', { type: 'fuel', id: t.id, label: t.name },
                 t.name + (t.regulation ? ' · ' + t.regulation : '') + (tocados ? ' · ' + tocados + ' tambo(s) ajustados' : ''),
                 { before: before, after: { name: t.name, color: t.color, regulation: t.regulation, reorderLevel: t.reorderLevel } });
    }
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    return { ok: true, type: t };
}

/** Quita un tipo del catálogo (deja marca). Se niega si algún tambo lo usa. */
function invFuelTypeDelete(id) {
    _invFuelTypesEnsure();
    var t = invState.fuelTypes.find(function(x) { return x.id === id && !x.deleted; });
    if (!t) return { ok: false, reason: 'Tipo no encontrado' };
    var usan = (invState.fuelTanks || []).filter(function(tk) { var ty = invFuelTypeOf(tk); return ty && ty.id === id; });
    if (usan.length) return { ok: false, reason: usan.length + ' tambo(s) son de este tipo: cámbiales el tipo primero.' };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'borrar un tipo de gasolina')) return { ok: false, reason: 'Sin permiso' };
    t.deleted = true;
    t.updatedAt = new Date().toISOString();
    if (typeof auditLog === 'function') auditLog('inv', 'fuel_type_deleted', { type: 'fuel', id: t.id, label: t.name }, t.name, { before: { name: t.name }, after: null });
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    return { ok: true };
}

/** LA forma de cambiarle el tipo a un tambo (y con él, la regulación de la que descuenta). */
function invFuelSetType(tankId, typeId, opts) {
    opts = opts || {};
    var tk = _invFuelTank(tankId);
    if (!tk) return { ok: false, reason: 'Tambo no encontrado' };
    var ty = typeId ? invFuelTypesLive().find(function(x) { return x.id === typeId; }) : null;
    if (typeId && !ty) return { ok: false, reason: 'Tipo no encontrado' };
    if ((tk.typeId || null) === (typeId || null)) return { ok: true, unchanged: true };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'cambiar el tipo de un tambo')) return { ok: false, reason: 'Sin permiso' };
    var before = { typeId: tk.typeId || null, regulation: tk.regulation || '' };
    tk.typeId = typeId || null;
    if (ty && ty.regulation) tk.regulation = ty.regulation;
    if (!tk.timeline) tk.timeline = [];
    tk.timeline.push({ date: new Date().toISOString(), action: 'Tipo: ' + (ty ? ty.name : 'sin tipo') });
    if (typeof auditLog === 'function') {
        auditLog('inv', 'fuel_type_set', { type: 'fuel', id: tk.id, label: tk.name || tk.id }, (ty ? ty.name : 'sin tipo') + (opts.via ? ' · ' + opts.via : ''),
                 { before: before, after: { typeId: tk.typeId, regulation: tk.regulation || '' } });
    }
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    return { ok: true };
}

/** LA forma de mover un tambo a otra posición del cuarto de gasolina. Devuelve true/false. */
function invFuelMove(tankId, code, opts) {
    opts = opts || {};
    var tk = _invFuelTank(tankId);
    if (!tk || !code || tk.pos === code) return false;
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'mover tambos')) return false;
    var occ = (invState.fuelTanks || []).find(function(t) { return t && t.id !== tankId && t.pos === code; });
    if (occ) { if (typeof showToast === 'function') showToast('La posición ' + code + ' está ocupada', 'warning'); return false; }
    var from = tk.pos || '';
    tk.pos = code;
    if (!tk.timeline) tk.timeline = [];
    tk.timeline.push({ date: new Date().toISOString(), action: 'Reubicado: ' + (from || 'sin posición') + ' → ' + code });
    if (typeof auditLog === 'function') {
        auditLog('inv', 'fuel_moved', { type: 'fuel', id: tk.id, label: tk.name || tk.id }, (from || 'sin posición') + ' → ' + code,
                 { before: { pos: from }, after: { pos: code } });
    }
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    if (!opts.silent && typeof showToast === 'function') showToast((tk.name || 'Tambo') + ' movido a ' + code, 'success');
    return true;
}

/** LA forma de cambiar el estatus de un tambo fuera de su formulario (Cerrado / Abierto / Vacío). */
function invFuelSetStatus(tankId, status, opts) {
    opts = opts || {};
    if (INV_FUEL_STATUSES.indexOf(status) < 0) return { ok: false, reason: 'Estatus desconocido' };
    var tk = _invFuelTank(tankId);
    if (!tk) return { ok: false, reason: 'Tambo no encontrado' };
    if (tk.fuelStatus === status) return { ok: true, unchanged: true };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'cambiar el estatus de un tambo')) return { ok: false, reason: 'Sin permiso' };
    var before = tk.fuelStatus || '';
    tk.fuelStatus = status;
    if (!tk.timeline) tk.timeline = [];
    tk.timeline.push({ date: new Date().toISOString(), action: 'Estatus: ' + (before || '?') + ' → ' + status });
    if (typeof auditLog === 'function') {
        auditLog('inv', 'fuel_status', { type: 'fuel', id: tk.id, label: tk.name || tk.id }, (before || '?') + ' → ' + status + (opts.via ? ' · ' + opts.via : ''),
                 { before: { fuelStatus: before }, after: { fuelStatus: status } });
    }
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    return { ok: true, before: before };
}

/**
 * Alta de un tambo en una posición del cuarto (el formulario corto del plano). Su nivel de
 * alta es su primera lectura (por invAddFuelReading, como en el formulario completo).
 * @param o {typeId, capacity, level, pos, name?}
 */
function invFuelTankCreate(o) {
    o = o || {};
    var cap = parseFloat(o.capacity);
    if (!(cap > 0)) return { ok: false, reason: 'Escribe la capacidad del tambo en litros.', field: 'capacity' };
    var lvl = o.level === '' || o.level == null ? cap : parseFloat(o.level);
    if (!isFinite(lvl) || lvl < 0) return { ok: false, reason: 'Escribe cuántos litros tiene.', field: 'level' };
    if (lvl > cap * 1.05) return { ok: false, reason: 'No puede tener más de lo que le cabe (' + cap + ' L).', field: 'level' };
    var ty = o.typeId ? invFuelTypesLive().find(function(x) { return x.id === o.typeId; }) : null;
    if (!ty) return { ok: false, reason: 'Elige el tipo de gasolina.', field: 'type' };
    if (o.pos && (invState.fuelTanks || []).some(function(t) { return t && t.pos === o.pos; })) return { ok: false, reason: 'La posición ' + o.pos + ' ya está ocupada.' };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'dar de alta un tambo')) return { ok: false, reason: 'Sin permiso' };
    var n = (invState.fuelTanks || []).filter(function(t) { var x = invFuelTypeOf(t); return !invFuelIsLegacyTotal(t) && x && x.id === ty.id; }).length + 1;
    var tk = {
        id: invGenId(), name: o.name || (ty.name + ' · tambo ' + n), fuelType: 'Gasolina Referencia', regulation: ty.regulation || '',
        typeId: ty.id, capacity: cap, currentLevel: lvl, unit: 'L', regDate: localToday(), pos: o.pos || '',
        fuelStatus: lvl >= cap ? 'Cerrado' : 'Abierto', readings: [], legacyTotal: false,
        timeline: [{ date: new Date().toISOString(), action: 'Recepción' + (o.pos ? ' en ' + o.pos : '') }]
    };
    if (!invState.fuelTanks) invState.fuelTanks = [];
    invState.fuelTanks.push(tk);
    if (typeof auditLog === 'function') auditLog('inv', 'fuel_created', { type: 'fuel', id: tk.id, label: tk.name }, ty.name + ' · ' + cap + ' L' + (o.pos ? ' · ' + o.pos : ''));
    invAddFuelReading(tk.id, lvl, { source: 'cuarto', silent: true, skipSave: true });
    if (typeof invUpdateConsumptionModel === 'function') invUpdateConsumptionModel();
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    return { ok: true, tank: tk };
}

var INV_GAS_STATUSES = ['In use', 'Stock', 'Spare', 'Empty'];
/**
 * [3.10.0] LA forma de cambiar el estatus de un cilindro fuera de su formulario
 * (el cuarto lo usa para avanzar el ciclo: recepción → conectado → en uso → vacío).
 * Deja línea de tiempo y auditoría con antes/después; el sello lo pone invSave().
 */
function invGasSetStatus(gasId, status, opts) {
    opts = opts || {};
    if (INV_GAS_STATUSES.indexOf(status) < 0) return { ok: false, reason: 'Estatus desconocido' };
    var g = (invState.gases || []).find(function(x) { return x && x.id === gasId; });
    if (!g) return { ok: false, reason: 'Cilindro no encontrado' };
    if (g.status === status) return { ok: true, unchanged: true };
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'cambiar el estatus de un cilindro')) return { ok: false, reason: 'Sin permiso' };
    var before = g.status;
    g.status = status;
    if (!g.timeline) g.timeline = [];
    g.timeline.push({ date: new Date().toISOString(), action: 'Cambio estatus: ' + before + ' → ' + status });
    if (typeof auditLog === 'function') {
        auditLog('inv', 'gas_status', { type: 'gas', id: g.id, label: g.controlNo }, (g.formula || '') + ': ' + before + ' → ' + status + (opts.via ? ' · ' + opts.via : ''),
                 { before: { status: before }, after: { status: status } });
    }
    invSave();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    if (typeof showToast === 'function') showToast((g.formula || 'Cilindro') + ' #' + (g.controlNo || '') + ': ' + (typeof uiLabel === 'function' ? uiLabel('gasStatus', status) : status), 'success');
    return { ok: true, before: before };
}

function invUndoLastMove() {
    if (_invUndoStack.length === 0) { showToast('Sin movimientos para deshacer', 'info'); return; }
    var last = _invUndoStack.pop();
    var gas = invState.gases.find(function(g) { return g.id === last.gasId; });
    if (!gas) { showToast('Gas no encontrado', 'error'); return; }
    // Check if original slot is now occupied
    var occupant = invState.gases.find(function(g) { return g.zone === last.fromZone && g.id !== last.gasId; });
    if (occupant) { showToast('Posicion ' + last.fromZone + ' ya ocupada — no se puede deshacer', 'warning'); return; }
    gas.zone = last.fromZone;
    gas.position = invZonePosition(last.fromZone);
    if (!gas.timeline) gas.timeline = [];
    gas.timeline.push({ date: new Date().toISOString(), action: 'Deshecho: ' + last.toZone + ' → ' + last.fromZone });
    invSave(); invRender();
    if (typeof fbPushModule === 'function') fbPushModule('inventory');
    showToast('Deshecho: ' + last.formula + ' regresado a ' + last.fromZone, 'success');
}

// ══════════════════════════════════════════════════
// CONSUMPTION CHARTS (Chart.js)
// ══════════════════════════════════════════════════
function invRenderCharts(el) {
    var chartType = window._invChartType || 'gas_psi';

    var html = '<div class="tp-card"><div class="tp-card-title" data-help="inv-charts-help"><span>Gráficas de Consumo</span></div>';
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;">';
    html += '<button class="tp-btn ' + (chartType === 'gas_psi' ? 'tp-btn-primary' : 'tp-btn-ghost') +
        '" onclick="window._invChartType=\'gas_psi\';invRender();" style="font-size: var(--fs-sm);">PSI por Cilindro</button>';
    html += '<button class="tp-btn ' + (chartType === 'fuel_level' ? 'tp-btn-primary' : 'tp-btn-ghost') +
        '" onclick="window._invChartType=\'fuel_level\';invRender();" style="font-size: var(--fs-sm);">Combustible</button>';
    html += '<button class="tp-btn ' + (chartType === 'gas_compare' ? 'tp-btn-primary' : 'tp-btn-ghost') +
        '" onclick="window._invChartType=\'gas_compare\';invRender();" style="font-size: var(--fs-sm);">Comparar Gases</button>';
    html += '</div>';

    var _invChartId = 'inv_' + chartType;
    html += (typeof chartConfigBuildPanel === 'function' ? chartConfigBuildPanel(_invChartId, '_invChartInstance', {rerenderFn:'invRender();'}) : '');
    var _invCH = typeof chartConfigGet === 'function' ? chartConfigGet(_invChartId).height : 300;
    html += '<div id="' + _invChartId + '-wrapper" style="position:relative;height:' + _invCH + 'px;margin-bottom: var(--space-md);">';
    html += '<canvas id="inv-chart-main"></canvas>';
    html += '</div>';

    if (chartType === 'gas_psi') {
        var gasesWithReadings = invState.gases.filter(function(g){ return g.readings && g.readings.length >= 2; });
        html += '<div style="margin-bottom: var(--space-sm);"><select id="inv-chart-gas-sel" onchange="invDrawMainChart()" class="tp-select" style="width:100%;">';
        gasesWithReadings.forEach(function(g) {
            html += '<option value="' + g.id + '">' + g.formula + ' ' + (g.concNominal||'') + ' #' + g.controlNo + '</option>';
        });
        html += '</select></div>';
    }

    html += '</div>';
    el.innerHTML = html;
    setTimeout(function(){ invDrawMainChart(); }, 50);
}

function invDrawMainChart() {
    var canvas = document.getElementById('inv-chart-main');
    if (!canvas || typeof Chart === 'undefined') return;
    if (window._invChartInstance) window._invChartInstance.destroy();

    var chartType = window._invChartType || 'gas_psi';
    var colors = ['#06b6d4','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899','#3b82f6','#84cc16'];

    if (chartType === 'gas_psi') {
        var sel = document.getElementById('inv-chart-gas-sel');
        var gasId = sel ? sel.value : null;
        var g = invState.gases.find(function(x){ return x.id === gasId; });
        if (!g || !g.readings || g.readings.length < 2) return;

        var readings = g.readings;
        var labels = readings.map(function(r){ return r.date.slice(5); });
        var psiVals = readings.map(function(r){ return r.psi; });

        // Projection (4 weeks)
        var n = psiVals.length;
        var dailyDrop = 0;
        if (n >= 2) {
            var d1 = new Date(readings[0].date), d2 = new Date(readings[n-1].date);
            var daySpan = Math.max(1, (d2 - d1) / 86400000);
            dailyDrop = (psiVals[0] - psiVals[n-1]) / daySpan;
        }
        var projLabels = [], projVals = [];
        var lastDate = new Date(readings[n-1].date);
        for (var w = 1; w <= 4; w++) {
            var pd = new Date(lastDate); pd.setDate(pd.getDate() + 7*w);
            projLabels.push(pd.toISOString().slice(5,10));
            projVals.push(Math.max(0, Math.round(psiVals[n-1] - dailyDrop*7*w)));
        }
        var allLabels = labels.concat(projLabels);
        var actualData = psiVals.concat(new Array(4).fill(null));
        var projData = new Array(n).fill(null);
        projData[n-1] = psiVals[n-1];
        projData = projData.concat(projVals);

        window._invChartInstance = new Chart(canvas, {
            type:'line', data:{ labels:allLabels, datasets:[
                { label:'PSI Actual', data:actualData, borderColor:'#06b6d4', backgroundColor:'rgba(6,182,212,0.1)', fill:true, tension:0.3, pointRadius:3 },
                { label:'Proyeccion', data:projData, borderColor:'#f59e0b', borderDash:[5,3], pointRadius:2, fill:false, tension:0.3 }
            ]},
            options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{ labels:{ color:'#94a3b8', font:{size:10} } } }, scales:{ x:{ ticks:{ color:'#64748b', font:{size:9} } }, y:{ ticks:{ color:'#64748b', font:{size:9} }, title:{ display:true, text:'PSI', color:'#94a3b8' } } } }
        });
    }
    else if (chartType === 'fuel_level') {
        var tanks = (invState.fuelTanks || []).filter(function(t){ return t.readings && t.readings.length >= 1; });
        var allDates = {};
        tanks.forEach(function(t){ t.readings.forEach(function(r){ allDates[r.date] = true; }); });
        var labels = Object.keys(allDates).sort();
        var datasets = tanks.map(function(t, i) {
            var data = labels.map(function(d) {
                var r = t.readings.find(function(rd){ return rd.date === d; });
                return r ? r.level : null;
            });
            return { label:t.name, data:data, borderColor:colors[i % colors.length], fill:false, spanGaps:true, tension:0.3, pointRadius:3 };
        });

        window._invChartInstance = new Chart(canvas, {
            type:'line', data:{ labels:labels.map(function(l){ return l.slice(5); }), datasets:datasets },
            options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{ labels:{ color:'#94a3b8', font:{size:9} } } }, scales:{ x:{ ticks:{ color:'#64748b', font:{size:9} } }, y:{ ticks:{ color:'#64748b', font:{size:9} }, title:{ display:true, text:'Litros', color:'#94a3b8' } } } }
        });
    }
    else if (chartType === 'gas_compare') {
        var gases = invState.gases.filter(function(g){ return g.status === 'In use' && g.readings && g.readings.length >= 2; });
        var allDates = {};
        gases.forEach(function(g){ g.readings.forEach(function(r){ allDates[r.date] = true; }); });
        var labels = Object.keys(allDates).sort();
        var datasets = gases.map(function(g, i) {
            var firstPsi = g.readings[0].psi;
            var data = labels.map(function(d) {
                var r = g.readings.find(function(rd){ return rd.date === d; });
                return r ? Math.round((r.psi / firstPsi) * 100) : null;
            });
            return { label:g.formula + ' ' + (g.concNominal||''), data:data, borderColor:colors[i % colors.length], fill:false, spanGaps:true, tension:0.3, pointRadius:2 };
        });

        window._invChartInstance = new Chart(canvas, {
            type:'line', data:{ labels:labels.map(function(l){ return l.slice(5); }), datasets:datasets },
            options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{ labels:{ color:'#94a3b8', font:{size:8} } } }, scales:{ x:{ ticks:{ color:'#64748b', font:{size:9} } }, y:{ ticks:{ color:'#64748b', font:{size:9} }, title:{ display:true, text:'% Restante', color:'#94a3b8' } } } }
        });
    }
}

function invRenderConfig(el) {
    var html = '<div class="tp-card"><div class="tp-card-title"><span>Configuración de Zonas</span>';
    html += '<button class="tp-btn tp-btn-primary" onclick="invAddZone()" style="font-size: var(--fs-sm);">+ Agregar Zona</button></div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Edita el layout de tu cuarto de gases. Cada zona tiene un ID, nombre, slots y tipo.</div>';

    invState.zones.forEach(function(z, idx) {
        var occupied = invState.gases.filter(function(g){ return g.zone && g.zone.startsWith(z.id); }).length;
        html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-sm) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);flex-wrap:wrap;">';
        html += '<div style="font-weight:800;font-size:14px;width:30px;text-align:center;color:var(--tp-amber);">' + z.id + '</div>';
        html += '<div style="flex:1;min-width:120px;"><div style="font-size: var(--fs-sm);font-weight:600;">' + z.label + '</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + z.slots + ' slots | ' + z.type + ' | ' + occupied + ' ocupados</div></div>';
        html += '<div style="display:flex;gap: var(--space-xs);">';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invEditZone(' + idx + ')" style="font-size: var(--fs-sm);" title="Editar" aria-label="Editar zona">\u270F</button>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invDeleteZone(' + idx + ')" style="font-size: var(--fs-sm);color:var(--tp-red);" title="Eliminar" aria-label="Eliminar zona">\u2715</button>';
        html += '</div></div>';
    });
    html += '</div>';

    // Gas types config
    html += '<div class="tp-card"><div class="tp-card-title"><span>Tipos de Gas</span>';
    html += '<button class="tp-btn tp-btn-primary" onclick="invAddGasType()" style="font-size: var(--fs-sm);">+ Agregar Tipo</button></div>';
    invState.gasTypes.forEach(function(gt, idx) {
        html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);">';
        html += '<div style="flex:1;font-size: var(--fs-xs);"><strong>' + gt.formula + '</strong> — ' + gt.name + '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + gt.concs.join(', ') + '</div>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invEditGasType(' + idx + ')" style="font-size: var(--fs-sm);" title="Editar" aria-label="Editar tipo de gas">\u270F</button>';
        html += '<button class="tp-btn tp-btn-ghost" onclick="invDeleteGasType(' + idx + ')" style="font-size: var(--fs-sm);color:var(--tp-red);" title="Eliminar" aria-label="Eliminar tipo de gas">\u2715</button>';
        html += '</div>';
    });
    html += '</div>';

    // Fuel types config  
    html += '<div class="tp-card"><div class="tp-card-title"><span>Combustibles Registrados</span></div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + ((invState.fuelTanks||[]).length) + ' tambos. Administralos desde la pestana Combustible.</div>';
    html += '</div>';

    // Data management
    html += '<div class="tp-card"><div class="tp-card-title"><span>Datos</span></div>';
    html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invExportGases()" style="font-size: var(--fs-sm);">Exportar JSON</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="invImportGases()" style="font-size: var(--fs-sm);">Importar JSON</button>';
    html += '<button class="tp-btn tp-btn-danger" onclick="showConfirm(\'Borrar TODOS los datos de inventario?\',function(){if(typeof undoPush===\\x27function\\x27)undoPush(\\x27inventory\\x27,\\x27Resetear inventario\\x27);invState.gases=[];invState.equipment=[];invState.fuelTanks=[];invState.usageLog=[];invSave();invRender();invUpdateBadges();showToast(\\x27Inventario reseteado\\x27,\\x27success\\x27,null,undoPop);},{title:\'Resetear inventario\',type:\'danger\',confirmText:\'Borrar todo\'})" style="font-size: var(--fs-xs);">Resetear</button>';
    html += '</div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-xs);">' + invState.gases.length + ' gases, ' + invState.equipment.length + ' equipos, ' + (invState.usageLog||[]).length + ' registros de uso</div>';
    html += '</div>';

    el.innerHTML = html;
}

function invAddZone() {
    invShowZoneModal(null);
}

function invEditZone(idx) {
    invShowZoneModal(idx);
}

// v16.5: siguiente letra libre para el ID de zona \u2014 se precarga, sigue siendo editable
function _invNextFreeZoneId() {
    var used = {};
    invState.zones.forEach(function(z) { used[z.id] = true; });
    for (var c = 65; c <= 90; c++) {
        var letter = String.fromCharCode(c);
        if (!used[letter]) return letter;
    }
    return '';
}

function invShowZoneModal(idx) {
    var z = (idx !== null && idx !== undefined) ? invState.zones[idx] : null;
    var isEdit = !!z;
    var v = function(f,d){ return z ? (z[f]||'') : (d||''); };
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:400px;margin:40px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>' +
        '<h3 style="margin:0 0 12px;color:var(--text);">' + (isEdit ? 'Editar Zona ' + v('id') : 'Nueva Zona') + '</h3>' +
        '<div style="display:grid;gap: var(--space-md);">' +
        (!isEdit ? '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">ID</label><input id="inv-zone-id" maxlength="2" value="' + _invNextFreeZoneId() + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);font-size:16px;text-transform:uppercase;"></div>' : '') +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nombre</label><input id="inv-zone-label" value="' + v('label', 'Zona') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Cantidad de slots</label><input id="inv-zone-slots" data-num="step" inputmode="numeric" type="number" value="' + v('slots', '10') + '" min="1" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '</div>' +
        '<details style="margin-top: var(--space-md);"><summary style="font-size: var(--fs-sm);color:var(--muted);font-weight:700;cursor:pointer;padding:6px 0;">M\u00e1s detalles (tipo de zona)</summary>' +
        '<div style="padding-top: var(--space-sm);"><select id="inv-zone-type" data-chips style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);">' +
        '<option value="online"' + (v('type')==='online'?' selected':'') + '>En línea</option>' +
        '<option value="offline"' + (v('type','offline')==='offline'?' selected':'') + '>Fuera de línea</option>' +
        '<option value="special"' + (v('type')==='special'?' selected':'') + '>Especial</option>' +
        '<option value="fuel"' + (v('type')==='fuel'?' selected':'') + '>Combustible</option>' +
        '</select></div></details>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveZoneModal(' + (isEdit ? idx : -1) + ')" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
}

function invSaveZoneModal(idx) {
    var isEdit = idx >= 0;
    var id, label, slots, type;

    if (!isEdit) {
        id = (document.getElementById('inv-zone-id').value || '').trim().toUpperCase();
        if (!id || id.length > 2) { showToast('ID debe ser 1-2 caracteres', 'error'); return; }
        if (invState.zones.some(function(z){ return z.id === id; })) { showToast('Zona ' + id + ' ya existe', 'error'); return; }
    }

    label = document.getElementById('inv-zone-label').value.trim();
    slots = parseInt(document.getElementById('inv-zone-slots').value);
    type = document.getElementById('inv-zone-type').value;

    if (!label) { showToast('Nombre requerido', 'error'); return; }

    if (isEdit) {
        var z = invState.zones[idx];
        z.label = label;
        if (!isNaN(slots) && slots > 0) z.slots = slots;
        z.type = type;
    } else {
        invState.zones.push({ id: id, label: label, slots: slots || 10, type: type || 'offline' });
    }

    invSave(); invRender();
    document.getElementById('invModal').style.display = 'none';
}

function invDeleteZone(idx) {
    var z = invState.zones[idx]; if (!z) return;
    var occupied = invState.gases.filter(function(g){ return g.zone && g.zone.startsWith(z.id); }).length;
    if (occupied > 0) { showToast('Zona ' + z.id + ' tiene ' + occupied + ' cilindros. Reubícalos primero.', 'warning'); return; }
    showConfirmDialog({ title: '¿Eliminar la zona ' + z.id + '?', message: 'Podrás deshacerlo unos segundos.', type: 'danger', confirmText: 'Eliminar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('inventory', 'Se eliminó la zona ' + z.id, function() { invState.zones.splice(idx, 1); invSave(); invRender(); });
    });
}

function invAddGasType() {
    invShowGasTypeModal(null);
}

function invEditGasType(idx) {
    invShowGasTypeModal(idx);
}

function invShowGasTypeModal(idx) {
    var gt = (idx !== null && idx !== undefined) ? invState.gasTypes[idx] : null;
    var isEdit = !!gt;
    var v = function(f,d){ return gt ? (gt[f]||'') : (d||''); };
    var concsVal = gt ? gt.concs.join(', ') : '';
    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:400px;margin:40px auto;background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);position:relative;">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;">\u2715</button>' +
        '<h3 style="margin:0 0 12px;color:var(--text);">' + (isEdit ? 'Editar Tipo de Gas' : 'Nuevo Tipo de Gas') + '</h3>' +
        '<div style="display:grid;gap: var(--space-md);">' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Nombre completo (ej: Propano/Aire)</label><input id="inv-gt-name" value="' + v('name') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Formula (ej: C3H8/Air)</label><input id="inv-gt-formula" value="' + v('formula') + '" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '<div><label style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;">Concentraciones (separadas por coma)</label><input id="inv-gt-concs" value="' + concsVal + '" placeholder="ej: 2 ppm, 5 ppm, 10 ppm" style="width:100%;padding: var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);"></div>' +
        '</div>' +
        '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-lg);">' +
        '<button onclick="invSaveGasTypeModal(' + (isEdit ? idx : -1) + ')" style="flex:1;padding: var(--space-md);background:#0f766e;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:700;">Guardar</button>' +
        (isEdit ? '<button type="button" class="u-danger-link" onclick="invConfirmDelete(\x27gasType\x27,' + idx + ')">Eliminar</button>' : '') +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="padding: var(--space-md);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
}

function invSaveGasTypeModal(idx) {
    var isEdit = idx >= 0;
    var name = document.getElementById('inv-gt-name').value.trim();
    var formula = document.getElementById('inv-gt-formula').value.trim();
    var concsStr = document.getElementById('inv-gt-concs').value.trim();

    if (!name) { showToast('Nombre requerido', 'error'); return; }

    var concs = concsStr ? concsStr.split(',').map(function(c){ return c.trim(); }) : ['-'];

    if (isEdit) {
        var gt = invState.gasTypes[idx];
        gt.name = name;
        gt.formula = formula || name;
        gt.concs = concs;
    } else {
        invState.gasTypes.push({ name: name, formula: formula || name, concs: concs });
    }

    invSave(); invRender();
    document.getElementById('invModal').style.display = 'none';
}

function invDeleteGasType(idx) { invConfirmDelete('gasType', idx); }

// ══════════════════════════════════════════════════════════════════════
// [v24] LA forma de borrar UNA cosa de Consumibles: dice qué se borra, confirma
// (decisión del laboratorio: preguntar Y ofrecer deshacer) y deja "Deshacer" unos
// segundos. Antes había cinco caminos en línea dentro de `onclick`, sin deshacer, con
// "Eliminar cilindro?" sin nombre ni signo de apertura.
// ══════════════════════════════════════════════════════════════════════
function invConfirmDelete(kind, ref) {
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'eliminar en Consumibles')) return;
    var name = '', what = '', extra = '', run = null;
    if (kind === 'gas') {
        var g = invState.gases.find(function(x) { return x.id === ref; }); if (!g) return;
        what = 'el cilindro'; name = (g.controlNo || '') + (g.formula ? ' · ' + g.formula : '');
        run = function() { invDeleteGas(ref); };
    } else if (kind === 'equipment') {
        var e = invState.equipment.find(function(x) { return x.id === ref; }); if (!e) return;
        what = 'el instrumento'; name = e.name || e.f11Id || '';
        run = function() { invState.equipment = invState.equipment.filter(function(x) { return x.id !== ref; }); invSave(); invRender(); };
    } else if (kind === 'asset') {
        var a = (invState.assets || []).find(function(x) { return x.id === ref; }); if (!a) return;
        var hijos = (invState.equipment || []).filter(function(x) { return x.assetId === ref; }).length;
        what = 'el equipo'; name = a.name || '';
        extra = hijos ? 'Sus ' + hijos + ' instrumento(s) quedarán sin equipo padre.' : '';
        run = function() { invState.assets = invState.assets.filter(function(x) { return x.id !== ref; }); invSave(); invRender(); };
    } else if (kind === 'activity') {
        var m = (invState.maintActivities || []).find(function(x) { return x.id === ref; }); if (!m) return;
        what = 'la actividad'; name = m.activity || m.name || '';
        run = function() { invState.maintActivities = invState.maintActivities.filter(function(x) { return x.id !== ref; }); invSave(); invRender(); };
    } else if (kind === 'gasType') {
        var t = (invState.gasTypes || [])[ref]; if (!t) return;
        what = 'el tipo de gas'; name = t.name || '';
        run = function() { invState.gasTypes.splice(ref, 1); invSave(); invRender(); };
    } else return;
    var label = 'Se eliminó ' + what + (name ? ' ' + name : '');
    showConfirmDialog({
        title: '¿Eliminar ' + what + (name ? ' «' + escapeHtml(name) + '»' : '') + '?',
        message: (extra ? extra + '\n' : '') + 'Podrás deshacerlo unos segundos.',
        type: 'danger', confirmText: 'Eliminar', cancelText: 'Cancelar'
    }).then(function(ok) {
        if (!ok) return;
        var modal = document.getElementById('invModal');
        if (modal) modal.style.display = 'none';
        undoableAction('inventory', label, run);
    });
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [QW3] TREND CHART — Gas consumption over time (Chart.js)          ║
// ╚══════════════════════════════════════════════════════════════════════╝

function invShowTrendChart(gasId) {
    var g = invState.gases.find(function(x) { return x.id === gasId; });
    if (!g || !g.readings || g.readings.length < 2) {
        showToast('Necesita al menos 2 lecturas para graficar', 'info');
        return;
    }

    var modal = document.getElementById('invModal');
    modal.style.display = 'block';
    modal.innerHTML = '<div style="max-width:520px;margin:20px auto;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-xl);padding:var(--space-lg);position:relative;color:var(--text);box-shadow:var(--shadow-xl);">' +
        '<button onclick="document.getElementById(\x27invModal\x27).style.display=\x27none\x27" style="position:absolute;top:8px;right:12px;background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);">\u2715</button>' +
        '<h3 style="margin:0 0 2px;color:#06b6d4;">' + g.formula + ' ' + (g.concNominal || '') + '</h3>' +
        '<div style="font-size: var(--fs-sm);color:var(--muted);font-weight:600;margin-bottom: var(--space-md);">#' + g.controlNo + ' | Zona ' + (g.zone || '?') + ' | ' + g.readings.length + ' lecturas</div>' +
        '<canvas id="inv-trend-canvas" style="width:100%;height:220px;"></canvas>' +
        '<div id="inv-trend-stats" style="margin-top: var(--space-md);"></div>' +
        '</div>';

    // Slight delay to ensure DOM is ready
    setTimeout(function() { invDrawTrendChart(g); }, 50);
}

function invDrawTrendChart(g) {
    var canvas = document.getElementById('inv-trend-canvas');
    if (!canvas || typeof Chart === 'undefined') {
        showToast('No se pudo cargar la librería de gráficas. Recarga la página; si sigue, avisa que la red la bloquea.', 'error');
        return;
    }

    var readings = g.readings;
    var labels = readings.map(function(r) { return r.date; });
    var psiVals = readings.map(function(r) { return r.psi; });

    // Calculate linear regression for projection
    var n = psiVals.length;
    var sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    for (var i = 0; i < n; i++) {
        sumX += i; sumY += psiVals[i]; sumXY += i * psiVals[i]; sumXX += i * i;
    }
    var slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    var intercept = (sumY - slope * sumX) / n;
    var dailyDrop = 0;
    if (n >= 2) {
        var firstDate = new Date(readings[0].date);
        var lastDate = new Date(readings[n - 1].date);
        var daySpan = Math.max(1, (lastDate - firstDate) / (1000 * 60 * 60 * 24));
        dailyDrop = (psiVals[0] - psiVals[n - 1]) / daySpan;
    }

    // Project 4 more weeks
    var projLabels = [];
    var projVals = [];
    var lastDate = new Date(readings[n - 1].date);
    var lastPsi = psiVals[n - 1];
    for (var w = 1; w <= 4; w++) {
        var d = new Date(lastDate);
        d.setDate(d.getDate() + 7 * w);
        var projPsi = Math.max(0, lastPsi - dailyDrop * 7 * w);
        projLabels.push(d.toISOString().slice(5, 10));
        projVals.push(Math.round(projPsi));
    }

    var allLabels = labels.map(function(l) { return l.slice(5); }).concat(projLabels);
    var actualData = psiVals.concat(new Array(4).fill(null));
    var projData = new Array(n).fill(null);
    projData[n - 1] = psiVals[n - 1]; // connect line
    projData = projData.concat(projVals);

    // Depletion line at threshold
    var depletionPsi = g.limitPsi || 150;

    // Destruir la instancia previa: recrear sobre el mismo canvas lanza
    // "Canvas is already in use" y fuga contextos (patrón window._* de CLAUDE.md)
    if (window._invForecastChart) { try { window._invForecastChart.destroy(); } catch(e) {} }
    window._invForecastChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: allLabels,
            datasets: [
                {
                    label: 'PSI Actual',
                    data: actualData,
                    borderColor: '#06b6d4',
                    backgroundColor: 'rgba(6,182,212,0.1)',
                    fill: true,
                    tension: 0.3,
                    pointRadius: 4,
                    pointBackgroundColor: '#06b6d4',
                    borderWidth: 2
                },
                {
                    label: 'Proyeccion',
                    data: projData,
                    borderColor: '#f59e0b',
                    borderDash: [6, 3],
                    fill: false,
                    tension: 0,
                    pointRadius: 3,
                    pointBackgroundColor: '#f59e0b',
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: true, labels: { color: '#94a3b8', font: { size: 10 } } },
                annotation: undefined
            },
            scales: {
                x: { ticks: { color: '#64748b', font: { size: 9 } }, grid: { color: 'rgba(71,85,105,0.2)' } },
                y: { ticks: { color: '#64748b', font: { size: 9 } }, grid: { color: 'rgba(71,85,105,0.2)' }, beginAtZero: false }
            }
        }
    });

    // Stats below chart
    var daysToEmpty = dailyDrop > 0 ? Math.round(lastPsi / dailyDrop) : 999;
    var emptyDate = new Date(lastDate);
    emptyDate.setDate(emptyDate.getDate() + daysToEmpty);
    var weeklyDrop = dailyDrop * 7;
    var statsEl = document.getElementById('inv-trend-stats');
    if (statsEl) {
        statsEl.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap: var(--space-sm);">' +
            '<div style="padding: var(--space-sm);border:1px solid #1e293b;border-radius: var(--radius-lg);text-align:center;"><div style="font-size:14px;font-weight:700;color:#06b6d4;">' + lastPsi + '</div><div style="font-size: var(--fs-xs);color:var(--muted);">PSI actual</div></div>' +
            '<div style="padding: var(--space-sm);border:1px solid #1e293b;border-radius: var(--radius-lg);text-align:center;"><div style="font-size:14px;font-weight:700;color:var(--warn-text);">' + dailyDrop.toFixed(1) + '</div><div style="font-size: var(--fs-xs);color:var(--muted);">PSI/dia</div></div>' +
            '<div style="padding: var(--space-sm);border:1px solid #1e293b;border-radius: var(--radius-lg);text-align:center;"><div style="font-size:14px;font-weight:700;color:var(--warn-text);">' + weeklyDrop.toFixed(0) + '</div><div style="font-size: var(--fs-xs);color:var(--muted);">PSI/semana</div></div>' +
            '<div style="padding: var(--space-sm);border:1px solid #1e293b;border-radius: var(--radius-lg);text-align:center;"><div style="font-size:14px;font-weight:700;color:' + (daysToEmpty < 30 ? '#ef4444' : '#10b981') + ';">' + (daysToEmpty > 365 ? '>1a' : daysToEmpty + 'd') + '</div><div style="font-size: var(--fs-xs);color:var(--muted);">días restantes</div></div>' +
            '<div style="padding: var(--space-sm);border:1px solid #1e293b;border-radius: var(--radius-lg);text-align:center;"><div style="font-size:14px;font-weight:700;color:' + (daysToEmpty < 30 ? '#ef4444' : '#10b981') + ';">' + (daysToEmpty > 365 ? '>1 ano' : emptyDate.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })) + '</div><div style="font-size: var(--fs-xs);color:var(--muted);">fecha vacio</div></div>' +
            '</div>';
    }
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [QW4] REORDER ALERTS — Smart alerts with reorder specs           ║
// ╚══════════════════════════════════════════════════════════════════════╝

// [v24.3] Sobre invGasReorder (LA definición del punto de reorden). Antes tenía su
// propia tasa — primera contra última lectura, contando recargas y lecturas
// automáticas — y avisaba por "menos de 6 semanas para llegar a 0 PSI", un criterio
// que no era el del laboratorio ni el del resto de la app.
function invCheckReorderAlerts() {
    var alerts = [];
    invState.gases.forEach(function(g) {
        if (g.status === 'Empty' || g.status === 'Spare') return;
        var ro = invGasReorder(g);
        if (!ro.needsPurchase) return;
        var daily = ro.weeklyPsi / 7;
        var daysLeft = daily > 0 ? Math.round(ro.psi / daily) : null;
        var hasSpare = invState.gases.some(function(s) {
            return s.id !== g.id && s.formula === g.formula && s.concNominal === g.concNominal && s.status === 'Spare';
        });
        alerts.push({
            gasId: g.id, controlNo: g.controlNo, formula: g.formula, concNominal: g.concNominal,
            gasType: g.gasType, traceability: g.traceability || 'EPA', zone: g.zone,
            currentPsi: ro.psi, reorderPsi: ro.reorderPsi, leadDays: ro.leadDays,
            dailyDrop: daily, daysLeft: daysLeft,
            weeksLeft: daysLeft === null ? null : Math.round(daysLeft / 7 * 10) / 10,
            hasSpare: hasSpare,
            // Crítica: al ritmo actual se acaba ANTES de que llegue el pedido.
            urgency: (daysLeft !== null && daysLeft < ro.leadDays) ? 'critica' : 'alta'
        });
    });
    alerts.sort(function(a, b) { return (a.daysLeft === null ? 1e9 : a.daysLeft) - (b.daysLeft === null ? 1e9 : b.daysLeft); });
    return alerts;
}

function invRenderReorderAlerts() {
    var alerts = invCheckReorderAlerts();
    if (alerts.length === 0) return '';

    var html = '<div class="tp-card" style="border-left:3px solid #f97316;">';
    html += '<div class="tp-card-title"><span>🛒 Por comprar</span></div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Cilindros en o bajo su límite inferior (consumo por día hábil × días de reposición × ' + INV_REORDER_SAFETY + '). Crítica = al ritmo actual se acaba antes de que llegue el pedido.</div>';

    alerts.forEach(function(a) {
        var urgClr = a.urgency === 'critica' ? '#ef4444' : a.urgency === 'alta' ? '#f59e0b' : '#3b82f6';
        html += '<div style="padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-xs);border:1px solid ' + urgClr + '30;border-radius: var(--radius-lg);background:' + urgClr + '08;">';
        html += '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-xs);">';
        html += '<div>';
        html += '<span style="font-weight:700;font-size: var(--fs-sm);">' + a.formula + ' ' + (a.concNominal || '') + '</span>';
        html += ' <span style="font-size: var(--fs-xs);color:var(--tp-dim);">#' + a.controlNo + ' (' + (a.zone || '?') + ')</span>';
        html += '</div>';
        html += '<span style="font-size: var(--fs-sm);font-weight:700;padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);background:' + urgClr + '20;color:' + urgClr + ';border:1px solid ' + urgClr + '40;">COMPRAR' + (a.weeksLeft !== null ? ' · ~' + a.weeksLeft + ' sem' : '') + '</span>';
        html += '</div>';
        html += '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-xs);font-size: var(--fs-xs);flex-wrap:wrap;">';
        html += '<span style="color:var(--tp-dim);">Actual: <strong>' + a.currentPsi + ' psi</strong></span>';
        html += '<span style="color:var(--tp-dim);">Consumo: <strong>' + a.dailyDrop.toFixed(1) + ' psi/día</strong></span>';
        html += '<span style="color:var(--tp-dim);">Límite: <strong>' + Math.round(a.reorderPsi) + ' psi</strong></span>';
        html += '<span style="color:var(--tp-dim);">Reposición: <strong>' + a.leadDays + ' días</strong></span>';
        if (a.daysLeft !== null) html += '<span style="color:var(--tp-dim);">Vacío en: <strong style="color:' + urgClr + ';">' + a.daysLeft + ' días</strong></span>';
        if (a.hasSpare) {
            html += '<span style="color:var(--ok-text);font-weight:700;">Spare disponible</span>';
        } else {
            html += '<span style="color:var(--danger-text);font-weight:700;">SIN SPARE</span>';
        }
        html += '</div>';
        // Reorder spec
        html += '<div style="margin-top: var(--space-sm);padding: var(--space-xs) var(--space-sm);border-radius: var(--radius-md);background:rgba(249,115,22,0.06);border:1px dashed ' + urgClr + '30;font-size: var(--fs-xs);color:#f97316;">';
        html += '<strong>Reorden:</strong> ' + a.gasType + ' | ' + (a.concNominal || '') + ' | Trazabilidad: ' + a.traceability;
        html += '</div>';
        html += '</div>';
    });

    html += '</div>';
    return html;
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [INV-ANOMALY] Anomaly Detection — Leak & Unusual Consumption      ║
// ╚══════════════════════════════════════════════════════════════════════╝

function invDetectAnomalies() {
    var anomalies = [];
    invState.gases.forEach(function(g) {
        if (g.status === 'Empty' || !g.readings || g.readings.length < 3) return;
        var rdgs = g.readings.filter(function(r) { return r && !r.auto; }).sort(invReadingCmp);

        // Calculate average daily drop rate from all consecutive pairs
        var drops = [];
        for (var i = 1; i < rdgs.length; i++) {
            // [3.16.0] Mañana→tarde son 8 h: medio día como mínimo, no un día entero.
            var daysDiff = Math.max(0.33, invReadingDays(rdgs[i]) - invReadingDays(rdgs[i-1]));
            var psiDrop = rdgs[i-1].psi - rdgs[i].psi;
            if (psiDrop > 0) drops.push(psiDrop / daysDiff);
        }
        if (drops.length < 2) return;

        // Mean and std deviation of daily drop rates
        var mean = drops.reduce(function(s, v) { return s + v; }, 0) / drops.length;
        var variance = drops.reduce(function(s, v) { return s + (v - mean) * (v - mean); }, 0) / drops.length;
        var std = Math.sqrt(variance);
        if (mean <= 0) return;

        // Check latest drop against historical pattern
        var lastDrop = rdgs[rdgs.length - 2].psi - rdgs[rdgs.length - 1].psi;
        var lastDays = Math.max(1, Math.round((new Date(rdgs[rdgs.length - 1].date) - new Date(rdgs[rdgs.length - 2].date)) / 86400000));
        var lastRate = lastDrop / lastDays;

        if (lastDrop <= 0) return; // refill or no change

        var zScore = std > 0 ? (lastRate - mean) / std : 0;
        var ratio = lastRate / mean;

        if (ratio >= 3 || zScore >= 3) {
            anomalies.push({
                gasId: g.id, controlNo: g.controlNo, formula: g.formula,
                concNominal: g.concNominal, zone: g.zone,
                type: 'leak', severity: 'critica',
                message: 'Posible FUGA: caida de ' + lastDrop.toFixed(0) + ' psi en ' + lastDays + 'd (' + ratio.toFixed(1) + 'x promedio)',
                lastPsi: rdgs[rdgs.length - 1].psi, drop: lastDrop, ratio: ratio,
                date: rdgs[rdgs.length - 1].date
            });
        } else if (ratio >= 2 || zScore >= 2) {
            anomalies.push({
                gasId: g.id, controlNo: g.controlNo, formula: g.formula,
                concNominal: g.concNominal, zone: g.zone,
                type: 'unusual', severity: 'alta',
                message: 'Consumo inusual: caida de ' + lastDrop.toFixed(0) + ' psi en ' + lastDays + 'd (' + ratio.toFixed(1) + 'x promedio)',
                lastPsi: rdgs[rdgs.length - 1].psi, drop: lastDrop, ratio: ratio,
                date: rdgs[rdgs.length - 1].date
            });
        }
    });

    anomalies.sort(function(a, b) { return a.severity === 'critica' ? -1 : 1; });
    return anomalies;
}

function invRenderAnomalyBanner() {
    var anomalies = invDetectAnomalies();
    if (anomalies.length === 0) return '';

    var html = '<div class="tp-card" style="border-left:3px solid #ef4444;background:rgba(239,68,68,0.04);">';
    html += '<div class="tp-card-title"><span style="color:var(--danger-text);">Anomalias Detectadas (' + anomalies.length + ')</span></div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Cilindros con consumo inusual vs. su patron historico.</div>';

    anomalies.forEach(function(a) {
        var clr = a.severity === 'critica' ? '#ef4444' : '#f59e0b';
        var icon = a.type === 'leak' ? '🚨' : '⚠️';
        html += '<div style="padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-xs);border:1px solid ' + clr + '30;border-radius: var(--radius-lg);background:' + clr + '08;">';
        html += '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-xs);">';
        html += '<div>';
        html += '<span style="font-size:13px;">' + icon + '</span> ';
        html += '<span style="font-weight:700;font-size: var(--fs-sm);">' + a.formula + ' ' + (a.concNominal || '') + '</span>';
        html += ' <span style="font-size: var(--fs-xs);color:var(--tp-dim);">#' + a.controlNo + ' (' + (a.zone || '?') + ')</span>';
        html += '</div>';
        html += '<span style="font-size: var(--fs-sm);font-weight:700;padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);background:' + clr + '20;color:' + clr + ';border:1px solid ' + clr + '40;text-transform:uppercase;">' + a.severity + '</span>';
        html += '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-xs);">' + a.message + '</div>';
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-2xs);">Actual: <strong>' + a.lastPsi + ' psi</strong> | Fecha: ' + a.date + '</div>';
        html += '</div>';
    });

    html += '</div>';
    return html;
}

// ══════════════════════════════════════════════════
// IMPROVED PREDICTION — Bayesian blend with reference rates
// ══════════════════════════════════════════════════

var INV_REFERENCE_RATES = {
    'CO/N2': 3.5, 'NO/N2': 3.0, 'CO2/N2': 2.5, 'CH4/Air': 2.0,
    'C3H8/Air': 2.8, 'N2O/N2': 2.0, 'ZERO': 1.5, 'H2/He': 1.0, 'O2/N2': 1.5
};

// ══════════════════════════════════════════════════
// MEJORA D: WEEKLY PLAN FORECAST
// ══════════════════════════════════════════════════

// v15.9 — Forecast normalizado para superficies (tablero HOY, tarjeta de inventario, alertas
// del Panel): "¿alcanza el gas/gasolina para las pruebas pendientes?" en dos alcances:
// 'semana' (plan semanal aceptado) y 'plan' (déficit total del plan de producción).
// Números vivos: se recalcula cuando cambia el modelo de consumo, el plan o el día.
var _invForecastCache = { key: '', data: null };
function invForecastGasNeeds() {
    var modelAt = (invState.consumption && invState.consumption.updatedAt) || '';
    var planKey = '';
    if (typeof tpState !== 'undefined' && tpState.weeklyPlans && tpState.weeklyPlans.length) {
        var lp = tpState.weeklyPlans[tpState.weeklyPlans.length - 1];
        planKey = (lp.weekDate || '') + ':' + (lp.items ? lp.items.filter(function(i) { return !i.completed; }).length : 0);
    }
    var key = modelAt + '|' + planKey + '|' + localToday();
    if (_invForecastCache.key === key && _invForecastCache.data) return _invForecastCache.data;

    if (!invState.consumption) invUpdateConsumptionModel();
    var perType = (invState.consumption && invState.consumption.perType) || {};
    var out = [];

    // 1) Alcance SEMANA — reutiliza el forecast del plan semanal aceptado
    var weekly = invForecastForWeeklyPlan();
    if (weekly && weekly.items) {
        weekly.items.forEach(function(it) {
            if (it.recommendation !== 'AGOTADO' && it.recommendation !== 'REORDENAR') return;
            out.push({
                kind: it.type, scope: 'semana', name: it.name, formula: it.formula || null,
                requerido: Math.round(it.estimatedUsage), disponible: Math.round(it.currentLevel),
                deficit: Math.max(0, Math.round(it.estimatedUsage - it.currentLevel)),
                pruebasPend: weekly.testCount, unit: it.unit,
                severidad: it.recommendation === 'AGOTADO' ? 'critical' : 'warning'
            });
        });
    }

    // 2) Alcance PLAN — déficit total del plan de producción (tpGetAnalysis) × consumo aprendido
    if (typeof tpGetAnalysis === 'function') {
        var pendingByReg = {}, totalPend = 0;
        try {
            tpGetAnalysis().forEach(function(a) {
                if (a.deficit > 0) {
                    var r = a.reg || 'General';
                    pendingByReg[r] = (pendingByReg[r] || 0) + a.deficit;
                    totalPend += a.deficit;
                }
            });
        } catch (e) {}
        // Gas: requerido por fórmula (solo estimados aprendidos, n>0); disponible = In use + Full
        var needByFormula = {};
        Object.keys(pendingByReg).forEach(function(reg) {
            var t = perType[reg];
            if (!t) return;
            Object.keys(t.gases).forEach(function(f) {
                if (!(t.gases[f].n > 0)) return;
                needByFormula[f] = (needByFormula[f] || 0) + t.gases[f].est * pendingByReg[reg];
            });
        });
        Object.keys(needByFormula).forEach(function(f) {
            var req = Math.round(needByFormula[f]);
            if (req <= 0) return;
            var avail = 0;
            (invState.gases || []).forEach(function(g) {
                if (g.formula !== f) return;
                // [v23.2] `'Full'` NO EXISTE. El vocabulario real de un cilindro es
                // `Stock | In use | Empty | Spare` (único escritor: el <select> del alta).
                // `'Full'` aparecía una sola vez en todo el repo: esta comparación. La
                // rama nunca se ejecutó, así que la presión disponible sub-contaba
                // cualquier cilindro que no estuviera 'In use' — justo los de reserva,
                // que son los que responden la pregunta "¿me alcanza para el plan?".
                // `Empty` sí se excluye: está vacío.
                if (g.status === 'Empty') return;
                if (g.readings && g.readings.length) avail += g.readings[g.readings.length - 1].psi || 0;
                else avail += g.initialPsi || INV_PSI_NOMINAL_FALLBACK;
            });
            if (avail >= req) return; // alcanza — sin alerta
            out.push({
                kind: 'gas', scope: 'plan', name: f, formula: f,
                requerido: req, disponible: Math.round(avail), deficit: req - Math.round(avail),
                pruebasPend: totalPend, unit: 'psi',
                severidad: avail < req * 0.5 ? 'critical' : 'warning'
            });
        });
        // Gasolina por regulación
        Object.keys(pendingByReg).forEach(function(reg) {
            var t = perType[reg];
            if (!t || !t.fuelL || !(t.fuelL.n > 0)) return;
            var req = Math.round(t.fuelL.est * pendingByReg[reg]);
            if (req <= 0) return;
            var avail = 0;
            (invState.fuelTanks || []).forEach(function(tank) {
                if (tank.regulation === reg) avail += tank.currentLevel || 0;
            });
            if (avail >= req) return;
            out.push({
                kind: 'fuel', scope: 'plan', name: 'Gasolina ' + reg, formula: null,
                requerido: req, disponible: Math.round(avail), deficit: req - Math.round(avail),
                pruebasPend: pendingByReg[reg], unit: t.fuelL.unit || 'L',
                severidad: avail < req * 0.5 ? 'critical' : 'warning'
            });
        });
    }

    _invForecastCache = { key: key, data: out };
    return out;
}

function invForecastForWeeklyPlan(rates) {
    // Get latest accepted weekly plan from Test Plan module
    if (typeof tpState === 'undefined' || !tpState.weeklyPlans) return null;
    var plan = tpState.weeklyPlans.slice().reverse().find(function(p) { return p.accepted && p.items; });
    if (!plan) return null;

    var pendingItems = plan.items.filter(function(i) { return !i.completed; });
    if (pendingItems.length === 0) return null;

    if (!rates) rates = invCalcConsumptionRates();

    // Count tests by regulation
    var regCounts = {};
    pendingItems.forEach(function(item) {
        var reg = item.reg || (item.desc ? item.desc.split(' ')[0] : 'General');
        regCounts[reg] = (regCounts[reg] || 0) + 1;
    });

    var result = {
        planLabel: 'Semana ' + (plan.weekDate || ''),
        testCount: pendingItems.length,
        items: []
    };

    // Gas forecast
    invState.gases.filter(function(g) {
        return g.status === 'In use' && g.readings && g.readings.length > 0;
    }).forEach(function(g) {
        var lastPsi = g.readings[g.readings.length - 1].psi;
        var totalNeeded = 0;

        Object.keys(regCounts).forEach(function(reg) {
            if (rates.gas[g.formula] && rates.gas[g.formula][reg]) {
                totalNeeded += rates.gas[g.formula][reg].ewma * regCounts[reg];
            }
        });

        if (totalNeeded <= 0) return;

        var postPlan = lastPsi - totalNeeded;
        var pctUsage = lastPsi > 0 ? Math.round((totalNeeded / lastPsi) * 100) : 100;
        var depletion = invPredictDepletion(g);
        var daysAfterPlan = depletion ? depletion.daysLeft : 999;
        var needsReorder = postPlan < 200 || pctUsage > 80;

        var recommendation = 'OK';
        if (postPlan <= 0) recommendation = 'AGOTADO';
        else if (needsReorder) recommendation = 'REORDENAR';
        else if (pctUsage > 50) recommendation = 'MONITOREAR';

        result.items.push({
            type: 'gas',
            name: g.formula + ' ' + (g.concNominal || '') + ' #' + g.controlNo,
            formula: g.formula,
            currentLevel: lastPsi,
            estimatedUsage: totalNeeded,
            postPlanLevel: postPlan,
            pctUsage: pctUsage,
            daysAfterPlan: daysAfterPlan,
            needsReorder: needsReorder,
            recommendation: recommendation,
            unit: 'psi'
        });
    });

    // Fuel forecast
    (invState.fuelTanks || []).filter(function(t) {
        return t.readings && t.readings.length >= 1 && t.regulation;
    }).forEach(function(t) {
        var lastLevel = t.readings[t.readings.length - 1].level;
        var reg = t.regulation;
        if (!regCounts[reg]) return;
        if (!rates.fuel[reg] || rates.fuel[reg].ewma <= 0) return;

        var totalNeeded = rates.fuel[reg].ewma * regCounts[reg];
        var postPlan = lastLevel - totalNeeded;
        var pctUsage = lastLevel > 0 ? Math.round((totalNeeded / lastLevel) * 100) : 100;
        var needsReorder = postPlan < (t.capacity * 0.15) || pctUsage > 80;

        var recommendation = 'OK';
        if (postPlan <= 0) recommendation = 'AGOTADO';
        else if (needsReorder) recommendation = 'REORDENAR';
        else if (pctUsage > 50) recommendation = 'MONITOREAR';

        result.items.push({
            type: 'fuel',
            name: t.name,
            currentLevel: lastLevel,
            estimatedUsage: totalNeeded,
            postPlanLevel: postPlan,
            pctUsage: pctUsage,
            needsReorder: needsReorder,
            recommendation: recommendation,
            unit: t.unit || 'L'
        });
    });

    return result;
}

function invExportWeeklyForecast() {
    var rates = invCalcConsumptionRates();
    var forecast = invForecastForWeeklyPlan(rates);
    if (!forecast || forecast.items.length === 0) {
        showToast('No hay forecast disponible', 'warning');
        return;
    }

    var csv = 'Consumible,Tipo,Nivel Actual,Uso Estimado Plan,Nivel Post-Plan,% Uso,Recomendacion\n';
    forecast.items.forEach(function(item) {
        csv += '"' + item.name + '",' + item.type + ',' + item.currentLevel + ',' +
               item.estimatedUsage.toFixed(1) + ',' + item.postPlanLevel.toFixed(1) + ',' +
               item.pctUsage + '%,' + item.recommendation + '\n';
    });

    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'forecast_semanal_' + localToday() + '.csv';
    a.click();
    showToast('Forecast exportado', 'success');
}

// ══════════════════════════════════════════════════
// COP15-F11 — Exportación CSV/PDF e importación en bloque (v16.4)
// ══════════════════════════════════════════════════
function _invCsvCell(v) {
    var s = (v === null || v === undefined) ? '' : String(v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
}
function _invDownloadCsv(csv, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = filename;
    a.click();
    if (typeof showToast === 'function') showToast('Exportado: ' + filename, 'success');
}

function invExportF11Equipos() {
    var csv = 'ID,Equipo,Laboratorio,Marca,Modelo,No. Serie,Estatus,¿Requiere calibración? (auto),Cal. vencidas (auto),Notas\n';
    (invState.assets || []).forEach(function(a) {
        var instrs = invState.equipment.filter(function(e) { return e.assetId === a.id; });
        var requiere = instrs.some(function(e) { return e.requiresCal !== 'No'; }) ? 'Sí' : 'No';
        var vencidas = instrs.filter(function(e) { return invCalStatus(e).code === 'vencido'; }).length;
        csv += [a.id, a.name, a.lab, a.brand, a.model, a.serialNo, a.status, requiere, vencidas, a.notes || ''].map(_invCsvCell).join(',') + '\n';
    });
    _invDownloadCsv(csv, 'COP15-F11_Equipos_' + localToday() + '.csv');
}

function invExportF11Calibracion() {
    var csv = 'No.,Equipo,Laboratorio (auto),Marca,Descripción / Magnitud calibrada,Modelo,No. Serie,ID KMM,¿Requiere calibración?,Tipo,Frecuencia,Proveedor (¿quién calibra?),Trazabilidad,Lugar,Última calibración,Próxima calibración (auto),Estatus (auto),No. Certificado,Rango máximo,Rango de uso,Error máx. permitido,Ubicación física,Crítico NMX,Certificado PDF / Comentarios\n';
    invState.equipment.forEach(function(e, i) {
        var asset = (invState.assets || []).find(function(a) { return a.id === e.assetId; });
        var st = invCalStatus(e);
        var statusLabel = { noaplica: 'NO APLICA', sinregistro: 'SIN REGISTRO', vencido: 'VENCIDO', porvencer: 'POR VENCER', vigente: 'VIGENTE' }[st.code];
        csv += [
            e.f11Id || ('E' + (i + 1)), asset ? asset.name : '', asset ? asset.lab : '', e.brand || '', e.magnitude || e.type || '', e.model || '', e.serialNo || '',
            e.kmmId || '', e.requiresCal === 'Si' ? 'Sí' : 'No', e.calType || '', e.calFreq || '', e.calLab || '', e.traceability || '', e.calPlace || '',
            e.lastCalDate || '', e.nextCalDate || '', statusLabel, e.calCertNo || '', e.rangeMax || '', e.rangeUse || '', e.maxError || '', e.location || '',
            e.critical === 'Si' ? 'Sí' : 'No', e.comments || ''
        ].map(_invCsvCell).join(',') + '\n';
    });
    _invDownloadCsv(csv, 'COP15-F11_Calibracion_' + localToday() + '.csv');
}

function invExportF11Actividades() {
    var csv = 'ID Act.,Equipo,Actividad,Frecuencia,Semana inicio (1-52),Responsable\n';
    (invState.maintActivities || []).forEach(function(a) {
        var asset = (invState.assets || []).find(function(x) { return x.id === a.assetId; });
        csv += [a.id, asset ? asset.name : '', a.desc, a.freq, a.startWeek, a.responsible || ''].map(_invCsvCell).join(',') + '\n';
    });
    _invDownloadCsv(csv, 'COP15-F11_Actividades_' + localToday() + '.csv');
}

function invExportF11Historial() {
    var csv = 'Fecha,Equipo,Actividad,Realizado por,Horas,Comentarios,Semana (auto),Año (auto)\n';
    (invState.maintLog || []).forEach(function(l) {
        var act = (invState.maintActivities || []).find(function(a) { return a.id === l.activityId; });
        var asset = act ? (invState.assets || []).find(function(x) { return x.id === act.assetId; }) : null;
        var week = l.date ? invWeekOfYear(l.date) : '';
        var year = l.date ? l.date.slice(0, 4) : '';
        csv += [l.date, asset ? asset.name : '', act ? act.desc : '', l.by || '', l.hours || '', l.comments || '', week, year].map(_invCsvCell).join(',') + '\n';
    });
    _invDownloadCsv(csv, 'COP15-F11_Historial_' + localToday() + '.csv');
}

// ══════════════════════════════════════════════════════════════════════
// [v24.3] Actualizar calibraciones desde el Excel COP15-F11
//
// Reemplaza a `invImportF11CSV`, que solo aceptaba .csv, guardaba la fecha como
// texto crudo y empataba por `No. Serie` aunque la serie fuera "-". Ahora:
//   · .xlsx / .xls / .csv, la hoja y la fila de encabezados se encuentran solas
//     (el F11 trae bloque de título arriba y varias hojas);
//   · fechas normalizadas (serial de Excel, dd/mm/aaaa, ISO) con `_pnNormDate`;
//   · el empate NO adivina: No. del F11 → ID KMM → serie → descripción, y las tres
//     últimas SOLO si son únicas. En el propio F11 un mismo instrumento físico con
//     dos magnitudes comparte KMM (TH-0033 en C-003/C-004) y serie (K-150019C en
//     C-013/14/15); empatar por ellas escribiría la calibración de uno en el otro;
//   · vista previa con antes → después, y nada se escribe sin "Aplicar".
// `invCalImportAnalyze` es PURA (sin DOM) — se prueba en tests/inventory-import.node.js.
// ══════════════════════════════════════════════════════════════════════

// Los primeros sinónimos de cada campo son encabezados LITERALES de las revisiones
// reales del F11: la exportada por la app (rev. 03: "No.", "Última calibración"…) y
// el "Plan Anual de Calibración" que usa el laboratorio (en inglés: "Cal date",
// "Cal Due", "Certification No.", "Laboratory", "Internal"/"External"). Agregar uno
// basta para reconocer una redacción nueva. Nada de palabras sueltas que aparezcan
// dentro de OTRO encabezado: "proveedor" empataba "Evaluacion de proveedores" (una
// columna auxiliar) y "magnitud" le ganaba la columna a la descripción.
var INV_F11_IMPORT_FIELDS = {
    f11Id:       { label: 'No. (ID del F11)',     syn: ['no', 'no.', 'id f11', 'no f11', 'consecutivo'] },
    kmmId:       { label: 'ID KMM',               syn: ['id kmm', 'kmm id', 'kmm', 'identificacion kmm'] },
    serialNo:    { label: 'No. Serie',            syn: ['no serie', 'serial no', 'numero de serie', 'no de serie', 'serie', 'serial', 'serial number'] },
    desc:        { label: 'Descripción',          syn: ['descripcion magnitud calibrada', 'description', 'descripcion', 'instrumento', 'instrument'] },
    magnitude:   { label: 'Magnitud',             syn: ['magnitude', 'magnitud'] },
    asset:       { label: 'Equipo',               syn: ['equipment', 'equipo', 'equipo padre'] },
    model:       { label: 'Modelo',               syn: ['model', 'modelo'] },
    lastCalDate: { label: 'Última calibración',   syn: ['ultima calibracion', 'cal date', 'calibration date', 'fecha de calibracion', 'fecha calibracion', 'fecha ultima calibracion', 'last calibration'] },
    nextCalDate: { label: 'Próxima calibración',  syn: ['proxima calibracion auto', 'proxima calibracion', 'cal due', 'due date', 'fecha proxima calibracion', 'fecha de vencimiento', 'next calibration'] },
    calCertNo:   { label: 'No. Certificado',      syn: ['no certificado', 'certification no', 'certificate no', 'numero de certificado', 'no de certificado', 'certificado', 'certificate'] },
    calLab:      { label: 'Proveedor',            syn: ['proveedor quien calibra', 'laboratory', 'quien calibra', 'laboratorio de calibracion', 'calibrador', 'supplier'] },
    calFreq:     { label: 'Frecuencia',           syn: ['frecuencia', 'frecuencia de calibracion', 'periodicidad', 'frequency'] },
    freqInt:     { label: 'Interna (frecuencia)', syn: ['internal', 'interna'] },
    freqExt:     { label: 'Externa (frecuencia)', syn: ['external', 'externa'] },
    comments:    { label: 'Comentarios',          syn: ['certificado pdf comentarios', 'comment', 'comments', 'comentarios', 'notas'] }
};

function _invF11Key(s) {
    if (typeof _pnNormKey === 'function') return _pnNormKey(s);
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
// Identificadores y modelos se comparan compactos: "TH210-B0SP" = "TH210B0SP".
function _invF11Compact(s) { return _invF11Key(s).replace(/\s+/g, ''); }
function _invF11Cell(v) { return v == null ? '' : String(v).trim(); }
// '-', 'N/A', 'NA', 'S/N' y vacío NO son identificadores (criterio de _fbEquipKey).
function _invF11RealId(v) {
    var s = _invF11Cell(v);
    return (s && !/^(-+|n\/?a|s\/?n|sin serie|ninguno|none)$/i.test(s)) ? s : '';
}
// Texto de la hoja → clave de INV_CAL_FREQ_DAYS ('' si no se entiende).
function _invF11Freq(v) {
    var k = _invF11Key(v);
    if (!k) return '';
    if (/semestr|6 mes|seis mes/.test(k)) return 'Semestral';
    if (/bianual|bienal|2 ano|dos ano|24 mes/.test(k)) return 'Bianual';
    if (/anual|1 ano|un ano|12 mes|annual|yearly/.test(k)) return 'Anual';
    return '';
}

/**
 * Encabezados → {campo: columna}, en DOS pasadas globales: primero los empates
 * exactos de TODOS los campos, luego contención (encabezado ⊇ sinónimo de ≥ 6 letras)
 * solo para los que falten. `_pnProjAutoMap` va campo por campo y así un campo sin
 * empate exacto le roba la columna a otro que sí lo tenía más abajo. PURA.
 */
function _invF11AutoMap(headers) {
    var keys = (headers || []).map(_invF11Key), map = {}, used = {};
    var F = INV_F11_IMPORT_FIELDS, fields = Object.keys(F);
    fields.forEach(function(f) {
        for (var i = 0; i < keys.length; i++) {
            if (!used[i] && keys[i] && F[f].syn.indexOf(keys[i]) !== -1) { map[f] = i; used[i] = true; return; }
        }
    });
    fields.forEach(function(f) {
        if (map[f] !== undefined) return;
        for (var i = 0; i < keys.length; i++) {
            if (used[i] || !keys[i]) continue;
            if (F[f].syn.some(function(s) { return s.length >= 6 && keys[i].indexOf(s) !== -1; })) { map[f] = i; used[i] = true; return; }
        }
    });
    return map;
}

// Busca la fila de encabezados: la que más campos del F11 mapea dentro de las
// primeras 25 filas (el F11 trae título arriba). Exige una columna de fecha o
// certificado y una de identidad; si no, no es la hoja.
function _invF11FindHeader(grid) {
    var best = null;
    for (var i = 0; i < Math.min((grid || []).length, 25); i++) {
        var row = grid[i] || [];
        var filled = row.filter(function(c) { return _invF11Cell(c) !== ''; }).length;
        if (filled < 2) continue;
        var map = _invF11AutoMap(row);
        var hasData = map.lastCalDate !== undefined || map.calCertNo !== undefined;
        var hasId = map.f11Id !== undefined || map.kmmId !== undefined || map.serialNo !== undefined;
        if (!hasData || !hasId) continue;
        var score = Object.keys(map).length;
        if (!best || score > best.score) best = { row: i, map: map, score: score };
    }
    return best;
}

// Una celda de fecha → lecturas posibles ('YYYY-MM-DD'). Serial de Excel o ISO: una.
// "08/11/26" con ambos números ≤ 12: DOS (d/m y m/d) — decide quien llama. Un año
// fuera de 2000–2100 no es una fecha de calibración (el "365" de una celda de
// días se volvía "0365-01-01").
function _invF11DateOptions(v, dmy) {
    if (v === null || v === undefined || v === '') return [];
    var ok = function(iso) { var y = +String(iso).slice(0, 4); return iso && y >= 2000 && y <= 2100 ? iso : ''; };
    if (typeof v === 'number') {
        if (!(v > 20000 && v < 80000)) return [];
        return [ok(typeof _pnNormDate === 'function' ? _pnNormDate(v, true) : '')].filter(Boolean);
    }
    var s = String(v).trim();
    if (!s || /^-+$/.test(s)) return [];
    var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m && +m[1] <= 12 && +m[2] <= 12 && m[1] !== m[2] && typeof _pnNormDate === 'function') {
        // La hoja ya probó su orden con otra fecha (un número > 12): se usa ése.
        if (dmy === true || dmy === false) return [ok(_pnNormDate(s, dmy))].filter(Boolean);
        return [ok(_pnNormDate(s, true)), ok(_pnNormDate(s, false))].filter(Boolean);
    }
    return [ok(typeof _pnNormDate === 'function' ? _pnNormDate(s, true) : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''))].filter(Boolean);
}
function _invDaysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }

/**
 * [v24.4] Parecido entre una fila del Excel y un instrumento. PURA.
 * r / c = {kmm, sn, desc, model, asset} ya normalizados ('' = no trae el dato).
 * Los identificadores suman mucho y RESTAN si los dos lados traen uno distinto; la
 * descripción, el modelo y el equipo padre desempatan los instrumentos que comparten
 * KMM o serie (un termohigrómetro son dos instrumentos: temperatura y humedad).
 */
function _invCalMatchScore(r, c) {
    var s = 0;
    if (r.kmm && c.kmm) s += r.kmm === c.kmm ? 8 : -8;
    if (r.sn && c.sn) s += r.sn === c.sn ? 8 : -8;
    if (r.desc && c.desc) {
        if (r.desc === c.desc) s += 4;
        else {
            var a = r.desc.split(' '), b = c.desc.split(' ');
            s += a.some(function(w) { return w.length > 3 && b.indexOf(w) !== -1; }) ? 2 : -2;
        }
    }
    if (r.model && c.model) s += r.model === c.model ? 3 : -1;
    if (r.asset && c.asset) s += r.asset === c.asset ? 2 : -2;
    return s;
}
var INV_CAL_MATCH_MIN = 8, INV_CAL_MATCH_MARGIN = 3;
// El mejor candidato, solo si es claro: puntaje ≥ mínimo y ventaja ≥ margen.
function _invCalBestMatch(r, cands) {
    var scored = cands.map(function(c) { return { c: c, s: _invCalMatchScore(r, c.f) }; })
        .sort(function(x, y) { return y.s - x.s; });
    if (!scored.length || scored[0].s < INV_CAL_MATCH_MIN) return { match: null, why: '' };
    if (scored[1] && scored[0].s - scored[1].s < INV_CAL_MATCH_MARGIN) {
        return { match: null, why: 'se parece igual a ' + [scored[0].c.label, scored[1].c.label].join(' y ') };
    }
    return { match: scored[0].c };
}

/**
 * [v24.3/v24.4] LA definición de qué cambiaría el Excel del F11 sobre `equipment`. PURA.
 * opts: {assets, seed, seedAssets, today}. Sin "No." en la hoja, cada fila se identifica
 * contra la SEMILLA del F11 (INV_CAL_SEED_F11, que salió del mismo documento y usa su
 * vocabulario) y de ahí al instrumento por f11Id; lo que no está en la semilla se
 * busca directo entre los instrumentos de la app.
 * @returns {{ok, reason?, headerRow, map, updates:[{eq, row, before, after, nextFromSheet, nextCalc, via, corrects}],
 *            unmatched:[{rowNo, label}], ambiguous:[{rowNo, label, why}], older:[{eq, rowNo, before, after}],
 *            rejected:[{rowNo, label, why}], unchanged:number, total:number}}
 */
function invCalImportAnalyze(grid, equipment, opts) {
    opts = opts || {};
    var res = { ok: false, headerRow: -1, map: {}, updates: [], unmatched: [], ambiguous: [], older: [], rejected: [], unchanged: 0, total: 0 };
    var hdr = _invF11FindHeader(grid);
    if (!hdr) { res.reason = 'No encontré una fila de encabezados del F11 (se necesita "No.", "ID KMM" o "No. Serie", y "Última calibración"/"Cal date" o el número de certificado).'; return res; }
    res.ok = true; res.headerRow = hdr.row; res.map = hdr.map;
    var M = hdr.map, eqs = equipment || [];
    var today = opts.today || (typeof localToday === 'function' ? localToday() : new Date().toISOString().slice(0, 10));
    var col = function(row, f) { return M[f] === undefined ? '' : row[M[f]]; };
    var assets = opts.assets || (typeof invState !== 'undefined' && invState.assets) || [];
    var seed = opts.seed || (typeof INV_CAL_SEED_F11 !== 'undefined' ? INV_CAL_SEED_F11 : []);
    var seedAssets = opts.seedAssets || (typeof INV_ASSETS_SEED_F11 !== 'undefined' ? INV_ASSETS_SEED_F11 : []);
    var assetName = function(list, id) { var a = list.find(function(x) { return x.id === id; }); return a ? a.name : ''; };
    var feat = function(x, assetList) {
        return { kmm: _invF11Compact(_invF11RealId(x.kmmId)), sn: _invF11Compact(_invF11RealId(x.serialNo)),
                 desc: _invF11Key(x.type || x.magnitude || x.name), model: _invF11Compact(_invF11RealId(x.model)),
                 asset: _invF11Key(assetName(assetList, x.assetId)) };
    };
    var seedCands = seed.map(function(s) { return { f11Id: s.f11Id, label: s.f11Id + ' ' + (s.name || ''), f: feat(s, seedAssets) }; });
    var eqCands = eqs.map(function(e) { return { eq: e, label: (e.f11Id ? e.f11Id + ' ' : '') + (e.name || ''), f: feat(e, assets) }; });
    var byF11 = {};
    eqs.forEach(function(e) { var k = _invF11Cell(e.f11Id).toUpperCase(); if (k) (byF11[k] = byF11[k] || []).push(e); });
    var used = {};

    // ¿d/m o m/d? Solo si la HOJA lo prueba con alguna fecha de texto que tenga un número
    // > 12. Si no hay evidencia (null), cada fila ambigua se decide con su "próxima".
    var dmy = null, first12 = false, second12 = false;
    for (var r0 = hdr.row + 1; r0 < grid.length; r0++) {
        ['lastCalDate', 'nextCalDate'].forEach(function(f) {
            var mm = _invF11Cell(col(grid[r0] || [], f)).match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
            if (!mm) return;
            if (+mm[1] > 12) first12 = true;
            if (+mm[2] > 12) second12 = true;
        });
    }
    if (first12 && !second12) dmy = true;
    else if (second12 && !first12) dmy = false;

    for (var r = hdr.row + 1; r < grid.length; r++) {
        var row = grid[r] || [];
        var lastOpts = _invF11DateOptions(col(row, 'lastCalDate'), dmy);
        var nextOpts = _invF11DateOptions(col(row, 'nextCalDate'), dmy);
        var cert = _invF11RealId(col(row, 'calCertNo'));
        var prov = _invF11RealId(col(row, 'calLab'));
        var fExt = _invF11Freq(col(row, 'freqExt')), fInt = _invF11Freq(col(row, 'freqInt'));
        var freq = _invF11Freq(col(row, 'calFreq')) || fExt || fInt;
        var calType = fExt ? 'Externa' : (fInt ? 'Interna' : '');
        var comments = _invF11Cell(col(row, 'comments'));
        if (!lastOpts.length && !cert && !nextOpts.length && !prov && !freq) continue;  // títulos, notas, sin calibración
        var f11 = _invF11Cell(col(row, 'f11Id')).toUpperCase();
        var rf = { kmm: _invF11Compact(_invF11RealId(col(row, 'kmmId'))), sn: _invF11Compact(_invF11RealId(col(row, 'serialNo'))),
                   desc: _invF11Key(col(row, 'desc') || col(row, 'magnitude')), model: _invF11Compact(_invF11RealId(col(row, 'model'))),
                   asset: _invF11Key(col(row, 'asset')) };
        var label = [f11, _invF11Cell(col(row, 'asset')), _invF11Cell(col(row, 'desc')), _invF11Cell(col(row, 'model')),
                     _invF11RealId(col(row, 'kmmId')), _invF11RealId(col(row, 'serialNo'))].filter(Boolean).join(' · ');
        res.total++;

        // Última calibración: si la celda admite dos lecturas, gana la que cuadra con
        // la próxima y la frecuencia ("08/11/26" + vence 2027-08-11 = 11 de agosto).
        var nextSheet = nextOpts[0] || '';
        var last = lastOpts[0] || '';
        if (lastOpts.length > 1) {
            var expect = INV_CAL_FREQ_DAYS[freq] || 365;
            var fits = lastOpts.filter(function(d) { return nextSheet ? Math.abs(_invDaysBetween(d, nextSheet) - expect) <= 20 : d <= today; });
            if (fits.length === 1) last = fits[0];
            else { res.rejected.push({ rowNo: r + 1, label: label, why: 'la fecha "' + _invF11Cell(col(row, 'lastCalDate')) + '" puede leerse de dos formas' }); continue; }
        }
        if (last && last > today) { res.rejected.push({ rowNo: r + 1, label: label, why: 'la última calibración (' + last + ') es posterior a hoy' }); continue; }

        // Identidad: No. → semilla del F11 → instrumentos de la app.
        var target = null, via = '', why = '';
        if (f11 && byF11[f11] && byF11[f11].length === 1) { target = byF11[f11][0]; via = 'No.'; }
        if (!target && !f11) {
            var sm = _invCalBestMatch(rf, seedCands);
            if (sm.match && byF11[sm.match.f11Id] && byF11[sm.match.f11Id].length === 1) { target = byF11[sm.match.f11Id][0]; via = 'F11 ' + sm.match.f11Id; }
            else why = sm.why;
        }
        if (!target) {
            var em = _invCalBestMatch(rf, eqCands);
            if (em.match) { target = em.match.eq; via = 'parecido'; }
            else why = why || em.why;
        }
        if (!target) {
            if (why) res.ambiguous.push({ rowNo: r + 1, label: label, why: why });
            else res.unmatched.push({ rowNo: r + 1, label: label || 'sin identificador' });
            continue;
        }
        if (used[target.id]) { res.ambiguous.push({ rowNo: r + 1, label: label, why: 'otra fila ya apunta a ' + (target.f11Id || target.name) }); continue; }
        used[target.id] = true;

        var before = { lastCalDate: target.lastCalDate || '', nextCalDate: target.nextCalDate || '', calCertNo: target.calCertNo || '',
                       calLab: target.calLab || '', calFreq: target.calFreq || '', calType: target.calType || '', comments: target.comments || '' };
        // Una fecha del Excel más VIEJA no retrocede una calibración REGISTRADA en la app
        // ("✅ Calibrado" o una importación anterior: queda en calHistory). Si la fecha de
        // la app no tiene registro, vino de la semilla y el Excel la corrige.
        var corrects = false;
        if (last && before.lastCalDate && last < before.lastCalDate) {
            var registrada = (target.calHistory || []).some(function(h) { return h && h.date === before.lastCalDate; });
            if (registrada) { res.older.push({ eq: target, rowNo: r + 1, before: before, after: { lastCalDate: last } }); continue; }
            corrects = true;
        }
        var after = Object.assign({}, before);
        if (last) after.lastCalDate = last;
        if (cert) after.calCertNo = cert;
        if (prov) after.calLab = prov;
        if (freq) after.calFreq = freq;
        if (calType) after.calType = calType;
        if (comments) after.comments = comments;
        var nextCalc = after.lastCalDate ? invCalNextDate(after.lastCalDate, after.calFreq) : '';
        // La próxima fecha del Excel manda (es el registro del laboratorio) si es coherente.
        if (nextSheet && (!after.lastCalDate || nextSheet >= after.lastCalDate)) after.nextCalDate = nextSheet;
        else if (last) after.nextCalDate = nextCalc;
        var changed = Object.keys(after).some(function(k) { return after[k] !== before[k]; });
        if (!changed) { res.unchanged++; continue; }
        res.updates.push({ eq: target, rowNo: r + 1, before: before, after: after, via: via, corrects: corrects,
                           nextFromSheet: !!(nextSheet && after.nextCalDate === nextSheet), nextCalc: nextCalc });
    }
    return res;
}

// [v24.3] ÚNICO escritor de una calibración — lo usan "✅ Calibrado" (invCalRegister)
// y la importación. `calHistory` no repite fecha+certificado (el sync ya une por esa
// llave, así que un duplicado local no tendría con qué deshacerse).
function _invApplyCalibration(eq, o) {
    if (!eq || !o) return eq;
    if (o.date) eq.lastCalDate = o.date;
    if (o.certNo !== undefined && o.certNo !== '') eq.calCertNo = o.certNo;
    if (o.provider) eq.calLab = o.provider;
    if (o.freq && INV_CAL_FREQ_DAYS[o.freq]) eq.calFreq = o.freq;
    if (o.type && INV_CAL_TYPES.indexOf(o.type) !== -1) eq.calType = o.type;
    if (o.comments) eq.comments = o.comments;
    if (o.next) eq.nextCalDate = o.next;
    else if (o.date) eq.nextCalDate = invCalNextDate(eq.lastCalDate, eq.calFreq);
    if (o.date) {
        if (!eq.calHistory) eq.calHistory = [];
        var cert = eq.calCertNo || '';
        var dup = eq.calHistory.some(function(h) { return h.date === eq.lastCalDate && (h.certNo || '') === cert; });
        if (!dup) eq.calHistory.push({ date: eq.lastCalDate, certNo: cert, provider: eq.calLab || '',
                                       by: o.by || 'Laboratorio', at: new Date().toISOString() });
    }
    // [3.6.0] Regresó calibrado: termina el envío a calibrar.
    if (o.date && eq.calOut) delete eq.calOut;
    eq.updatedAt = new Date().toISOString();
    return eq;
}

var _invCalImp = null;   // {fileName, sheets:[{name, grid, res}], sheetIdx}

function invCalImportOpen() {
    _invCalImp = null;
    showModal({
        title: 'Actualizar calibraciones desde Excel',
        type: 'info',
        body: '<div class="inv-calimp">'
            + '<p class="u-muted" style="margin:0 0 var(--space-sm);">Sube el <strong>COP15-F11</strong> actualizado (.xlsx o .csv). '
            + 'La app busca sola la hoja y la fila de encabezados, y te muestra qué cambiaría antes de guardar nada.</p>'
            + '<label class="tp-btn tp-btn-primary" style="display:inline-flex;cursor:pointer;">📂 Elegir archivo'
            + '<input type="file" accept=".xlsx,.xls,.xlsm,.csv" style="display:none;" onchange="invCalImportFile(event)"></label>'
            + '<div id="inv-calimp-preview" style="margin-top: var(--space-md);"></div></div>',
        buttons: [
            { label: 'Cancelar', onclick: function() { _invCalImp = null; _invCloseGlobalModal(); } },
            { label: '✅ Aplicar', cls: 'btn-primary', onclick: function() { invCalImportApply(); } }
        ]
    });
}

// Cerrar un showModal desde fuera: se QUITA #globalModal (v23.4 — ocultarlo lo apila).
function _invCloseGlobalModal() {
    var m = document.getElementById('globalModal');
    if (m && m.parentNode) m.parentNode.removeChild(m);
}

function invCalImportFile(ev) {
    var f = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!f) return;
    var host = document.getElementById('inv-calimp-preview');
    if (host) host.innerHTML = '<p class="u-muted">Leyendo ' + escapeHtml(f.name) + '…</p>';
    var done = function(sheets) {
        sheets.forEach(function(s) { s.res = invCalImportAnalyze(s.grid, invState.equipment || []); });
        // La hoja buena es la que más filas empata; empate → la que más actualiza.
        var bestIdx = -1, bestScore = -1;
        sheets.forEach(function(s, i) {
            if (!s.res.ok) return;
            var sc = s.res.total * 1000 + s.res.updates.length;
            if (sc > bestScore) { bestScore = sc; bestIdx = i; }
        });
        _invCalImp = { fileName: f.name, sheets: sheets, sheetIdx: bestIdx };
        invCalImportRenderPreview();
    };
    var fail = function(msg) { if (host) host.innerHTML = '<p style="color:var(--danger-text);">' + escapeHtml(msg) + '</p>'; };
    if (/\.csv$/i.test(f.name)) {
        var rd = new FileReader();
        rd.onload = function(e) {
            var grid = typeof _pnProjParseDelimited === 'function' ? _pnProjParseDelimited(String(e.target.result || '').replace(/^﻿/, '')) : [];
            done([{ name: f.name, grid: grid }]);
        };
        rd.onerror = function() { fail('No se pudo leer el archivo.'); };
        rd.readAsText(f);
    } else {
        if (typeof _pnProjLoadXLSX !== 'function') { fail('El lector de Excel no está disponible. Guarda la hoja como CSV y súbela.'); ev.target.value = ''; return; }
        _pnProjLoadXLSX(function(ok) {
            if (!ok) { fail('Sin conexión para cargar el lector de Excel. Guarda la hoja de Calibración como CSV (Archivo → Guardar como → CSV) y súbela.'); return; }
            var rd = new FileReader();
            rd.onload = function(e) {
                try {
                    var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    // raw:true → las fechas llegan como serial de Excel (sin corrimiento de zona horaria)
                    done(wb.SheetNames.map(function(n) {
                        // blankrows:true → el número de fila de la vista previa es el mismo que ve el técnico en Excel
                        return { name: n, grid: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true }) };
                    }));
                } catch (err) { fail('No se pudo leer el Excel: ' + (err && err.message || err)); }
            };
            rd.onerror = function() { fail('No se pudo leer el archivo.'); };
            rd.readAsArrayBuffer(f);
        });
    }
    ev.target.value = '';
}

function invCalImportPickSheet(i) {
    if (!_invCalImp) return;
    _invCalImp.sheetIdx = i;
    invCalImportRenderPreview();
}

function _invCalFmt(d) { return d ? d.split('-').reverse().join('/') : '—'; }

function invCalImportRenderPreview() {
    var host = document.getElementById('inv-calimp-preview');
    if (!host || !_invCalImp) return;
    var S = _invCalImp.sheets, idx = _invCalImp.sheetIdx;
    if (idx < 0) {
        host.innerHTML = '<p style="color:var(--danger-text);">' + escapeHtml((S[0] && S[0].res.reason) || 'Ninguna hoja parece la de Calibración del F11.') + '</p>'
            + '<p class="u-muted">Hojas revisadas: ' + S.map(function(s) { return escapeHtml(s.name); }).join(', ') + '</p>';
        return;
    }
    var res = S[idx].res;
    var h = '';
    var validas = S.map(function(s, i) { return s.res.ok ? i : -1; }).filter(function(i) { return i >= 0; });
    if (validas.length > 1) {
        h += '<div style="margin-bottom: var(--space-sm);">Hoja: <select class="tp-input" onchange="invCalImportPickSheet(+this.value)">'
           + validas.map(function(i) { return '<option value="' + i + '"' + (i === idx ? ' selected' : '') + '>' + escapeHtml(S[i].name) + ' (' + S[i].res.total + ' filas)</option>'; }).join('')
           + '</select></div>';
    } else {
        h += '<div class="u-muted" style="margin-bottom: var(--space-sm);">Hoja <strong>' + escapeHtml(S[idx].name) + '</strong> · encabezados en la fila ' + (res.headerRow + 1) + '</div>';
    }
    var cols = Object.keys(INV_F11_IMPORT_FIELDS).filter(function(k) { return res.map[k] !== undefined; })
        .map(function(k) { return INV_F11_IMPORT_FIELDS[k].label; });
    h += '<div class="u-muted" style="font-size: var(--fs-xs);margin-bottom: var(--space-sm);">Columnas reconocidas: ' + escapeHtml(cols.join(', ')) + '</div>';

    h += '<div style="display:flex;flex-wrap:wrap;gap: var(--space-xs);margin-bottom: var(--space-sm);">'
       + '<span class="u-chip u-chip--ok">' + res.updates.length + ' por actualizar</span>'
       + '<span class="u-chip u-chip--neutral">' + res.unchanged + ' sin cambio</span>'
       + (res.older.length ? '<span class="u-chip u-chip--warn">' + res.older.length + ' más viejas que la app</span>' : '')
       + (res.ambiguous.length ? '<span class="u-chip u-chip--warn">' + res.ambiguous.length + ' ambiguas</span>' : '')
       + (res.rejected.length ? '<span class="u-chip u-chip--warn">' + res.rejected.length + ' con fecha dudosa</span>' : '')
       + (res.unmatched.length ? '<span class="u-chip u-chip--danger">' + res.unmatched.length + ' sin instrumento</span>' : '')
       + '</div>';

    if (res.updates.length) {
        h += '<div style="overflow-x:auto;"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-sm);">'
           + '<thead><tr><th style="text-align:left;">Instrumento</th><th>Última calibración</th><th>Próxima</th><th>Frecuencia</th><th>Certificado</th><th>Quedará</th></tr></thead><tbody>';
        res.updates.forEach(function(u) {
            var fake = Object.assign({}, u.eq, u.after);
            var st = invCalStatus(fake);
            var chg = function(k, fmt) {
                var a = u.before[k], b = u.after[k];
                fmt = fmt || function(x) { return x ? escapeHtml(x) : '—'; };
                return a === b ? fmt(b) : '<span class="u-muted" style="text-decoration:line-through;">' + fmt(a) + '</span> → <strong>' + fmt(b) + '</strong>';
            };
            var nextNote = (u.nextFromSheet && u.nextCalc && u.nextCalc !== u.after.nextCalDate)
                ? '<div class="u-muted" style="font-size: var(--fs-xs);">del Excel · por frecuencia sería ' + _invCalFmt(u.nextCalc) + '</div>' : '';
            h += '<tr style="border-top:1px solid var(--border);">'
               + '<td><strong>' + escapeHtml(u.eq.f11Id || '') + '</strong> ' + escapeHtml(u.eq.name || '') + '<div class="u-muted" style="font-size: var(--fs-xs);">fila ' + u.rowNo + ' · por ' + escapeHtml(u.via) + '</div>'
               + (u.corrects ? '<div style="color:var(--warn-text);font-size: var(--fs-xs);">corrige un dato de la semilla (no había calibración registrada en la app)</div>' : '')
               + (u.after.comments && u.after.comments !== u.before.comments ? '<div class="u-muted" style="font-size: var(--fs-xs);">📝 ' + escapeHtml(u.after.comments) + '</div>' : '') + '</td>'
               + '<td>' + chg('lastCalDate', _invCalFmt) + '</td>'
               + '<td>' + chg('nextCalDate', _invCalFmt) + nextNote + '</td>'
               + '<td>' + chg('calFreq') + '</td>'
               + '<td>' + chg('calCertNo') + '</td>'
               + '<td><span style="color:' + st.color + ';font-weight:700;">' + escapeHtml(st.label) + '</span></td></tr>';
        });
        h += '</tbody></table></div>';
    } else {
        h += '<p class="u-muted">No hay nada que actualizar: el Excel coincide con lo que ya tiene la app.</p>';
    }
    var lista = function(titulo, arr, fn) {
        if (!arr.length) return '';
        return '<details style="margin-top: var(--space-sm);"><summary>' + titulo + ' (' + arr.length + ')</summary><ul style="margin: var(--space-xs) 0;">'
             + arr.map(function(x) { return '<li>' + fn(x) + '</li>'; }).join('') + '</ul></details>';
    };
    h += lista('Más viejas que la app — no se aplican', res.older, function(o) {
        return escapeHtml((o.eq.f11Id || '') + ' ' + (o.eq.name || '')) + ': Excel ' + _invCalFmt(o.after.lastCalDate) + ', la app ya tiene ' + _invCalFmt(o.before.lastCalDate);
    });
    h += lista('Fecha dudosa — no se aplican (corrígela en el Excel)', res.rejected, function(a) { return 'Fila ' + a.rowNo + ': ' + escapeHtml(a.label) + ' — ' + escapeHtml(a.why); });
    h += lista('Ambiguas — no se aplican', res.ambiguous, function(a) { return 'Fila ' + a.rowNo + ': ' + escapeHtml(a.label) + ' — ' + escapeHtml(a.why); });
    h += lista('Sin instrumento en la app — usa "+ Instrumento" para darlas de alta', res.unmatched, function(a) { return 'Fila ' + a.rowNo + ': ' + escapeHtml(a.label); });
    host.innerHTML = h;
    if (typeof uiTableCards === 'function') { try { uiTableCards(host); } catch (e) {} }
}

function invCalImportApply() {
    if (!_invCalImp || _invCalImp.sheetIdx < 0) { showToast('Primero elige el archivo del F11.', 'warning'); return; }
    var sh = _invCalImp.sheets[_invCalImp.sheetIdx];
    var ups = sh.res.updates;
    if (!ups.length) { _invCloseGlobalModal(); showToast('Sin cambios que aplicar.', 'info'); return; }
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'actualizar calibraciones')) return;
    if (typeof undoPush === 'function') undoPush('inventory', 'Actualizar calibraciones (' + ups.length + ')');
    var by = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || 'Importación F11';
    ups.forEach(function(u) {
        var dateChanged = u.after.lastCalDate !== u.before.lastCalDate || u.after.calCertNo !== u.before.calCertNo;
        _invApplyCalibration(u.eq, {
            date: dateChanged ? u.after.lastCalDate : '',
            certNo: u.after.calCertNo, provider: u.after.calLab, freq: u.after.calFreq,
            type: u.after.calType, comments: u.after.comments,
            next: u.after.nextCalDate, by: by + ' · Excel F11'
        });
        if (!dateChanged) u.eq.nextCalDate = u.after.nextCalDate || u.eq.nextCalDate;
    });
    invSave(); invRender(); invUpdateBadges();
    if (typeof auditLog === 'function') auditLog('inv', 'calibraciones_importadas', { type: 'equipment', label: 'COP15-F11' },
        ups.length + ' actualizadas desde ' + _invCalImp.fileName + ' (hoja ' + sh.name + ')');
    _invCalImp = null;
    _invCloseGlobalModal();
    showToast(ups.length + ' calibraciones actualizadas', 'success');
}

// Plan Maestro (52 semanas) + Dashboard de cumplimiento en PDF, formato COP15-F11.
function invMaintPlanPDF(opts) {
    if (typeof window.jspdf === 'undefined') {
        if (!(opts && opts.silent) && typeof showToast === 'function') showToast('jsPDF no está disponible. Verifica la conexión CDN.', 'error');
        return;
    }
    var year = window._invMaintYear || new Date().getFullYear();
    if (!(opts && opts.silent) && typeof showOverlayLoading === 'function') showOverlayLoading('Generando PDF del Plan Maestro...');
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
    var W = doc.internal.pageSize.getWidth();
    var ML = 10, MR = 10, CW = W - ML - MR;
    var y = 12;

    doc.setFontSize(14); doc.setFont('helvetica', 'bold');
    doc.text('PLAN MAESTRO DE MANTENIMIENTO Y CALIBRACIÓN — ' + year, ML, y);
    doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    doc.text('Código: COP15-F11 · Revisión: 03 · Generado: ' + localToday(), ML, y + 5);
    y += 12;

    var comp = invMaintCompliance(year);
    var calSum = invCalSummary();
    doc.setFontSize(9); doc.setFont('helvetica', 'bold');
    doc.text('Mantenimiento: ' + comp.planned + ' planeados · ' + comp.doneOnWeek + ' en semana · ' + comp.pct + '% cumplimiento', ML, y);
    doc.text('Calibración: ' + calSum.vigentes + ' vigentes · ' + calSum.vencidos + ' vencidos · ' + calSum.sinRegistro + ' sin registro · ' + calSum.pct + '% vigencia', ML, y + 5);
    y += 12;

    var matrix = invMaintMatrix(year);
    var curWeek = (year === new Date().getFullYear()) ? invWeekOfYear(localToday()) : -1;
    var labelW = 55, cellW = (CW - labelW) / 52;
    doc.setFontSize(6);
    matrix.forEach(function(row, ri) {
        if (y > 190) { doc.addPage(); y = 15; }
        var asset = row.asset ? row.asset.name : '?';
        doc.setFont('helvetica', 'bold');
        doc.text((asset + ' - ' + row.act.desc).substring(0, 40), ML, y + 3);
        var x = ML + labelW;
        row.weeks.forEach(function(w) {
            if (w.n === curWeek) { doc.setFillColor(220, 240, 235); doc.rect(x, y, cellW, 5, 'F'); }
            if (w.overdue) doc.setTextColor(220, 38, 38);
            else if (w.done) doc.setTextColor(16, 185, 129);
            else doc.setTextColor(60, 60, 60);
            doc.setFont('helvetica', 'normal');
            var cell = w.done ? '✓' : (w.planned ? 'P' : '');
            if (cell) doc.text(cell, x + cellW / 2, y + 3.5, { align: 'center' });
            x += cellW;
        });
        doc.setTextColor(0, 0, 0);
        y += 6;
    });

    doc.save('Plan_Maestro_COP15-F11_' + year + '_' + localToday() + '.pdf');
    if (!(opts && opts.silent) && typeof hideOverlayLoading === 'function') hideOverlayLoading();
    if (!(opts && opts.silent) && typeof showToast === 'function') showToast('PDF generado', 'success');
}


// Also integrate forecast warning into tpSmartGenerate via global hook
function invGetPlanImpactWarning(planItems) {
    if (!planItems || planItems.length === 0) return '';
    var rates = invCalcConsumptionRates();
    if (rates.dataPoints === 0) return '';

    var regCounts = {};
    planItems.forEach(function(item) {
        if (item.completed) return;
        var reg = item.reg || (item.desc ? item.desc.split(' ')[0] : 'General');
        regCounts[reg] = (regCounts[reg] || 0) + 1;
    });

    var criticalGases = [];
    invState.gases.filter(function(g) {
        return g.status === 'In use' && g.readings && g.readings.length > 0;
    }).forEach(function(g) {
        var lastPsi = g.readings[g.readings.length - 1].psi;
        var totalNeeded = 0;
        Object.keys(regCounts).forEach(function(reg) {
            if (rates.gas[g.formula] && rates.gas[g.formula][reg]) {
                totalNeeded += rates.gas[g.formula][reg].ewma * regCounts[reg];
            }
        });
        if (totalNeeded > 0 && lastPsi < totalNeeded) {
            criticalGases.push(g.formula + ' (' + lastPsi + '/' + totalNeeded.toFixed(0) + ' psi)');
        }
    });

    if (criticalGases.length === 0) return '';
    return 'Este plan agotaria: ' + criticalGases.join(', ');
}

function invPredictDepletion(g) {
    if (!g.readings || g.readings.length < 2) {
        // Use reference rate if available
        var refRate = INV_REFERENCE_RATES[g.formula] || 0;
        if (refRate > 0 && g.readings && g.readings.length === 1) {
            var lastPsi = g.readings[0].psi;
            var daysLeft = lastPsi / refRate;
            return { daysLeft: Math.round(daysLeft), weeksLeft: Math.round(daysLeft / 7 * 10) / 10, confidence: 'baja', source: 'referencia', dailyRate: refRate };
        }
        return null;
    }

    var rdgs = g.readings.slice().sort(invReadingCmp);
    var first = rdgs[0], last = rdgs[rdgs.length - 1];
    var daysDiff = Math.max(1, Math.round(invReadingDays(last) - invReadingDays(first)));
    var totalDrop = first.psi - last.psi;
    if (totalDrop <= 0) return null;

    var observedRate = totalDrop / daysDiff;
    var refRate = INV_REFERENCE_RATES[g.formula] || observedRate;
    var n = rdgs.length;

    // Bayesian blend: more data → trust observed more
    var weight = Math.min(n / 10, 1); // full trust at 10+ readings
    var blendedRate = observedRate * weight + refRate * (1 - weight);

    var daysLeft = last.psi / blendedRate;
    var confidence = n >= 10 ? 'alta' : n >= 5 ? 'media' : 'baja';

    return {
        daysLeft: Math.round(daysLeft),
        weeksLeft: Math.round(daysLeft / 7 * 10) / 10,
        confidence: confidence,
        source: weight >= 1 ? 'historico' : 'mixto',
        dailyRate: Math.round(blendedRate * 10) / 10,
        observedRate: Math.round(observedRate * 10) / 10,
        dataPoints: n
    };
}

// [R3-M3] Debounced version for scan filter input
var _debouncedInvScanFilter = debounce(function() { invScanFilter(); }, 200);

// ══════════════════════════════════════════════════════════════════════
// [R5-M8] Templates — Inventory Quick Actions
// ══════════════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════════════
// [R5-M5] Batch Reading Round — One-at-a-time gas reading experience
// ══════════════════════════════════════════════════════════════════════

// [v21.0] LA RONDA — el recorrido guiado del cuarto de gases.
//
// Estaba construida desde R5-M5 y NUNCA había corrido: filtraba `status === 'active'`,
// un estado que la app no escribe (los reales son Stock|In use|Empty|Spare), así que el
// botón siempre respondía "No hay cilindros activos". Y guardaba un esquema propio
// ({psi, value, timestamp, source}) SIN campo `date`, que habría reventado
// invCalcConsumptionRates (`a.date.localeCompare`), el nivel, HOY y las gráficas en
// cuanto alguien la hiciera arrancar. Las dos cosas se corrigen aquí.
//
// v21 le suma lo que el recorrido real necesita: orden físico por zona, combustible en
// la misma pasada, saltar lo que no se pudo leer, y reanudar si se interrumpe.

var _readingRound = null;
var INV_ROUND_LS_KEY = 'kia_inv_round';   // ronda a medias (el cuarto de gases puede no tener señal)
var _invLastRound = null;                 // resumen de la última ronda, para el botón Copiar
// [3.18.0] La ronda guarda por tramos para que los demás equipos vean el avance: cada
// INV_ROUND_TRANCHE_N lecturas, cada INV_ROUND_TRANCHE_MS o al cambiar de pasillo. El modelo
// de consumo se reentrena una sola vez, al final (_invRoundCommit).
var INV_ROUND_TRANCHE_N = 5;
var INV_ROUND_TRANCHE_MS = 30 * 1000;

/**
 * Los puntos del recorrido, en el orden en que están acomodados físicamente.
 * [3.45.0] `scope`: 'diario' = lo que cambia de un turno a otro (conectados y tambos abiertos);
 * 'almacen' = lo demás; sin scope, todo.
 */
function invRoundItems(scope) {
    var all = _invRoundAllItems();
    if (scope !== 'diario' && scope !== 'almacen') return all;
    var wall = invWallZoneIds();
    return all.filter(function(it) {
        var ref = _invRoundRef(it);
        return (it.kind === 'fuel' ? invFuelReadsDaily(ref) : invReadsDaily(ref, wall)) === (scope === 'diario');
    });
}
function _invRoundAllItems() {
    var items = (invState.gases || [])
        .filter(function(g) { return g && g.status !== 'Empty'; })   // el mismo criterio que la pestaña Captura
        .map(function(g) { return { kind: 'gas', id: g.id, zone: g.zone || 'ZZZ' }; });
    // Orden físico: A01, A02, B01… para que la pantalla siga la caminata y no al revés.
    items.sort(function(a, b) { return String(a.zone).localeCompare(String(b.zone), 'es', { numeric: true }); });
    // El combustible va al final: son otros medidores, en otro lugar del cuarto.
    // [3.11.0] Los tambos (por posición, sin los vacíos); un total anterior solo si su tipo todavía
    // no tiene tambos — si no, se estaría leyendo un número que ya no cuenta.
    var conTambos = {};
    (invState.fuelTanks || []).forEach(function(t) { var ty = invFuelTypeOf(t); if (ty && !invFuelIsLegacyTotal(t)) conTambos[ty.id] = true; });
    (invState.fuelTanks || []).filter(function(t) {
        if (!t || t.fuelStatus === 'Vacío') return false;
        if (!invFuelIsLegacyTotal(t)) return true;
        var ty = invFuelTypeOf(t);
        return !(ty && conTambos[ty.id]);
    }).sort(function(a, b) { return String(a.pos || '~').localeCompare(String(b.pos || '~'), 'es', { numeric: true }); })
      .forEach(function(t) { items.push({ kind: 'fuel', id: t.id, zone: t.pos || '~' }); });
    return items;
}

/** El objeto vivo (cilindro o tanque) de un punto del recorrido. */
function _invRoundRef(item) {
    if (!item) return null;
    return item.kind === 'fuel'
        ? (invState.fuelTanks || []).find(function(t) { return t.id === item.id; })
        : (invState.gases || []).find(function(g) { return g.id === item.id; });
}

function _invRoundKey(item) { return item.kind + ':' + item.id; }

function _invRoundPersist() {
    try {
        if (!_readingRound) { localStorage.removeItem(INV_ROUND_LS_KEY); return; }
        localStorage.setItem(INV_ROUND_LS_KEY, JSON.stringify({
            index: _readingRound.index, date: _readingRound.date, shift: _readingRound.shift,
            scope: _readingRound.scope || '', startTime: _readingRound.startTime, results: _readingRound.results,
            ids: _readingRound.items.map(_invRoundKey)
        }));
    } catch (e) {}   // que se llene el almacenamiento no debe tumbar la ronda
}

// [2.21.0] La ronda corre sobre uiFlow (js/uiflow.js): el mismo encabezado, pie y gesto
// que Operación en tarjetas. Lo que NO cambió: el orden por zona, el escritor único
// (invAddReading / invAddFuelReading con skipSave), el guardado único y la reanudación.
// [3.45.0] opts: {scope: 'diario' (de fábrica) | 'almacen' | 'todo', startId, fresh, resume}
function invStartReadingRound(opts) {
    opts = opts || {};
    var r = opts.resume, prev = null, hoy = localToday(), turno = invShiftNow();
    if (!opts.fresh && !r && !opts.scope) {
        try { prev = JSON.parse(localStorage.getItem(INV_ROUND_LS_KEY)); } catch (e) {}
        if (prev && prev.index > 0 && prev.index < (prev.ids || []).length) {
            // La de este mismo turno se retoma sola: preguntarlo era un toque de más cada vez que
            // alguien salía a contestar algo. Una de otro día sí se pregunta.
            if (prev.date === hoy && (prev.shift || 'am') === turno) r = prev;
            else if (typeof showConfirmDialog === 'function') {
                showConfirmDialog({
                    title: '🔄 Tienes una ronda a medias',
                    message: 'Ibas en el punto ' + (prev.index + 1) + ' de ' + prev.ids.length + ' (' + (prev.date || '') + ', ' + invShiftLabel(prev.shift || 'am').toLowerCase() + ').\n\n¿Retomarla donde la dejaste?',
                    type: 'info', confirmText: 'Retomar', cancelText: 'Empezar de nuevo'
                }).then(function(ok) {
                    invStartReadingRound(ok ? { resume: prev, startId: opts.startId } : { fresh: true, startId: opts.startId });
                });
                return;
            }
        }
    }
    var scope = (r && r.scope) || opts.scope || (r ? 'todo' : 'diario');
    var items = invRoundItems(scope);
    // Nada marcado en uso ni en las paredes: se pide todo, en vez de decir que no hay qué leer.
    if (!items.length && scope === 'diario') { scope = 'todo'; items = invRoundItems(scope); }
    if (opts.startId && !items.some(function(x) { return x.id === opts.startId; })) {
        var extra = _invRoundAllItems().filter(function(x) { return x.id === opts.startId; });
        items = extra.concat(items);
    }
    if (!items.length) { showToast(scope === 'almacen' ? 'No hay nada guardado que leer' : 'No hay cilindros ni tanques que leer', 'warning'); return; }

    // Se retoma por identidad, no por número: el inventario pudo cambiar entre medias.
    var at = -1, key = opts.startId ? '' : r && r.ids ? r.ids[r.index] : '';
    if (opts.startId) at = items.findIndex(function(x) { return x.id === opts.startId; });
    else if (key) at = items.findIndex(function(x) { return _invRoundKey(x) === key; });
    if (at < 0) at = r && r.index < items.length ? r.index : 0;

    _readingRound = {
        items: items,
        index: at,
        scope: scope,
        results: (r && Array.isArray(r.results)) ? r.results : [],
        startTime: (r && r.startTime) || Date.now(),
        date: (r && r.date) || hoy,
        // [3.16.0] La ronda es de UN turno: la de la mañana o la de la tarde.
        shift: (r && (r.shift === 'pm' || r.shift === 'am')) ? r.shift : turno,
        audited: false
    };
    _invRoundPersist();

    var state = { done: {}, skipped: {} };
    _readingRound.results.forEach(function(x) {
        var k = x.kind + ':' + x.id;
        if (x.skipped) state.skipped[k] = true; else state.done[k] = true;
    });
    var mapa = typeof invRoundStageHTML === 'function' && typeof INV_ROOM_LAYOUT !== 'undefined';
    uiFlowOpen({
        id: 'gasRound',
        title: scope === 'almacen' ? '📦 Lecturas del almacén' : '🔄 Ronda de lecturas',
        subtitle: _readingRound.date + ' · ' + invShiftLabel(_readingRound.shift),
        cls: mapa ? 'uf--ronda' : '',
        stageHTML: mapa ? invRoundStageHTML() : '',
        footHTML: mapa ? invRoundPadHTML() : '',
        saveLabel: mapa ? 'Siguiente ▸' : '',
        steps: items.map(_invRoundStep),
        state: state,
        startAt: _readingRound.index,
        onStep: function(i) {
            if (!_readingRound) return;
            _readingRound.index = i; _invRoundPersist(); _invRoundTranche(false);
            if (mapa) { if (!_rnd) invRoundStageOpen(); invRoundStagePaint(items[i]); }
        },
        onFinal: _invRoundFinalHTML,
        onClose: function(reason) { if (mapa) invRoundStageClose(); _invRoundClose(reason); }
    });
}

/** Desde el resumen: lo del almacén que lleva tiempo sin leerse. */
function invRoundStorageStart() {
    uiFlowClose('done');
    invStartReadingRound({ scope: 'almacen', fresh: true });
}

/** Un punto del recorrido como tarjeta de uiFlow. */
function _invRoundStep(item) {
    var ref = _invRoundRef(item);
    var esFuel = item.kind === 'fuel';
    var zona = String((ref && ref.zone) || '').trim();
    return {
        key: _invRoundKey(item),
        // Una sección por pasillo (letra de la zona): los segmentos del encabezado
        // siguen la caminata por el cuarto.
        section: esFuel ? '⛽ Combustible' : (zona ? 'Zona ' + zona.charAt(0).toUpperCase() : 'Sin zona'),
        title: ref ? (esFuel ? (ref.name || 'Combustible') : (ref.gasType || 'Gas')) : item.id,
        render: function(host) { _invRoundRenderCard(host, item); },
        save: function(host) { return _invRoundSaveCard(host, item); },
        onLater: function() { _invRoundMarkSkipped(item); },
        doneBy: function() { var o = _invRoundOtherReading(item); return o ? o.label : ''; }
    };
}

/** Hora (HH:MM) de una marca ISO, en la hora del equipo. */
function _invRoundHHMM(iso) {
    var t = Date.parse(iso || '');
    if (!t) return '';
    var d = new Date(t);
    return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
}

/**
 * [3.18.0] ¿Alguien ya leyó este punto en ESTE turno, fuera de esta ronda? (otra persona en
 * otro equipo, o la retícula de Captura). → {reading, by, label} | null. Lo que capturó esta
 * misma ronda no cuenta: eso ya está hecho.
 */
function _invRoundOtherReading(item) {
    if (!_readingRound) return null;
    var k = _invRoundKey(item);
    if ((_readingRound.results || []).some(function(x) { return !x.skipped && x.kind + ':' + x.id === k; })) return null;
    var ref = _invRoundRef(item);
    if (!ref) return null;
    var r = null;
    if (item.kind === 'fuel') {
        // El combustible es una lectura por día: cuenta solo si se tomó en este turno.
        r = (ref.readings || []).filter(function(x) {
            if (!x || x.auto || x.date !== _readingRound.date || !x.at) return false;
            return invShiftNow(new Date(Date.parse(x.at))) === _readingRound.shift;
        }).pop() || null;
    } else {
        r = invFindReadingOn(ref, _readingRound.date, _readingRound.shift);
    }
    if (!r) return null;
    var yo = (typeof _dashMe === 'function') ? _dashMe() : '';
    var by = String(r.by || '').trim();
    var quien = by && yo && by === yo ? 'tú' : (by || 'otra persona');
    var hora = _invRoundHHMM(r.at);
    return { reading: r, by: by, label: quien + (hora ? ' a las ' + hora : '') };
}

/** [3.18.0] Guardado por tramos (sin reentrenar). `porLectura` = se acaba de capturar una. */
function _invRoundTranche(porLectura) {
    var r = _readingRound;
    if (!r) return;
    if (porLectura) r.unsaved = (r.unsaved || 0) + 1;
    var item = r.items[r.index];
    var pasillo = item ? (item.kind === 'fuel' ? 'fuel' : String(item.zone || '').charAt(0).toUpperCase()) : '';
    var cambio = !porLectura && r.lastAisle !== undefined && pasillo !== r.lastAisle;
    if (!porLectura) r.lastAisle = pasillo;
    if (!r.unsaved) return;
    if (r.unsaved >= INV_ROUND_TRANCHE_N || cambio || Date.now() - (r.savedAt || r.startTime) >= INV_ROUND_TRANCHE_MS) {
        invSave();
        r.unsaved = 0;
        r.savedAt = Date.now();
    }
}

/** Última lectura ANTERIOR a la de la ronda (si se regresa a un punto, la de este turno no cuenta). */
function _invRoundPrevReading(ref, esFuel, date, shift) {
    // [3.16.0] Gas: anterior en (fecha, turno) — la de la mañana cuenta para la ronda de la tarde.
    var me = { date: date, shift: shift || 'am' };
    var ls = (ref.readings || []).filter(function(x) {
        return x && !x.auto && (esFuel ? x.date !== date : invReadingCmp(x, me) < 0);
    });
    var u = ls.length ? ls[ls.length - 1] : null;
    return u ? (esFuel ? u.level : u.psi) : '';
}

function _invRoundRenderCard(host, item) {
    var ref = _invRoundRef(item);
    // El cilindro pudo borrarse a media ronda (o llegar un pull de la nube).
    if (!ref) {
        host.innerHTML = '<p class="uf-note">Este punto ya no existe (se dio de baja o cambió desde otro equipo). Toca <b>Después</b> para seguir.</p>';
        return;
    }
    var esFuel = item.kind === 'fuel';
    var unidad = esFuel ? (ref.unit || 'L') : 'PSI';
    var lastVal = _invRoundPrevReading(ref, esFuel, _readingRound.date, _readingRound.shift);
    var mine = (_readingRound.results || []).filter(function(x) { return !x.skipped && x.kind + ':' + x.id === _invRoundKey(item); })[0];
    // [3.45.0] El gas se llama como en la hoja de la pared (C3H8/AIR 50), no con el nombre del catálogo.
    var hojaR = !esFuel && typeof invSheetRow === 'function' ? invSheetRow(ref) : null;
    var titulo = esFuel ? (ref.name || 'Combustible') : hojaR ? hojaR.gas : (ref.gasType || 'Gas');
    var conc = esFuel ? '' : String(ref.concNominal || '');
    if (hojaR) conc = hojaR.ppm + (parseFloat(conc) === parseFloat(hojaR.ppm) || !/ppm/.test(conc) ? '' : ' · ' + conc);
    var mapa = !!document.getElementById('rnd-pad');
    var sub = esFuel
        ? ((ref.regulation || '—') + ' · capacidad ' + (ref.capacity || '?') + ' ' + unidad)
        : ((ref.controlNo || ref.id) + ' · Zona ' + (ref.zone || '—'));
    var pared = mapa ? _rndZoneLabel(ref, esFuel) : '';
    if (esFuel && ref.pos) sub = ref.pos + ' · ' + sub;
    if (pared) sub += ' · ' + pared;
    var rapidos = esFuel ? (lastVal !== '' ? [lastVal] : []) : invRoundQuickValues(lastVal);
    var spark = mapa ? '' : _invRoundSparkline((ref.readings || []).slice(-5).map(function(x) { return (esFuel ? x.level : x.psi) || 0; }));

    var otro = _invRoundOtherReading(item);
    var hechas = (_readingRound.results || []).filter(function(x) { return !x.skipped; }).length;
    host.innerHTML =
        (typeof fbPresenceChipHTML === 'function'
            ? fbPresenceChipHTML('ronda:gases:' + _readingRound.date + ':' + _readingRound.shift,
                { here: true, screen: 'Ronda', progress: hechas + '/' + _readingRound.items.length })
            : '') +
        '<div class="uf-kicker">' + escapeHtml(sub) + '</div>' +
        (otro ? '<div class="uf-note is-other" role="note">✓ ' + (/^tú/.test(otro.label) ? 'Ya la tomaste' + escapeHtml(otro.label.slice(2)) : 'Ya la tomó ' + escapeHtml(otro.label)) + ': <b>' +
            escapeHtml(String(esFuel ? otro.reading.level : otro.reading.psi)) + ' ' + escapeHtml(unidad) +
            '</b>. Si la lees otra vez, queda la tuya como corrección.</div>' : '') +
        '<div class="uf-qrow"><label class="uf-q" for="round-reading-input">' + escapeHtml(titulo) + '</label>' +
            (conc ? '<span class="uf-q-conc">' + escapeHtml(conc) + '</span>' : '') +
            '</div>' +
        (spark || lastVal !== '' || mapa
            ? '<div class="uf-context">' + spark +
              (lastVal !== '' ? '<span>Última: <b>' + escapeHtml(String(lastVal)) + ' ' + escapeHtml(unidad) + '</b></span>' : mapa ? '<span>Sin lecturas</span>' : '') +
              (mapa && !esFuel ? '<button type="button" class="rnd-auto" id="rnd-auto" aria-pressed="' + invRoundAutoOn() + '" onclick="invRoundAutoToggle()" title="Avanzar sin tocar Siguiente cuando el número no deja duda">' + _rndAutoLabel() + '</button>' : '') + '</div>'
            : '') +
        '<div class="uf-big">' +
            // Con el teclado propio no se abre el del teléfono (inputmode none); un teclado físico sí escribe.
            '<input type="text" id="round-reading-input" class="uf-big-input" autocomplete="off" ' +
            'inputmode="' + (mapa ? 'none' : esFuel ? 'decimal' : 'numeric') + '" ' + (mine ? 'data-fresh="1" ' : '') +
            'aria-label="Lectura de ' + escapeHtml(titulo) + ' en ' + escapeHtml(unidad) + '" ' +
            'placeholder="Lectura" ' +
            'data-last="' + escapeHtml(String(lastVal)) + '" value="' + (mine ? escapeHtml(String(mine.value)) : '') + '">' +
            '<span class="uf-big-unit">' + escapeHtml(unidad) + '</span>' +
        '</div>' +
        '<div id="round-warn" class="uf-warn" aria-live="polite"></div>' +
        (rapidos.length || lastVal !== '' ? '<div class="rnd-quick" role="group" aria-label="Lo que puede marcar el manómetro">' +
            '<button type="button" class="uf-alt" onclick="_invRoundSameValue()">= Igual' + (mapa ? ' <b>' : ' que la última (') + escapeHtml(String(lastVal)) + (mapa ? '</b>' : ')') + '</button>' +
            rapidos.slice(1).map(function(v) { return '<button type="button" class="uf-alt" onclick="invRoundPick(' + v + ')"><b>' + v + '</b></button>'; }).join('') + '</div>' : '');

    // Aviso en vivo mientras teclea: ámbar que informa, nunca un candado.
    var inp = host.querySelector('#round-reading-input');
    if (inp) inp.addEventListener('input', function() {
        var w = host.querySelector('#round-warn');
        if (!w || !_readingRound) return;
        inp.dataset.fresh = '';
        var limpio = String(inp.value).replace(',', '.').replace(/[^0-9.]/g, '');
        if (limpio !== inp.value) inp.value = limpio;
        var v = parseFloat(inp.value);
        if (isNaN(v)) { w.textContent = ''; if (mapa) invRoundAutoCancel(); return; }
        var msg = esFuel ? invFuelReadingWarning(ref, v, _readingRound.date) : invReadingWarning(ref, v, _readingRound.date, _readingRound.shift);
        w.textContent = msg ? '⚠ ' + msg : '';
        if (mapa && !esFuel) invRoundAutoArm(inp.value, lastVal, msg);
    });
}

/** "= Igual": el manómetro marca lo mismo que la última vez. Se AFIRMA con un toque, no por omisión. */
function _invRoundSameValue() {
    var inp = document.getElementById('round-reading-input');
    if (inp && inp.getAttribute('data-last') !== '') inp.value = inp.getAttribute('data-last');
    uiFlowSave();
}

function _invRoundRecord(entry) {
    var k = entry.kind + ':' + entry.id;
    _readingRound.results = (_readingRound.results || []).filter(function(x) { return x.kind + ':' + x.id !== k; });
    _readingRound.results.push(entry);
    _invRoundPersist();
}

function _invRoundSaveCard(host, item) {
    if (!_readingRound) return { ok: false, msg: 'La ronda ya se cerró.' };
    var ref = _invRoundRef(item);
    if (!ref) return { ok: false, msg: 'Este punto ya no existe: toca "Después" para seguir.' };
    var esFuel = item.kind === 'fuel';
    var inp = host && host.querySelector('#round-reading-input');
    var raw = inp ? String(inp.value).trim() : '';
    var val = parseFloat(raw);
    // [2.21.0] Vacío ya no guarda "lo mismo de ayer" por omisión: una lectura es evidencia.
    if (raw === '' || isNaN(val)) {
        return { ok: false, field: inp, msg: 'Escribe la lectura, toca "= Igual" o "Después" si no se pudo leer.' };
    }
    var prevVal = _invRoundPrevReading(ref, esFuel, _readingRound.date, _readingRound.shift);
    // Por el motor único — valida, deduplica por fecha, atribuye, audita y reentrena.
    // skipSave: la ronda guarda una sola vez (al llegar al resumen o al salir).
    var res = esFuel
        ? invAddFuelReading(item.id, val, { date: _readingRound.date, source: 'ronda', silent: true, skipSave: true })
        : invAddReading(item.id, val, { date: _readingRound.date, shift: _readingRound.shift, source: 'ronda', silent: true, skipSave: true });
    if (!res.ok) return { ok: false, field: inp, msg: res.reason };

    var prevNum = prevVal === '' ? 0 : (Number(prevVal) || 0);
    var dropPct = prevNum > 0 ? Math.round(((prevNum - val) / prevNum) * 100) : 0;
    _invRoundRecord({
        kind: item.kind, id: item.id,
        controlNo: ref.controlNo || ref.name || item.id,
        gasType: ref.gasType || ref.name || '',
        value: val, prev: prevNum,
        warning: res.warning || null,
        alert: dropPct > 15 || !!res.warning
    });
    _invRoundTranche(true);
    return { ok: true, flash: '✓ ' + val };
}

/** "Después": el punto no se pudo leer (manómetro tapado, cilindro fuera). No guarda nada. */
function _invRoundMarkSkipped(item) {
    if (!_readingRound) return;
    var k = _invRoundKey(item);
    if ((_readingRound.results || []).some(function(x) { return !x.skipped && x.kind + ':' + x.id === k; })) return;
    var ref = _invRoundRef(item);
    _invRoundRecord({
        kind: item.kind, id: item.id,
        controlNo: ref ? (ref.controlNo || ref.name || item.id) : item.id,
        gasType: ref ? (ref.gasType || ref.name || '') : '',
        skipped: true
    });
}

/** Guarda lo capturado (la ronda escribe con skipSave). Único guardado y único reentrenamiento. */
function _invRoundCommit() {
    if (!_readingRound) return 0;
    var n = (_readingRound.results || []).filter(function(x) { return !x.skipped; }).length;
    if (n) {
        if (typeof invUpdateConsumptionModel === 'function') invUpdateConsumptionModel();
        invSave();
    }
    return n;
}

/** El resumen: lo leído, lo que quedó bajo y lo que se saltó. También guarda. */
function _invRoundFinalHTML(model) {
    if (!_readingRound) return '';
    _invRoundCommit();
    var capturadas = _readingRound.results.filter(function(x) { return !x.skipped; });
    var saltadas = _readingRound.results.filter(function(x) { return x.skipped; });
    var elapsed = Math.round((Date.now() - _readingRound.startTime) / 1000);
    var mins = Math.floor(elapsed / 60), secs = elapsed % 60;
    var alerts = capturadas.filter(function(x) { return x.alert; });
    // Lo que importa al salir del cuarto: qué cilindros quedaron por debajo del umbral.
    var bajos = capturadas.filter(function(x) {
        if (x.kind !== 'gas' || typeof invGasIsLow !== 'function') return false;
        var g = _invRoundRef(x);
        return g && invGasIsLow(g);
    });

    if (!_readingRound.audited && capturadas.length && typeof auditLog === 'function') {
        auditLog('inv', 'reading_round', { type: 'reading', label: _readingRound.date + ' ' + invShiftLabel(_readingRound.shift).toLowerCase() },
                 capturadas.length + ' lectura(s), ' + saltadas.length + ' saltada(s)');
        _readingRound.audited = true;
    }
    // Ya todo quedó guardado: no hay nada que retomar (si sigue con lo que falta,
    // el siguiente paso vuelve a escribir la llave).
    try { localStorage.removeItem(INV_ROUND_LS_KEY); } catch (e) {}
    // El botón Copiar corre después de soltar la ronda: el resumen se guarda aquí.
    _invLastRound = { date: _readingRound.date, elapsed: elapsed, results: _readingRound.results.slice() };

    var h = '<div class="uf-final-title">' + (model.pending.length
        ? 'Ronda: ' + capturadas.length + ' de ' + model.cards.length + ' leídos'
        : '✅ Ronda completa') + '</div>';
    h += '<div class="uf-stats">' +
        '<div class="uf-stat"><b class="is-ok">' + capturadas.length + '</b><span>Lecturas</span></div>' +
        '<div class="uf-stat"><b class="' + (bajos.length ? 'is-bad' : 'is-ok') + '">' + bajos.length + '</b><span>Quedaron bajos</span></div>' +
        '<div class="uf-stat"><b>' + mins + ':' + String(secs).padStart(2, '0') + '</b><span>Tiempo</span></div>' +
        '</div>';
    // [3.45.0] Cuántas quedaron idénticas a la anterior: se dice, porque "= Igual" es el toque más
    // fácil y una ronda entera de iguales merece una segunda mirada.
    var iguales = capturadas.filter(function(x) { return x.kind === 'gas' && x.prev > 0 && x.prev === x.value; }).length;
    if (iguales) h += '<p class="uf-note">' + (iguales === 1 ? '1 cilindro quedó' : iguales + ' cilindros quedaron') + ' igual que en la lectura anterior.</p>';
    if (bajos.length) {
        h += '<div class="uf-list is-bad"><b>🔴 Pedir o cambiar pronto</b>' + bajos.map(function(x) {
            var g = _invRoundRef(x);
            var lv = g && typeof invGasLevel === 'function' ? invGasLevel(g) : null;
            return '<div>' + escapeHtml(x.controlNo) + (x.gasType ? ' · ' + escapeHtml(x.gasType) : '') +
                   (lv && lv.pct !== undefined && lv.pct !== null ? ' — ' + lv.pct + '%' : '') + '</div>';
        }).join('') + '</div>';
    }
    if (alerts.length) {
        h += '<div class="uf-list is-warn"><b>⚠ Revisar la caída</b>' + alerts.map(function(a) {
            return '<div>' + escapeHtml(a.controlNo) + ' (' + escapeHtml(a.gasType) + '): ' + a.prev + ' → ' + a.value +
                   (a.warning ? ' · ' + escapeHtml(a.warning) : '') + '</div>';
        }).join('') + '</div>';
    }
    // [3.18.0] Lo que leyó otra persona en este turno: cuenta como leído, no como pendiente.
    var deOtros = (model.cards || []).filter(function(c) { return c.status === 'otro'; });
    if (deOtros.length) {
        h += '<div class="uf-list"><b>👥 Los leyó otra persona</b>' + deOtros.map(function(c) {
            var it = _readingRound.items.filter(function(x) { return _invRoundKey(x) === c.key; })[0];
            var ref = it ? _invRoundRef(it) : null;
            return '<div>' + escapeHtml(ref ? (ref.controlNo || ref.name || c.title) : c.title) + ' — ' + escapeHtml(c.by || '') + '</div>';
        }).join('') + '</div>';
    }
    if (saltadas.length) {
        h += '<div class="uf-list"><b>↷ Sin lectura</b>' + saltadas.map(function(s) {
            return '<div>' + escapeHtml(s.controlNo) + '</div>';
        }).join('') + '</div>';
    }
    if (_readingRound.scope === 'diario' && typeof invStorageToRead === 'function') {
        var alm = invStorageToRead(invState.gases, _readingRound.date, INV_ROUND_STORAGE_DAYS);
        if (alm.length) h += '<div class="uf-list"><b>📦 Almacén</b><div>' + (alm.length === 1 ? '1 cilindro guardado lleva' : alm.length + ' cilindros guardados llevan') + ' ' + INV_ROUND_STORAGE_DAYS +
            ' días o más sin lectura. A los 30 dejan de contar en la Lista de consumibles.</div><button type="button" class="uf-alt" onclick="invRoundStorageStart()">Leer el almacén ahora</button></div>';
    }
    h += '<button type="button" class="uf-alt" onclick="_invRoundCopyReport()">📋 Copiar resumen</button>';
    return h;
}

/** 'done' desde el resumen; 'cancel' a media ronda (se conserva la llave para retomar). */
function _invRoundClose(reason) {
    if (!_readingRound) return;
    // Salir a media ronda NO pierde lo capturado: las lecturas vivían solo en memoria
    // (skipSave) hasta el resumen, y salir con ✕ las dejaba sin guardar.
    _invRoundCommit();
    if (reason !== 'done') _invRoundPersist();
    _readingRound = null;
    if (typeof invRender === 'function') invRender();
}

function _invRoundCopyReport() {
    var r = _invLastRound;
    var text;
    if (r) {
        var mins = Math.floor(r.elapsed / 60), secs = r.elapsed % 60;
        text = 'Ronda de lecturas — ' + r.date + ' (' + mins + ':' + String(secs).padStart(2, '0') + ')\n';
        r.results.forEach(function(x) {
            text += (x.skipped ? '↷ ' : '• ') + x.controlNo + (x.gasType ? ' (' + x.gasType + ')' : '') + ': ' +
                    (x.skipped ? 'sin lectura' : (x.prev ? x.prev + ' → ' : '') + x.value) +
                    (x.warning ? '  ⚠ ' + x.warning : '') + '\n';
        });
    } else {
        var body = document.getElementById('uf-body');
        text = body ? body.textContent : 'Ronda de lecturas';
    }
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function() { showToast('Resumen copiado', 'success'); })
            .catch(function() { showToast('No se pudo copiar', 'error'); });
    }
}

function _invRoundSparkline(data) {
    if (!data || data.length < 2) return '';
    var max = Math.max.apply(null, data);
    var min = Math.min.apply(null, data);
    var range = max - min || 1;
    var w = 100, h = 30;
    var points = data.map(function(v, i) {
        var x = (i / (data.length - 1)) * w;
        var y = h - ((v - min) / range) * h;
        return x + ',' + y;
    }).join(' ');
    return '<svg width="' + w + '" height="' + h + '" style="display:inline-block;">' +
        '<polyline points="' + points + '" fill="none" stroke="var(--tp-blue)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>';
}

// ══════════════════════════════════════════════════
// v16.0: Ayuda — banners de pestaña y tooltips de campo
// ══════════════════════════════════════════════════
if (typeof HELP_TABS !== 'undefined') Object.assign(HELP_TABS, {
    'inv-dashboard': { title: 'Inventario — resumen', text: 'Estado de cilindros y equipos: vencidos, niveles bajos y consumo proyectado contra las pruebas pendientes.', tips: [
        'Los focos rojo/ámbar indican vencimientos o niveles críticos — atiéndelos primero.',
        'La tarjeta ⛽ de consumo proyectado usa el modelo aprendido de Predicción.',
        '"Ver Resumen del Lab" te lleva al panel cruzado con Test Plan y HOY.'
    ]},
    'inv-gases': { title: 'Cilindros', text: 'Alta y gestión de cilindros de gas de calibración: fórmula, concentración, presión inicial, lote y vencimiento.', tips: [
        'Usa "+ Nuevo Cilindro" y llena Tipo de Gas, Zona/Posición y Vigencia como mínimo.',
        'El código de zona (ej. A03) marca su ubicación física en el Mapa.',
        'Exporta/Importa en JSON para respaldar o mover el catálogo entre dispositivos.'
    ]},
    'inv-equipment': { title: 'Equipos y Calibración (COP15-F11)', text: 'Abre en lo pendiente: primero lo que detiene pruebas, luego lo que hay que atender y al final lo que vence en 60 días. Cada renglón es un equipo; tócalo para ver sus instrumentos. Un crítico vencido debe identificarse como NO OPERABLE.', tips: [
        'Botón "✅ Calibrado" en cada instrumento: solo pide fecha, certificado y proveedor — la próxima fecha se calcula sola.',
        '"🧭 Hacer la ronda" te lleva por lo vencido y lo que vence en 14 días, uno por uno, con los mismos datos que "✅ Calibrado". "Después" lo deja pendiente sin registrar nada.',
        '"📥 Subir Excel": sube el COP15-F11 o el Plan Anual de Calibración (.xlsx o .csv). La app encuentra sola la hoja, identifica cada instrumento (por No., KMM, serie, descripción y modelo) y te muestra qué cambia antes de guardar. Una calibración registrada en la app nunca se retrocede; las fechas dudosas o futuras se listan sin aplicar.',
        'Las fichas de arriba dicen cuántos hay de cada estado y los filtran. El buscador busca siempre en todos.',
        'El ⋯ de un instrumento trae "🚚 Se fue a calibrar", "✏️ Editar" y su historia. Mientras está fuera no cuenta como vencido.',
        '"✏️ Editar el equipo", al final de cada grupo abierto, cambia el equipo padre (laboratorio, marca, si detiene pruebas).'
    ]},
    'inv-maint': { title: 'Mantenimiento (COP15-F11)', text: 'Plan Maestro de mantenimiento preventivo: vencidos y programados de la semana arriba, la matriz de 52 semanas y el catálogo de actividades abajo, plegados.', tips: [
        '"✔ Hecho" registra el mantenimiento con un toque (fecha de hoy y tu usuario); "…con detalle" agrega horas y comentarios.',
        '"🧭 Hacer la ronda" junta mantenimientos vencidos, los de esta semana y las calibraciones por vencer en un solo recorrido, uno por tarjeta.',
        'La matriz de 52 semanas es de solo consulta — tócala en una celda planeada para marcarla hecha directamente ahí.',
        '"📥 Importar F11" actualiza calibraciones en bloque desde el CSV oficial exportado por la plataforma.'
    ]},
    'inv-sheet': { title: 'Hoja de la semana', text: 'La hoja de lectura de gases, con los mismos renglones y nombres que la de papel. Se llena sola con la ronda; también puedes teclear aquí lo que se anotó en papel, imprimirla y ver semanas anteriores.', tips: [
        'Cada número se guarda al pasar al siguiente. Enter baja al renglón de abajo.',
        'En ámbar: la presión subió o cayó mucho contra la lectura anterior. Revisa si faltó un dígito o si se cambió el cilindro.',
        'Una lectura guardada no se borra vaciando la celda: escribe el número correcto encima.'
    ]},
    'inv-readings': { title: 'Captura diaria', text: 'Captura una vez al día el PSI de cada cilindro en uso y el nivel de los tanques. De estas lecturas la plataforma APRENDE cuánto consume cada tipo de prueba — sin capturas no hay predicción.', tips: [
        'Si vas al cuarto de gases, usa 🔄 Hacer la ronda: te pide un punto a la vez, en el orden en que están acomodados, y termina con el combustible. Puedes salir a media ronda y retomarla donde ibas.',
        '"= Igual" repite la lectura anterior de un toque; Enter guarda y avanza; "Después" deja sin lectura lo que no se pudo leer. Deslizar solo cambia de tarjeta, nunca guarda.',
        'Si traes la libreta, captura en la retícula y cambia la fecha del lote a la del recorrido.',
        'Captura todos los cilindros "En uso" cada día, aunque el valor no haya cambiado.',
        'Un valor improbable se marca en ámbar y avisa por qué, pero nunca te impide guardar: tú decides, y queda en la auditoría.'
    ]},
    'inv-predict': { title: 'Predicción', text: 'Consumo aprendido por tipo de prueba y proyección: ¿alcanza el gas/gasolina para el plan? Los números se actualizan con cada lectura y cada prueba.', tips: [
        'La confianza (Alta/Media/Baja) depende de cuántas lecturas manuales hay acumuladas.',
        'Si dice "Sin datos", ve a Captura Diaria y registra unos días de lecturas reales.',
        'Las pruebas pendientes vienen del Plan; el pronóstico se recalcula automático.'
    ]},
    'inv-fuel': { title: 'Combustible', text: 'Tanques de gasolina por regulación. Cada prueba descuenta automáticamente los litros aprendidos del tanque correspondiente.', tips: [
        'Cada tambo se asocia a una Regulación; el descuento automático usa esa relación.',
        'Registra el nivel real de vez en cuando con el botón 📏 para corregir desviaciones.',
        'El color de la barra indica nivel crítico (rojo) / bajo (ámbar) / normal (verde).'
    ]},
    'inv-zonemap': { title: 'Cuartos de gases y gasolina', text: 'El cuarto de gases y el de gasolina en 3D o vistos desde arriba (arriba a la izquierda se elige cuál): cada cilindro o tambo en su posición real, con su nivel como relleno y su estado como color. Toca uno para ver su estado y tomar la lectura.', tips: [
        'En el de gasolina, la tapa de cada tambo es el color de su tipo y arriba sale el total de cada tipo entre todos sus tambos (toca uno para resaltarlos). ⛽ Tipos define cuántos tipos hay y de qué regulación descuentan.',
        'Para dar de alta un tambo, toca una posición libre de una tarima (o ＋ Tambo). La lectura de un tambo es en litros; Lleno, ¾, ½ y ¼ la llenan de un toque.',
        'Toca un cilindro: se abre una ventana junto a él con su nivel y la lectura de hoy (Guardar); consumo, vigencia y ciclo van en "Más".',
        'Para moverlo: con el ratón, arrástralo; con el dedo, mantenlo presionado y arrástralo — o toca ↔ Mover y luego la posición libre.',
        'Los cilindros nuevos llegan a recepción (diablito o buffer). Toca una posición libre de una pared para acomodar ahí uno de recepción.',
        'Los botones de la izquierda acercan, giran e inclinan la vista; ⌂ vuelve a la vista inicial y ⬒ alterna plano y 3D.',
        'Los recuadros de arriba resaltan en el plano los cilindros bajos, por pedir, vencidos o sin leer hoy.',
        'Toca el recuadro de una zona (o su letra en la fila de arriba) y la cámara se acerca hasta verla de frente, con los datos de cada cilindro; un buffer se abre en una sola fila. "← Vista anterior" regresa.'
    ]},
    'inv-charts': { title: 'Gráficas', text: 'Tendencia de consumo de PSI por cilindro y de nivel de combustible, para detectar fugas o consumo anormal.', tips: [
        'Cambia entre PSI por Cilindro, Combustible y Comparar Gases con los botones superiores.',
        'Una caída más rápida de lo normal puede indicar una fuga — revisa el cilindro físicamente.'
    ]},
    'inv-config': { title: 'Configuración', text: 'Define el layout de zonas del cuarto de gases y el catálogo de tipos de gas disponibles.', tips: [
        'Cada zona necesita un ID único, nombre, número de slots y tipo.',
        'Los Tipos de Gas definidos aquí alimentan el selector de "Nuevo Cilindro".'
    ]},
    'inv-report': { title: 'Reporte semanal', text: 'El mismo reporte que se manda por correo, calculado por la app: combustible, gases de referencia y calibraciones. "Comprar" sale cuando el inventario llega al límite inferior = consumo por día hábil × días de reposición del proveedor × 1.3.', tips: [
        '"📋 Copiar para correo" copia las tablas: pégalas directo en Outlook (Ctrl+V).',
        '"📥 Importar reporte" carga el Excel del reporte, la tabla copiada del correo o una captura de pantalla (OCR, menos exacto). Solo se guarda el inventario como lectura y los días de reposición; lo demás lo calcula la app.',
        '"Sin ritmo" = hacen falta dos lecturas con caída para calcular el consumo; no se da por OK.',
        'Los días de reposición se editan en cada cilindro; el nivel de reorden, en cada tanque.'
    ]},
    'inv-trace': { title: 'Trazabilidad', text: 'Busca qué cilindro o lote de gas se usó en qué prueba/VIN — útil para auditorías de calidad.', tips: [
        'Busca por Cilindro, No. de Lote o VIN según lo que tengas a la mano.',
        'El resultado muestra todas las pruebas donde ese gas/lote fue usado.'
    ]}
});
if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'inv-g-type': { title: 'Tipo de gas', text: 'Selecciona el gas de calibración del cilindro (ej. CO 2.5% Bal N2). Define qué concentraciones nominales estarán disponibles.' },
    'inv-g-conc': { title: 'Concentración nominal', text: 'Concentración certificada del cilindro según su etiqueta/certificado (ej. 2.005%). Se llena según el Tipo de Gas elegido.' },
    'inv-g-valid': { title: 'Vigencia', text: 'Fecha de vencimiento del certificado del cilindro. La plataforma avisa cuando se acerca o ya venció.' },
    'inv-g-zone': { title: 'Zona + posición', text: 'Dónde vive físicamente el cilindro en el cuarto de gases (ej. A03). Las posiciones ocupadas no se pueden repetir.' },
    'inv-eq-nextcal': { title: 'Próxima calibración', text: 'Fecha en la que el equipo debe recalibrarse. La plataforma avisa 30 y 7 días antes de vencer.' },
    'inv-predict-model': { title: 'Modelo de predicción', text: 'Aprende de tus capturas diarias reales (no de lecturas automáticas). Entre más lecturas manuales captures, más confiable es la proyección de cuánto gas/combustible te queda.' },
    'inv-gases-help': { title: 'Cilindros de gas', text: 'Catálogo de cilindros de calibración: alta, edición, vencimientos y nivel actual por cilindro.' },
    'inv-equipment-help': { title: 'Equipos y calibración', text: 'Instrumentos del laboratorio agrupados por equipo padre (analizadores, dinamómetro, CVS…) con su semáforo de calibración según el formato COP15-F11.' },
    'inv-eq-magnitude': { title: 'Magnitud', text: 'Qué mide este instrumento (ej. Thermometer, Humidity sensor, Mass). Un mismo equipo físico puede tener varias filas si mide varias magnitudes.' },
    'inv-eq-requires': { title: '¿Requiere calibración?', text: 'Si es "No", el instrumento queda fuera del semáforo y de los porcentajes de cumplimiento (ej. una referencia fija que no se calibra).' },
    'inv-eq-caltype': { title: 'Tipo de calibración', text: 'Interna: la hace el propio laboratorio. Externa: la realiza un proveedor certificado.' },
    'inv-eq-freq': { title: 'Frecuencia de calibración', text: 'Cada cuánto se recalibra este instrumento (Semestral/Anual/Bianual). Al cambiarla se recalcula la próxima fecha.' },
    'inv-eq-trace': { title: 'Trazabilidad', text: 'Organismo que respalda la calibración (ej. EMA, ANAB, NVLAP) — evidencia de que el certificado es válido.' },
    'inv-eq-place': { title: 'Lugar de calibración', text: 'Dónde se realiza: en sitio (en el laboratorio), externo nacional o externo en EUA.' },
    'inv-eq-maxerror': { title: 'Error máximo permitido', text: 'Tolerancia del instrumento según su certificado (ej. ± 0.25°C). Referencia metrológica, no se calcula automáticamente.' },
    'inv-eq-critical': { title: 'Crítico NMX', text: 'Marca si el instrumento es crítico para la validez de la prueba bajo la norma. Si está vencido, dispara el aviso de NO OPERABLE.' },
    'inv-eq-calsection': { title: 'Datos de calibración', text: 'Frecuencia, proveedor, trazabilidad y fechas — lo que alimenta el semáforo y las alertas.' },
    'inv-mtto-freq': { title: 'Frecuencia de mantenimiento', text: 'Cada cuánto se repite esta actividad (Semanal a Anual). Define las semanas "P" en el Plan Maestro.' },
    'inv-mtto-startweek': { title: 'Semana de inicio', text: 'Semana del año (1-52) en la que arranca el ciclo; a partir de ahí se repite según la frecuencia.' },
    'inv-maint-plan-help': { title: 'Plan Maestro 52 semanas', text: 'Matriz automática: "P" = semana planeada, "✓" = ejecutada, rojo = planeada y vencida. Toca una celda planeada para marcarla hecha.' },
    'inv-maint-compliance-help': { title: 'Cumplimiento', text: '% de mantenimientos ejecutados en su semana planeada, por equipo y global — el mismo cálculo que el Dashboard del formato oficial.' },
    'inv-maint-catalog-help': { title: 'Catálogo de actividades', text: 'Qué se mantiene, cada cuánto y quién lo hace. Cambios aquí regeneran el Plan Maestro automáticamente.' },
    'inv-maint-help': { title: 'Mantenimiento preventivo', text: 'Vencidos y de esta semana arriba para atender de un toque; el Plan Maestro de 52 semanas y el catálogo quedan plegados abajo para consulta.' },
    'inv-fuel-help': { title: 'Tanques de combustible', text: 'Tambos de gasolina/diesel de referencia por regulación; se descuentan automáticamente al liberar una prueba.' },
    'inv-report-help': { title: 'Reporte semanal', text: 'Resumen de consumo de la semana en curso, listo para copiar y enviar por correo. Límite inferior = consumo por día hábil × días de reposición × 1.3.' },
    'inv-g-lead': { title: 'Días de reposición', text: 'Lo que tarda el proveedor en entregar un cilindro nuevo (44 días la mayoría; 21 para N₂O 5 ppm y N₂). Entra al límite inferior: consumo por día hábil × estos días × 1.3. Vacío = 44.' },
    'inv-ft-reorder': { title: 'Nivel de reorden', text: 'Litros por debajo de los cuales hay que pedir combustible (el correo usa 200 L). Vacío = el reporte no dice "Comprar" para este tanque.' },
    'inv-charts-help': { title: 'Gráficas de consumo', text: 'Tendencia histórica de PSI y nivel de combustible por cilindro/tanque.' },
    'inv-zonemap-help': { title: 'Mapa del cuarto de gases', text: 'Cada tarjeta es una zona; arrastra un cilindro entre posiciones para reubicarlo.' },
    'inv-readings-fuel-help': { title: 'Captura de combustible', text: 'Registra el nivel actual de cada tambo de combustible. Estas lecturas alimentan el descuento automático por prueba.' },
    'inv-capture-shift': { title: 'Turno', text: 'Cada cilindro lleva DOS lecturas al día: la de la mañana (inicio de turno) y la de la tarde (fin de turno). Se elige sola por la hora (desde la 1 p. m. es la de la tarde); cámbiala si estás pasando la libreta. Capturar el mismo turno dos veces reemplaza, no duplica.' },
    'inv-capture-date': { title: 'Fecha de estas lecturas', text: 'La fecha a la que pertenece TODO lo que captures en esta pantalla. Déjala en hoy si estás capturando al momento; cámbiala a la del recorrido si estás pasando lo que anotaste en papel. Si ya existe una lectura de ese día para un cilindro, se reemplaza en vez de duplicarse.' }
});
