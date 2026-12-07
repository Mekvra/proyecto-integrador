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

Fue un proyecto muy formativo, porque me permitió ver la automatización de una planta como un todo y no como piezas aisladas. Entendí que el valor de la ingeniería no está solo en que cada máquina funcione, sino en que la información que produce llegue a quien debe tomar decisiones: el operario, el supervisor de producción o la gerencia. Integrar el trabajo de mis compañeros me acercó a lo que ocurre en el ejercicio profesional, donde los sistemas de distintos fabricantes y las personas de distintas áreas deben ponerse de acuerdo para que la planta opere como una sola. También aprendí que la simulación es una herramienta para decidir con fundamento y no un ejercicio académico: modelar la línea permitió identificar su verdadera restricción antes de proponer una inversión. Considero que este tipo de integración tiene un enorme potencial en la industria del país, especialmente en las pequeñas y medianas empresas, que todavía toman muchas decisiones sin datos de su propia operación.

#### Lo difícil

El alcance se redefinió varias veces, de tres líneas de producto a la línea de yogurts, y cada ajuste exigió actualizar modelos, documentos y página para que todas las cifras siguieran siendo coherentes. Integrar cinco computadores obligó a usar un broker MQTT público, porque la red de la universidad bloquea el puerto estándar del protocolo, y un error de versionamiento eliminó parte del historial del repositorio, que se restauró por completo.

Me habría gustado participar directamente en la escena de NX o en la programación del robot, pero mi computador no tenía la capacidad de procesamiento que esas herramientas requieren. Asumí entonces la integración de esos sistemas con el MES, de modo que el trabajo de mis compañeros quedara conectado con la gestión de la planta.

#### La inteligencia artificial

Utilicé la inteligencia artificial como apoyo en la programación del portal y de la página, en la automatización del modelo de Tecnomatix y en la revisión de documentos. Su mayor aporte fue ofrecer una segunda perspectiva: cuestionar una cifra, sugerir alternativas de diseño y detectar errores con rapidez. También identifiqué su principal limitación: en ocasiones propuso explicaciones plausibles que no estaban respaldadas por la ingeniería. Por eso establecimos una regla de validación: toda cifra y toda explicación publicada se contrasta con los documentos técnicos del equipo, y cada pantalla se verifica antes de publicarse. El criterio y las decisiones fueron siempre del equipo.

#### Lo que recomiendo

Definir desde el inicio el alcance y el contrato de datos entre los sistemas, trabajar sobre un único repositorio con reglas claras, publicar solo cifras calculadas y respaldadas, e integrar los sistemas desde etapas tempranas, aunque sea en versiones sencillas. Y verificar desde el comienzo que cada integrante cuente con el equipo de cómputo que exigen sus herramientas.
