// Ficha técnica de las comunicaciones del gemelo. Fuente: «Comunicación MQTT por Node-RED: gemelo digital MEVKRA»
// (Pablo Arcila, corte del 1 de diciembre de 2026), generado de los flujos de entrega del portátil 1 y del portátil 3.

export const CIFRAS = [
  ['20', 'suscripciones del portátil 1: los tópicos de mando y tres comodines del robot'],
  ['123', 'tags del PLC que se leen y salen al broker'],
  ['24', 'tags del PLC que se escriben'],
  ['6', 'conexiones EtherNet/IP al PLC, cada una con su ciclo'],
  ['9', 'funciones de Node-RED, repartidas en 24 nodos'],
];

export const BROKER = [
  ['URL', 'ws://mqtt-dashboard.com:8000/mqtt'],
  ['Protocolo', 'MQTT 3.1.1 sobre WebSocket (protocolVersion 4)'],
  ['Por qué WebSocket', 'la red de la UNAL bloquea el puerto 1883'],
  ['Keepalive · sesión limpia', '60 s · sí'],
  ['Client ID', 'automático'],
  ['TLS · usuario y clave', 'no · no (broker público)'],
  ['Raíz de los tópicos', 'MEVKRA/ para la línea y APM_ROBOT/ para el robot'],
  ['Regla de la red', 'ningún portátil se comunica directamente con otro: todo pasa por el broker. Solo el portátil 1 accede al PLC'],
];

export const MANDO = [
  ['MEVKRA/NX/Boton_Reposo', 'Boton_Reposo', 'BOOL', 'pulso: solo pasa el 1', 'principal'],
  ['MEVKRA/NX/Boton_Arranque', 'Boton_Arranque', 'BOOL', 'pulso: solo pasa el 1', 'principal'],
  ['MEVKRA/NX/Boton_Paro', 'Boton_Paro', 'BOOL', 'pulso: solo pasa el 1', 'principal'],
  ['MEVKRA/NX/Receta_Cajas_Hora', 'Receta_Cajas_Hora', 'DINT', 'entero: redondea y descarta lo no numérico', 'principal'],
  ['MEVKRA/NX/Banda_Llenadora_Velocidad_Consigna', 'Banda_Llenadora_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_Indice_Velocidad_Consigna', 'Banda_Indice_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_BC311_Velocidad_Consigna', 'Banda_BC311_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_BC312_Velocidad_Consigna', 'Banda_BC312_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_BC313_Velocidad_Consigna', 'Banda_BC313_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_Producto_U312_Velocidad_Consigna', 'Banda_Producto_U312_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Banda_Producto_U313_Velocidad_Consigna', 'Banda_Producto_U313_Velocidad', 'DINT', 'entero', 'principal'],
  ['MEVKRA/NX/Puerta_Llenadora_Cerrada_Consigna', 'Puerta_Llenadora_Cerrada', 'BOOL', 'nivel: pasa 0 y 1', 'principal'],
  ['MEVKRA/NX/Puerta_Encajonadora_Cerrada_Consigna', 'Puerta_Encajonadora_Cerrada', 'BOOL', 'nivel', 'principal'],
  ['MEVKRA/NX/Puerta_Cerradoras_Cerrada_Consigna', 'Puerta_Cerradoras_Cerrada', 'BOOL', 'nivel', 'principal'],
  ['MEVKRA/NX/Paro_Emergencia_Consigna', 'Paro_Emergencia', 'BOOL', 'nivel', 'principal'],
  ['MEVKRA/NX/Linea_U311_Elegida … U313', 'Linea_U311_Elegida … U313', 'BOOL', 'nivel; máximo dos líneas, las decide el PLC', 'selección de líneas'],
];
export const MANDO_NOTA = 'Los botones son pulsos: el SCADA manda 1 y el PLC los vuelve a 0. Velocidades, puertas y paro de emergencia van por <tag>_Consigna para no hacer lazo con la lectura del mismo tag. Los tópicos de selección de líneas los manda el SCADA del compañero; el SCADA del portátil 3 no los publica.';

export const LECTURA = [
  ['Estado de la línea', 2, 'BOOL, DINT', 'al cambiar'],
  ['Sensores', 27, 'BOOL', 'al cambiar; los de la toma también salen como DI del robot'],
  ['Actuadores', 23, 'BOOL', 'al cambiar'],
  ['Velocidad de bandas (mm/s)', 8, 'DINT', 'al cambiar'],
  ['Paso de cada máquina', 7, 'DINT', 'al cambiar'],
  ['Contadores', 5, 'DINT', 'al cambiar'],
  ['Estado interno (enclavamientos)', 6, 'BOOL, DINT', 'al cambiar'],
  ['Seguridad del operador', 7, 'BOOL', 'al cambiar'],
  ['Ejes: posición medida', 11, 'REAL', '1 mm de resolución y como máximo cada 500 ms'],
  ['Ejes: destino y velocidad', 22, 'DINT', 'al cambiar'],
  ['Robot en NX (grados)', 5, 'BOOL, REAL', '0,1° de resolución y como máximo cada 500 ms'],
] as const;
export const LECTURA_NOTA = 'Todos salen en MEVKRA/NX/<tag>, retenidos y con QoS 0: quien se conecta recibe al instante el último valor. MEVKRA/NX/Estado_PLC sale cada 5 s con {"estado":"online"} o el error de la conexión, y la «memoria de valores» republica todos los tags cada 60 s.';

export const ROBOT = [
  ['APM_ROBOT/J1 … J4', 'RobotStudio', 'gateway', 'grados; J4 es la muñeca (eje 6 en NX) y a J1 se le suman 180°', '≈ 1 Hz o más · sin retención'],
  ['APM_ROBOT/Gripper', 'RobotStudio', 'gateway', 'true / false; ya no se escribe en el PLC: la caja se retira de la escena al contacto de la pinza', 'cada 0,5 s'],
  ['APM_ROBOT/DI_VASOS', 'gateway', 'RobotStudio', '1 = caja en la toma de U311 (Sensor_Robot_U311)', 'al cambiar y cada 1 s'],
  ['APM_ROBOT/DI_BOTEL', 'gateway', 'RobotStudio', '1 = caja en la toma de U312', 'al cambiar y cada 1 s'],
  ['APM_ROBOT/DI_POTES', 'gateway', 'RobotStudio', '1 = caja en la toma de U313', 'al cambiar y cada 1 s'],
  ['MEVKRA/NX/Sensor_Robot_U31x', 'gateway', 'SCADA', 'copia de los DI', 'al cambiar · retenido'],
  ['MEVKRA/ABB/Estado', 'portátil 2', 'SCADA', 'RUNNING / STOPPED', 'retenido'],
  ['MEVKRA/ABB/Comando', 'SCADA', 'portátil 2', 'START o STOP', 'QoS 1 · sin retención'],
];

export const ETHIP = [
  ['Sensores de toma del robot', '101 ms', 3, 0],
  ['Lectura de seguridad', '200 ms', 4, 0],
  ['Robot ABB (escribir)', '50 ms', 0, 6],
  ['Robot ABB (leer)', '200 ms', 5, 0],
  ['Selección de líneas (escribir)', '200 ms', 0, 3],
  ['Principal · EmuLogix ranura 2', '200 ms', 111, 15],
] as const;
export const ETHIP_POR_QUE = [
  'El nodo lee el grupo entero: un tag que no exista en el PLC interrumpe toda la conexión (error 30). Lo nuevo, como el robot, los sensores de toma y la selección de líneas, va por conexiones propias.',
  'En la misma conexión, el «eth-ip in» no ve lo que escribió el «eth-ip out»: las puertas y el paro de emergencia se leen por la conexión de seguridad.',
  'Los sensores de toma van a 101 ms y la escritura del robot a 50 ms, para que el robot de NX siga a RobotStudio sin retraso; a 200 ms presentaba retraso.',
];

export const FUNCIONES = [
  ['a BOOL', 3, 'Botones de reposo, arranque y paro: solo deja pasar el 1.'],
  ['a DINT', 8, 'Receta y siete velocidades: redondea y descarta lo que no es número.'],
  ['a nivel', 7, 'Puertas, paro de emergencia y selección de líneas: pasa 0 y 1.'],
  ['limitar posiciones', 1, 'Redondea a 1 mm (robot 0,1°) y publica como máximo cada 500 ms, siempre el último valor.'],
  ['memoria de valores', 1, 'Guarda el último valor de cada tag y republica todo cada 60 s.'],
  ['estado PLC', 1, 'Une el estado del nodo EtherNet/IP y un latido de 5 s en MEVKRA/NX/Estado_PLC.'],
  ['ángulos ABB → PLC', 1, 'Calibra con la tabla CAL, limita cada eje a su rango y escribe como máximo cada 100 ms; si pasan 3 s sin datos, Robot_Enlace_ABB = 0.'],
  ['APM_ROBOT/Gripper', 1, 'Quedó sin salida a propósito: la caja ya no viaja con la pinza.'],
  ['sensores de toma → DI', 1, 'Publica DI_VASOS, DI_BOTEL y DI_POTES al cambiar y cada segundo, y una copia retenida para el SCADA.'],
] as const;

export const CAMINOS = [
  ['Botón', 'SCADA valida → MEVKRA/NX/Boton_* = 1 → «a BOOL» → eth-ip out → PLC', 'el PLC lo usa y lo vuelve a 0; arrancar exige reposo, PLC online y Seguridad_OK'],
  ['Receta', 'SCADA → Receta_Cajas_Hora → «a DINT» → rutina Receta del PLC → MEVKRA/NX/Receta_Activa', 'solo 756, 900, 1044, 1188, 1333 o 1477 cajas/h'],
  ['Velocidad de banda', 'SCADA → Banda_*_Velocidad_Consigna → «a DINT» → Banda_*_Velocidad', 'el SCADA acepta enteros de 50 a 1.000 mm/s; el gateway no valida'],
  ['Puerta o paro de emergencia', 'SCADA → …_Consigna → «a nivel» → tag BOOL, leído por la conexión de seguridad', 'si se pierde Guardas_OK, el PLC dispara la seguridad'],
  ['Lectura de un tag', 'PLC → eth-ip in → MEVKRA/NX/<tag> retenido + memoria de valores', 'la memoria republica todo cada 60 s'],
  ['Posición de un eje', 'PLC → eth-ip in → «limitar posiciones» → MEVKRA/NX/<eje>_Posicion', '1 mm (robot 0,1°), como máximo cada 500 ms'],
  ['Ángulos del robot', 'APM_ROBOT/J1…J4 → «ángulos ABB → PLC» → Robot_J*_ABB → rutina Robot_ABB → Robot_J*_NX → OPC → NX', 'calibra, limita y escribe cada 100 ms como máximo'],
  ['Caja en la toma', 'S_Robot_U31x (NX) → OPC → Sensor_Robot_U31x → eth-ip in (101 ms) → APM_ROBOT/DI_*', '1/0 al cambiar y cada 1 s, sin retención'],
];

export const CALIBRACION = [
  ['J1', 'J1 · desfase +180°', '−180 a 180'],
  ['J2', 'J2 · igual', '−42 a 85'],
  ['J3', 'J3 · igual', '−20 a 120'],
  ['J6 (muñeca)', 'J4', '−300 a 300'],
];

export const SCADA_ORDENES = [
  ['Reposo', 'MEVKRA/NX/Boton_Reposo', 'rechaza si la línea está produciendo'],
  ['Arranque', 'MEVKRA/NX/Boton_Arranque', 'pide reposo previo, PLC online y Seguridad_OK'],
  ['Paro', 'MEVKRA/NX/Boton_Paro', 'siempre'],
  ['Receta', 'MEVKRA/NX/Receta_Cajas_Hora', 'solo las seis recetas; espera Receta_Activa'],
  ['Velocidad de banda', 'MEVKRA/NX/<banda>_Velocidad_Consigna', 'banda de la lista y entero de 50 a 1.000 mm/s (I-11)'],
  ['Puerta de guarda', 'MEVKRA/NX/Puerta_*_Cerrada_Consigna', 'solo 0 o 1'],
  ['Paro de emergencia', 'MEVKRA/NX/Paro_Emergencia_Consigna', 'solo 0 o 1; funciona también en «Solo ver»'],
  ['START / STOP del robot', 'MEVKRA/ABB/Comando', 'siempre; avisa si no llegan datos del ABB'],
];
export const VELOCIDADES = [['Llenadora', 550], ['Índice', 500], ['BC311', 700], ['BC312', 350], ['BC313', 350], ['Producto U312', 200], ['Producto U313', 150]] as const;
export const ALARMAS = [
  ['COM', 'Estado_PLC distinto de online o sin noticias por más de 15 s', 'P1'],
  ['COM_ABB', 'más de 15 s sin mensajes en MEVKRA/ABB/#', 'P2'],
  ['Datos viejos', 'produciendo y más de 30 s sin ningún mensaje de MEVKRA/NX/', '—'],
];

export const SECUENCIAS = [
  ['Arrancar la línea', ['Estado_PLC online', 'SCADA publica Boton_Reposo = 1', 'el PLC pone los pasos en reposo', 'SCADA publica Boton_Arranque = 1', 'el PLC pone Produciendo = 1', 'llega MEVKRA/NX/Produciendo = 1, retenido']],
  ['Cambiar de receta', ['SCADA publica Receta_Cajas_Hora = 900', 'el PLC mueve las seis velocidades de la llenadora', 'llega Receta_Activa = 900']],
  ['Abrir una puerta', ['SCADA publica Puerta_Llenadora_Cerrada_Consigna = 0', 'el PLC pierde Guardas_OK', 'Disparo_Seguridad = 1', 'Produciendo = 0', 'para volver: Consigna = 1, reposo y arranque']],
  ['Paletizar una caja', ['NX ve la caja en la toma', 'Sensor_Robot_U311 = 1', 'APM_ROBOT/DI_VASOS = 1', 'RobotStudio corre la rutina y publica J1…J4', 'NX mueve el robot', 'la pinza toma la caja y esta se retira de la escena', 'DI_VASOS = 0 y el almacén avanza la siguiente']],
  ['Se cae RobotStudio', ['3 s sin ángulos', 'Robot_Enlace_ABB = 0', 'el PLC deja de copiar a Robot_J*_NX', 'el robot de NX se queda quieto', 'a los 15 s el SCADA levanta COM_ABB']],
] as const;

export const ARRANQUE = ['RSLinx abierto', 'sc start "EmuLogix 5868 Slot2"', 'PLC en Rem Run', 'Node-RED', 'NX conectado por OPC'];
export const PROBLEMAS = [
  ['Si el PLC queda en Program', 'ir en línea, descargar Linea_Yogures.ACD y pasar a Rem Run.'],
  ['Un reload completo de Node-RED', 'interrumpe la conexión principal (SCAN_GROUP). Se corrige con un deploy de tipo «nodos» y cambiando el ciclo de la conexión; por eso en operación quedaron en 201 ms.'],
  ['Tags BOOL nuevos en el PLC', 'se crean en línea con el diálogo New Tag de Studio 5000: la tabla Edit Tags los crea como DINT.'],
  ['30 de noviembre', 'la U311 se detuvo porque un tercero publicó velocidades bajas en los tópicos _Consigna del broker público. Si la línea se detiene, lo primero es comparar las velocidades del PLC con las normales. Mejoras posibles, no hechas: broker propio o con clave, y que el gateway también valide rangos.'],
];
