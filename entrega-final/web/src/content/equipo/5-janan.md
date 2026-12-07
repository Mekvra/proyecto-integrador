---
numero: 5
nombre: Janan Libardo Carreño Riaño
rol: Líder de instrumentación y software
github: JananLC
foto: janan.webp
sigla: CTO
tareas:
  - Repositorio en GitHub, página web y MES de la planta
  - "Modelo físico ISA-88: áreas, celdas y unidades"
  - "Operaciones de manufactura ISA-95: producción, calidad y mantenimiento"
  - HMI/SCADA y gemelo digital en Tecnomatix Plant Simulation
  - Aprueba la calidad del entregable final y la sustentación
---

#### Lo que hice

Como líder de instrumentación y software, mi aporte fue convertir el trabajo técnico del equipo en información útil para decidir. Empecé por la base: creé el repositorio en GitHub, con una estructura por módulos y reglas de trabajo para que los cinco integrantes subieran su parte sobre una misma fuente. Sobre ese repositorio construí esta página, que reúne y publica el avance del proyecto. Después modelé la línea de yogurts en Tecnomatix Plant Simulation, con su mapa de flujo de valor, su distribución en planta y su diagrama de espagueti, como respaldo de la propuesta. Con la planta ya modelada, desarrollé el portal ERP · MES, que integra el ERP de Lácteos Altos de Teusacá con el MES de Mekvra: cada dato de la planta se registra una sola vez y llega al ERP sin transcripción, con trazabilidad de cada lote desde la recepción de la leche, control de calidad, mantenimiento y accesos por rol. Finalmente, en la entrega final integré al portal el gemelo digital del equipo —la escena de NX con su PLC, el robot en RobotStudio, el SCADA y los modelos de Simulink—, leído en tiempo real por MQTT, y añadí el registro de las sesiones de operación, cuyos paros pasan directamente al MES.

#### Lo que aprendí

Aprendí que las normas ISA son, ante todo, un lenguaje común. ISA-88 ordena la planta en áreas, celdas y unidades y separa la receta del equipo que la ejecuta, de modo que un mismo producto puede fabricarse en distintas máquinas sin reescribir el proceso. ISA-95 define los niveles de una empresa industrial —del sensor y el control al MES y al ERP— y qué información intercambian entre sí. Aplicarlas obliga a decidir dónde se origina cada dato, quién lo utiliza y con qué nombre, y esa decisión es la que permite que la información fluya sin intermediarios del piso de planta a la gestión. La simulación me enseñó a no confiar en los promedios: la restricción de la línea apareció en la llenadora de vasos, ocupada el 84,5 % del día, solo al incluir limpiezas, cambios de formato y fallas. Y comprobé que en un sistema integrado el acuerdo sobre los datos entre las personas pesa tanto como el funcionamiento de cada máquina.

#### Lo difícil

El alcance se redefinió varias veces, de tres líneas de producto a la línea de yogurts, y cada ajuste exigió actualizar modelos, documentos y página para que todas las cifras siguieran siendo coherentes. Integrar cinco computadores obligó a usar un broker MQTT público, porque la red de la universidad bloquea el puerto estándar del protocolo, y un error de versionamiento eliminó parte del historial del repositorio, que se restauró por completo.

Me habría gustado participar directamente en la escena de NX o en la programación del robot, pero mi computador no tenía la capacidad de procesamiento que esas herramientas requieren. Asumí entonces la integración de esos sistemas con el MES, de modo que el trabajo de mis compañeros quedara conectado con la gestión de la planta.

#### La inteligencia artificial

Utilicé la inteligencia artificial como apoyo en la programación del portal y de la página, en la automatización del modelo de Tecnomatix y en la revisión de documentos. Su mayor aporte fue ofrecer una segunda perspectiva: cuestionar una cifra, sugerir alternativas de diseño y detectar errores con rapidez. También identifiqué su principal limitación: en ocasiones propuso explicaciones plausibles que no estaban respaldadas por la ingeniería. Por eso establecimos una regla de validación: toda cifra y toda explicación publicada se contrasta con los documentos técnicos del equipo, y cada pantalla se verifica antes de publicarse. El criterio y las decisiones fueron siempre del equipo.

#### Lo que recomiendo

Definir desde el inicio el alcance y el contrato de datos entre los sistemas, trabajar sobre un único repositorio con reglas claras, publicar solo cifras calculadas y respaldadas, e integrar los sistemas desde etapas tempranas, aunque sea en versiones sencillas. Y verificar desde el comienzo que cada integrante cuente con el equipo de cómputo que exigen sus herramientas.
