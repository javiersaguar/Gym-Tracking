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
    text: 'Es el mínimo general por músculo para crecer lo posible, según la posición oficial de la asociación internacional de fuerza y acondicionamiento.',
    cite: 'Schoenfeld y otros, International Journal of Strength and Conditioning, 2021',
    url: 'https://doaj.org/article/21fe02822a3a40df837e8e759202aa5a',
  },
  {
    claim: 'Hasta unas 20',
    text: 'En gente que ya entrena, de 12 a 20 funcionó bien, y pasar de 20 no dio más en cuádriceps ni en bíceps.',
    cite: 'Baz-Valle y otros, Journal of Human Kinetics, 2022',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877',
  },
  {
    claim: 'Dos días por semana',
    text: 'Dar a cada músculo dos días va mejor que darle uno. Con las mismas series totales la diferencia es pequeña, y por eso pesa poco en la nota.',
    cite: 'Schoenfeld, Ogborn y Krieger, Sports Medicine, 2016',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27102172/',
  },
  {
    claim: 'Terminar cerca del fallo',
    text: 'Cuantas menos repeticiones se dejan en la recámara, más se crece. Para ganar fuerza importa mucho menos.',
    cite: 'Robinson y otros, Sports Medicine, 2024',
    url: 'https://doi.org/10.1007/s40279-024-02069-2',
  },
  {
    claim: 'Las 48 horas de descanso',
    text: 'Después de llegar al fallo, la fuerza tarda entre uno y dos días en volver del todo.',
    cite: 'Morán-Navarro y otros, European Journal of Applied Physiology, 2017',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28965198/',
  },
  {
    claim: 'El margen del 4,2 %',
    text: 'Es lo que cambia, de mediana, el peso máximo de una persona entre dos pruebas seguidas. Por debajo de eso no se puede decir que hayas subido ni bajado.',
    cite: 'Grgic y otros, Sports Medicine - Open, 2020',
    url: 'https://link.springer.com/article/10.1186/s40798-020-00260-z',
  },
  {
    claim: 'Tres minutos entre series',
    text: 'Con ejercicios grandes, descansar tres minutos dio más fuerza y más músculo que descansar uno.',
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
        La nota de 0 a 100 de cada músculo no viene de ningún estudio. La mitad son las series por semana, y la otra mitad, a partes
        iguales, los días, el esfuerzo y el progreso.
      </p>
      <p className="mt-2 pb-2 text-caption text-ink-muted">
        El máximo a una repetición es una estimación con la fórmula de Epley, a partir del peso y las repeticiones de tu mejor serie.
      </p>
    </Sheet>
  );
}
