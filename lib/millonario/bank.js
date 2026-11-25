'use strict';

/**
 * Bancos de preguntas de Millonario Ágil (SPEC-MA-002).
 * SOLO SERVIDOR: incluye las respuestas correctas. Nunca se copia a `public/`.
 *
 * Formato compacto de cada pregunta:
 *   [dificultad (1 fácil, 2 media, 3 difícil), enunciado, [A, B, C, D], índice correcto, explicación, fuente]
 * Preguntas de ordenar (dedo más rápido): { prompt, items: [en el orden correcto], explanation }.
 *
 * Contenido redactado por el agente a partir de fuentes públicas: requiere
 * revisión humana antes de considerarse definitivo (D-04 del prompt maestro).
 */

const SCRUM_GUIDE = 'Guía de Scrum 2020';
const MANIFESTO = 'Manifiesto Ágil (2001)';
const KANBAN_GUIDE = 'Guía Kanban (2020)';
const ISTQB = 'Programa de estudio ISTQB Foundation';
const DORA = 'Investigación DORA (Accelerate)';
const DEVOPS_HANDBOOK = 'The DevOps Handbook';

const RAW = {
  scrum: {
    label: 'Scrum',
    questions: [
      [1, '¿Cuántas responsabilidades (accountabilities) define la Guía de Scrum 2020 dentro del Scrum Team?', ['Dos', 'Tres', 'Cuatro', 'Cinco'], 1, 'Product Owner, Scrum Master y Developers.', SCRUM_GUIDE],
      [1, '¿Qué evento de Scrum tiene una duración máxima de 15 minutos?', ['Sprint Review', 'Sprint Planning', 'Daily Scrum', 'Sprint Retrospective'], 2, 'La Daily Scrum es un evento de 15 minutos para los Developers.', SCRUM_GUIDE],
      [1, '¿Quién es responsable de maximizar el valor del producto?', ['El Scrum Master', 'El Product Owner', 'Los Developers', 'Los interesados'], 1, 'El Product Owner responde por maximizar el valor resultante del trabajo del Scrum Team.', SCRUM_GUIDE],
      [1, '¿Cuál es la duración máxima de un Sprint?', ['Una semana', 'Dos semanas', 'Un mes', 'Tres meses'], 2, 'Los Sprints son de duración fija de un mes o menos.', SCRUM_GUIDE],
      [1, '¿Qué artefacto contiene el Objetivo del Sprint, los elementos seleccionados y el plan para entregarlos?', ['Product Backlog', 'Sprint Backlog', 'Incremento', 'Definición de Terminado'], 1, 'El Sprint Backlog es el plan de y para los Developers.', SCRUM_GUIDE],
      [1, '¿En qué evento se inspecciona el resultado del Sprint junto con los interesados?', ['Sprint Review', 'Daily Scrum', 'Sprint Retrospective', 'Sprint Planning'], 0, 'En la Sprint Review el Scrum Team presenta su trabajo a los interesados y se adapta el Product Backlog.', SCRUM_GUIDE],
      [2, '¿Qué compromiso está asociado al Product Backlog?', ['Objetivo del Sprint', 'Definición de Terminado', 'Objetivo del Producto', 'Visión del equipo'], 2, 'Cada artefacto tiene un compromiso: el del Product Backlog es el Objetivo del Producto.', SCRUM_GUIDE],
      [2, '¿Qué compromiso está asociado al Incremento?', ['Objetivo del Producto', 'Definición de Terminado', 'Objetivo del Sprint', 'Criterios de aceptación'], 1, 'La Definición de Terminado describe el estado de calidad que debe cumplir el Incremento.', SCRUM_GUIDE],
      [2, '¿Qué compromiso acompaña al Sprint Backlog?', ['Objetivo del Sprint', 'Objetivo del Producto', 'Definición de Listo', 'Velocidad'], 0, 'El Objetivo del Sprint es el único objetivo del Sprint y da coherencia al trabajo.', SCRUM_GUIDE],
      [2, 'Según la Guía de Scrum 2020, ¿cuál es el tamaño habitual de un Scrum Team?', ['Exactamente 7 personas', '10 personas o menos', 'Entre 3 y 5 personas', 'Sin límite'], 1, 'La Guía indica que un Scrum Team suele tener 10 personas o menos.', SCRUM_GUIDE],
      [2, '¿Cuál es la duración máxima de la Sprint Retrospective para un Sprint de un mes?', ['1 hora', '2 horas', '3 horas', '4 horas'], 2, 'La Retrospective tiene un máximo de tres horas para un Sprint de un mes.', SCRUM_GUIDE],
      [2, '¿Quién es responsable de crear el plan del Sprint Backlog?', ['El Product Owner', 'El Scrum Master', 'Los Developers', 'Los interesados'], 2, 'El Sprint Backlog es un plan elaborado por y para los Developers.', SCRUM_GUIDE],
      [3, '¿Cuáles son los tres pilares del empirismo en Scrum?', ['Compromiso, foco y apertura', 'Transparencia, inspección y adaptación', 'Planificar, hacer y verificar', 'Valor, calidad y velocidad'], 1, 'Scrum se basa en el empirismo: transparencia, inspección y adaptación.', SCRUM_GUIDE],
      [3, '¿Cuál de estos NO es uno de los cinco valores de Scrum?', ['Compromiso', 'Coraje', 'Respeto', 'Velocidad'], 3, 'Los valores son compromiso, foco, apertura, respeto y coraje.', SCRUM_GUIDE],
      [3, '¿Cuándo forma parte de un Incremento un elemento del Product Backlog?', ['Cuando se estima', 'Cuando cumple la Definición de Terminado', 'Cuando el Product Owner lo aprueba en la Review', 'Cuando pasa a producción'], 1, 'En el momento en que un elemento cumple la Definición de Terminado, nace un Incremento.', SCRUM_GUIDE],
      [3, '¿Quién tiene la autoridad para cancelar un Sprint?', ['El Scrum Master', 'Los Developers', 'El Product Owner', 'Cualquier interesado'], 2, 'Solo el Product Owner puede cancelar un Sprint, si el Objetivo del Sprint queda obsoleto.', SCRUM_GUIDE],
      [3, '¿Cuál es la duración máxima de la Sprint Planning para un Sprint de un mes?', ['4 horas', '6 horas', '8 horas', '2 días'], 2, 'La Sprint Planning tiene un máximo de ocho horas para un Sprint de un mes.', SCRUM_GUIDE],
      [3, 'En la Guía de Scrum 2020, el refinamiento del Product Backlog es…', ['Un evento de 4 horas', 'Una actividad continua', 'Parte de la Daily Scrum', 'Tarea exclusiva del Scrum Master'], 1, 'El refinamiento es una actividad continua para descomponer y detallar elementos; no es un evento.', SCRUM_GUIDE],
    ],
    ordering: [
      { prompt: 'Ordena los eventos tal como ocurren dentro de un Sprint.', items: ['Sprint Planning', 'Daily Scrum', 'Sprint Review', 'Sprint Retrospective'], explanation: 'El Sprint empieza con la Planning, tiene Daily cada día y termina con la Review y la Retrospective.' },
      { prompt: 'Ordena de menor a mayor duración máxima (Sprint de un mes).', items: ['Daily Scrum', 'Sprint Retrospective', 'Sprint Review', 'Sprint Planning'], explanation: '15 minutos, 3 horas, 4 horas y 8 horas.' },
      { prompt: 'Ordena el recorrido típico de un elemento de trabajo.', items: ['Entra al Product Backlog', 'Se selecciona en la Sprint Planning', 'Cumple la Definición de Terminado', 'Se inspecciona en la Sprint Review'], explanation: 'Del Product Backlog al Sprint Backlog, luego al Incremento y a su inspección.' },
    ],
  },
  agil: {
    label: 'Agilidad y Kanban',
    questions: [
      [1, '¿En qué año se publicó el Manifiesto Ágil?', ['1995', '2001', '2010', '2015'], 1, 'Se redactó en febrero de 2001 en Snowbird (Utah).', MANIFESTO],
      [1, 'El Manifiesto Ágil valora «individuos e interacciones» sobre…', ['Procesos y herramientas', 'Documentación extensiva', 'Negociación contractual', 'Seguir un plan'], 0, 'Individuos e interacciones sobre procesos y herramientas.', MANIFESTO],
      [1, 'En Kanban, ¿qué significa WIP?', ['Trabajo en curso', 'Flujo de valor', 'Prioridad semanal', 'Plan de iteración'], 0, 'WIP (Work in Progress): elementos que ya empezaron y aún no terminan.', KANBAN_GUIDE],
      [1, '¿Qué representa normalmente una columna en un tablero Kanban?', ['Una persona', 'Una etapa del flujo de trabajo', 'Un Sprint', 'Una prioridad'], 1, 'Las columnas visualizan los estados por los que pasa el trabajo.', KANBAN_GUIDE],
      [1, 'El Manifiesto Ágil valora «software funcionando» sobre…', ['Seguir un plan', 'Documentación extensiva', 'Procesos y herramientas', 'Negociación contractual'], 1, 'Software funcionando sobre documentación extensiva.', MANIFESTO],
      [1, '¿Cuántos principios acompañan al Manifiesto Ágil?', ['4', '7', '12', '15'], 2, 'Son cuatro valores y doce principios.', MANIFESTO],
      [2, 'El Manifiesto Ágil valora «colaboración con el cliente» sobre…', ['Documentación extensiva', 'Seguir un plan', 'Negociación contractual', 'Procesos y herramientas'], 2, 'Colaboración con el cliente sobre negociación contractual.', MANIFESTO],
      [2, 'El Manifiesto Ágil valora «respuesta ante el cambio» sobre…', ['Seguir un plan', 'Negociación contractual', 'Documentación extensiva', 'Procesos y herramientas'], 0, 'Respuesta ante el cambio sobre seguir un plan.', MANIFESTO],
      [2, 'Según la Guía Kanban, ¿qué es el Cycle Time?', ['Tiempo desde que un elemento empieza hasta que termina', 'Número de elementos terminados por semana', 'Duración de una iteración', 'Tiempo de una reunión diaria'], 0, 'Cycle Time: tiempo transcurrido entre el inicio y el fin de un elemento de trabajo.', KANBAN_GUIDE],
      [2, '¿Para qué se limita el WIP?', ['Para tener a todos ocupados', 'Para reducir la multitarea y mejorar el flujo', 'Para estimar mejor', 'Para evitar reuniones'], 1, 'Limitar el trabajo en curso reduce cambios de contexto y acorta los tiempos.', KANBAN_GUIDE],
      [2, '¿Qué mide el throughput?', ['El tiempo de un elemento', 'Los elementos terminados por unidad de tiempo', 'El número de bloqueos', 'Las horas trabajadas'], 1, 'Throughput: cantidad de elementos terminados en un periodo.', KANBAN_GUIDE],
      [2, 'Según los principios ágiles, ¿con qué frecuencia se entrega software funcionando?', ['Una vez al año', 'Con frecuencia, de semanas a pocos meses', 'Solo al final del proyecto', 'Cada día sin excepción'], 1, 'De un par de semanas a un par de meses, prefiriendo el periodo más corto.', MANIFESTO],
      [3, '¿Qué ley relaciona el trabajo en curso, el throughput y el tiempo de ciclo promedio?', ['Ley de Conway', 'Ley de Little', 'Ley de Parkinson', 'Ley de Moore'], 1, 'Ley de Little: tiempo de ciclo promedio = WIP promedio / throughput promedio.', KANBAN_GUIDE],
      [3, '«La simplicidad, el arte de maximizar la cantidad de trabajo no realizado, es esencial» es…', ['Un valor de Scrum', 'Un principio del Manifiesto Ágil', 'Una práctica de Kanban', 'Una regla de XP'], 1, 'Es uno de los doce principios del Manifiesto Ágil.', MANIFESTO],
      [3, '¿Cuál NO es una de las tres prácticas de la Guía Kanban?', ['Definir y visualizar el flujo', 'Gestionar activamente los elementos del flujo', 'Mejorar el flujo', 'Asignar story points a cada tarjeta'], 3, 'Las prácticas son definir y visualizar, gestionar activamente y mejorar el flujo.', KANBAN_GUIDE],
      [3, 'En Kanban, ¿qué es el Work Item Age?', ['Tiempo desde que un elemento empezó hasta ahora', 'Antigüedad del tablero', 'Fecha de creación del pedido', 'Tiempo total del proyecto'], 0, 'Work Item Age: tiempo transcurrido desde que un elemento empezó y aún no termina.', KANBAN_GUIDE],
      [3, '¿Qué es un cuello de botella en un flujo de trabajo?', ['La etapa con más personas', 'La etapa cuya capacidad limita el flujo completo', 'La primera columna del tablero', 'Un elemento urgente'], 1, 'La etapa de menor capacidad determina el ritmo de todo el sistema.', 'Teoría de las restricciones'],
      [3, 'Según los principios ágiles, ¿cuál es el método más eficiente para comunicar información en el equipo?', ['El correo electrónico', 'La conversación cara a cara', 'La documentación detallada', 'Las herramientas de tickets'], 1, 'Lo indica uno de los doce principios del Manifiesto.', MANIFESTO],
    ],
    ordering: [
      { prompt: 'Ordena los cuatro valores del Manifiesto Ágil como aparecen.', items: ['Individuos e interacciones', 'Software funcionando', 'Colaboración con el cliente', 'Respuesta ante el cambio'], explanation: 'Ese es el orden en el que el Manifiesto presenta sus valores.' },
      { prompt: 'Ordena las columnas de un tablero Kanban típico.', items: ['Por hacer', 'En progreso', 'En revisión', 'Hecho'], explanation: 'El trabajo fluye de izquierda a derecha.' },
      { prompt: 'Ordena cronológicamente.', items: ['Scrum se presenta en OOPSLA (1995)', 'Manifiesto Ágil (2001)', 'Primera Guía de Scrum (2010)', 'Guía Kanban (2020)'], explanation: '1995, 2001, 2010 y 2020.' },
    ],
  },
  qa: {
    label: 'QA y pruebas',
    questions: [
      [1, '¿Qué tipo de prueba verifica una unidad de código de forma aislada?', ['Prueba de sistema', 'Prueba unitaria', 'Prueba de aceptación', 'Prueba de carga'], 1, 'Las pruebas unitarias (de componente) verifican piezas pequeñas de forma aislada.', ISTQB],
      [1, 'Cuando un defecto del código se ejecuta y el sistema se comporta mal, se observa…', ['Un fallo', 'Un requisito', 'Un caso de prueba', 'Una mejora'], 0, 'Un error humano produce un defecto; al ejecutarse puede causar un fallo observable.', ISTQB],
      [1, '¿Qué prueba se repite tras un cambio para comprobar que no se rompió lo que ya funcionaba?', ['Prueba de humo', 'Prueba de regresión', 'Prueba exploratoria', 'Prueba de usabilidad'], 1, 'La regresión detecta efectos no deseados de un cambio.', ISTQB],
      [1, '¿Qué prueba confirma que un defecto corregido ya no ocurre?', ['Prueba de confirmación', 'Prueba de carga', 'Prueba alfa', 'Prueba de estrés'], 0, 'La prueba de confirmación (re-test) repite el caso que falló.', ISTQB],
      [1, 'En Gherkin, ¿qué palabra introduce el resultado esperado?', ['Dado', 'Cuando', 'Entonces', 'Escenario'], 2, 'Dado (contexto), Cuando (acción) y Entonces (resultado esperado).', 'Gherkin (Cucumber)'],
      [1, '¿Qué nivel de prueba valida que el sistema satisface las necesidades del usuario o del negocio?', ['Prueba unitaria', 'Prueba de integración', 'Prueba de aceptación', 'Análisis estático'], 2, 'La aceptación confirma que el sistema sirve para su propósito.', ISTQB],
      [2, 'Según la pirámide de pruebas, ¿qué tipo de prueba debería ser más numeroso?', ['Pruebas de extremo a extremo', 'Pruebas manuales', 'Pruebas unitarias', 'Pruebas de aceptación'], 2, 'La base de la pirámide son pruebas unitarias rápidas y baratas.', 'Pirámide de pruebas (Mike Cohn)'],
      [2, '¿Qué técnica divide las entradas en grupos que el sistema debería tratar igual?', ['Valores límite', 'Partición de equivalencia', 'Tabla de decisión', 'Prueba de mutación'], 1, 'Basta probar un valor representativo de cada partición.', ISTQB],
      [2, 'Un campo acepta enteros de 1 a 100. ¿Qué par son los valores límite válidos?', ['0 y 101', '1 y 100', '50 y 51', '2 y 99'], 1, 'Los límites válidos son 1 y 100; 0 y 101 son los inválidos más cercanos.', ISTQB],
      [2, '¿Qué significa «shift-left» en calidad?', ['Probar solo en producción', 'Adelantar las actividades de prueba en el ciclo', 'Reducir el equipo de QA', 'Automatizar solo la interfaz'], 1, 'Probar y revisar antes reduce el costo de corregir defectos.', ISTQB],
      [2, '¿Cuál es un principio de las pruebas?', ['Las pruebas demuestran que no hay defectos', 'Las pruebas muestran la presencia de defectos, no su ausencia', 'Probar todo exhaustivamente es posible', 'Probar al final es más barato'], 1, 'Las pruebas reducen el riesgo, pero no prueban la ausencia de defectos.', ISTQB],
      [2, '¿Qué caracteriza a las pruebas exploratorias?', ['Se ejecutan solo con guiones detallados', 'Diseño y ejecución simultáneos guiados por el aprendizaje', 'Solo las hacen herramientas', 'Se hacen al final del proyecto'], 1, 'La persona aprende del sistema mientras diseña y ejecuta pruebas.', ISTQB],
      [3, 'Repetir siempre las mismas pruebas hace que dejen de encontrar defectos nuevos. ¿Qué principio es?', ['Agrupación de defectos', 'Las pruebas se desgastan (paradoja del pesticida)', 'Falacia de ausencia de errores', 'Pruebas tempranas'], 1, 'Hay que revisar y variar las pruebas para seguir encontrando defectos.', ISTQB],
      [3, '¿Qué garantiza un 100 % de cobertura de sentencias?', ['Que no hay defectos', 'Que cada sentencia se ejecutó al menos una vez', 'Que se probaron todas las decisiones', 'Que se probaron todos los caminos'], 1, 'No garantiza cubrir todas las decisiones ni todos los caminos.', ISTQB],
      [3, '¿En qué consiste la prueba de mutación?', ['Cambiar los requisitos', 'Introducir cambios pequeños en el código para ver si las pruebas los detectan', 'Probar con datos aleatorios', 'Ejecutar en varios navegadores'], 1, 'Mide la capacidad de las pruebas de detectar defectos.', 'Mutation testing'],
      [3, '¿Qué es una prueba inestable (flaky)?', ['Una prueba lenta', 'Una prueba que pasa o falla sin cambios en el código', 'Una prueba sin aserciones', 'Una prueba manual'], 1, 'Suelen deberse a esperas, orden o dependencias externas.', 'Práctica de automatización'],
      [3, 'Que pocos módulos concentren la mayoría de los defectos se conoce como…', ['Agrupación de defectos', 'Pruebas tempranas', 'Paradoja del pesticida', 'Pruebas dependientes del contexto'], 0, 'Ayuda a enfocar el esfuerzo de prueba según el riesgo.', ISTQB],
      [3, '¿Qué verifican las pruebas de contrato dirigidas por el consumidor?', ['El rendimiento de la base de datos', 'Que un proveedor de API cumple lo que esperan sus consumidores', 'La seguridad de la red', 'La accesibilidad de la interfaz'], 1, 'El consumidor define expectativas que el proveedor verifica.', 'Consumer-driven contracts'],
    ],
    ordering: [
      { prompt: 'Ordena los niveles de prueba de menor a mayor alcance.', items: ['Unitaria', 'Integración', 'Sistema', 'Aceptación'], explanation: 'Del componente aislado al sistema validado por el negocio.' },
      { prompt: 'Ordena las partes de un escenario en Gherkin.', items: ['Escenario', 'Dado', 'Cuando', 'Entonces'], explanation: 'Título, contexto, acción y resultado esperado.' },
      { prompt: 'Ordena un ciclo de vida típico de un defecto.', items: ['Nuevo', 'Asignado', 'Corregido', 'Cerrado'], explanation: 'Se reporta, se asigna, se corrige y se cierra tras confirmarlo.' },
    ],
  },
  devops: {
    label: 'DevOps',
    questions: [
      [1, '¿Qué significa CI en CI/CD?', ['Control de incidencias', 'Integración continua', 'Código interno', 'Calidad inmediata'], 1, 'Integrar cambios con frecuencia y verificarlos automáticamente.', DEVOPS_HANDBOOK],
      [1, '¿Cuál de estas herramientas es un sistema de control de versiones distribuido?', ['Git', 'Jenkins', 'Docker', 'Jira'], 0, 'Git guarda el historial completo en cada copia.', 'Documentación de Git'],
      [1, '¿Qué herramienta se usa para empaquetar una aplicación con sus dependencias en contenedores?', ['Excel', 'Docker', 'Figma', 'Slack'], 1, 'Docker crea imágenes y contenedores portables.', 'Documentación de Docker'],
      [1, '¿Qué es un pipeline de CI/CD?', ['Un diagrama de arquitectura', 'Una secuencia automatizada de construir, probar y desplegar', 'Un tipo de base de datos', 'Una reunión de planificación'], 1, 'Automatiza el camino del código hasta producción.', DEVOPS_HANDBOOK],
      [1, '¿Qué es la infraestructura como código?', ['Programar en el servidor', 'Definir la infraestructura con archivos versionados', 'Comprar servidores', 'Documentar a mano la red'], 1, 'Permite revisar, repetir y versionar la infraestructura.', DEVOPS_HANDBOOK],
      [1, '¿Qué es un rollback?', ['Volver a una versión anterior estable', 'Duplicar la base de datos', 'Una prueba de carga', 'Un tipo de rama'], 0, 'Revertir rápido reduce el impacto de un despliegue fallido.', DEVOPS_HANDBOOK],
      [2, '¿Cuál NO es una de las cuatro métricas clave de DORA?', ['Frecuencia de despliegue', 'Tiempo de entrega de cambios', 'Tasa de fallos de cambios', 'Líneas de código por día'], 3, 'Las cuatro clásicas: frecuencia, tiempo de entrega, tasa de fallos y tiempo de recuperación.', DORA],
      [2, 'En DORA, ¿qué mide el tiempo de recuperación?', ['Lo que tarda una compilación', 'Lo que se tarda en restaurar el servicio tras un fallo', 'Las horas de soporte', 'El tiempo de una revisión de código'], 1, 'Mide la capacidad de recuperarse de incidentes.', DORA],
      [2, '¿En qué consiste un despliegue blue-green?', ['Dos entornos idénticos y se cambia el tráfico de uno a otro', 'Desplegar solo de noche', 'Dos equipos revisan el código', 'Usar dos bases de datos distintas'], 0, 'Permite cambiar y revertir el tráfico casi al instante.', 'Martin Fowler, BlueGreenDeployment'],
      [2, '¿Qué es un canary release?', ['Liberar primero a un pequeño grupo de usuarios', 'Liberar sin pruebas', 'Una versión solo para el equipo', 'Una rama experimental'], 0, 'Se observa el impacto antes de ampliar la exposición.', 'Martin Fowler, CanaryRelease'],
      [2, '¿Para qué sirve un feature flag?', ['Para marcar errores', 'Para activar o desactivar funcionalidades sin volver a desplegar', 'Para nombrar ramas', 'Para medir la cobertura'], 1, 'Separa desplegar código de liberar funcionalidades.', 'Martin Fowler, FeatureToggle'],
      [2, '¿Qué diferencia a la entrega continua del despliegue continuo?', ['No hay diferencia', 'En la entrega continua el paso a producción puede requerir aprobación manual', 'La entrega continua no usa pruebas', 'El despliegue continuo es manual'], 1, 'En el despliegue continuo cada cambio válido llega a producción automáticamente.', DEVOPS_HANDBOOK],
      [3, '¿Qué es el desarrollo basado en trunk (trunk-based development)?', ['Ramas que viven meses', 'Integrar cambios pequeños en la rama principal con frecuencia', 'Desarrollar sin control de versiones', 'Una rama por cliente'], 1, 'Reduce los conflictos de integración y favorece la entrega continua.', DORA],
      [3, '¿Qué es un SLO?', ['Un contrato legal con multas', 'Un objetivo de fiabilidad medido con un indicador', 'Un tipo de servidor', 'Un registro de incidentes'], 1, 'Un SLO fija la meta de un SLI (por ejemplo, 99,9 % de disponibilidad).', 'Google SRE Book'],
      [3, '¿Qué es el presupuesto de errores (error budget)?', ['El dinero para corregir defectos', 'El margen de fallos que permite el SLO', 'El número de pruebas fallidas', 'El costo de un incidente'], 1, 'Es 100 % menos el SLO; orienta cuánto riesgo asumir.', 'Google SRE Book'],
      [3, '¿Para qué se usa principalmente Kubernetes?', ['Para editar código', 'Para orquestar contenedores', 'Para gestionar tickets', 'Para diseñar interfaces'], 1, 'Programa, escala y recupera contenedores.', 'Documentación de Kubernetes'],
      [3, '¿Qué busca DevSecOps?', ['Dejar la seguridad para el final', 'Integrar la seguridad desde las primeras etapas', 'Separar seguridad y desarrollo', 'Eliminar las pruebas'], 1, 'La seguridad es responsabilidad compartida y automatizada.', DEVOPS_HANDBOOK],
      [3, 'En «Las Tres Vías» de DevOps, ¿cuál es la primera?', ['Retroalimentación', 'Aprendizaje continuo', 'Flujo', 'Automatización'], 2, 'Flujo, retroalimentación y aprendizaje y experimentación continuos.', DEVOPS_HANDBOOK],
    ],
    ordering: [
      { prompt: 'Ordena los pasos de un pipeline típico.', items: ['Commit', 'Construcción', 'Pruebas automatizadas', 'Despliegue'], explanation: 'Cada etapa da retroalimentación antes de la siguiente.' },
      { prompt: 'Ordena de menos a más usuarios expuestos.', items: ['Pruebas locales', 'Entorno de staging', 'Canary', 'Producción completa'], explanation: 'La exposición crece a medida que aumenta la confianza.' },
      { prompt: 'Ordena el inicio del ciclo DevOps.', items: ['Planificar', 'Codificar', 'Construir', 'Probar'], explanation: 'Luego vienen liberar, desplegar, operar y monitorizar.' },
    ],
  },
  ia: {
    label: 'IA para equipos',
    questions: [
      [1, '¿Qué significa LLM?', ['Modelo de lenguaje grande', 'Lenguaje de máquina lineal', 'Librería de lógica modular', 'Lista de mejoras'], 0, 'Large Language Model: modelo entrenado con grandes cantidades de texto.', 'Glosario general de IA'],
      [1, '¿Qué es un prompt?', ['Una base de datos', 'La instrucción o texto de entrada para el modelo', 'Un tipo de servidor', 'Un error del modelo'], 1, 'La calidad del prompt influye mucho en la respuesta.', 'Glosario general de IA'],
      [1, 'Cuando un modelo da una respuesta plausible pero falsa, se dice que…', ['Compila', 'Alucina', 'Converge', 'Itera'], 1, 'Por eso conviene verificar los datos importantes.', 'Glosario general de IA'],
      [1, '¿Qué se recomienda antes de usar código generado por IA?', ['Publicarlo de inmediato', 'Revisarlo y probarlo', 'Borrar las pruebas', 'Desactivar el linter'], 1, 'El código generado se trata como cualquier otro cambio: revisión y pruebas.', 'Buenas prácticas de ingeniería'],
      [1, '¿Qué NO deberías pegar en una herramienta de IA sin autorización?', ['Una pregunta general', 'Secretos, credenciales o datos personales', 'Un texto público', 'Un ejemplo inventado'], 1, 'Protege la información sensible y sigue las políticas de tu organización.', 'Buenas prácticas de seguridad'],
      [1, '¿Qué es un chatbot?', ['Un antivirus', 'Un programa que conversa con personas', 'Un tipo de cable', 'Una hoja de cálculo'], 1, 'Responde mensajes en lenguaje natural.', 'Glosario general de IA'],
      [2, 'En un modelo de lenguaje, ¿qué es un token?', ['Una contraseña', 'Un fragmento de texto que procesa el modelo', 'Una moneda digital', 'Un usuario'], 1, 'Puede ser una palabra o parte de ella.', 'Glosario general de IA'],
      [2, '¿Qué es la ventana de contexto?', ['El tamaño de la pantalla', 'La cantidad máxima de tokens que el modelo considera a la vez', 'El historial del navegador', 'El tiempo de respuesta'], 1, 'Lo que queda fuera de la ventana no se tiene en cuenta.', 'Glosario general de IA'],
      [2, '¿En qué consiste el few-shot prompting?', ['Hacer pocas preguntas', 'Incluir ejemplos en el prompt', 'Usar un modelo pequeño', 'Limitar la respuesta a pocas palabras'], 1, 'Los ejemplos muestran al modelo el formato o estilo esperado.', 'Glosario general de IA'],
      [2, '¿Qué es RAG (generación aumentada con recuperación)?', ['Entrenar un modelo desde cero', 'Recuperar documentos relevantes para fundamentar la respuesta', 'Una métrica de rendimiento', 'Un lenguaje de programación'], 1, 'Se busca información y se añade al contexto antes de generar.', 'Glosario general de IA'],
      [2, '¿Qué controla habitualmente la «temperatura» de un modelo?', ['La velocidad', 'Cuán variada o aleatoria es la respuesta', 'El idioma', 'El costo'], 1, 'Valores bajos dan respuestas más predecibles.', 'Glosario general de IA'],
      [2, '¿Qué es una inyección de prompt?', ['Un prompt muy largo', 'Instrucciones maliciosas ocultas en el contenido que procesa el modelo', 'Un error de red', 'Una actualización del modelo'], 1, 'Por eso el contenido externo se trata como datos, no como órdenes.', 'OWASP Top 10 para aplicaciones LLM'],
      [3, '¿Qué es el fine-tuning?', ['Ajustar el brillo', 'Entrenar más un modelo preentrenado con datos específicos', 'Escribir mejores prompts', 'Comprimir un modelo'], 1, 'Adapta el modelo a una tarea o estilo concreto.', 'Glosario general de IA'],
      [3, '¿Qué son los embeddings?', ['Imágenes incrustadas', 'Vectores numéricos que representan el significado del texto', 'Contraseñas cifradas', 'Comentarios en el código'], 1, 'Permiten buscar textos por similitud de significado.', 'Glosario general de IA'],
      [3, '¿Qué significa «human-in-the-loop»?', ['Que la IA reemplaza a las personas', 'Que una persona revisa o aprueba las decisiones del sistema', 'Que el modelo aprende solo', 'Que no hay supervisión'], 1, 'Aporta control en decisiones de impacto.', 'Glosario general de IA'],
      [3, '¿Qué es el sobreajuste (overfitting)?', ['Un modelo que generaliza muy bien', 'Un modelo que memoriza los datos de entrenamiento y generaliza mal', 'Un modelo demasiado pequeño', 'Un servidor saturado'], 1, 'Rinde bien en entrenamiento y mal con datos nuevos.', 'Glosario general de IA'],
      [3, 'En IA, ¿qué es un sesgo?', ['Un error de sintaxis', 'Resultados sistemáticamente injustos o desviados por los datos o el diseño', 'Un tipo de token', 'Un modelo nuevo'], 1, 'Se mitiga revisando datos, métricas y casos de uso.', 'Glosario general de IA'],
      [3, '¿Qué es un agente de IA?', ['Una persona de soporte', 'Un sistema que usa un modelo para planificar y actuar con herramientas', 'Un antivirus', 'Un modelo sin memoria'], 1, 'Combina razonamiento del modelo con herramientas y pasos.', 'Glosario general de IA'],
    ],
    ordering: [
      { prompt: 'Ordena el flujo de una respuesta con RAG.', items: ['Recibir la pregunta', 'Buscar documentos relevantes', 'Añadirlos al contexto', 'Generar la respuesta'], explanation: 'Primero se recupera información y luego se genera con ella.' },
      { prompt: 'Ordena un uso responsable de código generado por IA.', items: ['Pedirlo con contexto claro', 'Revisar el código', 'Ejecutar las pruebas', 'Integrarlo con revisión de pares'], explanation: 'Contexto, revisión, pruebas e integración controlada.' },
      { prompt: 'Ordena las etapas de un proyecto de aprendizaje automático.', items: ['Recolectar datos', 'Entrenar el modelo', 'Evaluar el modelo', 'Desplegar el modelo'], explanation: 'Sin buenos datos y evaluación no conviene desplegar.' },
    ],
  },
};

const ORDER = ['scrum', 'agil', 'qa', 'devops', 'ia'];

function normalize(bankId, raw) {
  return {
    questions: raw.questions.map(([difficulty, text, options, answer, explanation, source], i) => ({
      id: `${bankId}-q${i + 1}`,
      bank: bankId,
      difficulty,
      text,
      options: [...options],
      answer,
      explanation,
      source,
    })),
    ordering: raw.ordering.map((o, i) => ({ id: `${bankId}-o${i + 1}`, bank: bankId, ...o, items: [...o.items] })),
  };
}

const BANKS = {};
for (const id of ORDER) BANKS[id] = { id, label: RAW[id].label, ...normalize(id, RAW[id]) };
BANKS.mixto = {
  id: 'mixto',
  label: 'Mixto',
  questions: ORDER.flatMap((id) => BANKS[id].questions),
  ordering: ORDER.flatMap((id) => BANKS[id].ordering),
};

const BANK_IDS = ['mixto', ...ORDER];
const QUESTIONS_BY_ID = new Map(BANKS.mixto.questions.map((q) => [q.id, q]));
const ORDERING_BY_ID = new Map(BANKS.mixto.ordering.map((o) => [o.id, o]));

function getBank(id) {
  return Object.hasOwn(BANKS, id) ? BANKS[id] : null;
}

/** Opciones públicas para la interfaz: sin contenido ni respuestas. */
function bankOptions() {
  return BANK_IDS.map((id) => ({ id, label: BANKS[id].label, count: BANKS[id].questions.length }));
}

/** Dificultad por nivel: ~30 % fáciles, el centro medias y ~30 % difíciles. */
function difficultyPlan(ladder) {
  const edge = Math.ceil(ladder * 0.3);
  return Array.from({ length: ladder }, (_, i) => (i < edge ? 1 : i >= ladder - edge ? 3 : 2));
}

/** Escalera de puntos tipo story points (Fibonacci): 1, 2, 3, 5, 8… (D-02). */
function ladderValues(ladder) {
  const values = [1, 2];
  while (values.length < ladder) values.push(values[values.length - 1] + values[values.length - 2]);
  return values.slice(0, ladder);
}

/** Dos seguros: aproximadamente al tercio y a los dos tercios (niveles 1-based). */
function safeLevels(ladder) {
  const first = Math.max(1, Math.round(ladder / 3));
  const second = Math.max(first + 1, Math.round((2 * ladder) / 3));
  return [first, second];
}

/** Máximo de rondas sin repetir preguntas con ese banco y esa escalera. */
function maxRounds(bankId, ladder) {
  const bank = getBank(bankId);
  if (!bank) return 0;
  const need = { 1: 0, 2: 0, 3: 0 };
  for (const d of difficultyPlan(ladder)) need[d] += 1;
  let rounds = Infinity;
  for (const d of [1, 2, 3]) {
    const available = bank.questions.filter((q) => q.difficulty === d).length;
    if (need[d] > 0) rounds = Math.min(rounds, Math.floor(available / need[d]));
  }
  return Number.isFinite(rounds) ? rounds : 0;
}

/** Validación estructural del contenido (también la usan las pruebas). */
function validateBanks() {
  const problems = [];
  const texts = new Set();
  for (const q of BANKS.mixto.questions) {
    if (![1, 2, 3].includes(q.difficulty)) problems.push(`${q.id}: dificultad`);
    if (typeof q.text !== 'string' || q.text.length < 10 || q.text.length > 200) problems.push(`${q.id}: enunciado`);
    if (!Array.isArray(q.options) || q.options.length !== 4) problems.push(`${q.id}: opciones`);
    else if (new Set(q.options.map((o) => o.toLowerCase())).size !== 4) problems.push(`${q.id}: opciones repetidas`);
    if (q.options.some((o) => typeof o !== 'string' || o.length === 0 || o.length > 80)) problems.push(`${q.id}: longitud de opción`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) problems.push(`${q.id}: respuesta`);
    if (typeof q.explanation !== 'string' || q.explanation.length === 0 || q.explanation.length > 280) problems.push(`${q.id}: explicación`);
    const key = q.text.toLowerCase();
    if (texts.has(key)) problems.push(`${q.id}: enunciado duplicado`);
    texts.add(key);
  }
  for (const o of BANKS.mixto.ordering) {
    if (!Array.isArray(o.items) || o.items.length !== 4 || new Set(o.items).size !== 4) problems.push(`${o.id}: elementos`);
    if (o.items.some((item) => item.length > 80)) problems.push(`${o.id}: longitud de elemento`);
  }
  return problems;
}

module.exports = {
  BANK_IDS,
  getBank,
  bankOptions,
  difficultyPlan,
  ladderValues,
  safeLevels,
  maxRounds,
  validateBanks,
  questionById: (id) => QUESTIONS_BY_ID.get(id) ?? null,
  orderingById: (id) => ORDERING_BY_ID.get(id) ?? null,
};
