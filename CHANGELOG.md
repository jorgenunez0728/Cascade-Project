# Changelog — KIA EmLab

## Cómo se numeran las versiones

Desde **2.0.0** la versión tiene tres números: **MAYOR.MENOR.PARCHE** (por ejemplo `2.3.1`).

| Número | Sube cuando… |
|---|---|
| **MAYOR** | La versión nueva **no puede convivir** en el sync con la anterior (cambia el formato de los datos compartidos y todos los equipos deben actualizar juntos), o hay un rediseño que obliga a re-capacitar al laboratorio. Raro: del orden de una vez al año. |
| **MENOR** | Llega algo que el técnico **ve o usa**: una pantalla, un flujo, un indicador o una regla de cálculo (REQ, CoP, límites). PARCHE vuelve a 0. |
| **PARCHE** | Solo arreglos o ajustes sin funcionalidad nueva (un error, un texto, un estilo). |

- Una ronda de trabajo (un PR) sube **a lo más un** número.
- La versión dice **qué trae**; el *build* (fecha de compilación que muestra el topbar) dice
  **cuál compilación** es. Son cosas distintas y las dos se muestran.
- Cada entrada se escribe con las secciones **Nuevo / Cambió / Arreglado** (las que apliquen) y
  una sección **Para desarrollo** con las definiciones y reglas técnicas.
- Lo publicado hasta septiembre de 2026 usó otra numeración (una "versión" por ronda, v15.5 →
  v24.4). Se conserva tal cual abajo, en **Numeración anterior**: el código y los commits citan
  esas etiquetas y reescribirlas rompería la trazabilidad. No se confunden con las nuevas: las
  viejas tienen dos números (y empiezan en 15), las nuevas tres.

## 3.52.0 — Consumibles no se llena (2026-12-27)

**Nuevo**
- Las lecturas de gases y los cilindros usados en cada prueba de **meses anteriores pasan solos a un archivo en la nube**, un documento por mes. En los equipos se quedan completos el mes en curso y el anterior, y de lo demás la última lectura de cada semana.
- **Hoja de la semana**: una semana vieja se ve igual que siempre. Sus lecturas se traen al abrirla (hace falta internet la primera vez) y se pueden corregir.
- **Trazabilidad**: "Buscar también en las anteriores" busca en todo el archivo.

**Arreglado**
- Con dos tomas al día, Consumibles crecía unos 220 KB al mes y llegaba al tope de la nube en menos de 5 meses. A partir de ahí dejaba de compartirse entre equipos. Simulado con dos años de uso: ahora se estabiliza cerca de 540 KB, la mitad del tope.
- Si un equipo ya estaba en el tope, se archiva y vuelve a subir solo.

**Para desarrollo**
- `js/archivo.js`: `invArchPlan`, `invArchMerge`, `invArchOverlay` (PURAS), `invArchRun`, `invArchLoad`. `invGasPeak(g)`.
- `tests/carga.node.js` (prueba de carga, en CI), `tests/varios-equipos.js` (el arnés que era de envivo.node.js), `tests/v3520.e2e.js`.

## 3.51.0 — El árbol en toda la plataforma, y sin Recuperación (2026-12-27)

**Nuevo**
- El árbol del Alta ahora sirve en los demás lugares donde se elige una configuración: **agregar una prueba a la semana**, **sustituir**, **corregir un alta**, **"Llegó una unidad"** y **Probados**. En todos se puede buscar por palabras o recorrer el árbol, y al final se elige la llanta cuando hace falta.
- **Agregar** abre con las tres que más falta hacen.
- **Sustituir** alcanza todas las de su región. Antes la lista cortaba en 15 y las demás no se podían elegir. Cada tarjeta dice qué cambia, y avisa si deja de ser equivalente **antes** de elegirla.
- **Corregir alta** ofrece primero la que tiene y las que solo cambian en una cosa, que es el error más común.
- **Llegó una unidad** solo muestra las del año que dice el VIN; "Ver todos los años" lo quita.
- En **Armar la semana**, "🚫 Sin celda" cierra una semana con su motivo: no se planea nada y sus bloques quedan explicados. Ahí mismo se avisa si hay un mantenimiento que detiene pruebas.

**Cambió**
- Una prueba agregada a la semana nace con el tipo que le toca a su configuración. Antes todas nacían como CoP, aunque la configuración no lo fuera.
- Se quitó **Plan → Recuperación** (nadie la usaba). Un enlace viejo abre el Calendario.
- El presupuesto del año reparte lo pendiente por región, no por los niveles P1–P10 de Recuperación.
- **Probados**: la configuración se elige del catálogo (antes aceptaba cualquier texto y esa prueba no contaba para nada), el VIN va en su propio campo, y registrar, importar o quitar pide el permiso de administrar el plan.

**Arreglado**
- En Probados, la ✕ borraba la prueba sin preguntar y sin poder deshacer.
- El Validador de CoP sin familia elegida enseñaba los ensayos excluidos de todas las familias como si fueran "de esta familia", y dejaba guardar un juicio sin familia.
- En el teléfono: el número del horizonte del Simulador no se veía, los archivos de Homologación se salían de la pantalla y los recuadros de Cobertura cortaban su texto.

**Para desarrollo**
- `cfgPicker(o)` / `cfgPickOpen(o)` (arbol.js); `tpPickFind`, `tpPickMates`, `tpPickListHTML`, `tpPickExtraHTML`, `tpPickLegendHTML`; `tpWeekClosedSet` / `tpWeekIsClosed`. Se retiraron `tpPickerModel`, `tpBuildPickOptgroupsHTML` y todo el bloque de Recuperación. Lo guardado (`priorityRules`, `maxTiers`, `recoveryUntil`) no se borra.
- `tests/v3510.e2e.js`.

## 3.50.0 — La configuración se arma como un árbol (2026-12-26)

**Nuevo**
- En Pruebas → Alta, la configuración se contesta **una pregunta a la vez**. Al elegir, lo elegido se va a la izquierda y la siguiente decisión llega al frente.
- **Cada punto es una configuración** del catálogo. Las que no aplican caen; las demás pasan a la siguiente pregunta.
- El número de las que quedan está siempre arriba, en grande, con el camino recorrido: 248 → 145 → 85 → 30. Tocar un paso del camino regresa a él.
- En computadora se asoma lo que sigue: al pasar por una opción se ve qué pregunta abre.
- También se puede regresar deslizando a la derecha, y elegir con las flechas y Enter.
- **Plan → Armar la semana → 🔎 Elegir otra usa el mismo árbol.** Los puntos azules son las que tienen pruebas pendientes y los grises están al día o sin volumen. La tarjeta final dice los rines, cuántas pruebas faltan y la prioridad, y con un toque queda fijada en la semana.

**Cambió**
- Lo que solo tiene una opción no se pregunta: son entre 1 y 8 toques en vez de 11 pasos. Queda anotado en el camino.
- Los valores se leen sin clave: MY27, "Ninguno" en vez de 0, el lado del volante.
- En computadora el propósito va en una fila, y el VIN y el operador van lado a lado.
- "Elegir otra" va plegado y el equipo recuerda si lo dejaste abierto. El buscador sigue igual y además deja en el árbol solo lo que coincide.

**Arreglado**
- El buscador enseñaba con el mismo texto configuraciones distintas. Ahora dice región, llanta y carrocería, y entiende "europa wgn 27".

**Para desarrollo**: `js/arbol.js`; `arbolModel`, `arbolFill`, `arbolNext`, `arbolMaxOptions`, `arbolSpring`, `arbolPlace`, `arbolProject` (PURAS) y `arbolTree(o)`, el árbol en pantalla. Pruebas `tests/arbol.node.js`, `tests/v3500.e2e.js` y `tests/v3500plan.e2e.js`; `tests/v3280.e2e.js` se puso al día con el selector.

## 3.49.0 — Reglas del plan: de 17 pantallas a 2 (2026-12-26)

**Nuevo**
- Plan → Reglas abre en **Por decidir**: las normas con producción que no tienen regla, con sus unidades. Se les piden pruebas ahí mismo, o "Así está bien" lo deja escrito y no se vuelve a preguntar. No cambia ningún número.
- Al corregir una regla se ve, antes de guardar, a cuántas configuraciones aplica y cuántas pruebas pediría.
- Avisa si una regla está repetida o no dice por cada cuántas unidades: esas no se estaban usando.

**Cambió**
- Cada regla se lee como una frase ("1 prueba por cada 10,000 unidades") y se corrige al tocarla.
- Las familias que lleva corporativo lo dicen: el armador no usa la regla con ellas.
- "En qué orden se prueban" enseña las cinco primeras familias. Al tocar una salen sus puntos. La tabla se abre con "Cambiar", un tablero a la vez, con Guardar junto al orden que resulta.
- CoP de corporativo, qué acredita el REQ, propósito al iniciar y plantillas son un renglón cada uno, con su valor a la vista.

**Arreglado**
- Cambiar una regla no pedía permiso ni quedaba en el historial de cambios. Tampoco el propósito por región ni cargar una plantilla.
- Una regla de una norma que no estaba en la lista (por ejemplo EURO 7) se mostraba como "Todas".
- Se podía dejar una regla sin unidades, o dos para lo mismo, sin ningún aviso.
- En la tabla de prioridad, soltar o tocar sobre un nivel lleno de fichas no hacía nada.
- Un equipo recién instalado nacía con reglas viejas que contaban todo el catálogo.
- La ayuda del CoP de corporativo citaba normas que ya no aplican.

**Para desarrollo**: `js/reglas.js`; `tpRulesModel`, `tpRuleCheck`, `tpRuleMatch` (PURAS), `tpRuleSave` (único escritor), `tpRulesSettle`. `gridDragInit` acepta `dropOnItem`. Pruebas `tests/reglas.node.js` y `tests/v3490.e2e.js`.

## 3.48.0 — Equipos: primero lo que necesita atención (2026-12-26)

**Nuevo**
- Consumibles → Equipos abre en **Pendientes**, en tres bloques: lo que detiene pruebas, lo que hay que atender y lo que vence en 60 días. Si no hay nada, lo dice y muestra cuál es el siguiente en vencer.
- Si más de la mitad aparece vencida, la pantalla pregunta si falta subir el F11 más reciente.
- Las alertas de calibración abren Equipos ya filtrado en lo suyo.

**Cambió**
- Un renglón por equipo, con cuántos instrumentos y qué tan atrasado está el peor. Hasta seis pendientes salen directo, sin tener que abrir nada.
- Los recuadros de números y los filtros son ahora lo mismo: cada ficha dice cuántos hay y los muestra. Se agregó "Sin fecha".
- "Se fue a calibrar", "Editar" y la historia del instrumento están en su ⋯. "✅ Calibrado" sigue a la vista.
- El tiempo se dice como se habla: "Venció hace 8 meses", no "Vencido 243d".
- El buscador busca en todos, también por serie y por nombre del equipo.

**Arreglado**
- Cada instrumento sale con su nombre; antes salía su magnitud y varios se veían iguales.
- Un crítico vencido salía dos veces en la misma pantalla.
- "Calibrar" desde HOY abría el formulario de editar en vez del registro de la calibración.
- El registro de una calibración ya no acepta una fecha futura.
- En el teléfono, la pestaña abierta de Consumibles podía quedar fuera de la vista.

**Para desarrollo**: `invEquipModel`, `invEquipAttention`, `invCalText`, `invDaysText` (PURAS), `invEquipOpen(filtro)`. Pruebas `tests/equipos.node.js` y `tests/v3480.e2e.js`.

## 3.47.0 — Más contenido y menos marco (2026-12-26)

**Nuevo**
- Un botón **?** siempre en el mismo lugar explica la pantalla abierta (y de ahí se llega al glosario y a los recorridos). Lleva un punto amarillo mientras esa ayuda no se ha leído en este equipo.
- El número de alertas sale también en el menú de abajo (teléfono y tableta), en rojo solo si algo detiene pruebas.
- Datos → Alertas incluye los cilindros con certificado vencido (por atender) y por vencer (aviso).

**Cambió**
- El encabezado del teléfono y la tableta es de un renglón: nube, operador, buscar, crear, ayuda y campana. Se quitaron las bandas con el título del módulo y el recuadro azul de ayuda. El contenido empieza en el 14–23 % de la pantalla (antes 42–57 %).
- En computadora queda un solo menú (el de arriba). En pantalla completa el de abajo se conserva.
- Las seis pestañas de Pruebas caben en el teléfono; las barras que no caben se desvanecen en el borde y dejan a la vista la abierta.
- En computadora, los grupos y las pestañas de Plan y Datos van en el mismo renglón.
- Un solo color para lo que se toca o está elegido. El rojo queda para problemas y para borrar.
- Consumibles → Resumen muestra los mismos recuadros de alertas que Datos → Alertas, solo lo de Consumibles.
- Al entrar a Consumibles el aviso sale solo si algo detiene pruebas, y lleva a Alertas.
- La cobertura baja se ve en ámbar (se atiende, no detiene una prueba); sin configuraciones que cubrir dice "—", no "0 %".
- El alcance del CoP pasó al pie de la pantalla; arriba solo sale en modo presentación. La versión de CASCADE y el avance van al pie de Pruebas.

**Arreglado**
- "41 alertas críticas" en un aviso contra "1 detiene pruebas" en Alertas: eran dos cuentas distintas de lo mismo.
- Los avisos ya no tapan el buscador ni las pestañas.
- En el teléfono, al tocar un cilindro o un cajón del mapa la hoja podía cerrarse sola al instante: el mismo toque caía en su ✕.
- "Cal. vencida" en Consumibles contaba también los instrumentos que están fuera calibrándose.
- "Semana del 2026-12-21" ahora se lee "Semana del 21 dic".

**Para desarrollo**: `helpScreenOpen`/`helpBtnSync`/`helpCurrentTab`, `uiNavHints`, `pnAlertCountsText`, `pnAlertGroupsOfInventory`, tokens `--primary` y `--link`. Pruebas `tests/aspecto.node.js` y `tests/v3470.e2e.js`.

## 3.46.0 — El cambio de año no borra nada (2026-12-26)

Con el reloj adelantado al 1 de enero aparecieron varias fallas que solo ocurren al cambiar de año.

### Nuevo
- **Elegir el año en el CoP** (Panorama, Europa y Validador). En enero se siguen cerrando los juicios de 2026 y su estatus
  se puede ver, imprimir y copiar para correo. Al volver a abrir la app se ve el año en curso.
- **El primer archivo de producción del año pregunta de qué año es su acumulado** (`count_hist`), con los dos totales a la
  vista y una sugerencia. Si todavía trae lo del año anterior, sirve para cerrar ese año y no se suma al nuevo.
- **Aviso al armar en diciembre una semana de enero**: propone los ensayos CoP del año que entra.

### Cambió
- Una familia que se sacó del reporte CoP sigue fuera el año siguiente, hasta que alguien la regrese.

### Arreglado
- **El correo del CoP de la semana que cruza de año** sale con corte al 31 de diciembre. Antes habría salido el año nuevo en
  ceros y el año anterior se quedaba sin su último estatus.
- **El primer archivo de producción de enero borraba el estatus del año anterior.** Ahora su producción queda guardada.
- Abrir el estatus el 1 de enero ya no pisa el último corte del año anterior.
- Un mantenimiento vencido del año pasado ya no desaparece el 1 de enero: sigue hasta que se registre, y dice de qué semana y
  año es. Lo hecho del 28 al 31 de diciembre cuenta para la semana 1.
- Una semana de enero armada desde diciembre pedía los pendientes del año que termina.

### Para desarrollo
- Ver la sección 3.46.0 de CLAUDE.md. Prueba: `tests/anio.node.js` (fechas fijas) y `tests/v3460.e2e.js`.

## 3.45.0 — La ronda, más rápida que la hoja (2026-12-26)

El equipo seguía anotando en papel porque la plataforma tardaba más. Se midió por qué: la ronda pedía 61 puntos
cuando solo 23 cilindros estaban conectados, abría el teclado del teléfono en cada uno y no enseñaba el mapa.

### Nuevo
- **La ronda va sobre el mapa.** Se ve la pared de frente, el cilindro que toca marcado y los ya leídos con palomita.
  La cámara se mueve sola al siguiente. Tocar otro cilindro salta a él.
- **Teclado propio**, grande y siempre en el mismo lugar. No se abre el del teléfono.
- **Un toque basta** cuando el manómetro marca lo mismo que la última vez, 50 menos o 100 menos, que es como se leen.
- **La hoja de la semana** (Captura): la «Lectura de gases» del portapapeles, con los mismos 28 renglones, orden y nombres.
  Se llena sola con la ronda, se puede teclear lo anotado en papel (Enter baja al renglón de abajo), lleva comentarios y se
  imprime en una página. En ámbar, lo que no cuadra con la lectura anterior: un dígito que faltó o un cilindro cambiado.
- **Avanza solo** cuando el número no deja duda. Si subió, cayó mucho o falta una cifra, espera el toque. Se apaga ahí mismo.
- **Botón «▶ Ronda 7/28» en el mapa**, y «Seguir la ronda desde aquí» en la ventana de cada cilindro.
- **Laboratorio: ubicar unidades sin teclear el VIN.** Un cajón libre ofrece las unidades registradas que faltan de
  ubicar; «¿Dónde está cada unidad?» muestra los cinco lugares en una lista; y un auto se arrastra a otro cajón.
- **Laboratorio: atender un equipo desde su ventana**, con «✅ Calibrado» y «✔ Hecho», y botón a la ronda de equipos.

### Cambió
- **La ronda y el mapa llaman a cada gas como la hoja** (C3H8/AIR 50, no Propano 16.66 ppm).
- La captura por lote de siempre queda junto a la hoja, en «📏 Por lote».
- **La ronda diaria pide solo lo que cambia de un turno a otro**: cilindros conectados y tambos abiertos o a medias. HOY y
  «Leídos hoy» cuentan los mismos, así que la toma ya puede llegar a completa. Lo guardado se lee con «📦 Leer el
  almacén», y el resumen lo ofrece cuando lleva 21 días sin lectura (a los 30 deja de contar en la Lista de consumibles).
- Una ronda a medias del mismo turno se retoma sola. Solo se pregunta si es de otro día o turno.
- El resumen dice cuántos cilindros quedaron igual que en la lectura anterior.
- En la ventana de un cilindro, «= última» guarda con ese toque (antes solo llenaba el campo).
- En la captura de la libreta, Enter pasa al siguiente renglón.
- **Los tres mapas**: cilindros con hombro, cuello y válvula; muros con grosor (los de enfrente, cortados); al entrar a una
  zona lo demás ya no queda como fantasma; los recuadros se ponen donde no tapan cilindros y los letreros no se enciman.
- El indicador 🔧 del laboratorio cuenta lo pendiente de todos los equipos. Antes contaba solo los ligados al plano y decía 0.

### Arreglado
- Los accesos directos del ícono de la app («Lectura Rápida», «Nuevo Vehículo», «Plan Semanal») abrían la app y nada más.

### Para desarrollo
- `js/ronda.js` (nuevo): `invReadsDaily`, `invFuelReadsDaily`, `invStorageToRead`, `invRoundQuickValues`,
  `invRoundAutoReady`, `invRoundView`, `invRoundViewLerp` (todas puras). `invRoundItems(scope)`.
- `js/hoja.js` (nuevo): `INV_SHEET_ROWS`, `invSheetRow`, `invSheetModel`, `invSheetPrintHTML` (puras). `gas.sheetNotes[lunes]`.
- `uiFlowOpen` acepta `cls`, `stageHTML` y `footHTML`. `invRoomSceneSVG` acepta `uid` y `only`. `invRoomDeclutter` (pura).
- `siteSpotCandidates` (pura), `siteSpotSet`. `APP_SHORTCUTS`.
- Pruebas: `tests/ronda.node.js` (52) y `tests/v3450.e2e.js`.

## 3.44.0 — Todos ven lo mismo, en vivo (2026-12-26)

### Nuevo
- **En vivo en toda la plataforma.** Lo que alguien cambia se ve en los demás equipos en segundos también en Datos
  (operadores, tareas, proyectos), CoP, Homologación y límites. Antes eso llegaba solo al volver a abrir la app.
- **La mesa del CoP se comparte mientras se captura**, no solo al guardar el juicio. Dos personas pueden llenar la misma.
- **El aviso dice quién**: «Plan: cambió Ana». El indicador de arriba late cuando llega algo.
- **Al regresar a la app o al volver el internet**, el equipo se pone al día solo y sube lo que tenía pendiente.

### Cambió
- El indicador de arriba dice «En vivo», «Al día», «Sin internet» o «Sin conexión con la nube». Dice «En vivo» solo si la
  nube lo confirma.
- Donde la red no deja recibir al momento, lo que se está viendo se revisa cada 20 segundos y lo demás cada minuto. Eran 5
  minutos para Pruebas, y nunca para lo demás.
- «Bajar todo y reemplazar» ahora sí reemplaza. Antes juntaba lo de este equipo con lo de la nube.
- Restaurar un respaldo manda sobre la nube en Plan, Consumibles, Datos, CoP y Homologación.

### Arreglado
- **Dos personas guardando casi a la vez**: el segundo guardado reemplazaba el módulo entero y podía borrar lo del primero.
  Ahora se junta campo por campo.
- **Lo quitado regresaba**: despalomear, borrar una regla o eliminar un instrumento se deshacía con el siguiente cambio de otro equipo.
- **Muchos ajustes no viajaban**: capacidad, reposo, propósitos que acreditan, familias críticas y otros quedaban solo en el
  equipo donde se cambiaron.
- **Lo pendiente sin internet** se guardaba como copia completa y, al volver la red, pisaba lo que otros habían hecho mientras tanto.
- Si la primera conexión tardaba más de 12 segundos, ese equipo se quedaba sin recibir cambios hasta recargar.
- Un cambio de otro equipo borraba lo que alguien estaba tecleando en Plan, Consumibles o Datos.
- Un equipo recién estrenado agregaba sus cilindros e instrumentos de fábrica a los del laboratorio.

### Para desarrollo
- `js/envivo.js` (nuevo): `liveMerge3` (PURA) y el ciclo `liveRun(col)`, que lee, junta y sube con precondición. Se retiraron
  `fbPushREST`, `fbPullREST`, `fbHandleRemoteChange`, `_fbLocalHasExtras`, `_fbPushBack` y la persistencia del SDK.
- El documento de cada módulo suma `chain`, `seq`, `wid` y `by`. Un equipo con 3.43.0 o anterior los ignora y sigue
  funcionando; mientras quede alguno, sus guardados todavía reemplazan el módulo entero y los demás lo vuelven a completar.
- Pruebas: `tests/envivo.node.js` (varios equipos con la app completa contra un Firestore falso) y `tests/v3440.e2e.js`.

## 3.43.0 — El reporte de VETS se lee con la cámara (2026-12-23)

### Nuevo
- **📷 Reporte de VETS por código QR.** La PC de VETS no tiene red y a la tableta no le entra una USB. Ahora esa
  computadora muestra el reporte en un código y la tableta lo lee con la cámara. No se conecta ni se instala nada.
- **La unidad se encuentra sola**, por el VIN del reporte (el que leyó VETS del vehículo o el tecleado). Se abre desde HOY
  («Leer su reporte de VETS»), Operación, Liberación, Historial → Comparar con VETS, CoP → Europa y ＋ Crear.
- **La página para la PC de VETS** (*VETS a QR*) se baja de la misma pantalla y se copia una sola vez. Se puede quedar
  abierta todo el día: solo se arrastra el Excel de cada prueba. Enseña VIN, fecha y gases para confirmar cuál es.
- En un monitor normal es un solo código. En uno chico son dos que se turnan solos: se apunta y se espera.

### Cambió
- En teléfono y tableta, adjuntar o comparar una prueba de VETS abre la cámara. El Excel sigue ahí («Tengo el Excel») y en
  una computadora es lo primero, como antes.
- Con el Excel tampoco hay que elegir antes la unidad si se entra por ＋ Crear: también la busca por su VIN.
- Si el reporte es de otra unidad, lo dice y ofrece llevarlo a la correcta. Si nadie tiene ese VIN, deja elegir la unidad o
  darla de alta. Si la prueba ya estaba adjunta, también lo dice.
- La vista previa, los candados y la firma son los mismos. En la historia queda que llegó por QR, con la huella del Excel.
- Si la PC de VETS se quedó con una página anterior a la que hace falta, la tableta avisa.

### Para desarrollo
- `js/vetsqr.js`: formato (`vqEncode`/`vqSplit`/`vqParse`/`vqAdd`/`vqDecode`, PUROS), `vqMatch` (PURA: de quién es la
  prueba) y la hoja de la cámara. `vetsBegin` + `vetsOnRecord` (vets.js) son el camino común del QR y del Excel.
- `vets-qr.html` se GENERA (`tools/vets-qr/build.node.js`, la corre `build.sh`) con el lector de `js/vets.js` y el formato
  de `js/vetsqr.js`: nunca editarla a mano.
- Lector de códigos: ZXing 2.2.4 en `vendor/zxing/` (~1 MB, diferido, precargado por el SW en su propia caché). `vendor/qr/`
  solo va dentro de la página de la PC.
- Pruebas: `tests/vetsqr.node.js` (46) y `tests/v3430.e2e.js` (la pantalla de la PC grabada por una cámara simulada).
  Sin probar todavía con la tableta y la PC reales.

## 3.42.0 — El ICMS con una foto, y los números para el dinamómetro (2026-12-23)

### Nuevo
- **📷 Foto de la pantalla del ICMS.** Dos fotos (*WLTP Driving energy* y *WLTP - ICE/HEV*) llenan f0, f1, f2, TM, MR, el
  CO₂ por fase y combinado, la Work Order, la variante y la versión. Se abre desde HOY, «Llegó una unidad», el Alta,
  Operación y CoP → Europa. No hay que bajar ningún archivo ni pasarlo a la tableta.
- **La lectura se comprueba sola.** El ICMS muestra también la energía del ciclo. La app la vuelve a calcular con los
  números que leyó: si un dígito está mal, la cuenta no cierra, no deja usarlos y dice con qué valor sí cerraría. MR se
  comprueba con el CVW y el CO₂ combinado con el de sus fases. Cada número sale junto a su recorte de la foto.
- **Teclear los números**, con la misma comprobación, si la foto no se puede tomar. El Excel del ICMS sigue sirviendo.
- **🎯 Números para el dinamómetro**: Target A, B y C e inercia en grande, para teclearlos en el dinamómetro.

### Cambió
- HOY marca qué unidad de Europa no tiene su ICMS y lo abre con un toque; con él, ofrece los números.
- Con la primera foto ya hay números para probar. HOY recuerda que falta el CO₂ y la segunda foto se agrega después.
- Dos fotos de Work Order distintas no se mezclan en una misma unidad: la app lo dice y no toma la segunda.
- La pantalla no muestra el VIN, así que la app pide confirmar que esa Work Order es la de la unidad.
- Una Work Order que el lector vio de dos formas (un 0 o un 1) no se usa hasta que alguien la elige.
- La foto se lee en el equipo y no se guarda ni se sube. La primera vez baja un lector de unos 7 MB; después funciona
  sin red.

### Para desarrollo
- `js/icmsfoto.js` (nuevo) y `vendor/tess/` (Tesseract.js 5.1.1, copia local). `icmsEnergyCheck` es la definición de
  «se leyó bien». Pruebas: `tests/icmsfoto.node.js` (48) y `tests/v3420.e2e.js` (en teléfono y tableta, con una pantalla inventada).

## 3.41.0 — CoP de Europa con respaldo del COC (2026-12-23)

### Nuevo
- **CoP → 🇪🇺 Europa.** Lo que pide la norma y cómo va cada familia del año: ensayos, datos del COC, gases,
  PM, PN, CO₂, OBFCM, trazo de manejo y reposo. Al final dice lo que la app no puede comprobar.
- **Respaldo del COC.** Lista los ensayos que no cuentan, con su motivo: falta cargar su ICMS, la ficha está
  incompleta, no hay coeficientes capturados, o corrió con otros datos. Los archivos del ICMS se cargan ahí
  mismo, muchos a la vez, también para pruebas ya cerradas. Si el catálogo trae una sola Work Order con
  los coeficientes que usó la prueba, la propone y una persona la confirma.
- **Comparar con VETS sirve de respaldo.** En una prueba ya cerrada, si los gases del archivo coinciden con
  los capturados, la app conserva con qué corrió el dinamómetro según VETS, y de ahí también PM/PN, OBFCM y el
  trazo de manejo. Lo capturado no se modifica. Una misma prueba de VETS no respalda a dos vehículos.
- **Excel del respaldo**: cada ensayo con lo del ICMS, lo que usó el dinamómetro y la diferencia, con fórmulas.
- **Hoja del OBFCM**: el cálculo de la norma (UN R154, Ap. 2 §3.4) con fórmulas y la tabla.
- Liberación, Aprobación, la ficha y el Historial avisan si una prueba de Europa no va a contar.

### Cambió
- **Un ensayo de Europa cuenta para CoP solo si se comprueba que corrió con los datos del ICMS de su
  unidad.** Aplica al Panorama, al Validador, al estatus semanal y su correo, y a lo que pide el Plan. La carta de
  control no cambia: mide el proceso, no la conformidad.
  Nada se borra: al cargar el ICMS correcto, el ensayo empieza a contar.
- **La familia es concordante solo si pasa en todos los gases y en CO₂.** Antes la palabra salía solo de los
  gases. Si falta el CO₂ o el FCF de la familia, dice «CO₂ por decidir».
- **PM y PN** entran al veredicto con 3 ensayos o más con dato.
- **De un VIN con varias pruebas cuenta la primera válida**, no la más reciente. Un VIN es un ensayo del año.
- **Reposo de 12 a 36 horas.** Pasadas las 36, HOY, Operación y el mapa piden preacondicionar de nuevo.
- Los factores FCF y EvC de una familia sirven para la del año calendario; se dice de dónde vienen.
- El estatus de la semana dice cuántos ensayos reportados antes ya no cuentan, si los hay.

### Arreglado
- Una ficha del ICMS tecleada con coma de miles («1,507») se leía como 1.507.
- Cargar el ICMS de un VIN con varias pruebas pedía elegir una y dejaba las demás sin ficha.
- El OBFCM se promediaba sin decidir. Ahora se juzga con su tabla.
- Al abrir una familia desde el Panorama, el Validador no siempre reconocía que es de Europa.

### Para desarrollo
- `js/copeu.js` (vista Europa, OBFCM, los dos Excel). `homoCocCheck` / `HOMO_COC_TOL` (homolog.js) y
  `copFamilyCriteria` (cop_validator.js). Los juicios guardados no se reescriben; los nuevos congelan además
  `gasDecision` y `co2Open`.
- `tests/copeu.node.js` recalcula los dos Excel con LibreOffice. `tests/v3410.e2e.js`.
- `tests/deadcode.node.js` falla si una función global está definida dos veces.

## 3.40.1 — Viernes y lunes en «Hoy y mañana» (2026-12-22)

### Arreglado
- **Viernes y víspera de asueto.** Decía «El lunes se prueba: nada preparado» y ofrecía «Preparar». El
  laboratorio nunca prepara antes de un día sin trabajo: ahora dice «El lunes se prepara» y el botón
  solo abre la unidad. En «Llegó una unidad», igual.
- **Lunes.** «Ninguna unidad preparada para hoy» parecía un olvido. Dice que hoy se prepara.
- **Una unidad que se quedó de otro día** salía en verde, «Reposo cumplido», con «Probar». Ahora sale en
  ámbar con las horas que lleva en reposo, y lo decide una persona. Si aparece preparada en viernes, pide
  revisar la fecha.

### Para desarrollo
- `diaModel` devuelve `startDay` e `isWork`, y cada fila `stretched` y `soakedH`. `diaPrepToday()`.

## 3.40.0 — Hoy y mañana, y el alta por el VIN (2026-12-22)

### Nuevo
- **Hoy y mañana**, al principio de HOY. Qué unidad se prueba hoy (y a qué hora cumple su reposo),
  cuál mañana y cuáles están esperando, con un solo botón por unidad: Probar, Abrir o Preparar. No se
  captura: al guardar el preacondicionamiento en Operación, la unidad pasa sola a «Mañana». Funciona
  sin plan de la semana y respeta los asuetos.
- **Las que esperan van en orden y dicen por qué**: «a su familia le faltan 2 de 3» o «su familia ya
  cumplió». Con dos o más, la primera lleva «Conviene esta». Si no hay nada para mañana lo avisa
  (después del mediodía, en ámbar) y dice qué familias faltan más, para saber qué unidad traer.
- **＋ Llegó una unidad.** Se escribe el VIN y la app: revisa su dígito verificador, propone la
  configuración por lo ya registrado con VINes parecidos (o lo del plan de la semana), pregunta la
  llanta y dice si esa unidad sirve. «Dar de alta y preparar» la deja en el paso 1 de Operación.
  - Un re-test copia configuración e ICMS sin preguntar. Un VIN ya abierto no se duplica: se abre.
  - Sin historia, se elige en cascada o buscando, con el año modelo ya puesto por el VIN.
  - Bajo la lista dice en cuántas de las unidades ya registradas la propuesta habría acertado.
- **📥 Falta su ICMS**: una unidad de Europa dada de alta sin su archivo lo dice en HOY y se carga ahí,
  con el mismo permiso del Alta. Solo llena lo vacío, y rechaza el archivo de otro VIN.

### Cambió
- «Te toca» ya no repite las unidades que salen en «Hoy y mañana». Siguen en su categoría.
- **▶ Iniciar** en Mi semana y dar de alta desde el mapa abren esta hoja: con la fila del plan solo
  falta el VIN. El Alta completa sigue en Pruebas, con un botón para empezar por el VIN.
- Buscar configuración entiende la región en español («europa», «medio oriente»).

### Arreglado
- El Alta dejaba registrar con solo el modelo elegido: con 145 configuraciones posibles guardaba
  «MANUAL», y la unidad quedaba sin familia ni forma de acreditar el plan. Ahora dice qué falta.
- Si el equipo no pudo guardar, el alta se anunciaba como hecha. Ahora no queda y se dice.
- «Pendientes esta semana», en el Alta, podía mostrar los de otra semana.

### Para desarrollo
- Módulo nuevo `js/diaria.js`. PURAS: `diaModel` (qué va hoy y mañana), `diaNeedFrom`,
  `diaVinProposals`, `diaVinYearFrom`, `diaVinHits`, `diaCardHTML`. No guarda nada propio.
- **`cascadeRegisterVehicle(d)` es el único escritor de un alta** (formulario y hoja del VIN);
  `altaConfigMissing` y `altaPlanLink` se separaron de `saveNewVehicle`.
- `homoIcmsBatchApply(items, picks, {vehicleId})`: una sola unidad, con `test.register`, sin corregir
  valores. `homoNeedsIcms`, `homoFichaFromPrevious`, `homoIcmsReadFor`, `homoIcmsAttach`.
- Pruebas: `tests/diaria.node.js` (52) y `tests/v3400.e2e.js`.

## 3.39.0 — Operación en seis pasos (2026-12-22)

### Nuevo
- **Seis pasos en vez de 40 tarjetas.** En teléfono y tableta, con cualquier rol: Recepción ·
  Preacondicionamiento · Después del reposo · Prueba · Revisión de la celda · Dinamómetro y VETS.
  Cada paso pide junto solo lo que nada más sabe quien opera.
- **Lo demás lo pone la app**, a la vista, con de dónde salió y su botón ✏️ Cambiar: quién (la
  sesión), cuándo (al tocar Guardar), reposo y si cumple (de las fechas), y tanque, combustible y
  ciclo (como las últimas tres pruebas de la misma configuración, solo si coinciden). Si no lo sabe,
  lo pregunta. Abrir o deslizar un paso no escribe nada.
- **✓ Todo conforme** en la revisión de la celda, también en el formulario completo. Marca los puntos
  sin contestar y respeta lo que ya se marcó distinto. Al guardar, la historia de la prueba dice
  quién revisó y qué no estaba conforme.
- **📎 VETS desde Operación.** Llena el dinamómetro, la fecha exacta y deja los gases listos para
  Liberación. Si con la hora de VETS el reposo queda corto, se vuelve a preguntar si cumple.

### Cambió
- El reposo se cuenta desde el preacondicionamiento guardado, para todos los vehículos a la vez. El
  temporizador del equipo arranca solo.
- ✕ muestra el formulario de ese vehículo. Para no volver a ver los pasos en un equipo: «Usar siempre
  el formulario en este equipo». A quien había apagado las tarjetas se le ofrecen los pasos una vez.
- En la revisión de la celda, la respuesta buena de Parámetros de Inercia dice "Conforme" (decía
  "Confirmar"). La hoja F05 no cambia.

### Arreglado
- **Lo capturado podía caer en otro vehículo.** Con A abierto en Operación, ir a Liberación, abrir B
  y regresar dejaba A en pantalla pero guardaba en B. Pasaba igual entre Operación, Liberación y
  Aprobación. Ahora manda siempre la pantalla que se usa.
- El temporizador de reposo, al terminar, escribía sus horas en el vehículo que estuviera abierto.
- Los avisos salían angostos en el teléfono, con el texto en seis renglones.

### Para desarrollo
- `opcards.js`: `OP_STEPS`, `opStepsFrom` (PURA). `cop15.js`: `cascadeUsualValue`, `opProposals`,
  `cascadeCellConforms` (PURAS), `cascadeCellAllOk`, `cascadeClaimScreen`, `cascadeClaimVisible`.
- Pruebas: `opcards.node.js` reescrita; `v3390.e2e.js` sustituye a `v2130.e2e.js`.

## 3.38.2 — Nombres, doble ciego e historia de la prueba (2026-12-22)

### Arreglado
- **Las listas de operador.** Recepción, preacondicionamiento, prueba, Alta y formato simple
  ofrecían cuatro nombres escritos en el código. Ahora traen a los operadores activos de Datos →
  Usuarios, y siempre a quien tiene la sesión abierta.
- **Guardar borraba un nombre.** Si una prueba traía a alguien que no estaba en la lista, el campo
  salía vacío y el siguiente guardado lo borraba. Ahora se muestra y se conserva.
- **El responsable propuesto.** Se propone a quien inició sesión y solo en la etapa que toca.
  Antes ponía al último nombre usado en el equipo, también en etapas que todavía no ocurren.
- **El doble ciego se filtraba.** Con una prueba enviada como falla, quien aprueba podía leer
  "sobre el límite (NOx)" en la ficha y en el historial, y los valores exactos en la auditoría. El
  Excel del Historial y la hoja F05 los traían de cualquier prueba por aprobar. Todo eso queda
  reservado hasta la aprobación; al aprobar se lee completo.
- **La línea de tiempo perdía evidencia.** Al aprobar se quedaban los últimos 30 eventos, y como
  cada "Guardar" agregaba uno, se perdían el alta y el motivo de un re-test. Ahora solo se sueltan
  los avisos de "se guardó". Guardar sin cambiar nada ya no agrega un evento.
- **Publicar en fin de año.** Una prueba automática fallaba en la última semana de diciembre y
  detenía cualquier publicación.

### Para desarrollo
- `operatorNamesFor` (PURA) / `operatorSelectsSync` son LA definición de las listas de operador;
  `data-chips-keep` conserva un valor guardado que ya no está en la lista.
- `vehicleBlindPending(v)`, `vehicleTimelineText(v, t)` y `auditBlindView(e, vehicles)` (PURAS).
- `timelineTrim(list)` y `timelineRoutineDue(...)` (PURAS). `tests/v3382.e2e.js`.

## 3.38.1 — Recuadros del Alta y captura del 🐞 (2026-11-13)

### Arreglado
- **El Alta en el teléfono.** El nivel abierto de la cascada (Motor, Transmisión…) salía
  recortado en óvalo: el encabezado se cortaba ("ʌOTOR") y las opciones de la orilla quedaban
  mochas. Venía de la 3.26.0, que por error dejó 35 recuadros con esquinas de píldora.
- **Otros recuadros con el mismo defecto**: ETW, fila de Target/Dyno, área de firma, falla
  declarada, celdas del calendario, tarjetas y "Lo siguiente" de HOY, aviso de cierre, cámara y
  documentos de importación, controles y panel del mapa, y los botones de actividad del día de
  Mi semana. Vuelven a esquinas de 8 px. Los chips, insignias y buscadores siguen redondos.
- **El 🐞 manda la captura otra vez.** Desde la 3.38.0 el reporte salía solo con texto en el
  teléfono: el capturador no entiende un color de la barra de abajo y fallaba completo.

### Para desarrollo
- `--radius-full` es solo para lo que mide UNA línea (chip, insignia, campo, botón corto).
  Un contenedor que crece con su contenido —sobre todo con `overflow: hidden`— usa `--radius-xl`
  o `--radius-2xl`: con 9999 px se recorta en óvalo en cuanto tiene dos renglones.
- `bugCloneSafeColors(doc)` corre en el `onclone` de html2canvas y traduce a rgba los colores
  que 1.4.1 no lee (`color(…)`, `color-mix(…)`, `oklch`…); sombras y fondos de imagen con esas
  funciones se apagan en la copia. `bugColorUnsupported(v)` es PURA (`tests/bugreport.node.js`).

## 3.38.0 — Movimiento fluido (2026-11-11)

### Nuevo
- **Lo que se toca responde.** Botones, pestañas, fichas, tarjetas de vehículo, opciones del
  checklist y la barra de abajo se comprimen al presionar y rebotan al soltar.
- **La opción activa se desliza.** El fondo que marca la opción elegida se mueve de una a otra en
  vez de saltar:
  - grupos de pestañas de Plan y Datos;
  - secciones de una pestaña (Resumen, Existencias, Reportes, Regulaciones, Sistema);
  - la barra de abajo;
  - Liberador / Aprobador.
- **Barras flotantes.** La barra de abajo y el pie de los pasos (Operación, Liberación,
  Aprobación y las rondas) son cápsulas redondeadas separadas del borde. En pantalla ancha la
  barra de abajo queda centrada en vez de ir de lado a lado.
- **Hojas con resorte.** Las ventanas llegan con un rebote leve. La ficha regresa a su lugar con
  resorte si la sueltas antes de cerrarla, y ☁️ Nube sube desde abajo en el teléfono.
- Con "reducir movimiento" activado en el equipo, nada se comprime, rebota ni se desliza.

### Arreglado
- Los avisos de ayuda de varias líneas salían con forma de óvalo, y en el teléfono dejaban un
  hueco grande entre el texto y los botones.
- En Liberación y Aprobación por pasos, el botón Siguiente no ocupaba el ancho disponible.

### No se hizo, a propósito
- Desenfoque en más superficies, luz que sigue al dedo y transiciones de pantalla completa: son
  caros en un teléfono modesto o ya fallaron antes. No se agregó ningún desenfoque nuevo.
- ☁️ Nube no se cierra arrastrando: en el teléfono ocupa toda la pantalla y tiene su ✕.

### Para desarrollo
- `uiPillSync(barra, selectorActivo)` (app.js) coloca la pastilla `.ui-pill`; `uiPillBox` es PURA.
  El estado activo sigue siendo la clase `active`.
- Token `--ease-spring`. El bloque `[3.38.0] MOVIMIENTO FLUIDO` va al final de `styles.css`.
- La barra de abajo ocupa lo mismo que antes (6 + 56 = 62 px), así que la tira "Siguiente", el 🐞
  y el aviso de reposo no se movieron. No hizo falta la variable `--bottom-nav-h` del plan.
- `tests/v3380.e2e.js` (427×840, movimiento reducido y 1920×1017).

## 3.37.0 — Liberar y aprobar en el teléfono, un paso a la vez (2026-11-10)

### Nuevo
- **Liberación por pasos en el teléfono.** Antes era una sola página de más de cinco pantallas
  de alto. Ahora se recorre así:
  1. Resumen de la prueba
  2. Resultados de emisiones (adjuntar VETS y los gases)
  3. Objetos a retirar
  4. Evidencia documental
  5. Enviar a aprobación
- **Aprobación por pasos**: Resumen, Verificación, y Aprobar o devolver.
- Arriba se ve en qué paso vas. Los pasos con algo pendiente salen en ámbar.
- El último paso dice qué falta antes de enviar o aprobar, y un toque lleva a ese paso.
- **‹** regresa, **Siguiente ▸** avanza y deslizar hace lo mismo. Avanzar nunca captura ni
  confirma nada.
- La **✕** vuelve a la pantalla completa. El botón **📇 Un paso a la vez** regresa al modo por
  pasos. Es la misma preferencia que Operación en tarjetas: si la apagas en un lado, se apaga en
  el otro.

### No cambió
- Las tarjetas, los botones, los candados y la hoja F05 son los de siempre.
- En computadora la pantalla es la misma.
- En Aprobación, la decisión de una falla y la comparación con la familia siguen apareciendo
  solo después de que los valores coinciden.

### Arreglado
- En Operación en tarjetas, un deslizamiento largo cambiaba de tarjeta y además de plataforma.

### Pendiente
- Los gases van todos en un paso, no uno por tarjeta: con la prueba de VETS adjunta llegan
  llenos y se revisan mejor juntos.
- La revisión dirigida va entera dentro del paso de Verificación, no un bloque por paso.

### Para desarrollo
- `js/pasos.js` (`libSteps*`). Los pasos son las tarjetas de Liberación y Aprobación en su
  lugar, marcadas con `data-step` en `index.html`; el resto se esconde con `body.lib-steps`.
- `libStepsFrom` y `libStepsWanted` son PURAS (`tests/pasos.node.js`). El archivo no escribe en
  ningún vehículo ni llama a los candados; la prueba lo vigila.
- Lo pendiente sale de `_libVerifyReleaseValues`, `releaseChecklistRows` y del motivo del botón
  de aprobar.
- `tests/v3370.e2e.js` recorre liberar y aprobar en 427×840 y verifica que 1920×1017 no cambia.

## 3.36.0 — Las pantallas de la nube, en claro (2026-11-10)

### Cambió
- **☁️ Nube del laboratorio** reemplaza a la ventana "Firebase Cloud Sync". Se abre igual, desde el
  indicador de sincronización de la barra de arriba, y responde en orden:
  - **¿Este equipo está al día?** Verde, ámbar o rojo, con una frase y un solo botón cuando hay
    algo que hacer: Reintentar, Conectar este equipo, Revisar qué se sube, Bajar los datos o Subir
    ahora.
  - **¿Qué falta por subir?** Vehículos que los demás aún no ven y cambios de Plan, Consumibles o
    Datos que no se pudieron subir.
  - **Espacio en la nube** de los módulos más llenos, y el **respaldo** diario.
  - **Este equipo**: su nombre y la cuenta del laboratorio.
- **Avanzado** queda plegado y solo lo ve quien administra la sincronización: probar la conexión,
  actividad entre equipos, uso de la hora, qué módulos se sincronizan, recibir cambios al
  momento, juntar datos de otro equipo y forzar subir o bajar todo.
- **Bajar todo y reemplazar**, subir todo y descartar lo pendiente ahora piden el permiso de
  administrar la sincronización. Bajar todo además confirma diciendo qué se pierde.
- Las ventanas de comparar con otro equipo, historial, respaldos, restaurar, actividad, contraseña
  del laboratorio y el aviso de actualización usan el tema claro de la app. Eran las únicas que
  seguían en el tema oscuro retirado en 15.5.
- Palabras del laboratorio: "juntar datos de otro equipo" (antes Smart Merge), "actividad entre
  equipos" (Activity Feed), "respaldo" (Backup), "equipo" (estación).

### Arreglado
- La ventana mostraba instrucciones de configuración viejas, entre ellas unas reglas de base de
  datos abiertas a cualquiera. Ya no aplican y se quitaron.
- El nombre del equipo se podía guardar vacío.

### Para desarrollo
- `fbCloudStatus(src)` (PURA) ordena lo que ya saben `fbSync`, la cola, `fbVehStateOf` y la
  revisión de un equipo atrasado; `_fbCloudSrc()` lo junta. No calcula nada nuevo.
- `#fbModal` es `.fb-overlay` con z 9600 (antes 9999, igual que avisos y confirmaciones, que
  podían quedar detrás).
- Ninguna regla de fusión cambió: solo los `fb*Show*` y su HTML. La comparación módulo por módulo
  (`fbMergeShowDiffUI`) se pasó a tema claro pero no se probó con dos equipos reales en esta ronda.

## 3.35.0 — Tablas que se leen en el teléfono (2026-11-10)

Antes de cambiar nada se midió cada pantalla a ancho de teléfono (427 px) con datos
realistas. Casi todas las tablas ya cabían: las que no, son las de abajo.

### Cambió
- **CoP → Validador → Análisis estadístico**: en el teléfono cada contaminante es una tarjeta
  con sus valores (n, DF, Xtests, VAR, cotas y decisión). Antes era una tabla de 8 columnas que
  medía más del doble de la pantalla. En computadora sigue siendo tabla.
- **Las tablas que se deslizan de lado lo avisan**: el borde hacia donde hay más se desvanece.
  Aplica al Plan Maestro de 52 semanas, al Gantt del CoP y de Proyectos, a la matriz de roles y a
  cualquier otra que no quepa. Antes se cortaban en seco y nada decía que seguían.

### Para desarrollo
- `uiScrollHints(root)` (app.js) marca con `.u-xscroll` los contenedores que ya se desplazan en
  horizontal y traen una tabla; el estado va en `data-more` y lo pinta una máscara en CSS.
  `uiScrollHintState` es PURA. Corre desde `uiEnhance` y `uiEnhanceObserve`.
- `tests/v3350.e2e.js` recorre todas las pestañas de Plan, Consumibles y Datos a 427 px y falla
  si alguna desborda la página.

## 3.34.0 — Menos pestañas en Consumibles y en Datos (2026-11-10)

### Cambió
- **Consumibles: de 12 pestañas a 8, sin fila de grupos.** Quedan Resumen, Cuarto, Captura,
  Existencias, Equipos, Mantenimiento, Reporte y Tipos y zonas.
  - **Resumen** trae adentro Predicción y Gráficas.
  - **Existencias** trae Gases, Combustible y Trazabilidad.
- **Datos: de 17 pestañas a 11**, en dos grupos (Operación y Configuración).
  - **Reportes** trae Ejecutivo, Tiempos e Inteligencia.
  - **Regulaciones** trae Límites y Normas.
  - **Sistema** trae Este equipo, Archivos y Fallas reportadas.
- Al entrar a una de esas pestañas aparece debajo una fila de fichas para elegir la sección.
  Tocar la pestaña otra vez abre la sección que usaste la última vez en este equipo.
- Nada se quitó. El buscador, los enlaces de HOY y los de las alertas siguen llevando a cada
  pantalla, y cada rol sigue viendo solo lo suyo: un Practicante ve Regulaciones → Normas, sin
  Límites.

### Arreglado
- El aviso de alertas críticas de Consumibles citaba un grupo de pestañas que ya no existe.

### Para desarrollo
- `UI_TAB_MERGED` (app.js) es la definición de qué pestañas son secciones de otra. Los ids, los
  renderers y la caché de cada pestaña no cambiaron: solo cambia qué botón se ve en la barra.
- `uiTabMergedSet` y `uiTabMergedTarget` son PURAS. La última sección por anfitriona vive en
  `uiPref('tabSections')`.
- `tests/v3340.e2e.js` recorre cada id viejo en 427×840 y 1920×1017. `tests/v24.e2e.js` traía
  dos conteos viejos (16 pestañas en Datos, cilindro nuevo "En uso") y se corrigieron.

## 3.33.0 — Resumen del año en inglés (2026-11-04)

### Nuevo
- **Plan → 🧮 Resumen del año: botón Idioma (Español / English).** En inglés cambian el título,
  la explicación, los botones de agrupar y de qué pruebas, los indicadores, los encabezados de la
  tabla, la tira de meses (J F M A…), la leyenda y la tarjeta de prioridad con el nombre de cada
  factor. Los números y los nombres de familia son los mismos en los dos idiomas.
- La elección se guarda en este equipo y no se sincroniza: no le cambia la pantalla a nadie más.

### Para desarrollo
- `YS_TXT` (`es` / `en`, mismas claves) y `tpYearText(lang, clave, marcas)` (PURA) son los textos
  de la pantalla; el idioma vive en `uiPref('yearSum').lang`. Los nombres de los factores del score
  en inglés van en `YS_TXT.en.parts`, por la clave `k` de `tpScoreCompute`.
- La explicación al pasar el cursor sobre cada factor (`why`) sigue en español: la arma
  `tpScoreCompute`.

## 3.32.1 — Resumen del año: una familia es una familia (2026-11-04)

### Cambió
- **Plan → 🧮 Resumen del año, agrupado por Familia**: usa la misma familia que la tabla de
  prioridad. Donde el laboratorio junta años modelo (Europa PRE-EURO 7 / EURO 7 y Middle East),
  MY26 y MY27 salen en un solo renglón ("MY26+27"); el CL4MH suma 5DR y WGN en una sola familia
  (la familia del WVTA cubre las dos carrocerías). USA, México y Europa EURO-5 siguen por año
  modelo, igual que en el score.

### Para desarrollo
- La dimensión `fam` del resumen agrupa por `tpScoreFamKey` (`tpYearDimKey`) y se nombra con
  `tpScoreFamLabel` (`_ysFam`). Agrupar por la clave y no por el texto evita que dos familias se
  junten o se separen por cómo se escribe el nombre.
- `_ysTestCfg(t)`: la configuración de una prueba sale del catálogo, luego de su vehículo
  (`_tpCalVehicleCfg`) y solo al final de la clave de familia, que no trae región y por eso no
  junta años modelo.

## 3.32.0 — Calendario: nombres completos e imagen del mes (2026-11-04)

### Nuevo
- **🖼️ Imagen del mes** en Plan → Calendario (junto a 📤 Excel para auditoría): descarga el mes
  como PNG con los nombres completos de las familias, el VIN corto de lo realizado, los totales y
  la leyenda. Se dibuja con los datos del calendario, no es una foto de la pantalla: sale igual en
  cualquier equipo y no depende de internet.

### Cambió
- Los nombres de familia en el calendario ya no se cortan: se parten en renglones. Se ven hasta 6
  pruebas por día antes del "+N" (antes 3).
- Si el mes no tiene nada en sábado ni domingo, esas columnas se angostan y el ancho se va a los
  días hábiles. Con una prueba en fin de semana, vuelven a su tamaño.

### Para desarrollo
- `tpCalendarWeekendUsed(rng, byDay, planned)` (PURA) decide el fin de semana angosto
  (`.tp-cal-grid--slimwe`).
- `tpCalendarImageModel` → `tpCalendarImageLayout(model, measure)` (PURA) → `tpCalendarImageCanvas`
  → `tpCalendarImageExport`. `tpCalWrap(texto, ancho, measure)` (PURA) parte los renglones.
  `TP_CAL_PILLS_MAX` es el tope por día en pantalla.

## 3.31.0 — Elegir otra: el catálogo de Cascade y un buscador (2026-11-04)

### Cambió
- **Armar la semana → Elegir otra (en cascada)** ofrece exactamente las configuraciones del
  catálogo del Alta de Cascade (el horneado + las dadas de alta a mano). El volumen sigue saliendo
  del plan de producción, pero los campos (Modelo, motor, carrocería…) son los de Cascade: si
  producción trae el Modelo vacío, como los híbridos **CL4MH**, ya salen bajo su Modelo.
- Lo que solo existe en el plan de producción no se puede dar de alta en Cascade y no se ofrece;
  la pantalla dice cuántas son.

### Nuevo
- **Buscador** arriba del selector: pocas palabras, en cualquier orden y sin acentos ("cl4mh wgn",
  "hibrido r18", "kappa usa"). "híbrido" encuentra las configuraciones HEV y CL4MH. Se combina con
  lo elegido en la cascada; "Empezar de nuevo" limpia los dos.

### Para desarrollo
- `tpPickerSource()` (memoizada) es LA fuente del selector: `allConfigurations` vía
  `tpCfgFromCatalogRow`, con la fila de `planData` encimada por `desc` y la identidad del catálogo.
  Devuelve `{list, planOnly}`.
- `tpPickerHay(c)` es el texto donde se busca; `tpPickSearch` repinta con 120 ms de espera. El
  campo vive FUERA de `#tp-armar-picker` para no perder el foco al repintar.

## 3.30.0 — El rin no separa pruebas (2026-11-03)

Decisión del laboratorio: en todas las familias, los distintos rines van juntos; no se prueban
por separado.

### Cambió
- **El REQ de las configuraciones que solo cambian de llanta se cuenta junto.** Sale del volumen
  de todas (las pausadas no suman) y una prueba con cualquiera de esos rines cuenta para todas.
  El pendiente lo lleva la de más volumen; las demás piden 0 y lo dicen ("el REQ lo lleva otra
  llanta"). La evidencia de cada prueba sigue en su configuración real. **La cobertura del Plan
  cambia**: hay menos configuraciones vigentes y una prueba de un rin ya no deja pendientes a los
  otros.
- **Armar la semana → Elegir otra (en cascada)** ya no pregunta la llanta: sale un renglón por
  configuración con sus rines ("rines R16, R17, R18") y "faltan" suma los de todas. Cuando
  quedan renglones con el mismo nombre se dice qué los distingue (manejo LHD/RHD, paquete
  ambiental…). Antes se veían iguales sin decir cuál era cuál.
- Los chips de una prueba dicen **todos los rines** de su configuración. Dos pruebas fijadas que
  solo cambiaban de llanta ahora se ven iguales, porque lo son; la vista previa avisa cuántas
  configuraciones van más de una vez en la semana.
- El generador ya no propone por su cuenta dos llantas de la misma configuración en una semana.
- Liberar con otro rin que el planeado acredita la fila como **la misma configuración** (antes
  quedaba como sustitución "Rin/Llanta: 205/55 R16 → 225/45 R17").
- CoP corporativo: el pendiente de una familia ya no se reparte entre llantas.

### Para desarrollo
- `tpTireGroupKey(cfg)` (PURA) = la configuración sin rin (`TP_TIRE_FREE_FIELDS`).
- `tpTireGroupsCompute(configs, counts, ruleFor)` (PURA) es LA definición de los grupos y su
  REQ; `tpTireGroupFor(cfg, list)` el de una configuración. Lo usan `_tpAnalyze`,
  `tpBuildFamilies`, `_tpMakeItem` y la sugerencia del Alta. Filas del análisis:
  `reqTested`/`reqVerified` (probadas del grupo), `tireGroup`, `tireOf` (no es la `rep`).
  `testedN` sigue siendo la evidencia de la configuración.
- `tpConfigFit` ignora `tire`; entre exactas gana el mismo `desc` (`sameDesc`).
- `tpPickerRows` / `tpPickerVaryFields` (PURAS); `tire` salió de `TP_PICK_LEVELS`.
- `_tpTireCollapseSplit` junta las llantas antes de `copYearPlanSplit`.

## 3.29.2 — "Cómo queda el orden" por familia (2026-11-03)

### Arreglado
- **Plan → Reglas → Tabla de prioridad → Cómo queda el orden** salía configuración por
  configuración: MY26 y MY27 de una familia europea PRE-EURO 7 aparecían como renglones
  separados con el mismo score, aunque el score ya los cuenta como una sola familia. Ahora hay
  **un renglón por familia** ("MY26+27"), con cuántas configuraciones junta. Lo mismo para
  Middle East. Las familias de USA y México siguen por año modelo.
- El nombre de la familia es el mismo en el tablero de familias, en esta lista y en el Resumen
  del año.

### Para desarrollo
- `tpScoreFamLabel(cfg)` es el nombre de una familia del score; la vista previa agrupa por
  `tpScoreFamKey` y la representa su configuración de mayor score.

## 3.29.1 — Buscar familias en cualquier orden (2026-11-03)

### Arreglado
- **Plan → Reglas → Tabla de prioridad**: el buscador de familias buscaba la frase exacta, así que
  "cl4 wgn" no encontraba "CL4 1.0 KAPPA PE … WGN". Ahora busca **por palabras, en cualquier orden**
  y sin importar acentos ni mayúsculas.
- La misma regla en el buscador del **Dashboard del Plan** (que ahora también busca por el nombre
  de la familia, no solo por el código de la configuración) y en el filtro de **Agregar prueba**.

### Para desarrollo
- `tpSearchMatch(texto, búsqueda)` (PURA): todas las palabras, en cualquier orden, con `_uiFold`.

## 3.29.0 — Plan al 31 dic en el estatus CoP y Resumen del año con la prioridad proyectada (2026-11-03)

### Nuevo
- **Estatus CoP → "Plan al 31 dic"**, después de "Ensayos por semana":
  - una frase: "Con lo agendado se llega a **X de Y** ensayos al 31 dic; con las propuestas sin
    aceptar, a Z. **Faltan N por agendar**";
  - una barra del año con cinco tramos y sus cuadros: **registradas · en curso · agendadas ·
    en propuesta · sin agendar**;
  - una gráfica por semana hasta el 31 dic: CoP agendadas, CoP en propuesta, correlación y otras,
    con "sin plan", "propuesta" o "sin celda" debajo de cada semana;
  - **correlación**: agendadas, en propuesta y hechas en el año (ocupan la celda, no cuentan para
    el CoP);
  - por familia que todavía no cubre su REQ: con qué se cubre, cuántas faltan por agendar y el día
    en que se completaría con lo agendado ("no alcanza" si no).
- Sale en la pantalla, al imprimir, al copiar para correo y en el envío del viernes, en inglés y
  en español. El Panorama lo dice en una línea.
- **Plan → 🧮 Resumen del año** (grupo Cobertura):
  - cuántas pruebas se han hecho en el año, **de mayor a menor**, agrupadas por **familia, modelo,
    región, carrocería, regulación, motor o transmisión**; cada renglón con su barra, una tira de
    enero a diciembre (más oscuro = más pruebas ese mes), lo agendado hasta el 31 dic y la
    proyección;
  - se elige qué pruebas cuentan: las que acreditan el REQ, solo CoP o todas; y si las propuestas
    sin aceptar cuentan;
  - **Prioridad: hoy y al 31 dic**: el score de la tabla de prioridad de cada familia hoy y el que
    tendría el 31 dic si se hacen las pruebas agendadas (bajan sus pendientes; suben los días sin
    probar de lo que no se agenda), con el desglose de puntos, ▲/▼ lugares y qué familias salen
    del top 15. Es el mismo cálculo del armador: la tabla no se toca.

### Cambió
- "En curso" para el CoP del año tiene una sola definición, la misma en el Plan y en el reporte.

### Arreglado
- El desglose de puntos de un análisis hecho sobre otra lista (una proyección) se calculaba contra
  la lista real: el total y el "por qué" no coincidían.

### Para desarrollo
- `tpPlanRowsUntil(desde, hasta)` es LA definición de lo que dice el plan entre dos fechas (plan
  vigente de cada semana, fila por fila con su estado). La usan el plan al 31 dic y la proyección.
- `tpProjectedAnalysis({asOf, proposals})`: `_tpAnalyze` sobre la lista de probadas + las agendadas
  simuladas, evaluado el `asOf` (`ctx.asOf` en `tpScoreFacts`). No escribe nada.
- `js/resumen.js`: `tpYearSummaryModel` y `tpYearScoreCompare` (PURAS), `tpRenderYearSummary`.
- `copRepOutlookCompute(m, input)` (PURA) es LA definición del plan al 31 dic; `_copRepOutlookInput(m)`
  lee los planes semanales (plan vigente de cada semana por `tpWeekPlanFor`) y los vehículos.
  Vive en `model.outlook`, diferido como `model.cell`.
- `copYearInFlight(vehs, year)` es LA definición de "en curso" para el CoP del año; la usan
  `tpCopReqBase` y el reporte.
- `_crStack(parts, total, opts)`: barra apilada que Outlook pinta (celdas con ancho en % o en px).

## 3.28.0 — Armar la semana: primero cómo va a ser, después qué probar (2026-11-03)

### Nuevo
- **Mi semana → 🎛️ Armar la semana**, arriba de todo, en tres pasos:
  - **① La semana**, día por día: laborable o 🏖️ **asueto**, cuántas **pruebas de emisiones**
    (0–4), cuántas de **correlación** (0–2) y qué más hay en la celda (🔬 quality checks,
    🛠️ mantenimiento/calibración, 🗂️ proyecto, 🎓 capacitación, 📝 otra) con una nota. Arriba
    se dice el total ("4 pruebas en la semana: 3 de emisiones + 1 de correlación · 1 día de
    asueto"). 📋 Copiar la semana anterior, ＋ Sábado y ↺ Restablecer.
  - **② Qué probar**: fichas de **🌍 Mercados** (varias regiones a la vez; dice cuántas
    configuraciones con pendientes quedan fuera), **⭐ Recomendadas** por la tabla de prioridad
    y **🔎 Elegir otra (en cascada)**: modelo → año modelo → motor → transmisión → … en el orden
    del Alta; un nivel con una sola opción se toma solo.
  - **③ Generar**: reparte las pruebas en los días definidos, en orden de prioridad.
- **Prueba de correlación** como lugar de la semana: ocupa la celda pero **no cuenta para el REQ
  ni para el CoP**. Se elige el vehículo Master de la flota; ▶ Iniciar abre el Alta con su VIN y
  el propósito Correlación, y al liberarla llena la fila de correlación de su día (antes se
  agregaba como "no planeada").

### Cambió
- Un día solo prueba si su día de preacondicionar se trabaja. El lunes no prueba (sería
  preacondicionar el domingo) y el día después de un asueto tampoco; la pantalla lo dice.
- El asueto y las actividades del día explican solos los **bloques de la celda** ("Día festivo",
  "Quality checks"…), sin que el signatario lo escriba.
- El tablero de la semana muestra el asueto y las actividades de cada día.
- Los días y la capacidad de cada semana **se comparten entre equipos** (antes solo se conservaban
  al sembrar: el asueto marcado en un equipo no llegaba al otro).

### Arreglado
- El tour del Plan apuntaba a un campo que ya no existía ("Cuántas pruebas") y se saltaba.

### Para desarrollo
- `tpWeekSetupModel(setup, {soakHours, perSlot})` (PURA) es LA semana por día; `tpWeekSetupFor` /
  `tpWeekSetupModelFor(lunes)` la leen de `tpState.weekAvailability[lunes].setup` o la derivan
  (`tpWeekSetupDefault`). Escritores: `tpWeekSetupSet`, `tpWeekSetupSetMaster`,
  `tpWeekSetupReset`, `tpWeekSetupCopyPrev` (sellan `updatedAt`/`by` con `_tpWeekAvTouch`).
- `weekAvailability` se une por semana con `tpWeekAvUnion` / `tpWeekAvNewTo` en los cinco puntos
  del sync.
- `tpPlannerOpts` toma la capacidad de la semana (`capacityExact`: 0 es 0, no "el máximo").
- `tpAssignWeekDays(items, model)` reparte; `tpWeekCorrRows(model, master)` arma las filas de
  correlación (`activity: 'correlacion'`, `required: 0`); `tpItemIsActivity(item)`.
- `tpPickerModel(configs, picks, levels)` (PURA) es la ramificación del selector.
- `plannerCfg.markets` (lista de regiones) se cumple en `tpPassesWeekFilter`, aparte de `filtersOn`.
- Se retiraron `tpSetWorkDay` y `tpAddManualPick`.

## 3.27.0 — Prioridad: MY26 y MY27 cuentan como una familia en Europa y Middle East (2026-10-30)

### Cambió
- **Tabla de prioridad**: en Europa PRE-EURO 7 / EURO 7 y en todo Middle East, el año modelo ya
  no separa familias para el score. MY26 y MY27 de una familia comparten el nivel de **Familia**,
  los **días sin probar** (una prueba del MY26 cuenta para el MY27), las **probadas en el año**,
  los **pendientes** (los de la familia entera), el **volumen** y los bonos de **configuración
  nueva** (solo si la familia entera no ha producido) y **postergada**. Antes el MY27 sacaba +2
  por "nueva" y el MY26 +1 por "postergada", y la misma familia salía con dos puntajes.
- La **Actividad** sigue siendo del año modelo: el OBD-II es del año modelo nuevo.
- En 🎯 Tabla de prioridad esas familias son una sola ficha ("MY26+27"); en Plan → Familias su
  nivel es el mismo para todos sus años modelo. Un nivel guardado antes por año modelo se sigue
  leyendo hasta que se guarde el de la familia unida.
- El resto (USA, México, Europa EURO-5…) sigue por año modelo.

### Para desarrollo
- `TP_SCORE_MY_MERGE` + `tpScoreMergesMy(cfg)` (PURA) dicen dónde se juntan los años modelo;
  `tpScoreFamKey(cfg)` es la familia del score (segmento `MY*`, carrocería compartida del WVTA
  unida). `tpFamilyKeyForCfg` no cambia.
- `_tpAnalyze` calcula el score en una segunda pasada: `row.scoreCtx = {deficit, hasReq,
  famDeficit, famHasReq}`; todo desglose del score de una fila del análisis usa `a.scoreCtx`.

Tabla de prioridad por puntos, y CL4MH es una sola familia en el CoP (2026-10-30)

### Nuevo
- **🎯 Tabla de prioridad** (Plan → Reglas). El orden en que el armador propone pruebas ya no sale
  de cinco porcentajes que suman 100: cada configuración **suma puntos** y cada fila dice de dónde
  salió cada uno.
  - **Regulación** (0–10, la norma con que se juzga: México = NOM-042). De fábrica: PRE-EURO 7 y
    EURO 7 10, SULEV 30 9, NOM-042 8, EURO-6C 7, EURO-5 6, BRAZIL L8 5, EURO-4 4, EURO-3 3,
    EURO-2 2, eléctricos 0.
  - **Actividad** (0–10). OBD-II solo cuando el año modelo es nuevo (el más reciente del modelo en
    el plan) y todavía no tiene una prueba de OBD-II registrada; si no, la actividad de siempre de
    la configuración (CoP, EO…).
  - **Familia** (0–10, todas empiezan en 5).
  - **Ensayos pendientes** (3 por ensayo, tope 9) en familias con REQ; **probadas en el año** en
    las que no tienen REQ.
  - **Días sin probar la familia** (31/61/91 días → 2/4/6; nunca probada → 6) y **volumen**.
  - **Bonos**: configuración nueva +2, auditoría +3 (alcance CoP y Middle East), fecha límite a
    menos de 30 días +3, postergada +1 por semana (tope 5).
- Regulación, actividad y familia se acomodan **arrastrando** cada ficha a su nivel (o tocándola y
  tocando el nivel, para el teléfono y el teclado). **Se permiten empates.** Todo número es
  editable. Abajo, **"Cómo queda el orden"** muestra las 15 primeras con cuántos lugares sube o baja
  cada una, **antes de guardar**. Guardar pide permiso del plan, se ve en todos los equipos y queda
  en el historial de cambios con antes y después.

### Cambió
- Se retiraron la **ponderación por porcentajes**, el **peso por región**, el **empuje por
  antigüedad** y los chips de **"Enfoque de la semana"** del armador: todo eso es ahora la tabla.
- Plan → Familias: "Criticidad" (normal / alta / crítico) pasa a ser **el nivel de la familia en
  la tabla** (0–10). Mientras nadie guarde la tabla, una familia crítica vale 10 y una alta 8, para
  que el orden no salte al actualizar.
- Las plantillas de reglas guardan y cargan también la tabla de prioridad.

### Arreglado
- **El estatus CoP del año partía la CL4MH en tres familias**: "1.6 T-GDI 6DCT · 5 puertas",
  "1.6 T-GDI 6DCT · Wagon" y "CL4MH 1.6 T-GDI 6DCT · Híbrido". Son la misma: el WVTA tiene una
  sola familia de interpolación para la 5 puertas y la Wagon. Ahora sale una sola familia
  (grupo Híbrido), con la producción de las dos carrocerías sumada y un solo REQ. El Plan, que
  pide el REQ de corporativo para estas familias, la sigue igual.
- **Configuraciones del plan de producción sin Modelo.** El CSV trae las CL4MH con la columna
  Modelo vacía, y por eso salían como "(sin modelo)" y no empataban con los vehículos del Alta.
  La app toma el Modelo del catálogo: la misma configuración, el primer segmento del código, o el
  único modelo del catálogo con ese motor, transmisión, norma, región, carrocería y paquetes. Si
  hay dos posibles no adivina y la fila se queda como venía.

- **"Requiere atención" ya no avisa de pocas unidades por producir** ("Only ~0 units left to
  build: reserve a unit now"). Con el plan de producción incompleto decía "~0 unidades" en
  familias que sí se producen, y era el renglón que más ruido hacía. Las familias se ordenan por
  no concordante → muestreo abierto → ensayos pendientes → cerca del siguiente lote.

### No cambia
- La CL4 (gasolina y 48V) sigue separando 5 puertas y Wagon.
- La clave por año modelo, la carta SPC y los juicios guardados siguen por carrocería.

### Para desarrollo
- **`tpScoreCompute(facts, table)` (PURA) es LA definición del score**; `tpScoreFacts(cfg, n, ctx)`
  arma los hechos y `tpPriorityScore` = `tpScoreBreakdown(...).total`. `tpScoreTable()` es la forma
  de leer la tabla (`tpState.scoreTable`), con `tpScoreTableUnion`/`NewTo` en los cinco puntos del
  sync. `tpActivityFor` decide la actividad (OBD-II del año modelo nuevo).
- Se retiraron `tpState.weights` como fuente del orden (el campo queda, sin efecto),
  `tpWeightsRebalance`, `tpSetWeightBalanced`, `TP_FOCUS`/`tpSetFocus`, `tpRegionPriorityValue` y
  `tpAgingBoost`.
- `COP_WVTA_SHARED_BODY` (cop_validator.js) lista los modelos cuya familia del WVTA cubre todas
  sus carrocerías; `copYearKeyOf` deja vacía la carrocería de esos modelos. Solo la familia del
  año calendario cambia (va encima de la clave de siempre, v19.1).
- `copYearProduction` y `copYearReportCompute` toman modelo y carrocería de la CLAVE del año.
- `tpInferModel(cfg, catalog)` (PURA) y `tpRepairPlanModels()` (testplan.js) rellenan `mod` vacío
  en `planData` (`modInferred: true`) al importar, al arrancar tras `parseCSV()` y tras cada pull.
- `copRepCritical` ya no tiene el criterio `scarce`; se retiraron `COP_REP_SCARCE_UNITS`,
  `_copRepAhead`, `_copRepLastProdMonth` y los campos `ahead` / `lastProdMonth` de cada fila.
- Una exclusión o producción real capturada antes con la clave vieja (sin modelo, o con la
  carrocería) ya no aplica a la familia unida.

## 3.25.0 — Una prueba que falla se registra, la celda tiene su carta y al aprobar se compara contra la familia (2026-10-28)

Tres cosas que el laboratorio eligió de la lista de propuestas. Las tres atacan el mismo problema:
que lo que el CoP juzga sea todo lo que se midió, y que un error se vea antes de que entre.

### Nuevo
- **Una prueba que falla se envía y se decide.** Antes, con un gas sobre el límite, el botón de
  Liberación se bloqueaba y la única salida era "Repetir la prueba". La medición que falló no
  quedaba en ningún lado: el muestreo del CoP solo veía ensayos que pasaban, y ante un auditor no
  había forma de mostrar las fallas. Ahora:
  - **Liberación:** aparece "✗ Resultado sobre el límite". Se marca "Releí el reporte del banco",
    se escribe qué se observó y el botón dice "Enviar a aprobación como FALLA".
  - **Aprobación:** el doble ciego sigue igual. Cuando los valores coinciden, quien aprueba decide:
    - **falla válida:** la prueba se hizo bien. Cuenta para CoP como cualquier ensayo y puede llevar
      a su familia a NO CONCORDANTE;
    - **prueba inválida:** algo de la prueba hizo que el resultado no represente al vehículo. Se elige
      la causa (equipo, procedimiento, muestreo, vehículo, otro) y no cuenta para CoP ni para el REQ.
  - Las dos quedan en la línea de tiempo, en la auditoría y en el Historial (✗ Falla / ⊘ No cuenta
    para CoP). Para repetir, se da de alta otra vez el mismo VIN; la prueba que falló nunca se borra.
- **📊 Comparado con su familia** (Aprobación). Cada gas va junto a lo normal de su familia: la media
  ± 3σ de los ensayos aprobados, la misma carta de control del CoP. Lo que está a más de 3σ sale
  "atípico", para revisar unidad (g/mi contra g/km), bolsa o un cero de más. **No bloquea**: si el
  valor es real se aprueba, y queda anotado en el registro y en la auditoría.
- **🎯 La carta de la celda (vehículos Master).** En la prueba de correlación de un Master (Operación,
  formato simple) aparece "🎯 Gases del vehículo Master". CoP → Control SPC tiene ahora dos opciones:
  **📈 Producto (familias)** y **🎯 Celda (vehículos Master)**. Como el Master es el mismo vehículo
  probado una y otra vez, si sus resultados se mueven lo que cambió es la celda (analizador,
  dinamómetro, procedimiento), no el producto. En la celda el CO₂ también alarma.
- **Alertas:** posible deriva de la celda (un Master fuera de control) y falla válida en los últimos
  30 días. En el mapa, el Master trae "📈 Carta de la celda".

### Cambió
- **🔄 Repetir la prueba** pide el motivo. Si hay un gas sobre el límite, avisa que eso se envía
  como FALLA. Lo que estaba tecleado queda en la línea de tiempo.

### Arreglado
- Las tablas de gases de Liberación y de Aprobación compartían los ids de sus filas. Con las dos en
  pantalla, el estado de un gas del aprobador podía pintarse en la tabla de Liberación. Ahora cada
  tabla busca dentro de sí misma.

### Para desarrollo
- `vehicle.testData.failure` es EL registro de una falla: `{verdict:'valida'|'invalida', cause,
  causeLabel, note, gases, by, byId, at, releaser}`. `failureRecord` lo arma y es PURA (sin claves
  undefined).
  - `libFailDeclWhy` (liberador) y `aprFailDecisionWhy` (aprobador) son PURAS y son el candado:
    `submitToApproval` y `approveAndArchive` las vuelven a correr en la capa de datos.
  - Una prueba inválida no cuenta porque `copTestUsable` la excluye. Con eso salen solas del
    validador, el SPC, el Panorama, el estatus del año y el REQ del plan.
- `gasResults.liberador.failDeclared`/`failing` registran lo que envió el liberador. El doble ciego
  no cambia: la decisión se muestra solo después de que los valores coinciden.
- `copFamilyCheck(history, values, gases)` es PURA (σ = MR̄/1.128, la de la carta I-MR) y lo
  congelado va en `gasResults.aprobador.familyCheck`.
- `copMasterFamilies` y `copMasterScanAlarms` agrupan por VIN de `db.siteMasters` las pruebas aprobadas
  que sirven. Los gases del formato simple viven en `testData.simple.master`, NUNCA en `gasResults`.
  `copState.spc.source` (`familia` | `master`) es estado por equipo.
- `CASCADE_VERSION` 4.12.0. Pruebas: `tests/falla.node.js` (33) y `tests/v3250.e2e.js`.

## 3.24.1 — La firma funciona sin internet (2026-10-28)

### Arreglado
- **El recuadro de firma ya no depende de internet.** Antes se descargaba de un servidor externo
  (cdnjs) cada vez que se abría la app. Si la red del laboratorio lo bloqueaba, o el equipo abría
  sin conexión, el recuadro no pintaba, y sin firma no se puede liberar ni aprobar. Ahora el
  recuadro viene dentro de la app.
- **El trazo cae donde está el dedo.** Antes el recuadro se estiraba un poco y la línea podía
  quedar corrida. Además se ve nítido en pantallas de teléfono y tableta.

### Cambió
- **El recuadro guía**: punteado con "✍️ Firma aquí" mientras falta firmar, borde sólido cuando
  ya hay firma, y en rojo si se toca "Firmar y Continuar" sin haber firmado.

### Para desarrollo
- `SigPad` (js/signatures.js) reemplaza a `signature_pad` 1.5.3. Mantiene la interfaz que usaba
  el código (`isEmpty`, `clear`, `toDataURL`) y suma `off()`. Los trazos van en coordenadas
  lógicas; la imagen guardada es de tamaño lógico (≤ 560×180), no × devicePixelRatio.
  `sigStrokeAdd` / `sigStrokeWidth` son PURAS.
- Se quitaron el `<script>` del CDN (index.html, build.sh), su preconexión y su precarga en
  `sw.js`. `tests/v3241.e2e.js` firma con mouse y con el dedo con todos los CDN bloqueados.

## 3.24.0 — Bloques de la celda y la fecha de prueba en el CoP (2026-10-28)

La gerencia pidió ver bien la calendarización de la semana siguiente. Además, el laboratorio
quería que cada lugar de prueba de la semana quede explicado: si un día no se probó, se registra
por qué. Esta versión cubre las dos cosas.

### Nuevo
- **🧱 Bloques de la semana** (Plan → Mi semana). La capacidad instalada de la celda, lugar por
  lugar: los pares preacondicionar → probar de lunes a viernes por los vehículos de cada par. Con
  2 por par son 8 bloques: dos pruebas de martes a viernes. Cada bloque muestra una de tres cosas:
  - la prueba que se corrió ese día, por su **fecha de prueba**, como el calendario;
  - lo planeado, si el día no ha llegado;
  - el motivo, si quedó vacío.

  Una semana sin plan también tiene bloques.
- **El motivo de un bloque vacío lo pone un signatario.** Se elige de una lista cerrada, con una
  nota opcional:
  - Quality check / verificación interna;
  - Mantenimiento o calibración;
  - Proyecto;
  - Sin vehículo disponible;
  - Celda fuera de servicio;
  - Prueba inválida o repetida;
  - Sin personal / capacitación;
  - Día festivo.

  Se puede aplicar a todos los bloques vacíos del mismo día. Queda en el historial de cambios con
  antes y después, y lo ven todos los equipos.
- **Lo que la plataforma ya sabe se pone solo**, marcado "automático", y el signatario lo puede
  cambiar:
  - un día no laborable (Plan → Disponibilidad): también pierde la prueba del día siguiente,
    porque no se preacondicionó;
  - una semana sin celda;
  - un mantenimiento o una calibración registrados ese día en un equipo que detiene pruebas.
- **HOY** le avisa al signatario los bloques sin explicar de esta semana y de la anterior.
- **📤 Excel de la semana** (en la misma tarjeta). Sirve para mandar la semana que viene o para
  cerrar la que pasó. Trae:
  - la cuadrícula del laboratorio: por día, el preacondicionamiento y la prueba de cada bloque;
  - el resumen del uso de la celda;
  - la bitácora de bloques en su propia hoja.
- **El libro de auditoría** pone los motivos en su calendario, como actividades de la lista
  desplegable, y suma la hoja **Cell use**: el uso de la celda semana por semana y la bitácora
  completa. Las fórmulas se recalculan igual en Excel y LibreOffice.
- **El estatus CoP del viernes** trae la sección *Uso de la celda*: los bloques de esta semana y
  el plan de la siguiente (aceptado o propuesta), bloque por bloque, sin VIN.

### Nuevo en el CoP
- **Fecha de prueba en el Validador.** Cada VIN de la tabla trae el día en que se probó:
  - con 🔒 si el VIN es del laboratorio (no se teclea; si está mal, se corrige en Historial →
    📝 Completar);
  - con ≈ si esa prueba no traía fecha (se muestra el día en que se capturaron los resultados);
  - en amarillo, para teclearla, si el VIN es manual.

  **↕ Por fecha de prueba** ordena la tabla de la prueba más vieja a la más reciente. La tabla de
  CO₂ también trae la fecha, y el juicio guardado congela la fecha de cada VIN.
- **Colores que dicen qué hacer** en la tabla, con su leyenda arriba:
  - azul = viene del laboratorio (prueba aprobada);
  - amarillo punteado = vacío, teclea aquí;
  - blanco = tecleado a mano.

  Cada campo trae un ejemplo y dice su unidad.

### Arreglado
- **La fecha que usaba el CoP era la de aprobación, no la de prueba.** Una prueba del martes
  aprobada el jueves salía el jueves en:
  - la mesa;
  - la carta de control (I-MR);
  - el orden de la secuencia de CO₂;
  - el PDF del expediente.

  Ahora todos usan la fecha de prueba, la misma del calendario.
- "Limpiar valores" ya no borra la fecha tecleada de un VIN manual.
- La ayuda de "Alcance del CoP" seguía diciendo EURO-5 / EURO-6E en Europa y Medio Oriente; ahora
  se arma del alcance vigente.

### Para desarrollo
- `js/bloques.js` (carga después de testplan.js). `tpBlocksCompute(src)` (PURA) es LA definición
  de los bloques de una semana; `tpBlocksForWeek(weekDate)` le pasa los datos de la plataforma.
- `tpBlockLayout(soak, perSlot)` = la capacidad instalada (lunes a viernes, reposo default).
- Lo único que se guarda es `tpState.blockNotes` (`{blockId: {reason, note, by, at}}`). Se une con
  `tpBlockNotesUnion`/`NewTo` en los mismos puntos del sync que `reqFamilies`. Quitar un motivo deja
  `reason: null`.
- `tpBlockExplain` pide `test.approve` en la capa de datos y audita con antes y después.
- `tpWeekXlsxSpec` (PURA) arma el Excel de la semana. La hoja `Cell use` del libro sale de
  `_tpAuditCellUseSheet`. `TP_AUDIT_ACTIVITIES` suma los motivos nuevos.
- El reporte CoP lee `model.cell` (`_copRepCell`, sin VIN). Lo pinta `_crBlocksTable`, con tablas
  para Outlook.
- Pruebas: `tests/bloques.node.js`, con recálculo en LibreOffice, y `tests/v3240.e2e.js`.
- CoP: `_copSpcDate` usa `testDatetime` (o el del formato simple) antes que el día de captura.
  `copTestDate(v)` da la fecha de prueba con `approx`, y `copMesaRowDate(row, key)` la de una fila.
  Las filas manuales guardan `row.testDate`. Las clases `cop-in--lab|todo|manual` llevan prefijo
  `input.`, porque la regla global `input:valid` pinta de verde y les ganaba.

## 3.23.0 — El estatus CoP, listo para la gerencia (2026-10-27)

Atiende lo que pidió la gerencia tras el primer estatus enviado (semana 43): cuántos ensayos se
hacen por semana y cuál es la siguiente familia más crítica. También rehace el formato del reporte.

### Nuevo
- **Ritmo.** Los ensayos CoP que cuentan, semana por semana (las últimas 8), contra los que hacen
  falta por semana para cerrar el 31 de diciembre. Las semanas sin celda se toman de Plan →
  Disponibilidad y se dicen con su nota. El reporte dice en qué fecha se terminaría al ritmo de las
  últimas 4 semanas, o que no alcanza.
- **Requiere atención.** Las 5 familias más críticas, con el motivo y lo que hay que hacer:
  - quedan pocas unidades por producir, o ninguna en diciembre: *aparta una unidad ya*;
  - el resultado es no concordante;
  - el REQ está cubierto pero el muestreo sigue abierto;
  - todavía faltan ensayos;
  - la familia está a menos de 1,000 unidades del siguiente lote.

  La más crítica también aparece en la tarjeta del Panorama.
- **Puntos clave** automáticos: los ensayos de la semana, las familias que quedan cumplidas, los
  cambios de REQ contra el corte anterior, los no concordantes y las semanas sin celda que vienen.
- **📝 Nota de la semana.** Lo que no sale de los datos se escribe una vez y va en la pantalla, el
  correo y el texto que se copia. Pide el permiso de administrar el plan y queda auditada.
- **English / Español.** El mismo reporte en los dos idiomas. En pantalla, cada equipo elige el
  suyo (abre en inglés). El correo del viernes sale en inglés salvo que se elija español en Datos →
  Sistema → Avisos.

### Cambió
- El reporte se reordenó para leerse en 10 segundos: la frase del avance, cuatro indicadores
  (avance, ensayos, ritmo, familias cumplidas), lo crítico, el ritmo, los puntos clave, la nota y al
  final el estatus por familia con las columnas Producción (a la fecha y del año), REQ, Hechas,
  Avance y Estatus.
- Las familias se nombran como las dice la gerencia (CL4 1.6 T-GDI LP 7DCT, BL7m 1.6 6AT); la
  carrocería es el grupo de la tabla.
- Se arma con tablas y colores en línea: Outlook de escritorio no entiende gradientes, `position`
  ni `flex`, y el reporte anterior se le desacomodaba. En el teléfono, los indicadores van de dos en
  dos y cada familia es una tarjeta.
- "Ensayos" y el avance cuentan lo cubierto (hasta el REQ de cada familia). Los ensayos de más se
  dicen aparte.

### Para desarrollo
- `copRepPace(m)`, `copRepCritical(m)`, `copRepHighlights(m)` y `copRepShortName(f)` son PURAS y
  `copYearReportCompute` las deja en `m.pace`, `m.critical` y `m.highlights`. Cada fila trae
  `name`, `testDates`, `ahead` (lo planeado del mes del corte a diciembre), `lastProdMonth` y
  `prevStatus`.
- `copYearReportHTML(m, {lang})`, `copRepPlainText(m, lang)` y `copRepSubject(m, lang)`: los textos
  viven en `COP_REP_TXT.es/en`. Default `'es'`; la pantalla usa `uiPref('copRepLang')` (`'en'`) y
  el correo usa `settings/digest.copLang` (`digestSettingsNormalize`, `'en'`).
- `copState.yearNotes = {lunes: {text, at, by}}`. Se une con `copRepNotesUnion` (PURA, simétrica,
  tope `COP_REP_CUTS_KEEP`) y está en `copPersist`/`copLoad`. La escribe `copRepNoteEdit`.
- `_copRepWeekOff(year)` lee `tpState.weekAvailability` (`available === false`).

## 3.22.0 — El CoP cuenta lo que corporativo cuenta (2026-10-27)

Sale del primer estatus semanal enviado a la gerencia (semana 43). Ese correo tenía tres problemas:
contaba pruebas que no eran CoP, metía familias que corporativo no pide y su columna de producción
no era la del año.

### Cambió
- **Solo cuentan las pruebas registradas como conformidad de la producción** (CoP · Emisiones).
  EO, nuevo desarrollo, correlación e investigación ya no cuentan aunque sean de una familia del
  alcance. Eso aplica a la mesa del Validador, al veredicto, al estatus semanal, al REQ de
  corporativo en el Plan y a lo que está en curso o declarado. El SPC sigue viendo todo lo
  aprobado, porque es control de proceso.
- **Alcance del CoP**: PRE-EURO 7 y EURO 7 (por lotes) y, en Medio Oriente, solo el **BL7m
  EURO-5** (1 por familia). General EURO-6C y las CL4 de Medio Oriente salen del alcance.
- **Producción del año = `count_hist` del plan importado + lo planeado de los meses que siguen.**
  El laboratorio confirmó que `count_hist` es lo producido de enero a la fecha del CSV. Antes la
  plataforma lo ignoraba: daba enero a septiembre como "sin dato" y pedía capturarlos a mano. Lo
  que un CSV viejo dejó en esos meses era pronóstico y ya no se suma. El reporte dice de qué fecha
  es el acumulado.
- Una prueba iniciada desde el plan con una configuración fuera del CoP (Europa EURO-5), o de una
  familia sacada del reporte (unidades piloto, híbridos nuevos), nace como **EO** y no como CoP.
  Por ese default se registraron como CoP pruebas que no lo eran.

### Nuevo
- **🔎 Ensayos del año** en el estatus de la semana: todas las pruebas de familias del alcance,
  con cuáles cuentan y por qué no las demás. Cada una trae su ✏️ para corregirla.
- **✏️ Corregir alta corrige el propósito**, dentro del mismo formato de prueba, con firma si ya
  está archivada. La evidencia del plan y la mesa del Validador se ajustan solas.
- La barra del estatus lista los ensayos aprobados que no cuentan por su propósito. Esa lista no
  va en el reporte que se comparte.

### Para desarrollo
- `COP_PURPOSES` + `copPurposeCounts(p)` (PURA) son LA definición de "conformidad de la
  producción". `copTestCounts` la exige y `copTestWhyNot` la dice primero.
- `COP_HQ_RULES` acepta `mod` (fila de un solo modelo). `_copRgnReg` lee el modelo y
  `copInScope` devuelve `kind: 'model'` con el motivo.
- `copYearHistBoundary(hist, year)` (PURA): desde qué mes cuenta el plan. `copYearProduction`
  recibe `hist: {asOf, firstMonth}` y cada configuración su `histAsOf`; esos datos los sella
  `tpImportPlanCSV`. El modelo expone `histAsOf` y `histBoundary`, y `copRepProductionText(m)`
  los dice en una línea.
- `tpPurposeForCfg(cfg)` reemplaza a `tpPurposeForRegion` en los tres puntos donde nace una fila
  o un alta.
- `vehicleAltaCorrectionPlan` acepta `change.purpose`. `altaPurposeGroup(p)` (PURA) impide
  cambiar de formato.
- `tpState.planFirstMonth` viaja con la importación: se toma junto con `planImportDate` en
  `merge_all` y se preserva en `_fbPullSeed` solo si es la misma importación.

## 3.21.0 — El mapa de cada norma (2026-10-22)

### Nuevo
- **Datos → 📚 Normas.** Para cada norma del laboratorio (NOM-042 C-VP, EURO-5, EURO-6C/6E,
  PRE-EURO 7, SULEV 30…):
  - un **mapa del alta al CoP**: la regla de cada paso (reposo, traza WLTP, límites, doble ciego,
    juicio de conformidad) y dónde la verifica la plataforma;
  - sus **límites** y en qué unidad se capturan;
  - la **regla de región** (México se juzga con NOM-042 C-VP aunque el alta diga EURO-5);
  - cómo se juzga en el **CoP**: regla de corporativo (por lotes o 1 por familia), método de
    gases de UN R154 §2.1.1 con sus cotas y DF asignados, y CO₂ (§3.3.1);
  - las **familias** que viven bajo ella, cada una con su ficha.
- **"¿Por qué estos límites?"** en Liberación, **"¿Por qué?"** en Aprobación y junto al veredicto
  del CoP: abre la ficha de la norma con que se juzga.
- **📤 Exportar para tu asistente**: un `.md` con todas las reglas del laboratorio, para subirlo a
  un asistente (por ejemplo, un Proyecto de Claude) junto con los PDF de las normas y preguntarle
  como si fuera la norma. El chat no vive dentro de la plataforma: no tiene servidor.

### Arreglado
- El glosario decía que el reposo es "mínimo 12 h"; la plataforma usa 24 h por defecto.
- El tour del CoP describía el alcance anterior a 3.13.0 (EURO-5/6E en Europa).

### Para desarrollo
- **`normaFacts(name, src)` (PURA, `js/normas.js`) es LA descripción de una norma**, compuesta de
  las constantes que la app usa para juzgar (perfiles, `LAB_REGION_CAPTURE`, `COP_HQ_RULES`,
  `COP_GAS_A`, `COP_ASSIGNED_DF`, `COP_CO2_TABLE`, `COP_LOT_*`, `tpSoakHoursFor`,
  `VETS_IWR_WLTP`, `PDF_REQUIRED_FIELDS`, `RELEASE_CHECKLIST`). `normaSource()` arma `src`.
- `FICHA_KINDS.norma`, `pnRenderNormas` (pestaña `pn-normas`), `normaWhyHTML(nombre, etiqueta)`
  para poner el "¿Por qué?" junto a cualquier veredicto, `normasMarkdown` (PURA).
- `normasFixHelp()` reescribe al parsear las entradas del glosario y del tour que repiten reglas.
- Pruebas: `tests/normas.node.js` (27, con las constantes REALES del código) y
  `tests/v3210.e2e.js` (427 y 1920 px).

## 3.20.0 — La base del equipo ya no se llena (2026-10-22)

### Cambió
- **Los vehículos y sus firmas se guardan en la base de datos del navegador (IndexedDB)**, no en
  el almacenamiento rápido de 5 MB por equipo. El equipo más cargado iba en 74 % y, al llenarse,
  liberar y aprobar se detenían con "Almacenamiento lleno". IndexedDB tiene cientos de MB.
  - El cambio es automático la primera vez que se abre esta versión: mismos vehículos, mismas
    firmas, misma nube. Se verifica que lo copiado sea idéntico antes de borrar la copia vieja.
  - Datos → Sistema muestra aparte el **almacenamiento rápido** (que baja) y la **base del equipo
    (IndexedDB)** con lo que queda disponible.
- Los respaldos automáticos del equipo son una foto cada 10 minutos como máximo (antes, las últimas
  5 escrituras, con segundos de diferencia entre sí).

### Arreglado
- **"Borrar todo" (COP15) no borraba nada** en un equipo con la base nueva: solo borraba la copia
  de localStorage.
- La foto previa a restaurar un respaldo de la nube (para "Deshacer restauración") era una copia
  completa en el almacenamiento rápido y en un equipo lleno no se guardaba. Ahora va a IndexedDB.

### Nuevo
- Si una escritura en el equipo falla, la app lo dice una vez, no deja empezar una liberación y
  reintenta sola hasta que vuelve a guardar ("✅ La base del equipo vuelve a guardar").
- Si el equipo no puede abrir su base al arrancar, la app **no abre con datos vacíos**: lo dice y
  ofrece **Reintentar** (y, como último recurso, **Empezar desde la nube**).

### Para desarrollo
- **`dbPersist()` es el ÚNICO escritor de la base del equipo** (`js/app.js`, bloque `dbStore*`).
  `saveDB()` sigue síncrona: sella revisiones, llama `dbPersist()` y emite `data:saved`. Nadie toca
  `kia_db_v11` directo (`tests/perf.node.js` lo vigila).
- `dbStoreBootPlan(lsRaw, hasIdb)` (PURA): `adopt-ls` | `idb-load` | `ls-only`. **Si hay
  `kia_db_v11` en localStorage al arrancar, se adopta**; por eso cada escritura en IndexedDB borra
  esa copia. Se guarda el string JSON: la migración es byte a byte.
- `initializeSystem` espera a `dbStoreWhenReady` antes de todo (dedupe, `fbInit`): un `db` vacío
  haría que el sync lo reemplazara con la nube. Con la marca `kia_db_store` y sin poder abrir,
  `state: 'failed'` y pantalla de reintento; nunca se arranca vacío.
- Escritura en microtarea (varios `saveDB` = una transacción), vaciado en `pagehide`/`hidden`,
  error pegajoso con reintento creciente, `dbStoreFlush()` antes de recargar
  (`appReloadSafely`), `dbStoreFreeze()` al restaurar o borrar.
- Evento `db:loaded` (handoff retoma su foto base) y `db:written` (respaldo automático).
- `pnStorageScan().db/idb/dbLine`; `pnDbStoreSummary` (PURA). `_releasePreflightStorage` bloquea
  si `!dbStoreHealthy()`.
- Pruebas: `tests/dbstore.node.js` (IndexedDB falso, 30 casos) y `tests/v3200.e2e.js` (migración
  con ~3.3 MB y localStorage al 90 %, recarga, falla de escritura, sin IndexedDB).

## 3.19.0 — Lo que cambia otro equipo se ve en tu pantalla, sin perder lo que escribes (2026-10-22)

### Nuevo
- **Operación, Liberación y Aprobación se actualizan solas** cuando otro equipo cambia el vehículo
  que tienes abierto. Lo que escribiste y no has guardado se queda como lo dejaste (con el cursor
  donde estaba, y en la misma tarjeta si usas Operación en tarjetas). Lo que cambió el otro equipo
  se marca un momento con su nombre ("✎ Ana").
- **El mismo dato cambiado en los dos equipos**: el campo lo dice ("Ana lo cambió a 200. Tú tienes
  150 sin guardar") y deja elegir **Usar el de Ana** o **Conservar el mío**.

### Arreglado
- **Liberación no veía lo que marcaba otra persona**: el checklist llenado en la tableta del técnico
  seguía en blanco en la pantalla del liberador hasta recargar. Ahora llega solo.
- **Lo puntual tardaba 2.5 s en subir** (más lo que tardaba el otro equipo en traerlo). Ahora una
  acción de un toque (checklist, estado, palomita del plan, mover o cambiar un cilindro) sube en
  400 ms y se ve en los demás equipos en 1 a 2 s. Lo que se teclea se sigue juntando como antes.

### Para desarrollo
- **`fbSaveDelay(kind, now, lastTypeAt, lastUrgentAt)` (PURA)** decide cuánto esperar antes de
  subir: tecleo reciente (`input` en un campo de texto o número, < 1.5 s) → lo de siempre (2.5 s
  vehículos, 2 s módulos); acción puntual → 400 ms; varias puntuales en 3 s → 1.2 s.
  `fbSaveUrgency(kind)` la aplica en los ganchos de `fbHookSaves`; `fbPush` acepta `opts.delay`.
  El timbre de vehículos (`cop15meta`) pasa de 800 a 250 ms.
- **`cascadeRepaintKeeping(sc, who)`** (cop15.js) es LA forma de repintar una pantalla de vehículo
  por un cambio remoto: foto de lo tecleado → recarga → restaura lo **sucio**
  (`_cascadeDirty`, lo que la persona tocó desde que se cargó) → `cascadeRepaintPlan` (PURA:
  `keep` / `flash` / `clash`). `CASCADE_SCREENS` = Operación, Liberación, Aprobación; los
  cargadores se envuelven para tomar la foto de lo pintado (`_cascadeLoaded`, `_cascadePainted`).
- `cascadeOnRemoteVehicleChange` repinta la pantalla de vehículo que se ve, solo si su vehículo
  cambió (`_cascadeVehSig`). `fbVehRemoteWhoFrom` (PURA) / `fbVehRemoteWho`: quién escribió (la
  presencia del equipo que escribió, su nombre, u "otro equipo").
- `opCardsCurrentKey` / `opCardsGoToKey` (opcards.js): repintar no saca del modo tarjetas ni
  cambia de tarjeta.

## 3.18.0 — Dos personas en el mismo vehículo ya no pierden lo que capturan (2026-10-22)

### Nuevo
- **Un vehículo en dos equipos se fusiona campo por campo.** Si una persona marca el checklist
  mientras otra captura el dinamómetro del mismo vehículo en otro equipo, se conservan los dos
  cambios. Antes ganaba entera la versión de quien guardó al último y lo de la otra desaparecía
  sin aviso.
- **El mismo dato cambiado a la vez:** queda el más reciente, a quien se le reemplazó le sale un
  aviso, y su valor queda en la línea de tiempo (🕘 Historial) con **↩️ Usar este valor**. Firmas,
  gases, VETS y la revisión no se recuperan así: tienen su propio flujo.
- **Candado de un instante:** Enviar a aprobación, Aprobar, Devolver y Corregir alta miran primero
  el vehículo en la nube. Si otro equipo ya lo movió, se detiene antes de pedir la firma y dice
  quién y a qué hora. Sin red (o sin respuesta en 6 s) se sigue como antes, salvo Aprobar.
- **Quién más está aquí.** En Operación, Liberación y Aprobación, un chip dice quién más tiene
  abierto ese vehículo en otro equipo y en qué pantalla ("👤 Beto también está aquí (Liberación,
  capturando)"; en ámbar si está capturando). No bloquea nada: solo se ve.
- **Ronda de lecturas en vivo.** Si dos personas hacen la ronda del mismo turno, cada una ve a la
  otra y su avance ("👥 Carla también hace esta ronda · va 12/30"). Lo que la otra persona ya leyó
  se salta solo al avanzar; si regresas a ese punto, dice quién lo tomó y a qué hora, y leerlo otra
  vez queda como corrección. El resumen final lista lo que leyó otra persona. La ronda se guarda por
  tramos (cada 5 lecturas, cada 30 s o al cambiar de pasillo), no solo al final.

### Cambió
- **Aprobar exige conexión** (decisión del laboratorio, 22-oct-2026). Sin red, o si la nube no
  responde en 6 s, no se aprueba y el aviso dice por qué y qué hacer. Es el único paso donde un
  choque tardío (dos equipos aprobando la misma prueba sin red) no tiene arreglo limpio. Alta,
  Operación, Liberación, Enviar a aprobación, Devolver y Corregir alta siguen funcionando sin red.
  CASCADE 4.10.0.

### Arreglado
- **Lecturas de gas corregidas en otro equipo**: con la misma fecha y turno, cada equipo se quedaba
  con su propio valor para siempre (la nube, con el de quien subió al último). Ahora queda la
  lectura capturada más tarde en todos los equipos. A quien se le reemplazó la suya le sale un
  aviso con los dos valores, y su lectura queda en el historial de cambios.
- **Dos cambios seguidos desde el mismo equipo** en Plan o Consumibles: el segundo se descartaba en
  los demás equipos si llegaba menos de 5 s después del primero, y no aparecía hasta el siguiente
  cambio o hasta recargar.
- **Quitar una prueba de Mi semana**: regresaba si otro equipo tenía la semana abierta (y al que la
  quitó le salía "Plan: actualizado desde otro dispositivo"). Devolverla o Deshacer ahora también
  llega a los demás.

### Para desarrollo
- **`fbVehMerge3(base, local, remote)` (PURA y SIMÉTRICA) es LA fusión de un vehículo entre
  equipos**: hoja cambiada de un lado → ese; de los dos → el `updatedAt` más reciente (empate por
  contenido) y `conflicts[]`. Campos de control (`updatedAt`, `lastModified`, `lastUpdated`,
  `_rev`) toman el mayor; `timeline`, `returnHistory` y `paStatus` se unen como antes. Sin base, o
  con ids distintos, cae a `_fbMergeVehicle`. Cada choque deja una entrada determinista
  (`fbVehConflictEntry`: `data.conflict`, `data.modified[].valor` si mide ≤ 2 000 caracteres y no
  es una imagen): los dos equipos escriben la misma y la unión no la duplica.
- **Base** = la última versión de la nube que este equipo incorporó, por documento, en IndexedDB
  (`kia_emlab_sync_base`; `fbVehBaseReady`, `_fbVehBaseSet`). Se fija al traer (`_fbVehPull`) y
  al subir (`_fbVehPush`). Al cargar, un vehículo cuya huella es la de la nube la toma de sí mismo.
- **Precondición al subir** (`fbVehPushPreconditions`, PURA): nunca visto → `exists:false`;
  conocido → su `updateTime` (ahora se guarda en `known.info[id].ut` desde `_fbVehQuery` y la
  respuesta del commit; `_fbAuditCommit` devuelve el cuerpo). Si falla, el ciclo se repite
  (traer → fusionar → subir), a lo más 5 por minuto; tras `FB_VEH_CAS_MAX` (3) fallas seguidas de
  un documento se sube sin precondición para no atorarlo.
- **Aviso al que perdió**: `fbVehLostHere(local, merged)` (PURA) lo saca de las entradas de choque
  NUEVAS (la fusión pudo hacerla el otro equipo); `_fbVehConflictsFlush` avisa y audita
  `cambios_cruzados` con antes/después.
- **Candado de un instante**: `fbVehCloudGate(v, estado, acción)` + `fbVehCloudGateDecision`
  (PURA: solo detiene si la nube es MÁS NUEVA y con otro estado). En cop15.js,
  `_cascadeCloudGateThen` (síncrono si no hay nada que revisar: sin sync o sin red).
  `opts.strict` (solo Aprobar): con sync de vehículos, sin red / timeout / error de lectura
  resuelve `false` con `fbVehCloudGateOfflineText` (PURA). Un 404 no es falla de red (la nube no
  tiene ese vehículo: nadie más lo pudo mover) — `_fbBugsRestSend` ahora pone `err.status`.
- **Presencia** (`presence/{FB_DEVICE_ID}`): `fbPresenceFor` / `fbPresenceText` (PURAS),
  `fbPresenceChipHTML(entity, {here, screen, progress})`, `fbPresenceTick` (cada 4 s, sin red),
  `fbPresenceDetect` (el chip `data-presence-here` cuyo contenedor se ve). Escribe al cambiar de
  lugar, a lo más cada 15 s por avance/"capturando" y cada 2 min de latido; > 5 min = ya no está.
  Escucha (o consulta cada minuto en REST) SOLO mientras este equipo está en algún lugar. No escribe
  si la cuota del equipo pasa de 70 %.
- **uiFlow**: paso con `doneBy()` → al avanzar se salta y queda `'otro'` en `uiFlowModel` (no
  pendiente, no cuenta en `done`; `others` y `cards[].by`). Ronda: `_invRoundOtherReading(item)`,
  `_invRoundTranche(porLectura)` (`INV_ROUND_TRANCHE_N` = 5, `INV_ROUND_TRANCHE_MS` = 30 s).
- `vehicleFieldLabel(path)`, `vehicleLostValueRestorable(path)` (PURA), `vehicleUseLostValue`
  (permiso `test.operate`, no en aprobación/archivado; `valor_recuperado` en auditoría).
- `_fbMergeReadings(locales, remotas, campo, opts)`: con `opts` (la fusión entre equipos,
  `_fbMergeInvItem`) la misma clave fecha + turno se resuelve **SIMÉTRICA**: gana `at` más reciente
  (una lectura con `at` es posterior a una sin él), si no `opts.localAt/remoteAt` (`updatedAt` del
  cilindro), si no el contenido. Los valores que no quedaron van a `opts.conflicts`. Sin `opts`
  (`invGasesDedupe`) se conserva "gana la primera lista".
- `invAddReading` / `invAddFuelReading` sellan `at` (hora de captura) al crear y al reemplazar.
- `_fbMergeInvItem(local, remote, conflicts)`; `fbMergeExecute` avisa con
  `_fbReadingConflictsNotify` (texto: `fbReadingConflictText`, PURA) y audita `lectura_cruzada`
  con antes/después, solo en el equipo cuyo valor no quedó.
- `_fbLocalHasExtras` (inventario): una lectura humana de la misma clave con otro contenido también
  cuenta como algo que la nube no tiene.
- `fbHandleRemoteChange` descarta solo el MISMO documento (`fbRemoteDocKey`: hora del servidor +
  escritor, o la huella del contenido), por módulo. Antes: todo lo del mismo equipo en 5 s.
- `plan.removedItems = {uid: {removed, at, by}}`: `tpRowMarkSet` lo escribe en todo camino que saca
  una fila (`tpRemoveWeeklyItemNow`, `tpUnplanCreditedItem`, `_tpReleaseVehicleLinks`) y
  `tpRestoreWeeklyItem` lo apaga. La fusión de semanas une marcas con `fbPlanRowMarksUnion` (PURA,
  simétrica, gana `at`) y retira las filas marcadas; `fbPlanRowMarksNewTo` cuenta como extra.
  `_undoRestore` llama a `tpRowMarksAfterRestore` para que la foto de Deshacer no retroceda marcas.
- Pruebas: `livesync` (+10), `sync` (+4), `plan` (+2), `vehsync` (+18, con un Firestore falso que
  respeta precondiciones), `cop15` (+6) y `tests/v3180.e2e.js`.
- CI: `firebaseToolsVersion: 15.34.0` fijo en los dos despliegues (la 15.34.1 pide un permiso que la
  cuenta de servicio no tiene → 403).

## 3.17.1 — Las placas del dinamómetro van a los costados (2026-10-21)

### Arreglado
- **Laboratorio en el mapa**: las placas amarillas de sujeción del dinamómetro estaban atrás y
  adelante del auto, atravesadas en el camino por donde entra y sale del dinamómetro (una quedaba
  entre el auto y el ventilador). Ahora van a los dos costados, que es donde fijan el auto de lado.
  El letrero "Dinamómetro" pintado en el piso pasa delante de la placa para que no lo tape.

### Para desarrollo
- `SITE_LAYOUT.fixed`: los `kind: 'barrier'` son las placas de sujeción lateral (`sujecion-izq` /
  `sujecion-der`, antes `barrera-tras` / `barrera-del`). Corren a lo largo del coche, a los costados
  de la fosa. `tests/sitio.node.js` verifica que ninguna quede en el carril del dinamómetro, que es
  por donde entra el coche.
- Las perforaciones se dibujan en las dos caras largas según hacia dónde corra la placa. El letrero
  del dinamómetro se corre delante de una placa que esté de su lado (`dinoLblY`).
- Medidas supuestas, a corregir si las reales son otras: 1.9 m de largo × 0.9 m de alto, centradas
  entre los rodillos, a ~0.45 m del costado del auto.

## 3.17.0 — El estacionamiento de la flota Master y un laboratorio que se ve mejor (2026-10-21)

### Nuevo
- **Estacionamiento de la flota Master** (Consumibles → 🗺️ Cuarto → 🚗 Laboratorio):
  - afuera, al sur del cuarto de control, con sus lugares numerados (P1 junto al cuarto de
    acondicionamiento). La flota Master son los vehículos que se quedan con el laboratorio, no los
    de producción, y aquí siempre se ven;
  - toca un lugar libre para agregar uno: VIN, nombre (opcional), carrocería y color. Si la
    plataforma ya conoce el VIN lo dice y propone su carrocería;
  - el estacionamiento crece solo cuando la flota crece (siempre queda un lugar libre) y el número
    de cada lugar no cambia;
  - la ventana de un Master dice sus pruebas con ese VIN y ofrece **🧪 Empezar una prueba** (abre el
    Alta con su VIN), **↔ Mover** y, en *Editar*, nombre, carrocería, color o quitarlo de la flota
    (con confirmación y Deshacer).
- **Un Master adentro**: si su VIN está en un cajón o en el dinamómetro, su lugar de afuera se ve
  vacío (huella punteada) y dice dónde está; adentro su etiqueta dice **★ Master**. Al sacarlo del
  laboratorio regresa solo a su lugar. Un Master sin alta entra como unidad "sin alta" con su VIN.
- El indicador **🅿 Master** cuenta la flota; tocarlo lleva la vista al estacionamiento.

### Cambió
- **Los autos se dibujan en 3D de verdad**: sedán, hatchback, wagon o SUV según la carrocería de su
  configuración (BODY TYPE), con luz y sombra, cristales, faros, calaveras, espejos, puertas, rines y
  llantas. Las llantas del que está en el dinamómetro caen sobre los rodillos. En el laboratorio el
  color sigue siendo el estado; en el estacionamiento, el color real del Master.
- **La celda**: los muros tienen grosor; los de enfrente se cortan bajos (como una maqueta) para ver
  adentro sin muros transparentes encima, y los del fondo van completos. La fosa del dinamómetro
  tiene rodillos de acero y su cinta de seguridad. Hay sombra suave al pie de los muros y una base
  de maqueta con banqueta, pasto, árboles y el acceso de la cortina.
- Los letreros de la celda, el control, el acondicionamiento, los cajones, el dinamómetro y los
  lugares del estacionamiento van **pintados en el piso**, en perspectiva, y ya no tapan los autos.
  Las etiquetas de las unidades crecen con la pantalla para leerse sin acercar.

### Arreglado
- Tocar un cajón vacío con el dedo o el mouse no hacía nada: una regla de estilo del cuarto de gases
  le quitaba el toque. Solo funcionaba con el teclado.
- El tablero del laboratorio quedaba más alto que la pantalla (el plano se cortaba abajo). Ahora se
  acomoda como el del cuarto de gases y se vuelve a acomodar al girar la tableta.

### Para desarrollo
- **`db.siteMasters`** = `[{id, vin, name, body, paint, spot, since, updatedAt, by, deleted}]`, el
  único escritor es **`siteMasterSave`** (permiso `test.register`, auditoría con antes/después, se
  deshace en memoria si `saveDB()` falla). Viaja en la meta de vehículos (`FB_VEH_META_KEYS`) y se
  une con `siteListUnion` en los mismos puntos que `siteUnits` (`tests/sitio.node.js` lo vigila).
- **`siteLayout(n)`** (PURA) es el plano que se dibuja: `SITE_LAYOUT` (fijo) + base, pasto, árboles y
  el estacionamiento con `n` lugares (`siteLotStalls`, `siteLotCount`). **`siteParkingModel`** (PURA)
  es LA definición de la flota en el estacionamiento: lugar, choques, sin lugar y `inLab` (su VIN en
  un cajón o el dinamómetro, de `siteSpotsModel`).
- **`_siteCarSVG(ctx, cx, cy, heading, …, {body})`**: malla de estaciones (`SITE_BODIES`), caras con
  normal (Newell), sin las que no ven a quien mira (`_siteViewVec`) y con luz (`SITE_LIGHT`) en 11
  tonos `st-c-b0…b10` sobre `--st-car`. `siteBodyFromConfig` elige la carrocería.
- **`_siteFloorText`** (PURA): texto pintado en el piso con una `matrix()` (corre por el eje más
  horizontal, nunca al revés). Muros: `st-wall-face--back` completos, `--cut` a 0.45 m, grosor con
  inglete en esquinas convexas.
- `_invRoomFitStage(stageId, wrapId)` sirve también al laboratorio.

## 3.16.0 — Dos lecturas al día, la Lista de consumibles y el COP Master (2026-10-20)

### Nuevo
- **Dos lecturas de gas por día: mañana y tarde.**
  - Cada cilindro admite la lectura de la mañana (inicio de turno) y la de la tarde (fin de turno).
  - La captura en bloque, la ronda y el mapa del cuarto eligen el turno por la hora: desde la 1 p. m.
    es la tarde. En la captura en bloque se puede cambiar.
  - Capturar el mismo turno otra vez reemplaza. Las dos del día se conservan y viajan por la nube.
  - HOY muestra la toma del turno en curso; en la tarde dice también cuántos se leyeron en la mañana.
- **📊 Lista de consumibles** (Consumibles → Reporte):
  - es la lista de stock del laboratorio semana por semana: el inventario de cada consumible al
    cierre de la semana (todos sus cilindros sumados), su tendencia, el consumo semanal, el límite
    inferior y el "Comprar";
  - **📤 Excel** la descarga en el mismo formato que la del laboratorio, llena sola;
  - lo anterior a la plataforma sale del histórico importado; lo demás, de las lecturas (en verde en
    el Excel).
- **📥 Importar histórico**: sube la Lista de stock en Excel y se guardan todas sus semanas por
  consumible, desde diciembre 2025.
  - No se convierten en lecturas de cilindro: son totales por consumible.
  - Volver a subirla actualiza, no duplica.
- **📥 COP Master** (CoP → Expediente y Juicios guardados): sube el COP Master del laboratorio.
  - **PM y PN** de las pruebas liberadas sin VETS. Quedan como evidencia aparte, no en lo que
    firmaron liberador y aprobador.
  - **La ficha del ICMS** del vehículo:
    - se llena o se completa;
    - si la Work Order quedó capturada en el campo MC code, se reacomoda;
    - un coeficiente distinto en una prueba ya cerrada no se toca: se muestra.
  - **El EvC y el FCF de la familia**, si el Master trae un solo valor para toda la familia.
  - CO, THC, NOx, NMHC y CO₂ solo se comparan con lo aprobado y se avisa si difieren.

### Cambió
- La hoja de HQ toma PM y PN del COP Master cuando la prueba no los trae de VETS.
- En el modelo de consumo por prueba, una prueba del día cuenta en **un solo** tramo entre
  lecturas. Antes, la de un día con lectura se contaba en los dos tramos que tocaba.

### Para tener en cuenta
- **Actualiza todos los equipos el mismo día.** Un equipo con una versión anterior junta las dos
  lecturas del día en una. Los equipos con 3.16.0 conservan las dos, pero ese equipo vería solo una.
- El encabezado del bloque de diciembre del Excel del laboratorio dice 2024. Se tomó como
  diciembre 2025 (decisión del laboratorio), y el importador lo dice.

### Para desarrollo
- La identidad de una lectura de gas es **fecha + turno** (`reading.shift`: `'am'` | `'pm'`; sin
  turno = mañana).
  - Helpers: `invReadingShift`, `invReadingKey`, `invReadingCmp` (orden), `invReadingDays` (ritmos:
    9 h / 17 h), `invShiftNow`.
  - `invFindReadingOn(gas, date, shift)`; `invAddReading(…, {shift})`.
  - `_fbMergeReadings` empata por fecha + turno.
- `js/conslist.js`:
  - `invConsListParse(grid)` (PURA, por etiqueta);
  - `invConsHistoryApply`;
  - `invConsListModel(src)` (PURA, LA definición de la lista del año);
  - `invConsListXlsxSpec(model)` (PURA);
  - `invState.consHistory` se une con `invConsHistoryUnion` en los mismos puntos que `fuelTypes`.
- `js/cophq.js`:
  - `copMasterParse` y `copMasterPlan` son PURAS;
  - `copMasterApply` escribe;
  - PM/PN en `vehicle.testData.extResults`, y `copVetsPmPn` los lee después de VETS.
- Pruebas:
  - `tests/turnos.node.js`, con el recálculo en LibreOffice;
  - `tests/cophq.node.js`, ahora también con el COP Master;
  - `tests/v3160.e2e.js`.

## 3.15.0 — La hoja de CoP de corporativo, con un clic (2026-10-20)

### Nuevo
- **📤 Excel HQ**: en CoP → Validador → 💾 Juicios guardados, cada juicio tiene su botón. En
  🗂️ Expediente está **📤 Excel para HQ**, que usa el juicio más reciente de la familia. Descarga
  la hoja de evaluación estadística que pide corporativo, llena con los datos de la plataforma:
  - **Emissions**: un bloque por gas con raw EM, DF, KI, EM, limit, Xtests, VAR, A y AxL-VAR/L,
    más su Pass/Fail.
  - **CO2 Emissions**: raw, corregido, declarado, X, Xtests, s y las dos cotas de UN R154, con su
    tabla A2/3.
  - Mismas celdas, fórmulas y combinaciones del formato de corporativo. Con más de 3 vehículos,
    cada bloque crece hacia abajo.
  - Al abrirla, Excel recalcula y da los mismos números que la plataforma (verificado con
    LibreOffice, fórmula por fórmula).
  - No lleva nada del archivo de corporativo (logotipos, sellos ni datos de ejemplo).
- **PN** se lee de la prueba de VETS (#/km), igual que PM.

### Cambió
- **Veredicto de gases del CoP: UN R154 §2.1.1**, el de la hoja de corporativo:
  - cada valor se multiplica por su **factor de deterioro asignado** (gasolina: CO 1.5, THC 1.3,
    NMHC 1.3, NOx 1.6, PM 1, PN 1; diésel: CO 1.5, NOx 1.1, HC+NOx 1.1);
  - el promedio (Xtests) se compara contra **A·L − VAR/L** (pasa) y **A·L − ((n−3)/13)·VAR/L**
    (falla), con A = 1.05;
  - entre las dos cotas hace falta otra medición, hasta 16 vehículos;
  - antes se usaba el estadístico U de R83 contra A(n)/B(n).
- **CO₂: el veredicto principal es UN R154 §3.3.1** (tabla A2/3), el de la hoja de corporativo.
  - El Apéndice I del Reg. (UE) 2017/1151 se sigue calculando y se muestra debajo.
  - Con pocos vehículos, R154 puede pedir otra prueba donde el Apéndice I ya aceptaba.
- La barra de cada gas en el Validador, la tabla de estadística, el PDF del expediente y los CSV
  muestran el DF, Xtests y las dos cotas.
- La tarjeta "Valores críticos A(n)/B(n)" ahora es **"Regla de la norma y DF asignados"**.

### Para tener en cuenta
- **La hoja de corporativo no tiene "otra medición"**: escribe *Fail* siempre que no pasa. Cuando
  la norma pide otra medición, la plataforma lo avisa al descargar.
- **Los juicios guardados antes de 3.15.0 no se reescriben** (son evidencia). La hoja los
  recalcula con el método nuevo y avisa si el resultado difiere.
- **PM y PN solo están en las pruebas con VETS adjunto.** Sin ellos, la hoja sale sin esos dos
  gases y lo avisa. Pedirlos como obligatorios al liberar queda pendiente: el límite de PM/PN de
  Euro 6 aplica solo a motores de inyección directa.

### Para desarrollo
- `copGasJudge(raw, limit, df, ki)` (PURA) es LA regla de gases (`COP_GAS_A`, `COP_GAS_NMAX`).
  `copCalcStats(raw, limit, dfo)` la envuelve. `copGasDf(gasId, fuelType)` da DF/KI
  (`COP_ASSIGNED_DF`). Todo consumidor pasa el DF; sin él se usa DF 1.
- Los juicios nuevos congelan `method: 'r154-2.1.1'` y `stats[]` con `df/ki/A/passBound/failBound`.
  Los viejos traen `U/a/b`, y el PDF los imprime con su método.
- `copCo2CalcStats`: los campos de nivel superior son de `r154` (`principal: 'r154'`). Los juicios
  nuevos congelan `co2.rows` (VIN, medido, declarado).
- `js/cophq.js`: `copHqXlsxSpec(model)` y `copHqCheck(model)` son PURAS; `copHqModelFor(j)` junta
  los datos; `copHqXlsxExport(id)` descarga y audita `cop_hq_xlsx`.
- `copVetsPmPn(vehicle, id)`: PM (g/km) y PN (#/km) de la prueba de VETS aprobada.
  `copResultValue` lo usa cuando la mesa no trae el valor.
- `xlsxw`: el estilo admite `borderColor`.
- Pruebas: `tests/cophq.node.js` reproduce los valores calculados del ejemplo de corporativo y
  recalcula el libro con LibreOffice si está instalado.

## 3.14.3 — Conectar un equipo nuevo (2026-10-20)

### Arreglado
- **Un equipo nuevo no se podía conectar al laboratorio.** En la pantalla "Este dispositivo
  todavía no se ha conectado", el botón **Conectar este dispositivo** abría la ventana de la
  contraseña, pero quedaba detrás de la pantalla de bienvenida y no se veía. Aunque se hubiera
  visto, la conexión con la nube todavía no estaba iniciada. Ahora la contraseña del laboratorio
  se pide en la misma pantalla. Al conectar, se descargan los operadores y aparecen solos para
  elegir usuario; con una contraseña equivocada lo dice y deja reintentar.

### Para desarrollo
- `fbConnectDevice(pw, onStage, waitMs)` (firebase-sync.js) inicia la app de Firebase, entra con
  la contraseña del laboratorio y arranca `fbInit()`. Resuelve al terminar el primer pull. Sin
  sesión de operador, `initializeSystem` se detiene antes de `fbInit`: este es el camino para
  conectar desde la pantalla de acceso.
- `fbShowAuthPrompt` con `_bootStage === 'pin'` se redirige a `_authShowConnectFirst` (el
  formulario dentro de la pantalla de acceso): `#fbModal` (z 9999) queda debajo de
  `#auth-overlay` (z 10000).
- `_fbAuthErrText(err)` es el texto de los errores de inicio de sesión de la nube.

## 3.14.2 — Los gases son los del reporte semanal (2026-10-20)

### Arreglado
- **El catálogo del alta de cilindros** era el que se escribió al empezar y no el que compra el
  laboratorio. El CO₂ venía en ppm (0.5, 1, 3, 15) y es **0.5, 1 y 2 %v**. CO pasa a 10/20/50/100 ppm
  (no 1000), NO a 2/5/10/50 ppm (no 0.5 ni 90) y N₂O a 0.5/2.5/5 ppm. Se agregaron el nitrógeno
  (5.5 y 4.8), el oxígeno con impurezas (Zero Air, 19-12 %) y el oxígeno 4.3. Un tipo que alguien
  editó en ⚙️ Tipos de gas se respeta; solo se corrige el que seguía igual al de fábrica.
- **Editar un cilindro borraba datos**: si su tipo o su concentración no estaba en el catálogo (el
  nitrógeno, el CO₂ en %v), al guardar se quedaban en blanco el tipo, la fórmula y la
  concentración. Además se perdía lo que el formulario no muestra (categoría, nombre recordado
  del reporte). Ahora el formulario ofrece el valor que el cilindro ya tiene y conserva el resto.
- **El Metano 20 ppm aparecía tres veces** (30 cilindros en lugar de 28). Cuando se cambiaba el
  No. de control en un equipo, el otro lo tomaba por un cilindro nuevo. Ahora un cilindro se
  reconoce por su identidad interna y las tres copias se unieron en una. Se quedó la última
  edición (5-mar: No. de control 20260305-01, cilindro CH4-20) con todas sus lecturas.
- **Importar el reporte semanal** no reconocía aire cero, oxígeno con impurezas ni oxígeno 4.3: dos
  de esos cilindros tenían la fórmula equivocada desde la semilla. Ahora empatan las 28 filas.

### Para desarrollo
- `INV_GAS_TYPES_SEED` es LA lista de tipos; `invGasTypesRepair` (PURA, idempotente) reemplaza
  solo las entradas idénticas a la semilla anterior (`INV_GAS_TYPES_OLD`) y agrega las fórmulas
  que falten. `INV_GAS_SEED_FIXES` corrige E04/E05 solo si siguen exactamente como se sembraron.
- `_fbGasKey(g)` (firebase-sync.js) es LA identidad de un cilindro en el sync: `id` →
  `controlNo` → `name`. Nunca volver a emparejar cilindros por `controlNo`.
- `invGasesDedupe` (PURA, simétrica) une copias con el mismo `id`: gana `updatedAt`; empatado,
  la última fecha de su `timeline`, y después el contenido. Los campos faltantes y las lecturas
  salen de las demás copias. `invGasRepair()` corre en `invPreloadData` y tras cada pull de
  inventario.
- `invMatchGasByLabel`: especie `ZERO` ("aire cero", va antes que O2) y, sin concentración en el
  nombre, se acepta si ese gas tiene una sola clase de cilindro.

## 3.14.1 — La bienvenida ya no se corta y la lectura se queda (2026-10-20)

### Arreglado
- **Lectura en el mapa del cuarto, en la tableta (#213)**: al tocar "Lectura de hoy" aparecía el
  teclado, la ventana parpadeaba y el campo desaparecía con lo escrito, así que no se podía
  guardar. Ahora el teclado no repinta el mapa y lo tecleado se conserva hasta guardar (también si
  llega un cambio de la nube mientras se escribe).
- Con varios operadores en la pantalla de acceso, la lista pasaba del alto de la ventana y la
  pantalla se cortaba por arriba: no se veía la marca y esa parte no se alcanzaba con el
  desplazamiento. Ahora se centra cuando cabe y empieza desde arriba cuando no.

### Para desarrollo
- `js/cuarto.js`: el oyente de `resize` ignora un cambio SOLO de alto mientras se escribe en un
  campo (`_invRoomTyping`): es el teclado en pantalla. Antes repintaba, `invRoomPanelPaint` rehacía
  el panel con `innerHTML`, el campo se destruía, el teclado se cerraba y la ventana crecía otra vez.
- `invRoomPanelPaint` conserva lo tecleado y el foco al repintar la MISMA selección
  (`_invRoomPanelKeep`, clave en `#rm-panel[data-key]`); tras guardar se suelta con
  `_invRoomPanelForget()`. `tests/v3141.e2e.js` reproduce el reporte a 753×1132 táctil.
- `.auth-overlay > #auth-content { margin: auto }`: un contenedor flex con `align-items:center`
  y `overflow-y:auto` desborda al hijo por ARRIBA, fuera del alcance del scroll. Las márgenes
  automáticas centran solo cuando sobra espacio.

## 3.14.0 — El laboratorio en el mapa (2026-10-20)

### Nuevo
- **Consumibles → 🗺️ Cuarto → 🚗 Laboratorio**: la celda de pruebas (dinamómetro, ventilador,
  filtro de aire, tableros, pared del túnel, gabinetes), el cuarto de control y el cuarto de
  acondicionamiento (4 cajones, EBCM1, cargador, inflador, cortina de entrada) en 3D, como los
  cuartos de gases y gasolina. **El plano es provisional**: salió de las fotos del laboratorio.
- **Unidades por VIN**: tocar un cajón o el dinamómetro y escribir el VIN. Con alta en la
  plataforma se liga sola; sin alta queda como "sin alta" y ofrece darla de alta (o ligarla si
  después se registra). ↔ Mover la cambia de lugar; queda en su línea de tiempo y en el historial.
- **Reposo a la vista**: cada unidad dice cuánto le falta de reposo, calculado de la hora de
  preacondicionamiento y del reposo de su configuración (Plan → Reglas). Lo ven todos los equipos.
- **Indicadores**: en sitio (con y sin alta), reposando (y cuándo termina la próxima), listas para
  probar, en el dinamómetro, equipos con algo vencido; y "Revisar" si dos unidades están en el
  mismo lugar.
- **✏️ Editar plano**: los equipos de las fotos ya están puestos, sin nombre propio. Se arrastran,
  se renombran, se giran, cambian de tamaño, se quitan (se puede deshacer) y se agregan. Ligados a
  su equipo del F11, se pintan en rojo si tienen una calibración o un mantenimiento vencido.
- **Mi semana** marca 📍 las pruebas cuya configuración tiene una unidad en el laboratorio.
- **Modelos con detalle**: los autos llevan cristales, ruedas con rin, faros y calaveras, y su color
  dice su estado; cada equipo se dibuja con su forma (gabinete con puertas y pantalla, ventilador
  con aspas, filtro con rejilla y consola, escritorio con monitores…) y mira hacia donde está en el
  laboratorio. En ✏️ Editar plano se elige la forma y ⟳ Girar también gira su frente.

### Arreglado
- Un diálogo de texto aceptado con Enter se quedaba escondido y el siguiente diálogo leía el valor
  del anterior (afectaba a todo lo que pide texto con ese diálogo).

### Para desarrollo
- `js/sitio.js` (prefijo `site`), cargado después de `cuarto.js`; reusa `invRoomProject`,
  `invRoomCamNormalize`, `invRoomWallIsBack`, `_invRoomPts`, `_invRoomEsc`. `SITE_LAYOUT` (fijo,
  horneado, `provisional:true`) y `SITE_ITEMS_SEED` (lugares de equipo de las fotos).
- Equipos: `invState.siteItems` (sembrados una vez por `siteItemsEnsure`; `undefined` = nunca),
  escritor único `siteItemSave` (`inventory.manage`, auditado con antes/después); sync con
  `siteListUnion` / `siteListNewTo` (PURAS, simétricas) en `_fbPullSeed`, `merge_all`, `new`,
  `hasWork`, `_fbLocalHasExtras` y la huella.
- Unidades: con alta = `vehicle.site = {spot, since, by}` (escritor `siteVehicleMove`, línea de
  tiempo + auditoría); sin alta = `db.siteUnits` (`siteUnitSave`), en `FB_VEH_META_KEYS` y unida
  en `fbMergeExecute` / `_fbPullSeed`. `siteSpotsModel` (PURA) es LA definición de quién está dónde.
- `siteSoakStatus` (PURA) deriva el reposo; `siteItemHealth` / `siteCalWorstByAsset` (PURAS) el
  estado de un equipo desde `invCalStatus` + `invMaintOverdue`. `siteUnproject` es la inversa de
  la proyección (arrastrar en el piso).
- `uiPrompt` toma el campo y el diálogo de SU llamada y los quita del DOM al cerrar.
- Pruebas: `tests/sitio.node.js`, `tests/sitio.e2e.js`; `tests/v3110.e2e.js` cuenta 3 mapas.

## 3.13.0 — El CoP de corporativo, correcto en el reporte y en el Plan (2026-10-20)

### Cambió
- **Qué entra al CoP lo deciden las reglas de corporativo, por región y norma**:
  - Europa PRE-EURO 7 y General EURO-6C: lotes de producción (3 ensayos hasta 7,500 unidades;
    6 hasta 12,500; 3 más por cada 5,000 o fracción).
  - Medio Oriente EURO-5: **1 ensayo por familia** con producción en el año (el 3.12.0 le
    pedía 3 por lotes).
  - Europa EURO-5 ya no entra (no pide). General EURO-6C sí entra: Panorama, Validador,
    Control SPC y el estatus semanal.
- **Estatus de la semana**: tres secciones (Europa, General · EURO-6C, Medio Oriente) y el pie
  dice la regla de cada una. El correo del viernes sale ya con estas reglas.
- **El Plan pide el CoP de corporativo**: para esas familias, el déficit es lo que le falta a
  la familia en el **año calendario** (todos los años modelo juntos) — el mismo número del
  estatus: REQ del año menos ensayos que cuentan, en curso (registrados, sin aprobar) y
  declaradas. Lo que falta se pide a las configuraciones que siguen en producción en los
  meses que vienen. Ya no propone MY27 de una familia que los MY26 del año ya cumplieron.
  El resto del catálogo (USA, Canadá, México, Australia, General EURO-2/4…) sigue con las
  reglas de Plan → Reglas.

### Nuevo
- **Plan → Reglas → 🏁 CoP de corporativo**: explica la regla, dice cuánto falta y se puede
  apagar (esas normas vuelven a las reglas de ratio). Se comparte entre equipos y queda en el
  historial de cambios.
- Plan → Familias y la ficha de una configuración dicen el REQ del año, hechas, en curso,
  declaradas y lo que falta.

### A revisar por el laboratorio
- General EURO-6C son 6 familias con 508 unidades en 2026: con lotes piden **18 ensayos**. Si
  alguna es piloto o no la pide corporativo, se saca del reporte con ⚙️ Familias (con motivo)
  y el Plan deja de pedirla.

### Para desarrollo
- **`COP_HQ_RULES`** (cop_validator.js) es LA lista de parejas región + norma con su regla
  (`'lot'` | `'one'`); **`copHqRuleFor(x)`** (PURA) la consulta para una config o un vehículo.
  Sin alcance personalizado guardado, **`copInScope` = tiene regla**. `copScopeLabel()` es como
  se dice el alcance en pantalla.
- **`copYearRequired(rule, units)`** (copreport.js, PURA) es el REQ de una regla;
  `copYearProduction` recibe `ruleOf` y guarda `rule` por familia (si dos configuraciones traen
  reglas distintas manda `'lot'` y se marca `ruleMixed`). `nextLotAt` solo existe con lotes.
- **`copYearPlanPending` / `copYearPlanSplit`** (PURAS) son lo que le falta a la familia y su
  reparto. `tpCopReqBase()` (memoizada) toma REQ y hechas de `copYearReportModel` y cuenta los
  vehículos en curso; `_tpCopReqPlan(lista, base)` suma lo declarado del año y las filas que
  simula el horizonte (`source:'plan'`); `_tpAnalyzeCopCfg` arma la fila del análisis con
  `copYear`. `tpCoverageSummary().copCorporativo` lo declara.
- `tpState.copReqMode = {on, at, by}` (default encendido; `tpCopReqModeOn`), unido en el sync
  con `tpCopReqModeUnion` / `tpCopReqModeNewTo` (gana el cambio más reciente).
- `tpCopReqRev()` entra a las claves de `tpGetAnalysis` y `_tpGetPlanHash`.
- Pruebas: `tests/copplan.node.js` (nuevo), `tests/copreport.node.js` y `tests/v3120.e2e.js`.

## 3.12.0 — CoP por año calendario y estatus semanal para corporativo (2026-10-20)

### Nuevo
- **El CoP se cuenta por año calendario** (indicación de corporativo): lo que cada familia
  produjo de enero a diciembre, sin importar el año modelo. MY26 y MY27 de la misma familia son
  una sola familia del año, y entran todos sus ensayos con fecha de prueba en ese año.
- **Validador 2026**: CoP → Validador abre por default las familias del año calendario
  ("Contar por: Año calendario 2026"); se puede volver a "Año modelo".
- **Ensayos requeridos por lotes**: hasta 7,500 unidades producidas, 3 ensayos; de 7,501 a
  12,500, 6; cada 5,000 unidades más (o fracción), 3 más. Deben resultar concordantes (muestreo
  secuencial del CoP). Esta regla es la de corporativo y solo la usa el reporte CoP; el REQ del
  Plan sigue saliendo de Plan → Reglas.
- **Estatus de la semana** (CoP → Panorama → tarjeta del año, y Datos → Reportes): reporte
  gerencial de Europa (5 puertas, wagon, híbrido) y Medio Oriente con avance global, ensayos
  válidos, pendientes y familias cumplidas; por familia: producción del año, requeridos, hechos,
  lo de esta semana, faltantes, avance y estatus (Cumplido, En progreso, Muestreo abierto, Sin
  iniciar, No concordante).
- **Comparación contra la semana anterior**: al abrir el estatus se guarda el corte de la semana
  (uno por semana, el último que se abrió). La semana siguiente se compara contra ese corte; si
  no hay, los ensayos de la semana pasada salen por su fecha de prueba y se dice.
- **Imprimir / PDF, copiar para correo (con formato) y descargar HTML**. En el teléfono cada
  familia se ve como tarjeta.
- **✏️ Producción real**: lo producido de verdad, mes por mes y por familia, manda sobre el plan
  importado. El reporte declara los meses que el plan no trae (hoy: enero a mayo de 2026).
- **Familias fuera del reporte**: una familia sin producción en el año no va al reporte, aunque
  tenga ensayos. **⚙️ Familias** deja sacar otras (unidades piloto, una que corporativo no pide)
  con su motivo; no se borra nada y se regresa con un toque. Lo que queda fuera **no se menciona
  en el reporte que se comparte**: la app lo lista en la barra del visor.
- **Envío automático**: cada **viernes a las 7:00** sale el estatus por correo a la lista
  **Estatus CoP semanal** (Datos → Sistema → Avisos del laboratorio), con el corte de ese
  viernes, para compartirlo ese día. Si GitHub no lo logra enviar, se sigue intentando en cada
  corrida (como el resumen) hasta que salga. Vacía, no se envía.

### Para desarrollo
- `js/copreport.js` (nuevo, va después de `cop_validator.js`). PURAS: `copLotRequired`,
  `copLotNextAt`, `copYearKeyOf`, `copYearOfKey`, `copRepGroupOf`, `copYearProduction`,
  `copYearReportCompute`, `copYearReportHTML`, `copRepCutSnapshot`, `copRepCutsUnion`,
  `copRepProdUnion`, `copRepExcludeUnion`, `copRepSubject`, `copRepPlainText`.
- `copVehicleInFamily(v, key)` es la forma de preguntar si un vehículo es de una familia (por año
  modelo o calendario); la usan la mesa, las exclusiones y el CO₂ del validador.
- `copState.yearProd` / `yearCuts` / `yearExclude` viajan en `cop/current` y se UNEN en el pull.
- `tools/digest-env.js` carga el código real de `vets.js`, `cop_validator.js` y `copreport.js`;
  `digestCopDue` (PURA) decide el envío (`{week, cut}`); `digest/state.lastCopWeek` / `copLastCut`.

## 3.11.0 — El cuarto de gasolina (2026-10-20)

### Nuevo
- **Consumibles → 🗺️ Cuarto** ahora tiene dos mapas: **🧪 Gases** y **⛽ Gasolina**. El
  selector va al principio de la barra y cada equipo recuerda cuál vio la última vez.
- **El cuarto de gasolina** como es: seis **tarimas** de cuatro tambos (**T1** a **T6**), las
  **boyas de premium** manejadas como un solo tambo (**B**), el **drenaje** (para ubicarse) y la
  puerta. Una tarima tiene 4 posiciones aunque hoy tenga 3 tambos: la que falta se ve libre.
- Cada tambo muestra su **nivel** con el mismo semáforo de los cilindros (verde, amarillo,
  anaranjado ≤ 30 %, rojo ≤ 15 %). La **tapa** lleva el color de su **tipo de gasolina**.
- **Totales por tipo**: arriba sale cuánto hay de cada gasolina entre todos sus tambos (por
  ejemplo, EURO VI = 50 L + 225 L = 275 L). Tocar un tipo resalta sus tambos en el mapa.
- **⛽ Tipos**: el laboratorio decide cuántos tipos hay, su nombre y color, de qué
  **regulación** descuentan las pruebas y con cuántos litros hay que **pedir**. Los tipos se
  crearon solos de las regulaciones que ya tenían los tambos (CARB LEV III, EURO VI).
- **Tocar un tambo**: ventana junto a él con su tipo (se cambia ahí), su nivel, la **lectura de
  hoy en litros** con atajos **Lleno / ¾ / ½ / ¼ / Vacío**, su estatus (**Cerrado**, **Abierto**
  o **Vacío**) y el total de su tipo.
- **Tocar una posición libre**: dar de alta ahí un tambo nuevo (tipo, capacidad —225 L de
  entrada— y cuántos litros tiene) o acomodar uno que todavía no tiene lugar. Los tambos se
  mueven arrastrándolos (en el teléfono, manteniéndolos presionados) o con ↔ Mover.
- **Tocar una tarima** (su recuadro o su botón de arriba): la cámara vuela hasta verla de
  frente y la tarima se abre en una sola fila con los datos de cada tambo. ‹ › pasa a la vecina.

- **Resúmenes por correo (inicio y fin de turno)**: ahora traen el **estado de todos los
  cilindros instalados** (en uso o conectados a una pared): su nivel y si hay **stock del mismo**
  gas y concentración en almacén o reserva (un repuesto vencido se dice aparte). También la
  **gasolina por tipo**, con sus tambos y si hay que pedir. La notificación avisa si hay
  cilindros críticos. Si la nube no deja leer el inventario, el correo lo dice.

### Cambió
- **Los registros de gasolina de antes eran totales por tipo, no tambos** (no hay tambos de
  400 L). Se marcan **"Total anterior"**: no aparecen en el cuarto ni como "sin lugar", y dan el
  total de su tipo **solo mientras ese tipo no tenga tambos registrados**. En cuanto tiene uno,
  cuentan los tambos y el registro anterior queda como historia de consumo.
- **Reporte semanal de consumibles por tipo de gasolina** (pantalla, correo e importación): un
  renglón por tipo con lo que hay entre todos sus tambos, cuántos son y el nivel de pedido del
  tipo. La alerta de "comprar gasolina" también es por tipo.
- Con varios tambos de la misma gasolina, el **descuento automático por prueba** sale de un
  tambo (no de un total anterior), y entre tambos del que está **Abierto**.
- La ronda de lectura recorre los tambos por posición; un total anterior solo si su tipo todavía
  no tiene tambos.
- El formulario de tambo (⛽ Combustible) suma el **tipo de gasolina** y el estatus **Vacío**.

### Para desarrollo
- `js/cuarto.js` sirve a los dos cuartos: `INV_FUEL_ROOM_LAYOUT` (con `item: 'drum'`,
  `codeSep: '-'`, `marks` para el drenaje y `pallet`/`base` por zona), `_invRoomL()` /
  `_invRoomWhich()` / `invRoomSwitch()`; `uiPref('roomWhich')` y `uiPref('roomCamFuel')`.
- `invRoomParseCode`/`invRoomCode` aceptan separador ("T1-2"); `invRoomExplodeOffset` abre a lo
  largo de la fila del frente en cualquier dirección (con filas en x, idéntico a 3.10.0).
- Posición de un tambo = `tank.pos`; tipo = `tank.typeId` → `invState.fuelTypes`
  (`{id, name, color, regulation, reorderLevel, updatedAt, deleted}`). `invFuelTypeOf`,
  `invFuelTankLevel` y `invFuelTypeTotals` son PURAS y son LA definición del tipo, del nivel y
  de los totales. Escritores: `invFuelTankCreate`, `invFuelMove`, `invFuelSetStatus`,
  `invFuelSetType`, `invFuelTypeSave`, `invFuelTypeDelete` (deja marca).
- Sync: `invFuelTypesUnion` (PURA, simétrica, gana `updatedAt`) en `merge_all`/`new`;
  `invFuelTypesNewTo` en `hasWork` y `_fbLocalHasExtras`; `fuelTypes` en la lista de
  preservación de `_fbPullSeed`, en la huella y en `_fbPullLocalScore`. Los tipos sembrados
  tienen id estable (`invFuelTypeSeedId`): dos equipos no los duplican.
- `tank.legacyTotal` (`invFuelIsLegacyTotal`, marcado una vez por `_invFuelLegacyMark`): total
  anterior. `invFuelTypeTotals` lo usa solo si el tipo no tiene tambos (`fromLegacy`) y devuelve
  `usage` (`invFuelTypeWeeklyUsage`, toda la historia del tipo). `invConsumablesReportRows().fuel`
  es por tipo; el nivel de pedido vive en el tipo.
- `invInstalledCylinders(gases, {wallZones, parse})` (PURA) es LA definición de "instalado" y de
  "hay stock del mismo" (`invGasConsumableKey`). `digestInventory(inv)` la compone con
  `invFuelTypeTotals`; `tools/daily-digest` lee `inventory/current` y `tools/digest-env` carga
  `inventory.js` y `cuarto.js`.
- Pruebas: `tests/gasolina.node.js` (72), `tests/digest.node.js` (90) y `tests/v3110.e2e.js`
  (1440×950 y 427×840).

## 3.10.0 — El cuarto de gases en 3D (2026-10-19)

### Nuevo
- **Consumibles → 🗺️ Cuarto** (ahora en la barra principal, ya no en ⋯ Más): el cuarto de gases
  dibujado como es, visto en 3D o desde arriba. Pared izquierda **A** (12), fondo **B** (4),
  pared derecha **C** (12), buffers **E** y **F** (6 por lado + 2 grandes), diablito **G** (2) y
  el cuartito de inflamables (**D** conectados, **H** sin conectar), con sus cuatro puertas.
- Cada cilindro está en su posición. Los **conectados a la pared** son una **barrita de nivel**:
  verde arriba de la mitad, **amarilla** a la mitad o menos, **anaranjada** en bajo (≤ 30 %) y
  **roja** en crítico (≤ 15 %), con el % en su etiqueta y la tapa del mismo color (se lee aunque
  la fila se vea a lo largo). Los críticos, vencidos y por pedir llevan un marcador encima.
- En los **buffers, el diablito y los sin conectar** no hay barrita: la tapa lleva el color de
  **Lleno** (90 % o más, o nuevo sin lecturas), **a medias**, **Vacío** o **Vencido** — uno que
  se guardó a medias no se presenta como lleno. En la vista general no llevan etiquetas sueltas
  (en 3D se encimaban): el **recuadro de cada zona las resume** ("E · 6/14 · 4 llenos · 1 a
  medias · 1 vacío"; en una pared, "2 críticos · 1 bajo").
- **Todo en un tablero**: el cuarto ocupa la pantalla y la página se acomoda sola para verlo
  completo. Arriba, **una sola fila** con los indicadores, las zonas (**🔭 · A · B · … · H**),
  📥 Recibir y ▦ Retícula; la cámara a un lado; abajo la leyenda y **⚠ Atención**, que abre la
  lista de lo bajo, vencido o por pedir y de lo que no se ve en el plano.
- **La lectura en una ventana flotante** junto al cilindro tocado: nivel, % y psi, el campo de
  la lectura con **Guardar**, el estatus y Mover / Ficha / Editar; consumo, vigencia, ciclo y
  últimas lecturas plegados en **Más**. Si se mueve la vista, la ventana lo sigue; en el
  teléfono sale abajo.
- **Entrar a una zona**: tocar su recuadro o su botón hace que la cámara **vuele en el mismo
  3D** hasta quedar de frente; lo demás del cuarto se desvanece mientras se vuela y, al llegar,
  aparecen **los datos grandes** debajo de cada cilindro (código, nombre, %, psi, control; en un
  buffer, Lleno / Vacío). Un **buffer se abre**: su fila del fondo se desliza a un lado y los 14
  quedan en una sola fila de frente, como una pared; al salir se vuelve a cerrar.
  **← Vista anterior** regresa volando, **‹ ›** pasa a la zona vecina, ⌂ y Esc también salen.
  En el teléfono se acerca más (pocos cilindros a la vez) y el resto se recorre deslizando.
- **Moverlo**: con el ratón se arrastra; con el dedo se mantiene presionado y se arrastra; o se
  toca **↔ Mover** y luego la posición libre. Tocar una posición libre de una pared ofrece
  **acomodar ahí** lo que está en recepción.
- **Recepción obligatoria**: un cilindro nuevo (📥 Recibir cilindro) solo puede llegar al
  **diablito o a un buffer**, propone el primer lugar libre del diablito y queda **En almacén**.
- Arriba, recuadros con **conectados, en recepción, bajos, por pedir, vencidos y leídos hoy**;
  tocar uno resalta esos cilindros en el plano.
- La vista se **acerca, gira, inclina** o pasa a **plano** con los botones; ⌂ vuelve a la vista
  inicial. Se recuerda en cada equipo. En el teléfono arranca en plano.
- Debajo, la lista de lo que necesita atención y de lo que **no se ve en el plano** (sin
  posición, posición repetida, zona que no existe), para corregirlo con ↔ Acomodar.
- La retícula de tarjetas de antes sigue a un toque (▦ Retícula).

### Arreglado
- Mover un cilindro **no quedaba en el historial de cambios**; ahora sí, con antes y después.
- Una zona de **dos letras** guardaba la posición del cilindro como vacía.

### Para desarrollo
- `js/cuarto.js` (prefijo `invRoom*`), cargado después de `inventory.js`. **`INV_ROOM_LAYOUT`** es
  LA definición de dónde está cada zona en el cuarto (horneado, como `CSV_CONFIGURATIONS`); el
  número de posiciones sigue siendo `invState.zones[].slots` y la posición sigue siendo
  `gas.zone`. El plano no guarda nada propio.
- **`invRoomLevelTone`** (semáforo de los conectados) usa los umbrales de `invGasLevel` para
  bajo/crítico; el amarillo (`INV_ROOM_HALF_PCT` = 50) es solo visual, no alerta.
  **`invRoomStockTag`** es la etiqueta de los no conectados (`INV_ROOM_FULL_PCT` = 90).
- Entrar a una zona: `invRoomFocusCam` (LA cámara de frente: gira a `zone.face`, baja la
  inclinación y encuadra; en pantalla angosta se acerca más), `invRoomCamLerp` (vuelo por el
  camino corto), `invRoomExplodeOffset` (el buffer abierto en una fila), `invRoomZoneSummary`
  (el resumen del recuadro). Es la MISMA escena de principio a fin: no hay dibujo aparte. La
  cámara de una zona no se guarda como preferencia; "vista anterior" es la de antes de entrar.
- Fluidez medida: escritorio 60 cuadros/s; teléfono con CPU 2× ~30 y 4× ~15. Durante el vuelo
  lo que se desvanece va en versión ligera y no se fuerza recálculo de diseño.
- Puras (`tests/cuarto.node.js`): `invRoomScene` (LA escena: posición de cada código, ocupante y
  lo que no cabe, con motivo), `invRoomZoneSlots`, `invRoomParseCode`, `invRoomProject` (LA
  proyección: giro `az`, inclinación `el`), `invRoomSceneSVG`, `invRoomKpis`,
  `invRoomLifecycle`, `invRoomReceptionZones`, `invRoomNearestSlot`, `invRoomCamNormalize`.
- Los escritores son los de siempre: `invAddReading` (origen `cuarto`), `invDropCylinder`
  (ahora con `authRequire`, auditoría `gas_moved` y devuelve si movió) y **`invGasSetStatus`**,
  nuevo: LA forma de cambiar el estatus de un cilindro fuera de su formulario.
- `invZonePosition(code)` reemplaza a `code.slice(1)` / `substring(1)`.
- Preferencias por equipo (no se sincronizan): `uiPref('invMapView')`, `uiPref('roomCam')`,
  `uiPref('roomLabels')`.
- Lo decorativo del SVG lleva `pointer-events: none`: el muro de frente se pinta encima de los
  cilindros y se quedaba con el toque.
- E2E: `tests/v3100.e2e.js` (1440×950 y 427×840, con toques reales vía CDP).

## 3.9.1 — El F05 dice la revisión de su fecha (2026-10-15)

### Arreglado
- La **Hoja COP15-F05** imprime la **revisión del formato vigente el día de la prueba**, no la
  de hoy. Una prueba anterior al **4 de mayo de 2026** sale con **Revisión: 7 · Emission date:
  28-11-2025**; desde ese día, **Revisión: 8 · 04-05-2026**. Desde 2.1.2 todas decían
  Revisión 8, también las de antes. El resto de la hoja no cambia (entre la 7 y la 8 solo
  cambió el encabezado).
- El día que cuenta es el más antiguo de la hoja (recepción, preacondicionamiento, prueba,
  firma del liberador o archivado). Una firma capturada después en Historial → Completar no
  mueve la fecha.

### Para desarrollo
- `F05_REVISIONS` (cop15.js) es la lista de revisiones `{rev, since, emission}`; una revisión
  nueva = una entrada al final. `f05RevisionFor(día)` (PURA) es LA definición de qué revisión
  lleva una hoja y `f05RefDay(vehicle)` el día con que se elige. Antes de la primera revisión
  registrada se usa la más vieja conocida.
- `tests/f05.e2e.js` verifica Rev 8 / Rev 7 sobre el PDF real; la huella aprobada no cambió.

## 3.9.0 — Training (2026-10-15)

### Nuevo
- Pruebas → Alta: propósito **Training** en **Otras actividades**.
- En Operación, un Training pide solo:
  - la **fecha de la prueba**;
  - **Errores**, **Violations** e **IWR (%)**;
  - **¿Se midieron gases?** Si la respuesta es Sí, pide **Fuel Economy** (km/L, mpg o
    L/100 km) y **CO₂** (g/km o g/mi).
- No pide operador: la sesión ya registra quién lo hizo. Para pasar a "Listo para liberación"
  tienen que estar esos datos (FE y CO₂ solo si se midieron gases).
- Liberación, Aprobación e Historial → Completar muestran y corrigen esos mismos datos.

### Cambió
- En una prueba de formato simple (OBD II, Correlación, Investigación, Training), el bloque de
  Operación ya viene abierto: es el único que tiene.

### Lo que un Training NO hace
- No entra al plan semanal ni acredita el REQ o la cobertura.
- No va al CoP ni al Control SPC: su FE y su CO₂ no son resultados verificados.
- No lleva Hoja COP15-F05.

### Para desarrollo
- `TRAINING_PURPOSE` / `isTrainingPurpose` (app.js). Formato simple (`isEmissionsPurpose` es
  false), y queda FUERA de `TP_PURPOSES_VALID` a propósito: así no deja evidencia en
  `testedList` ni crédito en el plan.
- Datos en `testData.simple.training = {errors, violations, iwrPct, gases:'yes'|'no', fe, feUnit,
  co2, co2Unit}`. Vacío es `null`, nunca 0. Nunca en `gasResults`.
- `TRAINING_REQUIRED_FIELDS` (con `when` para FE/CO₂) es lo que elige `histCompleteFields` y lo
  que valida "Listo para liberación". `validatePdfCompleteness` (formato simple) y
  `opcards.js` ya leen `histCompleteFields`.
- `trainingFromForm` / `trainingFormFill` / `trainingGasesToggle`; `trainingSummaryHTML`
  (PURA) pinta el resultado.
- `tests/v390.e2e.js` (Chromium). CASCADE 4.9.0.

## 3.8.0 — Corregir pruebas de OBD II y otros formatos simples (2026-10-15)

### Nuevo
- Pruebas → Historial: una prueba archivada de **formato simple** (OBD II, EO, ND… todo lo que
  no es de emisiones) a la que le falta la fecha, el operador o la firma ahora muestra
  **📝 Completar** y se llena ahí. El modal pide solo lo de ese formato: operador, fecha y hora
  de la prueba y la firma de quien la liberó. No lleva gases, checklist ni Hoja COP15-F05.
- Menú **⋯** de una prueba archivada: **📝 Corregir datos de la prueba**, aunque no le falte
  nada. Lo ya guardado sigue 🔒: cambiarlo pide razón y firma, y queda en el historial de
  cambios y en la auditoría.

### Arreglado
- Una prueba de formato simple archivada no se podía corregir por ningún lado: Operación ya no
  edita archivados, y Completar solo existía para emisiones.
- El Historial decía "sin fecha de prueba" en las pruebas de formato simple aunque tuvieran fecha:
  la buscaba en el campo de emisiones.

### Para desarrollo
- `SIMPLE_REQUIRED_FIELDS` es el descriptor del formato simple (como `PDF_REQUIRED_FIELDS`) y
  `histCompleteFields(v)` elige cuál usar; lo leen `validatePdfCompleteness`, el modal Completar
  y su guardado. `histRowFacts` cuenta faltantes del formato simple en archivados y por aprobar.
- `vehicleTestDate` cae a `testData.simple.datetime`. El calendario del Plan
  (`tpCalendarTests`) no cambió: sigue leyendo solo `testDatetime`.
- `tests/v380.e2e.js` (Chromium). CASCADE 4.8.4.

## 3.7.1 — Re-test: el ICMS se llena solo (2026-10-14)

### Cambió
- Pruebas → Alta: al teclear un VIN que ya tiene una prueba archivada, el bloque **Datos de
  homologación** se llena **solo** con la Work Order, f0, f1, f2, TM, MR y CO₂ de esa prueba, en
  cuanto la configuración es de Europa. Ya no hace falta tocar **Copiar config** para eso (el
  botón sigue copiando la configuración).
- Nunca pisa lo que ya tecleaste, cargaste del ICMS o elegiste del catálogo.
- **Quitar** vacía lo copiado y no lo vuelve a poner para ese VIN. Si cambias el VIN, lo copiado
  del VIN anterior se retira.

### Para desarrollo
- `homoAltaAutoPrev()` corre en `homoAltaSync` (cada cambio de la cascada) y el listener del VIN
  llama a `homoAltaSync` en cada tecla. `_homoAltaPrev` guarda el `vin`; `_homoAltaPrevOff`
  recuerda el VIN al que se le quitó. `homoAltaPrevRemove` / `homoAltaPrevActive`.
- `v7CopyArchivedConfig` ya no llena el ICMS: solo lo reporta.
- `tests/v371.e2e.js` (Chromium): re-test, cambio de VIN, Quitar. CASCADE 4.8.3.

## 3.7.0 — Re-test: "Copiar config" también trae el ICMS (2026-10-14)

### Nuevo
- Pruebas → Alta: al teclear un VIN que ya tiene una prueba archivada, **Copiar config** ahora
  también llena el bloque **Datos de homologación** (Work Order, f0, f1, f2, TM, MR y CO₂) con
  los de la prueba anterior de ese VIN, si la configuración es de Europa. Mismo VIN = misma unidad
  y misma Work Order, así que ya no hay que volver a cargarlo.
- El bloque dice de qué prueba salió (fecha, WO, archivo). La Work Order de un VIN no cambia
  nunca, así que el ICMS de un re-test es siempre el mismo. Cargar un ICMS a mano sigue
  funcionando y reemplaza lo copiado.
- Lo que cambies a mano después de copiar queda anotado ("difiere de la prueba anterior").

### Arreglado
- Copiar config tomaba la configuración de la **primera** prueba archivada del VIN; ahora toma la
  más reciente.

### Para desarrollo
- `homoPreviousFichaForVin(vehicles, vin)` (PURA): la prueba archivada más reciente del VIN con
  coeficientes. `homoAltaFromPrevious(vin)` llena el Alta y deja `_homoAltaPrev`;
  `homoAltaCollect` guarda `source: 'retest'`, `fromVehicleId`, `prevSource` y `edited`, y
  conserva WO / archivo / `vinCheck` de la ficha anterior. Elegir del catálogo, cargar un ICMS,
  Quitar o limpiar el Alta lo olvidan.
- CASCADE 4.8.2.

## 3.6.0 — Instrumentos en calibración (2026-10-13)

### Nuevo
- Consumibles → Equipos: **🚚 En calibración** en los instrumentos vencidos o por vencer. Se
  captura la fecha de envío, el regreso esperado (opcional) y el proveedor.
- Mientras está fuera sale como **En calibración** (azul, filtro propio) y deja de contar como
  vencido en alertas, HOY y el resumen. Si pasa la fecha de regreso esperada, avisa.
- Al volver: **✅ Calibrado** termina el envío solo; **↩ Regresó** si regresó sin calibrar.

### Para desarrollo
- `invCalStatus` devuelve `encalibracion` (con `late`) si hay `eq.calOut`; escritores
  `invCalSendOut` / `invCalBack`; `_invApplyCalibration` lo limpia. Sync: `_fbMergeEquipCalOut`.

## 3.5.0 — Resumen al inicio y al final del turno (2026-10-13)

### Cambió
- El resumen sale al inicio (7:00) y al final del turno (16:00, "cierre de turno" en el asunto),
  una sola vez cada uno. Se intenta cada 5 min de 7:00 a 8:00 y de 16:00 a 17:00; en cuanto sale,
  las siguientes corridas de ese turno se detienen sin enviar nada.
- El aviso de plan aceptado sale junto con el resumen.

### Para desarrollo
- `digestSlotDue(lp, state)` (PURA, digest.js); `digest/state.lastDigestSlot`.
- `tools/digest-check.node.js`: verificador que solo lee `digest/state` antes del envío.

## 3.4.0 — Versión propia de CASCADE (2026-10-13)

### Nuevo
- Cascade muestra su versión real (**4.8.1**) en lugar del "v1.0615" fijo. Al tocarla se ve su
  historial; también está en Datos → Sistema.

### Para desarrollo
- `CASCADE_VERSION` / `CASCADE_VERSION_HISTORY` (app.js). Ver CLAUDE.md → Versionado.

## 3.3.0 — Imprimir las hojas F05 en lote desde el Historial (2026-10-12)

### Nuevo
- **Historial → ☑ Seleccionar todas**: marca todas las pruebas que pasan los filtros, también
  las de otras páginas y las de grupos plegados. Vuelve a tocarlo para quitarlas.
- **🖨️ Imprimir F05**: arma **un solo PDF** con la hoja COP15-F05 real de cada prueba
  seleccionada —o de todas las que se ven, si no hay selección— y abre el diálogo de impresión
  del navegador. También ofrece **⬇ Descargar PDF**.
- Antes de imprimir dice **cuántas salen y cuáles no, y por qué** (formulario o checklist
  incompleto, prueba histórica, propósito que no es de emisiones). Ninguna hoja sale a medias:
  las incompletas se completan en 📝 Completar y después ya se imprimen.
- La impresión o descarga en lote queda en el historial de cambios.

### Cambió
- El botón "PDF seleccionados" anterior armaba una página resumida que **no** era el F05; lo
  reemplaza Imprimir F05. El que imprime la tabla del Historial ahora dice **🖨️ Tabla**.

### Para desarrollo
- **`f05Readiness(v)` es LA definición de "puede emitir su F05"** (histórico, propósito,
  `validatePdfCompleteness`, checklist). La usan `generateCOP15PDF` y el lote.
- `generateCOP15PDF(id, {returnDoc, silent, intoDoc, intoDocHasPages})` agrega la hoja a un
  documento ya abierto; numera solo sus propias páginas y envuelve `doc.text` una sola vez por
  documento (`doc._f05RawText`). Sin `intoDoc` la salida es idéntica (huella del F05 sin cambio).
- `histPrintPlan(vehicles)` (PURA) reparte en imprimibles y omitidos. Se imprime con un
  `iframe` oculto sobre un `blob:`; si el navegador no deja, se abre el PDF o se descarga.
- Se retiraron `batchPDFExport`, `_doBatchPDF` y `_renderVehiclePDFPage`.
- `tests/v330.e2e.js`.

## 3.2.2 — Firmas del F05 en pruebas capturadas después (2026-10-12)

### Cambió
- En una prueba **anterior al checklist** (capturada en la plataforma después de realizada), la
  hoja F05 ya no imprime la fecha y hora de cada firma: el **liberador** sale sin fecha y el
  **aprobador** con **"Registro en plataforma: dd/mm/aaaa"**, sin hora. La fecha de la prueba
  sigue en el encabezado de la hoja.
- Las pruebas normales no cambian (fecha y hora en las dos firmas). Las horas exactas de cada
  firma siguen en la línea de tiempo y la auditoría de la plataforma.

### Para desarrollo
- `generateCOP15PDF` decide con `releaseIsBeforeChecklist(v)` (el mismo criterio del checklist
  asentado solo). `_pdfDayDMY(iso)` (PURA) da el día local `dd/mm/aaaa`.
- Huella del F05 regenerada: solo cambian las dos líneas de fecha de las firmas (el vehículo de
  referencia es anterior al checklist).

## 3.2.1 — El checklist del F05 ya no sale en blanco en pruebas completadas después (2026-10-12)

### Arreglado
- Una prueba **anterior al checklist** (antes del 22 sep 2026) que se archivó tarde o se
  completó en **Historial → 📝 Completar** imprimía la hoja F05 con la columna
  **Confirmación vacía**: los 5 objetos a retirar (KDS con VCI, CARDAQ, Control Remoto, Radio,
  GSI) y la evidencia (STARS VETS, OBFCM, Coast/Down). Pasaba, por ejemplo, con una prueba de
  febrero archivada en octubre, o al capturar en Completar la firma del liberador (que lleva la
  fecha de hoy). Ahora se toma la fecha **más antigua** entre la prueba, la firma del liberador y
  el archivado, y esas filas se asientan como en las demás pruebas viejas: **Retirado / Adjunto**,
  y **No aplica** según la región. El pie del PDF sigue declarando que se asentó
  retroactivamente.
- Una firma capturada en Completar ya no cambia la fecha de liberación de la prueba.
- **Historial → 📝 Completar no pedía el checklist**: el botón solo aparecía por campos del
  formulario, así que una prueba con el formulario completo nunca dejaba llenarlo. Ahora el
  checklist también cuenta.

### Nuevo
- En Completar, las filas asentadas solas (prueba anterior al checklist) se pueden **confirmar**
  tocando su opción, o todas con **✔ Confirmar todo como está**. Lo confirmado queda guardado a
  nombre de quien lo hizo, en la línea de tiempo y la auditoría. OBFCM y Coast/Down siguen siendo
  **solo de Europa** (fuera de Europa: No aplica, sin editar).

### Cambió
- El pie de la hoja F05 ya **no** dice "Checklist de liberación asentado retroactivamente". El
  registro sigue en la app: Completar marca qué filas se asentaron solas y la línea de tiempo y
  la auditoría guardan lo confirmado. La huella del F05 se actualizó por este cambio (solo esa
  línea del pie).
- Un archivado **nuevo** con el checklist incompleto ya no genera un F05 con huecos: el botón
  PDF dice qué filas faltan y que se completan en Historial → 📝 Completar.

### Para desarrollo
- `releaseIsBeforeChecklist(v)` usa la fecha más antigua de `testData.testDatetime`, la firma
  del liberador **sin `retro`** y `archivedAt`, y solo aplica a `pending-approval`/`archived`
  (en Liberación nunca se asienta nada solo).
- `histRowFacts` suma al conteo de Completar las filas del checklist vacías (`miss`) y las
  asentadas solas (`soft`). `histChecklistSet` CONFIRMA una fila asentada sola al elegir su mismo
  valor; `histChecklistConfirmAll` confirma todas.
- `generateCOP15PDF` rechaza (salvo `silent` sobre archivado y `returnDoc`/`returnBase64`) si
  `releaseChecklistRows(v).missing` trae filas además de la F05.
- `tests/v321.e2e.js` reproduce el caso real y verifica el texto impreso en el PDF; la huella del
  F05 (`tests/f05.e2e.js`) no cambia.

## 3.2.0 — México se juzga con la NOM-042 C-VP (2026-10-11)

### Cambió
- Los vehículos de **México** salen en el sistema como **EURO-5** porque así los arma la
  empresa, pero su regulación es la **NOM-042-SEMARNAT C-VP**. Desde esta versión se juzgan
  con ella: **CO 2.11, NOx 0.068 y NMHC 0.047 g/km**; el **THC** se captura como informativo.
  Los demás vehículos EURO-5 siguen con los límites normales.
- Se compara el **valor crudo** del reporte, sin factor de deterioro ni incertidumbre (lo del
  reporte de certificación es otro cálculo). Se sigue tecleando en g/mi, con g/km como opción.
- Liberación lo dice: "Comparando contra NOM-042 C-VP (regulación de México; el alta dice
  EURO-5 porque así se arma)".
- La hoja **F05** y la aprobación citan la norma con la que **se juzgó**. Una prueba liberada con
  EURO-5 antes de esta versión se sigue citando y juzgando como EURO-5.

### Nuevo
- Si los límites publicados del laboratorio no traen la NOM-042 C-VP, la app usa los suyos y
  **Datos → Regulaciones** muestra una tarjeta para agregarla a los perfiles, para poder editarla
  y que quede publicada para todos.

### Para desarrollo
- `LAB_REGION_CAPTURE.MEXICO.regulation = {from: ['EURO-5'], to: 'NOM-042 C-VP'}` y
  `labRegionRegulation(regAlta, región)` (PURA). `_libGetVehicleRegulation` la aplica después de
  la elección manual (`regulationOverride`) y antes del dato del alta. La regulación del alta
  sigue siendo la identidad: familias, CoP y plan no cambian.
- `labRegionBuiltinProfile(nombre)`: copia del perfil de fábrica que una regla necesita.
  `getRegulationProfile` cae a ella cuando el conjunto del laboratorio no lo tiene (con límites
  compartidos, los perfiles de fábrica nuevos no se reinyectan; 2.7.0).
- `_libJudgedRegulation(vehicle)`: la norma del perfil congelado, o la vigente. Es la que se cita
  en el PDF y en la aprobación.
- Con regla de región, el selector "Unidad del reporte" aplica a todos sus gases, también a los
  informativos (THC).
- `pnRegBuiltinMissingHTML` / `pnRegAddBuiltin` (panel.js).
- `tests/gases.node.js` (+8) y `tests/v310.e2e.js` (ampliado: NOM-042, conjunto publicado sin el
  perfil y la tarjeta de Regulaciones).

## 3.1.0 — Vehículos de México: 4 gases en g/mi (2026-10-11)

### Cambió
- En los **vehículos de México** (región MEXICO), aunque la regulación diga **EURO-5**, la
  captura pide **únicamente CO, THC, NOx y NMHC**, y **en g/mi**, que es como viene su reporte.
  Aplica en Liberación, en Aprobación, al adjuntar VETS, en las pruebas históricas y en
  Historial → 📝 Completar.
- Los **límites son los mismos de EURO-5**, solo se muestran convertidos a g/mi: CO 1.609,
  THC 0.161, NOx 0.097, NMHC 0.109. Lo que se guarda sigue en g/km y el PASA / FALLA es el mismo.
- La hoja **COP15-F05** de un vehículo de México imprime los resultados y el límite en g/mi.
  La de Europa no cambia.
- Una prueba de México que ya tenía otro gas capturado (por ejemplo CO₂) lo conserva: la
  evidencia no desaparece.

### Nuevo
- Selector **"Unidad del reporte: g/mi | g/km"** en esos vehículos, con g/mi de omisión. Al
  cambiarlo, el número tecleado se relee en la otra unidad y el estado se recalcula. La unidad
  que usó el liberador queda congelada con la prueba, así que el aprobador arranca en la misma.

### Para desarrollo
- `LAB_REGION_CAPTURE` (app.js) es LA regla de captura por región; `regProfileForRegion(perfil,
  región, valores)` (PURA) la aplica: gases de la regla + los ya capturados, `captureUnit` de la
  región y `regionCapture` en el perfil. Un perfil que ya trae `regionCapture` (congelado tras
  3.1.0) pasa tal cual. `gasUnitChoices(perfil, gases)` (PURA) da las unidades del selector.
- `_libCaptureProfileFor(vehicle)` (cop15.js) es el perfil de CAPTURA (Liberación, envío, VETS);
  `_libGasProfileForVehicle` aplica la misma regla a lo ya liberado. `historico.js` también.
- El selector de Liberación/Aprobación vive por contenedor (`_libCapOverride`,
  `_libCapUnitFor(g, contenedor)`), solo cambia los gases con límite y se reinicia en cada
  pintado. `libGasUnitChange` actualiza en su lugar (repintar borraría las notas de arriba).
  `submitToApproval` congela `_libProfileWithCapUnits(...)`, y `_libGasProfileSnapshot` guarda
  `regionCapture`.
- `tests/gases.node.js` (+11) y `tests/v310.e2e.js`.

## 3.0.2 — Completar pruebas anteriores en mg/km (2026-10-11)

### Arreglado
- En **Historial → 📝 Completar**, los resultados de emisiones faltantes se pedían en la unidad
  del límite (g/km), mientras que el reporte de Europa trae mg/km y en Liberación ya se tecleaban
  en mg/km. Era fácil escribir "250" de CO pensando en mg/km y que se guardara como 250 g/km.
  Ahora se teclean igual que en Liberación: en mg/km, con el límite convertido a la vista
  (CO 1000, THC 100, NOx 60, NMHC 68), y se guardan en g/km como siempre.

### Nuevo
- Un selector **"Unidad del reporte: mg/km | g/km"** arriba de esos gases, por si algún reporte
  viene en la otra unidad. Al cambiarlo, el PASA / FALLA se recalcula con el número tecleado.

### Para desarrollo
- `_histGasCaptureUnit(g, vehicle)`: la unidad de captura del perfil de la prueba; si el perfil
  congelado no la trae (se liberó antes de configurarla), la del perfil vigente de su regulación
  para el mismo gas y la misma unidad guardada. Solo presentación.
- `_histGasStoredValue(input)` convierte lo tecleado (`data-gcap` → `data-gunit`) con `gasConvert`;
  lo usan el estado en vivo (`histGasInput`) y el guardado (`histSaveCompleteModal`).
  `_histGasUnitChoices` ofrece g y mg de la misma distancia (km o mi), o nada si se mezclan.
- `tests/v302.e2e.js` (1920×1017 y 427×840).

## 3.0.1 — Almacenamiento: sin el falso 127% y con la mitad de espacio libre (2026-10-09)

### Cambió
- El **"Historial de fusiones"** era casi la mitad del almacenamiento del equipo (1.43 MB de 3.19 MB
  en la estación del laboratorio). Casi todo era una sola cosa: la copia completa de los datos que
  se guarda para poder **deshacer la última fusión**, y que se reescribe cada vez que el equipo se
  conecta. "Liberar regenerables" la borraba, pero volvía en el siguiente arranque. Ahora esa copia
  se guarda en el espacio grande del navegador (IndexedDB, el mismo donde ya viven los respaldos
  automáticos) y no cuenta contra los 5 MB. Deshacer sigue funcionando igual. En esa estación el
  uso baja de ~64% a ~35%.

### Arreglado
- Al abrir la app salía **"Almacenamiento al 127%. Considere purgar datos antiguos."** en equipos
  que en realidad van a la mitad de su espacio. Un porcentaje mayor a 100 es imposible: si el
  equipo se pasara del límite, el navegador ya no dejaría guardar. Ese aviso medía con una fórmula
  vieja que contaba cada letra como dos bytes contra un límite de 5 MB, o sea el doble de lo real.
  Ahora solo avisa la medición de **Datos → Sistema** (la misma que lista qué ocupa cada cosa), y
  solo a partir del 90%.
- La barra de "Backup & Almacenamiento" usa esa misma medición y ya no se sale de su caja.

### Para desarrollo
- Se retiró `_getLocalStorageUsage` (longitud × 2 contra 5 MiB) y el chequeo de arranque que la
  usaba. **`pnStorageScan()` es LA definición del uso de almacenamiento (v18.1)**: el aviso de
  arranque es el de `storageHousekeeping()` y `renderBackupStatus` lee `pnStorageScan()`. No volver
  a medir localStorage por fuera.
- La foto de `fbMergeExecute` va a IndexedDB (`kia_emlab_merge_undo`, un solo registro `'last'`
  con el `id` de su fusión): `_fbMergeSnapPut/Get/Delete`. En la bitácora el registro lleva
  `snapshotIn: 'idb'`; sin IndexedDB la foto vuelve a la bitácora (comportamiento anterior).
  `_fbMergeMoveInlineSnapshot` (desde `fbMergePurgeOldSnapshots`, al arrancar) mueve la foto que
  traiga un equipo anterior y solo la quita de localStorage cuando ya quedó guardada allá.
  `fbMergeUndo` lee la foto por `id`: una que no corresponda al último registro no se usa.
- `tests/v301.e2e.js`.

## 3.0.0 — Una sola nube, una sola señal (2026-10-09)

Es MAYOR porque deja de escribirse la copia completa de vehículos de la nube: un equipo anterior
a 2.9.0 ya no recibe cambios de Pruebas. Los equipos con 2.9.0 o más nuevos (los dos registrados
el 9 de octubre) conviven sin problema.

### Nuevo
- **Alertas agrupadas.** Antes cada instrumento, cilindro o paso de proyecto era una alerta: el
  laboratorio vivía con "88 alertas" y 43 en rojo. Ahora las del mismo tipo son UN recuadro
  ("40 calibraciones vencidas · la más vieja hace N días") que se abre para ver la lista y
  lleva a su pantalla. La pestaña DATOS, el Pulso de HOY y el Resumen del laboratorio cuentan
  grupos.
- **¿Falta el F11?** Si más de la mitad de los instrumentos aparecen con la calibración vencida,
  el recuadro lo pregunta y ofrece importar el F11 más reciente.
- **Pendientes acumulados.** Calibraciones y mantenimientos vencidos y pasos de proyecto ya no
  inflan "Te toca": van en su propio bloque de HOY, con su total y la ronda que los resuelve.
  Siguen contándose en su categoría.
- La tarjeta de **Equipos** pide ponerle nombre a cada equipo.

### Cambió
- **El rojo es solo para lo que detiene una prueba o un resultado**: desacuerdo en el doble ciego,
  cilindro en nivel crítico, calibración vencida de un instrumento cuyo equipo detiene pruebas,
  vehículo escalado (la misma regla del resumen diario: más de 7 días sin aprobar) y la nube que
  ya no recibe un módulo. Calibraciones de otros equipos, consumo proyectado, SPC y vehículos
  detenidos pasan a ámbar; avisos menores en azul.
- **Se retiraron las copias completas** `cop15/current` (todos los vehículos en un documento,
  congelada desde que pasó de 1 MB) y `audit/current` (espejo del historial). Ya no se escriben,
  no se descargan al conectar (~1 MB por arranque) y no se escuchan en vivo. Los vehículos viajan
  uno por uno (2.9.0) y el historial evento por evento (2.6.0). Los documentos viejos se quedan
  en la nube, quietos.
- La tarjeta de **Capacidad** pierde la barra roja permanente y la del historial.

### Arreglado
- En Datos → Alertas y en el reporte exportado las **críticas salían al final**: el orden usaba
  `ORDEN[nivel] || 9` y CRITICA vale 0. Lo mismo en la lista de alertas del Dashboard Ejecutivo.

### Para desarrollo
- **`fbModuleDocRetired(col)` / `FB_RETIRED_DOCS`** (`cop15`, `audit`): `fbPush` de un módulo
  retirado no escribe — dispara su camino actual (`fbVehiclesSyncSoon` / `fbAuditFlushSoon`).
  **`fbPullCollections(enabled)`** (PURA) es la lista de lo que se lee al conectar. La cola
  offline descarta fotos de módulos retirados. El escucha en vivo ya no incluye cop15.
- **`pnAlertGroups(alerts, ctx)`** (PURA) es LA definición de los grupos; `PN_ALERT_KINDS`
  nombra cada tipo (`kind`), `pnAlertGroupCounts`, `pnAlertGroupsHTML` (PURA) y
  `pnActiveAlertGroups()`. `pnGetActiveAlerts` sigue devolviendo una fila por cosa (reporte
  exportado y HOY), ahora con `kind` y el nivel nuevo (`_pnAlert`). **`pnAlertLevelRank`** es la
  forma de ordenar por nivel.
- **`dashInbox(...).debt`**: las actividades con `debt` (`cal`, `mtto`, `proy`, `ronda-*`) no entran
  a "Te toca"; **`dashDebtSummary(debt)`** (PURA) las resume.
- `tests/v300.node.js`; `tests/vehsync.node.js` (fbPush retirado, lectura al conectar).

## 2.37.3 — Sin el falso aviso de "no se pudo subir cop15" (2026-10-09)

### Arreglado
- **Al abrir la app salía en rojo "No se pudo subir cop15 a la nube: ocupa 1014 KB y un
  documento admite 977 KB"** (#191), aunque los vehículos sí se estaban subiendo. Ese documento
  es la **copia completa** de vehículos que, desde 2.9.0, solo leen los equipos sin actualizar;
  cada vehículo viaja en su propio documento. El aviso salía porque la copia se intenta subir
  al conectar, unos segundos antes de que termine el primer ciclo de vehículos. Ahora no se
  avisa con un toast; si queda algún equipo anterior a 2.9.0, Datos → Alertas sigue diciendo
  que ese equipo ya no recibe cambios de Pruebas.

### Para desarrollo
- **`fbSizeBlockToast(col, vehActive, prevBlock, now)`** (PURA) decide el toast de un módulo
  que no cabe: nunca para `cop15` con vehículos por documento (ya no depende de
  `fbSync.vehPulled`), y a lo más cada 10 min para los demás. `tests/vehsync.node.js`.

## 2.37.2 — Re-ensayos del mismo VIN y el envío a aprobación que se perdía (2026-10-08)

### Arreglado
- **A veces había que enviar dos veces el mismo vehículo a aprobación** (#189). Al marcar el
  checklist o adjuntar VETS el equipo guarda y, a los pocos segundos, sincroniza con la nube.
  Si esa sincronización caía mientras el liberador firmaba "Enviar a aprobación", la fusión
  reemplazaba el vehículo por una copia nueva y la firma se guardaba en la copia vieja, que ya
  no era la del equipo: el vehículo seguía en Liberación, sin ningún aviso. Ahora la fusión
  actualiza el vehículo **en su lugar** y la firma escribe siempre en el vehículo vigente.
  Lo mismo en **Aprobar y archivar** (el doble ciego se vuelve a verificar si los valores del
  liberador cambiaron mientras se firmaba) y en **Historial → 📝 Completar**. Si mientras
  firmabas otro equipo cambió el vehículo de etapa, la app dice qué pasó y no guarda la firma.
- **Un re-ensayo del mismo VIN podía borrar la prueba archivada en los otros equipos.** La
  sincronización juntaba los vehículos solo por VIN, así que al dar de alta un re-ensayo, en el
  otro equipo se mezclaba con la prueba archivada de ese VIN y una de las dos desaparecía (y
  2.37.1 además la retiraba de la nube). Ahora un vehículo es **VIN + fecha de alta**: las
  copias del mismo registro se juntan y un re-ensayo es su propia prueba.
- **Un equipo con copias repetidas de un vehículo las re-subía a la nube** después de la
  limpieza de 2.37.1 (el VIN …184619 volvió a aparecer). Cada equipo junta ahora sus copias al
  arrancar; lo que apuntaba a la copia que se va (plan, evidencia) pasa a la que queda.

### Para desarrollo
- **`vehicleCopyKey(v)`** (app.js, PURA) = VIN + `registeredAt`: LA identidad de un vehículo en
  el sync (fusión, colapso, retiro, limpieza). `fbVehCollapseByVin` → **`fbVehCollapseCopies`**.
  `fbVehParseDocs` guarda la fecha de alta del documento (`info.reg`); sin ella no se retira.
- **`vehicleCollapseCopies()`** en `dedupeVehicleIds()` (+ `_vehicleIdRemapPlan`).
- `fbMergeExecute` aplica el ganador con **`fbAssignInPlace`**: nunca `db.vehicles[idx] = …`.
- **`cascadeVehicleAfterSign(ref, estado)`** (cop15.js): LA forma de retomar el vehículo al
  volver de una firma o de cualquier espera.
- La limpieza (`tools/vehicle-dedupe.node.js`) dice qué equipo y versión subió cada copia.
- Pruebas: `livesync` (firma abierta + fusión; re-ensayo entre dos equipos — los dos fallan con
  el código anterior) y `vehsync` (retiro/colapso/limpieza respetan re-ensayos; copias locales).

## 2.37.1 — Una copia por vehículo en la nube (2026-10-08)

### Arreglado
- **La nube acumulaba copias del mismo vehículo**: 82 documentos para 53 vehículos el 8 de
  octubre (19 VIN repetidos con distinto id). La app las juntaba al leer, así que en pantalla no
  se notaba, pero ocupaban espacio, inflaban lecturas y respaldos. Ahora cada equipo retira la
  copia superada de un VIN que ya tiene, y un equipo nuevo que recibe dos copias del mismo VIN las
  guarda como un solo vehículo (antes guardaba las dos). **Retirar no borra**: la copia se queda
  marcada con la referencia a la que la reemplaza.
- El resumen diario podía contar **un vehículo de más** que la pantalla de Pruebas (6 contra 5 en
  la primera prueba). La nube guarda un documento por vehículo y puede tener dos copias del mismo
  VIN o el documento de uno borrado; la app las junta y los retira, el resumen no lo hacía. Ahora
  sí, con las mismas reglas.

### Nuevo
- **Limpiar duplicados** (administración): Actions → "Avisos del laboratorio" → Run workflow →
  *Limpiar duplicados*: `revisar` muestra qué copia de cada VIN se queda y cuál se retira, sin
  escribir nada; `aplicar` lo hace.

### Para desarrollo
- **Causa**: la fusión por VIN se queda con una copia (y su id) y la otra nunca se retiraba; y
  `fbMergeAnalyze` metía como nuevos TODOS los documentos de un VIN que el equipo no tenía.
- `fbVehPushPlan(…, info)` devuelve `retires`: documentos vivos de la nube cuyo VIN (ahora en
  `kia_fb_veh_known.info[docId].vin`, de `fbVehParseDocs`) este equipo tiene bajo otro id.
  `fbVehWrites(…, retires)` los marca `deleted` + `supersededBy` con `updateMask` (el `json` se
  queda). Sin VIN conocido no se retira nada.
- `fbVehCollapseByVin(vehicles)` (PURA) junta las copias que trae cada pull (`_fbVehPull`), y
  `fbMergeAnalyze` hace lo mismo con lo nuevo. `digestCloudVehicles` la reusa.
- `fbVehDupPlan(docs, tombs)` (PURA) es la limpieza de una sola vez; la corre
  `tools/vehicle-dedupe.node.js` (cliente REST compartido `tools/fb-rest.js`).
- `digestCloudVehicles(docsVehicles, tombs)` (js/digest.js, PURA) arma la vista de la app:
  junta por VIN con `_fbMergeVehicle` y retira lo que `vehicleIsTombstoned` marca contra
  `cop15meta.deletedVehicles`. `tools/digest-env.js` carga esas funciones del código real
  (`fnSrc`, con soporte de funciones de una línea). El log de la vista previa/prueba lista los
  activos (VIN corto) para comparar con la pantalla.

Avisos del laboratorio: resumen diario, escalación y plan aceptado (2026-10-08)

### Nuevo
- **Resumen por correo, lunes a viernes a las 7:00.** Trae los vehículos activos del más viejo
  al más nuevo, con los días desde el alta y los días en la etapa actual (así se ve si está
  atorado con el liberador o con el aprobador), el conteo por etapa y los aprobados desde el
  último resumen (el lunes cubre viernes a domingo). El asunto ya dice lo importante:
  `EmLab · jue 8 oct · 12 activos · 2 escalados · falta plan 12–16 oct`.
- **Escalación.** Un vehículo con **más de 7 días** desde su alta sin aprobar sale arriba como
  escalado y el correo del jefe va **en copia** mientras haya alguno; cuando se aprueba deja de ir.
  Los días son naturales (incluyen fin de semana).
- **Plan de la semana siguiente.** El jueves el resumen avisa si todavía no está aceptado; el
  viernes confirma quién lo aceptó o insiste en que sigue pendiente.
- **Aviso de plan aceptado.** Cuando alguien acepta el plan de una semana llega un correo y una
  notificación con sus pruebas por día (se revisa cada hora, de 7:00 a 17:00). Si se desacepta y
  se vuelve a aceptar, llega como "Plan actualizado".
- **Avisos al teléfono**: por la app gratuita **ntfy** (suscribirse al tema del laboratorio) y por
  la propia plataforma (**🔔 Activar avisos aquí**; en iPhone, con la app instalada en inicio).
- **Datos → Sistema → 📬 Avisos del laboratorio**: destinatarios, correos de escalación, días para
  escalar y tema de ntfy (los cambia quien administra usuarios y queda en el historial), más
  **👁 Vista previa del resumen** con los datos del equipo.

### Cambió
- Aceptar un plan ahora guarda **quién** lo aceptó (lo dice el aviso).

### Para desarrollo
- `js/digest.js` es **PURO** salvo la tarjeta: `digestCompute` es LA definición del resumen,
  `digestVehicles` la de activos/escalados, `digestNextWeekPlan` la del plan siguiente (sobre
  `tpWeekPlanFor`) y `digestPlansToAnnounce` la de qué planes avisar.
- Lo envía `tools/daily-digest.node.js` desde `.github/workflows/daily-digest.yml` (cada hora,
  lun–vie, 13–23 UTC), cargando `js/` en un `vm` con `tools/digest-env.js` — el mismo entorno de
  `tests/digest.node.js`. Estado en `stations/KIA-EMLAB/digest/state`, ajustes en
  `settings/digest`, suscripciones en `pushsubs/{id}`.
- Secretos de GitHub: `FB_LAB_PASSWORD`, `SMTP_USER`, `SMTP_PASS`, `VAPID_PUBLIC`,
  `VAPID_PRIVATE`. Ver README → "Avisos del laboratorio — setup una sola vez".

## 2.36.0 — Solo cuentan las reglas del laboratorio (2026-10-07)

### Cambió
- **Solo cuenta para el plan lo que tiene regla en Plan → Reglas.** Antes una configuración sin
  regla caía a una regla escondida de 1 prueba por cada 1,000 unidades, así que todo el catálogo
  exigía pruebas. Ahora una configuración sin regla **no exige nada**: no entra al REQ, a la
  cobertura, al generador de la semana ni al Excel para auditoría. Con las reglas del laboratorio
  quedan fuera, por ejemplo, Canadá SULEV 30, Brasil, Europa EURO-5, General EURO-2/4/5 y los
  eléctricos de EE. UU., Canadá y General.
- Una regla de región con "Todas" cubre todas sus normas: **México / Todas** incluye sus
  eléctricos (120V) y **Medio Oriente / Todas** incluye EURO-2 y EURO-4.
- **El REQ de cada familia usa esas mismas reglas** (pruebas por cada N unidades), no la regla
  fija de lotes (3 por cada 5,000) que era igual para todas las normas. Sigue siendo un REQ por
  familia: la regla se aplica una vez al volumen de la familia, con mínimo 1 en cuanto hay
  producción. Si la familia junta regiones, solo cuenta el volumen de las que tienen regla (p. ej.
  CL4 SULEV 30: EE. UU. sí, Canadá no).
- **↺ Restaurar** en Reglas pone las seis reglas del laboratorio (EE. UU./SULEV 30 2 por 15,000 ·
  México 1 por 10,000 · Europa/PRE-EURO 7 3 por 7,500 · Australia 1 por 15,000 · General/EURO-6C
  1 por 10,000 · Medio Oriente 1 por 10,000), sin regla comodín. **+ Nueva** crea una regla que
  no cuenta hasta que se le pone ratio.

### Nuevo
- **🚫 Sacar del conteo** en cada familia (Plan → Familias): aunque su norma tenga regla, la
  familia deja de exigir pruebas. Pide motivo, queda en el historial de cambios y se ve en todos
  los equipos. **↩ Que cuente** la regresa. Cada familia dice con qué regla cuenta o por qué no.
- Plan → Reglas: las configuraciones que no cuentan, agrupadas por región y norma con sus unidades
  y un botón **+ Regla**; y la lista de familias fuera del conteo con su motivo.
- **Excel para auditoría → Projection**: columnas Rule, Tests y per units (amarillas) por familia;
  lo que no cuenta va en gris con "NOT COUNTED" y Tests = 0; la columna **Not counted** dice
  cuántas unidades del plan no entraron.

### Para desarrollo
- **`tpGetRule(cfg)`** ya no tiene un 1/1000 escrito a mano: sin regla devuelve `ratio: 0`,
  `_matchType: 'sin-regla'`. Orden: región+norma → región+Todas → Todas+norma → Todas+Todas.
- **`tpReqRuleFor(cfg)` es LA regla con la que una configuración cuenta**: `tpGetRule` + la
  exclusión de su familia (`_matchType: 'excluida'`, ratio 0). La usan `tpGetAnalysis`,
  `tpPriorityScore`, `_tpMakeItem`, `tpBuildFamilies`, el libro y la sugerencia del Alta.
  `tpGetRule` queda para mostrar qué regla empata (Reglas).
- `tpCalcRequired` / `tpFamilyRequired(vol, rate)` devuelven 0 con ratio 0. `tpFamilyRate(items)`
  (PURA) ignora lo que no cuenta; sin nada que cuente → `{ratio: 0, none: true}`.
- `tpBuildFamilies`: `f.reqVol` (lo que cuenta), `f.uncountedVol`, `f.noRuleCount`, `f.rate`,
  `f.reqStatus` (`cuenta` | `parcial` | `sin-regla` | `excluida`). `f.totalRequired =
  tpFamilyRequired(f.reqVol, f.rate)`.
- **`tpState.reqFamilies`** = `{[familyKey]: {excluded, at, by, reason}}`; `tpSetFamilyReqCount`
  (permiso `plan.manage`, motivo ≥ 5 para sacar, auditoría con antes/después). Volver a contar
  deja `excluded: false` (marca, no se borra). **`tpReqFamiliesUnion` (PURA, simétrica)** y
  `tpReqFamiliesNewTo` se usan en `_fbPullSeed`, `hasWork`, `_fbLocalHasExtras`, la fusión y la
  huella del módulo, como las marcas de planes borrados.
- Se retiraron `TP_COP_LOT_UNITS`, `TP_COP_LOT_TESTS` y `TP_COP_LOT_ROLLOVER`.
  `_tpAuditReqF(x, ratioRef, perRef)` = `IF(OR(x<=0,N(ratio)<=0),0,MAX(1,ROUNDUP(ROUND(x×ratio/per,6),0)))`.
- `tpSetFamilyOverride` ya no borra la entrada de la familia al quitar criticidad y fecha si
  le queda otro dato.
- Verificado: 1,965 fórmulas recalculadas en LibreOffice dan los valores de la app.
- Pruebas: `tests/calendario.node.js` (32).

## 2.35.1 — Historial: la fecha es la de la prueba (2026-10-07)

### Cambió
- La columna **Fecha** del Historial ahora es la **Fecha de prueba**: la que se le carga a la
  prueba (en Operación, o al adjuntar VETS), no el día en que el vehículo se dio de alta en el
  sistema. Ordenar, filtrar por año y mes, agrupar por mes y el Excel usan esa misma fecha.
- Una prueba que todavía no tiene fecha de prueba lo dice ("sin fecha de prueba", con su fecha
  de alta debajo) y, al ordenar por fecha, va siempre al final.
- El Excel trae las dos columnas: **Fecha de prueba** y **Alta**.

### Para desarrollo
- `vehicleTestDate(v)` (app.js, PURA) es el día de la prueba (`testData.testDatetime`,
  `'AAAA-MM-DD'` o `''`), la misma fecha del calendario (2.32.0). Se toma de la cadena, nunca
  por `new Date('AAAA-MM-DD')`.

## 2.35.0 — Revisar antes de subir: un equipo atrasado ya no sube solo lo que traía (2026-10-07)

### Nuevo
- **Revisión al reconectar.** Si un equipo lleva **más de 3 días** sin sincronizarse, al
  conectarse primero baja lo de la nube y después, en vez de subir lo que traía, muestra
  **"Revisar antes de subir"**:
  - los **VIN que la nube no tiene**, con modelo, estado y fecha de alta;
  - las **lecturas de Consumibles que la nube no tiene**, por cilindro o tanque; si son más
    viejas que la última de la nube, salen **desmarcadas** y avisadas ("3 semanas más vieja
    que la última de la nube… se recomienda no subirla").
- **Lo marcado se sube; lo desmarcado se borra de ese equipo** (con Deshacer en el aviso).
  "Todos" y "Ninguno" marcan la lista entera. Con los vehículos borrados se van también su
  evidencia en el plan y su consumo en ese equipo.
- **"Decidir después"** cierra la ventana; el equipo sigue sin subir y el indicador de
  sincronización dice **"⏸ revisar antes de subir"** (tocarlo reabre la ventana). La decisión
  queda en el historial de cambios.

### Cambió
- Mientras la revisión está pendiente, ese equipo **no sube nada de Pruebas, Plan, Consumibles
  ni CoP**. Lo de la nube sí baja, así que el equipo se pone al día antes de decidir.
- Un equipo al día no ve ninguna ventana, y lo capturado en la misma sesión nunca se pregunta.
  Un equipo atrasado que no trae nada propio tampoco ve ventana.

### Lo que no cubre
- **Solo protege a equipos con esta versión.** Uno con una versión anterior sincroniza antes
  de actualizarse; a un equipo guardado mucho tiempo conviene actualizarlo (o borrarle los
  datos) antes de abrirlo conectado.
- Lo que ya subió no se retira solo: se borra desde Historial (con marca, para todos los equipos).
- La revisión pregunta por vehículos y lecturas. Plan, CoP, calibraciones y cilindros
  editados se detienen mientras está pendiente y después se fusionan como siempre.

### Para desarrollo
- `fbReviewStaleness(lastOkAt, now, días)` y **`fbReviewModel(src)` (PURAS)** deciden si un
  equipo llega atrasado y qué se pregunta. `kia_fb_veh_known.lastOkAt` es la última
  sincronización completa (se toma de `watermark` en equipos anteriores a 2.35.0) y NO se
  actualiza mientras la revisión está pendiente.
- `fbReviewHolds(col)` detiene `fbPush` y la cola offline de `FB_REVIEW_MODULES`;
  `fbVehPushPlan(…, hold)` no sube los vehículos en revisión, y la meta de `cop15meta`
  tampoco sube mientras tanto.
- Estados: `idle` → `checking` (hasta el primer ciclo con la nube) → `asking` (ventana) →
  `applied` (ventana de deshacer, 10 s) → `done`. `fbReviewFinish` descarta lo encolado de los
  módulos detenidos y sube el estado ya revisado.
- Borrar en la revisión NO deja marca (`vehicleTombstone`): la nube nunca tuvo ese vehículo.
- `tests/vehsync.node.js` (+26) y `tests/v2350.e2e.js`.

## 2.34.0 — Historial: buscar, ordenar y agrupar por familia (2026-10-07)

### Nuevo
- **Una sola búsqueda** en Pruebas → Historial: VIN (bastan sus últimos dígitos), código de
  configuración, modelo, motor, norma o Test Ref de VETS, sin importar mayúsculas ni acentos.
  Varias palabras se combinan: "cl4 wgn" deja solo las CL4 WGN. Lo encontrado se resalta.
- **Ordenar por columna**: VIN, Configuración, Propósito, Estado (en el orden del flujo), Fecha y
  Emisiones. Otro toque invierte el orden. En el teléfono (tarjetas) está "Ordenar por".
- **Agrupar por** familia, modelo, regulación, región, estado, propósito o mes. Cada grupo dice
  cuántas pruebas tiene, cuántas siguen en curso o por aprobar, la fecha de la última, cuántas
  faltan por completar (⚠) y cuántas no cuentan para CoP (⊘). Se pliega con un toque, se
  selecciona entero con su casilla, y la familia abre su **👪 Ficha**.
- **Fichas de estado con conteo** (Todos, En curso, Pendiente Aprobación, Archivado…) y
  **⚙ Más filtros**: familia, modelo, regulación, región, propósito, año/mes y **Revisión**
  (faltan datos del PDF, no cuenta para CoP, liberado sin aprobar, sin resultados, fuera de plan).
  Cada filtro activo aparece arriba con su ✕; "Limpiar todo" los quita juntos. La lista dice
  cuántas pruebas quedan ocultas por los filtros.
- **⬇ Excel**: lo que se ve (con filtros y orden) o solo lo seleccionado, con una columna por
  gas en la unidad de su límite (SULEV en g/mi y Europa en g/km nunca comparten columna).
- El VIN abre la ficha del vehículo.

### Cambió
- El orden, el agrupado y los grupos plegados se recuerdan **en este equipo**. Los filtros no:
  un filtro olvidado escondería pruebas en la siguiente visita sin que nadie lo note.
- La selección ya no se pierde al teclear en la búsqueda o al plegar un grupo. "Seleccionar
  todo" toma las pruebas que pasan los filtros (también las de la página siguiente) y el contador
  lo dice; lo que deja de pasar los filtros sale de la selección (nunca se borra o exporta algo
  que no está a la vista).
- Los botones de cada fila son más chicos; la tabla cabe sin desplazarse a lo ancho.

### Para desarrollo
- `histRowFacts(v)` deriva una fila (memo por `_rev`/`updatedAt`/estado, se limpia con
  `data:saved`). **`histApplyQuery(facts, f, sort, group)` es PURA** y es LA definición de qué se
  ve: filtra, ordena, agrupa y cuenta las fichas de estado (con todos los demás filtros).
- La familia del grupo es `copVehicleFamilyKey` (la misma de CoP y SPC).
- `uiPref('hist')` = `{sort, dir, group, collapsed, more}`; leer con `histPrefs()`.
- La selección vive en `_histSel` (por id); `histSelectedIds()` la da en el orden visible. Los
  lotes (PDF, eliminar, Excel) la leen de ahí, no de las casillas del DOM.
- Teclear en la búsqueda repinta solo fichas + tabla (`histRefresh`), nunca la barra: el campo no
  pierde el foco.
- `tests/historial.node.js` (27).

## 2.33.0 — El calendario es el plan; la semana es su zoom (2026-10-04)

### Cambió
- **Plan abre en el 🗓️ Calendario** y es la vista de planeación. Cada semana del mes tiene un
  **▸** al inicio que la abre en **Mi semana** —el tablero donde se arma, se mueven las pruebas de
  día y se vinculan—. El ▸ dice si la semana tiene plan aceptado (✔) o una propuesta (⏳). Desde
  Mi semana, **🗓️ Calendario** regresa al mes; tocar un día también ofrece "📅 Abrir la semana".
- **Una semana tiene un solo plan.** "Generar" reemplaza la propuesta que hubiera; si la semana ya
  tiene un plan aceptado no lo pisa (se mueve, se le agregan pruebas o se borra). Una semana nunca
  lleva más de **20 pruebas**, aunque la capacidad o los vehículos por par den más.
- Se retiraron **"🗂 Semanas generadas"**, **"Semanas pasadas"**, **"Generar mes"** (escribía cuatro
  semanas de un toque) y el botón **"Generar planes semanales"** de Recuperación (podía escribir
  decenas de semanas). Recuperación queda como pronóstico.

### Arreglado
- **"No puedo borrar las semanas" (#181).** Un plan borrado regresaba con la sincronización, porque la
  fusión de planes era aditiva. Ahora borrar deja una marca que viaja por la nube y se aplica en
  todos los equipos.
- **Semanas fantasma**: había planes con fecha que no era lunes (p. ej. el 2026-03-04, un miércoles).
  El tablero solo camina de lunes en lunes y nunca llegaba a ellos, así que no se podían abrir ni
  borrar. Ahora cada plan queda en el lunes de su semana; también el campo de fecha del armador.

### Nuevo
- **🗑 Borrar semana** en el tablero de Mi semana, para un plan aceptado o una propuesta, con
  confirmación y deshacer. Las pruebas ya hechas **no** se borran: siguen contando para la cobertura
  y siguen en el calendario en su día de prueba.

### Para desarrollo
- **`tpState.deletedPlans`** = marcas `{planId, weekDate, at, by}` (tope 500). `tpPlanTombstonesUnion`
  (PURA, simétrica) las une; `_tpNormalizePlans()` las aplica y lleva cada `weekDate` a su lunes
  (`tpMondayIso`, PURA). Corre en `_tpEnsureState`, o sea al arrancar y tras cada pull. La identidad
  (`planId`) se fija ANTES de mover la fecha.
- Sync: `_fbPullSeed` une las marcas de los dos lados; `fbMergeExecute` las une en cualquier elección
  y aplica; `_fbPlanTombsNewTo` hace que una marca nueva cuente como trabajo en el pull y como
  "extra" para subir.
- **`tpDeleteWeek(weekDate)`** es la forma de borrar planes (todos los de la semana, con
  `plan.manage`, confirmación y `undoableAction`). Se retiraron `tpDeleteWeeklyPlan`,
  `tpClearProposalsFor`, `tpBuildWeekIndexHTML`, `tpWeekRegionBalance`, `tpGenerateMonthly(Confirm)`,
  `tpMaterializeRecovery`, `tpCarryOverWeekly` y `tpRenderWeekHistory`.
- **`TP_WEEK_MAX_TESTS` (20)** acota `tpWeeklyCapacityFor`, `tpSelectWeeklyItems`,
  `tpSetWeeklyCapacity` y la capacidad por semana.
- `tpCalendarOpenWeek(iso)` / `tpCalendarOpenMonthOf(iso)`: el zoom entre calendario y tablero.
- Pruebas: `tests/calendario.node.js` (22), `tests/v2330.e2e.js` (36, 1920×1017 y 427×840).

## 2.32.1 — Excel para auditoría: Planned y Tested salen del calendario (2026-10-04)

### Cambió
- **Planned ya no se teclea**: en cada hoja del mes cuenta cuántas veces aparece la familia en el
  calendario, con o sin VIN. Un mes que se llenó sin plan también tiene su Planned, y Planned nunca
  queda por debajo de Tested.
- **Tested cuenta solo las que tienen VIN** en la celda de al lado. Escribir el VIN es lo que
  convierte una planeada en probada.
- La exportación pone en el calendario lo **pendiente del plan aceptado**, en su día de prueba y
  sin VIN. Lo ya hecho no se repite: sale una sola vez, con su VIN.
- El VIN del calendario son los **últimos 6** (el número de serie), en el Excel y en Plan → Calendario.

### Para desarrollo
- Planned = `COUNTIF(calendario, familia)`; Tested = `COUNTIFS(columnas de familia, familia,
  columnas de VIN, "<>")` con los dos rangos corridos una columna (cada familia con su VIN).
  Los valores ya calculados que escribe `tpAuditXlsxSpec` siguen el mismo criterio.
- `model.planned`: filas pendientes de planes aceptados (sin las completadas ni las vinculadas a un
  vehículo que ya aparece como prueba). `TP_VIN_TAIL` = 6.

## 2.32.0 — El calendario por día de prueba y el Excel para auditoría (2026-10-04)

### Arreglado
- **Plan → Calendario ponía las pruebas en el día equivocado.** Leía la fecha `AAAA-MM-DD` en
  hora UTC, así que en México toda prueba salía **un día antes**; además ponía lo completado en
  el día en que se palomeó o se liberó, y lo pendiente en el día en que se **generó** el plan.
  Ahora cada prueba realizada aparece en su **día de prueba** (la fecha de prueba de Operación) y
  solo ahí: si se probó el martes y se aprobó el jueves, sale el martes.
- El calendario solo veía la lista de evidencia del plan, así que faltaban las pruebas fuera de
  plan, las históricas importadas de VETS, las que esperan aprobación y las de vehículos sin código
  de configuración. Ahora salen todas.
- **Datos → Calendario no mostraba ninguna prueba realizada** (solo las planeadas pendientes).

### Cambió
- En el calendario del Plan: verde = realizada (con VIN, que abre la ficha), ámbar = planeada que
  falta, en su día; gris = de una propuesta sin aceptar. Una prueba **sin fecha de prueba** no se
  inventa un día: se lista abajo para completarla en Operación o en Historial → 📝 Completar.

### Nuevo
- **📤 Excel para auditoría** (Plan → Calendario y Datos → 📤 Reportes). Eliges los meses (por
  omisión enero a diciembre) y descarga un libro en **inglés** con:
  - **Summary**: por familia, Required / Planned / Tested / Gap / Progress del periodo y las pruebas por mes.
  - **Projection**: producción por familia y mes (celdas amarillas, editables) y el **Required por
    lotes acumulados**: cada mes pide las pruebas que agrega su producción acumulada (3 por lote de
    5 000; el 2.º lote entra arriba de 7 500). Lo producido antes del periodo va en "Produced before".
  - **Una hoja por mes**: a la izquierda Family / Required / Planned / Tested / Gap; a la derecha el
    calendario lunes a domingo, cada día con Family (lista desplegable) y VIN (últimos 8). Tested se
    calcula solo contando la familia en el calendario. Una prueba que no acredita el REQ (OBD II, o
    que no sirve para CoP) sale entre [corchetes] y no cuenta.
  - **Test Log**: una fila por prueba con su fecha de prueba, familia, configuración, VIN, propósito,
    si cuenta para el REQ y su estado; al final, las que no tienen fecha de prueba.
  - Colores por norma (SULEV, PRE-EURO 7, EURO, BRAZIL, EV) como en el Excel de 2025.
- **Plantilla en blanco**: el mismo libro sin datos del laboratorio (todas las familias del
  catálogo), para llenarse a mano el año completo con las mismas fórmulas, listas y colores.
- Todas las familias de la plataforma (modelo, motor, paquetes, transmisión, año modelo, norma y
  **carrocería**), no solo las que alguien copió a mano.

### Para desarrollo
- **`tpCalendarTests(from, to)` es LA definición de "prueba realizada el día X"** (calendario del
  Plan, de Datos y el libro). Fecha = solo `testData.testDatetime`, nunca `archivedAt`. Fuente 1:
  `db.vehicles` (archivado, en aprobación, liberado, en prueba con su día ya llegado, histórico no
  rechazado; sin marca de borrado). Fuente 2: filas de `testedList` sin vehículo en `db`; una
  declaración va a `weekDate + testDay` de su fila. Sin fecha → `undated`. Marca `countsForReq`
  con `tpTestedCountsForReq`. `tpCalendarPlanned` = lo pendiente del plan vigente en su día.
- **`tpFamilyMonthlyRequired(vols, hist)` (PURA)**: `REQ(acum_i) − REQ(acum_{i−1})`; la suma del
  periodo = `tpFamilyRequired(fin) − tpFamilyRequired(inicio)`. El libro escribe la misma regla
  como fórmula (`_tpAuditReqF`).
- **`tpIsoAddDays` / `tpIsoWeekday` / `tpWeekDayIso`**: fechas sin zona horaria. Nunca
  `new Date('AAAA-MM-DD')` para un día de calendario.
- **`tpFamilyShortLabel(cfg)`**: nombre corto y único de familia, con carrocería.
- **`js/xlsxw.js` — `xwBuild(spec)` (PURA, sin compresión) y `xwBuildCompressed(spec, deflate)`**:
  escritor de .xlsx propio (sin CDN). Estilos, fusiones, listas, formato condicional, paneles,
  autofiltro, fórmulas con su valor calculado y `fullCalcOnLoad`. Comprime con
  `CompressionStream('deflate-raw')`; si no hay, sale sin comprimir.
- **`tpAuditXlsxModel(opts)` → `tpAuditXlsxSpec(model)` (PURA) → `xwBuild*`**. La plantilla y la
  exportación salen de la misma función. `tools/audit-calendar.node.js` genera la plantilla y el
  ejemplo con esas mismas funciones.
- Verificado: 10 813 fórmulas recalculadas en LibreOffice dan exactamente los valores que escribe
  la app; con producción simulada, 1 548 celdas de Required con un valor falso sembrado se
  recalcularon al valor de la plataforma.
- Pruebas: `tests/calendario.node.js` (15), `tests/xlsxw.node.js` (42), `tests/v2320.e2e.js`.

## 2.31.0 — Al CoP solo entra lo aprobado y válido; CO₂ en secuencia y por combinaciones (2026-10-02)

### Cambió
- **El trazo de manejo decide si una prueba sirve para CoP.** En WLTP (UN R154) el IWR tiene
  que quedar entre −2 % y +4 % y el RMSSE en 1.3 km/h o menos. Una prueba fuera de eso (el caso
  real: IWR −2.17 %) se puede aprobar como siempre —es decisión de quien aprueba—, pero su
  resultado **ya no entra** al Validador (gases y CO₂), al Control SPC y sus alarmas, al Panorama
  ni al **REQ del plan** (deja de bajar el déficit, igual que OBD II; sigue registrada como
  evidencia).
- La regla **no depende de cómo se clasificó la falla en VETS** (Importante / Informativa /
  Desacreditada decide si se aprueba, no si sirve para CoP). Si VETS no tiene la verificación
  configurada, la app compara el valor del ciclo contra la norma. Una FTP75 (México) no se juzga así.
- **Al CoP y al SPC solo entran resultados aprobados** (archivados o históricos confirmados).
  Antes también contaban las pruebas que esperaban aprobación, con los valores del liberador, que
  todavía podían devolverse.

### Arreglado
- El CO₂ del CoP leía el valor del **liberador** y, si un VIN tenía dos pruebas, la que estuviera
  al final de la lista (podía ser la inválida). Ahora es el CO₂ aprobado de la prueba que cuenta.
- El recuadro del veredicto contaba como "VIN con resultados" filas que no entran al cálculo.

### Nuevo
- **CO₂ → 🔢 Secuencia en orden de prueba.** La prueba como la corre la norma: con 3 ensayos se
  evalúa; si no decide, se agrega el siguiente en el orden en que se hicieron y se vuelve a
  evaluar con los valores de ese n, hasta 16. Muestra en qué n decidió UN R154 y en cuál el
  Apéndice I, y avisa si se siguió ensayando después de una decisión (para la norma vale la
  primera). Reproduce al dígito el Excel "statistika" del laboratorio (5 ensayos: pasa si ≤
  1.000854222 → CONCORDANTE; 4 ensayos: 0.996972764 / 1.01621105 → otro ensayo). Va también en
  el juicio guardado y en el PDF del expediente.
- **CO₂ → 🧮 Combinaciones de vehículos — ¿alguna es concordante?** La iteración del Excel
  "statistika": toda combinación de 3 o más vehículos que cuentan para CoP (1-2-3, 1-2-4,
  1-2-3-4, …), cada una evaluada con la fila de la tabla de SU n. Dice cuántas hay por tamaño,
  cuántas son concordantes con UN R154, con el Apéndice I y con las dos, y las lista (las de más
  vehículos primero); se filtra por prueba. Si ninguna pasa, muestra las que más se acercan. Los
  vehículos se numeran en orden de prueba (#1 = el más viejo). Se calcula al abrir la tarjeta;
  con más de 18 vehículos se combinan los 18 más recientes y se dice cuáles quedan fuera. No
  cambia el veredicto de la familia ni el juicio.
- **Juicio con ensayos que ya no cuentan**: aviso en el Validador (con "💾 Guardar el juicio de
  nuevo"), la tarjeta de la familia, el Expediente y su PDF. El juicio viejo no se modifica.
- Se declara al aprobar, en la Revisión dirigida, al confirmar un histórico, en el Historial
  (⊘ No cuenta para CoP), en la ficha del vehículo, en el Validador y en la carta SPC. En la mesa,
  una fila automática de esas pruebas sale sola; una agregada a mano se queda tachada y fuera
  del cálculo; una re-prueba válida del mismo vehículo sí cuenta.

### Para desarrollo
- **`copTestUsable(vehicle)`** es LA definición de "sirve para CoP" (compone
  `vetsDriveTraceInvalid`, PURA: IWR y RMSSE, `VETS_IWR_WLTP`, `VETS_RMSSE_WLTP_KMH`,
  `vetsIsWltp`). **`copResultApproved(v)`** es LA de "resultado aprobado";
  **`copTestCounts(v)`** = las dos. `_copFinalGasValues` ya solo devuelve valores aprobados;
  `_copRawGasValues` es para comparar.
- `copMesaRows()` (lo que entra a gases y CO₂), `_copMesaExclusions(key)`, `copExcludedTests`,
  `copCo2RowsFor(vins, key)` (reemplaza a `homoCo2RowsForVins`, retirada),
  `copCo2Sequence(rows, fcf, evc)` (PURA) + `copCo2SequenceHTML`, `copCo2Combinations(rows, fcf,
  evc)` (PURA) + `copCo2CombosHTML` / `copCo2CombosPaint`, `copJudgmentStale(j)`.
  `_copCo2Judge(xs)` es LA fórmula de las dos pruebas (la usan la muestra completa y las
  combinaciones).
- Plan: `tpTestedCountsForReq` suma `!tpTestedCopUnusable(t)`, derivado del vehículo
  (`_tpCopUsableRev` en las claves de `tpGetAnalysis` y `_tpGetPlanHash`).
- `tests/iwr.node.js` (52) y `tests/v2310.e2e.js`.

## 2.30.0 — Las pruebas de antes de CASCADE, desde VETS (2026-10-02)

### Nuevo
- **Pruebas → Historial → 📥 Importar pruebas anteriores (VETS).** Para las pruebas que se
  corrieron antes de la plataforma (desde el 18-feb-2025), cuya Hoja COP15-F05 no siempre
  existe. Se suben de un jalón los Excel de VETS y la app muestra, archivo por archivo:
  - VIN (el que leyó el ECU manda sobre el tecleado en VETS; si no hay, se escribe);
  - configuración: sale sola cuando lo que guardó VETS coincide con UNA del catálogo; si
    coinciden varias o VETS no la trae, se elige;
  - propósito (uno para todas, o por prueba);
  - cuántos gases y cuántas verificaciones de VETS fallaron.
  No se importan: la misma prueba de VETS ya en CASCADE, el mismo archivo dos veces, una
  prueba que nació en CASCADE ese día (a esa se le adjunta el VETS), una fecha futura o un
  archivo ilegible. Cada omisión dice por qué.
- **Confirmación de quien aprueba.** Cada importada queda "Histórico (VETS) — por
  confirmar". Alguien con permiso de aprobar, **que no sea quien la importó**, la revisa en
  tarjetas (una por prueba): gases contra los límites de su regulación, verificaciones de VETS
  que fallaron, VIN. Decide "✔ Confirmo" o "✖ No confirmo" (con motivo). Si hay un gas sobre
  el límite, una verificación sin clasificar o un VIN dudoso, confirmar pide una observación.
  Al final **firma una sola vez** y la firma queda en cada prueba decidida, con la fecha de hoy.
- HOY → Calidad muestra "Confirmar N pruebas históricas" a quien puede hacerlo.
- La ficha de una prueba histórica muestra fecha de la prueba, prueba de VETS, operador,
  quién importó, quién confirmó (o por qué no) y sus gases. "↩ Volver a revisar" la regresa a
  "por confirmar" con motivo.

### Cambió
- Una prueba histórica **no** es un vehículo en curso: no aparece en HOY, la Cola, Mi semana
  ni los selectores de Operación/Liberación; no genera Hoja COP15-F05 ni se completa en
  Historial. Se lista en Historial con la fecha de la prueba (filtro "Histórico (VETS)").
- Solo las **confirmadas** entran al Control SPC y a la mesa de trabajo del CoP.
- No se puede importar mientras haya un equipo activo con una versión anterior: vería esas
  pruebas como vehículos en curso y hasta editables.
- El relevo ("Desde tu última vez") las cuenta en una línea por tipo, no una por prueba.

### Para desarrollo
- **`vehicleIsLive(v)` (app.js) es LA definición de "vehículo en curso"**; también
  `vehicleIsHistoric`, `vehicleIsPastTest` y `vehicleListDate`. Se reemplazaron ~25 filtros
  `status !== 'archived'`; `tests/historico.node.js` falla si vuelve a aparecer uno.
- Estado nuevo `status: 'historico'` + `vehicle.historic = {state: 'pendiente'|'confirmado'|
  'rechazado', importedById, file:{name, sha256}, testRef, testDate, confirmation|rejection}`.
  Al confirmar: `gasResults.aprobador = {values, method: 'confirmacion-historico',
  matchedLiberador: null}` (no fue doble ciego y el registro no lo afirma).
- `js/historico.js` (nuevo, carga después de vets.js): `historicoPlan`, `historicoConfigMatch`,
  `historicoBuildVehicle`, `historicoReviewModel`, `historicoDecisionCheck`,
  `historicoOutdatedDevices`, `historicoPendingSummary` son PURAS.
- `vetsExtract` guarda además `rec.configAll` (las 11 columnas del catálogo que trae VETS).
- La guardia de código muerto no veía 178 funciones de `cop15.js`: una plantilla con acentos
  graves anidados desbalanceaba su conteo de llaves. Al corregirlo aparecieron 5 funciones sin
  ningún llamador (`filterHistory`, `quickReviewGoTo`, `cop15TemplateCollect`,
  `cop15TemplateApplyData`, `v7PostReleaseRegisterAnother` + `v7ClosePostRelease`) y se borraron.
- El Control SPC ordena una prueba histórica por la fecha de la PRUEBA (`_copSpcDate`), no por
  la de su confirmación. Las estadísticas por operador y la barra de avance de Pruebas no las
  cuentan.

## 2.29.2 — La nube ya no rechaza los vehículos ni el CoP (2026-10-02)

### Arreglado
- **Errores de Firebase al moverse por el CoP** (issue #175): `Unsupported field value:
  undefined (… cop15/current)` y `Document fields must not be empty (… data.families.``)`,
  con el aviso de "Reportar". No era el error del tooltip (#173): eran dos subidas a la nube
  que fallaban en ese equipo.
  - **Pruebas (`cop15/current`)**: al fusionar dos copias de un vehículo sin fecha de edición
    quedaba un campo `updatedAt` vacío (`undefined`), y la nube rechazaba la copia completa
    que leen los equipos sin actualizar. Los documentos por vehículo (2.9.0) sí se subían.
  - **CoP (`cop/current`)**: abrir el Validador sin familia elegida guardaba una mesa de
    trabajo sin nombre, y la nube no acepta un campo sin nombre: el CoP de ese equipo
    (juicios, FCF/EvC, mesas) dejaba de subirse. La mesa sin nombre se retira sola al abrir.
- Si la nube rechaza un dato, ya no sale como error suelto: lo dice el indicador de
  sincronización y queda en los errores del reporte 🐞.

### Para desarrollo
- `_fbMergeVehicle` solo asigna `updatedAt` si hay valor. **Nunca asignar `undefined` a una
  propiedad de un dato sincronizado**: `x.k = a || b` crea la llave aunque las dos sean vacías.
- Firestore se inicializa con `ignoreUndefinedProperties: true`: un `undefined` se descarta,
  igual que en localStorage (JSON). Es la red de seguridad, no la regla.
- `fbPush` envuelve `docRef.set` en `try/catch`: el SDK valida y lanza **síncrono**; no se
  encola (el mismo dato fallaría en cada reintento).
- `copFamilyState('')` devuelve una mesa en memoria (`copState._noFamily`, no se guarda).
  `copCleanFamilies(map)` (PURA) quita la clave vacía en `copLoad`, `copPersist`,
  `_copPushNow` y `fbPushAll`.

## 2.29.1 — Control SPC: pasar el mouse por la carta ya no truena (2026-10-02)

### Arreglado
- **CoP → Control SPC** (issue #173): al pasar el mouse cerca de una línea de control (media,
  UCL, LCL, zonas σ o límite) salía `Cannot read properties of undefined (reading 'dataIndex')`
  y el aviso de "Reportar". El error existía desde que hay cartas SPC, pero no se veía porque
  hasta 2.28.1 las cartas no se dibujaban. Ahora el recuadro muestra siempre la medición de la
  columna donde está el mouse (fecha, VIN, valor y reglas de Nelson).
- La carta MR muestra su recuadro con solo estar sobre la columna, igual que la carta I.

### Para desarrollo
- Las dos cartas usan `interaction: { mode: 'index', intersect: false }`. Con `'nearest'`, el
  elemento activo podía ser una línea constante; el `tooltip.filter` (solo `datasetIndex 0`)
  la quitaba y Chart.js 4 llama a los callbacks con la lista vacía (decide mostrar el recuadro
  por los activos ANTES de filtrar). Los callbacks `title`/`footer` además se protegen contra
  una lista vacía.
- `tests/v2281.e2e.js` barre el mouse sobre las dos cartas (escritorio) y toca un punto
  (teléfono); falla con el código anterior.

## 2.29.0 — El ICMS de cada unidad, sin teclear (2026-10-02)

### Nuevo
- **Alta → 🇪🇺 Datos de homologación → "📥 Cargar el ICMS de esta unidad".** Eliges el Excel
  que bajas del ICMS con la Work Order (`VIN_…xlsx`) y la app muestra WO, MC code,
  variante/versión, f0, f1, f2, TM, MR, la inercia (TM + MR), el CO₂ declarado y el consumo.
  Comprueba que el VIN del nombre del archivo coincida con el que capturaste (si no, lo dice
  en rojo y el botón cambia a "Usar de todos modos"). Con "Usar estos valores" se llenan los
  campos; si después corriges uno a mano, queda anotado que difiere del archivo.
  De ahí en adelante todo es automático, como ya lo era: Operación toma Target A/B/C y la
  inercia, y el CoP toma el CO₂ declarado.
- **Datos → Homologación → "Cargar el ICMS de unidades ya registradas".** Seleccionas uno o
  varios archivos; cada uno se liga a su vehículo por el VIN del nombre. Antes de aplicar ves
  qué se llena, qué completa y qué valores son distintos. Lo distinto viene sin marcar, y una
  prueba ya enviada a aprobación o liberada **no** se reescribe con valores distintos (solo se le
  completan los datos vacíos). Cada cambio queda en la línea de tiempo del vehículo y en el
  historial, con antes y después.

### Arreglado
- **El importador del ICMS no leía los números del archivo por Work Order**: reconocía la
  identidad (MC code, WO, variante) pero no f0, f1, f2, TM, CO₂ ni consumo, porque el ICMS los
  titula `WLTP Driving Resistance f0`, `WLTP CO2(Combined)`… Ahora sí, y **solo los WLTP**: el
  mismo archivo trae los NEDC (f0 88.9 contra 102.5 WLTP, TM 1440 contra 1506) y nunca se toman.
- **El .xlsx del ICMS ya no necesita internet**: se lee con el lector propio de la app (el de
  VETS). Antes dependía de un servidor externo que la red del trabajo bloquea.
- **El catálogo se identificaba por MC code, y varias Work Orders lo comparten con valores
  distintos** (en el registro del laboratorio, `8GS6K5G17` aparece en 6 WO con CO₂ de 129 a 132):
  importarlas las colapsaba en una sola fila y el Alta autollenaba con la última. Ahora cada
  Work Order es su propia fila.

### Cambió
- El Alta **ya no se autollena** con los valores de la unidad anterior de la misma
  configuración: tres unidades de "5DR 1.6P TGDI LP 2WD 7DCT" tienen f0 de 97.3, 112 y 111.6.
  Ahora lo sugiere ("la última unidad usó la WO …") con un botón para usarlos si de verdad es
  la misma WO.
- La ficha del vehículo guarda también la Work Order, el nombre del archivo del ICMS y si el VIN
  coincidía.
- Los campos vacíos de la ficha decían `102.5`, `1507`, `132`… como ejemplo y se confundían con
  valores ya capturados (y no eran los de la unidad); ahora dicen "Ej.: …".

### Para desarrollo
- `homoRowKey` = **Work Order** primero (MC code solo sin WO); `homoFindByKey` por MC code solo si
  es de una fila. El merge de `homolog` en `fbPullApply` usa la misma clave.
- `homoIcmsRows(grid)` (PURA) es LA lectura del ICMS; `homoImportApply`, el Alta y el lote la usan.
  Los sinónimos WLTP de `HOMO_IMPORT_FIELDS` son exactos para que el NEDC nunca empate.
- `homoReadFileGrid(file)` lee .xlsx con `vetsReadWorkbook` (sin CDN); SheetJS queda solo para .xls.
- `homoIcmsBatchPlan(items, vehicles)` (PURA) decide cada acción; `homoIcmsBatchApply` la vuelve a
  calcular contra el `db` de ese instante y solo aplica la acción que la persona vio.
- `tests/homolog.node.js` usa el archivo real `tests/fixtures/icms/VIN_432873_1790797415928.xlsx`.

## 2.28.1 — Las gráficas ya no dependen de internet (2026-10-01)

### Arreglado
- **CoP → Control SPC se quedaba en blanco**: se veían n, media y σ, pero ni la carta de
  individuos ni la de rangos móviles. La librería de gráficas (Chart.js) se descargaba de
  `cdnjs`, y la red del trabajo bloquea esos servidores (el mismo motivo por el que el PDF ya
  venía con la app, issue #107). Sin la librería, la carta no se dibujaba y no avisaba nada.
  Ahora Chart.js viene con la app (`vendor/`), así que las gráficas del Plan, Consumibles y
  Datos tampoco dependen de esa red.
- Si una carta SPC no se puede dibujar, la pantalla lo dice en su lugar y el error queda en el
  reporte 🐞.

### Para desarrollo
- `vendor/chart.umd.min.js` (Chart.js 4.4.7 del paquete npm) se sirve como archivo aparte, NO
  se incrusta en el HTML: `deploy.sh` lo copia a `dist/vendor/` y el service worker lo precarga
  (`LOCAL_ASSETS`).
- Se retiró `chartjs-plugin-zoom`: ninguna gráfica configuraba `zoom`.
- `copSpcRenderCharts` envuelve la creación (`_copSpcRenderChartsNow`) y ante un fallo llama
  `_copSpcChartFail` (mensaje en el lugar de la carta + `_bugRecordError`).

## 2.28.0 — CO₂: el cálculo paso a paso (2026-10-01)

### Nuevo
- En **CoP → Validador → CO₂ vs valor declarado**, debajo de la conclusión, hay dos desgloses
  plegables: **🧮 Apéndice I — el cálculo paso a paso** y **🧮 UN R154 §3.3.1 — el cálculo paso a
  paso**. Cada uno muestra las fórmulas con los números reales sustituidos: el x de cada vehículo
  (medido × EvC × FCF ÷ declarado), el promedio X̄, la varianza (cada (xᵢ − X̄)²), s, la fila de
  la Tabla A2/3, los dos límites (aceptar y rechazar), la comparación con sí/no y el resultado.
- Se **recalculan mientras tecleas** FCF o Evolution Factor. Es una vista previa: el medidor y la
  conclusión de arriba siguen con los factores guardados hasta pulsar **Guardar**, y el desglose
  lo dice con una nota.
- Cada equipo recuerda si dejaste abierto cada desglose.
- Los números se verificaron contra la hoja de referencia del laboratorio (`statistika.xlsx`):
  X̄, VAR, A − VAR, s y los límites de R154 coinciden a 9 decimales.

### Para desarrollo
- `copCo2StepsHTML(stats, opts)` (PURA) pinta los desgloses **solo a partir de lo que devuelve
  `copCo2CalcStats`** — no agrega matemática. `copCo2StepsLive()` repinta únicamente
  `#cop-co2-steps` (nunca `copRender()` en cada tecla). El colapso vive en
  `uiPref('cards')['cop-co2-steps-ap1' | 'cop-co2-steps-r154']`.
- `tests/co2.node.js` fija los valores de la hoja de referencia (EvC 0.955, FCF 1.0068).

## 2.27.3 — CO₂: R154 "sin decidir" ya no se lee como conflicto (2026-09-30)

### Arreglado
- En **CoP → Validador → CO₂ vs valor declarado**, cuando el Apéndice I (Reg. 2017/1151) ya
  aceptaba la familia y UN R154 §3.3.1 todavía no decidía, salía en rojo **"las dos pruebas NO
  coinciden, revisar antes de aceptar"**. No es una contradicción: R154 mide la dispersión con la
  desviación estándar y un factor de la Tabla A2/3 (a n=3, 2.124·s), así que con pocos
  vehículos casi siempre pide más; el Apéndice I usa la varianza, que sobre un cociente es muy
  chica. Ahora sale en **ámbar** y dice qué pide R154 para aceptar (el X̄ o la dispersión) y que
  se aclara con más vehículos.
- El **rojo** queda solo para veredictos **opuestos** (una acepta y la otra rechaza).
- La banda "sin decidir" del medidor de CO₂ se rotula con 4 decimales: 1.0095 y 1.0100 se veían
  los dos como 1.010.
- El cálculo no cambió: los veredictos son los mismos. El PDF del expediente usa el mismo texto.

### Para desarrollo
- `copCo2Agreement(stats)` (PURA): `coinciden` | `opuestas` | `r154-pide-mas` |
  `apendice-pide-mas`. `copCo2ConfirmHTML(stats)` pinta la línea de confirmación.
- `tests/co2.node.js` (24): fija el caso real de la familia, las cuatro relaciones y el medidor.
  Antes no había ninguna prueba del CO₂ en el repositorio.

## 2.27.2 — El checklist dice "Reporte STARS VETS" (2026-09-30)

### Cambió
- La fila de evidencia del checklist de liberación dice **"Reporte STARS VETS"**, sin el código
  COP15-F31. Cambia en la pantalla de Liberación y en la Hoja COP15-F05, que salen de la misma
  lista. Lo ya capturado no cambia: solo el texto de la fila.

### Para desarrollo
- `RELEASE_CHECKLIST` (cop15.js) es la única fuente de la etiqueta. Se regeneró
  `tests/fixtures/f05-golden.json` con `F05_UPDATE=1` por decisión del laboratorio.

## 2.27.1 — Doble ciego con las cifras del reporte (2026-09-30)

### Arreglado
- **La aprobación rechazaba el mismo resultado.** VETS llenó 6.389859, el reporte impreso dice
  6.4, el aprobador tecleó 6.4 y la comparación (3 cifras fijas) daba 6.39 ≠ 6.40.
  Ahora se compara con las cifras del valor **más corto**, con mínimo 2 y máximo 3 cifras
  significativas: 6.4 coincide con 6.389859; 6.3 no; "6" tampoco (piso de 2).
- No se bajó a 2 cifras para todo a propósito: en CO₂ eso haría iguales 126 y 134 (los dos se
  redondean a 130). Con el criterio nuevo siguen siendo distintos, y un entero redondo cuenta sus
  ceros ("130" no pasa contra 126.37).
- Si un gas se captura en otra unidad que la del límite (g/mi contra g/km), se compara en la de
  captura: es la que se lee en el reporte y se teclea.

### Para desarrollo
- `_libValuesMatch` (PURA): k = clamp(min(cifras de a, cifras de b), 2, 3) con `_libSigDigits`.
  `_libVerifyApproverMatch` convierte ambos valores a `gasCaptureUnit(g)` antes de comparar.

## 2.27.0 — Vincular pruebas con el plan (2026-09-30)

### Arreglado
- **Una variante corrida en lugar de la planeada ya se detecta.** Si la fila decía rin 16 y
  se corrió una rin 17 (u otro paquete ambiental, otra carrocería) del mismo modelo, motor,
  transmisión, año, norma y región, la liberación acredita la fila **de ese día** y la marca
  🔄 sustituida con lo que cambió. Antes entraba como "⚡ no planeada" y la fila seguía en rojo.
- **"▶ Iniciar" ya no pierde su fila** cuando el técnico cambia el rin en la cascada (justo lo
  que el aviso del Alta le pide). Si cambia el motor o la norma, ya es otra prueba y no se liga.
- **La liberación ya no acredita semanas pasadas.** Si la semana de la prueba no tenía la fila,
  se buscaba hacia atrás y se marcaba como hecha una fila pendiente de otra semana — el vehículo
  quedaba "tomado" allá sin que se viera.
- **🔗 Vincular ya no esconde vehículos.** Decía "No hay pruebas registradas en esta semana" con
  pruebas liberadas en ella: escondía en silencio las que acreditaban otra fila (aun en una
  propuesta que nadie aceptó) y medía la semana con la fecha de aprobación. Ahora:
  - la semana se mide con la **fecha de la prueba**;
  - cada vehículo dice qué tan parecido es: ✓ misma configuración · ≈ misma familia, otra
    variante (con sus diferencias) · ⚠️ otra configuración;
  - si ya acredita otra fila, dice cuál y ofrece **Mover aquí** (esa fila vuelve a pendiente;
    si era una "⚡ no planeada" que solo lo registraba, se quita).
- El botón "Cerrar" de los diálogos con botones propios no cerraba.

### Nuevo
- **🔗 Revisar** en Mi semana: cuando una prueba liberada de la semana puede cubrir una fila y
  no lo hace (suelta, "no planeada", o acreditando por error otra semana), aparece el aviso y la
  tarjeta ofrece **💡 ¿Es …431949? Acreditar**. "Acreditar las N" lo hace de una vez, con un
  solo deshacer.
- **¿A qué fila le tocaba?** Si al liberar hay dos filas posibles (dos variantes el mismo día),
  la app pregunta en vez de adivinar. Si no contestas, queda como no planeada: no se pierde nada.
- Una fila **declarada a mano** recibe su vehículo cuando llega (liberación o Vincular) y deja
  de ser declarada.

### Cambió
- Vincular un vehículo **en curso** deja la fila "en curso"; se marca hecha al liberarlo.
- La tarjeta sustituida dice con qué se corrió ("🔄 sustituida · 225/45 R17").
- "Buscar evidencia en Pruebas" (junto a las declaradas) ahora es **🔗 Buscar su vehículo**.

### Para desarrollo
- `tpConfigFit(real, planeada)` (PURA) es LA definición de exacta / variante / otra;
  `tpCreditCandidatesFor(vehicle)` LA de "a qué fila le toca"; `_tpCreditRow` el ÚNICO escritor
  del crédito; `tpVehicleLinkIndex()` LA de dónde está acreditado cada vehículo (solo planes
  vivos, `_tpLivePlans`). `tpWeekCreditSuggestions(weekDate)` alimenta Revisar.
- Se retiraron `tpAutoMarkWeeklyCompletion(FromVehicle)`, `tpFindFlexibleMatches`,
  `tpSubstituteItem` y el modal `#substitutionModal` (su rama nunca se ejecutaba).
- `tpCreditReleaseToWeek` devuelve `credited`, `fit`, `why` y `alternatives` (antes
  `substitutionCandidates`).

## 2.26.0 — Continuidad y momentos de cierre (2026-09-30)

### Nuevo
- **Momentos de cierre**, con información y no con confeti:
  - **🎯 Semana cumplida** — al palomear o liberar la última prueba del compromiso: cuántas de
    cuántas, las que no estaban en el plan y cuántas se palomearon sin liberación todavía.
  - **🔧 Calibraciones al día** — al registrar la última calibración vencida: vigentes de
    cuántas y las que vencen en los próximos 60 días.
  - **👪 Familia concordante** — al guardar un juicio CoP que pasa: la familia, cuántos VINes y
    que el juicio queda como evidencia.
- Solo cuando **lo ves pasar** en tu sesión: una semana que ya estaba cumplida al abrir la app no
  se celebra. Cada momento aparece **una vez** y vibra corto en el teléfono.

### Cambió
- La **ficha crece desde la fila que tocaste** (HOY, relaciones, relevo), así se ve de dónde
  salió. Con movimiento reducido se abre como siempre.

### Arreglado
- En HOY, en el teléfono, el **⏰ de posponer** quedaba solo en su propio renglón. Ahora va en la
  esquina de la fila y las filas son más cortas.

### Para desarrollo
- `js/momentos.js`, después de `relevo.js`. **`momentWeekFacts(board)`**, **`momentCalFacts(prev,
  cur)`** y **`momentCopFacts(j)`** son PURAS; `momentShow(m)` muestra una vez por clave
  (`uiPref('moments')`, tope 60, no se sincroniza).
- Solo transiciones: la línea base se toma al cargar; se revisa en `data:saved` y en el nuevo
  evento ligero **`tp:saved`** (lo emite `tpSave`; no es `data:saved` porque ese repinta HOY y
  Datos, y el plan se guarda en cada arrastre).
- `copSaveJudgment` muestra el momento en lugar del toast cuando el juicio es PASS.
- `_fichaGrowFrom(sheet, origen)`: Web Animations con `clip-path` + desplazamiento desde la fila
  (`FICHA_ORIGIN_SEL`); sin animación con `prefers-reduced-motion`.
- Pruebas: `tests/momentos.node.js`, `tests/v2260.e2e.js`.

## 2.25.0 — Desde tu última vez (2026-09-30)

### Nuevo
- **🕘 Desde tu última vez** — el relevo de turno. Al entrar después de más de **4 horas**, una
  hoja con lo que cambió mientras no estabas, agrupado:
  - **Vehículos**: de qué etapa a cuál pasó cada uno (o si es nuevo), y los devueltos al
    liberador con su motivo, en ámbar y primero.
  - **Plan**: semanas aceptadas o reabiertas, pruebas agregadas, movidas, quitadas o sustituidas.
  - **Consumibles**: lecturas registradas, calibraciones y mantenimientos, y los cilindros que
    quedaron bajos con la última lectura.
  - **CoP y límites**: juicios guardados, límites publicados, revisión dirigida.
  - **Proyectos**, actividades nuevas y cambios de **usuarios**.
- Lo tuyo no aparece. Lo de otras personas dice quién y a qué hora.
- Cada línea abre la **ficha** de su cosa (2.24.0) y ‹ regresa al relevo. Al final, **📥 Lo que
  te toca ahora** lleva a HOY.
- Si lo cierras, HOY conserva la franja **🕘 Desde tu última vez** durante la sesión.
- También aparece al **volver a una tableta** que se quedó con la sesión abierta varias horas.

### Cambió
- La ficha ya no resalta su título en amarillo al abrirse (el foco es para el lector de
  pantalla, no una selección).

### Para desarrollo
- `js/relevo.js`, cargado después de `ficha.js`. **`relevoDigest(src, since, me)` es PURA** y es
  LA definición del relevo. Cero lecturas nuevas a la nube: `auditGetView()` + `db.vehicles`.
- Vehículos = **cambio neto de estado** (`relevoVehicleStatusAt`, desde `timeline[].data.status`).
  El `user` de la línea de tiempo es el operador del formulario, no la sesión: no decide nada.
- Historial = **lista blanca** `RELEVO_ACTIONS`; lo propio se omite por nombre sin acentos.
- La última vez vive en `uiPref('lastSeen')[nombre]` (por persona y equipo, no se sincroniza):
  se sella al entrar, al ocultar la app y cada 5 min visible. Se decide en `bootStage('lista')` y
  al volver a primer plano; espera el pull de la nube (máx. 20 s) y no se abre sobre otra capa.
- La ficha admite tipos registrados (`FICHA_KINDS[kind].model`), grupos de líneas (`m.groups`) y
  la acción al final (`m.nextAtEnd`).
- Pruebas: `tests/relevo.node.js`, `tests/v2250.e2e.js`.

## 2.24.0 — La ficha de cada cosa (2026-09-30)

### Nuevo
- **La ficha**: tocar el nombre de un vehículo, un cilindro, un instrumento o un proyecto en HOY
  abre una hoja con **cómo va**, **una sola acción siguiente**, sus datos y lo más reciente que le
  pasó.
  - **Vehículo**: etapa N/8, propósito, liberación esperada, responsable y su línea de tiempo.
  - **Configuración**: probadas contra el REQ y las pruebas que la acreditan.
  - **Familia**: el semáforo del CoP (aviso interno, no un veredicto), juicio guardado, Cpk y sus
    semanas en el plan.
  - **Cilindro**: nivel, consumo, si hay que pedirlo ya, vigencia y sus últimas lecturas.
  - **Instrumento**: estado de calibración, proveedor, historial y el proyecto abierto de su equipo.
  - **Proyecto**: avance, vencidos, bloqueados, siguiente paso y su historia.
- **Las fichas se enlazan**: vehículo → su configuración y su familia; familia → configuraciones,
  vehículos y semanas; instrumento → proyecto; proyecto → instrumentos. Una relación se abre
  encima y **‹** regresa a la anterior.
- **El buscador encuentra cosas**, no solo pantallas: el final de un VIN, el número de un
  cilindro, un instrumento o un proyecto abren su ficha.

### Cambió
- La ficha **no modifica nada**: su botón lleva a la pantalla de siempre (Operación, Liberación,
  Consumibles, CoP, Proyectos), donde están los candados y se hace el trabajo.
- Se cierra con ✕, tocando fuera, con Escape o arrastrándola hacia abajo. Arrastrarla no cambia de
  pantalla.

### Arreglado
- En el teléfono, tocar un resultado escrito del buscador no hacía nada: pasar el dedo repintaba
  la lista y el toque caía en un elemento que ya no existía.

### Para desarrollo
- `js/ficha.js`, cargado después de `handoff.js`. **`fichaHTML(model)` es PURA**;
  `fichaModel(kind, ref)` compone las definiciones únicas de cada módulo (guardas `typeof`) y no
  calcula nada propio. Devuelve `null` si la cosa ya no existe y `{error:true}` si una definición
  truena — la hoja dice cosas distintas en cada caso.
- `fichaLinkHTML(kind, ref, label)` es el botón para abrir una ficha desde cualquier HTML generado.
  En HOY, una actividad con `ficha: {kind, ref}` pinta su título así.
- `fichaSearch(q)` alimenta al lanzador (≥ 3 letras, sin acentos, tope 12), después de las
  pantallas.
- `_cmdHover(i)` resalta sin repintar la lista del lanzador.
- Pruebas: `tests/ficha.node.js`, `tests/v2240.e2e.js` (427×840).

## 2.23.0 — HOY: te toca (2026-09-30)

### Nuevo
- **📥 Te toca** reemplaza a "📌 Lo siguiente" en HOY: lo que a ti te toca hacer ahora, lo
  atrasado primero.
  - **Según tu rol**: aprobar solo le aparece a quien puede aprobar, y nunca lo que esa persona
    liberó; liberar, a quien puede liberar; armar o aceptar la semana, a quien administra el plan;
    las alarmas del Control SPC, a quien juzga el CoP.
  - Lo que le toca a otro rol **se cuenta al pie** ("N le tocan a otros roles") y sigue en su
    categoría: no se esconde en silencio.
  - Se ven las 5 más urgentes; **Ver las que siguen** despliega el resto.
- **⏰ Posponer hasta mañana** (o deslizar la fila a la izquierda). La fila sale de tu bandeja,
  sigue en su categoría marcada **⏰ Pospuesta · regresar** y aparece otra vez sola al día
  siguiente. Deshacer en el aviso. **Posponer nunca marca nada como hecho.** Es por persona y por
  equipo: en una tablet compartida, el siguiente turno la sigue viendo.
- **Todo al día**: con la bandeja vacía, un cierre con cómo va la semana (pruebas hechas del
  compromiso y en riesgo) y cuántas quedaron pospuestas.

### Arreglado
- Las alertas de Calidad en HOY usaban su posición en la lista como identidad: al cambiar la
  lista, "la misma" fila era otra. Ahora tienen un id estable (necesario para posponer).

### Para desarrollo
- `dashInbox(acts, {can, snooze, now})` (PURA) es LA definición de la bandeja; ordena con
  `dashNextUp` y devuelve `{items, snoozed, byRole}`. Cada fila de `dashCollectActivities` puede
  declarar `perm` (permiso de su siguiente paso) y `notForMe` (p. ej. aprobar lo propio,
  `authCanApproveVehicle`).
- Posponer: `dashSnooze(id)` / `dashUnsnooze(id)`, en `uiPref('dashSnooze')[persona][id] =
  hastaISO` (`dashSnoozeUntil`, PURA: inicio de mañana, hora local). Se purga lo vencido al escribir.
- Deslizar: `dashInboxSwipeInit(root)` escucha en el contenedor de HOY y detiene la propagación,
  porque el deslizar global entre plataformas (150 px, en `document`) cambiaría de pantalla en el
  mismo gesto.
- Pruebas: `tests/catalogo-hoy.node.js` (+7), `tests/v2230.e2e.js` (16).

## 2.22.0 — Revisar la semana y repasar proyectos, una cosa a la vez (2026-09-30)

### Nuevo
- **🔎 Revisar y aceptar la semana** (Plan → Mi semana, y desde HOY). Con una propuesta, cada
  prueba es una tarjeta: su configuración, preacondicionamiento → prueba, reposo, vehículo y el
  semáforo con sus motivos. Una decisión por tarjeta:
  - **✔ Así está** (no cambia nada),
  - **📅 Otro día**: solo ofrece los días donde cabe el reposo; el cambio queda registrado como
    cualquier movimiento del tablero,
  - **✕ Quitar de la semana**.
  Primero salen las pruebas sin día. Al final, el resumen (pruebas, movidas, con riesgo, sin
  revisar) y **✔ Aceptar la semana**. Se puede aceptar aunque falte revisar alguna: el resumen lo
  dice. Quien no puede aceptar el plan ve el botón deshabilitado con el motivo; lo que movió sí
  queda guardado.
- **↩ Devolver** en el resumen regresa una prueba quitada tal como estaba, en su lugar.
- **🧭 Repasar pendientes** (Datos → Proyectos, y desde HOY con 2 o más). Cada paso vencido o
  bloqueado es una tarjeta con una decisión:
  - **✔ Ya se hizo** (con la fecha en que se terminó),
  - **📅 Nueva fecha** (con motivo opcional; queda en el historial de cambios). Un paso bloqueado
    que recibe fecha nueva deja de estar bloqueado,
  - **🚧 Está bloqueado** (hay que escribir qué lo detiene).
  Respeta "Solo míos" y dice cuántos pasos de otros quedaron fuera.

### Cambió
- En Mi semana, una propuesta muestra primero **🔎 Revisar y aceptar**; "✔ Aceptar" directo sigue
  ahí como botón secundario.
- La fila de HOY de la propuesta sin aceptar abre la revisión directo (el 📅 de al lado sigue
  llevando al tablero).
- En los resúmenes de las tarjetas hay un solo botón principal.

### Para desarrollo
- `tpReviewWeekOpen(weekDate)` y `tpReviewWeekPick(board)` (PURA). Todo por `planId` + `uid`.
- `tpRemoveWeeklyItemNow(planRef, itemRef, opts)` es el ÚNICO escritor de "quitar una prueba del
  plan" (sin diálogo); `tpRemoveWeeklyItem` lo llama tras su confirmación.
  `tpRestoreWeeklyItem(planRef, item, atIdx)` reinserta ese mismo objeto (audit `week_item_restored`).
- `pnProjectsReviewOpen()`, `pnProjectsReviewPick(items, {onlyMine, me})` (PURA),
  `pnProjectsReviewCount()`. Escritores: `pnProjectStepDone(pid, sid, {date, silent, noNav})`
  (sin opts, igual que antes), `pnProjectStepReschedule` (audit `proyecto_fecha_movida`) y
  `pnProjectStepBlock` (audit `proyecto_paso_estatus`).
- `uiFlowOpen` acepta `closeLabel`; Terminar pasa a secundario si el resumen trae un `btn-primary`
  (y lleva la clase `uf-close`).
- Pruebas: `tests/plan.node.js` (+4), `tests/uiflow.node.js` (+6), `tests/v2220.e2e.js` (25).

## 2.21.0 — Una cosa a la vez, también en Consumibles (2026-09-30)

### Nuevo
- **La ronda de lecturas de gases usa las tarjetas de Operación.** Un cilindro por pantalla, con
  su última lectura y la tendencia de las últimas cinco; arriba la barra de avance por zona
  (A, B, C… y al final el combustible), abajo **Guardar ▸** grande, **Después** para lo que no
  se pudo leer y **‹** para regresar. Deslizar solo cambia de tarjeta: nunca guarda. Se puede
  salir a media ronda y retomarla donde se quedó, como antes.
- **🧭 Ronda de equipos.** Junta en un solo recorrido los mantenimientos vencidos, los de esta
  semana y las calibraciones vencidas o que vencen en los próximos 14 días. Cada tarjeta pide lo
  mismo que ya pedían "✅ Calibrado" (fecha, certificado, proveedor) y "✔ Hecho" (fecha, horas,
  comentarios). Se abre desde **🔧 Equipos**, **🛠️ Mtto**, **HOY** (cuando hay 2 o más
  pendientes) y el menú **Crear**.
- **El cierre de cada ronda dice cómo quedó el laboratorio**: en gases, qué cilindros quedaron
  por debajo del nivel de reposición y cuáles tuvieron una caída que revisar; en equipos, qué se
  registró, qué quedó para después y el % de calibraciones vigentes.

### Cambió
- En la ronda de gases, una tarjeta vacía **ya no** guarda la lectura anterior por omisión: una
  lectura es evidencia. Para repetirla se toca **= Igual que la última**.

### Arreglado
- Salir de la ronda de gases a medias con ✕ dejaba las lecturas ya capturadas solo en memoria:
  se perdían al recargar. Ahora se guardan al salir.
- Regresar a un cilindro dentro de la misma ronda y corregir su valor ya no duplica la fila en
  el resumen, y la caída se calcula contra la lectura del día anterior, no contra la recién
  capturada.

### Para desarrollo
- **`js/uiflow.js` es LA primitiva de "una cosa a la vez"** para toda la plataforma fuera de
  Operación: `uiFlowOpen({id, title, subtitle, steps, state, startAt, saveLabel, onStep,
  onFinal, onClose})`. Cada paso es `{key, section, title, render(host), save(host),
  onLater(), blocked()}`. **uiFlow no guarda nada**: cada `save` escribe con el escritor único
  de su módulo. `uiFlowModel` y `uiFlowNextIndex` son PURAS (`tests/uiflow.node.js`).
- `opcards.js` no se tocó: sus tarjetas son los campos del formulario de Operación en su lugar.
- `invEquipmentRoundPick(src)` (PURA) decide qué entra a la ronda de equipos y en qué orden;
  `INV_EQ_ROUND_CAL_DAYS` = 14.
- `invCalRegister` e `invMaintMarkDone` aceptan `opts.silent` (sin toast); lo demás igual.
- Se retiró el overlay `.reading-round-overlay` y las funciones `invRoundNext/Prev/Skip/Finish`.
  `kia_inv_round` sigue siendo la llave de la ronda a medias.
- Orden de carga: `app.js → uiflow.js → cop15.js → …`.

## 2.20.0 — Libera el Técnico; las fallas de VETS las decide quien aprueba (2026-09-29)

### Cambió
- **Técnico y Especialista liberan**: pueden enviar a aprobación con la firma del liberador.
  **Aprobar** sigue siendo solo de Signatario y Assistant Manager / Manager, y nadie aprueba
  una prueba que él mismo liberó. El Practicante no libera.
- **Las fallas de las verificaciones de VETS las decide solo quien aprueba**, en la sub-pestaña
  **Aprobación** (dentro de Liberación), antes de aprobar. Quien adjunta la prueba o la libera ya
  no ve esas fallas ni lo detienen: la vista previa dice "las revisa quien aprueba la prueba".
  Las que el laboratorio ya clasificó se aplican solas; las nuevas y las Importantes sin
  justificar las resuelve el aprobador con **⏳ Decidir la falla de VETS**, junto a "Aprobar y
  archivar". Quien liberó la prueba no puede decidirlas.
- Datos → Regulaciones la ven quienes aprueban o editan límites.
- La matriz de Roles y permisos separa liberar de aprobar.

### Arreglado
- **Cambiar de usuario dejaba la pantalla con la sesión anterior**: con Liberación o Aprobación
  abiertas, un Signatario veía los avisos y candados del Técnico que acababa de salir. Ahora la
  pantalla se repinta con los permisos de la sesión nueva.
- La longitud del PIN ya no depende de poder liberar: sin esto, a un Técnico sin longitud
  grabada se le habría exigido un PIN de 6 dígitos al entrar.

### Para desarrollo
- `test.release` se suma a Técnico y Especialista. `test.approve` es decidir fallas de VETS:
  `vetsCanDecide()` = `test.approve`; **`vetsCanDecideFor(v)`** exige `pending-approval` y
  `authCanApproveVehicle(v)` (rol + no ser quien liberó). `vetsDecideApply` y
  `vetsPolicySet` (default) usan esos candados.
- Al adjuntar nadie decide (`view.decides = false` en vista previa y en `vetsApply`).
- El candado de fallas pendientes pasó de `submitToApproval` a **`approveAndArchive`**
  (`_aprVetsWhy`, que también da el motivo del botón en doble ciego y en revisión dirigida).
  `vetsRenderApprovalNote` llena `#appr-vets-note`.
- `authUpdateUI` repinta Liberación o Aprobación (sub-pestaña `#lib-panel-aprobador`) si
  están abiertas. `pnPinLenForRole` ya no mira `test.release`.
- Pruebas actualizadas a la regla nueva: `vets.node.js`, `roles.node.js`, `roles.e2e.js`,
  `v250.e2e.js` y `v2180.e2e.js` (este último, reescrito: el Técnico adjunta y envía; la
  Signataria decide al aprobar; quien liberó no decide; cambiar de usuario repinta).

## 2.19.1 — Liberación dice bien de quién es el siguiente paso (2026-09-29)

### Arreglado
- **Mensaje contradictorio al Técnico.** El botón "Enviar a aprobación" le decía "decide
  primero la falla de VETS", que no es su paso: enviar lo hace el Signatario o Manager. Ahora el
  motivo es ese, en los tres caminos del botón (emisiones, formato simple y sin regulación).
- **El botón para decidir las fallas de VETS estaba lejos de donde se atora el liberador.**
  Ahora, junto a "Enviar a aprobación", una nota dice el siguiente paso: al liberador con fallas
  pendientes le pone ahí el botón **⏳ Decidir la falla de VETS**; a quien no libera le dice que
  enviar (y decidir VETS) lo hace el liberador. Todo pasa en la pestaña Liberación, no en
  Aprobación.

### Para desarrollo
- `_libRoleWhy()` (cop15.js) es el motivo de rol para el botón de enviar; manda sobre cualquier
  otro motivo. `vetsRenderActionNote(v)` (vets.js) llena `#lib-action-note`; la llama
  `vetsRenderLibStatus` y el camino de formato simple de `loadRelease`.
- `tests/v2180.e2e.js` +3.

## 2.19.0 — Técnico y Especialista llenan el checklist de liberación (2026-09-29)

### Nuevo
- **Técnico y Especialista pueden marcar el checklist de liberación** (objetos retirados del
  vehículo y evidencia documental). Antes solo Signatario y Manager, aunque quien retira los
  objetos suele ser el técnico.
- El checklist dice **quién lo marcó por última vez** y que **el liberador lo confirma con su
  firma** al enviar a aprobación (la firma congela el checklist en la línea de tiempo, como
  siempre). Cada marca queda en el historial de cambios.
- Liberación le dice al Técnico lo que sí puede hacer ahí: adjuntar la prueba de VETS y llenar el
  checklist.

### Sin cambios
- Enviar a aprobación sigue siendo solo de Signatario y Manager. El Practicante no llena el
  checklist. El F05 no cambia.

### Para desarrollo
- Permiso nuevo **`test.checklist`** (Técnico, Especialista; Signatario y Manager por `*`).
  `releaseChecklistSet` lo pide en vez de `test.release` y audita `checklist_liberacion`.
- Pruebas: `tests/roles.node.js` +3, `tests/v2180.e2e.js` +6 (el Técnico llena el checklist).

## 2.18.0 — Técnico y Especialista adjuntan la prueba de VETS (2026-09-29)

### Nuevo
- **Técnico y Especialista pueden adjuntar la prueba de VETS** en Liberación (📎 Adjuntar prueba
  VETS). Se llenan los gases, el dinamómetro y la fecha, igual que cuando lo hace un Signatario.
  El Practicante no adjunta.
- **Las fallas las sigue decidiendo quien libera.** Si el archivo trae una verificación que falla
  por primera vez, o una clasificada como Importante, el Técnico la ve marcada con ⏳ y puede
  adjuntar de todos modos; queda "por decidir". El Signatario la resuelve con **Decidir…** junto
  a la prueba VETS: la clasifica para todo el laboratorio o justifica la Importante.
- **No se envía a aprobación con fallas de VETS por decidir.** El botón de liberar lo explica al
  tocarlo, y "Enviar a aprobación" abre la decisión.
- Las fallas que el laboratorio ya clasificó se aplican solas, adjunte quien adjunte. Si alguien
  la clasifica en otro vehículo después, la pendiente se resuelve sola.

### Cambió
- Liberación le dice al Técnico que no libera pero sí puede adjuntar VETS.
- Revisión dirigida: una falla sin decidir se muestra como tal, no como "Importante".

### Para desarrollo
- Permiso nuevo **`test.vets`** (Técnico, Especialista; Signatario y Manager por `*`), con su
  etiqueta en `AUTH_PERM_LABELS`. `vetsAttachStart('liberar')` y `vetsApply` piden `test.vets`.
- **`vetsCanDecide()`** = `test.release` de la sesión. `vetsApply` lo recalcula en la capa de
  datos: sin él descarta niveles y justificaciones que lleguen y no escribe política.
  `vetsBlockers` no exige clasificar ni justificar cuando `view.decides === false`; VIN y prueba
  duplicada siguen bloqueando a cualquiera.
- **`vetsPendingDecisions(summary, policy)` (PURA) es LA definición de "fallas por decidir"**:
  nivel vacío sin política vigente → `clasificar`; Importante sin justificación ≥ 5 → `justificar`.
  La usan la franja de Liberación, el botón de liberar y `submitToApproval`.
- `vetsDecideBlockers` (PURA), `vetsDecideOpen`, `vetsDecideApply` (candado `test.release`; sella
  `decidedBy`/`decidedAt` en `checksFail`, línea de tiempo "Fallas de VETS decididas", auditoría
  `vets_fallas_decididas` con antes/después y `vetsPolicySet` para las nuevas).
- Pruebas: `tests/vets.node.js` 127 → 153, `tests/roles.node.js` 47 → 51 y E2E nuevo
  `tests/v2180.e2e.js` (Técnico adjunta el reporte real, Signatario decide).

## 2.17.1 — Adjuntar VETS con el reporte de Excel sin tablas de datos (2026-09-29)

### Arreglado
- **"No se pudo leer el archivo de VETS: este archivo no trae las tablas de datos…"** con un
  reporte real de STARS VETS (WLTC 3b, CL4 48V). Esa exportación trae la hoja TestDetails y el
  reporte visible (VETS Report, Limit Checks, OBD II), pero no las tablas ocultas CycleResults,
  CustomFields, límites ni OBDIIResults. Cascade ahora lee del reporte visible lo que falta:
  resultados de emisiones (fila Total de "Bag Analysis Results"), fecha y hora de la prueba, VIN,
  conductor, kilometraje, verificaciones con su estadística, índices de manejo, MIL y OBFCM.
  Lo que ese reporte no trae (configuración capturada en VETS, operador, OBFCM antes/después)
  se queda vacío; no se inventa.
- **48V: CALID y CVN del módulo equivocado.** El registro OBD trae un bloque por módulo (motor y
  batería); se guardaba el último leído, que en un 48V es la batería (BECM). Ahora manda el
  módulo de control del motor. Esto afecta la comparación de CALID/CVN de la Revisión dirigida.

### Para desarrollo
- `vetsExtract` delega en **`vetsExtractFromReport(sheets, td)`** (PURA) cuando hay TestDetails
  pero no CycleResults. El registro es el mismo, con `source: 'reporte'`.
- El reporte visible se lee SIEMPRE por etiqueta: `vetsReportValue` (valor a la derecha de una
  etiqueta), `vetsReportBlock` (tabla a partir de su renglón ancla: encabezados arriba, filas
  mientras haya valores), `vetsReportChecks` (cada encabezado con "Checked Parameter" + "Status"
  abre una tabla). La tabla de límites se ancla por sus filas Limit/Status, no por su título (es
  el nombre de la norma).
- Lo común a las dos rutas vive en `_vetsIdentity`, `_vetsDynoAmbient` y `_vetsObdLogger`.
  `_vetsObdLogger` agrupa por `S09EcuNumber` y elige el ECU con ECM/Engine en `ECUNAME`.
- `VETS_SHEETS` suma `VETS Report`, `Limit Checks` y `OBD II`.
- Fixture nuevo `tests/fixtures/vets-eu-reporte-48v.json`, extraído con el lector independiente
  en Python; coincide celda por celda con el lector de JS sobre el .xlsx original.
  `tests/vets.node.js`: 99 → 127 casos.

## 2.17.0 — Arranque rápido (2026-09-29)

Se midió antes de tocar nada: teléfono 427×840 con la CPU a ¼, el bundle de producción y un
laboratorio realista (60 vehículos con firmas, producción de todo el catálogo, 500 pruebas, 20
semanas, 2 000 eventos de auditoría, ~1.4 MB). HOY quedaba usable a los **6.4 s**.

### Cambió
- **La app abre 3.5 veces más rápido**: HOY usable a los **~1.8 s** en ese mismo teléfono.
  Qué se llevaba el tiempo, en orden:
  1. **Medir el almacenamiento (~2.4 s)**: para calcular cuánto ocupa cada clave se creaba un
     `Blob` por valor, que viaja al proceso del navegador; y la pestaña Sistema de Datos lo
     pedía **8 veces al arrancar y otras 8 en cada guardado**.
  2. **Armar Datos (~1.2 s)**: Alpine construía las seis pestañas de Datos (y evaluaba cada una,
     incluso las ocultas) antes de poder mostrar HOY.
  3. Los botones de ayuda "?" buscaban su etiqueta recorriendo la página entera una vez por
     cada campo (~350 ms en cada cambio de pestaña).
- **Datos se arma la primera vez que lo abres** en la sesión: esa primera visita tarda ~2 s en
  el teléfono de prueba (~0.5 s en uno real); las siguientes son inmediatas.
- **Cada guardado es más ligero** (ya no dispara ocho mediciones del almacenamiento).
- Nada cambió en lo que ves ni en los datos. El aviso de almacenamiento casi lleno sigue igual;
  la revisión de espacio antes de una operación crítica sigue midiendo al momento.

### Medido y descartado
- Cargar el catálogo de configuraciones bajo demanda: tarda **6 ms**, no vale la pena.
- Lo que queda (~1.1 s) es leer los 3.3 MB de JavaScript del archivo único. Bajarlo exige dividir
  el archivo, lo que choca con el modo sin conexión de un solo archivo: ronda propia si hace falta.

### Para desarrollo
- `pnStorageScan(opts)` está memoizado:
  - se invalida con `data:saved` y con `pnStorageScanInvalidate()`;
  - tiene un TTL de 3 s;
  - `{fresh:true}` fuerza un escaneo nuevo, y lo usa `storageFreeBytes`.
- `pnUtf8Len` (PURA) reemplaza a `new Blob([v]).size`.
- `#pn-alpine-root` lleva `x-ignore`. `pnAlpineEnsure()` lo arma en `switchPlatform('panel')` y
  en `pnSwitchTab`: quita el atributo **y** las marcas internas `_x_ignore` (sin eso,
  `initTree` lo sigue saltando).
- `cascadeInjectTooltips` arma un mapa `label[for]` una sola vez por llamada.
- `bootMark(paso)` cronometra cada paso de `initializeSystem` en `window._bootMarks`.
- **Pruebas**:
  - `tests/perf.e2e.js` es el presupuesto. HOY ≤ 2.5 s (mediana de 3) y primera visita a Datos
    ≤ 2.5 s mostrando su contenido. **Solo puede bajar.**
  - `tests/perf.node.js` corre en CI y fija `x-ignore`, sin Blob, el memo y `pnUtf8Len`.

## 2.16.0 — Cada rol ve lo suyo (2026-09-29)

Datos tiene 16 pestañas y Plan 11, y todos veían todas: un Practicante abría Reglas, Producción o
Auditoría para encontrarse con que no podía hacer nada ahí.

### Nuevo
- **Cada quien ve las pantallas que puede usar.** Qué se oculta y para quién:

  | Pantalla | La ve quien puede… |
  |---|---|
  | Plan → Producción, Reglas, Recuperación, Simulador | administrar el plan |
  | Datos → Usuarios | ver usuarios |
  | Datos → Regulaciones | liberar pruebas o editar límites |
  | Datos → Homologación | importar homologación |
  | Datos → Auditoría (y el 🕘 de arriba) | consultar el historial |

  Lo demás lo ven todos. Signatario y Manager ven todo.
- **Una sección que queda sin pantallas para tu rol desaparece** (p. ej. "Planeación" para un
  Técnico). El buscador **Ir a…** tampoco las ofrece.
- **Si un enlace lleva a una pantalla que tu rol no ve, te lo explica**: para qué es, qué roles
  la ven y que un Manager puede cambiar tu rol. No abre una pantalla donde no puedes hacer nada.
- **Cambiar el rol aplica al instante**, sin recargar. Si estabas en una pantalla que dejas de
  ver, te lleva a la primera que sí ves.
- Datos → Usuarios → **Roles y permisos** suma la sección **"Pantallas que ve"**, sacada de la
  misma regla.

### Importante
- **Ocultar no es el candado.** Cada acción sigue con su permiso en la capa de datos
  (`authRequire`): si alguien llega a una pantalla por otro camino, el sistema bloquea igual.

### Para desarrollo
- `UI_TAB_VIEW` (app.js) es LA definición de quién ve cada pestaña: `{perms, label, why}`, basta
  con uno de los permisos.
- `uiTabVisibleFor(role, tabId, has)` es PURA y `uiTabHiddenWhy` arma el motivo.
- Se aplica en `uiTabGroupsSync` / `uiTabGroupsGo`, en el envoltorio de `xxSwitchTab` (explica
  y no cambia), en `uiNavRegistry` y en los `[data-needs-tab]`.
- `uiTabRolesApply()` lo reaplica desde `authUpdateUI` y `authRefreshCurrentRole`.
- Pruebas: 12 casos nuevos en `tests/roles.node.js` y `tests/v2160.e2e.js` (15).

## 2.15.0 — Avisos de relevo: "te toca a ti" (2026-09-29)

Hasta ahora, nadie se enteraba de que un vehículo esperaba su aprobación hasta que alguien se lo
decía en persona: la campana solo guardaba los avisos de este equipo.

### Nuevo
- **Avisos de relevo.** Tras cada cambio (de este equipo o de otro), la app compara cómo estaba
  cada vehículo y avisa a quien le toca:
  - **A aprobación** → a quien puede aprobar: "…05555 espera tu aprobación · Lo liberó Beto".
    **Abrir** lleva a Liberación → Aprobación con ese vehículo ya cargado.
  - **Devuelto** → a quien lo liberó: "Te devolvieron …08888: motivo · Lo devolvió Ana".
    **Abrir** lleva a Liberación con ese vehículo para corregir.
  - **Aprobado** → a quien lo liberó: "…08888 quedó aprobado". **Abrir** lleva al Historial.
  - **Soak terminado** → entra al mismo canal (ya avisaba con sonido y notificación; ahora
    también queda en la campana y Abrir lleva a Operación).
- Nunca te avisa de lo que hiciste tú (se compara con quién liberó, devolvió o aprobó, por la
  sesión, no por el nombre escrito en la firma). El mismo aviso no se repite.
- **En la campana**: Todos / Solo los míos / Ninguno (se guarda en este equipo), y un botón
  para que el sistema también avise con la app en segundo plano (el permiso se pide solo si lo
  tocas).

### Cambió
- **La campana cuenta solo lo que pide algo de ti**: avisos de relevo, errores y advertencias
  sin leer. Antes contaba cada "Guardado" y cada "actualizado desde otro dispositivo", así que
  casi nunca estaba en 0.
- El centro de notificaciones habla por identidad, no por posición: si llegaba un aviso nuevo
  mientras estaba abierto, "×" podía quitar el renglón equivocado.

### Límite (dicho, no escondido)
- Los avisos llegan **con la app abierta**, aunque esté en segundo plano. Con la app cerrada
  haría falta Cloud Functions, que es plan de pago de Firebase.

### Para desarrollo
- `js/handoff.js` (nuevo, carga después de `opcards.js`).
- `handoffEventsFor(prev, next, user)` (PURA) es LA definición de un aviso de relevo; recibe
  fotos de `handoffSnapshot` / `handoffVehSig`.
- La identidad es `signatures.*.sessionUserName` (respaldo `signerName`) y `pendingReturn.by`,
  comparadas con `handoffNameKey`.
- La base se toma al cargar `handoff.js`, antes de cualquier sync. Se compara en `data:saved` y
  tras `_fbAfterAutoMerge('cop15')` (envuelta). Lo que llega de la nube al conectar también
  avisa.
- La bitácora vive en `kia_handoff_log` (`items` + `seen`); los ids son estables.
- La preferencia es `uiPref('handoff')`.
- Pruebas: `tests/handoff.node.js` (24) y `tests/v2150.e2e.js` (17, teléfono 427×840, cuatro
  roles).

## 2.14.0 — ¿Se guardó? ¿Lo ven los demás? (2026-09-29)

El #131 ("guardé una hora y en el otro equipo no está") fue de **confianza**: el técnico guardaba
y no tenía cómo saber si el otro equipo ya lo veía. Desde 2.9.0 la app sí lo sabe, vehículo por
vehículo; ahora lo dice.

### Nuevo
- **Chip de nube por vehículo** en Operación, Liberación, Aprobación y el encabezado del modo
  tarjetas:
  - ☁ **En la nube · 10:42**: los demás equipos ya ven esta versión. Si la subió otro equipo,
    dice cuál ("desde Tablet celda 2").
  - ⏳ **Por subir**: guardado aquí, sale solo en unos segundos. Si tarda más de dos minutos dice
    desde cuándo.
  - ⚠ **Sin subir: sin conexión** (o el motivo): lo guardado está seguro en este equipo.
  - 💾 **Solo en este equipo**: la sincronización está apagada.
  Al pasar de ⏳ a ☁ el chip cambia con un fundido corto.
- **Historial**: el aviso aparece solo en los vehículos que NO están en la nube.
- **Indicador de arriba**: cuenta lo pendiente ("⏳ 2 por subir"). Al tocarlo abre una hoja en
  palabras: qué falta, desde cuándo, si los cambios de otros llegan al momento o cada 5 minutos,
  y **Intentar ahora**. Los ajustes técnicos quedan en "Equipos y ajustes".
- **Equipos del laboratorio** (Datos → Sistema): cada equipo se registra con su nombre, versión y
  última vez que se vio. Marca cuáles están al día, atrasados o **sin confirmar** (podrían ser
  anteriores a 2.9.0). Mientras haya uno activo sin confirmar, se sigue escribiendo la copia
  completa de Pruebas para él; cuando no quede ninguno, se puede hacer la 3.0.0.
- **Nombre del equipo**: se pide en la hoja del indicador si falta, y se edita en Datos → Sistema.

### Cambió
- El toque en el indicador ya no abre directo los ajustes técnicos (oscuros, en inglés a medias):
  abre la hoja nueva, y desde ahí se llega a ellos.

### No incluido (a propósito)
- **HOY no lleva un chip por vehículo**: sus filas son actividades, no expedientes, y el
  indicador de arriba (visible en HOY) ya cuenta lo que falta por subir.
- Un equipo con versión anterior a 2.14.0 **no se registra** (no tiene el código): se conoce solo
  porque escribió en la nube. Si ya subió vehículos uno por uno es 2.9.0 o más nueva; si solo
  escribió copias completas queda "sin confirmar".

### Para desarrollo
- `fbVehStateOf(v, known, st)` (PURA) es LA definición del estado en la nube de un vehículo
  (`nube | por-subir | error | sin-sync`); `fbVehStateLabel(s, opts)` (PURA) su texto. Nadie más
  compara huellas por su cuenta.
- Cuándo y desde qué equipo llegó a la nube sale del **documento** (`serverTs` + `writer`, en
  `kia_fb_veh_known.info`), nunca del vehículo: no se agregaron campos al vehículo ni cambió
  `revContentHash`.
- `fbVehChipHTML(v, {compact, quiet})` + `fbVehChipsRefresh()`; se repintan tras cada ciclo, en
  `data:saved` y con `online`/`offline`.
- Registro: `devices/{FB_DEVICE_ID}` (`fbDeviceBeat`, a lo más cada 30 min). Escritores vistos en
  `kia_fb_devices.seen` (`_fbWriterSeen`: `veh` = sube vehículos uno por uno).
  `fbDevicesView` (PURA) clasifica y da `blockers3`.
- `fbSyncSheetModel` (PURA) es el contenido de la hoja.
- Pruebas: 33 casos nuevos en `tests/vehsync.node.js` y 22 en `tests/v2140.e2e.js` (teléfono 427×840).

## 2.13.0 — Operación en el teléfono: una cosa a la vez (2026-09-28)

### Nuevo
- **Operación en tarjetas**: en el teléfono, una pregunta por pantalla (tu propuesta, estilo
  Reigns). Arriba: ✕, el VIN, "Operación" y la sección con su avance ("Preacondicionamiento · 3 de
  10"), más una barra por sección que se puede tocar para saltar. Abajo: **‹**, **Después** y un
  botón grande **Guardar ▸** al alcance del pulgar. No se ve nada más de la app.
- **Guardar** guarda (el mismo guardado de siempre) y pasa a la siguiente; **Enter** también.
  Un dato obligatorio vacío no deja guardar y se marca en el campo (2.12.0).
- **Después** avanza sin exigir el dato. Operación dura días (recepción hoy, preacondicionamiento
  mañana): nadie queda atrapado en una tarjeta.
- **Deslizar solo cambia de tarjeta; nunca guarda ni decide.** A diferencia de Tinder, un
  deslizamiento accidental no puede afirmar un dato que es evidencia del laboratorio.
- **Resumen al final**: cuánto falta por sección, "Seguir con lo que falta" (solo pregunta lo
  pendiente) y el siguiente paso de siempre (▶ Iniciar prueba, 📤 Enviar a liberación…). Al iniciar
  la prueba aparecen solas las tarjetas de la verificación en el dinamómetro.
- **Al volver a abrir el vehículo** empieza en el primer dato que falta.
- Los tres DTC son una sola tarjeta; Target y Dyno Set de cada coeficiente van juntos.

### Cuándo se usa
- Solo en el teléfono (pantalla ≤ 640 px con dedo) y para **Practicante y Técnico**. ✕ vuelve al
  formulario completo y lo recuerda en ese equipo; el botón **📇 Una cosa a la vez** (junto a
  Guardar en Operación) lo enciende en cualquier equipo y para cualquier rol.

### Para desarrollo
- `js/opcards.js` (nuevo, carga después de review.js). **No es un segundo formulario**: las
  tarjetas son los mismos `.form-group` en su lugar y `body.op-cards` esconde todo lo demás. Mover
  los campos a otra capa rompería el autoguardado, los "faltan N" y los cálculos derivados, que
  escuchan `input`/`change` en `#op-content`.
- `opCardsFrom(groups)` (PURA): orden, secciones, pendientes. `opCardsWanted(pref, isPhone, role)`
  (PURA). `uiPref('cardMode')` = `'auto'` | `true` | `false` (no se sincroniza).
- Ganchos envueltos (patrón de `saveDB` en firebase-sync): `loadVehicle` (entra si corresponde),
  `switchPlatform` y las pestañas de Pruebas (salen), `cascadeGoToField` (en tarjetas lleva a la
  tarjeta del campo).
- Pendiente declarado: **el Alta en tarjetas** queda para un parche (la cascada de región → modelo →
  … cambia de campos a cada elección y merece su propia prueba).
- Pruebas: `tests/opcards.node.js` (12) y `tests/v2130.e2e.js` (22, teléfono 427×840 con dedo):
  entrar solo, un obligatorio vacío no avanza, Guardar y Enter guardan, deslizar no guarda, resumen,
  lo capturado por tarjetas = por formulario, ✕ y 📇, escritorio no entra solo.

## 2.12.0 — El error va en el campo, no en un aviso que se va (2026-09-28)

### Cambió
- **Un dato que falta o está mal se marca EN su campo**: borde rojo, ⚠ y el motivo debajo, y la
  pantalla lleva a él (abre la sección plegada, hace scroll y lo enfoca). Antes había 173 avisos de
  validación arriba que se iban en segundos; en el teléfono el campo quedaba lejos.
  - **Alta**: VIN ("Tiene 6 de 17"), VIN con prueba abierta, propósito, operador, modelo, modelo y
    motor manuales, fecha de alta.
  - **Operación**: el "faltan N" del encabezado de cada sección es un botón que lleva al primer
    faltante de ESA sección. Los faltantes al enviar a liberación también se marcan en el campo
    (la lista que lleva a cada uno ya existía desde v23.4).
  - **Liberación**: la lista de "Faltan N campos" para el PDF ahora se toca y abre ese vehículo en
    Operación con el campo enfocado. Los gases que faltan o pasan el límite se marcan en su casilla.
  - **Aprobación**: los gases que faltan o no coinciden con el liberador se marcan en su casilla.
  - **Historial → Completar**: la razón de cambio que falta se marca en su campo.
- El error **se quita solo** al corregir el campo. Los lectores de pantalla lo anuncian
  (`role="alert"` ligado por `aria-describedby`).

### Arreglado
- Desde el Plan, **"abrir vehículo" no mostraba Operación**: buscaba la pestaña "operacion" y la
  real es "seguimiento"; cargaba el vehículo sin cambiar de pantalla.
- Ir a un campo que se muestra como fichas (propósito, operador…) dejaba el foco en el botón que
  llevó ahí: el `<select>` está oculto y no toma foco. Ahora se enfoca la ficha.

### Para desarrollo
- **`uiInvalid(el, msg)` es LA forma de rechazar un formulario por un campo** (marca, lleva y
  enfoca; si el campo no existe cae al toast). `uiFieldError` / `uiFieldClear` /
  `uiFieldErrorsClear` / `uiFocusField` / `uiFocusFirstInvalid` en app.js; entienden `data-chips`
  (marca las fichas) y `data-num` (marca la fila). Un listener de `input`/`change` limpia solo.
- `addMissing` (Operación) ahora también llama `uiFieldError`, y `clearMissingMarks` limpia.
- `opSectionMissing` devuelve además `ids` (los `refId` que faltan). `validatePdfCompleteness`
  pasa `refId` en cada faltante.
- **`cascadeOpenInOperation(vehicleId, fieldId)` es LA forma de abrir un vehículo en Operación
  desde otra pantalla** (usa `dashGo('cop15','seguimiento')`); `tpOpenVehicleFromPlan` la usa.
- Pruebas: `tests/v2120.e2e.js` (14, a 427×840).

## 2.11.0 — Una bienvenida sin parpadeo (2026-09-28)

### Arreglado
- **Al abrir se veía la app "cruda" unos segundos** antes de la pantalla del PIN. Medido con el
  código anterior en un teléfono de gama media simulado: la app sin armar estaba a la vista de 0.6
  a 2.7 s, luego un splash azul marino y luego el PIN claro. Eran cuatro pantallas distintas; ahora
  es una sola que cambia.

### Cambió
- **La bienvenida está en pantalla desde el primer instante** (logo KIA EmLab + barra en
  movimiento), en los colores claros del acceso. Se retiró el splash oscuro.
- **El PIN aparece en la misma tarjeta**: el logo no se mueve y lo nuevo entra suave debajo.
- **Al entrar dice "Bienvenido, Ana"** mientras se prepara la app, y la app aparece con un fundido.
  Se quitó el aviso "Bienvenido" de arriba (sobraba).
- Con sesión abierta: bienvenida → app, sin pasar por el PIN.
- La barra se mueve aunque el teléfono esté ocupado (antes una barra de "%" se quedaba congelada
  justo mientras cargaba). Con "reducir movimiento" la barra queda quieta y el fundido es corto.
- En la app instalada en Android, la pantalla con la que abre el sistema ya es clara
  (`manifest.json` → `background_color`).

### Para desarrollo
- `#auth-overlay` existe desde el HTML (`index.html`, clase `.auth-overlay`, sin `style`) y
  `<html class="booting">` en `index.html` y en el encabezado de `build.sh`.
- **`bootStage(etapa, info)` (app.js) es LA máquina de estados** (`arranque → pin → entrando →
  lista`); `bootStageAllowed` (PURA) solo deja avanzar, volver a `pin` (bloqueo/cerrar sesión) y
  nunca repetir `arranque`. Reemplaza a `splashShow/Update/Hide` (retirados con sus 50 líneas de
  CSS). `bootProgress(msg)` cambia el texto.
- Tras el PIN, `authCreateSession` pasa a `entrando` y difiere `initializeSystem` dos cuadros para
  que "Bienvenido" se pinte primero. La salida arranca tras un cuadro pintado y se retira en
  `transitionend` (con respaldo de 1.5 s): con un reloj fijo el `display:none` llegaba antes de que
  la transición empezara.
- **Red de seguridad**: un `setTimeout(0)` al inicio de `initializeSystem` corre cuando termina o
  truena; si hay sesión y no se llegó a `lista`, abre la app.
- Pruebas: `tests/v2110.e2e.js` (20, CPU ×4 a 427×840) con muestreo por cuadro desde
  `addInitScript`: ningún cuadro con la app descubierta antes de `lista`, etapas en orden, nunca un
  fondo oscuro, fundido real, movimiento reducido y bloqueo. Mutación comprobada.

## 2.10.0 — Si algo falla, se dice — y el reporte trae el código (2026-09-28)

### Nuevo
- **"Algo falló al hacer eso"**: si el programa falla justo después de que tocaste algo, aparece
  un aviso con el botón **Reportar** (abre el 🐞 con todo adjunto). Antes no pasaba nada visible:
  casi todos los reportes decían "no hace nada".
- **Un botón bloqueado dice por qué** al tocarlo: liberar ("Captura NOx para poder liberar"),
  aprobar ("Los valores de CO no coinciden con los del liberador…"), revisión dirigida, VETS y
  Corregir alta. El botón sigue bloqueado igual que antes.

### Cambió
- **El reporte 🐞 trae el código donde falló**, como texto (se puede buscar y copiar; una imagen no):
  - el archivo y la línea reales (`js/cop15.js:4819`), no la línea del archivo compilado
    (`index.html:44387`, como llegó el #103);
  - un enlace a esa línea en GitHub, **en el commit exacto de la versión que corría**;
  - un fragmento de ±6 líneas con la línea del error marcada;
  - la cadena de llamadas;
  - tus últimos 15 toques (pantalla y botón). **Nunca lo que tecleaste**; un VIN en la etiqueta de
    un botón sale como `[VIN]`.
- Los errores que ocurren sin que nadie toque nada (sincronización de fondo, temporizadores) no
  interrumpen: se guardan para el siguiente reporte.

### Para desarrollo
- `build.sh` marca cada módulo con `// @@module js/x.js` y, después de insertar jsPDF y Alpine,
  reemplaza `BUG_LINE_MAP` (en UNA línea) con `{tag, mods:[[inicio, archivo, fin]]}`. Inyecta
  `APP_COMMIT` (`git rev-parse HEAD`).
- **El quitado de `console.*` conserva los saltos de línea** (si no, todo lo que va después se
  recorre y el mapa miente). `tests/bugreport.node.js` compara cada función muestreada del bundle
  con su archivo fuente; si el bundle es más viejo que `js/`, lo dice y no juzga.
- Puras en bugreport.js: `bugMapLine`, `bugLocate`, `bugParseStack`, `bugPermalink`, `bugExcerpt`,
  `bugIsNoise`, `bugWhereFailed` (el fragmento sale del `<script>` en línea; en desarrollo solo el
  enlace). `bugBuildIssueBody` sigue pura; un reporte viejo de la cola sale igual que antes.
- app.js: `_bugRecordError` guarda `url`, `col` y `stack`; `window._bugCrumbs` (RAM, 15);
  `_uiErrorNotice` avisa solo si hubo un toque en los últimos 4 s y a lo más cada 10 s.
  `showToast` acepta un 5º argumento: la etiqueta de la acción.
- **`uiExplainDisabled(btn, motivo)` es LA forma de deshabilitar un botón de acción**: sigue usando
  `disabled` (el candado real está en la capa de datos y las pruebas leen `.disabled`) y el motivo
  sale con `pointerup`, que Chrome sí entrega sobre un control deshabilitado.
- Pruebas: `tests/bugreport.node.js` (38) y `tests/v2100.e2e.js` (17, sobre el bundle compilado:
  un error real dentro de `refreshAllLists` → `js/cop15.js:línea` exacta, enlace al commit y
  fragmento con la misma línea del fuente).

## 2.9.0 — Cada vehículo viaja solo: la nube ya no se llena (2026-09-28)

### Cambió
- **Cada vehículo se sube a la nube en su propio documento.** Hasta 2.8.0 todos los vehículos
  viajaban juntos en un solo documento con tope de 1 MB; con las firmas incrustadas ya iba al
  75 % (42 vehículos). Al llenarse, ese equipo seguía guardando local pero **los demás dejaban de
  ver sus cambios de Pruebas**. Ahora el número de vehículos no tiene tope.
- Al guardar se sube **solo el vehículo que cambió**. Antes cada guardado subía todos.
- Los cambios de otro equipo llegan solos en unos segundos (aviso en vivo). En los equipos que
  trabajan sin aviso en vivo (conexión de respaldo por REST) se revisa cada 5 minutos mientras la
  app está a la vista — antes no se veían hasta recargar.
- **Datos → Sistema → Capacidad** explica el modelo nuevo: la fila de vehículos pasa a ser la copia
  para equipos sin actualizar, se mide el vehículo más pesado, y se dice si hay vehículos de este
  equipo pendientes de subir.

### Convivencia con equipos sin actualizar
- No hace falta actualizar todos el mismo día: se sigue subiendo la **copia completa** de siempre
  para los equipos en 2.8.0 o anterior, mientras quepa. Lo que suba un equipo viejo llega a los
  nuevos por la copia y estos lo pasan a sus documentos.
- Cuando la copia completa deje de caber, **este equipo sigue sincronizando** (ya no sale el aviso
  rojo) y sale una alerta: los equipos sin actualizar dejaron de recibir cambios de Pruebas.
- Retirar la copia completa (y el espejo del historial de 2.6.0) queda para cuando todos los
  equipos estén en 2.9.0: ese sí será un cambio que no conviva (3.0.0).

### Para desarrollo
- `stations/KIA-EMLAB/vehicles/{fbVehDocId(v)}` = `{json, vin, id, rev, deleted, writer, serverTs}`.
  El id del documento sale de `vehicle.id`, **no del VIN** (corregir el VIN no mueve el documento).
- `stations/KIA-EMLAB/cop15meta/current` = `{json: fbVehMeta(db), writer, serverTs}`, escrito en el
  **mismo commit** que cada tanda de vehículos: su listener es el timbre de los demás equipos.
  `FB_VEH_META_KEYS` es lista cerrada (`deletedVehicles`, `manualConfigs`): `lastId`/`version` son
  de cada equipo y harían que dos equipos se re-escribieran la meta para siempre.
- `fbVehiclesSync()` = **traer y después subir**, nunca al revés, con un solo ciclo a la vez.
  Trae con `runQuery` por `serverTs ≥ marca de agua − 5 min` (todo si no hay marca o no hay
  vehículos locales) y fusiona con `_fbPullMergeModule(…, {noPushBack, noHistory})`. Sube con
  `fbVehPushPlan` (PURA): vehículos cuyo `_rev` no es el que la nube tiene, y marcas de borrado
  cuyo vehículo ya no existe (una `vin-corregido` conserva el id del vehículo vivo y no borra).
- `kia_fb_veh_known` = `{docs: {docId: rev|'deleted'}, watermark, metaExtra}` (en
  `PN_STORAGE_REGISTRY` como `cache`: si se borra, se relee la nube una vez).
- `_fbPullMergeModule` acepta `opts.noHistory`: el ciclo corre en cada guardado y una foto
  completa por ciclo en `kia_merge_history` es lo que llenó el almacenamiento en v18.1.
- Pruebas: `tests/vehsync.node.js` (35, dos equipos contra un Firestore falso: siembra, edición
  incremental, ediciones simultáneas sin ping-pong, borrado, VIN corregido, 60 vehículos de
  1.7 MB, corte de red a medio lote, convivencia con la copia completa) y `tests/v290.e2e.js` (13).
- Sin reglas nuevas que publicar: el comodín de `firestore.rules` ya cubre `vehicles` y
  `cop15meta`.

## 2.8.0 — Revisión dirigida: aprobar revisando, no retecleando (2026-09-28)

### Nuevo
- **Revisión dirigida** en Aprobación, para pruebas con archivo de VETS. El doble ciego obligaba a
  volver a teclear cinco números; no obligaba a revisar si la prueba era válida. Con el archivo de
  VETS el error de tecleo ya no existe, así que el aprobador ahora **revisa** cinco bloques con lo
  esperado al lado:
  1. **Identidad** — VIN del Alta vs VETS vs ECU, la prueba no está adjunta a otro vehículo, fecha
     de prueba vs preacondicionamiento y reposo requerido, ciclo acorde a la región.
  2. **Montaje** — Target A/B/C e inercia del dinamómetro vs ICMS (Europa) o vs Operación.
  3. **Validez** — verificaciones de VETS según el tratamiento del laboratorio (2.5.0), errores de
     manejo.
  4. **Resultados** — cada gas vs el límite congelado, que el valor enviado sea el de VETS, valores
     improbables, veredicto de VETS.
  5. **OBD / OBFCM** — MIL, exactitud OBFCM, CALID/CVN iguales a los de pruebas anteriores de la
     misma configuración.
- Verde = un toque ("Revisado ✓"). Ámbar o rojo = **"Acepto porque…"** o **devolver al
  liberador**. Un gas sobre el límite o la misma prueba en dos vehículos **no se aceptan**: solo se
  devuelven.
- **Se activa** en Datos → Regulaciones → 🧭 Revisión dirigida, con **fecha efectiva** (hoy o
  después) y la **revisión del procedimiento COP15** que la respalda. Queda en el historial. Hasta
  que alguien la active, todo sigue con doble ciego.
- **Vehículos anteriores**: se sella en el **Alta**. Solo los dados de alta desde la fecha efectiva
  y con archivo de VETS van con revisión dirigida; los demás terminan con **doble ciego**, como
  empezaron. Liberación dice qué flujo le tocará a cada vehículo.
- Queda en el vehículo (`testData.review`), en su línea de tiempo y en el historial: qué bloque
  estaba en qué estado, quién lo revisó, cuándo y por qué aceptó cada excepción.

### Candado
- No se puede aprobar sin los cinco bloques revisados **ni llamando la función directamente**: el
  candado vive en `approveAndArchive` (capa de datos), no solo en el botón.
- El registro del aprobador dice el método (`revision-dirigida`); no simula un doble ciego.

### El F05 no cambia
Sigue imprimiendo lo mismo (resultados del liberador y las dos firmas).

### Límite declarado
La activa quien administra regulaciones: **Signatario o Manager**. En el modelo de permisos los dos
roles tienen todo (`*`); limitarlo solo a Manager exige darle a Signatario una lista de permisos
explícita. Decisión del laboratorio.

### Para desarrollo
- `js/review.js` (nuevo, después de `vets.js`): `reviewFlowFor`, `reviewFlowSealFor`,
  `reviewBlocks`, `reviewReady` (PURAS), `reviewApprovalCheck` (candado), UI de aprobación y de
  activación. `pnState.reviewFlow` (gana el más reciente en el pull del panel).
- `vetsSummary` guarda además los coeficientes del dinamómetro (`dyno`).
- Pruebas: `tests/review.node.js` (38, con las dos exportaciones reales de VETS) y
  `tests/v280.e2e.js` (19, con el Alta real).

## 2.7.0 — Todos los equipos juzgan con los mismos límites (2026-09-28)

### Nuevo
- **Límites compartidos del laboratorio** (Datos → Regulaciones, tarjeta 🔗). Hasta ahora los
  perfiles de regulación vivían en cada equipo y no se sincronizaban: dos equipos podían juzgar el
  mismo resultado con límites distintos.
  - La **primera vez**, un Signatario o Manager publica los límites de su equipo como la
    **versión 1** del laboratorio, con un motivo (procedimiento, oficio, revisión).
  - **Editar un perfil** en Regulaciones publica la versión siguiente para todos.
  - Los demás equipos **toman la versión nueva solos**, siempre que no tengan cambios propios.
  - Si un equipo tiene límites **distintos**, la tarjeta muestra cada diferencia (laboratorio vs
    este equipo) y quien administra regulaciones decide: **Usar los del laboratorio** o **Publicar
    los de este equipo** como versión nueva. **Nunca gana en silencio el último que editó.**
  - Si dos equipos publican a la vez, el segundo **no pisa** al primero: se le pide revisar.
- **Liberación avisa** cuando ese equipo no juzga con los límites del laboratorio, y sale la
  alerta **Regulaciones**.
- Cada versión queda guardada (no se puede modificar) y en el historial de cambios con el antes y
  el después de cada límite.

### Cambió
- La copia congelada del perfil que guarda el liberador (2.2.0) anota con qué versión del
  laboratorio coincidía (`labVersion`). El F05 no cambia.
- Con límites compartidos, un perfil de fábrica que el laboratorio quitó ya no reaparece al abrir
  la app.

### Para desarrollo
- `app.js`: `regProfilesCanonical`, `regProfilesHash`, `regProfilesDiff`, `regSyncState`
  (estados sin-publicar / al-dia / atrasado / cambios-locales / conflicto / distinto),
  `regProfilesLimitMap` — PURAS; `regAdoptShared`. `_regulationsData.shared = {version, hash, at}`.
- `firebase-sync.js`: `fbRegFetchShared`, `fbRegCheck` (adopta solo en `atrasado`),
  `fbRegPublish` (commit: `regversions/v{n}` solo-crear + `settings/regulations`),
  `fbRegPublishWrites`/`fbRegParseShared` (PURAS). Cache `kia_regulations_shared`.
- `firestore.rules`: `regversions` solo-crear.
- Pruebas: `tests/regsync.node.js` (33, dos equipos contra un Firestore falso) y
  `tests/v270.e2e.js`.

## 2.6.0 — El historial de cambios ya no se borra ni se puede editar (2026-09-28)

### Nuevo
- **Historial permanente en la nube.** Cada cambio es un registro propio en la nube que **no se
  puede modificar ni borrar**, con la **hora del servidor** además de la del equipo. Antes el
  historial era una lista recortada a los últimos 90 días (y 2 000 registros) que se subía entera:
  lo viejo desaparecía y cualquier equipo podía reescribirla.
- **Datos → Auditoría → ☁️ Buscar en la nube**: con Desde/Hasta consulta la historia completa, de
  cualquier fecha. Lo reciente (7 días) de todos los equipos llega solo.
- **🔒 Integridad del historial**: cada equipo numera sus registros y cada uno guarda la huella
  (SHA-256) del anterior. La tarjeta dice si todo está completo y sin cambios, o qué falta
  ("faltan los eventos 12–14 de la Tablet 2") o qué se modificó después de escrito.
- **Antes y después** guardados como datos (no solo en el texto) en: límites de regulación, roles
  de operadores, aprobación y archivo, devolución al liberador, edición retroactiva, corrección de
  alta y tratamiento de verificaciones de VETS. La pantalla y el CSV los muestran.
- **Sin conexión no se pierde nada**: los cambios esperan en el equipo y se suben solos. Si algo
  lleva más de un día sin subirse, sale la alerta "Historial" (y un botón "Subir ahora").
- El CSV de auditoría agrega hora del servidor, equipo, número, huella, antes/después y si el
  registro es anterior a 2.6.0.

### Cambió
- El filtro por módulo de Auditoría muestra nombres legibles y agrupa los códigos que significan lo
  mismo (`tp`/`testplan`, `pn`/`panel`). Antes "Test Plan" dejaba fuera la mitad del plan.

### Importante: reglas de Firestore
El "no se puede modificar ni borrar" lo cumple la app (cada registro se crea con la condición de
que no exista). Para que **la base de datos** lo haga cumplir contra cualquiera, hay que publicar
`firestore.rules` (Firestore → Reglas → pegar → Publicar). Sigue pendiente desde 2.3.0. Mientras
tanto, la tarjeta de integridad es la que detecta un registro borrado o editado.

### Convivencia
- Los equipos sin actualizar siguen funcionando: el historial viejo (`audit/current`) se sigue
  escribiendo como espejo y lo que traiga se sube a la colección permanente. Se retira en 3.0.0.
- Lo anterior a 2.6.0 se sube una vez, marcado como migrado (sin cadena: no se puede verificar).
- El respaldo diario sigue guardando los últimos 90 días del caché; la colección permanente no se
  borra nunca.

### Para desarrollo
- `auditLog(module, action, entity, details, opts)` — `opts.before`/`opts.after`. Cada evento lleva
  `v:2, device, deviceName, seq, prev, hash`; `serverTs` lo pone la nube.
- `sha256Hex` (PURA, síncrona), `auditCanonical`/`auditEventHash`, `auditVerifyChain` (PURA),
  `auditMergeEvents` (PURA).
- Bandeja `kia_audit_outbox`, cadena `kia_audit_chain`, marca de migración `kia_audit_legacy_upto`.
- `firebase-sync.js`: `fbAuditCommitWrites` (PURA), `fbAuditFlush`, `fbAuditQuery`,
  `fbAuditFetchRecent`, `fbAuditQueueLegacy`, `fbAuditStatus`. Todo por REST
  `documents:commit` con `currentDocument.exists=false` + `REQUEST_TIME`.
- `firestore.rules`: `auditlog/{id}` → read/create; update/delete denegados; el comodín excluye
  `auditlog`.
- Pruebas: `tests/audit.node.js` (50, contra un Firestore falso con commit atómico y precondición;
  dos equipos) y `tests/v260.e2e.js`.

## 2.5.0 — Importar la prueba de STARS VETS en la liberación (2026-09-28)

### Nuevo
- **📎 Adjuntar prueba VETS** (Liberación, tarjeta de gases). Se elige el Excel que exporta STARS
  VETS (una prueba por archivo) y la app llena:
  - los **gases del liberador** (en la unidad en que el laboratorio los teclea);
  - los coeficientes del **dinamómetro** (Target A/B/C, Dyno A/B/C) y el **ETW**;
  - la **fecha y hora de la prueba**.
  Lee las pruebas de **México** (g/mi, lbf, lb) y de **Europa** (g/km, mg/km, N, kg) y lo convierte
  a las unidades de Cascade. **No necesita internet** y el archivo no se sube: se guarda lo que se
  extrajo, su huella (SHA-256) y el Test Reference de VETS.
- **Nada capturado a mano se pisa solo**: un valor distinto al de VETS se muestra lado a lado y el
  liberador marca si usa el de VETS. Después revisa y **firma como siempre** — el doble ciego no cambia.
- **Identidad**: el VIN del Alta se compara con el que se tecleó en VETS y, en Europa, con el que
  lee el **ECU** del vehículo.
  - VETS y ECU coinciden pero el Alta no → ofrece **✏️ Corregir el VIN** (2.4.0).
  - Alta y ECU coinciden pero VETS no → se puede usar el archivo escribiendo por qué.
  - Ningún VIN coincide → no deja usar el archivo (es de otra prueba).
  - Una misma prueba de VETS **no se adjunta a dos vehículos**.
  - Si VETS capturó otra configuración (p. ej. WGN vs 5DR), lo avisa con el botón de Corregir alta.
- **Verificaciones de VETS** (temperatura de celda, factor de dilución, prefiltro de PM…). La
  primera vez que una falla, el liberador decide qué es para el laboratorio:
  - **Importante** — se justifica en cada prueba o no se puede aplicar el archivo;
  - **Informativa** — se muestra, no detiene;
  - **Desacreditada** — mal configurada en VETS; ya no se pregunta. Pide motivo.
  Vale para todo el laboratorio y se cambia en **Datos → Regulaciones → Verificaciones de VETS**.
  Desacreditar no borra nada: el valor y el FAIL quedan en el registro de la prueba.
- **OBFCM (Europa)**: combustible según el vehículo y la **exactitud que calcula VETS**, más CALID,
  CVN y MIL. Por prueba en la liberación y **por familia en CoP → Expediente**.
- **Historial → ⋯ → 🔎 Comparar con VETS** (vehículos archivados): compara lo que se tecleó al
  liberar contra el archivo de VETS **sin cambiar nada**. Queda en el vehículo y en el historial de
  cambios. **Centro de Reportes → Validación del importador VETS** junta todas las comparaciones
  (evidencia de validación, ISO 17025 §7.11.2). Recomendación: correrlo con ~20 pruebas ya
  liberadas antes de apoyarse en el importador — y decidir antes qué se hace si aparece un error de
  tecleo en un vehículo archivado.

### Arreglado
- Un botón deshabilitado dentro de un diálogo se veía igual que uno activo.

### El F05 no cambia
Solo se llenan campos que el F05 ya imprimía; la prueba del candado del F05 sigue pasando.

### Para desarrollo
- `js/vets.js` (nuevo, carga después de `homolog.js`). Lector de `.xlsx` propio (ZIP +
  `DecompressionStream('deflate-raw')`), sin SheetJS: lee solo las hojas de `VETS_SHEETS`.
- Las hojas de datos de STARS (ocultas) tienen renglón 1 = campo, 2 = unidad, 3+ = datos, igual en
  México y Europa. **`vetsTable(grid)` y `vetsExtract(sheets)` (PURAS) son LA lectura**: siempre por
  nombre de campo y unidad, nunca por posición.
- `vetsVinCheck`, `vetsConfigCheck`, `vetsClassifyChecks`, `vetsBlockers`, `vetsFillRows`,
  `vetsSummary`, `vetsCompareValue`, `vetsObfcmForFamily`: PURAS. `vetsBlockers` es el candado de
  la pantalla **y** de `vetsApply` (capa de datos).
- `vehicle.testData.vets` = resumen compacto (< 4 KB, el documento de vehículos tiene tope). La
  copia completa va a `stations/KIA-EMLAB/vets/{testRef}` (fuera de `db`).
- `pnState.vetsChecks` = política de verificaciones, fusionada por id en el pull del panel.
- Pruebas: `tests/vets.node.js` (fixtures con las hojas reales de dos exportaciones en
  `tests/fixtures/vets-*.json`; con `VETS_REAL_DIR` compara además el lector de JS contra los
  `.xlsx` originales) y `tests/v250.e2e.js`.

## 2.4.0 — Corregir el alta de un vehículo sin borrarlo (2026-09-28)

### Nuevo
- **✏️ Corregir alta** (Historial → ⋯, y el botón junto al vehículo en Operación). Cambia el
  **VIN** o la **configuración** de un vehículo ya registrado **sin borrarlo**. Antes la única
  salida era borrar y volver a dar de alta (p. ej. un WGN capturado como 5DR), perdiendo la línea
  de tiempo, el preacondicionamiento, el soak y el crédito en el plan.
  - Buscador de configuraciones del catálogo (se escribe para acotar) y motivo obligatorio.
  - Antes de guardar muestra el **antes y el después** de cada campo y qué implica.
  - Queda en la **línea de tiempo** del vehículo (Historial → 🕘) y en el historial de cambios.
- **La prueba registrada pasa a la configuración correcta**: la cobertura del plan se recalcula
  y la fila del plan que acreditaba queda como **sustitución** (o deja de serlo si ahora coincide).

### Reglas
- **Antes de la firma del liberador**: se corrige con el permiso de alta.
- **Enviado a aprobación**: se firma. Si cambia la **regulación**, la captura ya no corresponde:
  se borran la captura y la firma del liberador y regresa a **Listo para liberar** (con aviso,
  como una devolución).
- **Archivado**: se firma (Signatario o Manager). **No se permite cambiar la regulación**: su
  resultado se juzgó con los gases y límites de la regulación anterior. Corregir la carrocería u
  otro dato con la misma regulación sí se permite.
- El **VIN** se revisa con su dígito verificador (avisa, no bloquea), no se puede tomar el de otro
  vehículo **en curso**, y si ese VIN ya tiene pruebas archivadas se avisa que queda como re-ensayo.
- Si cambia la familia, el vehículo sale de la mesa de trabajo del CoP de la familia anterior.
  **Los juicios CoP ya guardados no cambian.** Si el vehículo es de Europa, pide revisar su ficha
  de homologación.
- El **F05 no cambia de formato**: imprime los datos ya corregidos.

### Para desarrollo
- `vehicleAltaCorrectionPlan(vehicle, change, ctx)` (cop15.js, PURA) es LA definición de qué
  implica una corrección (etapa, permiso, firma, bloqueos, avisos, cambios). La usan el modal
  (vista previa) y `vehicleCorrectAlta` (candado en la capa de datos).
- `vehicleCorrectAlta(id, change, motivo, sig)` es LA forma de cambiar VIN/config de un vehículo
  registrado: `undoPush('all')`, restaura `db` completo si `saveDB()` falla, y arrastra a
  `tpOnVehicleAltaCorrected` (testplan.js), `copOnVehicleAltaCorrected` (cop_validator.js),
  `invState.usageLog` y el temporizador de soak.
- **Cambiar un VIN** deja una marca `kind:'vin-corregido'` del VIN viejo en `db.deletedVehicles`
  (los demás equipos retiran la copia vieja) y `vehicle.vinChanges[]`. `vehicleIsTombstoned` no
  aplica esa marca si el vehículo **volvió** a ese VIN después (lo dice su `vinChanges`): sin eso,
  corregir la corrección borraba el vehículo en los demás equipos (probado en `livesync.node.js`).
- `_tpConfigDiffs` (testplan.js) sale de `tpLinkVehicleToItem`: una sola definición de las
  diferencias planeada vs corrida. `vinCheckDigit(vin)` y `altaConfigFromCatalog` son PURAS.
- Pruebas: `cop15.node.js` (+19), `plan.node.js` (+4), `livesync.node.js` (+7, dos equipos),
  `tests/v240.e2e.js` (26). El candado del F05 sigue en verde.

## 2.3.0 — La nube avisa antes de llenarse y el respaldo diario vuelve a funcionar (2026-09-28)

### Nuevo
- **Datos → Sistema → ☁️ Capacidad de sincronización.** Cada módulo (vehículos, plan,
  consumibles…) viaja a la nube como **un solo documento**, y un documento tiene tamaño máximo.
  La tarjeta muestra cuánto ocupa cada módulo, **qué pesa en los vehículos** (firmas, perfiles
  de gases congelados, línea de tiempo, datos de captura) y **cuántos vehículos caben todavía**
  con el promedio actual. Es un límite distinto al del almacenamiento del dispositivo (la
  tarjeta de abajo).
- **Alerta "Sincronización"** (Datos → Alertas y HOY): amarilla al 75 %, roja al 90 % o si un
  módulo ya no se está subiendo. Antes el primer aviso llegaba cuando ya no se subía, y salía en
  cada guardado.
- **Alerta "Respaldo"** si el respaldo diario en la nube falla o si pasan más de 3 días sin uno.

### Cambió
- **El respaldo diario va por módulo** y respalda también Panel (usuarios y proyectos), CoP,
  Homologación e historial de cambios (antes solo vehículos, plan y consumibles). Guarda los
  diarios de los últimos 30 días y, de ahí para atrás, el primero de cada mes durante un año.
  "Restaurar" deja elegir también Panel, CoP y Homologación; los respaldos anteriores se siguen
  pudiendo restaurar.
- El tamaño de lo que se sube se mide **como lo cuenta la nube**. Antes se medía con una
  aproximación que bloqueaba antes de tiempo (900 KB de texto contra un límite real de ~1 MB).
- El aviso de "no se pudo subir" dice qué módulo, cuánto ocupa y a dónde ir, y ya no se repite
  en cada guardado (a lo más cada 10 minutos).
- Se retiró el botón **"COP15 > 90 días"** de Herramientas de Limpieza. Nunca borró nada, y los
  vehículos son evidencia: si hace falta, se eliminan uno por uno desde Historial.

### Arreglado
- **El respaldo diario en la nube fallaba sin avisar.** Metía vehículos + plan + consumibles en
  un solo documento (~1.2 MB con los datos actuales), por encima del máximo de la nube. Solo
  quedaba un error en la consola del navegador.
- El respaldo se tomaba antes de terminar de bajar los datos de la nube al abrir la app; ahora
  espera a que termine.
- **"Antigüedad de Datos" marcaba 0** en todas las columnas de vehículos: leía un campo de fecha
  que los vehículos no tienen.
- La copia previa a una restauración (hasta ~1 MB) se clasificaba en Almacenamiento como
  "ajuste de sincronización". Ahora sale como "revisar" y se puede borrar a mano.
- **Cada PR avisaba "hay actualización" a todas las estaciones** antes de publicarse nada: la
  compilación de vista previa publicaba su número de build en producción.

### Para desarrollo
- `fbFirestoreDocSize(fields, path)` / `fbFirestoreValueSize(v)` (PURAS) son LA definición del
  tamaño de un documento según las reglas de Firestore (reproduce el ejemplo oficial de 147
  bytes). `fbModuleDocBytes(col, data)` = lo que ocupa el documento de un módulo;
  `FB_DOC_SAFE_BYTES` (1 000 000) es el tope. `fbQuotaCheckSize(data, collection)` las usa.
- `fbSyncCapacity()` (memoizada 60 s / hasta `data:saved`) es LA definición de la capacidad;
  `fbVehicleWeight`, `fbCapacityRows`, `fbCapacityLevel` son PURAS. `fbSyncAlerts()` alimenta
  `pnGetActiveAlerts` (fuentes `Sincronización` y `Respaldo`).
- Respaldo formato 2: `backups/{fecha}` (índice, se escribe AL FINAL) +
  `backups/{fecha}/parts/{run}__{módulo}__{i}` (JSON en fragmentos de 300 000 caracteres,
  `_fbSplitChunks` no parte pares sustitutos). `fbBackupAssemble` (PURA) arma y **lanza si falta
  un fragmento**. `fbBackupRetention` (PURA) decide qué se borra. `fbBackupStatusEval` (PURA)
  decide el aviso. Primitivos `_fbBk*` con SDK→REST (`_fbBugsSdkOrRest`).
- `_pnStorageEntryFor` revisa claves exactas antes que prefijos. `_pnVehicleDate(v)`: los
  vehículos guardan `registeredAt`.
- `SKIP_PUBLISH=1 ./build.sh` compila sin publicar la versión (lo usa el workflow de PR). El
  truco de `HTTPS_PROXY` a un puerto muerto no funciona: curl lee primero `https_proxy`.
- CI: el paso "Deploy Firestore Security Rules" recibe **403** (la cuenta de servicio no tiene
  permiso de reglas) y por `continue-on-error` salía en verde. Ahora deja una anotación de error
  y un resumen en la ejecución. **Las reglas de `firestore.rules` no están aplicadas en
  producción** hasta que se dé el permiso o se publiquen desde la consola.
- `tests/backup.node.js` (52), `tests/f05.e2e.js` (candado del F05: huella del PDF con reloj,
  zona e idioma congelados; se regenera solo con `F05_UPDATE=1`) y `tests/v230.e2e.js` (33, con
  una Firestore simulada en memoria).

## 2.2.0 — Cada regulación pide sus gases, de la liberación al PDF (2026-09-26)

### Cambió
- **SULEV 30** (USA y Canadá) se juzga como lo definen LEV III / Tier 3: **NMOG+NOx combinado
  ≤ 0.030 g/mi** y **CO ≤ 1.0 g/mi** (CO₂ informativo). Antes comparaba NMHC ≤ 0.01 y NOx ≤ 0.02
  por separado: un vehículo que cumple la norma podía salir FALLA, y al revés. Cada equipo migra
  su perfil guardado una vez y el cambio queda en el historial.
- **La aprobación verifica los gases y límites con los que se liberó.** Al enviar a aprobación se
  guarda en el vehículo la regulación con sus gases y límites; la aprobación, el F05 y
  "Completar" usan esa copia, aunque el perfil se edite después o el equipo del aprobador tenga
  otro.
- El aprobador confirma todo gas con límite y todo lo que el liberador capturó. Un gas informativo
  (CO₂) que nadie capturó ya no le bloquea.

### Arreglado
- Una prueba de emisiones **se podía aprobar sin verificar ningún gas** si el equipo del aprobador
  no tenía el perfil de su regulación ("no hay gases que verificar" habilitaba el botón). Ahora
  se detiene y pide devolverla al liberador.
- **Enviar a aprobación solo se frenaba en el botón**: el registro estampaba "pasó los límites"
  sin verificarlo. Ahora la misma regla corre al enviar (todos los gases con límite, y que pasen)
  y el registro guarda su resultado.
- Los vehículos SULEV 30 liberados antes de este cambio se siguen leyendo, aprobando e imprimiendo
  con NMHC y NOx, y sus series del Control SPC no desaparecen.

### Para desarrollo
- `_libGasProfileForVehicle(vehicle)` (cop15.js) es LA definición de los gases de un vehículo ya
  liberado; núcleo puro `_libPickGasProfile` (congelado → vigente → retirado → derivado).
- `_libVerifyReleaseValues(profile, values)` (PURA) es LA regla del liberador; la usan el botón y
  `submitToApproval`. `gasResults.liberador.profile` es la copia congelada
  (`_libGasProfileSnapshot`).
- `REG_PROFILES_RETIRED` + `regMigrateProfiles` (app.js, PURA, guarda `migr.sulev30`).
- Pruebas: `tests/gases.node.js` (31) y `tests/gases.e2e.js`.

## 2.1.2 — Hoja COP15-F05 revisión 8 (2026-09-26)

### Cambió
- El encabezado de la **Hoja de Inspección COP15-F05** dice **Revisión: 8** y **Emission date:
  04-05-2026** (antes revisión 7 del 28-11-2025), igual que el formato registrado en el sistema
  de gestión. Aplica a los PDF que se generen desde ahora.

### Para desarrollo
- Revisión y fecha viven escritas en el encabezado de `generateCOP15PDF` (cop15.js). Toda
  revisión nueva del formato registrado se cambia ahí.

## 2.1.1 — La hoja COP15-F05 dice CASCADE (2026-09-26)

### Cambió
- El pie de la **Hoja de Inspección COP15-F05** dice **"Documento generado por CASCADE"** (antes
  "KIA EmLab"), igual que el formato registrado en el sistema de gestión del laboratorio. Aplica
  a los PDF que se generen desde ahora; los ya emitidos no cambian.

### Para desarrollo
- Solo cambia el texto `_footTxt` de `generateCOP15PDF` (cop15.js). El resto de la app sigue
  llamándose KIA EmLab.

## 2.1.0 — Los roles del laboratorio, y permisos que sí se cumplen (2026-09-26)

### Nuevo
- **Roles del laboratorio**, de menor a mayor autoridad: **Practicante < Técnico <
  Especialista / Especialista Sr < Signatario < Assistant Manager / Manager**.
- **Datos → Usuarios → 🔐 Roles y permisos**: matriz de qué puede hacer cada rol, generada de
  la misma definición que el sistema hace cumplir.
- Cuando un rol no permite algo, el aviso dice **quién sí puede** y el intento queda en el
  historial de cambios.

### Cambió
- **Liberar y aprobar: solo Signatario y Assistant Manager / Manager.** Antes también liberaban
  Técnico e Ingeniero.
- **La matriz de competencias ya no da permisos.** Antes, certificar a alguien como "Liberador de
  prueba" le permitía liberar con cualquier rol. Ahora es solo registro de capacitación.
- Signatario y Assistant Manager / Manager tienen **permisos idénticos**.
- El Practicante también administra Consumibles.
- Los roles se migran solos: Supervisor → Signatario, Coordinador → Assistant Manager / Manager,
  Ingeniero → Especialista / Especialista Sr. Cada cambio se registra.
- Un rol que no existe pasa a **Practicante** (el menor), ya no a Técnico.

### Arreglado
Estos son hallazgos de la revisión de toda la plataforma:
- **Los límites de emisiones los podía editar o borrar cualquiera, sin dejar rastro.** Ahora:
  - solo Signatario y Assistant Manager / Manager;
  - cada cambio se registra con los límites de antes y de después.
- **Cualquiera podía eliminar vehículos, incluso archivados** (el registro firmado). Ahora solo
  los roles de autoridad, y el botón no se muestra a los demás.
- **Liberación a medias**:
  - solo "Enviar a aprobación" pedía permiso;
  - el checklist y la regulación de comparación no pedían nada;
  - la pestaña ahora avisa quién puede liberar.
- **Cinco permisos existían pero nada los revisaba**: dar de alta, operar, guardar juicios CoP,
  exportar el historial y los ajustes de administración. Ya se revisan.
- También se revisan: aceptar un plan semanal, importar producción, el catálogo de configuraciones,
  la homologación Europa, restaurar respaldos, y borrar o calibrar en Consumibles.
- El largo del PIN según el rol buscaba el nombre literal del rol: con un rol renombrado daba el
  PIN corto.

### Para desarrollo
- **`AUTH_ROLES` (auth.js) es LA definición de los roles**: orden, nivel y descripción.
  `pnRoles()` y la matriz salen de ahí; `PN_ROLES` y las dos listas copiadas se eliminaron.
- `AUTH_ROLE_ALIASES` + `_authNormalizeRole` traducen nombres anteriores y variantes.
  `_pnEnsureAdminExists` es la migración (sella `updatedAt` y audita `rol_migrado`).
- **`authCan` es solo por rol.** Se eliminó `_authSkillGrants`; el campo `grants` del catálogo ya
  no tiene efecto.
- Permisos nuevos: `test.delete`, `regulation.manage`, `config.manage`, `homolog.manage`.
  `AUTH_PERM_LABELS` nombra cada uno para la matriz.
- `_cascadeGate(perm, label)` / `_cascadeCan(perm)` (cop15.js): candado al inicio de cada acción
  de CASCADE. `_cascadeRoleNote` es el aviso en Liberación y Aprobación.
- **Límite declarado**: el candado vive en la app y queda auditado, pero la base de datos
  comparte una cuenta del laboratorio y no distingue roles. Para que la base lo haga cumplir hace
  falta una cuenta por persona.
- Pruebas: **`tests/roles.node.js`** (35) y **`tests/roles.e2e.js`** (21); `v231.e2e.js`
  actualizado a los nombres nuevos.

## 2.0.0 — Nueva numeración, un solo catálogo y HOY ejecutivo (2026-09-26)

Primera versión con la numeración MAYOR.MENOR.PARCHE. La generación 1 es todo lo anterior
(Fundación → Rondas 1–5 → v15.5 … v24.4).

### Nuevo
- **HOY ejecutivo**: el **Pulso del laboratorio** (la semana, los vehículos en curso, las
  liberaciones de hoy con tendencia de 7 días, la cobertura del REQ y las alertas; cada recuadro
  abre su pantalla), las **categorías como recuadros** que filtran lo de abajo, y **Lo siguiente**:
  las 5 acciones más urgentes, lo atrasado primero.
- Las **configuraciones dadas de alta a mano se sincronizan** entre equipos. Borrar una la borra
  en todos.

### Cambió
- **El Plan ofrece las mismas configuraciones que el Alta** (agregar, fijar, sustituir,
  vincular). Las que no vienen en el plan de producción importado salen al final marcadas
  "📦 sin volumen": se pueden planear a mano, pero no tienen REQ ni mueven la cobertura.
- HOY ya no muestra los 6 KPIs, el Pipeline, Mi turno ni Acceso rápido (repetían datos, "Mi
  turno" medía contra una meta fija de 8 escrita en el código, y Acceso rápido duplicaba la barra
  de arriba).
- El historial de Datos → Sistema separa la numeración nueva de la anterior.

### Arreglado
- Datos → Sistema mostraba **vacías las últimas 12 versiones** (23.0–24.5, sin número ni notas):
  se habían escrito con otros nombres de campo que la pantalla no leía.
- `package.json` decía `1.0.0`, un número que nunca significó nada; ahora sigue a la app.

### Para desarrollo

#### El Plan ve las mismas configuraciones que el Alta
El Alta leía `allConfigurations` (catálogo horneado + manuales) y el Plan **solo**
`tpState.planData` (el último CSV de producción importado). Todo lo que el catálogo tenía y ese
CSV no era invisible para agregar a la semana, fijar, sustituir o vincular.

- **`tpConfigCatalog()`** (testplan.js) es LA definición del universo planeable: `planData` ∪
  catálogo por `desc`, gana la fila de producción (trae volumen); lo que solo existe en el
  catálogo sale `_catalogOnly`. **`tpConfigByDesc(desc)`** es LA forma de resolver un `desc`;
  reemplazó 19 búsquedas `planData.find` de las rutas manuales (agregar, duplicar, mover,
  sustituir, vincular, acreditar, etiquetas).
- **Lo automático NO cambió a propósito**: análisis, REQ, cobertura, generador, Recuperación y
  el merge de `planData` siguen sobre producción. Una config sin volumen tiene REQ 0: el
  generador no la elige por su cuenta (sí respeta si se fija a mano) y no mueve la cobertura.
- **Se declara, no se esconde**: grupos "📦 … · sin volumen de producción" al final de los
  selectores, chip "📦 sin volumen" en la tarjeta de la semana, nota en el modal de sustituir y
  una línea en el armador/agregar con cuántas configs del catálogo no trae el CSV.

#### Configuraciones manuales sincronizadas
Vivían en `localStorage['kia_manual_configs']`, que no se sincroniza: hasta el Alta era distinta
entre equipos. Ahora viven en **`db.manualConfigs`** y viajan con cop15 (patrón de
`db.deletedVehicles`, v24.2).
- `manualConfigsUnion` (PURA, simétrica): gana `updatedAt`; en empate gana la marca de borrado.
- Borrar deja `deleted:true` (la fusión es aditiva). `deleteManualConfig` trabaja por código.
- `manualConfigsAfterLoad()` (desde `dedupeVehicleIds`) migra lo heredado solo para códigos que
  `db` no conoce, así que lo borrado en otro equipo no resucita.
- firebase-sync: seed, `hasWork`, `fbMergeExecute` (las tres opciones) y `_fbLocalHasExtras`.

#### HOY ejecutivo
HOY apilaba saludo → 6 KPIs → calibración → Pipeline → Mi turno → todas las categorías abiertas
con todas sus filas → Acceso rápido. Ahora son tres niveles:
- **Pulso del laboratorio** (sección `'pulse'` de `renderLabOverview`; datos en
  `labPulseCompute`, PURA): semana (hechas vs. el COMPROMISO + riesgo), vehículos en curso como
  una barra segmentada, liberados hoy con barras de 7 días (SVG, sin Chart.js) y tendencia contra
  los 6 días previos, cobertura REQ con el % verificado al lado, y alertas por nivel. Cada
  recuadro abre su pantalla.
- **Categorías como recuadros** que filtran el bloque de abajo (`uiPref('dashOpenCat')`).
- **Lo siguiente** (`dashNextUp`, PURA): las 5 acciones que más urgen, lo atrasado primero, con
  el mismo `dashRenderRow`.
- Se retiraron Mi turno (medía contra una meta fija de 8 escrita en el código;
  `buildProgressRing` quedó huérfana y se borró) y Acceso rápido (duplicaba la `.ui-bar`).

#### Pruebas
`plan.node.js` +7 (catálogo), **`tests/catalogo-hoy.node.js`** (27: unión de manuales, Pulso, Lo
siguiente), **`tests/version.node.js`** (la numeración: formato, historial completo, CHANGELOG y
`package.json` sincronizados) y **`tests/catalogo-hoy.e2e.js`** (catálogo = Alta + producción, migración y borrado de
manuales, HOY a 753/427/1366 px sin desplazamiento horizontal y con el tablero a la vista).

# Numeración anterior (v15.5–v24.4 y rondas)

Una "versión" por ronda de trabajo. Se conserva sin cambios; el código y los commits la citan.

## v24.4 — El importador de calibraciones, contra el F11 real del laboratorio (2026-09-24)

El laboratorio compartió su archivo real ("COP15-F11 Plan Anual de Calibración – actualizado
2026-09-12"). Es otra revisión del formato: encabezados en inglés (`Cal date`, `Cal Due`,
`Certification No.`, `Laboratory`), **sin columna "No."**, la frecuencia repartida en
`Internal`/`External` y columnas auxiliares a la derecha. Corrido en memoria, el importador de
v24.3 no actualizaba ninguna fecha y escribía "Evaluacion de proveedores" como proveedor.

- **Mapeo en dos pasadas globales** (`_invF11AutoMap`): exactos de todos los campos primero,
  contención (≥ 6 letras) solo para lo que falte. Sinónimos reales agregados; fuera los sueltos
  que colisionaban (`proveedor`, `magnitud`). Campos nuevos: equipo, modelo, magnitud,
  frecuencia interna/externa y comentarios.
- **Identidad sin "No."**: `_invCalMatchScore` (PURA) puntúa KMM, serie, descripción, modelo y
  equipo padre; se empata contra la semilla del F11 (mismo documento) y de ahí por `f11Id`.
  Resultado con el archivo real: **43 de 43 filas con datos identificadas, 0 ambiguas**,
  incluidos los pares que comparten KMM/serie (TH-0033, K-150019C).
- **Fechas**: año 2000–2100 (el `Cal Due = 365` ya no se vuelve "0365-01-01"); "08/11/26" se
  resuelve con la próxima calibración y la frecuencia (11 de agosto, no 8 de noviembre); una
  última calibración futura se rechaza y se lista. Si la hoja prueba su orden d/m con otra
  fecha, manda la hoja.
- **Regla de "más vieja"**: solo protege una calibración REGISTRADA en la app (`calHistory`).
  Un dato que vino de la semilla se corrige y se marca (los 6 VETS pasan a 2024-12 Bianual).
- Frecuencia, tipo (Interna/Externa) y comentarios del laboratorio se aplican por
  `_invApplyCalibration`.
- Con el archivo real: **17 instrumentos cambian**, vigentes 0 → 11, vencidos 27 → 16.
- Dos regex de `inventory.js` tenían marcas combinantes literales; ahora son escapes
  (`\u0300-\u036f`), como pide la convención de v22.2.
- `tests/fixtures/f11-plan-anual-2026-09-12.json` (la hoja real) + 14 casos nuevos en
  `tests/inventory-import.node.js` (75 en total).

## v24.3 — Calibraciones desde Excel, el reporte de consumibles como fuente, y HOY sin encimarse (2026-09-24)

Tres pedidos del laboratorio (fotos): subir el Excel actualizado de calibraciones, las tarjetas
de HOY encimadas, y meter en automático el reporte semanal de consumibles que hoy va por correo.

### HOY — las filas se acomodan a su celda
- **Causa**: a 1440–1500px `.dash-group-rows` arma 3 columnas de ~450px y la fila de un
  vehículo en Preacondicionamiento pedía 521px (stepper N/8 sin envolver, columna de acciones
  `auto` con todo `nowrap`, `.dash-row-main` sin `min-width:0`). Reproducido en Chromium.
- **Arreglo**: `.dash-row` es contenedor (container query) y su grid vive en `.dash-row-in`:
  angosta → acciones debajo del título; ≥560px → a la derecha. Se borró el CSS muerto `.dash-group*`.
- `tests/v243.e2e.js`: 6 anchos × 3 densidades; falla con el código anterior y pasa con el nuevo.

### Equipos — actualizar calibraciones desde el Excel COP15-F11
- "📥 Actualizar desde Excel" (Equipos y Mantenimiento). `.xlsx/.xls/.csv`; hoja y fila de
  encabezados automáticas. Reemplaza a `invImportF11CSV` (solo CSV, fecha como texto crudo,
  empataba por serie "-").
- `invCalImportAnalyze` (PURA): No. del F11 → ID KMM → serie → descripción, las tres últimas
  **solo si son únicas** (en el F11 C-003/C-004 comparten KMM y C-013/14/15 la serie). Una
  fecha más vieja que la de la app no retrocede el registro. La próxima del Excel manda.
- `_invApplyCalibration` es el único escritor (también lo usa `invCalRegister`).
- `_pnProjDetectHeader/_pnProjAutoMap` aceptan un catálogo propio; la contención inversa exige
  ≥3 letras ("No" ya no empata con "notas" en Proyectos).

### Consumibles — la app como fuente del reporte semanal
- **El reporte de la app no coincidía con el correo**: "Repos. (días)" mostraba días hasta
  nivel bajo y "Límite Inf" el 30% de la nominal. El correo usa tiempo del proveedor y
  consumo por día hábil × días × 1.3 (verificado: 95.33, 699.11, 955.5).
  **`invGasReorder` es LA definición del punto de reorden**; `invGasIsLow` no cambia.
- `g.leadDays` (con respaldo en `reposDays` de la semilla, 44 por default) y
  `tank.reorderLevel`, editables. `invFuelWeeklyUsage` (litros por semana sin contar recargas).
- `invConsumablesReportRows` = LOS datos; dos renderizadores: pantalla y
  `invConsumablesEmailHTML` (estilos literales, "📋 Copiar para correo" como `text/html`).
- `invCheckReorderAlerts` y el Panel usan `invGasReorder` (alerta "Comprar", sin duplicar
  bajo/crítico); tanques bajo su nivel de reorden también alertan.
- **"📥 Importar reporte"**: Excel/CSV (recomendado), pegar tabla (HTML con `rowspan`
  expandido o TSV alineado por la derecha) o imagen por OCR (Tesseract.js 5.1.1 diferido desde
  jsdelivr, sin API). Solo guarda inventario (vía `invAddReading`) y días de reposición.
  Autocomprobación de cada fila con la fórmula del correo. El nombre del correo se recuerda en
  `g.importAlias`.
- **OCR, medido**: leer la tabla completa de un jalón cambió dígitos que pasan cualquier
  revisión (3300 → 2300). Ahora se detecta la cuadrícula (`_invOcrFindGrid`, pura) y se lee
  celda por celda, releyendo con solo dígitos las numéricas: en una captura de pantalla de la
  tabla del correo, los 23 inventarios salieron exactos (~40 s). Sobre una foto del monitor no
  hay cuadrícula recta y no se reconoce ninguna fila — la app lo dice en vez de inventar.

### Sync — lecturas de gases y gasolina que no se fusionaban
- `_fbMergeReadings` vivía **dentro** de `fbMergeAnalyze` pero la llama `fbMergeExecute`:
  toda fusión de un cilindro o tanque en conflicto lanzaba `ReferenceError`, tragado por el
  try/catch del live-sync. Ahora es de nivel superior.
- El conflicto de un cilindro comparaba `currentPsi`, campo que no existe; en tanques, solo
  número de lecturas y nivel. `_fbInvItemDiffers` compara por contenido (`stableStringify`) y
  `_fbMergeInvItem` fusiona simétrico (gana `updatedAt`; lecturas unidas).

### Pruebas
`tests/inventory-import.node.js` (60, nuevo en `npm test`), `tests/sync.node.js` 28 → 39,
`tests/v243.e2e.js` (nuevo en `test:e2e`).

## v24.2 — Un vehículo borrado ya no resucita con el sync (2026-09-23)

Reporte del laboratorio (foto): un vehículo viejo borrado en Historial seguía apareciendo en
Liberación → Aprobador ("Etapa 8/8 · Aprobación · hace 33 días").

- **Causa**: la fusión de vehículos es aditiva — un VIN que falta aquí pero existe en otro
  equipo o en la nube se vuelve a agregar. Era la deuda de "tombstones" anotada en v23.2.
  Reproducido en navegador: borrar + llegar la copia de otro equipo → el vehículo vuelve.
- **Arreglo, solo para vehículos**: `db.deletedVehicles` (marca `{id, vin, registeredAt,
  status, deletedAt, by}`) viaja en el mismo documento de cop15. `vehicleTombstone` la
  escribe al borrar (Historial, individual y en lote); `fbMergeExecute` une las marcas de
  los dos lados y `dedupeVehicleIds` → `vehicleTombstonesApply` retira lo marcado en cada
  carga de `db`. `fbMergeAnalyze` no ofrece un borrado como "nuevo"; `_fbLocalHasExtras`
  re-sube una marca que la nube perdió (un equipo sin actualizar re-empuja sin ella) y
  `_fbPullSeed` la conserva al reemplazar.
- **Identidad de la marca**: id + VIN, o VIN + registeredAt — nunca el VIN solo, para no
  llevarse otros ensayos del mismo VIN; un alta posterior del mismo VIN sobrevive.
- Borrar ahora se audita (`vehicle_deleted`).
- `tests/livesync.node.js` (50): borrado entre dos equipos, equipo viejo que re-empuja,
  re-alta del mismo VIN.
- Fuera de alcance, a propósito: la purga de archivados y la de datos viejos del Panel son
  limpieza de almacenamiento LOCAL y no dejan marca.

## v24.1 — El checklist de liberación "no dejaba hacer clic" (2026-09-23)

Reporte del laboratorio (foto): en Liberación, los botones ✔ Retirado / ✔ Adjunto no
registraban nada y por eso no se podía enviar a aprobación ("Faltan 8 confirmaciones").

- **Causa reproducida**: `stampRevisions` inicializaba la huella (`_rev`) de un vehículo
  sin ella **en el primer `saveDB()`**, es decir, CON la edición ya adentro, y le dejaba
  `updatedAt = registeredAt`. Esa primera edición nunca se sellaba como nueva, así que la
  siguiente fusión del sync en vivo la empataba contra la copia vieja de la nube y podía
  quedarse con la vieja: la marca aparecía y se borraba. Afecta a todo vehículo registrado
  antes de v23.5 (los que están hoy en curso), no solo al checklist.
- **Arreglo**: `revInitMissing(list)` (app.js) fija la huella base **al cargar**. La llama
  `dedupeVehicleIds()`, que ya corre al arrancar y tras cada escritura de `db` venida de
  la nube. `stampRevisions` la reusa para su caso sin `_rev`.
- `releaseChecklistSet` ya no regresa en silencio: si no hay vehículo abierto o ya no está
  en «Listo para liberación», lo dice.
- Prueba nueva en `tests/livesync.node.js` (42 casos): la primera edición de un vehículo
  sin `_rev` le gana a la copia vieja de la nube.

## v24.0 — Auditoría UX de toda la plataforma (2026-09-23)

Pedido del laboratorio: "revisa toda la plataforma con los criterios de diseño (Hick,
interacción, microcopy, responsive) y haz mejoras como los botones de Cascade". Tres
auditorías (HOY+Plan, Consumibles+Datos, CoP+chrome) y siete bloques, un commit cada uno.

### Bugs encontrados en el camino
- **El "Deshacer" de los avisos nunca funcionó**: un envoltorio de `showToast` (para el
  centro de notificaciones) solo reenviaba `(msg, type)`; la duración y el botón se
  perdían en toda la app.
- **Nada con `data-chips`/`data-num` fuera de Cascade habría funcionado**: los helpers
  solo corrían al arrancar. `uiEnhanceObserve` mejora lo que se pinta después.
- Mi semana pintaba "Armar la semana" **dos veces** sin plan (ids duplicados).
- Recientes/favoritos del Alta **no sincronizaban el árbol**.
- ＋ de la semana: el tipo de actividad estaba **debajo** de los botones que lo leían.
- El resumen de importación ICMS **se borraba a los 0.9 s**.
- ✏️ de operadores pedía el **rol tecleado** con `prompt()`.
- CoP "Limpiar valores" y las reglas de ratio/prioridad **se borraban de un toque**.
- Captura de lecturas: la última lectura era **blanco sobre blanco** (resto del tema oscuro).

### Primitivas nuevas (app.js)
`uiEnhance`/`uiEnhanceObserve`, `uiLabel`, `uiTableCards` (+ `.u-cards`,
`.u-cards-grid`), `uiPrompt`, `toastUndo`, `undoableAction`, `uiTabGroups*`,
`tpWeightsRebalance` (testplan). Toasts por tipo (error ≥ 8 s según largo, ✕, máx. 3,
`role=alert`); `showConfirmDialog` con Escape, trampa de foco y foco de regreso.

### Hick
Pestañas por grupos (Datos 16 → 3 grupos, Consumibles 12 → 4, Plan 10 → 3; mismos ids,
el lanzador y los enlaces profundos siguen igual). Reglas en `uiCard` plegables con el dato
clave en el encabezado; pesos auto-repartidos a 100. Recuperación con los días plegados.
CoP: familia primero, procedimiento/combustible/contaminantes en una línea "Cambiar".
Alta: una fila "Recientes" legible. Proyectos: Tabla · Kanban · Análisis. Chrome: sin 🧭
duplicado en teléfono, 📐 para CoP, Ctrl+1..5 en el orden visual.

### Interacción
Confirmar **y** deshacer al borrar (decisión del laboratorio), nombrando lo que se borra;
"Eliminar" como enlace a la izquierda. Materializar Recuperación dice cuántas semanas crea.
Captura: en uso primero, reserva plegada, Guardar fijo abajo. Simulador sin botón. PIN con
cuenta regresiva. Calendario con "Ir a este mes". Importación ICMS con estado de carga.

### Microcopy y teléfono
~120 acentos en texto visible (solo fuera de etiquetas y selectores), inglés → español,
MAYÚSCULAS → frase, placeholders "Ej.: …", errores accionables. Tablas anchas → tarjetas.

### Pruebas
`tests/v24.e2e.js`: barrido de las 48 pestañas a 390 y 1366 px (sin `data-chips`
huérfanos, sin scroll horizontal, sin diálogos nativos, sin errores) + casos de cada
bloque. `tests/plan.node.js` +3 (pesos). E2E previos verdes.

### No se hizo (a propósito)
- Fusionar el contenido de pestañas (p. ej. Resumen dentro de Captura): se agrupó en vez
  de fusionar — mismo efecto de Hick con mucho menos riesgo.
- Calendario en puntos bajo 640 px y recorte de insignias de familia en teléfono.
- Los dos paradigmas de render de `panel.js` (deuda de v23.2).

## v23.5 — El sync entre equipos, de verdad (2026-09-22)

Ronda de los issues **#131** ("guardé una hora en otro equipo y aquí no persistió") y
**#132** ("unos toast se ciclan cada que me muevo: choque de sync y merge de planes de
producción"), más el campo de fecha que no abría en computadora.

### #131 tenía DOS causas, y la primera no era de sync

- **`loadVehicle` nunca cargaba `op_recep`, `op_datetime` ni `op_notes`.** Se guardaban
  (`saveProgress`) pero al reabrir el vehículo —en ese equipo o en cualquier otro— salían
  vacíos, y el siguiente guardado o el autoguardado al salir de cualquier campo escribía
  `''` encima. Encontrado con un diff mecánico de ids guardados vs cargados; eran
  exactamente esos tres. Era así desde antes de v23.4.
- **El sync nunca aplicaba la edición de un vehículo que ya existía en los dos lados.**
  En live-sync era un "conflicto" que solo avisaba; en el pull ganaba el timeline más
  largo con empate a favor de lo local — y corregir una fecha no agrega timeline.

### #132: el bucle

v23.2 hizo que `fbAutoMerge` corriera por primera vez, y ahí apareció: cada fusión
automática terminaba en `fbPushAll()` (los tres módulos) y guardaba una copia completa
de db+tpState+invState en la bitácora. El otro equipo lo recibía, comparaba
`weeklyPlans`/`rules` con `JSON.stringify` crudo contra un documento de **Firestore,
que devuelve las llaves en otro orden** → siempre "distinto" → fusionaba y empujaba de
vuelta. Un aviso de conflicto + uno de "Plan de producción actualizado" + uno de "Merge
completado" por vuelta, para siempre.

### Lo nuevo

- **`stableStringify` / `strHash` (app.js)** — comparar sin depender del orden de llaves.
- **`stampRevisions(list, nowIso)` (app.js)** sella `updatedAt` + `_rev` (huella del
  contenido) en cada `saveDB()` (vehículos) y `tpSave()` (planes semanales). Un registro
  llegado de la nube trae su `_rev` y NO se re-sella; uno viejo se inicializa sin
  inventar fecha.
- **`_fbMergeVehicle(local, remote)`** — gana la edición más reciente; timeline y
  `returnHistory` se unen. **Pura y simétrica**: los dos equipos eligen lo mismo.
- **`fbAutoMerge`** aplica todo con `merge_all` en silencio (`fbMergeExecute(…, {quiet,
  noHistory, noPush})`), avisa una vez por minuto por módulo y solo si algo cambió aquí,
  y **re-empuja solo ese módulo y solo si `_fbLocalHasExtras`**. Disyuntor:
  `FB_PUSHBACK_MAX` re-empujes por ventana de 2 min.
- Plan semanal: las filas empatan por **`uid`** (con desc+día, mover una fila la
  duplicaba) y el plan con `updatedAt` más nuevo manda en sus filas; una palomita nunca
  se pierde.
- **`cascadeThreeWay` (cop15.js)** — Operación fusiona a tres bandas contra lo guardado
  al abrir el formulario: lo que el técnico no tocó no pisa lo que otro equipo cambió.
  `cascadeOnRemoteVehicleChange` repinta el formulario si no hay cambios sin guardar.
- `saveDB` (envoltorio de autoBackup en app.js) **devolvía siempre `undefined`**: las
  guardas `saveDB() === false` de v18.1 nunca podían dispararse. Ahora devuelve el valor.

### Fecha/hora que no abría (foto)

`_renderDateSuggestion` agregaba la sugerencia al padre del campo, que desde v23.4 es la
fila flex `.cascade-dt-row` → el campo quedaba de ~20 px. Además `smartFormSuggestDefaults`
metía **otros** "Ayer 6AM"/"Ahora" en la misma fila, que escribían con
`toISOString().slice(0,16)` — **hora UTC, 6 h adelante** en México. Se quitaron; la
sugerencia va debajo y el `datetime-local` tiene `min-width: 11rem` con `flex-wrap`.

### Pruebas

`tests/livesync.node.js` (38): dos equipos en dos `vm` con una nube que reordena llaves
y reloj falso — la conversación termina, converge, y ninguna palomita se pierde.
`tests/v235.e2e.js`: campo de fecha a 1366 y 390 px, recepción cargada, fusión a tres
bandas en navegador.

### Deuda que NO se tocó

- **Inventario** sigue resolviendo campos de un cilindro con "gana el remoto" (las
  lecturas sí se unen). Mismo patrón que vehículos si hace falta.
- **Tombstones**: lo borrado en un equipo puede volver desde otro (ya declarado en v23.2).
- Un equipo con el **reloj mal puesto** pierde sus ediciones (gana `updatedAt` más reciente).

## v23.4 — Cascade más simple: bugs de datos, números de un toque, menos captura y ronda UX (2026-09-22)

Ronda pedida por el laboratorio tras v23.3 ("los botones me gustaron mucho; ¿algo igual
para los números? y revisa qué más se puede simplificar"). La revisión encontró primero
**dos bugs de pérdida o falsificación de datos** en el mismo flujo, así que se arreglaron
antes que cualquier comodidad. Commits por bloque en la rama.

### 1. Operación borraba gases y firmas (crítico)

- `saveProgress` hacía `vehicle.testData = {…}` con **solo** los campos del formulario:
  cada guardado tiraba `gasResults`, `signatures`, `releaseChecklist`,
  `scannedReportCaptured` y `retroSignatures`. Ahora **fusiona**.
- Un vehículo en `pending-approval` aparecía en el selector de Operación; `op_status` no
  tiene esa opción, su valor quedaba vacío y `|| 'in-progress'` lo **regresaba a En
  progreso**. Reproducido en navegador antes de arreglar. Ahora Operación es **solo
  lectura** en aprobación/archivado (`_opIsReadOnlyStatus`, aviso con qué hacer) y un
  estado que el select no representa se conserva.

### 2. Vacío ≠ 0 en el dinamómetro

`parseFloat(x) || 0` al guardar, `td.etw || 0` al cargar, `|| 0` en `toggleUnits` y
`null * k = 0` en `toSI`: un ETW vacío se guardaba 0 y `validatePdfCompleteness` lo daba
por lleno. Ahora `null` en todo el camino (`_dynoParse`, `_siMul`, `_dynoShow`), y un 0
**real** de Target B/C (f1 = 0 existe) se muestra en vez de desaparecer. ETW/A en 0 ya
guardados (`zeroIsBlank`) cuentan como faltantes; suave en pruebas anteriores.

### 3. `uiNumEnhance` — números de un toque

`data-num="step"` (− / + y chips de los valores más usados en **esa configuración**),
`"pct"` (deslizador 0–100 para SOC) y `"big"` (teclado + chip "Último de esta config" para
ETW/Target/Dyno). El `<input>` sigue siendo la fuente de verdad. Sin dial giratorio a
propósito: impreciso en tablet e inútil para números grandes. `cascadeFrequentValues`
(pura) sale del historial; se retiró `v7RenderOneTapPrecond`, que buscaba ids que nunca
existieron.

### 4. Lo que la app ya sabe

- Reposo = fecha de prueba − fecha de precond (`cascadeSoakHours`, pura); lo tecleado a
  mano no se pisa y, si no cuadra, se avisa.
- "Cumple" se **sugiere** con la regla del Plan (`cascadePrecondVerdict`, pura); se confirma
  con un toque.
- Europa: Target A/B/C = f0/f1/f2 de la ficha ICMS (confirmado por el laboratorio). **El
  ETW NO se toma de la TM**: se calcula con otra fórmula que no está en la app.
- Botón "Ahora" en las tres fechas.

### 4b. ETW (inercia) calculado desde el ICMS

**ETW = TM + MR**, los dos del ICMS (MR = masa rotativa equivalente). Verificado con una
captura del software del dinamómetro del laboratorio: TM 1568 + MR 44.7 = **1612.7 kg**.

- **`homoWltpInertia(d)` (homolog.js, PURA) es LA definición.** Sin MR devuelve `null`: la
  TM sola NO es la inercia.
- El importador reconoce la columna **MR** (sinónimos con y sin "kg"); el Alta la pide
  junto a TM y muestra la inercia al vuelo.
- Operación prellena el ETW **solo si está vacío**, editable, con la cuenta a la vista.
- `tests/homolog.node.js` nuevo, en `npm test`.

### 5. Ley de Hick

Botón "Siguiente paso" en lugar de select + Guardar; cada sección dice "faltan N" o "✓
resumen" en vivo con la definición del PDF (reemplaza al contador viejo, que no
coincidía); tarjetas de vehículo por etapa; Liberación abre donde hay trabajo; propósito en
4 grupos de botones. En Operación se oculta la tira flotante de "siguiente paso" (daba otra
indicación).

### 6. Interacción, microcopy y responsive

"Faltan campos" lleva a cada campo; estado de guardado visible; 🗑 del Historial en un menú
⋯; "Deshacer" tras avanzar de etapa. El PDF imprime nombres, no códigos. Textos con verbo,
acentos y qué hacer. La jerga técnica del laboratorio **se queda**. Historial en tarjetas y
modal Completar apilado en teléfono.

### Bugs de paso

- Cinco comparaciones `p.ok === 'Si'` contra un valor guardado `'yes'`: stepper,
  auto-avance y checklist nunca veían el precond completo (`_precondIsOk`).
- Un cambio de estado rechazado regresaba al estado del vehículo **anterior**.
- `refreshAllLists` borraba la selección de los selectores.
- `setupAccordionSingleOpen` apilaba un listener por cada vehículo abierto.
- La tira de "siguiente paso" mandaba a `acc-testverify`/`soak-section`, que no existen.
- "Aplicar" de las fechas sugeridas dependía de `previousElementSibling`.
- Filas flex con `<input>` desbordaban la pantalla a 390 px.

### La guardia de código muerto veía 713 de 1,150 funciones

`stripCode` tomaba un regex con comillas (`/"/g`) como inicio de cadena y perdía la cuenta
de llaves: desde v23.2 no revisaba ~38% de las funciones. Ahora salta regex y conserva los
números de línea. Destapó 10 funciones sin llamadores, retiradas tras verificarlas una por
una, entre ellas el motor de plantillas [R5-M8] entero (no tenía punto de entrada).

### Pendiente declarado

- "Recientes" del Alta (sugerencias + favoritos en una sola fila) no se tocó.
- `copState.spc.allScopes` sigue guardándose sin que nada lo lea (su toggle se retiró por
  no tener UI).

### Pruebas

`tests/cop15.node.js` 61 → **86**; **`tests/v234.e2e.js`** nuevo (bugs A/B reproducidos,
números, derivados, Hick, interacción y 390 px sin desbordes).

---

## v23.3 — El PDF COP15-F05 cabe en una hoja y se llena completo (2026-09-22)

Ronda salida de una foto del F05 impreso. Tres defectos a la vista y uno que no se veía.

### 1. Media hoja fuera de la página

Sumando alturas, el contenido terminaba **~40 mm por debajo del borde** de la carta
horizontal: el pie (`H - 10`) se dibujaba encima de las filas CO₂/THC, y NOx, PM, PN y
**los dos bloques de firma nunca se imprimían**. Nadie lo notó porque jsPDF no avisa
cuando se escribe fuera de la página.

- Preacondicionamiento a filas de 3,7 mm (antes 4) y Verificación a 4,5 mm (antes 5,5).
- Un solo encabezado en Detalles de Prueba (el título suelto + la banda "Verificación en
  Prueba" decían lo mismo).
- Liberación en **tres columnas a la misma altura**: Inspección final + objetos |
  Evidencia | Resultados de emisiones. Debajo, Comentarios + firmas.
- Red de seguridad: si unas observaciones muy largas empujan las firmas, van a una
  segunda página (con pie en cada una y "Page: 1 of N" calculado al final).
- El pie ya no afirma "Archivado con doble firma" en una vista previa: dice
  PRELIMINAR mientras no haya las dos firmas.

### 2. `_pdfSafe` — Helvetica de jsPDF solo sabe WinAnsi

`≤` salía como `"d` y `CO₂` como `C O ,` — y un solo carácter fuera de WinAnsi hace que
jsPDF espacie **toda la cadena** letra por letra ("P A S A"). `_pdfSafe(s)` (cop15.js,
PURA) traduce `≤ ≥ ≈ → ✓` y sub/superíndices; lo que no tiene equivalente sale como `?`
visible, nunca desaparece. Se aplica en `cell()` y envolviendo `doc.text` del documento.
PN se imprime en notación científica.

### 3. Checklist de liberación (`releaseChecklistRows`)

Las columnas de Confirmación de "Objetos a retirar" y "Evidencia documental" salían
**vacías siempre**: el dato no se capturaba en ningún lado. Ahora hay una tarjeta en
Liberación y el envío a aprobación se bloquea con confirmaciones en blanco.

- **`releaseChecklistRows(vehicle)` es LA definición** (pura respecto al DOM); el PDF y
  la tarjeta la consumen. Se guarda en `vehicle.testData.releaseChecklist`.
- **Nunca se autollena un "Retirado" o "Adjunto"**: eso lo afirma el liberador con su
  firma debajo. Se decidió explícitamente no clavar un "OK" fijo.
- Automático: "Solo Europa" fuera de Europa y "Solo Cert. MX" fuera de México → No aplica.
  En México "Cert. MX" se elige a mano: región MEXICO no implica certificación.
- "Hoja COP15-F05" imprime **Completa** solo con `validatePdfCompleteness` sin NINGÚN
  pendiente (firmas y gases incluidos); si no, **Pendiente**. Mientras solo falten
  firmas/gases la fila no bloquea el envío (tienen su propio candado).

### 4. SOC al iniciar prueba

Campo nuevo `testVerification.batterySocPct` (`#test_battery_soc`), en el hueco que
quedaba libre de Verificación en Prueba del PDF. Entra a `PDF_REQUIRED_FIELDS` con
`when(td, vehicle)` — el `when` ahora recibe también el vehículo — para **no** exigirlo
a archivados anteriores al campo (bloquearía regenerar su PDF por un dato imposible).

### 5. Pruebas anteriores al checklist: asentado automático (decisión del laboratorio)

Sin esto, todo F05 histórico saldría con las confirmaciones en blanco. El laboratorio
decidió asentarlas solas, sabiendo que no es lo ideal, para no dejar documentación
incompleta sin forma de regresar.

- **`releaseIsBeforeChecklist(vehicle)`**: liberado (firma del liberador, si no
  `archivedAt`) antes de `RELEASE_CHECKLIST_SINCE` (2026-09-22). Un archivado sin fechas
  cuenta como anterior.
- En esas pruebas, las filas sin respuesta salen **Retirado / Adjunto** ("Solo Cert. MX"
  en México sale No aplica: eran CoP). **Se DERIVA al leer, no se escribe en el vehículo**,
  así que lo corregido a mano manda, y el cambio es reversible. La fila F05 **no** se
  asienta: sigue dependiendo del formulario real.
- **El PDF lo declara** en la línea gris del pie ("Checklist de liberación asentado
  retroactivamente"). El SOC de prueba sale "No registrado".

### 6. Historial → 📝 Completar: checklist + pendientes suaves

- El modal suma la sección **Checklist de liberación**: lo asentado automáticamente y lo
  vacío se fija con los mismos botones; lo que capturó el liberador queda 🔒. Se guarda en
  `releaseChecklist` con `retro:true`, en el timeline y en la auditoría (`retro_edit`).
- **`validatePdfCompleteness` devuelve `soft[]` además de `missing[]`.** Un pendiente suave
  (`PDF_REQUIRED_FIELDS[].soft(td, v)`) aparece en Completar como **Opcional** pero no
  bloquea el PDF ni la palabra "Completa". El SOC de prueba es suave en las pruebas
  anteriores (antes estaba exento y no había forma de llenarlo). `missing` sigue siendo
  solo lo que bloquea, así que los consumidores existentes no cambian.
- El botón 📝 aparece también con solo pendientes suaves (en gris, no en ámbar).

### 7. `uiChipsEnhance` — botones en lugar de listas desplegables

Petición del laboratorio: en Operación, lo que tiene opciones fijas se elige con un toque.

- `<select data-chips>` se pinta como fila de botones; el `<select>` queda **oculto como
  fuente de verdad**, así que guardar/cargar/borradores/autollenar operador no cambiaron.
  `value` se redefine en la instancia (toda asignación desde código repinta) y un
  MutationObserver repinta cuando se reescriben las opciones (operadores).
- **`data-chips-other`** agrega "Otro…": lo tecleado se guarda tal cual como valor
  (`<option data-custom>`), así que el reporte imprime lo escrito, no "Otro". Combustible
  (recepción y preacondicionamiento) y ciclo lo llevan.
- 23 listas de Operación/Alta convertidas; también el modal Completar.
- Más de `UI_CHIPS_MAX_OPTS` (16) opciones → se queda la lista nativa.

### 8. Liberación por lote en pausa

`V7_BATCH_RELEASE_ON_HOLD = true`: sin botón, y `v7BatchRelease` se niega aunque la llamen.
Archivaba sin checklist, sin firmas y sin doble ciego. El código se conserva hasta decidir
si se retira.

### Pruebas

`tests/cop15.node.js` 30 → **61**; **`tests/v233.e2e.js`** (Chromium, 15 comprobaciones:
botones, "Otro…", checklist, Completar, lote en pausa).

---

## v23.2 — El live-sync que nunca corrió, la identidad de los instrumentos, y las pruebas en CI (2026-09-08)

Ronda salida de una auditoría exhaustiva del estado del proyecto. La pregunta era
*"cuál es el área que necesita más trabajo"*; la respuesta resultó ser
`js/firebase-sync.js`, y por un margen que no se veía desde fuera: una de sus
funciones centrales **nunca se había ejecutado**.

El contexto que lo explica todo: 142 commits y 63 rondas en dos meses. La superficie
creció mucho más rápido que las defensas. El código está bien escrito — estaba poco
protegido y casi sin verificar (cobertura real: ~2,5% de las funciones, y las dos
pruebas E2E que existían **no podían fallar nunca**).

---

### 1. El live-sync automático nunca había funcionado

`fbHandleRemoteChange` llamaba a `fbFromFirestoreValue(docData.data)`. Esa función sólo
entiende el **formato de cable REST** (`stringValue`, `mapValue`, `arrayValue`…), y lo
que llega por ese camino no viene en ese formato: `fbPush` escribe `data: data` —un
objeto JS plano— y el listener recibe `change.doc.data()`, que el SDK compat ya devuelve
**decodificado**. Un objeto plano no coincidía con ninguna de sus ocho comprobaciones y
caía a su `return null` final.

Resultado: `parsedData` era **siempre** null, y `fbAutoMerge` —cuyo único llamador es esa
línea— **no se ejecutó jamás**. Los tres listeners de `collectionGroup` se disparaban,
gastaban cuota y descartaban en silencio cada cambio remoto. Como tampoco hay ningún pull
periódico (sólo al conectar, al reconectar y el botón manual), **dos técnicos con la app
abierta no se veían entre sí hasta recargar** — mientras el indicador del topbar decía
"Live sync active".

El arreglo es de una línea. Pero **no se hizo primero**: enciende un camino de fusión que
nunca se había ejercitado, así que se dejó para el final de la ronda, después de arreglar
todo lo que ese camino iba a activar de golpe.

### 2. La calibración podía quedar registrada en el equipo equivocado

La clave de fusión de `equipment` era `serialNo || name`. Sobre la semilla real del F11
eso **colisiona**: de 31 instrumentos, **11 (35%)** caían en dos cubetas —`"-"` ×7 y
`"N/A"` ×4—, porque muchos equipos no tienen número de serie.

- El mapa local sólo conservaba el **último** de cada cubeta, así que los otros tres
  `"N/A"` eran invisibles a la fusión y nunca se importaban a un dispositivo que no los
  tuviera.
- Peor: `_fbMergeEquipConflict` resolvía con `findIndex(...)`, que devuelve **siempre el
  primero**. Las fechas y el `calHistory` del instrumento remoto #4 se escribían encima
  del instrumento local #1. Para un laboratorio con trazabilidad ISO 17025 eso es un
  registro de calibración atribuido al equipo equivocado.

**`_fbEquipKey(e)` es LA DEFINICIÓN** de la identidad de un instrumento en la fusión
(`id` → `f11Id` → serie real → nombre; `'-'` y `'N/A'` dejan de contar como serie).
Verificado contra la semilla: **0 colisiones sobre los 31 instrumentos.**

### 3. Un pull ya no destruye datos del laboratorio

- **La bitácora de turno.** La rama `panel` hacía `Object.assign(pnState, remoteData)` y
  sólo volvía a mezclar cuatro arrays: `shiftLog` (500 entradas, con `id` estable —
  trivialmente mezclable), `shiftReports` y `skillGroups` se tomaban **enteros del
  remoto**. Una entrada escrita aquí y aún no empujada se aniquilaba al llegar un pull, y
  como después este dispositivo empuja su copia truncada, desaparecía también de la nube.
  Ahora se unen por id (`_fbMergeByIdNewest`).
- **Las reglas del laboratorio.** `_fbPullSeed` preservaba 14 claves de `tpState` de ~36.
  Y no era un `undefined` benigno: `_tpEnsureState()` corre justo después y **resiembra**
  `rules` con `tpDefaultRules()` y `weights`/`regionPriority` con literales del código. Un
  pull no las dejaba vacías: las dejaba en **valores de fábrica**, sin error y sin aviso —
  y las reglas de ratio son justo lo que fija el REQ y la cobertura. Se sumaron 14 claves
  más (configuración e historial), y ahora resembrar sobre un laboratorio que ya tiene
  datos **avisa** (toast + auditoría) en vez de hacerlo en silencio.
- **El inventario.** `usageLog` (hasta 3.000 registros de consumo por prueba), `zones`,
  `gasTypes` y `lastReadingDate` tampoco viajaban — la misma forma exacta del defecto de
  `fuelTanks` que se arregló en v21.1.
- **`_fbPullLocalScore`** contaba tan poco que un dispositivo ya configurado podía
  puntuar **cero** y ser tratado como desechable. Ahora cuenta la configuración, el
  historial, el `calHistory` de cada instrumento, y da puntaje real a `panel`, `cop`,
  `homolog` y `audit`, que devolvían `0` a secas.

### 4. En el CoP viajaban tres campos que cambian la tabla de límites

La lista de exclusión de estado de UI (v19.0) no incluía `regulation`, `fuelType` ni
`activePolls`. Como `vehicles` **sí** se conservaba, el técnico se quedaba con sus filas
**evaluadas contra la norma y el juego de contaminantes de otro técnico**
(`copRenderStats` lee `COP_FUEL_LIMITS[copState.fuelType]`). Eso no es un salto de
pantalla: es un veredicto de conformidad equivocado.

### 5. Los tres 403 silenciosos del modo REST

`fbMergeListStations`, `fbMergeLoadStation` y `fbUpdateStationMeta` mandaban sus peticiones
REST **sin `Authorization`**, y `firestore.rules` exige `isLabUser()`: 403 seguro. El de
`fbMergeLoadStation` era además **silencioso** (sólo `console.warn`, dejando `data[col] =
null`), así que la fusión entre estaciones producía un análisis vacío en vez de un error.

---

### Tres bugs de usuario

- **La cola de pendientes se podía enterrar sin vuelta atrás.** El único botón que existía
  era "🧹 Vaciar la cola", que entierra el backlog **completo** — y tanto su diálogo como
  la ayuda prometían que "puedes restaurarla desde Descartadas". `tpDismissCarryover` y
  `tpRestoreCarryover` estaban escritas, completas, con permiso y auditoría, **y sin una
  sola UI que las llamara**. El "✕" por fila que mencionaba la ayuda no existía. Y como
  `carryoverDismissed` se sincroniza, el entierro se propagaba a todos los dispositivos.
  Ahora existen la lista de vigentes con su ✕, la vista **🗃 Descartadas** con Restaurar
  por fila, y `tpRestoreAllCarryover()` como inversa de la acción masiva.
- **"Gases bajos" del reporte de turno decía 0 desde siempre.** Filtraba
  `g.status !== 'active'`, un estado que la app nunca escribe (los reales son
  `Stock | In use | Empty | Spare`). Es la **tercera** aparición de este mismo defecto:
  v23 arregló las otras dos y dejó ésta.
- **`g.status === 'Full'` no existe.** Aparecía una sola vez en todo el repo: la propia
  comparación. La rama nunca se ejecutó, así que la presión disponible sub-contaba
  cualquier cilindro que no estuviera `In use` — justo los de reserva.

### Seis definiciones únicas que se estaban esquivando

`invGasLevel`/`invGasIsLow` tenían **cinco** consumidores con umbrales de 10/15/25/30%
más PSI absolutos de 200/500 (la unificación que v21.1 daba por hecha), e `invCalStatus`
**tres**, uno de ellos con bug de zona horaria: `new Date('2026-01-15')` parsea UTC
mientras `invCalStatus` parsea local, así que en UTC−6 el reporte F11 podía declarar
vencido lo que la app mostraba vigente, con ventana de 30 días en vez de los 60 del
formato y sin respetar `requiresCal === 'No'`. Todos ruteados. `_invLevelColor(pct)` se
añadió para los tanques de combustible, que no son cilindros pero comparten umbrales.

### El candado del doble ciego, ahora en la capa de datos

`approveAndArchive()` estampaba `matchedLiberador: true` **hardcodeado** en el registro
regulatorio, sin verificar nada. La comparación real vivía sólo dentro de un handler de
`oninput` cuyo único efecto es habilitar `#approve-archive-btn`: la integridad del doble
ciego descansaba entera en **un atributo `disabled` del DOM**. Contradecía un principio
que el propio proyecto adoptó en v18.5 (*"el candado va en la capa de datos, no solo en la
vista"*), aplicado entonces a `pnOp*` y nunca al flujo de más consecuencia. Y había una
carrera concreta: no hay ninguna guarda que pause el sync durante una edición, y
`_fbPullSeed` hace `db = remoteData`.

**`_libVerifyApproverMatch(profile, aprobador, liberador)` es LA DEFINICIÓN** y es **pura**
(se prueba en Node). La usan las dos rutas —el handler y `approveAndArchive`—, así que no
se pueden desincronizar, y `matchedLiberador` pasa a ser el **resultado** de esa
verificación, no una constante.

### Las pruebas por fin corren solas

- **`npm test`** existe y está en **los dos workflows, antes del deploy**. Antes el CI
  construía y desplegaba sin ejecutar `tests/` ni una vez.
- **`tests/sync.node.js`** (23 casos) y **`tests/cop15.node.js`** (30 casos) son nuevos.
  `cop15.js` era el único módulo grande fuera del arnés `vm` porque lee `db` (`let` en
  app.js); resulta que sí entra declarando los stubs. Total: **98 casos**.
- **Los dos E2E tenían CERO aserciones** — 304 líneas que no podían fallar nunca. Ahora
  llevan 11 y 23, con código de salida distinto de cero; `semana.e2e.js` además escribía
  su captura a un scratchpad de una sesión muerta (ENOENT antes siquiera de imprimir) y el
  navegador ya no está clavado a una versión de Chromium (`CHROME_PATH`).
- **`tests/deadcode.node.js`** falla el build ante cualquier función de nivel superior sin
  referencias. Encontró **13** en su primera corrida, incluidas dos —`tpAddToWeek` y
  `fbSetStation`— cuyos comentarios **afirmaban falsamente** que alguien las llamaba.
  Todas eliminadas. (No cuenta las menciones en comentarios, y salta las expresiones de
  función con nombre: un IIFE como `setupAltaValidation` no es huérfano.)
- **`PN_STORAGE_REGISTRY`**: siete claves en uso estaban sin registrar, entre ellas
  `kia_config_csv_raw`, que guarda el CSV de producción completo. Es el defecto de v18.1
  repitiéndose porque la regla no estaba mecanizada.

### Nota pendiente

**`signature_pad` sigue cargándose desde cdnjs.** La firma cierra `finishRelease()` **y**
`approveAndArchive()`: si la red del laboratorio bloquea el CDN, no se puede liberar
ningún vehículo. Alpine y jsPDF ya están en `vendor/` justo por esto. No se pudo
vendorizar en esta ronda porque el entorno de desarrollo no tiene salida a cdnjs; mientras
tanto **el fallo dejó de ser silencioso** (antes era un `console.warn` y un lienzo en
blanco sin explicación). También salió de `sw.js` la entrada muerta que precacheaba el
jsPDF del CDN, ya vendorizado.

### Deuda que se decidió NO tocar

- **Tombstones.** Todos los borrados son filtros duros y las dos rutas de fusión son
  estrictamente aditivas: lo que un dispositivo borra, el siguiente pull lo devuelve. Es
  una ronda propia y toca los cinco módulos.
- **`panel.js` con dos paradigmas de render** (6 pestañas Alpine + 10 `innerHTML`, el hack
  `_dataVersion`, `panelAlpineComponent` de 522 líneas). Es la mayor deuda estructural,
  pero es riesgo alto sobre 16 pestañas que hoy funcionan.

---

## v23.1 — OBD II fuera del REQ, un solo lazo greedy, y tres reportes viejos (2026-09-03)

Tres cosas pedidas juntas: *"arregla esos bugs y la prueba de OBD II no debería contar
en emisiones, igual lo que dices de los lazos greedy"*.

---

### 1. Una prueba de OBD II ya no acredita el REQ de emisiones

Hasta v23 los **ocho** propósitos de Cascade acreditaban por igual: `tpGetAnalysis`
contaba toda fila con `configText === cfg.desc` **sin mirar `purpose`**, así que una
prueba de OBD2 bajaba el déficit de emisiones exactamente igual que una COP. v23 sólo
expuso el número (`totalNoEmisiones`) porque separarlo mueve la cobertura del
laboratorio de un día para otro, y eso es una decisión de política, no un arreglo.
Confirmada, aquí está.

- **`tpTestedCountsForReq(t)` es LA definición** de "esta fila acredita el REQ" y
  **`tpTestedForConfig(desc, [list])` / `tpTestedCountFor(desc, [list])`** la forma de
  contar. Todo consumidor nuevo las llama en vez de filtrar por `configText` a secas.
  Ya migrados: `tpGetAnalysis`, `tpBuildFamilies` (conteo **y** VINes), la continuidad
  por MY, `tpBuildScoreDetail` (la fecha de "última prueba", de donde sale el empuje
  por antigüedad), `_tpMakeItem`, el lazo de Recuperación y el snapshot del generador.
- **Cuatro reglas que no se rompen:**
  1. **La evidencia NO se toca.** La prueba de OBD2 se sigue registrando en
     `testedList` — ocurrió. Lo que cambia es quién la CUENTA. Filtrar en el conteo y
     no en la captura es lo que hace el cambio **reversible**: volver a marcar el
     propósito devuelve los números exactos de antes, sin recuperar nada.
  2. **La ausencia de `purpose` CUENTA** (opt-out, patrón de `verified` en v20):
     `purpose` sólo se escribe desde v23, así que degradar las filas históricas
     borraría años de cobertura real de un golpe.
  3. **El plan es otra cosa.** Palomear una fila de OBD2 en Mi semana la marca como
     hecha igual que siempre: el compromiso de la semana se cumplió. Lo que no baja es
     el déficit de emisiones de esa configuración.
  4. **Lo excluido se declara, nunca se oculta** (principio del semáforo del CoP):
     `tpCoverageSummary()` suma `totalNoEmisiones` + `noReqPorProposito` +
     `totalRegistradas`, y Probados pinta el desglose por propósito.
- **La lista es EDITABLE** (Plan → Reglas, tarjeta "🏷 Qué acredita el REQ de
  emisiones", `tpSetReqPurpose`): `Correlacion`, `Investigacion` y `ND-Emisiones` SÍ
  acreditan por default —son mediciones de emisiones sobre la configuración— pero si
  mañana se decide que sólo `COP-Emisiones` cuenta para el CoP, es una casilla y no
  una ronda de código. `tpReqPurposes()` es LA forma de leerla (reaplica defaults en
  cada lectura, patrón `tpPlannerCfg` de v18.0); la clave se sumó a la lista de
  preservación de `_fbPullSeed`.
- **Dos efectos de borde arreglados de paso**: la declaración a mano hereda el
  `purpose` de la fila del plan (sin eso acreditaba por omisión), y **sólo una
  liberación que acredita retira la declarada** — una prueba de OBD2 no es la prueba
  de emisiones que esa declaración prometía, y retirarla le subía el déficit a la
  configuración sin avisar.
- `const TP_PURPOSES_OBD` va **junto a `TP_PURPOSES_VALID`**, no más abajo:
  `_tpEnsureState()` corre al parsear el archivo y llama a `tpReqPurposes()`, así que
  una `var` declarada después estaría *hoisted* pero en `undefined` y la app no
  arrancaría. (Lo cazó la prueba de Node antes que el navegador.)

### 2. `tpPlanHorizon` — un solo lazo para todo lo que planea varias semanas

Deuda anotada en v18.0 y repetida en v20 y v23. `tpGenerateMonthly` y `tpRunSimulation`
eran copias cercanas del lazo de `tpSelectWeeklyItems` con su propio `Map` de conteo
simulado. Consecuencia **real, no teórica**: ninguna de las dos conocía la cuota de la
cola (`carryoverMaxPct`) ni los filtros de la semana (`tpPassesWeekFilter`), así que
"Generar mes" podía escribir cuatro semanas de puro arrastre y el simulador prometía
una curva que el generador real nunca iba a producir — el peor tipo de simulador, el
que miente con confianza. Tampoco veían las obligatorias, el inventario, la caducidad
ni la disponibilidad por semana.

- **`opts.testedSeed` es lo que abre `tpSelectWeeklyItems` al horizonte**: la semana
  parte de donde quedó la anterior en vez del `testedList` real, y devuelve la lista
  rodante en `R.tested`. Sigue siendo **pura respecto a `tpState`**.
- **`_tpAnalyze(list)`** se extrajo de `tpGetAnalysis` (que queda como el envoltorio
  memoizado sobre `tpState.testedList`) para poder preguntar "¿cómo queda el déficit
  DESPUÉS de la semana 1?" sin reimplementar la resta a mano.
- **`tpPlanHorizon(opts)` es LA definición del horizonte** y no escribe nada: devuelve
  las semanas y quien llama decide si las materializa (el mes) o sólo las mide (el
  simulador). Las **obligatorias sólo aplican a la primera semana** —son de una semana
  concreta— o el mes repetiría el mismo vehículo fijado cuatro veces. Una semana
  marcada no disponible se **salta y se declara**; el simulador pasa
  `respectAvailability:false` porque su pregunta es "¿cuántas semanas me toma?", no un
  calendario.
- **Recuperación NO se metió a la fuerza**: explota el déficit en unidades y ordena por
  tier P1..P10, no por score — es un empaquetado por prioridad, no el mismo lazo. Lo
  que sí se unificó es la construcción de la fila: `tpMaterializeRecovery` ahora usa
  `_tpMakeItem` en vez de la tercera réplica a mano de sus 20 campos (que se quedaba
  sin `purpose` ni `_scoreDetail`).
- El diálogo de "Generar mes" ya no advierte que el generador no conoce la cuota —
  ahora sí la conoce.

### 3. Los tres reportes abiertos

**#110 — «En la pantalla de plan, editar semana no hace nada».** El ✏️ de esa pantalla
desapareció con v23 (el armador vive dentro de Mi semana), pero **la causa seguía
viva y era mucho más grande que ese botón**: `tabCacheSwitch` sólo repintaba si la
pestaña estaba "sucia", y quien la ensucia es `xxSave()`. Un control que cambia **sólo
la vista** no guarda nada — no tiene por qué — así que toda esa familia estaba muerta:
el filtro por estado del Dashboard del Plan, los 5 ajustes de su gráfica, Captura
Manual / Importar JSON, los filtros de fecha de Probados, el año del Plan Maestro de
Consumibles y sus 3 tipos de gráfica. De las 88 llamadas a `tpRender()` la mayoría no
guarda. El síntoma es el peor posible: **no pasa nada, sin error**.
Se **invierte el default**: se repinta siempre, y el caché se conserva sólo cuando el
llamador lo pide — hoy únicamente el salto de pestaña
(`xxSwitchTab` → `xxRender({keepCache:true})`), que es donde de verdad sirve.

**#109 — «Esa tira de siguiente vehículo no sirve, tapa los botones de abajo».**
Tres defectos: (1) no estaba atada a ninguna sección, así que con un vehículo abierto
en Pruebas seguía ahí en Datos, Plan y HOY —la captura la muestra sobre los botones
Editar/borrar de Regulaciones—; (2) `z-index: 9000` la ponía **por encima de la
`.bottom-nav` (2000)**, o sea que en celular y tablet tapaba la navegación completa;
(3) no se podía apagar. Ahora vive sólo dentro de Pruebas, se apoya *encima* de la
barra de abajo (z 1990, `bottom: 62px`, y `body.has-next-step` reserva su altura y sube
el 🐞 y el aviso de soak), y trae una **✕**. La preferencia es
`uiPref('nextStep')` — nunca una clave propia (regla de v22.0) — y por eso **no se
sincroniza**: que a un técnico le estorbe no debe apagársela a otro. Se vuelve a
encender en Datos → Sistema, junto a la densidad.

**#113 — «No funciona el modificar a los operadores».** Se reportó contra la **v18.2**
y lo arregló **v18.5** (`_pnEnsureAdminExists` rompió el candado circular —todos nacen
Técnico y cambiar un rol exige `users.manage`— y `_authNormalizeRole` dejó de dar cero
permisos en silencio a `'SUPERVISOR'` o `' Supervisor'`). Verificado en navegador
contra el código actual: partiendo de un laboratorio donde **nadie** tiene
`users.manage`, alguien queda con el permiso, el cambio de rol se guarda,
`'  TECNICO '` se normaliza a `'Técnico'` y un rol inventado se rechaza con aviso en
vez de dejar al operador sin permisos. **No hacía falta código nuevo.**

### Verificación

`tests/plan.node.js` sube de 16 a **33 casos** (10 de OBD II, 7 del horizonte);
`tests/credit.node.js` sigue en 12. `tests/v231.e2e.js` es un recorrido real en
Chromium a 753×1132 —el dispositivo del #109— que comprueba las tres cosas de arriba.
`tests/semana.e2e.js` sin regresiones (`mar → jue`, el plan sigue aceptado, HOY
respeta la puerta del plan aceptado en los dos sentidos).

---

## v23.0 — El plan de pruebas, de nuevo (2026-09-03)

Ronda disparada por el **issue #126**, reportado desde la app a las 20:20 del 2 de
septiembre, desde un teléfono de 427 px:

> "En armar plan se guardaron un montón de planes que yo no hice, se aceptaron por
> ejemplo 6/40 unidades un número absurdo para una semana"

No era un bug: eran **cinco**, y el que el reporte describía —"se aceptaron solos"—
no existe. En todo el repo hay **UNA** asignación de `accepted = true` y está detrás
de un botón. Lo que fallaba es a qué plan apuntaba ese botón.

### Los cinco bugs

**1. El auto-plan del viernes fabricaba un plan por dispositivo.**
`js/app.js:4216` corría `tpAutoGenerateIfNeeded` 3 s después de cargar la app, en
cada equipo, viernes ≥14:00, sábado y domingo. Su guard (`tpState.autoPlanLastRun`)
se **sincroniza** — o sea, es eventual: dos equipos abiertos a la vez pasaban los
dos. El merge empata por `tpPlanId()` = `'W'+weekDate+'-'+id`, y `id` es un
`Date.now()` **por dispositivo**, así que ninguno reconocía al del otro como
duplicado y sobrevivían todos.

Se **eliminó**. No se reemplazó por una versión con mejor guard: ningún guard
sincronizado gana una carrera entre dispositivos. Queda un aviso pasivo en HOY
("Falta armar la semana del X"), que no escribe estado ni se duplica.

**2. El auto-plan podía REESCRIBIR un plan existente, incluido uno aceptado.**
Si `tpSmartGenerate()` salía temprano (sin `planData`, o sin items con inventario)
no empujaba nada, pero el código seguía y hacía
`weeklyPlans[length-1].weekDate = próximoLunes` sobre un plan **preexistente**, sin
pasar por `_tpTouchPlan` (así que `weekHistory` quedaba mintiendo). Se va con el
punto 1.

**3. El "40": la capacidad práctica no existía; se usaba el máximo físico.**
Había TRES nociones de capacidad y el generador usaba la peor:

| | qué es | quién la usaba |
|---|---|---|
| `tpWeekCapacity().max` | tope FÍSICO: pares preacon→prueba × vehículos por par | el generador semanal |
| `tpState.capacity` (8) | la capacidad práctica | el presupuesto anual y el simulador — **nunca** el generador semanal |
| `#tp-weekly-cap` | el valor de un input | los TRES generadores, leyéndolo del DOM |

Con 5 días, 24 h de reposo y 10 vehículos por par, el tope físico son **40**. Y
cuando la pestaña no estaba montada —justo el caso del auto-plan— `getElementById`
daba `null`, `capacity` caía en 0 y `tpSelectWeeklyItems` lo interpretaba como "usa
el máximo". El propio input arrancaba en el máximo, así que nadie lo bajaba.

**`tpWeeklyCapacityFor(weekDate, workDays)` es LA definición** de cuántas pruebas se
planean: el override de la semana (`weekAvailability[lunes].capacity`), si no
`tpState.capacity`, acotado por el tope físico. El tope solo ACOTA; un 0 nunca más
significa "el máximo". Ningún generador vuelve a tocar el DOM.

**4. Aceptar, borrar y mover trabajaban con ÍNDICES DE ARRAY.**
Cada `onclick` generado llevaba un índice de `tpState.weeklyPlans`. Entre pintar la
pantalla y tocar el botón el arreglo puede crecer o reordenarse: un pull de sync, o
—hasta ayer— el auto-plan a los 3 s. **El índice pasa a apuntar a otro plan.** Ésa
es, con mucho, la explicación de "se aceptaron planes que yo no hice".

`tpPlanId()` existe desde v20 y se usaba internamente, pero no en la frontera de la
UI. Es la tercera vez que el repo paga esta lección (`weekNum` en v20, `w.week` en
el merge de sync en v20).

Ahora **la UI habla por identidad**: `item.uid` nuevo, `_tpIdx(planRef, itemRef)`
que acepta AMBAS formas (un número sigue siendo un índice, porque `tabCacheSwitch`
conserva pestañas ya pintadas con sus onclick numéricos), y un aviso cuando la
referencia ya no existe en vez de aceptar lo que quedó en esa posición.

Las declaraciones de `testedList` empataban por `itemIdx`, un índice dentro de
`plan.items` que cualquier `splice` invalida en silencio: ahora por `itemUid`.

**5. `tpWeekBoardRows` no resolvía el plan vigente.**
Elegía el ÚLTIMO elemento del arreglo con esa `weekDate`, no el aceptado. v20.10
arregló esto en `tpFamilyWeeklyProgress` pero no aquí — y esta función es la que
CLAUDE.md declara "LA definición del estado de la semana". El tablero mostraba una
propuesta vieja mientras el Gantt mostraba el plan real: dos pantallas, dos
verdades, sobre el mismo lunes.

**`tpWeekPlanFor(weekDate)` es LA definición del plan vigente** (aceptado primero —
el de `acceptedDate` más reciente si hay varios—, si no la propuesta más reciente).
La adoptaron el tablero, `tpAutoMarkWeeklyCompletion` (que además marcaba en
cualquier plan, incluidas propuestas y semanas futuras), `tpFamilyWeeklyProgress` y
el calendario de Datos.

Y `tpDedupeWeeklyPlans` quita al mergear las propuestas idénticas al plan vigente;
`tpClearProposalsFor` limpia una semana de un paso. Ninguna toca un plan aceptado ni
uno con trabajo encima.

### Lo que se libera en Cascade aparece en el plan

`tpCreditReleaseToWeek(vehicle)` es **LA definición del crédito** y la comparten los
dos caminos de liberación, que ya divergían: el de lote **descartaba** el resultado
del marcado, así que un vehículo que no empataba no ofrecía sustitución ni avisaba
nada.

1. Evidencia en `testedList`, con dedup por vehículo.
2. Marca la fila del plan **vigente de la semana en que se corrió la prueba** — no
   la de hoy: una prueba del viernes aprobada el lunes se contaba en la semana
   siguiente y el avance de las dos mentía.
3. Si no hay fila que empate, **la crea**: ya hecha, en el día real, marcada
   **"⚡ no planeada"**. Eso era lo que faltaba — antes la prueba sumaba a la
   cobertura y era invisible en Mi semana ("corrí la prueba y el plan sigue en rojo").
4. **No inventa un plan** cuando la semana no tiene ninguno. Crear un plan como
   efecto secundario de archivar un vehículo es la misma clase de bug del #126; el
   tablero lo declara en su estado vacío.

Los KPIs separan `planeadas` de `no planeadas`: el compromiso de la semana no es lo
mismo que lo que ocurrió. Una fila auto-agregada se puede quitar del plan **sin
tocar la cobertura**.

De la misma familia:

- El rollback de `approveAndArchive` restauraba el vehículo pero dejaba en memoria la
  fila ya empujada a `testedList` y el `item.completed` ya volteado: el plan decía
  "cumplida" con el vehículo sin archivar. El crédito se movió **debajo** de
  `saveDB()`, así que los dos caminos de reversión quedan correctos por construcción.
- `testedList` gana `vin` y `vehicleId`. El VIN vivía dentro del texto libre de
  `note`, leído por **dos regex distintas** y por `note.includes('VIN: '+vin)` en
  cop15 — inseguro por prefijo: borrar `KNA123` se llevaba la evidencia de `KNA1234`.
- `_tpExtractVin` tenía un respaldo que partía la nota por el guion largo: con
  "Declarada en el plan — sin vehículo liberado" devolvía **"Declarada en el plan"
  como si fuera un VIN**.
- La promoción de una declarada empataba solo por `configText` y podía borrar la de
  **otra semana**. Ahora está acotada a la semana de la prueba.
- El merge de `testedList` empataba por `configText|date`: con dos unidades de la
  misma config el mismo día —justo la configuración que produjo el 40— la segunda se
  descartaba como duplicada.
- `cop15.js` llamaba `_tpInvalidateCache()` (con guion bajo), que solo tira el hash
  del plan: borrar un vehículo dejaba la cobertura vieja en pantalla.

### Una sola pantalla

"La propuesta sigue viéndose como muy cluster". Era una pestaña aparte con ~40
controles y, peor, en una pantalla **distinta** de la que mostraba el resultado.

Ahora "Armar la semana" es una tarjeta plegable **encima del tablero**, en Mi
semana: cuatro decisiones (semana, cuántas pruebas, enfoque, días), la propuesta en
vivo, y al generar el tablero de abajo ya es el resultado. La tarjeta se cierra sola.

- Los 21 deslizadores de ranking se mudan a **Reglas**, donde ya vivían las de ratio.
  Una perilla que reordena todas las semanas futuras no va en la pantalla diaria.
- "⚡ Smart" era `opts.checkInventory` y nada más: ahora es una casilla. **Un solo
  botón Generar.**
- "📅 Generar Mes" escribía **cuatro propuestas de un clic sin preguntar** — el
  segundo sospechoso de "planes que yo no hice". Queda detrás de un diálogo.
- Se eliminan `tp-weekly`, `tp-planactual` y `tp-planhistory` (las dos últimas
  declaradas en `_tpTabs` desde hace rondas sin ningún botón que las alcanzara).

### Que se pueda operar con el pulgar

El reporte vino de un teléfono de 427 px, y ahí el arrastre era **imposible**: las
columnas se apilan, `gridDragInit` hace `preventDefault` en `touchmove` (la página
no puede desplazarse mientras arrastras) y el destino se resuelve con
`elementFromPoint`, que solo ve lo que está en pantalla.

- **Tocar para mover.** La máquina de estados existía desde v17.8 pero solo se
  alcanzaba con Enter; `gridDragInit` ni siquiera pasaba el elemento a su propio
  callback `onTap`. Va en `click`, no en `touchend`: en un contenedor que se desplaza
  en X el navegador dispara `touchcancel` y el `touchend` no llega nunca (medido).
- La barra "Moviendo X — toca el día" es `position: fixed`. La primera versión la
  insertaba antes del tablero y eso empujaba todo: el `click` sintetizado tras el
  `touchend` caía en otro elemento y tocar el asa **abría el modal de "Agregar
  prueba"** (también medido).
- Auto-scroll de borde para el arrastre real, detrás de `opts.autoScroll` para no
  tocar el mapa de zonas de Consumibles.
- De 400 a 900 px la semana se lee **como una semana**: una fila de columnas con
  enganche en vez de cinco bloques apilados.

Arrastrar y tocar funcionan igual con el plan **ya aceptado** — siempre fue así
(`tpMoveItemToDay` nunca miró `accepted`), pero no se decía y no se podía.

### HOY: el día, o la semana

`dashCollectWeekActivities()` es LA definición de "qué hay esta semana y qué día":
pruebas del plan vigente + hitos de proyectos + calibraciones y mantenimientos que
vencen. El selector Hoy | Esta semana vive en `uiPref('dashRange')`.

`tpBuildDayColumnsHTML(b, opts)` se extrajo de `tpRenderMyWeek` para que HOY pinte
la semana con **el mismo marcado** que el Plan. Las actividades que no son pruebas
se ven **sólo en HOY**; el Plan muestra pruebas y nada más.

**El plan de pruebas aparece en HOY únicamente una vez aceptado.** Antes se listaban
también las propuestas, rotuladas "⏳ sin aceptar" — y con el auto-plan generando en
cada dispositivo, eso llenaba HOY de pruebas que nadie había decidido correr.

Dos ramas **muertas** del calendario de Datos, encontradas al buscar de dónde sacar
las fechas: leía `plan.weekStart`, un campo que **ningún generador escribe** (todos
escriben `weekDate`), así que nunca mostró una sola prueba planeada; y filtraba los
cilindros por `g.status !== 'active'`, un estado que la app tampoco escribe.

### Actividades de todos los tipos

`item.purpose` (opcional, retrocompatible): los mismos 8 propósitos de Cascade. El
`＋` de cada día ofrece el tipo, y el chip solo se pinta cuando **no** es una prueba
de emisiones — el caso normal no necesita etiqueta.

> ⚠️ **Se expone, no se cambia.** Hoy los 8 propósitos acreditan por igual el REQ de
> emisiones: `tpAutoFeedFromRelease` acepta los ocho y `tpGetAnalysis` cuenta toda
> fila con `configText === desc` sin mirar `purpose`. Es decir, **una prueba de OBD2
> baja el déficit de emisiones**, que casi seguro no es lo que la norma quiere. Pero
> cambiarlo tira la cobertura del laboratorio de un día para otro y es una decisión
> de política, no un arreglo. `tpCoverageSummary()` gana `totalNoEmisiones` y
> Probados muestra el número para poder decidirlo con dato.

### Deuda que esta ronda NO cierra

`tpGenerateMonthly`, `tpRunSimulation` y `tpBuildRecoveryPlan` siguen siendo copias
cercanas del mismo lazo greedy y no conocen la cuota de la cola ni los filtros
(anotada desde v18.0). **Sí** adoptan `tpWeeklyCapacityFor`, que es de donde salía
el número absurdo, y "Generar mes" deja de escribir sin confirmar. Unificarlas es
una ronda propia: `tpBuildRecoveryPlan` explota el déficit en unidades y ordena por
tier, no por score, así que no es el mismo lazo aunque lo parezca.

### Pruebas

- `tests/plan.node.js` — 16 casos sin DOM: `tpWeekPlanFor`, la capacidad, `_tpIdx`,
  el dedupe y que el auto-plan ya no existe.
- `tests/credit.node.js` — 12 casos: el crédito completo, la semana correcta, el
  dedup, los avisos y que `_tpExtractVin` ya no inventa VINes.
- `tests/semana.e2e.js` — recorrido real en Chromium a 427×840, el dispositivo del
  reporte: tocar el asa, tocar el día, el plan aceptado sigue aceptado, y la regla
  nueva de HOY en sus dos sentidos.


## v22.7 — Etapa 3: el codemod de los 12 módulos (2026-09-02)

Cierra la serie v22. `styles.css` ya había pasado en v22.0; faltaba el JS, que es donde vive
la mayor parte de la UI de esta app.

### Espaciado y radios — 2,256 reemplazos

| | antes | después |
|---|---|---|
| `var(--space-*)` en JS | ~5 | **2,267** |
| `var(--radius-*)` en JS | ~11 | **446** |
| px crudos de espaciado | ~2,450 | **196** |

**Consecuencia práctica: la densidad ahora alcanza a toda la app.** Hasta v22.6 los tres modos
(`compacto`/`comodo`/`amplio`) solo movían `styles.css` y las pantallas ya migradas; el
espaciado escrito a mano en JS era sordo.

- **Invariantes verificados por archivo**, que es lo que hace segura una pasada de este tamaño:
  `node --check` (si el codemod corta una cadena, truena) y **el conteo de `style="` idéntico
  antes y después**. Los 12 archivos pasaron los dos.
- **Cero riesgo en generadores**: se comprobó que no existe ni una ocurrencia de
  `padding/margin/gap/border-radius` con px dentro de código de jsPDF, Chart.js o SVG — esos
  no usan propiedades CSS con unidades, así que la allowlist de propiedades ya los excluye por
  construcción.

### Colores — 335 reemplazos, y los que NO se tocaron

Solo los **neutros** (grises), que son los que tienen un rol inequívoco: 246 por propiedad
(`color`/`background`) + 89 bordes en forma abreviada (`border:1px solid #hex`, que no empataba
con el primer patrón porque el hex no va pegado a los dos puntos).

- **Guarda de superficie oscura — evitó un bug que iba a introducir yo.** `color:#e2e8f0`
  aparece 47 veces y a primera vista es "texto casi invisible sobre blanco". Al mirarlo, **siempre
  viene acompañado de `background:#1e293b`/`#0f172a`/`#334155`**: son modales de superficie
  oscura, auto-consistentes. Convertir solo el color habría dado **oscuro sobre oscuro**. El
  codemod salta cualquier `color:` cuyo mismo `style="…"` pinte una superficie oscura (39 casos).
- **Los colores de ESTADO se dejaron intactos** (`#f59e0b` 98, `#ef4444` 80, `#10b981` 72,
  `#3b82f6` 36, `#8b5cf6` 53…). Su token correcto depende del rol —`--warn-text` sobre fondo
  claro, `--warn-fill` como relleno con texto blanco— y eso no se deduce de la propiedad sola.
  Mapearlos a ciegas es exactamente cómo se rompe un semáforo. Quedan ~920 hexes, casi todos de
  esta familia.

### Los 269 `--fs-xs` sin clasificar → 49 corregidos

Subclasificados, la mayoría resultó correcta como estaba:

| Sub-categoría | N | Acción |
|---|---|---|
| **Campo de captura** (`input`/`select`/`textarea`) | 39 | **→ `--fs-base` (16px)** |
| Chip con color de estado o fondo | 73 | dejar — un chip es token visual |
| Texto suelto `<span>`/`<div>` | 110 | dejar — genuinamente ambiguo |
| `<p>` / `<label>` | 10 | → `--fs-sm` |
| Celdas de tabla y otros | ~29 | dejar — densidad de tabla es decisión propia |

Los **39 campos de captura a 13px** no son un tema estético: **por debajo de 16px iOS hace zoom
al enfocar y no vuelve solo**. Es el mismo defecto que v22.1 y v22.2 corrigieron en dos sitios
puntuales; aquí se cierra en toda la app.

### Un defecto viejo que apareció al revisar capturas

`.tp-card-title` usaba `justify-content: space-between`, y los módulos le agregan una barrita de
acento con `::before` (`#platform-testplan .tp-card-title::before`, línea ~2036). **Un
pseudo-elemento cuenta como ítem flex**: con un solo hijo real, la barra se iba a la izquierda y
el título quedaba huérfano pegado a la derecha ("Armar la semana", "Propuesta en vivo"). Ahora el
contenido arranca junto a la barra y solo un segundo hijo se empuja al extremo — que es el efecto
que se buscaba. Preexistente, no lo introdujo esta ronda.

### Verificación

8 pantallas × 3 viewports sin desbordes ni texto recortado; 5 plataformas navegables; los 53
destinos del lanzador sin fallos; área táctil, colapso de tarjetas, "Solo míos", "Crear otro" y
el filtro de Proyectos siguen funcionando. Revisión visual de las dos pantallas con más cambios
(Consumibles → Gases con 636 reemplazos, Plan → Armar semana con 506): sin regresiones.

---

## v22.6 — Barra de acción fija y la etapa 2 (reclasificar `--fs-xs`) (2026-09-01)

### Etapa 2 — y la premisa del plan resultó equivocada

El plan decía que `--fs-xs` estaba "inflado a 13px transitoriamente" y que volvería a 12px una
vez movido el texto de cuerpo. Al categorizar los **785 usos** resultó falso:

| Categoría | N | Acción |
|---|---|---|
| **Botón** (etiqueta de control) | 141 | → `--fs-sm` |
| **+ color apagado** (`--tp-dim`/`--muted`) | 308 | **dejar** — es metadato real |
| **Negrita** (título/etiqueta) | 67 | → `--fs-sm` |
| **Resto** | 269 | pendiente, juicio caso por caso |

**308 usos son metadato legítimo por la propia convención de la app** (chico + apagado =
secundario). Así que 13px es el valor **correcto** para `--fs-xs`, no un parche transitorio: a
13px un contador se lee mejor que a 12px y sigue siendo claramente secundario. Se retira la nota
de "volver a 12px".

**Se promovieron 208 sitios** (categorías 1 y 3), que son los demostrablemente mal clasificados:
**la etiqueta de un control no es metadato**, y un título en negrita tampoco. La proporción
`--fs-xs` : `--fs-sm` pasó de **2.5:1 (775/313) a 1.04:1 (577/554)**.

### Un defecto latente que el cambio destapó

Al crecer los botones de 13 a 15px, 58 quedaron con el texto cortado en Consumibles → Gases a
390px. **El texto se recortaba en silencio**: la regla base de `.btn`/`.tp-btn` lleva
`overflow: hidden` (para el ripple), así que un botón apretado no muestra que no cabe — "Exportar"
se leía "Exporta". Existía desde antes; a 13px simplemente no se alcanzaba a disparar.

- **La corrección va en el layout, nunca en la tipografía**: en ≤1024px el padding horizontal
  baja un peldaño (`--space-lg` → `--space-md`, de 48px a 32px por botón) **y la fila envuelve**
  (`:has(> .tp-btn), :has(> .btn) { flex-wrap: wrap }`). Se selecciona por el hijo directo porque
  esas barras de acciones se arman con `display:flex` en línea y no tienen clase.
- Devolver los botones a 13px habría "arreglado" el síntoma reintroduciendo el problema.

### Barra de acción fija

`.ui-bar` — permanente **bajo la barra de plataformas y visible en todas las pantallas**:
`[🧭 Ir a…] [🔍 campo de búsqueda] [➕ Crear]`.

- **Va debajo de `.platform-bar`, no dentro**: esa barra mide ~1900px expandida y colapsa a `⋯`
  en ≤1600px (v17.9), así que no admite dos controles más. Verificado: sigue en 50px.
- **El "campo de búsqueda" es un `<button>`, no un `<input>`**: el campo real vive dentro del
  overlay del lanzador, y duplicarlo obligaría a sincronizar dos estados de texto para nada.
- **Los mismos botones se RETIRARON de la cabecera de HOY y del menú `⋯`.** En v22.2 vivían ahí
  porque no había dónde más; tenerlos en tres lugares es el desorden que esta serie combate.
  En `⋯` queda solo "Buscar VIN", que es otra función: busca **datos**, no pantallas.
- En ≤768px se ocultan etiquetas y el atajo: quedan tres objetivos de 44px y el campo con el
  ancho restante.

### Verificación

8 pantallas × 3 viewports sin desbordes **ni texto recortado** (58 → 0). La barra mide 61px, sus
3 botones ≥44px en los tres tamaños, y abre el lanzador desde cualquier plataforma (59 tiles).
Búsqueda por concepto y con/sin acentos intacta; los 53 destinos siguen navegando sin fallos.

---

## v22.5 — El resto de las etapas 7 y 8 (2026-09-01)

### `uiCard` en el resto de las pantallas

- **`renderLabOverview` (panel.js)** — Pipeline, Plan Semanal y Alertas. Es un cambio con
  doble efecto: esa función pinta **HOY y Datos → Dashboard**, así que colapsar en una deja
  colapsado en la otra.
  - **Trampa que costó un paso extra**: `renderLabOverview` **memoiza el HTML**
    (`_labOverviewCache`). Colapsar una tarjeta cambiaba `uiPref('cards')` pero el memo
    devolvía el HTML viejo con `open`, y la tarjeta se reabría sola en el siguiente render.
    El estado de colapso entró a `_labOverviewKey`.
- **`invRenderMaint` (inventory.js)** — Plan Maestro, Catálogo e Historial. Ya eran
  `<details>` desde v16.4 pero con estilos propios cada uno. Usan `ui-card-body--flush`
  porque ya traen su envoltorio con padding: sin eso se acumulaban los dos.
- **NO migrado a propósito: `copBuildOverviewHTML`.** El CoP tiene su propio vocabulario de
  82 clases `.cop-*` (v19) y `_copFamCardHTML` es un `<div onclick>` con un `<button>`
  anidado a propósito (v20.5). Migrarlo es una ronda propia, no un apéndice de ésta.

### "Crear otro" en instrumento y actividad de mantenimiento

Mismo patrón que v22.3: `uiCreateAnotherHTML` pinta la casilla, `uiCreateAnotherChecked` la
lee **antes** de cerrar. Al reabrir, `invEqAutofillFromAsset` / `_invLastInstrumentOfAsset`
(v16.5) rellenan el equipo padre, así que la segunda alta arranca casi llena.

### "Solo míos" en Proyectos — y dónde NO se puso

**`pnProjStepsFor(p)` es LA definición de los pasos visibles** de un proyecto. Usa
`uiPref('onlyMine')`, **el mismo de HOY**, así que el filtro viaja entre pantallas.

- **Solo en Tabla y Kanban**, que son las vistas donde uno actúa sobre un paso. **Gantt,
  Curva S, Línea de tiempo y Carga se quedan con TODOS los pasos**: son vistas analíticas y
  un Gantt que solo muestra los pasos de uno **miente sobre el proyecto**. Ahí el control
  sería engañoso, así que ni siquiera se ofrece.
- Un paso **sin responsable** se muestra siempre — mismo criterio que `dashRenderBoard`
  (`!a.assignee || a.assignee === currentOp`).
- Cuando el filtro esconde algo **lo dice** (`N de otros ocultos`): un filtro activo que no se
  anuncia es una trampa.

**NO se agregó a Mi semana, y esa es la decisión importante de esta ronda.** El plan semanal
**no tiene concepto de responsable** — cero `assignee` en `testplan.js`. El control habría
sido decorativo: o mostraba todo o no mostraba nada. Es exactamente la trampa que CLAUDE.md
registra de v16.8, y el mismo defecto que v22.3 acaba de señalar con los sliders de región a
peso 0. Darle responsable a cada prueba del plan es un cambio de modelo de datos y una
funcionalidad distinta, no un checkbox.

---

## v22.4 — Movimiento: un solo sistema, y el acordeón que nadie usaba (2026-09-01)

Etapa 6 del overhaul. El diagnóstico previo decía "los tokens de movimiento casi no se usan";
al medirlo resultó **menos dramático y más interesante**:

| Duración | Usos | Token |
|---|---|---|
| `0.15s` | 66 | `--dur-fast` — **exacto** |
| `0.2s` | 60 | `--dur-base` — **exacto** |
| `0.3s` | 29 | `--dur-slow` — **exacto** |
| `0.25s` | 10 | ninguno |

**155 de las 165 duraciones cortas ya coincidían exactamente con los tres tokens.** No había
caos de movimiento: había un sistema coherente que no se nombraba a sí mismo. Tokenizarlo es
mantenibilidad (cambiar el ritmo de la plataforma pasa a ser cambiar tres valores), **no un
cambio visual** — y conviene decirlo así en vez de venderlo como que se va a sentir distinto.

- **10 → 106 usos de `var(--dur-*)`**; cero duraciones cortas crudas. Las `0.25s` se ajustaron a
  `--dur-base` (50ms en una sombra de hover es imperceptible y deja el sistema sin duraciones
  sin nombre).
- **Se dejan a propósito** ~17 one-offs cortos (0.1s de micro-feedback, 0.6s de un rebote) y los
  bucles ambientales de 1–15s, que no son transiciones. Snapear un rebote de 0.6s **sí** se
  vería.
- **Corrección de un dato del diagnóstico**: los "49 easings hardcodeados" eran 48 *dentro* de
  `var(--ease-out)` que el grep contó por error, más 1 real. El easing ya estaba tokenizado.

### El acordeón que existía y nadie usaba

`@keyframes accordionOpen` y la regla `details.acc` llevaban tiempo en el archivo, pero exigían
la clase `.acc` y **solo 5 de los 41 `<details>` de la app la llevaban**: los otros 36 abrían de
golpe — incluidas las tarjetas `uiCard` creadas en v22.3.

- La regla pasa a aplicar a **todo `<details>` abierto** (en esta app un `<details>` es siempre
  una sección plegable de contenido, no hay ninguno con otra semántica). `.acc` se conserva.
- **Se anima solo la APERTURA, a propósito.** Animar el cierre exige medir altura en JS y
  pelearse con el momento en que el navegador colapsa el `<details>`; cerrar es una acción de
  descarte y nadie necesita verla.
- **Excepción: nada de animar un contenedor con una gráfica dentro** (`:has(canvas)`). La
  animación solo toca `opacity`/`transform`, que **no** cambian la caja de layout, así que
  Chart.js mediría bien — pero v20.3 ya costó una ronda por medir un canvas en mal momento y no
  vale la pena volver a apostar. Verificado en navegador: `:has()` soportado, el div normal
  anima, el div con canvas no, y el canvas mide correcto.
- **El chevron gira en vez de cambiar de carácter.** Eran dos símbolos (`▾` / `▸`)
  intercambiados por `content`, que **no se puede animar**: se leía como dos flechas
  parpadeando en vez de un mismo objeto girando.

### Movimiento reducido: dos reglas que se contradecían

Había **cuatro** bloques `prefers-reduced-motion` y dos de ellos declaraban `*` con
`!important` y valores **contradictorios** de `transition-duration` (`0.01ms` en uno, `120ms` en
el otro). Ganaba el segundo por posición, así que el primero llevaba tiempo muerto y quien
leyera el archivo se llevaba una idea equivocada de qué hace la app.

- Consolidados en **un solo bloque autoritativo**, conservando el criterio del que ganaba (que
  es el correcto): se matan las animaciones de keyframes —movimiento decorativo— pero se deja
  una transición corta de 120ms, porque un cambio de color o de opacidad no es "movimiento" y
  quitarlo del todo convierte el feedback de estado en un corte seco. `scroll-behavior` sí se
  anula: el scroll animado sí es movimiento.
- **REGLA: no agregar otro bloque `*` de reduced-motion.** Las excepciones por componente (como
  `.cop-fam-card`) van en su propia regla.

### No verificado

El único `<details>` de la app con una gráfica dentro es el **burndown de Plan → Dashboard**, y
esa pantalla necesita datos de producción importados para pintarse: con una base vacía no
renderiza ningún canvas. La exclusión `:has(canvas)` se verificó con un caso construido a mano,
no sobre el burndown real.

---

## v22.3 — `uiCard`, "Solo míos" que persiste y "Crear otro" (2026-09-01)

Etapas 7 y 8 del overhaul.

### `uiCard(opts)` es LA primitiva de tarjeta/widget

La app pinta HTML desde strings, así que la primitiva es un **builder**, no un componente.
Es **PURA**: mismos opts → mismo string, sin tocar el DOM, testeable en Node. El estado de
colapso se le pasa (`uiCardOpen` lo lee), para que el llamador decida.

```
<details class="ui-card ui-card--<accent>">
  <summary class="ui-card-head">  icono · título · chip · acciones · chevron
  <div class="ui-card-body">
```

- **El chip del encabezado muestra el dato clave SIN abrir la tarjeta**: cuántos pendientes,
  si la ponderación suma 100, cuántas regiones, si el empuje por antigüedad está apagado.
  Es lo que hace que colapsar no sea perder información.
- **El colapso se guarda en `uiPref('cards')[id]`** — sin clave nueva de `localStorage`, va
  dentro de `kia_ui_prefs` (v22.0). Por dispositivo, sin sincronizar.
- **Las acciones del encabezado van envueltas en `onclick="event.stopPropagation()"`**: sin
  eso, tocar un botón del encabezado además colapsa la tarjeta.
- `bodyFlush` para cuerpos que ya traen su propio padding (listas de filas a sangre), o se
  acumulan los dos.
- **Aplicada en**: los 6 grupos de HOY (`dashRenderBoard`, que reemplaza las 5 reglas
  `.dash-group--*` por `accent`) y las 3 tarjetas de Plan → Armar semana
  (`tpBuildPriorityKnobsHTML`), la pantalla más densa de la app. Las dos de "Peso por región"
  y "Empuje por antigüedad" ahora nacen **cerradas**: es el "no clustered" más literal.
- `opts.open` manda sobre la preferencia guardada — el chip "⚙️ A medida" abre "Peso por
  región" a propósito y no puede quedar cerrada porque el dispositivo la cerró la última vez.

### "Solo míos" dejó de perderse

Vivía en `window._dashOnlyMine`, o sea **solo en memoria**: quien trabaja filtrado tenía que
volver a marcarlo en cada recarga. Ahora es `uiPref('onlyMine')` vía `dashOnlyMine()` /
`dashSetOnlyMine()`; la global se conserva como alias por si algún código viejo la lee. No se
sincroniza a propósito: el filtro de un técnico no debe cambiarle la pantalla a otro.

### "Crear otro" — capturar en serie

Dar de alta es repetitivo y quien captura diez cilindros abría el modal diez veces. Las
pantallas de alta **no usan `showModal`** (se inyectan con `innerHTML`), así que en vez de
tocar `showModal` son dos helpers que cada flujo llama:

- `uiCreateAnotherHTML(id, label)` pinta la casilla.
- **`uiCreateAnotherChecked(id)` la lee ANTES de cerrar** — cerrar destruye el modal y con él
  la casilla. Ese orden es la parte que se puede romper sin que se note.
- **La elección se recuerda por flujo y por dispositivo** (dentro de `kia_ui_prefs`): quien
  captura siempre en serie no la vuelve a marcar.
- Al reabrir se **conserva lo que se repite** (responsable, fecha; proveedor y siguiente hueco
  vía los helpers de autollenado de v16.5) y se **limpia lo que cambia** (el título), con el
  foco puesto ahí.
- Aplicado en ➕ Actividad y en el alta de cilindro. Solo en alta, nunca al editar.

### Un aviso que faltaba

En Armar semana, si `weights.region` está en **0%** los diez sliders de peso por región **no
hacen absolutamente nada** (v20 ya lo documentaba). Ahora la tarjeta lo dice en un chip ámbar
en vez de dejar que alguien los mueva creyendo que sirven.

### Verificación

Colapsar una tarjeta y recargar: sigue colapsada (`{"cards":{"dash-inventario":false}}`).
"Solo míos" sobrevive a la recarga con la casilla marcada. Dos actividades creadas en serie
sin cerrar el modal, conservando responsable y limpiando título; al desmarcar, cierra. Y la
regresión completa: 5 plataformas × 3 viewports, los 53 destinos del lanzador, y el área
táctil de la casilla de HOY.

---

## v22.2 — Lanzador: las ~50 pantallas, en una sola (2026-09-01)

Etapa 3 del overhaul, y la que ataca el "clustered" directamente. La app tenía **53 destinos
alcanzables** repartidos en 5 tabs raíz × N sub-pestañas × el menú `⋯ Más`: encontrar algo
exigía saber de antemano dónde vivía.

| Grupo | Destinos |
|---|---|
| Principal | 5 |
| Plan | 11 |
| Consumibles | 12 |
| Datos | 16 |
| Pruebas | 5 |
| CoP | 4 |

### `uiNavRegistry()` es LA definición de los destinos — y se DERIVA DEL DOM

No hay lista escrita a mano, por dos razones:

1. **Una lista paralela se desincroniza**, es cuestión de tiempo. Un destino nuevo *tiene* que
   tener botón para ser alcanzable; si tiene botón, el escáner lo ve. No hay nada que recordar.
2. **Da lo ALCANZABLE, no lo declarado.** Hoy `_tpTabs` declara 13 ids pero solo 11 tienen
   botón: ofrecer los 13 llevaría a dos pantallas muertas.

Fuentes: `#platformBar .platform-tab`, las tres barras `#tp-/inv-/pn-tabs-bar` (que incluyen las
entradas del `⋯ Más` — están en el DOM aunque el menú esté cerrado), `#platform-cop15
.tab[data-tab]` y `COP_VIEWS`.

- **`COP_VIEWS` se extrajo a nivel de archivo** (`cop_validator.js`). Estaba escrito en línea
  dentro del `forEach` que pinta la nav, y era la única fuente de navegación que el escáner no
  podía descubrir: la nav del CoP se pinta bajo demanda, no vive en el DOM inicial.
- **`dashGo` sigue siendo LA primitiva de navegación profunda** y se le agregaron las dos
  plataformas que no tienen función `xxSwitchTab`: COP15 (click en `.tab[data-tab]`) y CoP
  (`copSetView`). Van ahí y no en el lanzador para no tener dos formas de navegar.

### Búsqueda por concepto, no por nombre

Cada destino se enriquece con `HELP_TABS[id].title + .text`, que CLAUDE.md **ya obliga** a
mantener. Teclear "cobertura" encuentra Dashboard/Familias/Simulador y "calibración" encuentra
Gases/Equipos, sin mantener ningún diccionario de sinónimos.

- **`_uiFold()` pliega acentos**: en el laboratorio se teclea "calibracion" mucho más seguido
  que "calibración", y sin esto la búsqueda devolvía **cero resultados** para media plataforma.
  Las marcas combinantes van como escapes `\\u0300-\\u036f`, no como caracteres literales: en
  literal son invisibles en el editor y cualquier reencoding las rompe sin que nadie lo note.

### Un solo "+ Crear"

`UI_CREATE_ACTIONS` — aquí sí hace falta una lista literal, no hay DOM del que derivar un verbo
de alta. Cada fila lleva guarda `typeof`, así que un módulo que no cargue simplemente no aparece.
**Regla para código nuevo: toda pantalla que dé de alta una entidad agrega su verbo ahí.**

### Dónde viven los botones

**No en el topbar**: CLAUDE.md avisa que `.platform-bar` mide ~1900px expandida y colapsa a `⋯`
en ≤1600px; meterle dos controles más empeora justo lo que ya está al límite. Van en el menú `⋯`
y —lo importante— en la cabecera de **HOY**, que es donde abre la app y el único sitio
garantizado a un toque.

### Palette existente, no uno nuevo

`openCommandPalette(mode)` reusa el overlay, el teclado y `executeCommand` de siempre. Las 6
entradas de navegación hardcodeadas de `_commandPaletteCommands` se retiraron: cubrían 6 de ~50
destinos y varias apuntaban a alias legacy (`switchPlatform('testplan')`, `'cop15'`). Ahí quedan
solo las acciones. El overlay pasó de estilos en línea a clases y de 520×320px a 720px con
`max-height: 84vh` — estaba dimensionado para 14 comandos y con 59 tiles mostraba grupo y medio.

### Dos defectos de etiqueta que la verificación en navegador destapó

- La pestaña **Pruebas** salía como "PRUEBAS 0": tiene **dos** badges y solo uno lleva la clase
  `.pt-badge` (el otro es `#inv-alert-badge`). Un `replace()` por cadena sobre `textContent`
  dejaba restos. `_uiCleanLabel` clona el nodo y borra en la copia.
- La pestaña **📦 Consumibles de COP15 es un ENLACE CRUZADO** a otra plataforma, así que
  aparecía bajo "Pruebas" apuntando a Consumibles. Se excluye.

### Verificación

Se navegó **a los 53 destinos, uno por uno**, comprobando que la sección activa sea la esperada:
cero fallos. Más: sin ids duplicados, sin etiquetas vacías, todos con texto de búsqueda; en
celular (390px) y tablet (820px) la caja cabe en pantalla, **ningún tile por debajo de 44px** y
sin desborde horizontal; Enter navega y cierra el overlay.

---

## v22.1 — HOY: la casilla de marcar por fin se puede tocar (2026-09-01)

Etapa 2 del overhaul. Sanea `.dash-*` — el bloque que pinta la pantalla de arranque y que,
según el propio diagnóstico de v22.0, era el que más violaba el sistema que el proyecto
documenta. Incluye **dos regresiones que introdujo v22.0** y que se corrigen aquí.

### Objetivo táctil: `.u-hit` es LA técnica para crecer el área sin crecer la caja

`.dash-row-check` medía **17×17px**: la mitad del mínimo WCAG 2.2 (24px), en la pantalla que
abre la app, en tablet. Subirla a 44px destruiría la fila.

- **`.u-hit` separa la caja visible del área táctil**: la caja se queda del tamaño que se ve y
  un `::after` absoluto extiende el ÁREA. Se estira a `--target-min` **solo bajo
  `@media (pointer: coarse)`** — el escritorio con ratón conserva su densidad de filas, la
  tablet gana el objetivo. No hay que elegir entre las dos.
- **Tiene que ir sobre un `<label>` envolvente, NO sobre el `<input>`**: los pseudo-elementos
  **no aplican a elementos reemplazados**, así que `input.u-hit::after` habría sido CSS que no
  hace nada. Al envolver, además, tocar cualquier punto del área alterna la casilla.
- Verificado en navegador con puntero grueso: caja visible 20px, área medida **44×44**, y un
  clic a 18px del centro —fuera de la casilla— marca la tarea en los datos y tacha la fila.
- `--target-min`/`--target-abs` estaban declarados y se usaban **cero veces**, con 21 `44px`
  escritos a mano. Ahora hay 19 usos del token.

### Regresión de v22.0: más letra sin más ancho

`.dash-group-rows` tenía `minmax(380px, 1fr)` fijo. Con la tipografía de v22.0 el título de una
fila envolvía a **cuatro renglones** a 1280px — el modo cómodo se veía **peor** que el compacto
justo donde debía verse mejor.

- **`--dash-col-min` es un token de DENSIDAD** (380 / 440 / 520px). Más aire exige más ancho de
  columna, o no es más aire. A 1280px cómodo pasa de 3 columnas a **2**, y el título de 4
  renglones a **2**.

### Regresión de v22.0: el chip perdió su fondo

`.dash-row--atrasado` pasó de un tinte del 4% a `var(--danger-bg)` — **el mismo token que usa el
chip "Atrasado" encima**. El chip se quedó sin contraste contra su propia fila y se leía como
texto rojo suelto.

- **Cuarto nivel de color: `*-tint`**, más claro que `*-bg`. Regla: `*-bg` es para el chip,
  `*-tint` para la fila que lo contiene. Una fila resaltada y un chip encima **no pueden
  compartir token**.

### Saneo del bloque

- **0 hexes crudos** en `.dash-*` (había ~20: `#1e293b`, `#64748b`, `#94a3b8`, `#f1f5f9`,
  `#d97706`, `#fef3c7`, `#059669`, `#d1fae5`, `#cbd5e1`, `#475569`…). `#64748b` en particular
  es el que `:root` documenta como retirado por contraste 4.76:1.
- **Título y metadato estaban invertidos**: el título en 13px y el metadato en 15px. Ahora
  título `--fs-sm`, metadato `--fs-xs`.
- **Los campos del modal de actividad a `--fs-base` (16px)**: por debajo de 16px iOS hace zoom
  automático al enfocar un campo y no vuelve solo. Estaban en 13px.
- Chips y ETAs pasan a los tokens de rol (`--ok-*`, `--warn-*`, `--danger-*`, `--info-*`) en vez
  de `rgba()` inventados uno por uno.

### Nota de método

Dos falsos negativos costaron tiempo y quedan anotados para no repetirlos al verificar en
navegador: el **overlay del tour** tapa toda la página y bloquea los clics (la clave del tour
general es `kia_tour_done` a secas, **no** `kia_tour_done_global` — es un alias que no sigue el
patrón), y **`scrollIntoView` es animado** por `scroll-behavior: smooth`, así que medir en el
mismo `evaluate()` devuelve la posición vieja.

---

## v22.0 — Aire: la app dejó de estar escrita en 12px (2026-09-01)

Etapa 1 del overhaul de fluidez y accesibilidad, disparado por la comparación con QLIMS.
Diagnóstico previo: el sistema de diseño de `styles.css` estaba **bien construido y a
medias aplicado**. Escala tipográfica, rejilla de 4px, tokens de movimiento,
`prefers-reduced-motion`, `--target-min: 44px` y contrastes WCAG anotados — todo ahí, y
las pantallas obedeciéndolo de forma desigual.

### La causa medida de "se ve apretado"

`var(--fs-xs)` (12px), cuyo propio comentario decía *"mínimo legal — solo metadatos"*, se
usaba **898 veces** (775 en JS + 123 en CSS) contra **403** de `--fs-sm` (14px). En
`testplan.js` la proporción era 4:1 (301 vs 75), en `inventory.js` 199 vs 89, en
`panel.js` 107 vs 31. **El tamaño de cuerpo de facto de la plataforma era el que el
sistema declaraba como piso legal para metadatos.**

- **`--fs-2xs: 12px` es ahora el piso ABSOLUTO** y documentado — metadato verdadero.
  `--fs-xs` sube a 13px y `--fs-sm` a 15px en el modo cómodo.
- **`--lh-base` 1.5 → 1.6.** Es la palanca más barata del retuneo: `line-height` **se
  hereda**, así que los ~900 sitios que fijan `font-size` en línea (y no `line-height`)
  ganaron altura de caja sin tocar ni uno.
- La escala de espaciado **se detenía en 32px**, así que no existía vocabulario para
  "aire" y toda separación generosa terminaba como px crudo fuera de rejilla. Se agregaron
  `--space-3xl` (56px) y `--space-4xl` (72px), más `--space-2xs` (2px) como el único
  off-grid legítimo (hairlines y chips).

### Densidad elegible — `data-density` sobre `<html>`

Tres modos (`compacto` | `comodo` | `amplio`), mismo patrón que `data-theme`. Selector en
**Datos → Sistema**, donde el efecto se ve en la propia pantalla al instante.

- **REGLA QUE NO SE ROMPE: un modo de densidad SOLO redeclara tokens, nunca reglas.** Nada
  de `calc()` ni multiplicadores — cada valor es un peldaño real de la rejilla de 4px,
  escrito a mano y verificable. Si una pantalla necesita una regla propia para caber en
  compacto, el problema es la pantalla, no la densidad.
- `compacto` devuelve la escala de v21.1 en tipografía e interlineado y el espaciado a sus
  mismos peldaños, pero **no es píxel-idéntico**: el codemod redondeó a la rejilla, así que
  un `gap` de 6px quedó en 8px también en compacto. Es la vía de escape, no una
  reproducción exacta.
- Se aplica **al parsear `app.js`**, no en `DOMContentLoaded`: esperar al bootstrap dejaba
  un parpadeo visible de cómodo a compacto en el arranque de quien eligió compacto.

### `uiPref` es LA definición de las preferencias de interfaz

Una sola clave `kia_ui_prefs` (`{density, onlyMine, searchScope, cards}`) en vez de una por
preferencia. Reaplica defaults en **cada lectura** (patrón de `tpPlannerCfg`, v18.0): una
clave corrupta o un pull de código viejo no deben dejar un campo en `undefined`. **No se
sincroniza a propósito** — mismo criterio que `copState.ovHidden` (v20.5): que un técnico
prefiera vista compacta no debe cambiarle la pantalla a otro.

### `styles.css` era peor infractor que el JS

617 declaraciones de `padding`/`gap`/`margin`/`border-radius` en px crudo contra solo ~141
usos de la escala. Mientras eso siguiera así, **cualquier palanca global de densidad no
tocaba nada**. Codemod con allowlist de propiedades y lookahead por delimitador literal:

| | antes | después |
|---|---|---|
| `var(--space-*)` | 141 | **811** |
| `var(--radius-*)` | 101 | **236** |
| px crudos en esas 4 propiedades | 617 | **71** |

- **La barra de navegación quedó EXCLUIDA a propósito** (`.platform-bar`, `.platform-tab`,
  `.topbar`, `.tbm-*`, `.bottom-nav`). Mide ~1900px expandida: engordar su `padding: 14px
  28px` habría traído de vuelta el envolvimiento a segunda fila que v17.9 corrigió. El
  chrome de navegación **no escala con la densidad del contenido**. Verificado: sigue en
  50px de alto en cómodo y compacto.
- Excluidos también `@keyframes` (un `padding` tokenizado deja de interpolar suave),
  `@media print`, y los valores negativos (solapamientos intencionales como `-22px`).

### Dos variables que se usaban sin existir

`.card` y `.tab-panel` (`styles.css:488-493`) llamaban `var(--radius)` y `var(--shadow)`,
**nunca declaradas** → valor inválido → esquinas cuadradas y sin sombra desde hacía
meses, con `padding: 16px` fijo que ignoraba cualquier densidad. Se declaran como alias de
la escala real (`--radius-lg` / `--shadow-md`) en vez de borrar los usos.

### Nota de deuda

`--target-min` (44px) y `--target-abs` (24px) están declarados y se usan **cero veces**;
hay 21 `44px` escritos a mano. Los objetivos táctiles siguen desconectados del sistema —
es la etapa siguiente, junto con el saneo de `.dash-*`, donde `.dash-row-check` mide
**17×17px** contra el mínimo WCAG 2.2 de 24px.

---

## v21.1 — Números confiables y la gasolina en la nube (2026-08-30)

Fases 3 y 4 del overhaul de captura. La 1 y la 2 arreglaron **cómo se captura**; éstas
arreglan **qué tan confiable es lo capturado** y **a dónde llega**.

### El nivel de un cilindro era relativo a su primera lectura

`invGasLevel` dividía entre `readings[0]`, así que el % dependía de en qué estado se tomó
la PRIMERA lectura del cilindro, no de qué tan lleno está. Un cilindro cuya primera lectura
se tomó a 400 psi, luego recargado a 2000 y hoy en 250, se reportaba al **63% (verde)**
cuando en realidad está al **13%**.

- **`invGasLevel` ahora es ABSOLUTO**, contra la presión nominal: `initialPsi` si está
  declarada, y si no el **máximo histórico** (el cilindro estuvo al menos así de lleno).
- **Campo nuevo y opcional "Presión nominal (psi)"** en el alta del cilindro. Sin él todo
  sigue funcionando con el máximo histórico — no hay migración que correr.
- **`invGasLevel` es LA definición del nivel y `invGasIsLow` la de "¿está bajo?"**. Había
  **cinco criterios distintos** para la misma pregunta: 15/30% aquí, 25/50% en el mapa,
  <20% en el dashboard, <10% en las alertas proactivas, <15% en HOY, y 200/500 psi
  **absolutos** en el Panel y en las alertas globales — un cilindro podía verse verde en el
  mapa y crítico en las alertas al mismo tiempo. Ahora todos consumen la misma definición.

### Otros números que mentían

- **Las alertas de gas del Panel decían literalmente "Gas undefined en nivel CRITICO"**:
  el mensaje usaba `g.name`, campo que un cilindro no tiene.
- **Las columnas del reporte estaban congeladas en la semilla.** `weeklyPsi`/`dailyPsi`/
  `reposDays` nunca se recalculaban, así que todo cilindro dado de alta en la app mostraba
  0.0 mientras el modelo de consumo sí tenía los números buenos. **`invGasBurnRate(g)` es LA
  definición del ritmo de un cilindro**, calculada de sus lecturas humanas y descartando los
  tramos de recarga.
- **La auto-deducción de gas por prueba no se auditaba** (su gemela de combustible sí): era
  el único movimiento de existencias invisible en el historial de cambios.

### ⛽ La gasolina entra a la nube

**`fuelTanks` no aparecía ni una vez en `firebase-sync.js`.** El nivel de combustible nunca
viajaba entre dispositivos: cada equipo llevaba el suyo, y en la ruta de seed el local se
reemplazaba entero. En un laboratorio que trabaja en espacio compartido eso es dato
incorrecto, no una carencia de comodidad.

- **Los tanques entran al análisis y al merge**, empatados por id, y el score local **ya
  cuenta sus lecturas**: un dispositivo cuyo único dato nuevo era gasolina puntuaba como
  vacío y el seed lo reemplazaba entero.
- **El seed conserva los subcampos locales** que un remoto de código viejo no trae
  (`fuelTanks`, `assets`, `maintActivities`, `maintLog`…), igual que ya hacía Test Plan.
- **`_fbMergeReadings` une las series sin perder ninguna lectura.** El merge de un cilindro
  en conflicto hacía `invState.gases[idx] = c.remote`, **tirando a la basura las lecturas
  capturadas en este dispositivo**. Ahora las series se unen: una fecha aparece una sola vez,
  gana la humana sobre la automática y, entre dos humanas, la local.
- **La regulación del tanque es un selector**, no texto libre: es la llave con la que se
  decide de qué tanque descontar la gasolina de una prueba, y un espacio de más rompía el
  descuento en silencio.
- **Editar el nivel en el formulario deja lectura**: antes escribía `currentLevel` a secas y
  el nivel podía divergir de la serie sin que el modelo se enterara.
- **Borrar un tanque tiene deshacer y auditoría** — era la única acción destructiva del
  módulo sin ninguno de los dos.

## v21.0 — La captura de gases y gasolina, de cuatro caminos a uno (2026-08-30)

> *"Capturar es tardado."*

El módulo tenía **cuatro caminos de captura de gas** (captura diaria, escaneo, mapa, ronda) y
**dos de combustible**, y ninguno compartía nada: cada uno reimplementaba validar →
deduplicar → guardar → auditar, y discrepaban en los cuatro pasos. Tres políticas de
deduplicación distintas, dos acciones de auditoría, y **solo uno de los cuatro reentrenaba
el modelo de consumo** — así que capturar por el camino rápido dejaba la predicción
desactualizada hasta la siguiente captura diaria.

### El motor único

**`invAddReading(gasId, psi, opts)` y `invAddFuelReading(tankId, level, opts)` son LA
definición de registrar una lectura.** Validan, deduplican por fecha, atribuyen operador,
guardan, auditan, reentrenan el modelo y publican a la nube. Los seis caminos pasan por
ellas; nadie vuelve a empujar a `readings[]` directo.

- **Un cilindro tiene A LO MÁS una lectura por día.** La captura diaria duplicaba el día si
  guardabas dos veces, creando un par con caída 0 que el modelo leía como consumo real.
- **Cada lectura trae autor** (`by`). Antes ninguna lo tenía, y la ronda no auditaba nada.
- **La medición humana manda sobre la estimación**: al capturar un día que ya tenía
  auto-deducciones por prueba, esas estimaciones se retiran.
- **Banda de cordura que avisa sin bloquear** (misma semántica que `GAS_PLAUSIBLE_BOUNDS` en
  la liberación): un dedazo de más SUBE la lectura y uno de menos la derrumba — las dos
  direcciones se marcan en ámbar, con el motivo escrito, y **se guardan igual**: el técnico
  decide y el aviso queda en la auditoría. Es lo que evita que `12660` por `1266` reaparezca
  días después como una falsa alarma de "posible FUGA".
- La presión nominal sale del **máximo histórico**, no de la primera lectura: un cilindro
  estrenado a media carga hacía ver imposible toda recarga legítima.

### La ronda, que nunca había funcionado

Estaba construida desde R5-M5 y **jamás corrió**: filtraba `status === 'active'`, un estado
que la app no escribe (los reales son `Stock|In use|Empty|Spare`), así que el botón siempre
respondía "No hay cilindros activos". Y guardaba un esquema propio **sin campo `date`** que
habría reventado el modelo de consumo, el nivel, HOY y las gráficas en cuanto alguien la
hiciera arrancar. Las dos cosas están corregidas, y encima:

- **Orden físico por zona** (A01, A02, B01…): la pantalla sigue la caminata, no al revés.
- **Combustible en la misma pasada**, al final del recorrido.
- **Reanudar**: salir a media ronda conserva el avance y al volver ofrece retomarlo — el
  cuarto de gases puede no tener señal.
- **Saltar** lo que no se pudo leer, y las saltadas se declaran en el resumen final.
- Aviso en vivo mientras se teclea, y `= Igual` / Enter para avanzar sin levantar la vista.

### Capturar desde donde estés

- **Un toque desde HOY**: la app abre ahí, y "🔄 Hacer la ronda" arranca el recorrido directo.
  La retícula completa queda como acción secundaria.
- **Modo libreta**: la retícula ahora tiene **fecha de lote editable** — quien pasa lo anotado
  en papel casi siempre lo hace al día siguiente, y antes no había manera de retrofechar.
- **⛽ Combustible sale del menú `⋯ Más`** a la barra principal: es parte de la misma tarea.
- El contador de HOY busca la lectura del día **en toda la serie**, no solo en la última:
  con captura retrofechada se quedaba corto.

### Lo visual

Toda la superficie de captura seguía en el **tema oscuro eliminado en v15.5** (`#0f172a`,
`#1e293b`): popups negros dentro de una app clara. Migrada a los tokens y a las utilidades
`u-*`, con campos de 44px y `inputmode` correcto en cada uno.

### Otros arreglos

- `fbPostGasReading` recibía **la fecha donde espera el PSI** en los tres llamadores, así que
  el feed compartido decía "CH4-20: 2026-08-30 PSI".
- Capturar combustible desde su pestaña **no reentrenaba el modelo**; ahora sí.
- El nivel autoritativo del tanque y su serie de lecturas ya no pueden divergir.

## v20.10 — Una semana, un plan: el Gantt dejaba de contar doble (2026-08-28)

El Gantt reportaba "+7 programado(s)" con 2 en la columna. Dos causas encimadas, ambas por
lo mismo: **cada "Generar" crea un plan NUEVO**, así que una semana acumula el aceptado más
todas las propuestas que se generaron antes.

- **`tpFamilyWeeklyProgress` devolvía una fila por PLAN, no por SEMANA.** Seis planes de la
  misma semana daban seis filas con la misma fecha: la columna mostraba solo la última
  (`byWeek[weekDate]` se sobrescribe) pero el total las sumaba todas. Ahora agrupa por
  semana y usa el **plan vigente**: el aceptado si lo hay, y si no la propuesta más
  reciente, marcada como tal. Los borradores anteriores se descartan.
- **Una semana cuyo plan sigue siendo propuesta se marca** (rayado sutil + leyenda): no es
  compromiso todavía, y leerla igual que una semana aceptada era parte de la confusión.
- **Ahora se pueden borrar las propuestas.** `tpDeleteWeeklyPlan` existía desde v20 pero
  **no estaba expuesta en ninguna pantalla**: no había forma de limpiar los planes viejos
  desde la app. Se agregó 🗑 en cada propuesta de Plan → 🗂 Semanas generadas (los planes
  aceptados no lo llevan — hay que desaceptarlos primero, como ya validaba la función), más
  un aviso que dice cuántas semanas tienen más de un plan.

## v20.9 — El REQ es de la familia, por lotes de producción (2026-08-28)

El REQ de una familia se calculaba **sumando el REQ de cada configuración**, así que dos
familias con el mismo volumen pedían números distintos según cuántas variantes tuvieran
(una con 5 variantes pedía 5, otra con 2 pedía 2). La norma no muestrea variantes: muestrea
**la familia**.

- **`tpFamilyRequired(vol)` es LA definición del REQ de una familia**: 3 ensayos por cada
  lote de 5 000 unidades producidas, y el siguiente lote de 3 **no entra hasta SUPERAR
  7 501**. El escalón no es `ceil(vol/5000)` — con 7 500 eso ya pediría 6 —, así que el
  corte se corre media caja: `≤7 500 → 3 · 7 501–12 500 → 6 · 12 501–17 500 → 9`. Sin
  volumen no exige nada, igual que antes.
- Con los volúmenes actuales **ninguna familia supera 7 501, así que todas quedan en 3** —
  el número que pidió el laboratorio, pero calculado, no escrito a mano: el día que una
  familia pase de 7 501 sube sola a 6 sin tocar código.
- El volumen que cuenta excluye las configuraciones **pausadas** (`f.activeVol`), misma
  regla que ya aplicaba al REQ por configuración.
- **`tpCalcRequired` (por configuración) NO cambia**: sigue alimentando al planificador
  semanal, que decide QUÉ variante correr. La suma por variante se conserva como
  `f.configRequiredSum` para no perder el dato. Son dos preguntas distintas: cuántos
  ensayos exige la norma (familia) y qué variante conviene correr (configuración).
- `f.coverage` se acota a 1: con el REQ de familia es normal correr más ensayos de los
  exigidos, y una cobertura de 150% no significa nada.

**No cambia** el % de cobertura del topbar (`tpCoverageSummary`), que mide otra cosa:
configuraciones vigentes con su REQ por configuración cumplido.

## v20.8 — La carrocería es familia, y el candado de vinculación (2026-08-28)

### La carrocería entró a la identidad de la familia

v20.7 se quedó corto: separar `5DR/WGN` por coma era cosmético. **Una 5DR y una WGN no se
prueban juntas — son familias distintas, con su propio contador, su propia tarjeta y su
propio veredicto.** `tpFamilyKeyForCfg` pasa de 7 a 8 segmentos (entra `body`), y con eso
se separan solas en TODOS los consumidores: Plan → Familias, el Panorama del CoP, el Gantt,
las cuotas y la cobertura.

- **Nada se pierde al migrar.** `_tpMigrateFamilyKeysBody()` remapea lo guardado con clave
  vieja (overrides de familia y horas de soak) duplicándolo a cada carrocería que esa
  familia agrupaba — el ajuste era del grupo, así que aplica a cada mitad. Es idempotente y
  corre también tras cada pull de sync, porque un dispositivo sin actualizar puede
  reintroducir claves viejas.
- **Los juicios CoP guardados NO se reescriben** — son evidencia congelada. Se EMPATAN por
  prefijo (`_copJudgmentMatchesFamily`): el juicio de la familia combinada de entonces
  cubría ambas carrocerías, así que aparece en la historia de las dos.
- Las mesas de trabajo del CoP solo se adoptan a la clave nueva si la familia tenía UNA
  sola carrocería; con varias se quedan con su clave vieja, inofensivas — los VINes
  capturados son de una carrocería concreta y repartirlos a ciegas sería inventar.
- **El nombre de la familia ahora incluye tren motriz y carrocería** (`copFamilies` y
  `copSpcFamilies`): dos familias que solo diferían en eso se veían idénticas en pantalla.

### 🔒 Un vehículo acredita UNA prueba

El mismo VIN aparecía como "liberado" en dos semanas distintas habiendo corrido una sola
prueba. Tres agujeros, los tres cerrados:

1. **`tpLinkVehicleToItem` solo miraba la semana abierta.** El candado ahora es global
   (`_tpVehicleLinksElsewhere`): si el vehículo ya está vinculado en cualquier semana, se
   rechaza diciendo en cuál y qué hacer. Dos pruebas que de verdad lo justifican siguen
   siendo posibles — hay que desvincular la anterior primero: el candado impide el
   descuido, no el caso legítimo.
2. **`tpWeekBoardRows` prestaba un liberado a filas pendientes.** Un archivado es una
   prueba que YA ocurrió; si esta fila fuera esa prueba, estaría marcada. Ahora solo
   respalda filas ya completadas.
3. Los vínculos explícitos se reservan ANTES de resolver ninguna fila, y de todas las
   semanas — antes una fila auto-resuelta podía ganarle el vehículo a una vinculada a mano.

### El Gantt, más legible

Carrocería y tren motriz salen como **chips de color propios** (no pegados al nombre):
son dos ejes distintos del laboratorio, no dos etiquetas más. Además: columna de familia
congelada al hacer scroll horizontal, encabezado pegajoso, zebra y resaltado de fila,
la semana en curso marcada en toda su columna, y una barra de avance por familia.

## v20.7 — Carrocerías separadas, no combinadas (2026-08-28)

Las carrocerías de una familia (`r.bodiesArr`, agregado en v20.6) se unían con "/"
(`5DR/WGN`), que se leía como una sola carrocería compuesta en vez de dos carrocerías
DISTINTAS que la familia agrupa. Se cambió a coma (`5DR, WGN`) en la tarjeta del Panorama y
en el Gantt de Progreso semanal.

## v20.6 — Ajustes al Gantt de Panorama (2026-08-28)

Retroalimentación tras el primer uso de v20.5:

- **Carrocería (body type)** ahora se muestra bajo el nombre de la familia, tanto en la
  tarjeta del Panorama como en cada fila del Gantt (`r.bodiesArr`, tomado de `tpBuildFamilies()`
  vía `copPortfolioRows()` — no era nuevo cálculo, solo faltaba propagarlo). Una familia puede
  agrupar más de una carrocería (es una de las cosas que varían dentro de la familia, no lo que
  la define), así que se listan todas separadas por "/".
- Se cambió el emoji del botón de ocultar (de 🙈 a ➖) — mismo comportamiento, solo el ícono.

## v20.5 — Panorama: ocultar familias y Gantt de progreso semanal (2026-08-28)

Dos pedidos del laboratorio para preparar la pantalla del CoP antes de proyectarla en una
junta de gerencia:

- **🙈 Ocultar familia** en cada tarjeta del Panorama — declutter de la LECTURA, no del
  tracking: la familia oculta se sigue contando en los KPIs de arriba, en alertas y en SPC;
  solo desaparece de la retícula y del Gantt de esta pantalla. Estado por dispositivo a
  propósito (mismo criterio que `view`/`region`/`ovFilter` — no se sincroniza entre equipos),
  con una franja plegable "N familia(s) oculta(s)" para restaurarlas una por una o todas
  juntas.
- **📅 Progreso semanal (Gantt)**: nueva tarjeta en Panorama, arriba de la retícula, que
  cruza Plan → Mi semana con las familias que se están mostrando (después de ocultar las que
  no interesan). Una fila por familia, una columna por semana con actividad; cada celda
  muestra cuántos vehículos se verificaron, se declararon o siguen programados sin correr esa
  semana, y la columna final compara el total contra la cuota vigente de la familia. Responde
  justo la pregunta que se hacía a mano: "si a esta familia le faltan 3, ¿cuándo se van a
  completar según lo que ya está en el plan?" — sin guardar nada nuevo, se deriva del plan en
  cada render.

## v20.4 — Catálogo de configuraciones actualizado a producción (2026-08-27)

`CSV_CONFIGURATIONS` (`js/app.js`) se reemplazó con el CSV de producción más reciente: pasa de
**173 a 248 configuraciones** — se dan de baja 10 descontinuadas y se agregan 85, incluida una
familia nueva, **CL4MH** (11 configuraciones). El reemplazo se hizo en el catálogo embebido, no
vía el importador local (`kia_config_csv_raw`), porque ese importador guarda el CSV en
`localStorage` de un solo dispositivo y **nunca se sincroniza por Firebase** — un catálogo
importado así se ve en el equipo donde se subió y en ningún otro. Horneado en el código, en
cambio, se despliega igual a todos los dispositivos.

## v20.3 — Modal sin scroll y gráficas SPC en blanco (2026-08-27)

Dos bugs reportados por el laboratorio desde un dispositivo real:

- **El modal genérico (`showModal`) no se podía hacer scroll.** `.custom-modal-box` tenía
  `max-height: 80vh` pero ningún `overflow`, así que el contenido más alto que el modal se
  recortaba en silencio sin barra de scroll — se notó en **Mi semana → 🔄 Sustituir** con más de
  unas pocas candidatas, pero afectaba a **cualquier** `showModal({body:…})` largo. Ahora
  `.custom-modal-box` es `flex column` con el título y los botones fijos y
  `.custom-modal-message` como la única región que crece y hace scroll.
- **Las cartas I-MR/MR de CoP → Control SPC salían en blanco.** `copSpcRenderCharts()` se
  llamaba síncrono justo después de `container.innerHTML = …`, en el mismo tick en que la
  pestaña de CoP pasa de oculta a visible — Chart.js mide el canvas antes de que el navegador
  termine el reflow y lo crea a 0×0. `pnProjSCurveRender` (Proyectos → Curva S) ya resolvía este
  mismo problema con un `setTimeout(fn, 30)`; `copRender()` ahora usa el mismo patrón.

## v20.2 — CO₂ en el CoP: verificación estadística de familia (2026-08-27)

> *"Verifica que la de los gases esté correcta, según yo, si está bien, y ponme la del CO2 ...
> como factor A menos varianza es mayor que el promedio normalizado de CO2 ... se acepta la
> familia."*

Hasta v17.14 el CoP comparaba el CO₂ de cada vehículo contra su target declarado (ICMS) y
promediaba las desviaciones contra un **% de tolerancia configurable** — un criterio propio de
la app, no de la norma. El usuario mandó el Excel de trabajo de un laboratorio hermano
(Eslovaquia) con el extracto oficial adjunto, y con él se reemplazó por el método real.

### Dos pruebas, no una — el Excel de referencia las corre en paralelo

El extracto oficial trae DOS fórmulas legítimas, y el Excel las cruza como verificación mutua:

| | Cita | Fórmula |
|---|---|---|
| **Principal** | Reg. (UE) 2017/1151, Anexo XXI Apéndice I §4 (caso CO₂/EC, A=1,01, L=1) | Pasa si `X̄ < A − VAR`; falla si `X̄ > A − ((n−3)/13)·VAR` |
| **Confirmación** | UN R154 (WLTP GTR) §3.3.1, Tabla A2/3 | Pasa si `X̄ ≤ A − (tP1+tP2)·s`; falla si `X̄ > A + (tF1−tF2)·s`, con tP1/tP2/tF1/tF2 por tamaño de muestra (n=3..16) |

La frase de conclusión ("A menos varianza") describe literalmente la fórmula **principal** — es
la que manda en el veredicto de arriba; la de R154 aparece como confirmación, y si las dos
**no coinciden** la pantalla lo dice en rojo en vez de escoger una en silencio. Las dos fórmulas
colapsan su banda exactamente en n=16 (verificado: a n=16, `(16−3)/13=1` y `tP1=tP2=0`), así que
comparten el mismo tope de muestra por diseño.

**Verificado byte-exacto contra los valores cacheados del propio Excel** (media, varianza,
límites y decisión PASS, con y sin FCF/Evolution Factor aplicados) — no es una aproximación,
reproduce sus números dígito por dígito.

### FCF y Evolution Factor — el ajuste "en settings" que pidió el usuario

`x_i = (CO2_medido_i × Evolution Factor × FCF) / CO2_declarado_i`. Los dos factores son de la
**familia** (no del vehículo), tal como los trae el reporte de interpolación WLTP, y se editan
directo en **CoP → Validador**, dentro de la mesa de trabajo de cada familia — ahí mismo donde
se ve el efecto: cambiar uno recalcula el veredicto al instante, sin recargar. Sin ajustar valen
1 (sin corrección).

### Se integra con lo que ya existía, sin romperlo

- **Agregar/quitar un vehículo recalcula solo** — la tarjeta de CO₂ lee `copState.vehicles`
  (la misma mesa de trabajo de los gases) en cada render; no hizo falta cablear nada nuevo.
- **El juicio guardado congela el CO₂** (las dos pruebas, con el FCF/Evolution Factor de
  entonces) — mismo principio que ya aplicaba a los gases: un registro tiene que poder leerse
  dentro de años sin que un ajuste posterior le cambie el resultado.
- **El expediente en PDF** trae la misma verificación, congelada si hay un juicio guardado
  (reproducible) o en vivo si no (marcado PRELIMINAR, igual que el resto del documento).
- **`homoCo2Deviation` (desviación % por vehículo) se conserva** como columna informativa en la
  tabla — sigue siendo útil para ver de un vistazo qué vehículo se aleja más, aunque ya no decide
  el veredicto de familia.

### Se retiró

El % de tolerancia de CO₂ (`homoState.co2TolerancePct`, `homoCo2Assess`, la tarjeta "Tolerancia
de CO₂" en Homologación → Settings) quedó superado por la prueba estadística real y se dio de
baja — incluida su clave del merge de Firebase, para que un pull viejo no la reviva.

## v20.1 — Mi semana: repetir, agregar y vincular (2026-08-27)

Ajustes pedidos tras usar v20.0 en el laboratorio.

### Dos vehículos idénticos en la misma semana — estaba bloqueado en CUATRO sitios

> *"No me permite generar más de un vehículo en la misma configuración por semana… quiero
> probar dos vehículos idénticos de la misma configuración durante la misma semana y no me
> está dejando."*

| # | Dónde | Qué hacía |
|---|---|---|
| 1 | `tpSelectWeeklyItems` | Set `used` por `desc` — el generador nunca proponía dos. |
| 2 | `tpAddManualPick` | `_tpWeeklyManualPicks` filtrado con `.includes()` — fijar la misma dos veces era imposible. |
| 3 | `tpAddToWeek` | El desplegable escondía lo que ya estaba en la semana. |
| 4 | `tpWeekBoardRows` | Aunque se colaran dos, **las dos apuntaban al MISMO vehículo**. |

**Decisión:** el generador **automático** sigue sin repetir por su cuenta (repetir gasta
capacidad que el déficit necesita, y nadie se lo pidió), pero **lo que se pide a mano sí se
repite** — repetir es una intención explícita, no un accidente.

- `tpAddItemToWeekDay(weekIdx, desc, day, opts)` — LA definición de "agregar una prueba al
  plan" desde el tablero. No filtra duplicados a propósito.
- `tpDuplicateItem` (menú ⋯ → **⧉ Otra unidad igual**) busca el siguiente día legal con
  lugar; si todos están llenos, marca sobrecupo; si no hay ninguno, la declara sin día.
- `tpWeekBoardRows` **reparte**: `_usados` garantiza que cada vehículo acredite a lo sumo
  una fila. Las filas repetidas se numeran **"1 de 2" / "2 de 2"**.
- `row.vehicleAny` expone el vehículo resuelto aunque esté archivado. `row.vehicle` sigue
  significando "vivo, en curso" (de eso dependen el semáforo y la ETA), pero con dos
  pruebas idénticas la segunda suele quedar cubierta por uno ya liberado y la tarjeta se
  veía vacía como si nadie la hubiera corrido.

### Agregar desde Mi semana

Un **＋** por columna y las columnas vacías clicables. El selector reusa los `<optgroup>`
por familia y el buscador de Armar semana (`tpFilterPickOptions` ahora acepta el id del
`<select>`). Ofrece **todo**, incluido lo que ya está en la semana, que es justo lo que
faltaba.

### Vincular con una prueba

> *"Que apareciera un botoncito que diga vincular con prueba y vengan las pruebas liberadas
> en el transcurso de la semana, el VIN y la configuración, y me permita seleccionar
> manualmente en caso de que no se haga automáticamente."*

`tpAutoFeedFromRelease` solo acredita cuando el `configCode` coincide EXACTO y el vehículo
se dio de alta desde el plan. En la práctica eso falla seguido. Sin esta puerta la única
salida era la palomita a mano, que deja la prueba "declarada" **aunque sí exista el vehículo
y su evidencia**.

- `tpLinkableVehiclesFor(item, opts)` — LA definición de qué se puede vincular. Ordena por
  cercanía (configuración exacta → misma familia → resto) y, dentro de cada nivel, lo
  liberado antes que lo que sigue en curso. No se limita a lo liberado: un vehículo en curso
  también se vincula, que es lo que hace falta cuando se registró por fuera del plan.
- `tpLinkVehicleToItem` acredita la fila con su VIN. **Vincular es lo contrario de
  declarar**: si la fila venía declarada a mano, se asciende y su registro placeholder se
  retira. Si la configuración del vehículo NO es la planeada, se registra como
  **sustitución** con sus diferencias — no como si se hubiera corrido lo planeado.
- Un vehículo no puede acreditar dos filas, y deja de ofrecerse en las demás.
- `tpUnlinkVehicleFromItem` devuelve la fila a pendiente; **la evidencia en Probados se
  conserva**.

### Sustituir: tres alcances

> *"Intentaba expandir ese scope de que sustituyera por cualquier Europe de la misma
> regulación o algo así, de que no es exactamente ese, sino otro."*

`TP_SUBST_SCOPES` — 🎯 misma familia (equivalente) · 📋 misma región y norma · 🌍 misma
región. Salir de la familia **no puede pasar en silencio**: fuera del primer nivel las
diferencias se listan sobre TODOS los campos (no solo los flexibles — lo que cambia puede
ser el motor), las candidatas que rompen el núcleo salen marcadas **⚠️** y ordenadas al
final, y el nivel usado queda **grabado** en `substitution.scope` porque dentro de un mes
nadie se acuerda de cuál fue cuál si no está escrito.

### Menos ruido

El chip **"↪ movida desde el martes" ya no se pinta en la tarjeta**. Que el plan se reacomode
es normal, no una excepción que haya que señalar todos los días. El registro no se pierde:
sigue en `moves[]` (append-only), en la auditoría, en el menú ⋯ y en el título del asa; el
borde punteado lo insinúa sin gritarlo.

## v20.0 — Planificador semanal: overhaul (2026-08-27)

> *"Es una lata, es un coco, difícil de usar, no está bien distribuido, **el plan sale hasta el
> mero fondo**… tuve que eliminar un plan, pero **como ya había aprobado esta semana se me
> dificulta saber cuáles pruebas ya había hecho**… **me da los días de preacondicionamiento
> estándar y luego no coinciden**, entonces me dice que hoy me tocan probar otros vehículos que
> posiblemente ya hayan tocado."*

Las tres quejas tenían causa raíz concreta, y se midieron antes de tocar nada.

### Diagnóstico

| Queja | Causa medida |
|---|---|
| "Sale hasta el mero fondo" | `tpRenderWeekly` era **un solo `innerHTML` de 223 líneas** haciendo cuatro trabajos; 2062 px de alto y el plan era el **último** bloque. `.tp-planner-side` era sticky **sin z-index** y quedaba **debajo** de `.tp-header`. |
| "Borré el plan y perdí qué se probó" | **No existía desaceptar** (`plan.accepted = true` era la única asignación del repo), borrar era un `onclick` inline con `splice()` sin deshacer ni auditoría, y **`tpToggleWeeklyItem` nunca escribía en `testedList`**. |
| "Los días estándar no coinciden" | `tpBuildTestSlots` codificaba pares de días **consecutivos** asumiendo 12 h de reposo. **El default real de la app es 24 h** y ofrece 36 h. Y `dashCollectActivities` tomaba el último plan aceptado **sin mirar su fecha**. |

> **Lo que NO se perdió:** `testedList` nunca se tocó al borrar un plan. Todo lo liberado desde
> COP15 siguió contando: la cobertura y el déficit no se movieron ni un punto. Lo que se perdía
> eran las palomitas puestas a mano y el enlace visual de la semana.

### La columna vertebral (patrón CoP v19)

Lo que hizo funcionar al CoP no fue el CSS: fue que `copPortfolioRows()` pasó a ser **LA
definición** del estado y `copFamilyRisk()` **LA definición pura** del semáforo. El planificador
no tenía eso — cada pantalla (HOY, Panel, Consumibles) rebuscaba en `tpState.weeklyPlans` con su
propio criterio.

- **`tpWeekBoardRows(opts)`** — LA definición del estado de la semana. Une plan + soak resuelto +
  vehículos de COP15 + `testedList` + riesgo. Memoizada obligatoriamente.
- **`tpWeekItemRisk(row, ctx)`** — LA definición del semáforo de UNA prueba, **PURA**. Sin día
  asignado nunca es verde, y la UI dice que es aviso interno, no juicio.
- `tpConfigShortName` / `tpConfigVariantTag` parten el `desc` de 58-84 caracteres donde importa:
  identidad de familia vs. lo que una sustitución puede cambiar.

### Mi semana (pestaña nueva, la de arranque)

Una columna por día laborable. La tarjeta vive **una sola vez**, en su columna de PRUEBA:
duplicarla en la de preacondicionamiento vuelve ambiguo el arrastre. El preacon se ve en el
medidor del encabezado y en la tira de 7 días de la tarjeta (P · reposo · T), que hace evidente
por qué un soak de 36 h ocupa más.

**Mover de día** (`tpMoveItemToDay`) no existía: el único vocabulario del sistema era `completed`
sí/no. Deriva hacia atrás el preacondicionamiento legal y, si no hay ninguno, **rechaza con el
motivo escrito** ("96 h de reposo no caben antes del Lunes. Con este soak los días posibles son:
Viernes"). Sobrecupo: se consiente y queda **marcado**. `plannedTestDay` es una sombra que se
estampa una vez; "movida" se **deriva** comparando.

**Sustituir** (`tpSubstituteCandidatesFor` / `tpSwapItemConfig`): la dirección que faltaba. Cero
matemática nueva — reusa las mismas listas `_tpCoreFields`/`_tpFlexFields` de la liberación.

### Ciclo de vida

- `tpPlanId` sustituye a `weekNum` (que era un **índice de array**: tras un splice el histórico
  dejaba de corresponder). `tpMigrateWeekHistoryIds` migra, **deduplica** el daño de los
  dobles-aceptar y conserva como `orphan` lo que ya no tiene plan.
- `tpAcceptWeeklyPlan` es **idempotente**; `tpSyncWeekHistoryFor` re-sincroniza la foto archivada
  (antes se congelaba en `completed:false` para siempre).
- **`tpUnacceptWeeklyPlan`** y **`tpDeleteWeeklyPlan`** con `undoPush` + `auditLog` + permiso.
  Borrar se **niega** sobre una semana aceptada: primero desacéptala.
- El merge de Firebase empataba `weeklyPlans` por `w.week`, campo que **ningún generador
  escribe**: todos los planes colapsaban en un bucket. Ahora usa `tpPlanId`.

### La palomita manual, durable y honesta

Deja un registro propio en `testedList` (`source:'plan-manual'`, `verified:false`) que **sobrevive
al borrado del plan** y nunca se disfraza de liberación real. `verified` es **opt-out** —su
ausencia significa verificada—, así que las ~500 filas existentes no necesitan migración. Una
liberación real **asciende** la declarada en vez de contarla dos veces. `tpCoverageSummary` gana
`totalVerified` / `totalDeclared` / `okVerified` / `pctVerified`, **aditivos**: `pct` y `deficit`
no cambian de significado, pero el número solo-verificadas va **al lado, siempre**.

### El modelo de días deja de suponer

`tpSoakHoursFor(cfg)` (familia → norma → laboratorio) y `tpSlotsForSoak(horas, workDays)`.
Desfase = `ceil(horas/24)`: 24 h → 1 día, **36 h → 2**. Ganancia gratis: el motor viejo exigía
días *consecutivos* y perdía cualquier par no contiguo. Lo que se derrama a la semana siguiente se
**declara** (`spillsNextWeek`), no se pierde. `tpBuildTestSlots` queda como shim de una línea, así
que Mes, Simulador y Recuperación heredan el modelo nuevo sin tocarse. **Criterio de aceptación
cumplido: con 24 h la salida es idéntica a la de v19.**

### Armar semana

- **Enfoque de un toque**: 🇪🇺 Europa · 🇺🇸 USA · Prioridad · Todo. `tpSetFocus` **sube
  `weights.region`** y redistribuye — con region en 0 (donde lo deja la migración de arranque) los
  10 sliders de región **no hacen nada**, así que un chip que solo tocara `regionPriority` habría
  sido decorativo. Cuando el peso está en 0, la pantalla **lo dice**.
- El muro de ~90 líneas del fondo se fue (ese trabajo lo hace Mi semana); la selección de
  configuraciones baja a la columna izquierda; días de asistencia se pliega. La propuesta en vivo
  arranca en **y=755** (era 1116) y **se queda pegada y visible** al bajar a las perillas.
- El `<select>` de 173 configuraciones planas se agrupa en **53 `<optgroup>`** por familia, con
  buscador que esconde los grupos vacíos.

### Un solo motor de arrastre

`gridDragInit(container, opts)` (app.js) generaliza el motor del mapa del cuarto de gases (v16.5)
con su alternativa de teclado (v17.8). `invInitZoneDrag` queda como envoltura. Dos bugs que solo
aparecen cuando origen y destino **anidan** (el asa vive dentro de la columna): el evento
burbujeaba y cancelaba el gesto recién iniciado, y `gridKbdCancel` quitaba la marca por nombre
fijo.

### Blindaje que salió de paso

- **`tpState` podía tumbar la plataforma entera**: `weights`, `rules` y `planData` no tenían guarda
  de existencia, y un pull de sync sin esos campos reventaba hasta `switchPlatform`.
  `_tpEnsureState()` los repara en cada arranque. Reproducido y corregido.
- El regex de VIN en Probados llevaba `\\s` dentro de un template literal → **nunca empataba** y la
  columna VIN salía siempre `—`. Justo la columna que se necesita para reconstruir una semana.
- En Recuperación, `effCap` ignoraba `slots` y **agendaba el doble** de lo que cabe.
- El cache de `tpGetAnalysis` no incluía `_lastSave`: quitar y agregar una prueba el mismo día
  dejaba la clave idéntica y servía datos viejos.

### Deuda anotada

`tpGenerateMonthly`, `tpRunSimulation` y `tpBuildRecoveryPlan` siguen siendo copias cercanas del
mismo lazo greedy y **no** conocen la cuota ni los filtros (v18.0 ya lo advertía). La migración de
estilos en línea del planificador es deliberadamente parcial: código nuevo con clases, lo viejo se
convierte oportunísticamente.

## v19.1 — Familias de interpolación del WVTA (2026-08-26)

Cierra el pendiente que v19.0 dejó anotado. La **familia de interpolación (IP)** es la agrupación
**oficial** del CoP en Europa: la declara el certificado de homologación (Whole Vehicle Type
Approval, Reg. UE 2018/858) en su punto **0.2.3.1**, por variante y versión.

### De dónde sale cada dato — la regla que no se debe romper

| Dato | Fuente |
|---|---|
| Identidad de la familia (código IP), miembros, TML/TMH, rango de CO₂ VL–VH | **WVTA** |
| Coeficientes f0/f1/f2 y CO₂ declarado **de cada vehículo** | **ICMS** |

El WVTA *sí* trae f0/f1/f2, pero **solo los de los vehículos extremos VL y VH** que acotan la
familia — no los del vehículo que se va a ensayar, que se obtienen interpolando entre ambos. Esa
interpolación es justamente lo que el ICMS entrega ya resuelto por MC code. Copiar los coeficientes
del certificado a un vehículo concreto sería usar los del extremo de la familia en vez de los
suyos. Por eso `homoState.ipFamilies` **no tiene campos f0/f1/f2**, y así está escrito en el propio
archivo, en la tarjeta de la pantalla y en `CLAUDE.md`.

### Lector del certificado

`homoIpParseWVTA(text)` es una función **pura** (sin DOM, testeable en Node) que interpreta el
texto pegado del PDF. Pedirle a alguien que teclee 5 familias × 5 campos por certificado es la
forma segura de que la función no se use.

Dos cosas que el PDF hace y que hubo que resolver con el documento real en la mano:

- **Parte los códigos entre renglones** cuando la columna es angosta
  (`IP-0401789-` / `3KP`) — `_homoWvtaJoinSplitCodes` los vuelve a pegar antes de interpretar.
- **No siempre etiqueta igual el encabezado de columnas**: en un mismo certificado aparece como
  `Interpolation family …` en una página y como `Version(s) IP-…` en la siguiente. Por eso se toma
  como encabezado cualquier renglón con códigos IP que no sea el `IP Family` del bloque 0.2.3.1.

**Verificado contra un certificado real** (`e4*2018/858*00261*00 Cor.01`, tipo CL4m / K4): las 5
familias salen con sus variantes, versiones, TML/TMH y CO₂ VL–VH idénticos a lo impreso.

### La variante sola no basta — y la app no adivina

En ese certificado **`B5P22` pertenece a dos familias distintas** según su versión
(`M61A11` → IP-0401788-3KP, `D71A11` → IP-0401787-3KP). `homoIpFamilyForVehicle()` es LA definición
de la resolución y va en este orden: sello explícito en el vehículo → variante + versión → los del
catálogo ICMS por MC code → variante sola **solo si no es ambigua** → `null`. Una variante repartida
entre familias devuelve `null` en vez de escoger una.

### Chequeo de rango: estructura del WVTA contra números del ICMS

`homoIpMassCheck` / `homoIpCo2Check` / `homoIpScanOutliers` marcan un vehículo cuya masa de ensayo
o CO₂ declarado (datos del **ICMS**) caen fuera del rango de su propia familia IP (rango del
**WVTA**). O el dato está mal capturado, o el vehículo no pertenece a esa familia: en los dos casos
es algo que corregir antes de que lo encuentre un auditor. Entra al Panorama como motivo de
**atención**, sin tocar el veredicto — es un problema de evidencia, no de emisiones.

### Integración con el CoP

- El Panorama muestra la familia IP en la tarjeta y los atípicos como motivo de riesgo.
- `copFamilyPDF()` cita la familia IP, sus masas TML/TMH y el número y fecha del certificado.
- **La clave de agrupación NO cambia**: sigue siendo `copVehicleFamilyKey`, que es la identidad de
  las series SPC y de todos los juicios ya guardados. La familia IP es informativa sobre la fila.
  Reemplazarla huerfanaría el histórico completo.

### Sync

`_mergedHomo` se arma desde cero en `fbPullApply`, así que una clave que no se liste ahí **se pierde
en cada pull**. `ipFamilies` se fusiona por código (gana `updatedAt`). `homoSyncReload` invalida el
índice de resolución y el cache del Panorama.

### Detalle de UI

La tarjeta seguía diciendo "aún no hay familias IP" con las familias ya guardadas: las pestañas del
Panel están cacheadas y `pnRender()` solo no repinta la pestaña actual. Se resuelve con
`tabCacheInvalidate('pn', 'pn-homolog')`, el mismo patrón de `_pnProjNav` (v16.8).

## v19.0 — CoP: de calculadora a tablero de conformidad (2026-08-26)

Pedido del laboratorio: el CoP es lo que muestra el seguimiento y lo que probablemente se
comparta en una auditoría, así que tenía que ser **muy visual y profesional**. Cuatro carencias
concretas, todas verificadas en el código antes de tocar nada.

### El módulo era una calculadora, no un sistema de registro

- **No había panorama.** Había que elegir UNA familia en un `<select>` para ver algo. Ninguna
  pantalla respondía "¿cómo va el CoP del laboratorio?".
- **No había seguimiento en el tiempo.** `copState.saved` era una lista plana pintada como
  renglones diminutos. Peor: `copAutoPopulateVins` **reasignaba `copState.vehicles` entero** al
  cambiar de familia, así que solo existía la mesa de trabajo de UNA familia y cambiar de familia
  borraba sin avisar lo capturado a mano en la anterior.
- **No había nada que entregar.** Cero exportaciones, y el Centro de Reportes tenía 17 renglones
  y **ninguno de CoP**.
- **No tenía identidad visual.** `grep -c "\.cop-" styles.css` = **0**: era 100% `style=""` en
  línea, contra `.tp-*` (40 clases), `.inv-*` (25), `.pn-*` (127), `.dash-*` (38).

### Los límites estaban mal para el 38% del catálogo

Al verificar el validador salió un bug real: `COP_PI_LIMITS`/`COP_CI_LIMITS` tienen los límites
Euro 6 **escritos a fuego** y nunca consultan `getRegulationProfile()`, aunque `_copRegCombinesTHC`
ya leía el perfil para otra cosa. De 173 configuraciones del catálogo:

| Norma | cfgs | Qué pasaba |
|---|---|---|
| EURO-5 / PRE-EURO 7 / EURO-6C | 97 | correcto **por casualidad** (mismos valores) |
| **EURO-2** | 28 | CO 2.2 real vs **1.0 aplicado**; THC+NOx 0.5 vs **THC 0.1** → falsos NO CONCORDANTE |
| **EURO-4** | 22 | NOx 0.08 real vs **0.06 aplicado** → falsos NO CONCORDANTE |
| **SULEV 30** | 15 | NOx 0.02 y NMHC 0.01 en **g/mi**, comparados contra límites en g/km → el sentido peligroso: **aprobar lo que falla** |
| EURO-3, BRAZIL L8 | 7 | sin perfil definido |

**Resuelto acotando el alcance** a lo que el laboratorio realmente certifica: `COP_SCOPE_DEFAULT`
= EURO-5 / EURO-6E / PRE-EURO 7 en EUROPE y MIDDLE EAST (45 de 173 configuraciones). Esas tres
normas comparten exactamente los valores ya codificados, así que **ningún veredicto cambia**.
`copInScope()` es LA definición del alcance y todo filtra por ahí; `copOutOfScopeSummary()`
**declara** lo que queda fuera y por qué — una configuración que desaparece sin explicación es
justo lo que un auditor pregunta. `copLimitsForFamily()` compara en cada render el límite aplicado
contra el perfil real y avisa si difieren, para que el agujero no vuelva si mañana entra una norma
nueva al alcance. Se agregó el perfil `EURO-6E` (mismos límites de Tipo 1 que 6C: Euro 6e cambió
los factores de conformidad de RDE, no el Tipo 1), y `loadRegulations()` ahora siembra los perfiles
nuevos en dispositivos que ya tenían `kia_regulations_v1` escrito — antes esa rama solo corría en
un dispositivo virgen.

**El SPC NO se acotó**: es control de proceso, no juicio de conformidad, y apagarle al Panel las
alarmas de las 31 configuraciones EURO-5 de MEXICO sería perder una red de seguridad que nadie
pidió quitar. `copSpcScanAlarms()` sigue barriendo todo y marca cada alarma con `inScope`.

### Panorama (vista nueva, y ahora la de arranque)

`copPortfolioRows()` es **LA definición** del estado CoP de todas las familias. No agrega
matemática: compone `copCalcStats`, `copSpcStats`/`copSpcFlags` y `tpBuildFamilies` (ya cacheada
por `_tpGetPlanHash`). **Memoizada** — `pnGetActiveAlerts` corre en cada render del Panel y sin
memo el Panel se arrastra. Une lo que el plan exige con lo que ya se probó, así que una familia
planeada y nunca ensayada aparece **en gris** en vez de desaparecer.

`copFamilyRisk()` es LA definición del semáforo, y es **pura** (recibe la fila, se prueba sin DOM).
Reglas de honestidad, deliberadas y comentadas en el código:

- Con `n < 3` el nivel es **`sin-datos`, nunca verde**: el muestreo secuencial no decide nada con
  esa muestra y pintar verde afirmaría algo que la estadística no sostiene.
- El texto dice **qué se observó**, no qué va a pasar. La pantalla lo etiqueta como aviso interno
  anticipado, no como veredicto regulatorio.
- **Margen delgado con veredicto PASS es ámbar, no rojo.** Pintar un PASS del mismo rojo que un NO
  CONCORDANTE confunde dos situaciones muy distintas y quema la credibilidad del tablero. Sube a
  rojo solo si además el Cpk dice que el proceso no puede sostener ese margen.
- `confidence` baja sola con n chico o con la familia sin ensayar hace mucho.

### Que se entienda a simple vista

El muestreo secuencial se presentaba como una tabla de `U`, `A(n)`, `B(n)` que nadie ajeno al
laboratorio puede leer. Ahora hay una **barra por gas** con las tres zonas y la marca de U: se ve
de qué lado cayó y cuánto le falta para decidir. La escala se verificó: monótona, acotada, las
fronteras A(n)/B(n) caen exactamente en el borde de su zona y un U extremo se clava en el extremo
sin reventar la escala. Se dibuja igual en pantalla (CSS) que en el PDF (vectorial).

El veredicto de familia pasa de tarjeta delgada a **banner protagonista**, y **82 clases `.cop-*`**
nuevas en `styles.css` (antes cero) dan al módulo el vocabulario que los demás ya tenían, incluido
un **modo presentación** con alcance a `body.cop-present` — sube la escala solo dentro del CoP,
nunca la global, que es la que usan los técnicos en el celular todos los días.

### Expediente y evidencia

`copFamilyHistory()` **deriva** la cronología (juicios + ensayos + alarmas) en vez de guardarla —
mismo principio que `pnProjectTimeline` y `v.timeline`. `copVerdictAt()` pinta la franja de 12
meses; un mes sin juicio va **en gris, nunca verde por omisión**.

Los juicios ahora **congelan** los límites, los A(n)/B(n), la estadística por contaminante, el
operador y la versión de la app: un registro que solo guarda "FAIL" deja de ser reproducible si
mañana cambia un perfil, y por tanto deja de ser evidencia. `_copTrimSaved` **compacta en vez de
borrar** (patrón `snapshotPurged` de v18.1) y nunca toca el juicio vigente de una familia.

`copFamilyPDF()` arma el expediente en 10 secciones, separando **procedimiento** (R154/R83) de
**norma de emisiones** — son dos cosas distintas que la pantalla confundía. Sin juicio guardado
sale marcado **PRELIMINAR**: el documento no puede sonar más seguro que la pantalla.

### Mesa de trabajo por familia

`copState.families` guarda la tabla por clave de familia. `copState.vehicles` **sigue siendo un
alias vivo** del array de la familia abierta, así que los ~20 sitios que leen o mutan filas no se
tocaron; los seis que reasignaban el array pasan por `_copSetVehicles()`.

**Regla para código nuevo: nunca `copState.vehicles = ...` directo, siempre `_copSetVehicles()`.**

`copSyncVinsFromTests` reemplaza a `copAutoPopulateVins`: fusiona en vez de reemplazar. Las filas
manuales no se tocan y **una celda con valor no se sobrescribe jamás** — si el laboratorio tiene
otro número se marca `staleAuto` y se avisa con un botón para traerlo. Reescribir en silencio un
valor sobre el que ya se emitió un juicio es exactamente el hallazgo que este módulo existe para
evitar.

`_fbMergeCopFamilies` fusiona por clave (gana `updatedAt`) y dentro de la ganadora agrega los VINes
que solo tenía la perdedora. En una frase: **dos técnicos que capturan familias distintas conservan
ambas; si capturan la misma, se queda la más reciente más los VINes que el otro había agregado.**
Renumera las filas siempre, porque la fusión es donde chocan datos de dos equipos y dos filas con
el mismo id harían que `copRemoveRow` borre las dos.

### Otras correcciones encontradas al probar

- **`fbPullApply` tomaba `copState` del remoto entero.** La vista, la familia abierta y la mesa de
  trabajo saltaban porque otro técnico tocó su pantalla. Esos campos son estado de UI por
  dispositivo y ahora gana el local.
- **`copSyncReload` repintaba encima de lo que estabas capturando** (rehace el `innerHTML`
  completo). Ahora difiere el repintado hasta que sueltes el campo.
- **Al abrir una familia sin mesa guardada**, `copState.vehicles` seguía apuntando al array de la
  familia anterior y la nueva **heredaba sus VINes**, incluidos los manuales.
- **El selector de familia leía solo `tpState.planData`**, así que una familia con ensayos pero sin
  plan importado salía como "Familia (0)" aun estando abierta y con datos en pantalla.
- **`HELP_TABS` traía entradas del CoP desde v16.0 pero nadie llamaba `helpBannerHTML()` aquí**:
  los banners de ayuda nunca se habían visto en esta plataforma.
- La cabecera decía "Euro 6" fijo y llamaba "Reglamento" al procedimiento de ensayo.

### Deuda conocida

- **Familias IP (WVTA) pendientes**: la agrupación oficial de interpolación para Europa queda para
  la siguiente ronda, en cuanto lleguen las fotos de los certificados. Los coeficientes f0/f1/f2
  seguirán viniendo del **ICMS**, no del WVTA.
- `undoPush('cop', …)` sigue siendo un **no-op** (`undoPush` solo conoce cop15/testplan/inventory).
  Ningún código nuevo del CoP lo llama, precisamente por eso.
- La migración de estilos en línea a `.cop-*` es **parcial y deliberada**: el código nuevo usa las
  clases, lo viejo se convierte oportunísticamente en vez de reescribir 1290 líneas de una vez.

## v18.6 — Cuota de sync, cola que perdía liberaciones y PDF sin CDN (2026-08-25)

Reportado desde el laboratorio: el panel de sync marcaba **75/60 escrituras/hora**, **211 operaciones
bloqueadas hoy** y **50 pendientes en cola**. Más los issues **#107** (PDF) y **#108** (vehículo
manual que "vuelve a aparecer al recargar").

### El tope era nuestro, no de Firebase

`FB_QUOTA_LIMITS` estaba en **500 escrituras/día**. La cuota gratuita real de Firestore (Spark) es de
**20.000 escrituras y 50.000 lecturas al día** por proyecto: nos estábamos limitando al **2,5%**, y el
tope por hora (60) reventaba en un turno normal con varios módulos sincronizando.

Nuevos topes **por dispositivo**: 500/hora y 2.000/día de escritura (1.500 y 10.000 de lectura). Con
`FB_ASSUMED_DEVICES = 5` equipos **al tope**, el techo entre todos es 10.000/día = **50% de lo
gratuito**; el uso esperado queda muy por debajo. El panel ahora muestra ese margen real en vez de
sugerir que el laboratorio está al límite.

### La cola descartaba justo lo más importante — causa de #108

```js
fbOfflineQueue.sort(function(a, b) { return a.priority - b.priority; });  // 1 = más importante
if (fbOfflineQueue.length > 50) fbOfflineQueue = fbOfflineQueue.slice(-50);   // ← conserva las ÚLTIMAS
```

La lista queda ordenada **ascendente**, así que `slice(-50)` conservaba las de **menor** prioridad y
tiraba las de mayor. `FB_PRIORITY_MAP` da prioridad **1** a `cop15` — las liberaciones de vehículos —
frente a 3 de `backups` y `merge-history`. **Al llenarse la cola, lo primero en desaparecer eran las
liberaciones, y sobrevivían los respaldos.**

Esa es la cadena de #108: se archiva el vehículo → se guarda local ✓ → `fbPush('cop15')` lo encola
porque la cuota está agotada → la cola se desborda y **descarta ese registro** → la nube nunca se
entera → cualquier pull posterior restituye el estado previo. Corregido a `slice(0, FB_QUEUE_MAX)` y
el tope de la cola sube de 50 a 200.

### El contador "diario" medía la última hora

`fbQuotaCheck` calculaba `dailyCount` desde `fbQuota.writes.length`, pero ese array lo **poda
`fbQuotaPrune` a los últimos 60 minutos**. Por eso el panel mostraba el mismo `75` en "por hora" y en
"límite diario", y el tope diario no podía dispararse nunca (60/hora salta mucho antes). Se añaden
acumuladores `dayWrites`/`dayReads` que solo se reinician al cambiar de día.

### #107 — el PDF mostraba el aviso y no generaba archivo

`generateCOP15PDF` hacía `const { jsPDF } = window.jspdf;` **sin guarda**, y eso lanza al
desestructurar `undefined` — pero **después** de `showOverlayLoading('Generando PDF...')`, así que el
aviso quedaba pegado, sin archivo y sin error legible. Ocurre cuando la librería no cargó: la red del
laboratorio bloquea CDNs (el mismo motivo por el que Alpine ya estaba vendorizado, y por el que esa
laptop no llega a Firestore).

- **jsPDF vendorizado** (`vendor/jspdf.umd.min.js`, inyectado por `build.sh` con el mismo patrón de
  Alpine). El PDF COP15-F05 es el entregable del laboratorio: no puede depender de un CDN.
- Guarda explícita que oculta el aviso y explica el problema si aun así faltara.

### Verificación

`test_quota_queue.js` — 16 comprobaciones: una liberación sobrevive al desbordamiento de la cola (y
la prueba demuestra que el `slice(-N)` anterior sí la tiraba), el contador diario sobrevive al paso
de las horas mientras el horario se reinicia, los topes dejan margen contra el plan gratuito, y sin
jsPDF `generateCOP15PDF` devuelve `null` sin lanzar y sin dejar el aviso pegado. Los **19** archivos
de prueba del proyecto pasan.

**Pendiente de confirmar en campo:** no pude reproducir localmente el "vuelve a aparecer" de #108
(archivar y recargar persiste bien, manual o no). La cadena descrita arriba lo explica y queda
corregida, pero hay que verificarlo en el dispositivo con datos reales.

---

## v18.5 — Usuarios: el candado circular de permisos (2026-08-25)

Tercer reporte seguido sobre la misma pantalla (**#100**, **#103**, **#105**): en Datos → Usuarios no
se podía modificar nada, ni escribir ni usar los dropdowns, **sin ningún error en consola**. Las dos
rondas anteriores corrigieron defectos reales (`skillCatalog` indefinido en v18.3, clave `x-for`
duplicada en v18.4) pero **ninguno era la causa**.

### Causa raíz — reproducida, no inferida

Con el estado real del dispositivo (sesión de Jorge Nuñez, `operatorId: 4`):

```
usuario:  { id: 4, name: 'Jorge Nuñez', role: 'Técnico' }
authCan('users.manage') → false     authCan('users.skills') → false
campos del perfil: 22 visibles, 22 DESHABILITADOS, 0 habilitados
errores JS: 0
```

**Un candado circular:**

1. `pnInit` siembra los operadores de `CONFIG.operators` con `role: 'Técnico'`.
2. `AUTH_ROLE_PERMS` da `users.manage` **solo** a `Supervisor` y `Coordinador`.
3. El único camino para cambiar un rol (`pnEditOperator` → `pnOpUpdate`) exige... `users.manage`.

Nadie podía otorgarse ni otorgar el permiso para otorgar permisos. Todo caía por
`:disabled="!can('users.manage')"` y `x-show`, **sin toast, sin error, sin explicación**.

La supuesta salida de emergencia estaba rota por partida doble: `authBypassLogin` era **inalcanzable**
(comprueba que no haya operadores, y `pnInit` siempre los siembra antes) y además asignaba
`role: 'Admin'`, que **no existe** en `AUTH_ROLE_PERMS` → cero permisos.

### Corregido

- **`_pnEnsureAdminExists()`** (`js/panel.js`, al final de `pnInit`, que corre **antes** de
  `authInit`): si ningún operador activo tiene `users.manage`, promueve a Coordinador — al jefe de
  laboratorio si está en el roster, si no al primer activo — sellando `updatedAt` y con
  `auditLog('rol_desbloqueado')`. **Idempotente**: con un administrador presente no toca nada.
- **`_authNormalizeRole` / `authRoleHas`** (`js/auth.js`): el lookup era literal, así que
  `' Supervisor'`, `'SUPERVISOR'` o `'Tecnico'` daban `[]` — **cero permisos en silencio**. Ahora se
  empatan ignorando mayúsculas, acentos y espacios; un rol inventado cae a `Técnico`.
- **`authBypassLogin`**: `'Admin'` → `'Coordinador'`.
- **`authRefreshCurrentRole()`**: `authState.currentUser.role` es una COPIA tomada al iniciar sesión,
  así que promover a alguien no surtía efecto hasta el siguiente tick o una recarga. Se extrae de
  `authSessionCheck` y se llama también desde `pnOpUpdate`.
- **`can()` lee `_dataVersion`** para que Alpine reevalúe los `:disabled` al cambiar el rol.
- **Aviso que explica el bloqueo** (`index.html`, pestaña `pn-users`): qué rol tienes, cuál hace
  falta y qué sí puedes hacer — en vez de 22 campos grises.
- **`pnOpEditModal(opId)`**: formulario con `<select>` de rol y los permisos que otorga cada uno,
  vía `showModal({body, buttons})` (v18.2). Reemplaza dos `prompt()` encadenados donde el rol se
  **tecleaba a mano** y, si se escribía distinto, `pnOpUpdate` lo descartaba **en silencio** (ahora
  avisa). Se añade además una fila **Rol** en el perfil, que es donde uno lo busca.
- **`_pnDedupeOperators()`**: el merge empataba por `id|nombre` pero la sesión busca **solo por id** y
  toma el primero, así que `'Jorge Nuñez'` y `'Jorge Núñez'` con la misma id sobrevivían duplicados y
  podía ganar el marcador provisional sin permisos. Se fusionan conservando PIN y competencias, y el
  merge de `firebase-sync.js` pasa a clavar por id y a normalizar el rol.
- **Defensa en profundidad**: `pnOpUpdateProfile` y `pnOpSetSkill` llevan su propio `authRequire`; el
  candado vivía solo en la capa de vista.
- **Higiene**: `_syncAndSave` metía el **Proxy reactivo de Alpine dentro de `pnState`**, por donde
  luego pasaba todo el código clásico y el `JSON.stringify` que serializa los hashes de PIN — y
  además las reasignaciones dejaban de disparar repintado (reactividad rota **sin errores**). Ya no
  copia `operators` de vuelta (los `pnOp*` mutan `pnState` directo) y desenvuelve la bitácora.

### Verificado que NO estaba roto

Se sospechó del `<textarea x-text>` de Notas y de los `<option :selected>` sin `x-model`. Probados en
navegador: **muestran y guardan bien**. No se tocaron.

### Verificación

`test_users_permissions.js` — **27 comprobaciones** en 8 escenarios: el estado real del dispositivo
(0 campos bloqueados, escribir y dropdowns persisten), la regla general sin Jorge en el roster,
idempotencia, normalización de grafías, deduplicado conservando PIN, el aviso que ve un Técnico,
promoción aplicada sin recargar, y que `pnState` ya no recibe el Proxy. Los **18** archivos de prueba
del proyecto pasan.

---

## v18.4 — Una clave repetida tumbaba el Panel entero (2026-08-25)

Dos reportes desde producción sobre v18.3, ambos con el **mismo error adjunto**:

- **#102** — "Historial de versiones no funciona" (`panel → pn-system`)
- **#103** — "Ningún campo funciona aún, no permite hacer ninguna modificación" (`panel → pn-users`)

```
Uncaught TypeError: Cannot read properties of undefined (reading 'after')
```

### Causa raíz

Localizada por bisección sobre las 32 plantillas `x-for` (desactivándolas por mitades hasta que el
error desaparecía). La culpable resultó ser, literalmente, la del issue #102:

```html
<template x-for="(v, vi) in versionHistory" :key="v.version + vi">
```

`v.version` es texto y `vi` un número, y se concatenan **sin separador**:

| entrada | índice | clave |
|---|---|---|
| `'17.11'` | 9 | `"17.119"` |
| `'17.1'` | 19 | `"17.119"` |

Dos filas distintas producen la misma clave. Con una clave repetida, el `x-for` de Alpine falla al
buscar el nodo ancla (`lookup[key]` → `undefined`) y lanza `undefined.after`. **Ese throw mata el
efecto del componente Alpine completo**, así que deja de reaccionar TODA la pestaña de Datos — de ahí
que #103 reportara que ningún campo respondía, en una pantalla distinta a la del defecto.

**Corrección de una afirmación previa:** en v18.3 dije que este error era "transitorio y se recupera
solo". Era incorrecto: es fatal para el componente. Lo que me confundió fue que las listas ya
pintadas se quedan visibles en el DOM aunque la reactividad esté muerta.

### Corregido

- `:key="vi"` — el índice por sí solo es único y la lista es estática.
- **`test_alpine_keys.js`**: recorre las 7 pestañas Alpine del Panel más el perfil de operador, y
  falla si CUALQUIER `x-for` tiene claves repetidas (leyendo `_x_prevKeys` de Alpine). Es una
  comprobación general, no caso por caso: esta misma clase de defecto ya había aparecido en v18.3
  con `:key="a.message"` en la lista de alertas. También verifica que el Historial de Versiones
  liste sus 41 entradas y que un campo del Panel guarde de verdad.

### Verificación

4/4 en `test_alpine_keys.js`; los 17 archivos de prueba del proyecto pasan.

---

## v18.3 — Niveles de operador + dispositivos fuera del espacio compartido (2026-08-25)

Dos reportes desde producción: el issue **#100** (llegó por el botón 🐞) y una foto de la laptop de
trabajo mostrando `Error (LAPTOP-TRABAJO-JORGE)`.

### Issue #100 — "No puedo modificar el nivel de autoridad de los operadores"

El propio reporte traía la causa en los errores JS adjuntos: `ReferenceError: skillCatalog is not
defined`, en `panel → pn-users`.

La plantilla del perfil (`index.html`) hacía `x-for="grp in skillCatalog"`, pero el componente Alpine
solo exponía `skillCatalogFlat()` — **no existe ninguna propiedad `skillCatalog`**, y además la
plantilla necesita datos AGRUPADOS (`grp.group` / `grp.items`), no la lista plana. Alpine lanzaba el
ReferenceError y la tarjeta **🎓 Competencias se renderizaba vacía, con cero selectores**.
Reproducido en navegador: `{cardFound: true, selects: 0}`.

Como una habilidad puede otorgar permisos (`grants` — un Técnico certificado como Aprobador CoP gana
`test.approve` sin cambiar de rol), la tarjeta rota significaba que **nadie podía dar ni quitar
autoridad a nadie**. Corregido con `skillCatalogGrouped()` en el componente (lee `_dataVersion` para
que Alpine la trackee, patrón v16.6). Verificado: 18 selectores con los 4 niveles, y el cambio
persiste en el operador.

### Dispositivos que se salían del espacio compartido

El campo de los ajustes de sync decía **"ID de Estación (identifica este dispositivo)"** con
placeholder `ej: CELDA-1, LAB-TABLET`: invitaba a escribir el nombre del equipo. Pero `stationId` no
es una etiqueta — es la **ruta del espacio compartido en Firestore** (`stations/{id}/...`). Escribir
el nombre de la laptop la mandó a `stations/LAPTOP-TRABAJO-JORGE`, un dataset privado: dejó de ver
los datos del laboratorio y de encontrar el token de reportes (que vive en
`stations/KIA-EMLAB/settings/bugreports`) — de ahí que el celular sí reportara bugs y la laptop no.
Resto de antes de v15, cuando cada estación tenía su propio namespace; el campo correcto para
nombrar el equipo (`kia_fb_device_name`) ya existía justo debajo.

- El campo pasa a **solo lectura**, con aviso y botón **Reparar** si el equipo está fuera.
- `fbSetStation` **rechaza** cualquier ruta distinta de `FB_SHARED_WORKSPACE` (sigue siendo global y
  llamable desde consola o código viejo).
- **`fbRepairStationIfStray()`** devuelve el dispositivo al espacio compartido al arrancar, con aviso
  y `auditLog('workspace_reparado')`. Se llama desde `initializeSystem`, **no** desde `fbInit`: con
  Firestore caído `fbInit` ni siquiera llega a esa línea, y es justo el dispositivo desconectado el
  que necesita la reparación. (La primera versión la puse en `fbInit` y la prueba la cazó.)

**No corregido, porque no es de la app:** el `Firestore no disponible` de esa laptop es un fallo de
transporte de la red corporativa, no de configuración. La app ya cae a REST cuando el SDK no
responde; el espacio de trabajo era un problema independiente que habría persistido igual.

### Corregido de paso

`:key="a.message"` en la lista de alertas: dos alertas con el mismo texto (p. ej. la misma
calibración en dos instrumentos) daban claves duplicadas y rompían el `x-for` de Alpine con
`Cannot read properties of undefined (reading 'after')` — el error que aparecía repetido en TODOS
los reportes de bug. Ahora la clave es `source + índice`. Quedaba otro caso transitorio en el
arranque de Alpine que se recupera solo (todas las listas terminan pintadas); no se persiguió más.

### Verificación

`test_users_workspace.js` — 10 checks: la tarjeta rinde 18 selectores con los 4 niveles, el cambio
persiste, no hay `skillCatalog is not defined`; y sembrando `kia_fb_station = 'LAPTOP-TRABAJO-JORGE'`
(el estado real de la laptop) el dispositivo se repara solo al arrancar, queda auditado,
`fbSetStation('OTRA-COSA')` ya no lo desconecta y el campo libre desapareció. Los 16 archivos de
prueba pasan.

---

## v18.2 — Devolver al liberador + unidades de captura de gases (2026-08-25)

Reportado desde el laboratorio con un escenario simulado a propósito: el liberador transcribe mal
un gas, el aprobador lo captura bien, y **el aprobador se queda sin salida** — el botón de aprobar
está deshabilitado y no hay forma de pedir la corrección.

### Devolver al liberador

- **`returnToReleaser()`** regresa el vehículo a `ready-release`, borra `gasResults.liberador` y la
  firma del liberador (tiene que recapturar y volver a firmar) y limpia la alarma de desacuerdo.
- **Exige un motivo (≥5 caracteres)** y advierte explícitamente que no se escriban ahí los valores
  propios: si el aprobador le dicta el número, la verificación doble ciego deja de servir.
- `vehicle.returnHistory[]` guarda cada devolución (quién, cuándo, por qué, qué gases) como
  registro permanente; `vehicle.pendingReturn` es el aviso que ve el liberador y se apaga al
  reenviar. Timeline + `auditLog('returned_to_releaser')`.
- El botón se resalta automáticamente cuando hay desacuerdo.

### Unidades de captura (`captureUnit`)

El banco entrega CO/THC/NOx/NMHC en **mg/km** y CO₂ en **g/km**, mientras que el límite vive en
g/km: el técnico dividía entre 1000 de cabeza y tecleaba `.0243` a partir de un `24.3`. Ahí se
colaba el error de transcripción.

- **`gasConvert(v, from, to)` es LA definición** de la conversión (base g/km; `g/mi` = 1/1.609344).
  Ante una unidad desconocida devuelve el valor **sin tocar** — nunca corrompe un dato por un typo.
- `captureUnit` es **solo** cómo se teclea y se muestra. `_libCollectGasValues` convierte a `g.unit`
  en la frontera de lectura, así que comparación, PDF, SPC y CoP **no cambiaron una línea** y el
  histórico sigue siendo válido. Un perfil sin `captureUnit` se comporta exactamente como antes.
- El límite se muestra convertido (CO 1 g/km → **1000 mg/km**) para comparar contra lo tecleado.
- Editor: columna **Captura** por gas + preset **"⚡ Captura como el banco"** (todo en mg salvo CO₂,
  respetando la base km/mi del perfil). Soporta `g/km`, `mg/km`, `g/mi`, `mg/mi`.

### Corregido (preexistente, encontrado al implementar)

- **El editor de Regulaciones nunca funcionó.** `_pnRegShowModal` llamaba `showModal({body, buttons})`
  pero `showModal` solo entendía `message`/`confirmText`: el modal salía **vacío**, con "Cancelar/
  Aceptar" y sin un solo campo. Verificado en navegador antes y después. `showModal` ahora soporta
  `body` + `buttons` (con el id `globalModal` que los llamadores ya usaban para cerrar).
- **Pérdida de precisión en los gases.** `_libNormalizeVal` redondeaba a **3 decimales fijos**:
  NOx `0.0013` g/km se guardaba como `0.001` (−23%), y `0.0013` vs `0.0014` quedaban idénticos, así
  que el doble ciego los daba por **coincidentes**. Ahora conserva 9 cifras significativas.
- **Las claves de gas se conservan.** El editor hacía `.toUpperCase()`, así que guardar un perfil
  convertía `NOx` en `NOX` y dejaba huérfano todo el histórico de ese gas. Latente mientras el modal
  estuvo roto; activo en cuanto se arregló.

### Verificación

`test_gasunits.js` (32) con los valores reales del reporte: 24.3 mg/km → 0.0243 g/km exacto, ida y
vuelta sin pérdida, km↔mi, y que una unidad desconocida o un campo vacío nunca alteran el dato.
`test_return_flow.js` (24) en navegador: captura en mg/km, detección del desacuerdo, rechazo de un
motivo corto, devolución completa (estado, valores y firma borrados, historial, auditoría) y que el
aviso al liberador **no filtra** el valor del aprobador. Los 15 archivos de prueba pasan.

---

## v18.1 — Almacenamiento local: la fuga que impedía liberar vehículos (2026-08-25)

Reportado desde producción: `Datos → Sistema` marcaba **5.02 MB / 5 MB (100.4%)** con **"Otros"
en 4.53 MB (90.2%)**, y el laboratorio **no pudo liberar un vehículo**. Las tres Herramientas de
Limpieza existentes (COP15 / Test Plan / Notas >90 días) no tocaban nada de ese 90%.

### Causa raíz

`fbMergeApply` (`js/firebase-sync.js`) guardaba en `kia_merge_history` las **últimas 20 fusiones,
cada una con un `snapshot` que es una copia COMPLETA de `db` + `tpState` + `invState`**. Con datos
reales eso es ~500 KB por registro → **hasta 10 MB en una sola clave**, contra un presupuesto total
de 5 MB. El "keep last 20" estaba escrito como si cada registro fuera una línea de bitácora.

`fbMergeUndo` solo lee `hist[hist.length - 1].snapshot`: los snapshots de los 19 registros
anteriores eran **peso muerto que ningún código podía leer**. Y como `kia_merge_history` no estaba
en la lista de 9 claves conocidas del panel, caía entera en el bucket ciego "Otros".

### Corregido

- **`_fbMergeTrimHistory`** conserva el snapshot solo de la fusión más reciente (`FB_MERGE_SNAPSHOT_KEEP`)
  y capa la bitácora en 20 registros de metadatos. Los anteriores quedan marcados `snapshotPurged`
  y `fbMergeUndo` lo explica en vez de fallar.
- **`fbMergePurgeOldSnapshots()`** recorta lo ya guardado al arrancar — es lo que libera el espacio
  en los dispositivos que ya venían llenos. Verificado: **9.28 MB liberados** en la reproducción.
- **`storageHousekeeping()`** (`js/app.js`) corre al inicio de `initializeSystem()`: purga snapshots
  de fusión, borradores `kia_cop15_draft_*` caducados y `kia_fb_prerestore_snapshot` vencido (7 días,
  ahora sella `savedAt`). Los borradores ya caducaban a 24 h, pero **solo al abrir ese vehículo**:
  el de un vehículo archivado no se volvía a abrir nunca y por lo tanto no se borraba nunca.
- **Integridad de la liberación** (`js/cop15.js`) — el hallazgo más serio. `approveAndArchive` y
  `v7BatchRelease` llamaban `saveDB()` **ignorando su valor de retorno** y seguían con `tpSave()` e
  `invSave()`. Con el almacenamiento lleno el vehículo se marcaba archivado en memoria, `saveDB()`
  fallaba en silencio, pero el plan y el inventario **sí escribían sus propias claves**: quedaba el
  plan marcado como cumplido y el gas descontado, con el vehículo sin archivar. Ahora hay preflight
  (`_releasePreflightStorage`) antes de pedir la firma, y si `saveDB()` devuelve `false` se revierte
  y **no se persiste nada más**.

### Añadido

- **`pnStorageScan()` es LA definición** del uso de almacenamiento; sustituye los dos lazos ad-hoc
  (panel y Centro de Reportes) que tenían su propio bucket "Otros". `PN_STORAGE_REGISTRY` clasifica
  cada clave en `core` (dato del laboratorio, nunca se ofrece), `cache` (regenerable, se purga sin
  preguntar) y `review` (pesado y con posible trabajo sin enviar, uno por uno con consentimiento).
- **Desglose clave por clave** en Datos → Sistema, con etiqueta de tipo y botón de borrado para las
  de tier `review`. Ya no existe el renglón "Otros".
- **`pnReclaimSpace()`** — botón "🧹 Liberar N MB regenerables" que anuncia de antemano cuánto
  recupera y no toca datos del laboratorio ni la cola de reportes 🐞 sin enviar.
- Aviso explícito en pantalla de que el límite es **del navegador y de este dispositivo**, y que
  estar en Firebase no lo amplía. Toast al arrancar por encima del 90%.

### Verificación

`test_storage.js` — 17 comprobaciones sobre el escenario real reproducido (20 fusiones × 500 KB =
10.26 MB): la purga libera 9.28 MB y devuelve el dispositivo por debajo del límite; la fusión más
reciente conserva su respaldo; `kia_db_v11` / `kia_testplan_v1` / `kia_lab_inventory` quedan intactos
y clasificados como `core`; la purga es idempotente; la bitácora nunca acumula más de un snapshot.

---

## v18.0 — Plan Semanal: una sola pantalla, con vista previa en vivo (2026-08-24)

### El problema
El plan semanal proponía **casi puro arrastre** (carryover) de semanas anteriores, aunque las
prioridades ya hubieran cambiado. La causa era estructural, no de configuración:
`tpSelectWeeklyItems` llenaba la capacidad en tres pasos —obligatorias, **toda** la cola, y recién
después el déficit fresco—. Con capacidad real de 4 pruebas/semana y una cola de 20+, los dos
primeros pasos agotaban los lugares y **el tercero nunca corría**: una configuración recién
repriorizada literalmente no podía entrar al plan.

Se sumaban tres agravantes: el empuje por antigüedad (`agingBoost`, hasta +30 puntos) **no tenía
control en ninguna pantalla**, así que lo viejo trepaba solo; el arrastre **no caducaba nunca**; y
el auto-plan del viernes **aceptaba la semana él solo al cargar la página**, y aceptar es
justamente lo que marca cada pendiente como arrastre.

### La cola ahora tiene techo
- **Cuota**: por defecto la cola puede ocupar como máximo el **50%** de la semana. El resto queda
  reservado para las prioridades de hoy, así que el paso de déficit fresco **siempre** corre.
  Con capacidad 4: 2 de cola + 2 frescas, en vez de 4 de cola.
- **Caducidad** configurable (4 semanas por defecto): lo que lleva demasiado arrastrándose deja de
  proponerse. Es un cálculo **derivado** — no toca el déficit, así que `tpCoverageSummary()` no
  cambia: caducar no es haber probado.
- **Interruptor** para apagar el arrastre por completo y planear solo con lo de hoy.
- El empuje por antigüedad queda **acotado a la caducidad** y por fin tiene sliders.

### Todo en una pantalla, con vista previa en vivo
Plan → **Plan Semanal** se reorganizó en dos paneles: a la izquierda se decide **cómo** se elige
(ponderación de déficit/volumen/región, peso por región, cola y filtros) y a la derecha se ve **qué**
se propondría, actualizándose al instante. La propuesta es *exactamente* lo que creará "🚀 Generar":
muestra día de preacondicionamiento y prueba, puntaje y de dónde salió cada fila (obligatoria, cola
o déficit), con **📌 fijar** y **🚫 excluir** por fila y un desplegable de "siguientes candidatos"
con ➕ para añadir. Las perillas de ranking siguen también en Reglas (mismo builder, sin duplicar
código); las reglas de ratio se quedan solo ahí porque cambian el déficit de todo el sistema.

### Filtros de la semana
Siete selectores en cascada (Familia, Región, Regulación, Modelo, Cilindrada, **Body**, Manejo) que
se estrechan entre sí como la cascada del Alta, para dedicar la semana a un solo tipo de vehículo.
Aplican **tanto al déficit fresco como a la cola**. Lo que se fija a mano entra aunque no cumpla el
filtro, y se avisa.

### Cambios de comportamiento (avisados a propósito)
- **El auto-plan del viernes ya no acepta solo**: deja una **propuesta** con el distintivo
  "⏳ Propuesta — falta aceptar". Aceptar sigue siendo lo que archiva la semana y genera arrastre,
  pero ahora es una decisión de una persona.
- Su guard pasó de `localStorage` (que no se sincronizaba, y por eso cada dispositivo generaba su
  propia semana) a `tpState.autoPlanLastRun`, sincronizado; y el dedupe ahora mira cualquier plan
  de esa semana, no solo los aceptados.
- **Descartar de la cola caduca**: se guarda el déficit del momento (`deficitAt`) y si más adelante
  el déficit **crece** por encima de ese valor, la configuración vuelve a la cola sola. Los
  descartes viejos conservan la semántica permanente.
- **Agregar en modo edición** ahora respeta la capacidad (pregunta antes de excederla), calcula el
  detalle de puntaje y **asigna día**: antes el vehículo agregado caía siempre en "sin día".
  Quitar del plan gana Deshacer y queda en el control de cambios.

### Notas técnicas
`tpPlannerCfg()` es LA forma de leer la configuración del planificador: `_fbPullSeed` reemplaza
`tpState` completo y solo rellena una lista fija de campos, así que un pull desde un dispositivo con
código anterior dejaría `plannerCfg` en `undefined` y la migración de arranque ya no vuelve a correr
— el accesor reaplica los defaults en cada lectura, y `plannerCfg`/`autoPlanLastRun` se sumaron a la
lista de preservación de `firebase-sync.js`. `tpPassesWeekFilter` reusa `_tpRuleMatchField` /
`tpRuleFieldOptions` sin modificarlos (los filtros tienen a propósito la forma de una regla de
prioridad). `tpAssignSchedule` acepta `{shuffle:false}` para que la vista previa no reordene los días
en cada tecla. **Fuera de alcance esta ronda**: "Generar Mes", el Simulador y Recuperación son copias
cercanas del mismo lazo greedy y siguen ignorando la cola y estos filtros — la pantalla lo advierte.

## v17.14 — Homologación Europa: coeficientes de dinamómetro y CO₂ desde el Alta (2026-08-24)

### Por qué
Para los vehículos **Europa**, los coeficientes con los que se carga el dinamómetro (f0, f1, f2, TM)
y el CO₂ declarado viven en el **ICMS de HMG**, y había que entrar a buscarlos **vehículo por
vehículo** — normalmente ya empezada la prueba, cuando esos datos deberían existir desde el primer
paso. Además, el validador CoP no comparaba CO₂ en absoluto.

### Catálogo importable (Datos → ⋯ Más → 🇪🇺 Homologación)
Se importa **una sola vez** el Excel/CSV que baja el ICMS y a partir de ahí el Alta se autollena.
Las **dos descargas se pueden subir por separado** (la de *WLTP Driving energy* con f0/f1/f2/TM y la
de *WLTP - ICE/HEV* con el CO₂): se **fusionan por MC code**, así que la segunda completa las filas
de la primera sin borrar nada. Reimportar actualiza, no duplica. Sin internet, `.csv` y pegado
siguen funcionando (SheetJS se carga diferido, patrón de `projects.js`).

### En el Alta — primer paso, no al preacondicionar
El bloque **🇪🇺 Datos de homologación** aparece **solo si la región es EUROPE**. Se escribe el MC
code, se elige de la lista y se autollenan los cinco valores. **A partir del segundo vehículo de la
misma configuración ya no hay que buscar nada**: `homoState.links` recuerda el enlace
configuración → MC code y lo autollena solo. Si falta algo, avisa sin bloquear el registro.

La ficha se guarda **en el vehículo** (`vehicle.homolog`), no en la configuración: queda constancia
de con qué coeficientes y contra qué CO₂ declarado se corrió **ese** vehículo, y se audita al
registrar (`homologacion_capturada`).

### En el CoP — CO₂ contra el valor declarado
Sección nueva **🌱 CO₂ vs valor declarado**. El CO₂ **no entra al muestreo secuencial** de los demás
contaminantes porque no tiene límite regulatorio fijo: su referencia es el valor declarado de cada
vehículo. Se evalúa aparte — desviación % por vehículo contra **su** target, y el promedio de la
familia contra una **tolerancia configurable** (4% por defecto, editable en Homologación). La tabla
lista por VIN el CO₂ medido, el declarado, la desviación y **los f0/f1/f2/TM con los que se corrió**,
que es justo la evidencia que hacía falta.

### Definiciones únicas (todo consumidor nuevo debe llamarlas)
`homoIsEurope`, `homoSearch`, `homoSuggestForConfig`, `homoVehicleData`, `homoCo2Deviation`,
`homoCo2Assess`, `homoMeasuredCo2`. El catálogo **se sincroniza** entre dispositivos
(`fbSyncModules.homolog`, merge por MC code quedándose con la fila más reciente).

### Alcance de esta ronda
Se comparó el **CO₂ combinado**. Las fases (Low/Medium/High/Extra High) y el consumo de combustible
se importan y se guardan, pero todavía no se comparan — agregarlos después no requiere rehacer nada.

## v17.13b — El token de bugs ya se comparte de verdad con todos los dispositivos (2026-08-24)

Guardar el token de GitHub seguía respondiendo *"Guardado en este dispositivo… no se pudo copiar a
los demás"* en un celular cuyo indicador decía **"REST Sync"** — justo el modo que v17.13a había
añadido. La causa no era el camino REST, sino **cuándo** se decide usarlo.

`fbSync._useREST` se enciende únicamente cuando la prueba de conexión del SDK hace **timeout, a los
12 segundos**. Si el técnico pica *Guardar* dentro de esa ventana (indicador todavía en
"Conectando..."), el flag sigue en `false`, se toma el camino del SDK —que en ese dispositivo está
roto— y la operación falla **definitivamente**, aunque un segundo después el dispositivo pase a
modo REST. En la captura del reporte se veía exactamente eso: el mensaje de error viejo junto a un
indicador que ya decía "REST Sync".

**`_fbBugsSdkOrRest(sdkCall, onSdkOk, restCall)`** pasa a ser la única forma de llamar a Firestore
en este módulo: usa REST directo si el flag ya está puesto y, ante **cualquier** fallo del SDK
(promesa rechazada, throw síncrono, o ni siquiera devolver una promesa), **reintenta por REST** en
lugar de rendirse. Como todas las operaciones escriben por id con `set`/PATCH, reintentar es
idempotente. Los siete helpers `fbBugs*` pasaron a usarlo.

Efecto práctico: el token se configura **una sola vez, desde cualquier dispositivo**, y llega al
resto del laboratorio aunque quien lo guarde tenga el SDK de Firestore roto o acabe de abrir la app.

## v17.13a — Correcciones del reporte de bugs en dispositivos con "REST Sync" (2026-08-24)

Dos fallas reportadas desde un celular del laboratorio al estrenar el botón 🐞, ambas del mismo
origen: **la app puede estar corriendo en modo REST** (el indicador del topbar dice "REST Sync")
porque el transporte del SDK de Firestore está roto en ese dispositivo, y los helpers `fbBugs*`
nuevos solo sabían hablar por el SDK.

### 1. "Error al renderizar esta sección — INTERNAL ASSERTION FAILED"
Al abrir Datos → 🐞 Bugs mientras el topbar decía "Conectando...", la pestaña **entera** se
reemplazaba por una caja de error cruda (se perdían de vista la cola pendiente y la configuración).

El SDK de Firestore, durante una reconexión, puede lanzar ese error de forma **síncrona** en vez de
rechazar la promesa. Los helpers tenían `.catch()` (para rechazos) pero no `try/catch` (para el
throw), así que la excepción subía hasta el `try/catch` de `tabCacheSwitch` en `app.js`, cuyo
trabajo es justamente reemplazar la pestaña. Ahora cada llamada al SDK va envuelta y ese caso se
convierte en el mismo error controlado de siempre: la pestaña sigue en pie y **solo** la sección
que falló muestra el aviso.

### 2. "Guardado en este dispositivo, pero no se pudo compartir"
Guardar el token de GitHub fallaba en el paso de compartirlo con los demás dispositivos, porque en
modo REST `fbSync.db` **existe pero no responde** — y `fbFilesEnsureReady()`, que solo comprueba
que exista, daba luz verde.

Los siete helpers `fbBugs*` tienen ahora **dos caminos**, igual que `fbPush`/`fbPull`: el SDK
cuando funciona y la **API REST** cuando `fbSync._useREST` está activo, reusando los primitivos que
ya existían (`_fbIdTokenPromise`, `fbToFirestoreValue`, el patrón de `fbRESTUrl`). La condición de
"listo" pasa a ser `fbBugsEnsureReady()`, que acepta el modo REST.

Detalle que valía una prueba propia: en REST, `fbBugsUpdateMeta` manda `updateMask.fieldPaths`.
Sin eso, un PATCH reemplaza el documento completo y marcar un issue como resuelto **habría borrado
el comentario del técnico y su captura**.

### 3. "Probar conexión" pedía guardar primero
Con el token ya escrito en pantalla, el botón respondía "Falta el token — guárdalo primero", porque
solo miraba lo ya guardado. Ahora prueba lo que está en los campos, así que se puede validar un
token antes de guardarlo. El mensaje de guardado parcial también se reescribió: dice explícitamente
que el botón 🐞 **ya funciona en ese dispositivo** y qué hacer para los demás.

## v17.13 — Botón 🐞 para reportar fallas con captura de pantalla (2026-08-22)

### Por qué
Los técnicos usan la plataforma a diario en tablets y teléfonos, y hasta ahora no había forma de
avisar de una falla en el momento en que ocurre: había que acordarse, encontrar a quién decirle y
describir de memoria una pantalla que ya no está. El resultado práctico era que la mayoría de los
problemas nunca se reportaban.

### Qué se agregó
Un **botón 🐞 flotante, visible en cualquier pantalla** (abajo a la izquierda, espejo del
temporizador de soak). Al tocarlo:

1. Toma **solo** una captura de lo que se está viendo (sin pedir permisos del navegador).
2. Abre una ventana con la vista previa y un campo **"¿Qué pasó?"**.
3. **Descartar** tira la captura sin guardar absolutamente nada — ni local, ni en la nube.
4. **Enviar reporte** publica un **issue en GitHub** con la captura embebida y el contexto técnico
   ya adjunto (versión de la app, en qué pantalla estaba, operador, tamaño de pantalla, navegador
   y los últimos errores internos de JavaScript). El técnico no tiene que explicar nada de eso.

### Offline-first, como el resto de la plataforma
Sin internet o sin token configurado el reporte **no se pierde**: queda en una cola local
(`kia_bug_queue`, máximo 3) y el 🐞 muestra cuántos esperan. Se reintenta solo al recuperar
conexión, al arrancar, y con un botón manual en la bandeja. Si `localStorage` se llena, se
sacrifican las capturas más viejas antes que el texto del técnico.

`html2canvas` se carga **diferido** desde CDN al picar el botón (mismo patrón que SheetJS en
`projects.js`): la app arranca igual de rápido. Si el CDN no responde, el reporte se puede enviar
igual, solo con texto.

### Bandeja: Datos → ⋯ Más → 🐞 Bugs
- **En espera de envío**: los pendientes, con miniatura, quién y cuándo, el error del último
  intento, y botones para reintentar o descartar.
- **Reportes enviados**: respaldo en la nube compartida de cada reporte publicado, con enlace a su
  issue y su estado. **"Actualizar estados"** le pregunta a GitHub cuáles issues ya cerraste y los
  marca ✅ Resuelto aquí — el ciclo se cierra desde GitHub, que es donde se arreglan.
- **Conexión con GitHub**: token, dueño y repositorio. Se configura **una sola vez** desde
  cualquier dispositivo y se comparte con todos los demás del laboratorio. Incluye "Probar
  conexión", que además avisa si el repositorio es público.

### Detalles de implementación
- **Módulo nuevo `js/bugreport.js`** (prefijo `bug*`), cargado al final. Los puntos de registro en
  `panel.js` son tres líneas (`_pnTabs`, `_pnGetRenderer` con guarda `typeof`, y la entrada del
  menú en `index.html`) — mismo patrón que Proyectos en v16.8.
- **Las capturas van a una rama dedicada `bug-shots`**, nunca a `main`: no ensucian la historia ni
  disparan workflows de despliegue. La rama se crea sola la primera vez.
- **Respaldo en Firestore** en `stations/KIA-EMLAB/bugreports/{id}` + captura fragmentada en su
  subcolección `chunks/`, reutilizando el mecanismo del Almacén de Archivos de v16.3. Las reglas
  actuales ya cubren cualquier subcolección de `stations/` (`match /{path=**}`): **no hay reglas
  nuevas que desplegar**.
- **Buffer de errores** (`window._bugRecentErrors`, cap 20, solo en RAM) alimentado por los
  listeners `error` y `unhandledrejection` de `app.js`. Nada se persiste ni se envía solo.
- Ayuda contextual completa (banner de pestaña + tooltips `?`), según la regla de v16.0.

### Aviso de seguridad
El token se guarda en la nube **compartida**: cualquier dispositivo con sesión del laboratorio
puede leerlo. Debe ser un *fine-grained token* limitado a ese repositorio, con permisos mínimos
(**Issues** y **Contents**, lectura y escritura) y fecha de expiración. Y si el repositorio es
**público**, los issues y las capturas —que pueden mostrar VINs, resultados y nombres— quedan
visibles para cualquiera en internet: conviene volverlo privado. Ver README → "Reporte de bugs".

## v17.12 — Bug grave: dos vehículos podían compartir el mismo identificador (2026-08-21)

### El síntoma
En **Operación**, elegir un vehículo distinto en "Seleccionar Vehículo Activo" dejaba la ficha
con el vehículo ANTERIOR: el selector decía `3KPFT4DE8TE410605 | COP-Emisiones` y abajo seguía
`VIN: 3KPFT5115VE000063 | ND-Emisiones | MANUAL`.

### La causa
`saveNewVehicle` asignaba `id: ++db.lastId`, un contador **puramente local**. La sincronización
fusiona vehículos **por VIN** y conserva el id del dispositivo que los creó, pero nunca adelantaba
`db.lastId` en el dispositivo que los recibe:

```
Tablet A: crea los vehículos 1..10        (lastId = 10)
Tablet B: los recibe por sync             (lastId sigue en 3)
Tablet B: da de alta uno nuevo → id 4     ← ya existía
```

A partir de ahí, **toda** búsqueda `db.vehicles.find(v => v.id == id)` devuelve el primero de los
dos. De ahí el síntoma, y dos consecuencias peores que no daban ninguna señal:

- El borrador de captura vive en `localStorage['kia_cop15_draft_<id>']` → **dos vehículos
  distintos compartían borrador**, y restaurarlo podía pegar los datos de uno en el otro.
- `deleteVehicleCascade` hacía `db.vehicles.filter(x => x.id != vehicleId)` → borrar un vehículo
  **borraba los dos**.

### La corrección
- **`nextVehicleId()`** (`js/app.js`) emite un id irrepetible entre dispositivos (marca de tiempo
  en microsegundos + azar, verificado contra los ya usados; siempre dentro de
  `Number.MAX_SAFE_INTEGER`). Reemplaza a `++db.lastId` en el alta y en la importación de
  archivos. `db.lastId` se conserva como "último id emitido" por compatibilidad.
- **`dedupeVehicleIds()`** repara los duplicados que ya existan: conserva el id del primero y
  reasigna uno nuevo a los demás. Corre al arrancar —antes de poblar cualquier selector, porque
  los `<option>` llevan el id como valor— y después de **cada** escritura de `db` que venga de la
  nube (`_fbPullSeed`, `fbMergeExecute`, deshacer, restaurar respaldo, restaurar snapshot). Deja
  constancia en Datos → Auditoría (`id_duplicado_reparado`) y avisa con un toast.
- **Referencias reparadas**: el temporizador de soak (`kia_soak_timer`) y el contexto de vehículo
  activo (`kia_active_vehicle`) guardan también el VIN, así que se reapuntan sin ambigüedad — y
  solo si el VIN coincide. El borrador compartido se descarta a propósito: su contenido es
  ambiguo. Las notas de entidad (`kia_entity_notes`, clave `vehicle:<id>`) quedan con el vehículo
  que conserva el id; separarlas sería adivinar.
- **`deleteVehicleCascade`** elimina el objeto por identidad (`x !== v`), no por id.

### Además: ninguna pantalla se queda con datos viejos
`loadVehicle`, `loadRelease` y `saveProgress` hacían `if (!vehicle) return;` — un regreso mudo que
dejaba en pantalla el vehículo anterior (o el botón "Guardando..." girando) sin decir nada. Ahora
limpian la selección, avisan y refrescan la lista.

## v17.11 — "Ad-hoc" pasa a llamarse "Fuera de Plan" + filtros de Historial (2026-08-21)

### Renombrado: ad-hoc → Fuera de Plan
El término "ad-hoc" no le decía nada a quien entra por primera vez, y lo que la marca realmente
significa es *esta prueba no viene del plan semanal aprobado*. Renombrado en toda la interfaz:

- Casilla del Alta: **"Prueba fuera de plan — no contabilizar al plan semanal"**.
- Distintivo en el Historial y en la Cola: **"Fuera de Plan"** (clase CSS `.adhoc-badge` →
  `.offplan-badge`, con `white-space: nowrap` porque la etiqueta nueva es más larga).
- Entrada de la línea de tiempo del vehículo: *"Vehículo Registrado (fuera de plan)"*.
- Comentarios y logs internos de `cop15.js`/`testplan.js`.

El campo de datos sigue siendo `vehicle.adhoc` — renombrarlo rompería los vehículos ya guardados
y sincronizados; solo cambió lo que se muestra.

De paso, el texto de ayuda de esa casilla afirmaba *"La aprobación en Power Automate sí se
enviará"*, un flujo eliminado en v15.6. Ahora dice que la liberación y la aprobación siguen su
curso normal. Se agregó su entrada en `CASCADE_TOOLTIPS` (`vehicleAdhoc`).

### Historial: filtro por Propósito y Estado completo
- **Propósito** es un filtro nuevo (`window._histFilterPurpose`), con las opciones derivadas de
  los propósitos que existen en `db.vehicles` — mismo patrón que el filtro de año, así la lista
  nunca ofrece un propósito sin registros ni omite uno capturado a mano.
- **Estado** no ofrecía `pending-approval`: un vehículo esperando aprobación no se podía filtrar
  aunque el estado exista desde la liberación doble-ciego. Agregado.
- **"Fuera de Plan"** se suma como opción del filtro de Estado (junto a los atajos "Activos" y
  "Archivados" que ya vivían ahí), para listar de un toque las pruebas que no cuentan al plan.
- Los cuatro filtros se combinan entre sí y "Limpiar" los reinicia todos.

## v17.10 — Liberación: elegir contra qué regulación se comparan los gases (2026-08-21)

### El problema
Un vehículo dado de alta en **modo manual** con "6DCT" (una transmisión) en el campo *Regulación*
llegaba a la Liberación y se topaba con un callejón sin salida: *"⚠️ La regulación 6DCT no tiene
perfil de gases configurado"* y un solo botón, "⚗️ Configurar regulaciones", que saca al técnico
del flujo. `ENVIAR A APROBACIÓN` quedaba deshabilitado sin manera de avanzar desde esa pantalla.
Pasa lo mismo con cualquier valor que no sea una norma con límites: `N/A`, el voltaje de un EV
(`220V`), o simplemente una regulación real cuyo perfil todavía no se ha creado.

### La corrección
**1. El liberador elige contra qué comparar.** El aviso ámbar ahora trae el selector de
regulaciones configuradas y un botón *"Comparar contra esta"*. Al elegir una, la tabla de gases se
arma con sus límites y la liberación sigue su curso normal.

**2. También cuando ya hay perfil.** Arriba de la tabla de gases aparece la franja
`⚖️ Comparando contra <norma>` con un botón **Cambiar** — corregir un alta equivocada ya no
obliga a repetir la prueba ni a re-registrar el vehículo.

**3. Queda registrado, no escondido.** La elección se guarda en `vehicle.regulationOverride`
(`{name, original, by, at}`), se anota en la línea de tiempo del vehículo y en la auditoría
(`regulacion_comparacion`, con la regulación del alta al lado), y se muestra en la pantalla del
**aprobador** — que necesita saber que está verificando contra una norma elegida a mano y no
contra la del alta. Solo puede cambiarse mientras el vehículo está en `ready-release`: una vez
enviado a aprobación, el liberador ya firmó valores contra un perfil concreto y moverlo
invalidaría la doble verificación ciega.

**4. `_libGetVehicleRegulation()` es LA definición** de contra qué regulación se compara un
vehículo (ahora antepone la elección manual al dato del alta). El **PDF COP15-F05** re-derivaba la
regulación por su cuenta leyendo `config['EMISSION REGULATION']`: podía citar una norma distinta
de la que se usó para validar en pantalla. Ahora llama al helper, y el encabezado de la sección
imprime *"Resultados de Emisiones — EURO-5"* en vez de solo el título genérico. Las llaves de
familia (`copVehicleFamilyKey`, `tpFamilyKeyForCfg`) siguen usando el dato del catálogo a
propósito: son identidad del vehículo, no base de comparación.

### El hueco de origen: el alta manual
El campo *Regulación Manual* era un `<input type="text">` libre, y el modo manual no tenía dónde
capturar la transmisión — de ahí que "6DCT" acabara guardado como norma de emisiones. Ahora:

- **Regulación** es un `<select>` con los perfiles configurados, más *"Otra (escribir)…"* (texto
  libre, para normas sin perfil todavía) y **"Definir al liberar"** como opción por defecto, que
  deja la decisión explícitamente para la pantalla de Liberación.
- Se agregó **Transmisión Manual** (opcional) → `config['TRANSMISSION']`.
- El resumen de confirmación muestra la transmisión y marca *"(se elegirá al liberar)"* cuando la
  regulación queda pendiente.
- `_altaManualConfig()` es ahora la única definición de la configuración capturada a mano (la
  construían por separado `confirmAlta` y `saveNewVehicle`, con riesgo de divergir).
- Ayuda contextual nueva (`CASCADE_TOOLTIPS`) en los cuatro campos del alta manual, con la
  advertencia explícita de que la transmisión **no** es la regulación.

## v17.9 — Topbar en una sola fila + menú "⋯" legible + configuraciones manuales que sobreviven (2026-08-21)

### Topbar: se acabó la segunda fila vacía
En tablet y teléfono la barra superior envolvía a una segunda fila que quedaba casi vacía (solo
🕘 y ⋯, con todo el ancho restante en blanco). Dos causas, ambas corregidas:

- `.platform-bar` traía `flex-wrap: wrap` en las media queries de 640px y 768px. Con las 5
  pestañas ya ocultas desde v16.8 (≤1024px navega la bottom-nav), no queda nada que envolver:
  ahora es `flex-wrap: nowrap` en ≤1024px.
- El `margin-left:auto` del indicador de sincronización vivía en el atributo `style` del elemento,
  así que la regla `#fb-sync-indicator { margin-left: 0 }` de la media query **nunca ganaba**
  (estilo en línea > hoja de estilos). Pasó a la clase `.topbar-sync`, que además recorta el texto
  con elipsis en vez de forzar el salto de línea.

Todo el estilo de la franja derecha estaba en atributos `style`: wrappers `<div>` con padding
propio, botones sin ninguna regla compartida. Ahora vive en `styles.css` (`.topbar-sync`,
`.topbar-op`, `.topbar-icon-btn`, `.topbar-badge`) con una sola escala de espaciado.

### Menú "⋯": filas de menú de verdad
Los ítems del desplegable eran una mezcla de `<button>` sueltos y `<div>` con padding, estirados a
`align-self: stretch` — de ahí las cajas altas medio vacías, el ⛶ y el 🔍 flotando en el aire y el
🟢 solo en su propia línea. Se reescribió el marcado como filas uniformes icono + etiqueta
(`.tbm-item`): mismo alto (42px), misma sangría, texto siempre visible, `role="menu"`/`menuitem`,
y el estado de conexión + el pill de versión juntos en un pie separado por una línea. En
escritorio (≥1401px), donde el grupo es `display:contents`, se siguen viendo solo los iconos —
la apariencia de la barra ancha no cambia.

Como efecto secundario del marcado nuevo: `immersiveEnter/Exit` reescribían el `innerHTML` del
botón de pantalla completa, lo que borraba su etiqueta; ahora actualizan solo el texto
(`_immersiveSyncButton`) y de paso el ítem dice "Salir de pantalla completa" cuando está activo.

### Bug: las configuraciones manuales desaparecían al recargar
`_mergeManualConfigsIntoAll()` solo se llamaba desde `_doSaveManualConfig`, es decir en la sesión
en la que se capturaba la configuración. Al recargar la página, `parseCSV()` reconstruía
`allConfigurations` desde el CSV y las borraba de la cascada: seguían listadas en el Gestor de
Configuraciones pero ya no aparecían en ninguno de los desplegables de Alta. La fusión se movió al
final de `parseCSV()`, junto al parseo, que es donde pertenece.

### Cascada sin resultados: salida a un toque
`displayConfigResult` mostraba "⚠️ No hay configuraciones que coincidan" y ahí terminaba — el
operador no tenía forma de saber que el catálogo se puede ampliar. Ahora esa tarjeta explica el
caso (por ejemplo, una variante HEV que no está en el CSV embebido) y ofrece el botón
**➕ Nueva configuración manual**.

## v17.8 — Mapa de zonas por teclado + limpieza final de tipografía (2026-08-15)

Cierra los dos pendientes documentados al final del overhaul v17.0-v17.7.

### Mapa de zonas operable por teclado
El mapa de zonas de Consumibles (`invRenderZoneMap`) solo permitía mover un cilindro con
mouse/dedo (mantener presionado + arrastrar). Se agregó una alternativa de teclado completa, sin
tocar el motor de arrastre existente:

- **Enter/Espacio sobre un cilindro** lo selecciona (resaltado con foco amarillo) y anuncia qué se
  seleccionó y qué hacer después.
- **Enter/Espacio sobre una posición vacía** ejecuta el movimiento — reutiliza el mismo
  `invDropCylinder()` que usa el arrastre, así que el historial, el deshacer y la sincronización
  funcionan idénticos por cualquiera de los dos caminos.
- **Enter/Espacio sobre la misma posición** cancela la selección; sobre **otra posición ocupada**
  cambia la selección a ese cilindro. **Escape** cancela en cualquier momento.
- El foco se restaura sobre el cilindro en su nueva posición después de moverlo — sin esto se
  habría perdido por completo, porque `invDropCylinder` reconstruye todo el mapa al guardar.
- Técnicamente: un solo listener de `click` por casilla, filtrado por `e.detail === 0` (un clic de
  mouse real siempre trae `detail>=1`; Enter/Espacio sobre un `<button>` dispara un `click`
  sintético con `detail===0`) — así conviven sin interferirse con el `mousedown`/`touchstart` que
  ya maneja el arrastre.

### Tipografía sub-12px: cero en todo el repositorio
`js/auth.js` (pantalla de login/PIN) y `js/firebase-sync.js` (ajustes de sincronización) quedaron
fuera de los 7 módulos planeados del overhaul — con esta ronda también se migran. Además se
encontraron y corrigieron 5 tamaños en decimales (`8.5px`/`10.5px`/`11.5px`) que los barridos
anteriores no habían detectado (buscaban solo enteros). Verificado con grep de cierre: **cero**
declaraciones de texto por debajo de 12px en todo el proyecto.

### Bug de contraste encontrado en el camino
Al revisar `auth.js` para la limpieza de tipografía, los 7 colores de avatar de operador
(`AUTH_AVATAR_COLORS` — la pantalla de "elige tu usuario", lo primero que ve cualquier técnico al
abrir la app) fallaban como texto (2.15–4.23:1). Misma técnica de corrección que la paleta P1-P10
de Plan (v17.4): mismos matices, oscurecidos hasta pasar 4.5:1. También se corrigió un tono
"por vencer" del mapa de zonas que quedaba justo debajo del mínimo (4.43:1 → 5.72:1).

## v17.7 — Accesibilidad módulo CoP (Fase 8, última) — cierre del overhaul UI (2026-08-15)

Octavo y último módulo migrado sobre la fundación de v17.0. Alcance: `js/cop_validator.js` —
validador estadístico CoP Type 1 y Control SPC (cartas I-MR).

### Tabla de captura VIN × gases
La tabla donde se capturan los valores de emisiones por VIN y gas no tenía `scope` en sus
encabezados ni forma de que un lector de pantalla asociara una casilla numérica con su columna —
solo "campo numérico en blanco", sin saber si era CO, NOx o Formaldehído, ni de qué VIN. Corregido:
`<th scope="col">`, `<caption>` (visualmente oculto, `.sr-only`), y `aria-label` por celda
compuesto del gas y el VIN ("Formaldehído — VIN 3N1...").

### Otros hallazgos
Tres `<select>` de región/familia (validador y Control SPC) sin etiqueta reciben `aria-label`.

### Cierre del overhaul (v17.0 → v17.7)
Con esta ronda quedan migrados los 7 módulos de la plataforma (HOY, Pruebas/COP15, Consumibles,
Plan, Datos/Panel, Proyectos, CoP) sobre la fundación de tokens/foco/semántica de v17.0. Resumen de
lo encontrado en el camino:

- **Bugs de contraste reales** (no solo teóricos, todos medidos y corregidos): textos casi
  invisibles en HOY (resabios de un tema oscuro eliminado en v15.5), la ficha de detalle de
  cilindro en Consumibles, y una paleta completa de 10 colores de prioridad en Plan que fallaba en
  9 de 10.
- **El modal con menos accesibilidad de toda la app resultó ser el más crítico**: la firma digital
  que bloquea la liberación de un vehículo (Fase 3) no tenía ni trampa de foco, ni Escape, ni
  devolución de foco.
- **Dos mejoras al helper compartido `a11yDialog`** surgidas de casos reales (Fase 4: ~20 modales
  reutilizando un mismo contenedor; Fase 7: un wizard que reconstruye su ventana en cada paso) que
  terminaron beneficiando a los ~30 modales de toda la app, no solo a los módulos que las motivaron.
- **La interfaz Alpine del Panel (Fase 6) ya estaba mejor construida de lo esperado**: 27 de 28
  `@click` ya vivían sobre botones reales; solo el calendario necesitó corrección.
- **Pendiente para una ronda futura**: alternativa de teclado para el mapa de zonas de Consumibles
  (drag-and-drop sin equivalente), y la tipografía de `js/auth.js`/`js/firebase-sync.js`
  (infraestructura transversal, fuera de los 7 módulos planeados).

## v17.6 — Accesibilidad módulo Proyectos — Fase 7 de overhaul UI (2026-08-15)

Séptimo módulo migrado sobre la fundación de v17.0. Alcance: `js/projects.js` — retícula de
tarjetas/portafolio y las 6 vistas de detalle (Tabla, Kanban, Línea de tiempo, Gantt, Curva S,
Carga por responsable), más el importador de Excel/CSV/pegado.

### Mejora al helper compartido, no solo a este módulo
El importador de Excel reconstruye su ventana completa (`#pn-import-overlay`) en cada paso del
wizard (elegir archivo → mapear columnas → confirmar) — un `a11yDialog` atado a la primera
instancia quedaría apuntando a un nodo ya desmontado en el paso 2. En vez de instrumentar el
wizard con lógica especial de limpieza, se corrigió el propio `a11yDialog` compartido (`js/app.js`):
ahora comprueba `document.contains(el)` en cada tecla y se autodesactiva silenciosamente si su nodo
ya no está en el documento, sin disparar `onClose` ni robar el foco. Es un cambio aditivo y
retrocompatible que **protege a los ~30 modales de toda la app que ya usan este helper** (Fases 1-7),
no solo al importador — cualquier módulo futuro que reconstruya su overlay en pasos queda cubierto
gratis.

### Otros hallazgos
- Los indicadores de avance/vencidos/bloqueados del detalle de un proyecto (`tp-metric-val`)
  migrados a los tokens de contraste verificado.
- Un campo de texto para pegar tablas (`Ctrl+C` desde Excel/Loop) sin etiqueta recibe `aria-label`.
- Las vistas de proyecto (🗃️ Tarjetas/📊 Portafolio, 📋 Tabla/🕒 Línea de tiempo/📊 Gantt…) ya eran
  botones reales — alcanzables por teclado sin cambios.
- Los `<div onclick>` de las tarjetas de proyecto quedan cubiertos por el mismo hook de
  `a11yClickables` en `pnRender()` que se instrumentó en la Fase 6 (Proyectos comparte el
  despachador de renderizado de Datos/Panel).

## v17.5 — Accesibilidad módulo Datos/Panel — Fase 6 de overhaul UI (2026-08-15)

Sexto módulo migrado sobre la fundación de v17.0. Alcance: `js/panel.js` — Dashboard, Reportes,
Ejecutivo, Turnaround, Usuarios, Bitácora, Alertas, Inteligencia, Sistema, Calendario, Proyectos,
Regulaciones, Archivos. Es el único módulo que mezcla renderizado clásico con las 6 pestañas sobre
Alpine.js (`_pnAlpineTabs`).

### El único hueco real de teclado en Alpine: el calendario
Se revisó cada `@click` del módulo uno por uno (28 en total) para confirmar si vivía sobre un
`<button>` real o un `<div>`. **27 de 28 ya eran botones** — la interfaz Alpine de este módulo
estaba mejor construida de lo esperado. La única excepción: las celdas del calendario
(`<div @click="calendarDayClick(...)">`) no tenían equivalente de teclado. Corregido con los
modificadores nativos de Alpine (`@keydown.enter`, `@keydown.space.prevent`) y `:role`/`:tabindex`
condicionales — sin tocar la lógica de `calendarDayClick`.

### Contraste
30+ colores de estado migrados de hex fijo a los tokens verificados: severidad de alertas, matriz
de habilidades por operador, indicadores de auditoría. El badge de alertas del topbar (`#fbbf24`/
`#34d399` sobre el fondo oscuro de la barra) se verificó por separado — ya pasaba con holgura
(7.45:1 / 6.47:1), tonos elegidos correctamente desde el inicio para ese contexto oscuro.

### Teclado
Las 13 pestañas de Datos (Dashboard/Reportes/Alertas/Regulaciones + 9 en "⋯ Más") navegan con
flechas/Home/End (`a11yTablist`). Hook en `pnRender()` (mismo patrón RAF de las Fases 2-5) para las
pestañas de renderizado clásico; las pestañas Alpine no lo necesitan porque ya usan botones reales.

## v17.4 — Accesibilidad módulo Plan — Fase 5 de overhaul UI (2026-08-15)

Quinto módulo migrado sobre la fundación de v17.0. Alcance: `js/testplan.js` — Dashboard, Plan
Semanal, 🚑 Recuperación, Producción, Probados, Familias, Reglas, Historial Semanal, Calendario,
Simulador.

### Bug sistémico: paleta de prioridad P1..P10
La barra de "Test Recovery Plan" clasifica los pendientes en 10 niveles de prioridad (P1..P10),
cada uno con su color, mostrados como relleno de barra con texto blanco encima. **9 de los 10
colores fallaban contraste AA** (el más grave, `#84cc16` lima, apenas 1.98:1 — el texto blanco era
casi invisible). Solo el gris de "sin prioridad" pasaba. Se recalculó la paleta completa
programáticamente: mismos matices (mantiene la asociación visual P1=rojo…P10=gris), oscurecidos
justo hasta superar 4.5:1, verificado uno por uno.

| Prioridad | Antes | Ratio | Después | Ratio |
|---|---|---|---|---|
| P1 | `#ef4444` | 3.76 ✗ | `#eb1515` | 4.52 ✓ |
| P2 | `#f59e0b` | 2.15 ✗ | `#9e6506` | 4.86 ✓ |
| P3 | `#3b82f6` | 3.68 ✗ | `#1e6ff5` | 4.52 ✓ |
| P4 | `#8b5cf6` | 4.23 ✗ | `#8452f5` | 4.66 ✓ |
| P5 | `#10b981` | 2.54 ✗ | `#0b815a` | 4.88 ✓ |
| P6 | `#ec4899` | 3.53 ✗ | `#e0177a` | 4.59 ✓ |
| P7 | `#06b6d4` | 2.43 ✗ | `#047a8f` | 5.02 ✓ |
| P8 | `#f97316` | 2.80 ✗ | `#c35305` | 4.61 ✓ |
| P9 | `#84cc16` | 1.98 ✗ | `#54820e` | 4.59 ✓ |
| P10 (sin prioridad) | `#94a3b8` | 2.56 ✗ | `--border-strong` | 4.62 ✓ |

### Otros hallazgos
- Las tarjetas de configuración (`tpConfigBadges`, los chips de Modelo/Motor/Transmisión/Año MY/
  Regulación/Región/Tracción que aparecen en prácticamente cada tabla del módulo) tenían el texto a
  7px por defecto y 8px en sus ~8 sitios de uso — subidas al mínimo del proyecto (12px).
- 3 textos más sobre fondo claro con gris ilegible (`#94a3b8`/`#65a30d`) en el resumen "Pendientes
  esta semana" y el modal de continuidad entre Model Years — migrados a los tokens.

### Sin overlays propios
A diferencia de Consumibles (Fase 4), este módulo ya usaba `showModal()` para el 100% de sus
diálogos — no había ningún overlay artesanal que arreglar.

## v17.3 — Accesibilidad módulo Consumibles — Fase 4 de overhaul UI (2026-08-15)

Cuarto módulo migrado sobre la fundación de v17.0. Alcance: `js/inventory.js` — el módulo más
grande hasta ahora (12 pestañas: Gases, Equipos, Mtto, Captura, Predicción, Combustible, Mapa de
zonas, Gráficas, Config, Reporte, Trazabilidad).

### Un solo arreglo cubre ~20 modales
La mayoría de las altas/ediciones (Cilindro, Instrumento, Actividad de mantenimiento, Escáner de
código de barras, lectura rápida…) reutilizan un mismo contenedor (`#invModal`) que cada función
abre y cierra fijando `style.display` directo, sin pasar por una función de cierre común — tocar
cada uno habría significado editar ~20 sitios distintos. En vez de eso se observa el propio
contenedor con `MutationObserver`: cuando se hace visible se activa `a11yDialog` (trampa de foco +
Escape + devuelve el foco), y cuando se oculta — sin importar qué botón lo haya hecho — se libera
el listener. Cubre los ~20 modales con un solo bloque de código.

### Bug de contraste real encontrado
La ficha de detalle de un cilindro de gas (fecha de recepción, vigencia, trazabilidad, concentración
real, historial de eventos) tenía sus etiquetas en gris claro (`#94a3b8`, 2.56:1) sobre fondo blanco
— prácticamente invisible. Corregido a `var(--muted)` (5.90:1).

**Aviso de una corrección a medio aplicar**: al migrar ese mismo gris en bloque, dos botones de
cierre ✕ que sí viven sobre fondo oscuro quedaron con el token equivocado (`var(--muted)`, calibrado
para fondo claro, cae a 3.03:1 sobre oscuro) — detectado y revertido al valor correcto en la misma
ronda antes de cerrar el PR.

### Teclado
- Las 12 pestañas de Consumibles ya se navegan con flechas/Home/End (`a11yTablist`).
- Un solo hook en el despachador `invRender()` (mismo patrón de doble `requestAnimationFrame` que ya
  usa `cascadeInjectTooltipsDeferred`) hace alcanzables por Tab los `<div onclick>` de cualquier
  pestaña — mapa de zonas, tarjetas de equipo, filas de mantenimiento — sin tener que instrumentar
  cada función de render por separado.
- 4 campos de búsqueda sin etiqueta (escáner, instrumentos, trazabilidad, mapa de zonas) reciben
  `aria-label`.

### Alcance no cubierto en esta ronda
El mapa de zonas (arrastrar un cilindro a una posición) sigue siendo solo por mouse/dedo — no tiene
alternativa por teclado. Es una interacción nueva a diseñar (seleccionar con teclado, confirmar
destino, anunciar el resultado), no un ajuste de presentación, así que queda documentado para una
ronda futura en vez de intentarse de prisa aquí.

## v17.2 — Accesibilidad módulo Pruebas/COP15 — Fase 3 de overhaul UI (2026-08-14)

Tercer módulo migrado sobre la fundación de v17.0/v17.1. Alcance: `js/cop15.js` (Alta, Operación,
Liberación, Cola/Kanban, Historial, Consumibles — los formularios más largos y de mayor tráfico
diario de la app) y `js/signatures.js` (captura de firma digital).

### El hallazgo más importante: la firma digital no tenía NADA de accesibilidad
`sigCaptureOpen()` — el modal que se abre para capturar la firma del liberador/aprobador, un
requisito de seguridad real del proceso de doble-ciego — no atrapaba el foco, no cerraba con
Escape, y no regresaba el foco al botón que lo abrió. Es probablemente el modal más crítico de toda
la aplicación (bloquea la liberación de un vehículo) y era el que menos accesibilidad tenía.
Corregido con `a11yDialog`.

### Teclado
- Las 6 pestañas de Pruebas (1. Alta / 2. Operación / 3. Liberación / Cola / Historial /
  📦 Consumibles) ya se navegan con flechas, Home y End (`a11yTablist`), con `aria-selected` y
  `tabindex` sincronizados en cada cambio.
- El modal de edición retroactiva (Historial → 📝 Completar) usa `a11yDialog`.
- Las tarjetas del kanban de vehículos y el checklist de preacondicionamiento en lote (antes
  `<div onclick>` solo operables con mouse/dedo) ahora son alcanzables con Tab vía
  `a11yClickables`, reutilizando el helper introducido en la Fase 2.
- Campos de búsqueda/orden del kanban sin etiqueta reciben `aria-label`.

### Contraste
Más de 60 colores de estado migrados de hex fijo a los tokens verificados de v17.0 — cubre los
veredictos "✓ PASA / ✗ FALLA" del checklist de disponibilidad, los indicadores de doble
verificación (aprobador/liberador), las tarjetas del kanban por estatus, el timer de soak, y las
validaciones en tiempo real del formulario de Alta (contador de VIN, checksum, avisos). Se revisó
cada grupo de colores con el mismo cuidado que en la Fase 1/2 — texto vs. relleno vs. fondo — sin
encontrar bugs de contraste tan severos como los de HOY (v17.1); este módulo ya usaba principalmente
superficies claras de forma consistente.

## v17.1 — Accesibilidad módulo HOY — Fase 2 de overhaul UI (2026-08-14)

Primer módulo migrado sobre la fundación de v17.0, en el orden acordado (HOY primero, por ser la
pantalla más vista). Alcance: `js/app.js` — dashboard diario, "Lab Status" consolidado, backup,
buscador global, centro de notificaciones, panel de configuración de gráficos.

### Bugs de contraste reales encontrados (no solo teóricos)
Migrar los estilos inline a tokens obligó a revisar cada color en su contexto real, y salieron tres
fallos que el sistema previo nunca había expuesto porque nadie los había medido:
- **Encabezados "🏭 Lab Status" y "💾 Backup & Almacenamiento"**: `#c4b5fd` (lavanda) sobre fondo
  blanco — **1.85:1**. Resabio de un tema oscuro que ya no existe en la app (v15.5 lo eliminó por
  completo, pero estos dos colores nunca se migraron).
- **Texto de mensaje en las alertas del Lab Status**: `#e2e8f0` sobre fondo casi blanco —
  **1.18:1**, prácticamente invisible. Mismo origen.
- **Fechas y pie del buscador global de VIN**: `#475569` sobre fondo `#1e293b` (el propio buscador
  SÍ es un componente oscuro, correcto) — pero ese gris quedaba en **1.93:1** sobre su propio fondo
  oscuro. Corregido al mismo tono claro que ya usa el resto del componente (6.9:1).

### Teclado y foco
- Nuevo helper compartido `a11yClickables()` (patrón idéntico a `cascadeInjectTooltips` — barrido
  idempotente tras cada render): hace alcanzables por Tab los `<div onclick>` de tarjetas y filas de
  alerta, con un listener delegado único que activa Enter/Espacio. Se reutilizará en los 6 módulos
  siguientes en vez de reescribir esta lógica por módulo.
- El modal "➕ Nueva actividad" de HOY usa ahora `a11yDialog` (trampa de foco, Escape, devuelve el
  foco al botón que lo abrió). El buscador global de VIN y el centro de notificaciones cierran con
  Escape. `showModal()` (usado por los menús de ayuda) ya tenía trampa de foco y `role="dialog"`
  correctos desde antes — no hizo falta tocarlo.
- 11 campos sin etiqueta (`aria-label` agregado): sliders de configuración de gráficos, buscador del
  glosario, campo de nota rápida, fecha de liberación estimada.

## v17.0 — "Fundación de accesibilidad" — Fase 1 de overhaul UI (2026-08-14)

Punto de partida: se pidió llevar toda la interfaz (no solo los gráficos) a un nivel de limpieza y
cumplimiento de accesibilidad inspirado en GOV.UK, conservando la identidad de marca KIA. Medición
inicial del código: 839 declaraciones de texto por debajo de 12px, 3 408 estilos inline con hex fijo,
4 `label for=` contra 93 campos de formulario, 553 `onclick` (muchos en `<div>`, inalcanzables por
teclado), y los cuatro colores de estado (`--success`, `--warning`, `--danger`, `#94a3b8`) fallando
contraste AA tanto como texto como en botones sólidos con texto blanco. El rojo de marca KIA
(`#bb162b`, 6.44:1) sí pasaba — conservar la identidad y cumplir accesibilidad resultaron compatibles.

Esta ronda es la **Fase 1: fundación** (decisión explícita: fundación primero, luego módulo por
módulo). Sin cambios funcionales — solo presentación y accesibilidad.

### Tokens de color en tres niveles
Se reemplazan los tokens de estado fundidos (`--success`/`--warning`/`--danger`/`--info`, que se
usaban indistintamente como texto y como fondo) por tres niveles explícitos por estado —
`*-text` (≥4.5:1 sobre blanco), `*-fill` (relleno con texto blanco ≥4.5:1) y `*-bg` (tinte de
fondo con texto oscuro ≥15:1) — para `ok`/`warn`/`danger`/`info`. Los nombres viejos quedan como
alias apuntando a `*-fill` para no romper el código existente durante la migración por módulos.

### Foco de teclado, una sola definición
Había **tres** reglas `:focus-visible` compitiendo entre sí y **ocho** sitios con `outline: none`
que además ganaban la especificidad CSS sobre el foco global, dejándolo invisible en formularios de
Test Plan, firma digital y el PIN de auth. Se consolida en una sola regla con el patrón GDS
(amarillo + subrayado negro), visible sobre cualquier fondo.

### Semántica y navegación por teclado
- Las 5 pestañas raíz (`platform-bar`) y la barra inferior móvil pasan de `<div onclick>` a
  `<button role="tab">`/`<button aria-current>`, con navegación por flechas/Home/End.
- Un solo `<main>` envuelve las 6 secciones de plataforma (antes cada una llevaba su propio
  `role="main"` — problemático durante la animación de swipe entre módulos, donde ambas secciones
  quedan visibles a la vez por un instante).
- Enlace "Saltar al contenido principal", etiqueta real en el buscador global de VIN, barra de
  progreso con `role="progressbar"`.
- `<title>` corregido (decía v14.0 desde hacía varias rondas; real: 16.8) y ya no lleva número de
  versión fijo para no volver a quedar desincronizado.

### Tipografía y superficie
Escala tipográfica unificada (antes había dos compitiendo) con mínimo absoluto de 12px — las 839
declaraciones sub-12px se elevan. Se elimina el efecto glass/neumorfismo de la barra superior y las
pestañas (gradiente oscuro y opacidades bajas con contraste al límite) por bordes planos y sombras
sutiles tokenizadas.

### Helpers compartidos nuevos (`js/app.js`)
`a11yTablist`/`a11yTablistSync` (navegación de pestañas por teclado, patrón APG, reutilizado por
`switchPlatform`), `a11yDialog` (trampa de foco + Escape + devolución de foco, listo para cablear en
los modales existentes), `a11yAnnounce` (región `aria-live` única para notificaciones), y
`tokenColor`/`tokenRGB`/`tokenAlpha` — puente porque `var(--token)` no sirve dentro de Chart.js
(`backgroundColor`/`borderColor`) ni jsPDF (`setFillColor`/`setTextColor`, que exigen RGB numérico);
sin este puente, migrar el CSS habría dejado gráficos y PDFs con la paleta vieja.

### Migración de estilos inline (parcial — fundación)
`index.html` migra sus estilos inline con hex fijo a los tokens nuevos (badges de estado, chips de
alerta CRITICA/ALTA/MEDIA, panel de notificaciones, PIN de soak timer que había quedado con colores
del tema oscuro eliminado en v15.5). Se agregan clases utilitarias (`.u-chip`, `.u-tile`, `.u-row`,
`.u-section-head`, `.u-empty`, `.u-bar`) para que el markup nuevo no vuelva a nacer con estilos
inline. **La migración de los ~3 000 estilos inline restantes en `js/*.js` queda para las fases
siguientes, módulo por módulo** (HOY → Pruebas/COP15 → Consumibles → Plan → Datos/Panel →
Proyectos → CoP), junto con etiquetado de campos, `a11yDialog` en cada modal, y áreas táctiles
mínimas — sin eso todavía.

### Radix UI (nota)
Se instaló y desinstaló `@radix-ui/themes` en el curso de esta ronda: son componentes React, y el
proyecto es JS de ámbito global + Alpine.js sin framework. No se adoptó ninguna dependencia de Radix
— los valores de color de referencia se tomaron y se pegaron directo en `:root` (un `@import` de
`@radix-ui/colors` habría roto el bundle offline de un solo archivo que genera `build.sh`).

## v16.8 — "Proyectos como Project Manager completo" (2026-08-06)

El usuario pidió tres cosas sobre el módulo de Proyectos (v16.6): poder **cargar sus listas desde
Excel** para no recapturar los tableros que ya tiene, **todas las visualizaciones de un Project
Manager** que faltaran, y opinión sobre **fusionar Proyectos con el tablero tipo Monday de HOY**.
Pregunta explícita: *"¿es necesario que todas tengan un formato en específico?"* → **no**.

### Importar desde Excel, CSV o pegando — sin formato obligatorio
Lo único que se pide es una fila de encabezados. El importador la detecta, adivina qué columna es
cuál con un diccionario de sinónimos ES+EN (`PN_IMPORT_FIELDS`) y muestra una **vista previa donde
cualquier columna se puede reasignar** antes de escribir nada.

- **Tres entradas al mismo flujo**: 📄 archivo `.xlsx`/`.xls`/`.csv` y 📋 pegar (lo que copias de
  Excel/Loop llega como TSV). **SheetJS se inyecta solo al abrir el importador**, nunca en el
  arranque: la app sigue cargando igual de rápido y offline-first, y si el CDN no responde el modal
  lo explica y ofrece Pegar/CSV, que no necesitan librería.
- **Fechas**: se decide día/mes vs mes/día **con los datos** (si algún número pasa de 12 no hay
  ambigüedad) y se puede voltear con un clic viendo un ejemplo real del archivo. Las rutas con
  regex arman la cadena desde los números, sin pasar por `new Date()`, así no hay corrimiento de
  zona horaria.
- **Fusionar en un proyecto existente empata por nombre de paso**: reimportar el mismo archivo
  actualiza, no duplica. El mapeo se recuerda por dispositivo.
- Bug corregido en el camino: **"Not started"** —un estatus muy común en tableros en inglés— se
  leía como "En curso" porque "started" empataba con la regla de en-curso. Las negaciones se
  evalúan primero.

### Cuatro vistas nuevas (el detalle pasa de 3 a 6, más una cross-proyecto)
- **📌 Kanban** por estatus, con arrastre (mismo gesto táctil del mapa de gases, sirve en tablet) y
  menú de estatus por tarjeta como camino accesible.
- **👥 Carga por responsable**: barras de vencidos/bloqueados/abiertos/completados, por proyecto o
  por todos. Responde quién es el cuello de botella.
- **📈 Curva S**: acumulado comprometido vs real por semana, con veredicto en palabras ("va 20
  puntos ABAJO del plan"). La línea real **se corta en hoy** — proyectarla sería inventar avance.
- **🗂️ Portafolio**: una fila por proyecto con semáforo, avance, vencidos, bloqueados y próximo
  hito. La vista para reportar hacia arriba; exportable a CSV.

### Hitos, línea base y ruta crítica
Campos nuevos del paso, todos opcionales y retrocompatibles: `isMilestone`, `baselineTarget`,
`startDate`, `durationDays`, `dependsOn[]`.

- `pnProjectCPM` hace pasada hacia adelante y hacia atrás (ES/EF/LS/LF/holgura). **No reprograma
  las fechas capturadas** — el laboratorio las trae de su Excel y reescribirlas sería pelearse con
  su dato: se usan como ancla, y las dependencias sirven para marcar la ruta crítica y avisar qué
  pasos están **en riesgo en palabras accionables** ("Refacciones está bloqueado").
- Un **ciclo de dependencias no cuelga la vista**: se detecta (Kahn), se reporta y esos pasos
  quedan fuera del cálculo. Además el modal ya no ofrece como dependencia nada que cerraría el
  círculo, así se evita desde la captura.
- **Línea base**: congela lo comprometido; el Gantt dibuja el plan original debajo del real, y
  mover una fecha genera evento de línea de tiempo (derivado, no guardado) y queda en auditoría.

### HOY + Proyectos: conectar, no fusionar
HOY responde "¿qué hago hoy?" (feed de triaje) y Proyectos "¿cómo va esta iniciativa?" (workspace
de meses) — Monday mismo separa "My Work" de "Boards". Se mantienen separados, pero:

- El modal **➕ Actividad de HOY gana un selector de proyecto**: al elegir uno, el pendiente **nace
  como paso de ese proyecto** en vez de quedar como tarea suelta (lo que pidió el usuario).
- Una tarea suelta se puede **mover a un proyecto** con la acción 🗂️ de su fila (con tombstone,
  para que el merge entre dispositivos no la resucite).
- **Bug preexistente corregido**: los pasos de proyecto y los mantenimientos no traían `assignee`,
  y como el filtro es `!a.assignee || a.assignee === currentOp`, **"Solo míos" los dejaba pasar
  siempre** — mostraba los pendientes de los demás.

### Scroll horizontal en tablet (bug preexistente encontrado al verificar)
Midiendo el desbordamiento a 390/820/1920px salió que **a 820px —un iPad en vertical, y el
laboratorio trabaja con tablets— la página tenía 536px de scroll horizontal**, sin relación con
Proyectos: la barra superior pedía 981px y no cabía.

- El grupo **⋯ Más** solo se colapsaba en `max-width: 768px`; entre 769px y ~1400px se dibujaba
  expandido completo. El corte sube a **1400px** (en pantalla ancha no cambia nada).
- La **bottom-nav es `position:fixed` sin media query**, o sea que siempre está — pero las 5
  pestañas de la topbar solo se ocultaban por debajo de 768px, así que en tablet se veían las **dos
  navegaciones a la vez** y encima no cabían. El corte de esa regla sube de 768px a **1024px**,
  siguiendo la razón que ya estaba escrita en v15.5.
- Resultado verificado a 390 / 600 / 820 / 1024 / 1366 / 1440 / 1920 px: **0px de desbordamiento de
  página** en las 6 vistas del proyecto, el Portafolio y HOY. El Gantt y el Kanban scrollean dentro
  de su propio contenedor, como debe ser.

### Organización
El módulo se extrajo de `panel.js` a **`js/projects.js`** (convención del proyecto: un módulo, un
archivo). `panel.js` bajó de 4,361 a 3,840 líneas y conserva solo los puntos de registro.

## v16.7 — "Versión siempre visible + historial completo" (2026-08-06)

El usuario reportó que 🗂️ Proyectos (recién agregado en v16.6) no le aparecía, y de paso pidió que
el indicador de versión de la esquina fuera más visible y de verdad se actualizara, y que Datos
tuviera un historial de qué trajo cada versión — "que venga todo el histórico" — para saber
siempre exactamente en cuál está parado.

- **`APP_VERSION` estaba congelado en `'14.0'`** desde hacía varias rondas — nadie lo actualizaba
  en cada release, así que el pill del topbar nunca reflejó la versión real (v16.x) por la que ya
  iba la plataforma. Corregido a `16.7`; regla nueva documentada en "Working with this project"
  para no volver a olvidarlo.
- **Pill de versión del topbar rediseñado**: antes era texto de 10px con 40% de opacidad, casi
  invisible, y solo reaccionaba a un click si había una actualización pendiente. Ahora es un chip
  con borde y fondo (`.app-version-pill`), **siempre clickeable** — sin actualización pendiente
  lleva directo al historial completo (Datos → Sistema); con una pendiente, prioriza abrirla.
- **Nuevo "🗂️ Historial de Versiones"** en Datos → Sistema (`APP_VERSION_HISTORY` en `app.js`):
  lista TODAS las rondas de mejoras desde la fundación de la plataforma hasta la actual (marcada
  "ACTUAL" y expandida por default), cada una con fecha y 1-4 bullets de qué trajo — resumen
  curado de `CHANGELOG.md`. Estático, no depende de la reactividad de Alpine; expuesto al
  componente (`appVersion`/`versionHistory`/`appVersionInfo()`) en vez de referenciar los
  globales sueltos en el template, siguiendo el patrón del resto de `panelAlpineComponent()`.
- **Hallazgo real, fuera del código**: al revisar por qué 🗂️ Proyectos no aparecía en el
  dispositivo del usuario, se encontró que ningún workflow de GitHub Actions (`firebase-hosting-
  merge.yml`, el que despliega a producción en cada merge a `main`) corrió desde el merge de la
  ronda v16.5 (2026-08-05 21:16) — ni siquiera el workflow de preview de PRs se disparó para el
  PR de v16.6/v16.7 pese a múltiples pushes/merges. El código está correcto y mergeado a `main`;
  el bloqueo está en GitHub Actions (cuota/facturación o Actions deshabilitado a nivel repositorio
  u organización) — requiere revisión manual en la configuración de GitHub, fuera del alcance de
  este cambio de código.

## v16.6 — "Seguimiento de Proyectos (bitácora + timeline + Gantt)" (2026-08-06)

El usuario mandó tres capturas: Plan → Familias con franjas negras dentro de tarjetas blancas, un
tablero de Microsoft Loop ("Emission Cell Upgrade Monitoring") que usa **fuera de la plataforma**
para dar seguimiento a proyectos de inversión, y un Gantt de ejemplo. Pidió traer ese seguimiento
adentro — no solo mantenimiento, seguimiento general (reparaciones, proyectos de inversión,
cualquier iniciativa) — y de paso arreglar la vista rota.

- **Arreglo de Plan → Familias** (`js/testplan.js`): las franjas negras eran restos hardcodeados
  del tema oscuro eliminado en v15.5 (`#0f1826`/`#12192b`/`#e2e8f0`/`rgba(255,255,255,0.0x)`) que
  sobrevivieron en `tpRenderFamilias` y en la rejilla de la gráfica de déficit — reemplazados por
  las variables de tema (`var(--tp-dark)`, `var(--tp-text)`, `var(--tp-border)`). De paso: todo el
  bloque usaba `font-size:8px`/`9px`, por debajo del mínimo propio de la plataforma (`--fs-2xs:
  11px`); subido a 11px con `flex-wrap` para que la fila de variante no desborde.
- **Nuevo módulo Proyectos** (`js/panel.js`, pestaña `pn-projects` en Datos → ⋯ Más): seguimiento
  general con pasos, responsables, fechas y una bitácora — igual que el tablero de Loop del
  usuario, pero adentro. `pnState.projects[]` (`{..., steps[], log[]}`); `steps[]` son las filas
  capturadas (tabla tipo Loop: Paso/Responsable/Estatus/Fecha objetivo/Cumplimiento/Obstáculo);
  `log[]` son notas libres. **La línea de tiempo nunca se guarda** — se deriva mezclando `log[]`
  con los cambios de estado de los pasos (`pnProjectTimeline`), el mismo patrón que
  `v.timeline`/`g.timeline` en otros módulos. Retícula de tarjetas con progreso al entrar sin
  proyecto seleccionado; con uno seleccionado, tres vistas: 📋 Tabla, 🕒 Línea de tiempo (con caja
  para agregar notas) y 📊 Gantt semanal (mismo patrón de colspan que el Plan Maestro de 52
  semanas de v16.4). Alta de proyecto/paso con formulario corto (3 campos + "Más detalles"),
  patrón de v16.5.
- **Integraciones**: un proyecto puede ligarse a un equipo del F11 — banner "🗂️ Proyecto abierto"
  en Consumibles → Mtto (`invRenderMaint`). Los hitos (pasos con fecha objetivo) aparecen en
  Datos → Calendario (`pnProjectMilestones`). Pasos vencidos/bloqueados de proyectos activos
  entran a HOY (categoría nueva "Proyectos" en `DASH_CATS`, con check de un toque para completar)
  y a Alertas (`pnGetActiveAlerts`, fuente "Proyectos"), sin duplicarse entre ambos.
- **Hallazgo y arreglo de reactividad en Alpine (Datos)**: las pestañas de Datos que corren sobre
  Alpine (Alertas, Calendario, Usuarios, Bitácora, Sistema, Auditoría) leen `pnGetActiveAlerts()`/
  `_pnCollectCalendarEvents()` — funciones planas que tocan el `pnState` global, fuera de la
  reactividad de Alpine. Sin una propiedad reactiva de por medio, Alpine nunca detectaba que debía
  reevaluar esas vistas: un paso de Proyectos recién bloqueado (o, se confirmó, cualquier alerta
  nueva de Inventario/Mantenimiento) no aparecía en Alertas hasta recargar la página por completo,
  incluso cambiando de pestaña y regresando. `pnSave()` nunca disparaba el evento `data:saved` que
  el propio componente Alpine ya escuchaba (sí lo hacen `saveDB()` e `invSave()`) — conectado, más
  una `_dataVersion` reactiva que `activeAlerts()`/`calendarEvents()` leen para quedar bajo el
  radar de Alpine y `_bump()` avanza. Corrige la staleness para TODAS las fuentes de alerta, no
  solo Proyectos.
- **Sincronización** (`js/firebase-sync.js`): `_fbMergeProjects` mergea proyectos por id
  (gana `updatedAt`) y, dentro de cada proyecto, `steps[]`/`log[]` también por id — dos técnicos
  editando pasos distintos del mismo proyecto en dispositivos distintos no se pisan.
- **Exportación**: `pnExportProjectCSV`/`pnExportAllProjectsCSV` con encabezados idénticos al
  tablero de Loop (`Step,Responsible,Status,Target Date,Completion Date,Roadblock/Comments`),
  registrado en el Centro de Reportes.

## v16.5 — "Mapa como retícula + menos campos + sin espacio muerto" (2026-08-05)

El usuario mandó capturas de la plataforma corriendo en PC: el mapa del cuarto de gases se veía
roto (zonas de 2 slots ocupando la misma caja que zonas de 14) y el tablero de HOY tenía un vacío
blanco enorme en el centro de la pantalla. Overhaul dirigido a esos dos problemas más una pasada de
"menos campos que llenar" en los formularios de captura.

- **Mapa del cuarto de gases — de plano SVG editable a retícula responsiva**: se eliminaron ~510
  líneas de edición manual (arrastrar/redimensionar zonas, zoom, leyenda) que asignaban una caja
  fija de 200×180 a **toda** zona sin importar su número de slots — la causa real de las cajas
  vacías. `invRenderZoneMap()` reemplaza a `invRenderFloorPlan()`: cada tarjeta de zona
  (`.inv-zonemap-grid`) crece solo lo que necesitan sus slots, con objetivos táctiles reales
  (≥44px) en vez de círculos SVG de radio 12. **Hallazgo:** el sistema de arrastrar-y-soltar
  cilindros (`invInitZoneDrag`/`invDropCylinder`/`invUndoLastMove`) ya existía completo y probado,
  pero estaba huérfano — operaba sobre `.inv-zone-slot`, una clase que ningún render emitía desde
  que el mapa pasó a SVG. La retícula nueva lo reactiva sin escribir arrastre otra vez.
- **Formularios más cortos**: Cilindro, Instrumento (F11), Actividad de mantenimiento y Zona
  ahora muestran solo 2-4 campos esenciales; el resto vive en "Más detalles" (nada se perdió) con
  autollenado — zona = primera posición libre, trazabilidad/proveedor = del último cilindro dado
  de alta, marca/proveedor/frecuencia de un instrumento = heredados del último capturado del mismo
  equipo padre, semana de una actividad = la semana actual, ID de zona = siguiente letra libre.
- **Cero espacio muerto en pantallas anchas**: `.daily-dash` (HOY) no tenía `max-width` — a
  diferencia de `.tp-main`, que sí estaba topado a 1400px — así que en una laptop el tablero se
  estiraba de borde a borde dejando un vacío entre el título y los botones. Nueva variable
  `--content-max` centraliza ese ancho; el tablero de HOY y las listas de una-fila-por-elemento
  (cilindros) pasan a 2 columnas en pantallas ≥1024px en vez de dejar el ancho sobrante vacío.

## v16.4 — "Plan Maestro de Mantenimiento y Calibración (COP15-F11)" (2026-08-05)

El laboratorio formalizó el control de mantenimiento preventivo y calibración de equipos en
el formato oficial **COP15-F11 rev. 03** (Excel). Esta ronda integra ese formato completo a
la plataforma — vive dentro de Consumibles, sin módulo nuevo — para que se consulte y
actualice desde el mismo lugar donde ya vivía la calibración, con la menor interacción
posible: calibrar es dos toques (fecha + certificado), registrar un mantenimiento es un
toque (✔ Hecho).

- **Equipos y Calibración** (`Pruebas → Consumibles → 🔧 Equipos`, ahora en la barra
  principal): rediseñada con semáforo de 60 días (verde/ámbar/rojo/sin registro/no aplica),
  tiles de resumen, banner de instrumentos críticos vencidos ("identificar como NO
  OPERABLE"), filtros y agrupado por equipo padre. Botón **"✅ Calibrado"** por instrumento:
  fecha + certificado + proveedor, la próxima fecha se calcula sola (`invCalRegister`,
  `invCalStatus`, `invCalSummary` — únicas definiciones del semáforo y el resumen).
- **Migración de los 31 instrumentos existentes**: `_invMigrateF11()` fusiona los 49
  instrumentos del F11 con los 31 ya capturados en la plataforma por KMM ID → serie →
  nombre, **sin perder nada** (rellena solo campos vacíos; lo capturado en la app gana) y
  da de alta los 18 faltantes. Corre una sola vez por dispositivo (`invState.f11Seed`),
  idempotente. Se conservó el registro de equipos padre (14, `invState.assets`).
- **🛠️ Mantenimiento** (pestaña nueva junto a Equipos): vencidos y programados de esta
  semana arriba con `✔ Hecho` de un toque; Plan Maestro de 52 semanas y catálogo de
  actividades plegados abajo para consulta (`invMaintMatrix`, `invMaintCompliance` —
  reproduce exacto el Dashboard del Excel, validado: 19 mantenimientos planeados/año con
  las 3 actividades reales del catálogo).
- **Integraciones**: HOY muestra calibraciones y mantenimientos vencidos/de la semana con
  check de un toque; Panel → Alertas ahora sí dispara alertas de calibración vencida (bug
  corregido: leía el campo inexistente `eq.nextCalibration`, nunca `eq.nextCalDate` — la
  alerta jamás se había disparado) y suma mantenimiento vencido; Lab Overview resume
  % de vigencia; Plan → Disponibilidad avisa (no bloquea solo) cuando una semana tiene
  mantenimiento programado de un equipo que detiene pruebas (`asset.blocksTesting`).
- **Sincronización**: `assets`/`maintActivities`/`maintLog` se fusionan por id (gana el más
  reciente vía `updatedAt`, el historial es append-only) en vez de reemplazarse; el
  historial de calibración de un instrumento (`calHistory`) se une por fecha+certificado —
  antes una calibración registrada en otro dispositivo simplemente no se traía de vuelta.
- **Exportación/importación**: 4 CSV con los encabezados exactos del Excel oficial
  (Equipos/Calibración/Actividades/Historial) + PDF del Plan Maestro, todos desde el Centro
  de Reportes; **"📥 Importar F11"** actualiza calibraciones en bloque desde ese mismo CSV
  (empata por ID del F11 → KMM → serie, resumen y confirmación antes de escribir).

## v16.3 — "Almacén de Archivos" (2026-07-16)

Nueva pestaña **Datos → ⋯ Más → ☁️ Archivos**: un espacio compartido de 5MB (todo el
laboratorio, no por dispositivo) para subir un documento desde un equipo y bajarlo desde
otro — pensado para pasar un .zip, PDF u hoja de cálculo sin depender de USB/correo.

- **Almacenamiento — solo Firestore, sin Firebase Storage**: el archivo se convierte a
  base64 y se parte en fragmentos de <1MB guardados en una subcolección
  (`stations/KIA-EMLAB/files/{id}/chunks/{i}`); el metadato (nombre, tamaño, quién, cuándo,
  N° de fragmentos) vive en `stations/KIA-EMLAB/files/{id}`. Se descartó Firebase Storage a
  propósito: Google exige el plan de pago "Blaze" (con tarjeta) para usarlo, aunque no
  cobre bajo la cuota gratis. Firestore ya lo usa el resto de la app en el plan gratis
  "Spark" (sin tarjeta) — el Almacén reutiliza esa misma base de datos y las mismas reglas
  de sesión (`firestore.rules`, sin cambios), así que **no hay nada que desplegar
  manualmente**: queda activo en cuanto se publica el código.
- **Cuota de 5MB total** (tamaño real del archivo, no el base64 inflado): se controla en el
  cliente sumando los tamaños de los metadatos antes de subir (`fbFilesUpload`); si no
  alcanza, avisa cuántos KB quedan libres. Barra de cuota con color según % usado.
- **Formatos aceptados**: .zip, .pdf, .xls/.xlsx, .csv, .doc/.docx, .png, .jpg/.jpeg —
  validado del lado del cliente antes de intentar subir.
- **Lista en vivo**: `fbFilesSubscribe`/`onSnapshot` refleja subidas/borrados de otros
  dispositivos sin recargar; se desconecta al salir de la pestaña. Descargar reconstruye
  los fragmentos en un Blob local (`fbFilesDownload`); eliminar (con confirmación) borra
  metadato + todos sus fragmentos. Cada subida/borrado queda en `auditLog`.
- Probado con un archivo real de 1.76MB (caso de uso: carpeta de instalación del programa
  J1699 comprimida) — se parte en 4 fragmentos y se reconstruye byte a byte sin pérdida.

## v16.2 — "Conteos correctos" (2026-07-15)

El usuario reportó que en Análisis de Gap el volumen de prueba requerido (REQ) no
correspondía entre configuraciones parecidas. La causa: `tpGetRule` comparaba región y
regulación con igualdad estricta (sin trim ni mayúsculas/minúsculas) — cualquier
inconsistencia de captura hacía que TODAS las reglas específicas fallaran en silencio y el
cálculo cayera a la regla comodín. Se aprovechó para una auditoría general de variables del
Plan de Pruebas y sus consumidores cross-módulo.

- **Fix del bug reportado**: `tpGetRule` normaliza región/regulación (trim + mayúsculas) al
  buscar coincidencia; ahora expone qué regla se usó y de qué tipo (exacta/región/comodín/
  default). La celda REQ del Análisis de Gap muestra la fórmula completa al pasar el mouse
  y un punto ámbar ● cuando no hay regla específica para esa región/regulación. La pestaña
  Reglas muestra "aplica a N configs" por regla y una lista de configs sin regla específica.
- **Bug crítico corregido — HOY mostraba "0% cobertura" y "Deficit: NaN tests" siempre**:
  `renderLabDashboard` (tarjeta de riesgo de HOY/Panel) leía `tpGetAnalysis()` como si fuera
  un objeto agregado (`.totalReq`, `.totalDone`, `.coveragePct`) cuando en realidad es un
  arreglo por configuración — esos campos nunca existieron. La alerta de cobertura del plan
  nunca se disparaba.
- **Una sola definición de cobertura en toda la plataforma** (`tpCoverageSummary()`: %
  de configuraciones vigentes con su REQ cumplido): antes el badge del Plan, Datos →
  Ejecutivo y HOY calculaban 3 números distintos que nunca coincidían entre sí. El
  % por volumen de pruebas se conserva como métrica secundaria, etiquetado "pruebas
  cumplidas" para no confundirlo con la cobertura de configuraciones.
- **Configuraciones sin volumen ya no exigen una prueba mínima** ni cuentan en la
  cobertura (antes `max(1, …)` forzaba 1 prueba incluso con volumen 0, arrastrando el %
  con configuraciones retiradas).
- **Configuraciones "dormidas"** (3+ meses seguidos sin volumen planeado): aparecen en el
  Análisis de Gap con un chip "¿seguir contabilizando?" — Pausar (deja de exigir pruebas)
  o Confirmar activa. Familias muestra cuántas configs pausadas/dormidas tiene cada una.
  Los flags se preservan al re-importar el CSV.
- **Producción**: la tabla de Detalle ahora tiene scroll horizontal (antes los meses después
  de julio quedaban recortados sin aviso) y muestra cuántos meses hay cargados; la celda
  TOTAL marca con ⚠ cuando el Total_Calc del CSV no coincide con la suma de los meses
  visibles (sin perder el dato — solo avisando). El parser de encabezados de mes ahora
  acepta más formatos (espacio en vez de guión, nombre completo, año de 4 dígitos, ISO
  "2026-08") y el diff de importación lista qué meses se detectaron y qué columnas no se
  reconocieron.
- **panel.js leía campos muertos** (`tpState.plans`/`.records`, que nunca existieron en
  testplan.js): la correlación "Consumo de Gas vs Volumen de Pruebas", "Velocidad del Plan"
  y los reportes de antigüedad de datos del Plan siempre estuvieron vacíos — ahora leen
  `testedList`/`weeklyPlans`, las fuentes vivas.
- **Cache de análisis**: `tpSave()` ahora invalida también el cache de `tpGetAnalysis()`
  (antes solo el de familias) — editar una regla o pausar una configuración sin cambiar el
  conteo de configs/probadas dejaba el análisis obsoleto. Los merges/seeds de sincronización
  también invalidan correctamente.

## v16.1 — "Fix cascada EV" (2026-07-15)

El SV1m (eléctrico) no se podía dar de alta: su "regulación" es el voltaje de carga
(220V/120V), sin perfil de límites, y la cascada **ocultaba** los chips de regulaciones sin
perfil — imposible completar la configuración (mismo problema latente: BRAZIL L8 del CL4).

- **Regulaciones sin perfil ahora seleccionables** en la cascada de Alta: los EVs
  (220V/120V/EV, detectados por `_isEVRegulation`) aparecen con ⚡ y sin tono de advertencia;
  el resto con ⚠ y aviso de configurar el perfil antes de liberar emisiones (link directo a
  Datos → Regulaciones).
- **Resultado EV-consciente**: al completar una configuración eléctrica, el mensaje dice
  "⚡ Vehículo eléctrico — sin emisiones de escape" en vez del warning de perfil faltante.
- **Autorelleno de regulación vacía** (`_normalizeRegulation`): si en el catálogo (embebido o
  importado) o en el CSV del plan de producción la celda viene vacía, se rellena `EV` cuando
  el motor es eléctrico (capacidad en KW) o `N/A` visible si no — la cascada ya no se atora
  con datos incompletos y las claves de familia no divergen entre catálogo y plan.
- Los valores `220V`/`120V` existentes NO se renombran (los usan las reglas P5 EV del plan y
  el agrupamiento por familias).

## v16.0 — "Plataforma autoguiada" (2026-07-10)

Inflexión total de accesibilidad: cualquier persona nueva debe llegar a cualquier pantalla y
saber qué es, qué hacer y qué capturar, sin depender de que alguien le explique.

- **Tooltips de campo completos**: `CASCADE_TOOLTIPS` (antes solo COP15, 36 campos) ahora cubre
  los 7 módulos — decenas de campos nuevos en Alta/Operación/Liberación/Historial (COP15), plan
  semanal/recuperación/reglas/producción (Test Plan), cilindros/equipos/predicción/combustible
  (Inventario), reportes/operadores/bitácora/alertas/auditoría (Panel), validador/Control SPC
  (CoP) y el tablero de actividades (HOY). Nuevo modo de inyección vía `[data-help="clave"]`
  para títulos y encabezados sin campo de formulario asociado.
- **Banners por pestaña**: cada pestaña de cada módulo (~40 en total) explica en 1-2 líneas qué
  se hace ahí y el primer paso, con "Ver más" (tips accionables) y "Entendido ✓" (descartable
  por dispositivo, releíble desde el botón ℹ️/menú de ayuda).
- **Recorridos guiados por módulo**: el tour único de 5 pasos se volvió `TOURS` — un recorrido
  corto y específico por módulo (Hoy, Plan, Inventario, Datos, CoP, Pruebas) que se lanza solo
  la primera vez que visitas cada uno (solo escritorio) y se puede relanzar desde el botón ?.
- **Glosario del laboratorio**: ~22 términos (Soak, CoP, ETW, I-MR, Reglas de Nelson, Cpk, PSI,
  DTC, etc.) con buscador, accesible desde el menú de ayuda y desde cualquier banner.
- **Estados vacíos guiados**: predicción de inventario sin lecturas, CoP sin plan de producción
  o sin liberaciones, ahora explican por qué están vacíos y ofrecen un botón directo a la
  sección que los llena.
- **Accesibilidad ligera**: `aria-label` en los botones de icono principales (editar/eliminar de
  cilindros, equipos, tanques, zonas; acciones del tablero de HOY; chip de ETA; alarmas SPC;
  firma digital) y checkboxes del tablero.

## v15.9 — "HOY como tablero de actividades + consumo inteligente" (2026-07-09)

### 📌 HOY = tracker de actividades (estilo Monday/Asana)
La pestaña HOY dejó de ser 9 secciones con formatos distintos: ahora es UN tablero de filas
homogéneas agrupadas por categoría (Vehículos / Plan de hoy / Inventario / Calidad / Manuales),
cada fila con icono, título, chip de estado (Pendiente/En curso/Hecho/Atrasado), progreso,
responsable y botón de acción con deep-link (`dashCollectActivities`/`dashRenderBoard`, app.js):

- **Vehículos con etapa "N de 8"**: stepper visual (Alta → Recepción → Preacond → Soak → Prueba
  → Verificación → Liberación → Aprobación, `cascadeVehicleStage` en cop15.js), soak restante
  en la fila y **fecha esperada de liberación** (chip 📅 verde/ámbar/rojo): auto-estimada
  (`cascadeVehicleETA`: fin de soak, día de prueba del plan) con **override manual auditado**
  (`expected_release_set`) tocando el chip
- **Plan de hoy**: las pruebas/preacondicionamientos cuyo `testDay`/`preconDay` es HOY, con
  checkbox que marca el item del plan semanal
- **Inventario**: toma de gases del día (X/Y con progreso), captura de producción atrasada,
  gases vencidos/bajos y calibraciones con deep-link por ítem, y las alertas de consumo (abajo)
- **Calidad**: aprobaciones doble-ciego pendientes, alarmas SPC, desacuerdos críticos
- **➕ Actividad**: tareas manuales con título/categoría/responsable/fecha (`pnState.tasks`,
  sincronizadas entre dispositivos con merge por id y tombstones — `_fbMergeTasks`);
  checkbox para completar, auditadas (task_add/task_done/task_delete)
- Toggle **"Solo míos"**, contadores de pendientes por grupo, refresco vivo (data:saved con
  debounce + tick 60 s), Mi Turno compacto y Acceso Rápido se conservan
- **Soak ligado a su vehículo**: `kia_soak_timer` ahora persiste vehicleId/vin — se corrigió el
  bug latente donde un soak ajeno marcaba "soak listo" a TODOS los vehículos (getNextStep), y
  la tarjeta de soak del Panel leía un esquema que nunca se escribía (jamás aparecía)

### ⛽ Consumo inteligente: aprendizaje real + predicción viva
Antes: descuento FIJO de 50 PSI/prueba a todos los cilindros y la gasolina solo se
"fotografiaba" (nunca se descontaba). Ahora el consumo se APRENDE de la operación:

- **Aprendizaje corregido** (`invCalcConsumptionRates`): solo lecturas manuales (las lecturas
  auto del descuento envenenaban el modelo con drops sintéticos de 50); días con tipos de
  prueba mezclados se reparten proporcional a los estimados vigentes; **drop de 0 con pruebas
  = consumo cero legítimo** (antes se descartaba y el gas sin uso seguía descontando 50)
- **Modelo persistido** `invState.consumption.perType[regulación] = {gases:{fórmula:{est,n}},
  fuelL:{est,n}}` — cache determinista de usageLog+readings: cada dispositivo lo recomputa
  (al capturar lecturas, al cerrar prueba, tras pull de sync); nunca se mergea
- **Descuento por prueba APRENDIDO**: cada gas descuenta su estimado por tipo de prueba
  (fallback 50 solo sin datos); estimado 0 = no descuenta. **La gasolina ahora SÍ se descuenta
  por prueba** al tanque de la regulación (el más reciente con nivel), con lectura auto,
  registro en usageLog (`gasDeducted`/`fuelDeducted` + `cycle`) y auditoría `fuel_auto_deduct`
- **Predicción viva** (`invForecastGasNeeds`): "faltarán ~N psi de X para las M pruebas
  pendientes" en dos alcances (semana del plan / plan completo, disponible = In use + Full);
  visible como filas de alerta en HOY, tarjeta "⛽ Consumo proyectado" en Inventario y fuente
  'Consumo' en Datos → Alertas

## v15.8 — "Edición retroactiva + visión anual del plan" (2026-07-05)

### 📝 Completar datos retroactivos (Historial)
El endurecimiento del PDF (v15.7 y anteriores) dejó a los vehículos archivados ANTES del cambio
sin campos obligatorios, sin PDF y sin ninguna ruta de edición. Ahora, en Cascade → Historial:

- Botón **"📝 Completar (N)"** en cada archivado incompleto (emisiones) → modal de edición
  retroactiva agrupado por sección: **faltantes editables** (ámbar), **existentes bloqueados 🔒**
- Modificar un valor ya guardado exige **razón escrita** (botón ✏️, mín. 5 caracteres) y
  **firma digital** al guardar (`sigCaptureOpen`); solo llenar faltantes no pide firma
  (se atribuye al operador actual)
- Gases faltantes con validación en vivo (✓/✗ vs límite, % del límite, rangos plausibles);
  firmas de Liberador/Aprobador capturables retroactivamente (quedan marcadas `retro:true`)
- Todo queda asentado: `vehicle.timeline` ("Datos completados retroactivamente" con
  añadidos/modificados/razones), `testData.retroSignatures[]`, y auditoría `retro_edit`
- Botón **🕘** por vehículo: historial + control de cambios (tabla campo/antes/después/razón)
  — primera vista de timeline disponible para archivados
- Refactor interno: descriptor único `PDF_REQUIRED_FIELDS` alimenta `validatePdfCompleteness`
  y el modal (salida verificada idéntica en 6 fixtures antes/después)
- El vehículo **nunca sale de archivado** (no se re-dispara la cascada de aprobación)

### 📅 Plan de pruebas — visión anual y política por región (de la comparativa con el lab hermano)
- **Presupuesto Anual** en Plan → Dashboard: requeridas/probadas/pendiente del año vs capacidad
  restante (semanas restantes × capacidad, respeta `weekAvailability`), barra apilada del
  pendiente por prioridad P1..Pn y veredicto verde/ámbar/rojo ("¿alcanza el año?")
- **Propósito por región** al iniciar prueba desde el plan: EUROPE → COP-Emisiones, resto →
  EO-Emisiones por default (regla corporativa "COP solo Europa"); configurable en Plan → Reglas
  ("Propósito al iniciar prueba desde el plan"); el técnico siempre puede cambiarlo en Alta
- **P4 Legacy (Euro 2/3/4) y P5 EV (120V/220V)** como reglas default del Recovery (antes solo
  P1–P3); `maxTiers` default 5; migración suave que respeta reglas personalizadas
- **⏱ Última prueba por familia**: badge en Familias (verde <30d, ámbar 30–90d, rojo >90d,
  "Nunca"); evidencia de familia ordenada **más reciente primero** con fecha destacada
  ("ÚLTIMA", hace Nd) y CSV con el mismo orden

## v15.7 — "Control SPC + calidad de captura" (2026-07-03)

Mejoras adaptadas del tablero de emisiones VETS de un laboratorio hermano (Kia/Hyundai),
tras comparar ambos proyectos: se adoptó lo que no teníamos y aplicaba a nuestro flujo.

### Control SPC (nueva sub-pestaña en CoP)
- La plataforma **CoP** ahora tiene 2 sub-pestañas: **📋 Validador CoP** (igual que antes) y
  **📈 Control SPC** (`copBuildSpcHTML`, `copSpcRenderCharts` en `cop_validator.js`)
- **Carta I-MR por familia × gas** sobre los valores finales verificados de cada liberación
  (`gasResults.aprobador`, fallback `liberador`), ordenados por fecha de captura y agrupados
  con la misma llave de familia del Plan (`copVehicleFamilyKey`)
- Estadística: media; σ = MR̄/1.128; UCL/LCL = media ± 3σ; MR-UCL = 3.267·MR̄;
  **Cpk = (Límite − media)/(3σ)** con n≥8 (semáforo: ≥1.33 verde, ≥1.0 ámbar, <1.0 rojo)
- **Reglas de alarma (Nelson)**: R1 punto fuera de ±3σ · R2 corrimiento (8 seguidos del mismo
  lado) · R3 tendencia (6 en fila monótonos). Umbrales: n<4 sin límites de control;
  4–7 preliminares; ≥8 confiables
- **Panel de alarmas retráctil** (familias con n≥4, gases con límite; CO2 se grafica para
  vigilancia pero no alarma); cada alarma navega a su carta. Las alarmas también aparecen en
  **Datos → Alertas** (`pnGetActiveAlerts`, fuente "CoP SPC")
- Toggles: Zonas σ, Límite regulatorio (línea ámbar) y **% del límite** (re-escala la carta a
  porcentaje — la tendencia gas-vs-límite del proyecto hermano)
- Charts con Chart.js (`window._copSpcIChart` / `_copSpcMrChart`), puntos verde/ámbar/rojo
  según reglas disparadas; ayuda en `<details>` explicando I-MR/Nelson/Cpk

### Calidad de captura en Liberación (cop15.js)
- **% del límite** junto al veredicto: "✓ PASA · 43% del lím." / "✗ FALLA · 112% del lím."
  (antes solo booleano). También en el PDF de liberación
- **Rangos plausibles por gas** (`GAS_PLAUSIBLE_BOUNDS`): un valor fuera de rango (error de
  dedo / dato basura del analizador) marca la fila en ámbar "⚠ Valor improbable" — **avisa sin
  bloquear** (el técnico decide) y deja rastro en auditoría al guardar (`gas_fuera_de_rango`)
- **FE informativa por balance de carbono** bajo el CO2 registrado: ≈ L/100 km y mpg
  (`mpg = 8887/(CO2_g/km × 1.609344)`; no es la FE certificada). También en el PDF

### Qué NO se adoptó del proyecto hermano (y por qué)
- Desglose por fase/bolsa del ciclo: nuestro flujo captura solo valores FINALES verificados
  (decisión de diseño, ver comentario en cop15.js) — el juicio regulatorio no usa bolsas crudas
- Tema oscuro: eliminado aquí en v15.5 (tema claro único)
- Su conteo fijo de pruebas CoP (3/familia): nuestro validador secuencial R83/R154 es superior

## v15.6 — "Sync confiable + Seguridad real + Limpieza final" (2026-07-02)

Tres frentes pedidos por el usuario: que **todo dispositivo vea siempre lo último**,
**volver a tener seguridad**, y **borrar definitivamente** los módulos muertos.

### Sync siempre actualizado (causa raíz del celular vacío + versión vieja)
- **Service worker descongelado**: `sw.js` tenía `CACHE_VERSION` pegado desde el 28/abr (un build
  interrumpido dejó el literal; `build.sh` buscaba un placeholder inexistente). El SW salía
  byte-idéntico en cada deploy → los dispositivos nunca recibían actualizaciones. Ahora `build.sh`
  genera el artefacto `sw.build.js` (guard que aborta si el placeholder se pierde) y `deploy.sh`
  despliega ese artefacto versionado. **Este es el fix que recupera el celular.**
- **Auto-actualización de la PWA**: `reg.update()` al arrancar y al volver a la app; al llegar el SW
  nuevo, recarga en la ventana segura (<15 s, sin modal) o banner "Actualizar ahora"
- **Pull inicial robusto**: un dispositivo vacío siempre puede descargar (excepción de quota),
  con reintentos y feedback visible; el indicador ya no dice "conectado" con 0 datos
- **Guard anti-vaciado**: un dispositivo vacío nunca sube `{vehicles:[]}` y pisa la nube (había un
  push de semilla a los 6 s sin protección)
- **CSV de producción en vivo a todas las estaciones** (pedido explícito): el live-sync ya no
  descarta los cambios de plan; adopta `planData` + `months` del import más nuevo
- Indicador honesto ("⚠ sin datos — toca para descargar") + botón "🔄 Actualizar datos" en el menú ⋯

### Seguridad real (nube + PIN)
- **Firebase Auth + Security Rules**: `firestore.rules` versionadas — `stations/**` solo para
  sesiones Email/Password (antes: sign-in anónimo + sin reglas = workspace abierto a cualquiera con
  la URL). Login de dispositivo con contraseña del laboratorio (una vez por dispositivo)
- **Muro de PIN por operador**: SHA-256 con sal (`pinHash2`, migra los hashes de 32 bits viejos);
  lockout de 60 s tras 5 fallos; auditoría de accesos (login/login_failed/logout)
- Ver README → "Seguridad — setup una sola vez" para los pasos de consola y el orden de rollout

### Limpieza final
- **Eliminados definitivamente** `js/results.js` (Results Analyzer) y `js/approvals.js` (Power
  Automate) — fuera del build desde mayo 2026. De paso se arreglaron **2 crashes latentes**
  (`fbMergeExecute` y `fbBackupNow` usaban `raState` inexistente → el merge manual y el backup a la
  nube crasheaban). ~3,800 líneas menos + docs actualizados.


## v15.5 — "Pulir y Endurecer" (2026-07-02)

**16 commits: corrección de bugs de fondo, performance medible y UX móvil — sin módulos nuevos.**
Verificado end-to-end con 31 checks de Playwright/Chromium (arranque, XSS, timezone, CoP, audit, charts, modales, filtros, móvil 390×844).

### Seguridad y datos
- **XSS almacenado corregido**: nombres de operador, VIN y descripciones se escapan en todos los
  renders (login, picker 👤, Panel→Usuarios, Lab Overview, modal de sustitución); `authBypassForOperator`
  resuelve por índice (ya no interpola el nombre en `onclick`)
- **Fechas en hora local** (`localToday`/`localDateStr`/`parseLocalDate`): "Liberados Hoy", bitácora,
  KPI ejecutivo, buckets semanales y defaults de fecha ya no ruedan al día siguiente después de las
  ~18:00 (el lab opera en UTC−6); `tpISOWeekKey` sin corrimiento UTC
- **QuotaExceededError manejado** en `saveDB`/`tpSave`/`copPersist`: error visible en vez de fallo
  silencioso; `copSaveJudgment` ya no reporta "guardado" cuando no persistió
- **CoP: auto-llenado real** (`copResultValue`): gases por VIN desde los valores finales verificados
  de liberación/aprobación (nunca bolsas crudas); `HCNOx` = THC+NOx o el combinado EURO-2; los juicios
  se suben a la nube al guardarse (antes esperaban el ciclo completo)
- **Sync sin pérdida de datos**: `fbPullApply` mergea por elemento (reutiliza `fbMergeAnalyze/Execute`)
  en vez de reemplazar por conteo — dos altas concurrentes ya no se pierden; subcampos v15 de `tpState`
  preservados; operadores con merge por id + tombstones (los borrados no resucitan); cap del audit
  unificado (el pull ya no encoge la historia a 1000)

### Performance
- **`auditLog` en memoria** con persist/push debounced: antes cada evento re-serializaba hasta 5000
  entradas y subía el arreglo completo a Firestore; ahora ráfagas = 1 escritura + 1 subida; flush en
  `pagehide`; cap 2000 (lejos del límite de 1MB/documento)
- **Cascada de liberación coalescida**: un `tpSave` + un `invSave` por liberación (antes 2×tp + 1×inv
  por vehículo, también en batch)
- Sliders sin serialización por tick (guardan en `change`); `tpBuildFamilies` sin O(familias²);
  fuga del chart de pronóstico de gas corregida ("canvas already in use"); `renderLabOverview`
  memoizado (HOY/Panel ya no re-escanean todos los módulos por visita); timeline compactado al archivar

### UX / Estética
- **Solo tema claro**: eliminadas 242 reglas de dark mode, el auto-cambio por preferencia del sistema
  y sus parches frágiles (−44KB de CSS); font stack de sistema; tipografía mínima 11px en móvil
- **Topbar móvil de una fila**: las 5 tabs se ocultan en <768px (la bottom-nav ya navega); controles
  secundarios en menú ⋯; touch targets ≥44px; `:focus-visible` global de marca
- **Modales legacy unificados**: ESC, click-fuera, animación de entrada y retorno de foco en
  substitution/config/inv/fb (cerrar el escáner con ESC también apaga la cámara)
- Transición corta por defecto entre plataformas (sin corte seco) + scroll instantáneo;
  el filtro VIN del Historial ya no pierde el foco al teclear (`preserveFocus`);
  ripple en botones TP y shake en validaciones fallidas
- CSS deduplicado: 3 definiciones de `.skeleton` → 1, `[x-cloak]` ×2 → 1, dos `@media 1024px`
  fusionados, view-transitions muertas eliminadas

### Notas
- `results.js` y `approvals.js` son **módulos latentes**: siguen en `js/` pero están fuera de
  `index.html` y `build.sh` desde mayo 2026 (reemplazo del flujo PA/VETS por doble ciego). Esta
  versión solo silencia sus efectos colaterales (error de `raInit` en consola, push de estado
  indefinido al sync). Revivirlos o eliminarlos es una decisión de producto pendiente.

## Round 5 — (2026-03-11)

**8 improvements focused on native app experience, smart UX, and operational efficiency.**

### M1: Immersive Mode (App Nativa)
- Fullscreen toggle button (`⛶`) in header — enters Fullscreen API
- Auto-collapsing header on scroll down in immersive mode (scroll up reveals)
- Splash screen with animated progress bar during `initializeSystem()`
- Remembers immersive preference across sessions (`kia_immersive_prefs`)
- Enhanced `manifest.json` with app shortcuts (Nuevo Vehículo, Plan Semanal, Lectura Rápida)
- Syncs with ESC key / browser fullscreen exit

### M2: Smart Auto-Save (On Blur)
- Auto-saves COP15 operation form on field blur, tab switch, visibility change, and window blur
- Replaces blocking "unsaved changes" confirmation modal with silent auto-save
- Visual indicator: green "✓ Guardado HH:MM" badge with fade animation
- `saveProgress({silent:true})` mode skips button animation and toast
- Extensible engine: `autoSaveInit(module, saveFn, dirtyFn)` for any module
- `beforeunload` flushes pending changes

### M3: Contextual Smart Forms
- Progressive disclosure: accordion sections lock/unlock based on vehicle status
- Lock overlay shows "🔒 Se desbloquea en: [status]" for future sections
- Completion badges on accordion headers: "3/6 ✓" with color coding (green/yellow/gray)
- Smart defaults: "Ayer 6AM" and "Ahora" quick buttons for precond datetime
- Auto-fill from CSV_CONFIGURATIONS (ETW, target coefficients)
- Silent copy of safe fields from last same-config vehicle with inline banner notification
- Badges update in real-time via debounced input/change listeners

### M4: Micro-Animations & Visual Polish
- Animated counters on Dashboard KPIs (count-up with easeOutCubic, bounce on change)
- Staggered fade-in+slide-up for list items (kanban cards, KPI grid)
- Card hover elevation (translateY + shadow) on kanban and dashboard cards
- Confetti burst (6 CSS particles) on vehicle release
- Skeleton loading CSS (shimmer animation for placeholder content)
- Glassmorphism panel class (backdrop-filter blur)
- Status badge enter animation (scale+fade)
- Progress ring SVG builder (`buildProgressRing()`)
- All animations respect `prefers-reduced-motion`

### M5: Batch Reading Rounds (Inventory)
- "🔄 Ronda" button in readings tab launches guided one-at-a-time experience
- Fullscreen overlay: one cylinder visible with gas info, zone, concentration
- SVG sparkline of last 5 readings for instant trend visibility
- Pre-fills with last reading value; "= Igual" button for 1-tap confirmation
- Warning detection: flags >15% pressure drop from last reading
- Summary screen on completion: count, alerts, elapsed time
- Clipboard copy of round summary report

### M6: Structured Shift Report
- "🔄 Cerrar Turno" button in Panel → Bitácora generates automatic report
- Collects: vehicles in progress, pending tests, low gases, daily releases
- Visual report card with color-coded KPIs and detailed vehicle list
- Operator notes field for free-text observations
- "📋 Copiar" exports as formatted plaintext to clipboard
- `pnShowTurnoverOnLogin()` shows last report on next session (if <24h old)
- Stored in `pnState.shiftReports[]` (last 30 reports)

### M7: Unified Calendar
- New "📅 Calendario" tab in Panel module
- Monthly CSS Grid view with day cells and colored event dots
- Aggregates from 4 sources: equipment calibrations, gas depletion predictions, test plan items, vehicle releases
- Color legend: red (expired/depleted), orange (upcoming), blue (planned), green (release)
- Click any day → modal with detailed event list
- Week summary below calendar: "Esta semana: 3 calibraciones, 5 pruebas"
- Month navigation (← → Hoy)

### M8: Templates & Quick Presets
- Unified template engine in app.js: `templateSave/Apply/Delete/GetAll(module, ...)`
- COP15: "📌 Plantilla" button saves operation form as reusable template
- COP15: "📂 Mis Plantillas" opens template manager with apply/delete
- Results Analyzer: `raPresetSave/Apply()` for filter presets (groupBy, metric, dates)
- Inventory: `invDuplicateGas(id)` clones cylinder with auto-incremented control number
- Inventory: `invBatchAddGas(type, conc, real, count, zone)` creates multiple cylinders
- Auto-assigns to least-full zone when zone not specified
- Templates persisted in `kia_templates` localStorage (max 20 per module)
- Quick-access buttons via `templateRenderQuickButtons()`

---

## Round 4 — `adf638a` (2026-03-11)

**8 improvements focused on native chart tooling, cross-module intelligence, and system observability.**

### M1: Chart Config Engine (Centerpiece)
- Centralized `chartConfigGet/Set/Apply/Reset()` registry persisted to `kia_chart_configs` localStorage
- Reusable `chartConfigBuildPanel(chartId, instanceVar, opts)` generates `<details>` accordion UI with sliders/selects
- Controls: height, Y-axis min/max, point radius, border width, line tension, legend position/size, grid color/toggle, tick size/color, animation duration
- 4 color palettes: default, vivid, pastel, monochrome — applied via `chartConfigApplyColors()`
- Auto-fit button analyzes dataset to set optimal Y-axis range
- PNG export (`chartExportPNG`) and PDF export (`chartExportPDF`) per chart
- Applied to all chart instances: `ra_trend`, `ra_compliance`, `ra_spc_i`, `ra_spc_mr`, `tp_burndown`, `tp_dashboard`, `inv_*`
- Old `raChartSetHeight/SetYRange/AutoFit` functions redirected to unified system

### M2: Snapshot Undo Engine
- In-memory circular buffer (`_undoStack`, max 10 entries)
- `undoPush(module, actionLabel)` snapshots full module state as JSON
- `undoPop()` restores most recent snapshot + calls module's render function
- `showToast()` extended with optional 4th parameter (undo callback) — shows "Deshacer" button
- `Ctrl+Z` keyboard shortcut + "Deshacer Ultima Accion" in command palette
- Hooked into destructive actions: "Borrar TODAS las pruebas" (RA), "Borrar todos los registros" (TP), "Resetear inventario" (INV)

### M3: PDF Reports with Embedded Charts
- Extended `generateWeeklyStatusPDF()` to embed chart images
- Uses `chart.toBase64Image()` → `doc.addImage()` for jsPDF
- Embeds up to 4 charts: Burndown, Compliance Rate, Trend Analysis, Inventory Consumption
- Graceful fallback if charts aren't rendered

### M4: Cross-Module Global Search
- Extended `globalVinSearch()` to search across all 4 modules
- Inventory: searches gas names, equipment names, gas types
- COP15: searches configCode, model, operator
- Results: searches operator, testDescription, regulation
- Power search prefix `>` in command palette triggers `_globalCrossSearchForPalette(q)`
- Results shown as command palette entries with module badges

### M5: Cross-Module Intelligence Panel
- New "Inteligencia" tab in Panel module
- **Correlation 1**: Gas Consumption vs Test Volume — weekly bar+line chart (dual Y-axis)
- **Correlation 2**: Fail Rate vs Gas Age — grouped bar chart by age bucket (<30d, 30-90d, >90d)
- **Correlation 3**: Plan Velocity vs Pipeline Load — bar chart per plan
- Summary stats grid: total tests, vehicles, gas cylinders, fail rate
- File: `js/panel.js` — functions: `pnRenderIntelligence()`, `_pnIntelRenderCharts()`

### M6: Results Comparison Side-by-Side
- Compare any two tests from RA detail view
- Two-column layout with color-coded differences (green = better, red = worse)
- Radar chart overlay when >= 3 comparable numeric fields
- Reference line at 100% (regulatory limit) on radar chart
- Uses `raRenderCompare()` function

### M7: Entity Notes System
- `noteAdd/Get/Delete/Count()` functions with `kia_entity_notes` localStorage key
- `noteBuildButton(entityType, entityId)` returns HTML button with badge count
- `noteShowModal()` opens modal with notes list + text input
- Added to COP15 vehicle timeline and RA test detail view
- Notes stored as `{id, text, ts}` arrays keyed by `entityType:entityId`

### M8: System Health Monitor
- New "Sistema" tab in Panel module
- **Storage breakdown**: per-module byte count with progress bar (vs 5MB limit)
- **Data aging table**: counts per module by age bucket (30-60d, 60-90d, >90d)
- **Purge tools**: delete old data by module with confirmation dialog
- **Performance metrics**: localStorage key count, DOM nodes, JS heap memory, active Chart.js instances
- File: `js/panel.js` — functions: `pnRenderSystemHealth()`, `_pnFormatBytes()`, `_pnMeasurePerformance()`, `pnPurgeOldData()`

---

## Round 3 — `5335591`

**9 cross-discipline improvements: PWA, accessibility, security, performance, data integrity, motion, print, onboarding.**

- Progressive Web App (service worker + manifest)
- ARIA labels and keyboard navigation
- Content Security Policy headers
- Lazy rendering and virtual scrolling for large lists
- Data integrity validation on load
- `prefers-reduced-motion` support
- Print stylesheet optimization
- Interactive onboarding tour
- Safe parse wrappers for JSON

---

## Round 2 — `59427cc`

**10 heavyweight functional improvements.**

- SPC I-charts and mR-charts for statistical process control
- Cpk/Ppk process capability indices with regulatory limits
- Burndown chart for test plan progress
- Weekly prediction engine with inventory sufficiency checks
- Visual cascade tree for COP15 vehicle flow
- Enhanced timeline with filtering
- Gas consumption trend analysis
- Equipment barcode/QR code generation and scanning
- Shift log and operator management panel
- Automated alert system with configurable thresholds

---

## Round 1 — `383d1c3`

**10 UX improvements.**

- Clipboard copy for VIN and test data
- Kanban-style board for test plan status
- Soak timer with browser notifications
- Toast notification system
- Command palette (Ctrl+K)
- Chart.js integration with zoom plugin
- Outlier detection in results
- Operation transparency log
- Lab zone map
- Compact/detailed view toggle

---

## Pre-Round (Foundation)

- Core COP15 vehicle registration workflow
- Basic test plan manager
- Results entry and storage
- Lab inventory tracking (gas, fuel, equipment)
- CSV configuration import
- Firebase sync layer (optional)
- PDF report generation with jsPDF
- Digital signatures with signature_pad
