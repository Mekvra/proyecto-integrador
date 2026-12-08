# Entrega final

Esta carpeta reúne los documentos de la entrega final. Los de la primera entrega se conservan sin modificaciones en [`primera-entrega/`](../primera-entrega); cuando alguno se corrige, la versión corregida se publica aquí.

Cada área conserva la numeración de la primera entrega:

| Carpeta | Área |
|:--|:--|
| `00_gestion-equipo` | Actas, roles y evidencias |
| `01_transformacion-digital` | ISA-88, ISA-95 e instrumentación |
| `02_gestion-produccion` | Tecnomatix, VSM, layout, indicadores y MES/ERP |
| `03_planeacion-proyecto` | EDT, cronograma, presupuesto y propuesta de valor |
| `04_controladores` | Grafcet y Ladder |
| `05_gemelo-digital` | Gemelo digital en NX |
| `06_celda-robotizada` | Celda robotizada y RobotStudio |
| `07_SCADA` | SCADA y comunicaciones |
| `08_investigacion` | Investigación y fuentes |
| `web` | Página web del proyecto; se publica automáticamente con cada cambio |

Las carpetas de cada área se crean con su primer documento.

## Contenido

- [`02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-hoy`](02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-hoy): modelo en Tecnomatix de la línea de yogurts en su estado actual, ajustado a la guía técnica del 1 de diciembre de 2026.
- [`02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-propuesta`](02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-propuesta): modelo de la misma línea con la propuesta (52 lotes por semana, R-LINE y robot IRB 660), para comparar los indicadores de ambos escenarios.
- [`02_gestion-produccion/vsm`](02_gestion-produccion/vsm): mapas de flujo de valor (VSM) de la línea de yogurts y de la planta completa en su estado actual, con los resultados de la simulación.
- [`02_gestion-produccion/distribucion-planta`](02_gestion-produccion/distribucion-planta): planos de distribución de la planta y de la línea de yogurts, y diagrama de espagueti del estado actual.
- [`01_transformacion-digital/isa88`](01_transformacion-digital/isa88): modelo ISA-88 actualizado a la propuesta: modelo físico, modelo procedimental y nueve recetas maestras con sus diagramas.
- [`01_transformacion-digital/instrumentacion`](01_transformacion-digital/instrumentacion): P&ID de la planta en su estado actual (10 láminas) y con la propuesta de automatización (11 láminas).
- [`04_controladores`](04_controladores): Grafcet de la línea de yogurts en sus tres niveles y conversión a Ladder de la encajonadora de vasos.
- [`05_gemelo-digital`](05_gemelo-digital): modelos de Simulink del tronco común U122 y de la fermentación de los tres yogurts.
- [`06_celda-robotizada`](06_celda-robotizada): plano de la celda de paletizado U341, su vista en RobotStudio y el análisis de peligros y mitigaciones según la ISO 10218-1.
- [`07_SCADA`](07_SCADA): SCADA HP-HMI de la línea de yogurts en Node-RED Dashboard 2.0 (ISA-101, alarmas ISA-18.2), con el flujo de importación y las capturas de sus pantallas.
- [`03_planeacion-proyecto/evaluacion-economica`](03_planeacion-proyecto/evaluacion-economica): estado financiero de la empresa con la propuesta de mejora, y cotización de Mekvra.
- [`03_planeacion-proyecto/cronograma`](03_planeacion-proyecto/cronograma): cronograma del proyecto de 43 semanas, organizado por fases de la EDT.
- [`web`](web): página web del proyecto, con las cifras de la guía técnica.
