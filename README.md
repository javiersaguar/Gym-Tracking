# Gym Tracking

App personal de seguimiento de entrenamiento. Trae la rutina ya cargada, cronómetro de descanso,
y un análisis de cada sesión que mide el progreso por grupo muscular. La aplicación instalada funciona sin conexión. Los datos se guardan en el navegador del dispositivo.

## Qué hace

- **Portada de entrada.** Al abrir la app no te cae encima un panel de control: una portada dice qué día
  toca, con un solo botón para empezar y las secciones como un índice. Desde dentro, la marca de la
  barra superior devuelve siempre aquí.
- **La rutina ya está dentro.** Gimnasio tiene 11 días, con descanso entre el segundo día y pierna. El primer press de cada día de pecho se hace en multipower. Pueblo tiene cuatro días de espalda, pecho, brazo y pierna. Cada rutina conserva su posición y admite cambios de orden, ejercicios y series.
- **Apuntar una serie son dos toques.** Al marcar una serie se completan los huecos con el peso y las repeticiones del mismo día del ciclo anterior. Si falta esa referencia, se busca otro día del mismo gimnasio y se indica cuál es. Los valores escritos a mano tienen prioridad.
- **Pesos.** En Gimnasio solo los ejercicios seleccionados avanzan por placas. Pueblo mantiene su escala propia. La prensa y la jaca se cargan con discos en los dos. Los jalones pasan de 68 a 77 kg y después suben de 9 en 9. En los demás ejercicios se usa el salto configurable de Ajustes, por defecto 2,5 kg. Toca la cifra para escribir el peso manualmente.
- **Cada gimnasio, sus marcas.** El mismo ejercicio en otro sitio es otra máquina. El peso propuesto, los récords, el índice y las gráficas de fuerza comparan solo entrenos del mismo gimnasio. Las series por semana, la recuperación y los kilos totales sí suman los dos.
- **Dos cronómetros.** Uno mide la sesión entera desde que empiezas; el otro arranca solo al marcar una
  serie y lo paras tú cuando vas a la siguiente. Sin objetivo que cumplir: en un gimnasio lleno el
  descanso lo decide la cola de la prensa. El tiempo se calcula desde el instante de arranque, así que
  no se pierde un segundo aunque bloquees el móvil o el sistema mate la app en segundo plano.
- **RIR en cada serie.** Un toque para apuntar cuántas repeticiones te quedaban, con la pregunta
  escrita entera al lado. Es lo que separa «7 y podía con dos más» de «7 y me morí», y lo que permite
  saber si una sesión floja fue falta de fuerza o falta de ganas.
- **Ejercicios a un brazo, con cada lado por su cuenta.** La gironda, el pull over y la extensión de
  tríceps vienen ya así; cualquier otro se puede cambiar en el propio entreno, porque un día suelto se
  hace a un brazo lo que normalmente va a dos. Cada lado lleva su peso y sus repeticiones, el tonelaje
  suma los dos y los récords los firma el lado que los haya hecho.
- **Repeticiones parciales, además del RIR.** Son la otra mitad de la misma pregunta —cómo acabó la
  serie—, así que van en la misma tarjeta. Cuentan media repetición en el tonelaje y **no** entran en el
  1RM estimado: un recorrido a medias mueve trabajo, pero no demuestra fuerza en el rango completo.
- **Descansos cortos.** Por defecto, un descanso medido de menos de 60 segundos cuenta como 180 segundos. Se conserva la medición para recuperarla al cambiar la regla. Los tiempos manuales y los descansos entre lados son independientes de esta corrección.
- **El descanso se puede corregir a mano**, tocando el propio rótulo. Olvidarse del cronómetro es lo
  normal, y un descanso mal apuntado no deja un hueco inocente: es lo que el algoritmo usa para separar
  la mejora real del efecto del descanso, así que una cifra mala tuerce la lectura de la sesión entera.
  También se apunta y se ve el **descanso entre ejercicios**, que es el que más varía porque incluye
  esperar a que se libere la máquina.
- **El descanso se queda escrito entre serie y serie.** Al parar el cronómetro, el tiempo medido
  aparece justo donde ocurrió y se queda ahí: al mirar la tarjeta después se ve el ritmo real del
  ejercicio sin abrir nada.
- **Aviso de versión nueva.** La app descarga la actualización en segundo plano. Si hay un entreno abierto, espera a que la aceptes fuera de la pantalla de entreno.
- **Análisis al cerrar el entreno.** Índice de progreso por grupo muscular, récords batidos, lectura de
  qué ha pasado y qué peso tocar la próxima vez en cada ejercicio.
- **Progreso, en cinco vistas** y con el tramo de días que elijas (7, 14, 30, 90 o un año):
  - **Mapa** — una figura en tres dimensiones que **se gira los 360 grados arrastrando** y se acerca
    pellizcando, donde **cada músculo es una pieza del cuerpo** y se colorea él, no una mancha encima.
    Al tocar un músculo sale su nombre y, desde ahí, se entra a su **mapa de detalle**: el grupo
    abierto por porciones, cada una con su propio color según el trabajo que ha recibido —las tres
    cabezas del tríceps, las cuatro del cuádriceps, la espalda separada en trapecio, dorsal, redondo y
    romboides—. Escala térmica como la de un mapa del tiempo: azul lo menos entrenado, rojo lo más. El
    color no son los kilos: es cómo de atendido está el grupo, mezclando volumen semanal, frecuencia,
    RIR y progreso.
  - **Ciclo** compara cada día con la última vez que se hizo ese mismo día en la misma rutina.
  - **Kilos** — tonelaje total por músculo y por ejercicio, desde series × repeticiones × peso.
  - **Fuerza** — evolución del 1RM estimado, tonelaje sesión a sesión y **tabla de récords por
    repetición** (mejor peso a 5, a 8, a 10…) de cada ejercicio.
  - **Descanso** — nube de puntos de descanso frente a rendimiento con la curva del modelo encima,
    para comprobar con tus propios datos si la fórmula te describe.
- **Miniaturas animadas.** Cada ejercicio muestra una repetición al llegar a él. Al tocar la imagen se abre la demostración, con giro manual y opción de repetirla. El descanso puede atenuar la pantalla tras 12 segundos de inactividad.
- **Datos de ejemplo.** Abajo del todo en la portada hay un botón que carga un histórico de catorce
  semanas para poder recorrer la app llena antes de tener datos propios: el mapa coloreado, las
  gráficas con forma, los récords y el registro. Está construido para enseñar lo que la app sabe
  hacer —progresión que se aplana, una semana de descarga, dos semanas con el gimnasio lleno y los
  descansos disparados, y un par de grupos desatendidos para que el mapa no salga todo verde—. El
  ejemplo vive solo en memoria: **no toca tus datos**, no se guarda, y se acaba al cerrar la pestaña.
- **Registro completo.** Cada entreno desplegable serie a serie: ejercicio, peso, repeticiones, RIR y
  el descanso que precedió a cada una. Exportable a CSV.

## Cómo avanza el ciclo

El día que toca no se guarda: se calcula. El ciclo arranca donde lo dejaste —el día de tu última
sesión— y avanza uno. A partir de ahí, **cada día de calendario de más solo sirve para gastar días de
descanso**: en cuanto llega a un día de entreno, se para y te espera ahí, den igual los días que pasen.

Así, el descanso pasa solo —es un día del calendario, no una tarea pendiente, y no tendría sentido
tener que marcarlo—, pero un viaje o una semana de exámenes no te saltan entrenos: al volver sigues
donde estabas y la pantalla de Hoy te lo dice para que no parezca que la app se ha quedado colgada.

La posición se re-ancla siempre al día que **entrenas**, no a una cuenta interna: si eliges el día 5 a
mano, mañana toca el 6.

## Cómo se mide el progreso

El índice de cada grupo combina un 55 % de fuerza estimada y un 45 % de volumen ajustado. La referencia de cada ejercicio es la mediana de hasta tres sesiones del mismo día del ciclo. El valor 100 indica que se ha igualado esa referencia. El índice de la sesión pondera los grupos por tonelaje.

- **Fuerza.** La estimación de Epley usa el peso y las repeticiones completas. Para calcular la capacidad se añaden las repeticiones en reserva (RIR) y se limita el total a 15.
- **Volumen.** El tonelaje suma el peso por las repeticiones de cada lado. Cada parcial cuenta como media repetición. Para comparar sesiones, la app estima el efecto de los descansos y reduce ese ajuste cuando quedan más repeticiones en reserva.
- **Descansos.** El modelo de la app usa la curva `0,5 + 0,5 × (1 − exp(−segundos / 110))` para la segunda serie y un factor de 0,97 por cada serie posterior. La gráfica compara las repeticiones con la primera serie a igual carga y excluye las correcciones automáticas.
- **Series.** Se cuenta una serie por músculo principal y media por músculo auxiliar. El reparto de kilos usa las proporciones del catálogo. La aplicación distingue los músculos que solo estabilizan la carga.
- **Mapa.** El trabajo semanal aporta la mitad de la nota. El resto se reparte entre frecuencia, esfuerzo y progreso según los datos disponibles. El detalle distribuye las series del grupo entre sus porciones. La vista de recuperación muestra el tiempo desde el último trabajo de al menos dos series, con 48 horas como referencia orientativa.

Los parámetros de la curva y los pesos de los índices son decisiones de la aplicación. En **Progreso → De dónde salen estas cifras** se explican los límites y se enlazan los estudios sobre [volumen y frecuencia](https://doi.org/10.1007/s40279-025-02344-w), [variabilidad del 1RM](https://doi.org/10.1186/s40798-020-00260-z) y [recuperación](https://pubmed.ncbi.nlm.nih.gov/28965198/).

## Instalación y datos

En iOS, abre la app en Safari y usa **Compartir → Añadir a pantalla de inicio**. En Android usa **Instalar aplicación** en el menú del navegador. La primera visita descarga los archivos necesarios para entrenar sin conexión.

El historial y la sesión en curso se guardan por separado en `localStorage`. La migración conserva la clave antigua. Desde la versión 4, la rutina principal usa elevaciones laterales en máquina. IndexedDB guarda copias automáticas cuando se termina un entreno y antes de actualizar, importar, recuperar o borrar datos. Ambas formas de almacenamiento dependen del navegador y del dispositivo.

En **Ajustes → Tus datos** puedes descargar el JSON completo y restaurarlo. El CSV sirve para consultar o importar sesiones. En el ejemplo, la sesión y el cronómetro se mantienen aislados del registro real.

## Desarrollo

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

El build comprueba TypeScript, compila la aplicación y genera el service worker. El modo sin conexión está disponible en producción y en la vista previa. Para desplegar en un subdirectorio, define `BASE_PATH` con las barras inicial y final.

- `src/lib/` contiene las rutinas, el cálculo de referencias, el registro, la migración, las copias y el análisis.
- `src/screens/` contiene las pantallas y las cinco vistas de Progreso.
- `src/components/` contiene los controles, las gráficas y los visores.
- `src/assets/` contiene la anatomía, la textura y la figura articulada. Los visores usan WebGL 2 y se cargan bajo demanda. El mapa deja de dibujar cuando está quieto. Las miniaturas estáticas se reutilizan desde la caché.
- `scripts/build-sw.mjs` prepara la caché de cada versión y valida los archivos antes de activarla.

## Créditos

[BodyParts3D](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html), © The Database Center for Life Science licensed under [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

La malla se simplificó y se ajustó el volumen. Se añadieron el dorsal ancho, el recto y el transverso abdominales y el ligamento de la columna. La figura articulada tiene cabeza de maniquí y manos cerradas.

[Phosphor Icons](https://github.com/phosphor-icons/core/blob/main/LICENSE), licencia MIT. [Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif), licencia OFL.

## Despliegue

`.github/workflows/deploy.yml` prueba y compila cada rama, y publica en GitHub Pages la **rama por
defecto del repositorio** (la compara con `default_branch`, no con un nombre escrito a mano, para que
el despliegue no deje de dispararse por llamarse la rama de otra forma).

El propio workflow intenta activar Pages por API en el primer despliegue. Si GitHub lo rechaza, hay que
activarlo a mano una vez en **Settings → Pages → Source → GitHub Actions**.

La app queda en `https://<usuario>.github.io/<repo>/`.
