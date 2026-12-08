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

#### Proceso de aprendizaje

Al cerrar el proyecto me quedó una idea clara: en la automatización industrial, hacer funcionar una máquina ya no es el reto. Lo difícil es que toda la planta hable el mismo idioma. Mi papel fue la instrumentación y el software del equipo: el repositorio, la página web, el portal ERP · MES y la conexión de los datos del gemelo con ese portal.

Al comienzo veía el software como un fin en sí mismo. Con el tiempo entendí que su función es servir a la operación. Ordenar la EDT, montar la base del portal y construir sus vistas fue, a fin de cuentas, un trabajo de arquitectura de la información.

Estudiar ISA-95 con esa mirada me mostró una brecha del sector: la unión entre OT e IT. Que una señal nazca en un PLC y alcance el ERP sin que nadie la copie a mano no es un requisito de aula. Es una ventaja frente a la competencia. En Tecnomatix aprendí algo parecido: un promedio puede esconder lo que de verdad pasa en la línea. Por eso armamos dos modelos, la planta de hoy y la propuesta, y los contrastamos con los cálculos de Pablo antes de publicar cualquier cifra.

También tuve límites. No participé en la integración del gemelo digital en NX ni en la programación del robot, que llevaron Pablo y David, porque mi computador no tenía la capacidad para esos programas. Aun así, llevar sus datos al portal me enseñó que quien diseña los enlaces vale tanto como quien arma el componente. Debí exigir antes esa conexión: las variables de Simulink llegaron en los últimos días. Las cifras de la página, además, tuvieron que rehacerse cuando cambió la cotización.

#### La inteligencia artificial

Trabajé sobre todo con Claude, a través de Claude Code. Estos fueron sus usos principales:

- **Programación del portal y de la página.** Escribía componentes, consultas y vistas del ERP · MES a partir de lo que yo le pedía. La arquitectura, los roles de usuario y el contenido fueron decisiones mías.
- **Automatización de Tecnomatix.** Me ayudó con los scripts en Python que construyen y ejecutan los modelos.
- **Diagnóstico de comunicaciones.** La usé para revisar qué llegaba al broker MQTT y encontrar por qué un módulo del gemelo no aparecía.
- **Redacción.** Ordenó textos de la página y el guion del video.

Escribe código con soltura y ofrece una segunda mirada. Frente a una planta real, sin embargo, puede ser ingenua. Varias veces propuso explicaciones sobre eficiencia energética sin respaldo en las mediciones recogidas. En otra ocasión dio por buena una compilación que había fallado, y solo lo notamos al revisar la página publicada. Desde entonces verifico el resultado y no el resumen.

Por eso mismo fijamos una regla en el equipo: nada sale sin contrastarse con la documentación técnica y con pruebas. Las cifras de la página se cruzaron con los documentos de Pablo; si no coincidían, mandaba el documento.

La herramienta acelera la ejecución, pero la responsabilidad técnica y ética sigue siendo nuestra. Entre mejor entendía el problema, mejores eran mis preguntas y más útil resultaba. Aprender a dirigirla y detectar sus fallas fue quizá lo más valioso que me dejó su uso.

#### Lo que recomiendo

Le diría a quien empiece este curso que entienda primero la planta y después la tecnología. Antes de pensar en PLC o en software conviene conocer el proceso del cliente: qué produce, dónde se demora y qué le cuesta. Cuando tuvimos clara la línea de yogurts, cada decisión técnica encontró su razón.

Recomiendo también documentar mientras se trabaja y no al final. Llevar una bitácora con lo hecho, lo decidido y lo pendiente me ahorró horas cuando hubo que volver sobre una cifra o explicar por qué algo se hizo de cierta forma. La memoria del equipo no puede depender de lo que cada uno recuerde.

Vale la pena conocer el trabajo de los demás, aunque no sea el propio. Entender qué hacía Pablo en NX o Daniel en el SCADA me permitió integrar mejor y valorar lo que cada uno resolvía. Un equipo funciona cuando cada integrante sabe en qué está el otro y por qué.

Sugiero tratar a la IA como un compañero que trabaja rápido pero no conoce la planta. Conviene hacerle preguntas, discutirle y comprobar lo que entrega. Si uno deja de pensar porque ella responde, el aprendizaje se detiene, aunque el entregable avance.

Por último, aconsejaría reservar los días finales para revisar y no para producir. A nosotros nos funcionó cerrar el desarrollo con margen: llegamos a la entrega con tiempo para corregir cifras, probar la integración y pulir la página sin carreras. Esos días de revisión pesan tanto como los de trabajo, porque ahí se nota la diferencia entre un proyecto que funciona y uno que convence.

#### Cierre

Me llevo de este proyecto una forma distinta de mirar la automatización. Una planta no mejora porque se le agreguen máquinas: mejora cuando cada dato llega a quien lo necesita y cada decisión tiene un número que la respalde. Durante el semestre vi cómo un tópico mal escrito apagaba un módulo, o cómo una cifra desactualizada cambiaba una propuesta entera. Los detalles pequeños sostienen los sistemas grandes.

También entendí que integrar es, sobre todo, un trabajo con personas. Detrás de cada señal que llegaba al portal había un compañero que la había hecho posible, y mi tarea era que esas piezas se encontraran. Lo que me queda de esta experiencia es la convicción de que el valor de un ingeniero está en hacer que el trabajo de muchos funcione como uno solo.
