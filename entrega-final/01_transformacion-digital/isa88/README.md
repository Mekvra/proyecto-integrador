# ISA-88 · Producción por lotes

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
| Días de producción | 6 por semana |
| Tamaño de lote | 10.000 L de leche estandarizada en las tres líneas |
| Lotes por semana | 108 con la propuesta: 52 de yogurts (18 YF · 20 YN · 14 YG), 30 de quesos y 26 de leche UHT (hoy 91, con 35 de yogurts) |
| Leche por línea | Yogurts 89.187 L/día con la propuesta (hoy 59.963) · quesos 50.000 L/día · leche UHT ≈ 43.300 L/día |
| Referencias | 9: tres por línea |
| Ampliación prevista | Contrato firmado para recibir 30.000 L/día más (190.000 L/día en total) y un silo nuevo de leche cruda de 30.000 L (propuesta, guía del 1 de diciembre de 2026) |

## Integración con la simulación y la comunicación

- **Simulink** (`Modelo Continuo Planta/Pasteurización`): pasteurizador U122 con PID y referencia de 75 °C (rango 72 a 76 °C); tronco común a 190.000 L/día con el balance del U121; modelos YN, YF y YG con los tiempos de receta (5,0 h, 5,25 h y 5,5 h a 43 °C).
- **Página HTML** (`pasteurizacion_planta.html`): solo el tronco común, con referencia fija de 75 °C y conexión a Node-RED en la barra superior. La línea de yogur no va a la página.
- **MQTT**: broker `broker.hivemq.com` (MATLAB publica por TCP 1883). Temas `MEVKRA/TRONCO/variables` y `MEVKRA/YOGUR/variables`, QoS 0, JSON plano. Los campos están en `Memoria_ISA88_simulacion_MQTT.md`.
- **Pendiente de alinear**: el reto SCADA usa `mqtt-dashboard.com` con los temas `MEVKRA/NX/#` y `APM_ROBOT/#`.
- **Decisiones abiertas**: modo de operación del U122 (campaña de 9,5 h o continuo; con campaña el silo de 40.000 L no alcanza) y destino de la crema sobrante (≈ 1.844 kg/día).

## Norma de referencia

ANSI/ISA-88.00.01 (IEC 61512-1), *Batch Control Part 1: Models and Terminology*. Los símbolos y las letras de los instrumentos siguen ANSI/ISA-5.1.
