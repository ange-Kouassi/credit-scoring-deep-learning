import { useAnimatedNumber } from "../hooks";

// Carte blanche avec titre et note optionnels
export function Card({ title, note, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      {title && <h3 className="card-title">{title}</h3>}
      {note && <p className="card-note">{note}</p>}
      {children}
    </section>
  );
}

// Carte indicateur : la valeur s'anime de 0 jusqu'a sa valeur finale
export function Kpi({ label, value, format, sub, accent = "var(--g600)" }) {
  const animated = useAnimatedNumber(value, 900, 0);
  return (
    <div className="card kpi" style={{ "--accent": accent }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{format(animated)}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

export function Callout({ children }) {
  return <div className="callout">{children}</div>;
}

// Squelette de chargement (evite un ecran vide)
export function Skeleton({ height = 260 }) {
  return <div className="skeleton" style={{ height }} />;
}

export function ErrorBox({ error }) {
  return (
    <div className="error-box">
      <strong>Impossible de charger les données.</strong>
      <p>{error?.message}</p>
      <p>
        Vérifiez que l'API tourne : <code>uvicorn api.main:app --port 8000</code>
      </p>
    </div>
  );
}

// Petites icones de navigation (traits simples, heritent de la couleur du texte)
const ICONS = {
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  sliders: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  database:
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
};

export function Icon({ name }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
