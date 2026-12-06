# ISA-88: Producción por lotes

Modelo ISA-88 de la planta láctea de **Lácteos Altos de Teusacá**.

**Responsables:** Luis Alberto Mendoza (líder de automatización) y Janan Libardo Carreño (líder de instrumentación y software).

**Línea desarrollada en detalle:** yogurts (fresa, natural y griego). Quesos y leche UHT se modelan con el mismo método y con el detalle necesario para la planta completa.

## Documentos

| Documento | Pregunta que responde | Contenido |
|---|---|---|
| [`modelo-fisico/modelo-fisico.md`](modelo-fisico/modelo-fisico.md) | ¿Con qué produzco? | Empresa, sitio, áreas, celdas de proceso, unidades con su capacidad, módulos de equipo y módulos de control (tags de los P&ID) |
| [`modelo-procedimental/modelo-procedimental.md`](modelo-procedimental/modelo-procedimental.md) | ¿Qué acciones ejecuto? | Modelo de proceso, procedimientos de las tres líneas y del tronco común, operaciones y fases con sus parámetros, estados y modos, recursos compartidos |
| [`Recetas_y_procesos_planta.pdf`](Recetas_y_procesos_planta.pdf) | ¿Qué producto fabrico y con qué especificación? | Fórmulas, procedimientos, parámetros, PCC y equipos de los nueve productos de las tres líneas |
| [`recetas-maestras/`](recetas-maestras) | ¿Cómo se hace cada uno de los nueve productos? | Una receta maestra completa por referencia (encabezado, fórmula, equipos, procedimiento con fases y valores, especificación y PCC), cada una con su diagrama de procedimiento |
| [`diagrama_tronco_comun.md`](diagrama_tronco_comun.md) | ¿Cómo se conectan las líneas? | Tronco común y las tres ramas de producto con sus unidades |

## Cómo encajan las piezas

```mermaid
flowchart TD
    MP["Modelo de proceso<br/>qué le pasa al producto"] --> RG["Receta general<br/>sin equipos"]
    RG --> RS["Receta de sitio<br/>normativa colombiana"]
    RS --> RM["Receta maestra<br/>una por referencia"]
    MF["Modelo físico<br/>unidades y módulos"] --> RM
    PR["Modelo procedimental<br/>procedimientos y fases"] --> RM
    RM --> RC["Receta de control<br/>un lote concreto"]
    RC --> EJ["Ejecución del lote<br/>hoy: orden impresa y operador"]
    EJ --> RL["Registro de lote<br/>hoy: planillas y Excel"]
```

## Bases de diseño

| Dato | Valor |
|---|---|
| Leche recibida | 160.000 L/día hoy; 190.000 L/día con el contrato firmado (guía técnica del 1 de diciembre de 2026; el acta del 9 de octubre decía 150.000) |
| Ubicación | Planta en Sopó, Cundinamarca |
| Operación | 24 h al día, 6 días a la semana (312 días al año), en tres turnos de 8 h |
| Tiempo disponible por semana | 144 h (6 días × 24 h). Limpieza (CIP) y mantenimiento planeado se describen en el modelo procedimental, sección "Paros planeados" |
| Tamaño de lote | Yogures: 10.320 kg de leche entera (YF y YN) y 10.350 kg de leche descremada (YG). Quesos: 10.000 L (mozzarella y quesillo) y 9.840 L (doble crema). Leche UHT: 10.000 L |
| Lotes por semana | 111 con la propuesta: 52 de yogurts (18 YF, 20 YN, 14 YG), 30 de quesos y 29 de leche UHT (hoy 94, con 35 de yogurts) |
| Leche por línea | Yogurts 89.187 L/día con la propuesta (hoy 59.963): quesos 50.000 L/día: leche UHT ≈ 43.300 L/día |
| Referencias | 9: tres por línea |
| Ampliación prevista | Contrato firmado para recibir 30.000 L/día más (190.000 L/día en total) y un silo nuevo de leche cruda de 30.000 L (propuesta, guía del 1 de diciembre de 2026) |

## Cambios de la nueva propuesta

- **Recepción y almacenamiento:** 160.000 L/día hoy y 190.000 L/día con el contrato. Silo nuevo de leche cruda de 30.000 L (U115, código provisional).
- **Yogures:** 52 lotes por semana (18 YF, 20 YN y 14 YG), frente a 35 hoy. La incubación de las tres recetas es de 5,25 h a 43 °C.
- **Envasado de yogur:** la llenadora rotativa R-LINE de U311 (21.600 vasos/h de 150 g y 18.000/h de 200 g) reemplaza a la llenadora anterior. U312 con llenadora de botellas (4.000/h) y U313 con llenadora de potes (2.400/h), con encajonado manual de las cajas y cerradora de mesa. Solo la R-LINE de U311 (YF) tiene encajonadora y selladora propias y envía a la celda ABB.
- **Paletizado:** la celda robotizada U341, con robot ABB IRB 660, arma las estibas de las tres llenadoras con los módulos EM-3411 a EM-3419 y las bandas BC311, BC312 y BC313. Reemplaza el paletizado manual.
- **Leche UHT:** 29 lotes por semana (17 entera, 6 descremada y 6 con chocolate).
- **Pasteurización:** U121 y U122 a 20.000 L/h, trabajando según la demanda del día. Los silos de leche pasteurizada se guardan a 2 a 4 °C, con un máximo de 24 h.
- **Operación:** 24 h al día, 6 días a la semana, 312 días al año.

## Integración con NX, ABB, SCADA y la simulación

**Arquitectura de comunicaciones del reto (línea discreta, según el diagrama del equipo):**
- **Portátil 1:** gemelo digital en Siemens NX MCD. Se conecta al servidor OPC RSLinx / FactoryTalk Linx por OPC DA (Línea_U311). El servidor se conecta al PLC virtual Logix Emulate 5570 por CIP, y el programa Ladder en Studio 5000 v32 se descarga y monitorea desde ahí. Node-RED actúa como gateway PLC a MQTT, por EtherNet/IP en el puerto 44818.
- **Broker MQTT:** HiveMQ en `mqtt-dashboard.com`, por WebSocket en el puerto 8000. Temas `MEVKRA/NX/#` (datos de NX) y `APM_ROBOT/#` (robot).
- **Portátil 2:** Node-RED como gateway OPC UA a MQTT, conectado al ABB IoT Gateway (datos del robot) y al robot virtual de ABB RobotStudio por PC Interface.
- **Portátil 3:** SCADA en Node-RED (supervisión y mando, ISA-101), suscrito a `MEVKRA/NX/#` y `APM_ROBOT/#`.

**Línea continua (simulación en Simulink, `Modelo Continuo Planta/Pasteurización`):** no tiene conexión con el SCADA ni con NX ni con ABB. El SCADA del portátil 3 no recibe ningún dato de la parte continua.
- Pasteurizador U122 con PID y referencia de 75 °C; tronco común a 190.000 L/día, con U121 a 9,5 h a plena capacidad y U122 a 8,2 h, según la demanda del día.
- Yogures YN, YF y YG con incubación de 5,25 h a 43 °C.
- Publica por MQTT a `broker.hivemq.com`, con los temas `MEVKRA/TRONCO/variables` y `MEVKRA/YOGUR/variables`, para que Libardo los reciba. Esos temas no caen dentro de `MEVKRA/NX/#` ni `APM_ROBOT/#`.
- **Página HTML** (`pasteurizacion_planta.html`): solo el tronco común, con referencia fija de 75 °C y conexión a Node-RED. La línea de yogur no va a la página.

## Norma de referencia

ANSI/ISA-88.00.01 (IEC 61512-1), *Batch Control Part 1: Models and Terminology*. Los símbolos y las letras de los instrumentos siguen ANSI/ISA-5.1.
