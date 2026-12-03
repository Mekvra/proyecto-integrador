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

Como líder de instrumentación y software me correspondió que el trabajo de todos tuviera dónde vivir y cómo verse. Monté y mantuve el repositorio del proyecto, construí la página web y desarrollé el portal ERP · MES: el ERP de Lácteos Altos de Teusacá y el MES de Mekvra conectados según ISA-95, con un acceso distinto para cada rol de la planta, trazabilidad de lotes, calidad, mantenimiento y la hoja de vida de cada máquina. También modelé la línea de yogurts en Tecnomatix Plant Simulation, con su VSM, su distribución en planta y su diagrama de espagueti, y en la entrega final integré al portal el gemelo digital del equipo: la escena de NX con su PLC, el robot de RobotStudio, el SCADA y los modelos de Simulink, todos leídos en vivo por MQTT.

#### Lo que aprendí

Aprendí que ISA-95 no es un dibujo de una pirámide, sino una decisión sobre dónde nace cada dato y quién lo usa: el valor está en que una cifra se registre una sola vez y llegue sola a quien la necesita. La simulación me enseñó a desconfiar de los promedios: el cuello de botella de la línea apareció en la llenadora de vasos solo cuando incluimos las limpiezas, los cambios de formato y las fallas. Y entendí que integrar sistemas es, sobre todo, ponerse de acuerdo: un tópico mal escrito detiene tanto como una máquina dañada.

#### Lo difícil

El alcance cambió varias veces, de tres líneas con quesos y kéfir a la línea de yogurts, y con él las cifras de capacidad; cada cambio obligaba a rehacer modelos, documentos y página. Coordinar cinco frentes que corren en computadores distintos exigió un broker público, porque la red de la universidad bloquea el puerto habitual de MQTT. La licencia estudiantil de Tecnomatix limita el tamaño del modelo, y un error de versionamiento nos hizo perder parte del historial del repositorio, que logramos restaurar por completo.

#### El uso de inteligencia artificial

Usé IA generativa como asistente para programar, automatizar el modelo de Tecnomatix y redactar. Me hizo más rápido, pero también más responsable: cada cifra la contrasté con la guía técnica, cada pantalla la probé en el navegador y las decisiones de alcance y de diseño fueron del equipo. La herramienta propone; el criterio sigue siendo nuestro.

#### Lo que recomiendo

Acordar desde el inicio el alcance y el contrato de datos entre los sistemas, trabajar sobre un único repositorio con reglas claras, no publicar un número que no esté calculado y conectar las piezas pronto, aunque sean simples, en lugar de esperar a tenerlas perfectas.
