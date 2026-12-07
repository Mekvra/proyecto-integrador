# Controladores industriales

Control lógico-secuencial de la línea de yogurts, programado en Ladder en Logix Emulate.

## Grafcet

Nueve Grafcet de la línea, cada uno en tres niveles:

| Archivo | Nivel | Qué describe |
|:--|:--|:--|
| [`grafcet/Grafcet_nivel_1.pdf`](grafcet/Grafcet_nivel_1.pdf) | 1 · funcional | Qué hace cada etapa y qué la hace avanzar, en palabras del proceso. |
| [`grafcet/Grafcet_nivel_2.pdf`](grafcet/Grafcet_nivel_2.pdf) | 2 · tecnológico | Los sensores, encoders y servos reales de cada etapa y transición. |
| [`grafcet/Grafcet_nivel_3.pdf`](grafcet/Grafcet_nivel_3.pdf) | 3 · operativo | Los tags del PLC con los que se programó el Ladder. |

Los nueve Grafcet: general de la línea, conducción de la línea, llenadora de vasos, encajonadora de vasos (cabezal de ventosas), formadora de cajas y expulsor, cerradora 1, cerradora 2, línea de botellas y línea de potes.

En la página se pueden ver por nivel en Automatización.

## Del Grafcet al Ladder

| Archivo | Qué muestra |
|:--|:--|
| [`ladder/Grafcet_a_Ladder_encajonadora.pdf`](ladder/Grafcet_a_Ladder_encajonadora.pdf) | La encajonadora de vasos: su Grafcet en los tres niveles y la conversión del nivel 3 a la rutina Ventosas en Ladder (Studio 5000 en línea con Logix Emulate), transición por transición. |

Cada etapa del Grafcet es un valor del registro `Paso_Ventosas`; cada transición es un peldaño que compara ese valor con un sensor o con la posición real de un eje y carga la etapa siguiente. La rutina tiene 16 peldaños (P0 a P15) para las 11 etapas.
