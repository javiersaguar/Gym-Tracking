import { Sheet } from '../../components/Sheet';

type Source = { claim: string; text: string; cite: string; url: string };

/** Cada umbral de Progreso con el estudio del que sale. Los enlaces necesitan
 *  conexión; lo demás, no. */
const SOURCES: Source[] = [
  {
    claim: 'Cómo se cuentan las series',
    text: 'Una entera para el músculo que hace el ejercicio y media para el que ayuda. De las tres formas de contar que compararon en 67 estudios, es la que mejor explica cuánto se crece.',
    cite: 'Pelland y otros, Sports Medicine, 2026',
    url: 'https://doi.org/10.1007/s40279-025-02344-w',
  },
  {
    claim: 'Al menos 10 series por semana',
    text: 'La IUSCA propone unas 10 series semanales por músculo como referencia general. Hay personas que progresan con menos.',
    cite: 'Schoenfeld y otros, International Journal of Strength and Conditioning, 2021',
    url: 'https://journal.iusca.org/index.php/Journal/article/view/81',
  },
  {
    claim: 'Hasta unas 20',
    text: 'En hombres jóvenes entrenados, la revisión propone entre 12 y 20 series. Superar 20 aportó ventajas para el tríceps, con resultados similares en bíceps y cuádriceps.',
    cite: 'Baz-Valle y otros, Journal of Human Kinetics, 2022',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877',
  },
  {
    claim: 'Dos días por semana',
    text: 'La app usa dos días como referencia para repartir el trabajo. Con el mismo volumen semanal, la frecuencia por sí sola tiene poco efecto sobre el crecimiento.',
    cite: 'Schoenfeld, Grgic y Krieger, Journal of Sports Sciences, 2019',
    url: 'https://pubmed.ncbi.nlm.nih.gov/30558493/',
  },
  {
    claim: 'Terminar cerca del fallo',
    text: 'El análisis relacionó entrenar cerca del fallo con mayor crecimiento muscular. La app considera alto el esfuerzo con tres repeticiones en reserva o menos.',
    cite: 'Robinson y otros, Sports Medicine, 2024',
    url: 'https://doi.org/10.1007/s40279-024-02069-2',
  },
  {
    claim: 'Las 48 horas de descanso',
    text: 'En press de banca y sentadilla, llegar al fallo retrasó la recuperación durante las siguientes 24 a 48 horas. La app usa 48 horas como referencia.',
    cite: 'Morán-Navarro y otros, European Journal of Applied Physiology, 2017',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28965198/',
  },
  {
    claim: 'El margen del 4,2 %',
    text: 'Es la mediana de la variabilidad entre pruebas de fuerza máxima en 32 estudios. La app la usa como margen orientativo para el máximo estimado.',
    cite: 'Grgic y otros, Sports Medicine - Open, 2020',
    url: 'https://link.springer.com/article/10.1186/s40798-020-00260-z',
  },
  {
    claim: 'Tres minutos entre series',
    text: 'En 21 hombres entrenados, descansar tres minutos entre series dio mejores resultados de fuerza y crecimiento en algunos músculos que descansar uno.',
    cite: 'Schoenfeld y otros, Journal of Strength and Conditioning Research, 2016',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26605807/',
  },
];

export function Fuentes({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="De dónde salen estas cifras">
      <p className="text-body text-ink-muted">
        Son medias de otras personas. Sirven para orientarte, y si tu cuerpo dice otra cosa manda tu cuerpo.
      </p>
      <ul className="mt-6 grid grid-cols-1 gap-6 pb-2">
        {SOURCES.map((s) => (
          <li key={s.url}>
            <h3 className="text-body font-semibold text-ink">{s.claim}</h3>
            <p className="mt-1 text-caption text-ink-muted">{s.text}</p>
            <a
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-block py-1 text-caption font-medium text-accent underline decoration-accent/30 underline-offset-4 hover:text-accent-deep"
            >
              {s.cite}
            </a>
          </li>
        ))}
      </ul>
      <h3 className="mt-8 text-body font-semibold text-ink">Lo que decide la app</h3>
      <p className="mt-1 text-caption text-ink-muted">
        La app calcula la nota de cada músculo. Las series por semana aportan la mitad. El resto se reparte entre frecuencia, esfuerzo y progreso según los datos disponibles.
      </p>
      <p className="mt-2 pb-2 text-caption text-ink-muted">
        El máximo a una repetición se estima con la fórmula de Epley. Para comparar sesiones, la app también estima el efecto de los descansos y las repeticiones en reserva.
      </p>
    </Sheet>
  );
}
