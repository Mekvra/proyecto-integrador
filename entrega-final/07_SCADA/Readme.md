# SCADA HP-HMI de la línea de yogures


El presente SCADA de la línea de yogures, el cual fue desarrollado en Node-RED con Dashboard 2.0 siguiendo la norma ISA-101 (HP-HMI), en donde la idea principal es que el operador vea de forma rápida el estado de la línea y del robot de paletizado, reconozca las alarmas y pueda dar órdenes a la planta sin tener que estar revisando cada señal una por una. Asi mismo, el SCADA no controla directamente las máquinas, es decir, el control real lo hacen el PLC (simulado en NX) y el robot ABB (simulado en RobotStudio), el SCADA lo que hace es recibir las señales de ambos por MQTT, procesarlas, mostrarlas en pantalla y enviar las órdenes del operador por el mismo medio.

## 2. Archivos

| Archivo | Para qué sirve |
|---|---|
| [`SCADA-Linea de Yogures.json`](SCADA-Linea%20de%20Yogures.json) | El flujo completo de Node-RED, es el que se importa. |
| `Vistas SCADA\` | Capturas de las pantallas principales del SCADA (vista general, envasado, mando y alarmas). |
| `README.md` | Este documento. |

## 3. Requisitos e instalación

- Node-RED 5.0.9 o superior.
- Paleta `@flowfuse/node-red-dashboard` (Dashboard 2.0), se instala desde *Manage palette*.
- Conexión a internet, dado que el broker MQTT es público (`ws://mqtt-dashboard.com:8000/mqtt`).

Para ponerlo a funcionar:

1. Abrir Node-RED en `http://localhost:1880`.
2. Menú → *Import* → seleccionar el JSON → *Import*.
3. Dar *Deploy*.
4. Abrir el Dashboard en `http://localhost:1880/dashboard`.

Si los portátiles de NX y RobotStudio no están publicando, el SCADA igual abre, pero muestra los equipos con la "✕" de pérdida de comunicación, lo cual es normal.

## 4. Cómo está organizado el flujo

Todo el SCADA está en una sola pestaña de Node-RED, la cual se ordenó de izquierda a derecha en cuatro columnas con el fin de que se pueda seguir el recorrido de un dato a simple vista:

1. **Entradas MQTT:** un nodo `mqtt in` para NX (`MEVKRA/NX/#`), otro para el robot (`APM_ROBOT/#`), el `inject` "tick 1 s" y el `link in` que recibe las órdenes de las pantallas.
2. **Núcleo:** un solo nodo `function` en donde está toda la lógica, además de los nodos que leen el CSV cuando se pide un día del histórico.
3. **Salidas:** el `mqtt out` de órdenes, turno y OEE, el latido cada 5 s y el nodo `file` que escribe el histórico CSV.
4. **Pantallas HMI:** los nodos `ui-template` de cada pantalla del Dashboard.

## 5. Recorrido de un dato

Para entender cómo funciona debemos tener presente que el núcleo solo responde a dos cosas, al tick de cada segundo y a las órdenes del operador, siendo así:

1. NX o RobotStudio publican una señal, por ejemplo `MEVKRA/NX/Produciendo = true`.
2. El `mqtt in` la recibe y la pasa al núcleo, el cual guarda el valor en su estado `S` y anota el evento en la bitácora si cambió algo importante, pero no responde nada, esto con el fin de no refrescar las pantallas cientos de veces por segundo.
3. Cada segundo llega el tick, en donde el núcleo revisa alarmas e interlocks, acumula tiempos y OEE, guarda una muestra del histórico cada 5 s y arma el mensaje `estado` que va a todas las pantallas.
4. Cuando el operador pulsa un botón, la pantalla manda `{topic: 'cmd', payload: {accion, ...}}`, el núcleo revisa si la orden se puede hacer y, si es así, la publica por MQTT y le responde al operador con un mensaje.

## 6. El núcleo

El núcleo es el nodo más importante del flujo, dado que es el que toma todas las decisiones. Se lee de arriba hacia abajo y está dividido por bloques:

- **Configuración:** constantes que se pueden ajustar sin tocar la lógica, tales como tópicos, recetas, tiempos de supervisión, nombres de las señales del robot, estibas y máquinas.
- **Estado `S`:** se guarda en el contexto del flujo, por lo cual sobrevive entre mensajes y entre Deploys (no a un reinicio de Node-RED). Allí están los últimos valores de cada tag, las alarmas, la bitácora, el histórico, el turno, el OEE y el estado de la celda del robot.
- **Indicadores (KPI):** cajas por hora, ciclo de la llenadora, cajas paletizadas, cajas sin paletizar y estado de cada estiba.
- **OEE:** se calcula a partir de la disponibilidad, el rendimiento y la calidad, en donde la calidad es aleatoria entre 0,85 y 1,00 dado que NX no simula rechazo. Se publica cada 10 s.
- **Alarmas (ISA-18.2):** la lista `DEF` tiene cada alarma con su prioridad (P1 a P4), causa, consecuencia, acción y la condición que la activa. Cada alarma pasa por activa, reconocida y normalizada antes de irse al archivo.
- **Interlocks:** la lista `IL` funciona igual que las alarmas, pero describe los bloqueos, es decir, qué impide, qué protege y en dónde vive el bloqueo (PLC, SCADA o RobotStudio).
- **Entradas:** interpretan las señales de NX y del robot (pinza, puerta de la celda, solicitudes de acceso a las estibas, estibas llenas).
- **Órdenes:** el objeto `ORDENES` tiene una función por acción (arranque, paro, receta, línea, banda, STOP del robot, reconocer, turno), cada una valida y deja lo que hay que publicar.

El núcleo tiene 4 salidas: el **estado** para las pantallas, los mensajes **MQTT**, la fila del **CSV** y el **histórico** en memoria para las tendencias.

## 7. Pantallas del Dashboard

Las pantallas siguen el estilo de alto rendimiento (HP-HMI), en donde el gris es lo normal y el color solo aparece cuando hay algo que atender (amarillo para P3 y P4, rojo para P1 y P2).

| Pantalla | Qué muestra |
|---|---|
| Vista general | Indicadores, OEE, estado del proceso por línea, seguridad e interlocks. |
| Envasado | Mímico de la línea U311 con máquinas, bandas y niveles. |
| Detalle | Paso, sensores y actuadores de cada máquina. |
| Robot | Mímico del robot U341 con las 3 bandas, las 3 estibas y la puerta de la celda. |
| Control | Turno, modo, arranque, paro, recetas, líneas y mando del robot. |
| Alarmas | Alarmas vigentes, archivo y bitácora. |
| Tendencias | Gráficas de los últimos 120 min. |
| Históricos | Tabla del CSV de cualquier día. |
| Reporte | Resumen del turno. |

Respecto a las órdenes, paro, paro de emergencia, STOP del robot y reconocer alarmas se pueden hacer siempre, mientras que el resto pide tener el turno tomado y estar en modo Mando.

## 8. Comunicación MQTT

| Tópico | Sentido | Contenido |
|---|---|---|
| `MEVKRA/NX/...` | NX → SCADA | Señales del PLC y órdenes del SCADA (`Boton_*`, `*_Consigna`). |
| `APM_ROBOT/...` | Robot ↔ SCADA | Ejes, pinza, estibas, celda, accesos y STOP. |
| `MEVKRA/SCADA/Estado` | SCADA → MES | `online` / `offline` (retenido, con last will). |
| `MEVKRA/SCADA/Latido` | SCADA → MES | Cada 5 s, para saber que el SCADA sigue vivo. |
| `MEVKRA/SCADA/Turno` | SCADA → MES | Operador, desde cuándo y modo (retenido). |
| `MEVKRA/SCADA/OEE` | SCADA → MES | OEE de la línea y por equipo, cada 10 s. |

## 9. Histórico CSV

Cada 5 s se guarda una fila en `SCADA_historico/SCADA_historico_linea_AAAA-MM-DD.csv`:

```
fecha_hora;cajas_U311;produciendo;receta;cajas_h_equivalentes;ciclo_llenadora_s;alarmas_activas;cajas_paletizadas;paletizado_cajas_h_eq;cajas_sin_paletizar;estibas;cajas_U312;cajas_U313
```

Para consultarlo se elige el día en la pantalla Históricos, en donde el switch "¿pide CSV?" manda la petición a los nodos "Archivo del día pedido", "Leer CSV" y "Convertir CSV a tabla", y la tabla vuelve solo a esa pantalla.

## 10. Vista HP-HMI

En la carpeta `Vistas SCADA` se encuentran las capturas de las pantallas principales, con el fin de que se pueda ver cómo luce el SCADA sin tener que importarlo en Node-RED. En ellas se puede observar la idea del HP-HMI, en donde todo está en tonos grises cuando la línea opera normal y el color solo aparece en las alarmas y en los LEDs de estado, además de ello las pantallas tienen una apariencia clásica tipo Windows Me con pestañas fijas en la parte superior, lo cual hace que los controles se reconozcan fácilmente y que el operador siempre sepa en qué pantalla está.

| Imagen | Qué muestra |
|---|---|
| `ventana general.jpeg` | Vista general con los indicadores, el OEE, el estado del proceso por línea y la seguridad. |
| `Mimico linea de envasado.jpeg` | Mímico de la línea U311 con las máquinas, las bandas y las barras de nivel. |
| `ventana de mando.jpeg` | Pantalla de control con el turno, el modo, las recetas y el mando del robot. |
| `ventana de alarmas.jpeg` | Alarmas vigentes con su prioridad, el archivo y la bitácora. |

### Vista general

![Vista general del SCADA](Vistas%20SCADA/ventana%20general.jpeg)

### Mímico de la línea de envasado

![Mímico de la línea de envasado](Vistas%20SCADA/Mimico%20linea%20de%20envasado.jpeg)
