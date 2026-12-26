import { useAnimatedNumber } from "../hooks";
import { num } from "../format";

// Jauge semi-circulaire : de 0 % (gauche) a 100 % (droite).
// Geometrie : centre (100, 100), le demi-cercle passe par le haut.

const CX = 100;
const CY = 100;

// Point du cercle de rayon r pour un pourcentage p (0 -> gauche, 100 -> droite)
function point(r, p) {
  const angle = Math.PI * (1 - p / 100); // 180 degres a 0 degre
  return [CX + r * Math.cos(angle), CY - r * Math.sin(angle)];
}

// Arc de cercle entre deux pourcentages
function arc(r, from, to) {
  const [x1, y1] = point(r, from);
  const [x2, y2] = point(r, to);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
}

const ZONES = [
  { from: 0, to: 30, color: "#CFE8DF" },
  { from: 30, to: 60, color: "#F4E7B5" },
  { from: 60, to: 100, color: "#FFD9C9" },
];

export default function Gauge({ probability, color, threshold = 40 }) {
  const target = probability * 100;
  const shown = useAnimatedNumber(target, 700);
  const [tx1, ty1] = point(64, threshold);
  const [tx2, ty2] = point(96, threshold);

  return (
    <svg viewBox="0 0 200 124" className="gauge" role="img" aria-label={`Probabilité de défaut ${num(target, 1)} %`}>
      {/* anneau exterieur : les 3 zones de decision */}
      {ZONES.map((z) => (
        <path key={z.from} d={arc(88, z.from, z.to)} stroke={z.color} strokeWidth="8" fill="none" />
      ))}
      {/* arc interieur : piste grise puis valeur coloree qui se remplit */}
      <path d={arc(72, 0, 100)} stroke="#E8EEEA" strokeWidth="14" fill="none" strokeLinecap="round" />
      <path
        d={arc(72, 0, 100)}
        pathLength="100"
        stroke={color}
        strokeWidth="14"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${Math.max(shown, 0.6)} 100`}
      />
      {/* repere du seuil recommande */}
      <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke="#14282A" strokeWidth="2.2" />
      <text x={CX} y={CY - 14} textAnchor="middle" className="gauge-value" fill="#14282A">
        {num(shown, 1)} %
      </text>
      <text x={CX} y={CY + 6} textAnchor="middle" className="gauge-caption" fill="#566B67">
        probabilité de défaut estimée
      </text>
    </svg>
  );
}
