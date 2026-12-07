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
