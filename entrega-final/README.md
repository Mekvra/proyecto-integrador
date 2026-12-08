# Entrega final

Aquí va todo lo nuevo de la entrega final. Lo de la primera entrega quedó tal cual en [`primera-entrega/`](../primera-entrega) y no se modifica: si algo de allá se corrige, la versión corregida se sube aquí.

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
| `web` | Página web del proyecto; se publica sola al subir cambios |

Si una carpeta todavía no existe, se crea al subir el primer archivo de esa área.

## Lo que ya está

- [`02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-hoy`](02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-hoy): la línea de yogurts hoy en Tecnomatix, ajustada a la guía técnica del 1 de diciembre de 2026.
- [`02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-propuesta`](02_gestion-produccion/simulacion-tecnomatix/linea-yogurts-propuesta): la misma línea con la propuesta (52 lotes por semana, R-LINE y robot IRB 660), para comparar los KPI de los dos escenarios.
- [`02_gestion-produccion/vsm`](02_gestion-produccion/vsm): el VSM de la línea de yogurts y el de la planta completa hoy, con los resultados de esa simulación.
- [`02_gestion-produccion/distribucion-planta`](02_gestion-produccion/distribucion-planta): el plano de la planta, el de la línea de yogurts y el diagrama de espagueti con los datos de hoy.
- [`01_transformacion-digital/isa88`](01_transformacion-digital/isa88): el modelo ISA-88 actualizado a la propuesta: modelo físico, modelo procedimental y las nueve recetas maestras con sus diagramas.
- [`01_transformacion-digital/instrumentacion`](01_transformacion-digital/instrumentacion): el P&ID de la planta en su estado actual (10 láminas) y con la propuesta de automatización (11 láminas).
- [`04_controladores`](04_controladores): los Grafcet de la línea de yogurts en sus tres niveles y la conversión de la encajonadora de vasos de Grafcet a Ladder.
- [`05_gemelo-digital`](05_gemelo-digital): los planos de los modelos de Simulink del tronco común U122 y de la fermentación de los tres yogurts.
- [`06_celda-robotizada`](06_celda-robotizada): el plano en planta de la celda de paletizado U341, su vista en RobotStudio y los peligros y mitigaciones según la ISO 10218-1.
- [`07_SCADA`](07_SCADA): el SCADA HP-HMI de la línea de yogurts en Node-RED Dashboard 2.0 (ISA-101, alarmas ISA-18.2), con el flujo para importar y las capturas de sus pantallas.
- [`03_planeacion-proyecto/evaluacion-economica`](03_planeacion-proyecto/evaluacion-economica): el estado financiero de la empresa con la propuesta de mejora y la cotización de Mekvra.
- [`03_planeacion-proyecto/cronograma`](03_planeacion-proyecto/cronograma): el cronograma del proyecto de 43 semanas por fases de la EDT.
- [`web`](web): la página con las cifras de hoy de esa guía.
