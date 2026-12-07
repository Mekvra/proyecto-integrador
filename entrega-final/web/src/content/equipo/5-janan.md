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

Como líder de instrumentación y software, mi aporte fue convertir el trabajo técnico del equipo en información útil para decidir. Empecé por crear el repositorio en GitHub, organizado por módulos, para que los cinco integrantes trabajaran sobre una misma fuente. Sobre él construí esta página, que publica el avance del proyecto. Después modelé la línea de yogurts en Tecnomatix Plant Simulation, con su mapa de flujo de valor, su distribución en planta y su diagrama de espagueti, como respaldo de la propuesta. Luego desarrollé el portal ERP · MES, que integra el ERP de Lácteos Altos de Teusacá con el MES de Mekvra: cada dato se registra una sola vez y llega al ERP sin transcripción, con trazabilidad de cada lote, control de calidad, mantenimiento y accesos por rol. En la entrega final integré al portal el gemelo digital del equipo —la escena de NX con su PLC, el robot en RobotStudio, el SCADA y los modelos de Simulink—, leído en tiempo real por MQTT, con el registro de las sesiones de operación y sus paros.

#### Lo que aprendí

Aprendí que en un proyecto de automatización el reto principal es la integración: cada sistema puede funcionar por separado y, aun así, la planta no operar como una sola. Lograr que el PLC, el robot, el SCADA y el MES compartieran la misma información exigió acordar con el equipo cada señal y cada cifra. La simulación me enseñó a no confiar en los promedios: la restricción de la línea apareció en la llenadora de vasos, ocupada el 84,5 % del día, solo al incluir limpiezas, cambios de formato y fallas. Y confirmé que una propuesta de inversión se sostiene únicamente si cada número puede rastrearse hasta el análisis que lo respalda.

#### Lo difícil

El alcance se redefinió varias veces, de tres líneas de producto a la línea de yogurts, y cada ajuste exigió actualizar modelos, documentos y página para que todas las cifras siguieran siendo coherentes. Integrar cinco computadores obligó a usar un broker MQTT público, porque la red de la universidad bloquea el puerto estándar del protocolo, y un error de versionamiento eliminó parte del historial del repositorio, que se restauró por completo.

Me habría gustado participar directamente en la escena de NX o en la programación del robot, pero mi computador no tenía la capacidad de procesamiento que esas herramientas requieren. Asumí entonces la integración de esos sistemas con el MES, de modo que el trabajo de mis compañeros quedara conectado con la gestión de la planta.

#### La inteligencia artificial

Utilicé la inteligencia artificial como apoyo en la programación del portal y de la página, en la automatización del modelo de Tecnomatix y en la revisión de documentos. Su mayor aporte fue ofrecer una segunda perspectiva: cuestionar una cifra, sugerir alternativas de diseño y detectar errores con rapidez. Su principal limitación es que en ocasiones propone explicaciones plausibles que no están respaldadas por la ingeniería. Por eso toda cifra y toda explicación publicada se contrastó con los documentos técnicos del equipo, y cada pantalla se verificó antes de publicarse. El criterio y las decisiones fueron siempre del equipo.

#### Lo que recomiendo

Definir desde el inicio el alcance y los datos que intercambian los sistemas, trabajar sobre un único repositorio con reglas claras, publicar solo cifras calculadas y respaldadas, e integrar los sistemas desde etapas tempranas, aunque sea en versiones sencillas. Y verificar desde el comienzo que cada integrante cuente con el equipo de cómputo que exigen sus herramientas.
