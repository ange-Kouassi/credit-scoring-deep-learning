import { useEffect, useState } from "react";
import { predict } from "../api";
import { useDebounced } from "../hooks";
import { num } from "../format";
import { Card } from "../components/ui";
import Gauge from "../components/Gauge";

const SMIC = 75_000;

const INITIAL = {
  age: 35,
  income_fcfa: 1_000_000,
  dependents: 1,
  debt_ratio: 0.3,
  utilization: 0.25,
  open_credits: 5,
  real_estate: 1,
  late_30: 0,
  late_60: 0,
  late_90: 0,
};

// Cas types pour demontrer le simulateur en un clic
const SCENARIOS = [
  { label: "Salarié stable", values: INITIAL },
  {
    label: "Fortement endetté",
    values: { ...INITIAL, age: 29, income_fcfa: 400_000, dependents: 3, debt_ratio: 1.4, utilization: 0.92, open_credits: 9 },
  },
  {
    label: "Retards répétés",
    values: { ...INITIAL, age: 31, income_fcfa: 600_000, debt_ratio: 0.6, utilization: 0.7, late_30: 2, late_60: 1, late_90: 2 },
  },
];

const ZONE_COLORS = { granted: "#007A5E", watch: "#D9A400", refused: "#FF6B35" };

// Curseur avec valeur affichee en direct
function Slider({ label, value, min, max, step, onChange, display, hint }) {
  return (
    <div className="field">
      <div className="field-head">
        <label>{label}</label>
        <span className="field-value">{display(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

// Champ numerique entier borne
function NumberField({ label, value, min, max, step = 1, onChange }) {
  return (
    <div className="field">
      <div className="field-head">
        <label>{label}</label>
      </div>
      <input
        type="number"
        className="input"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(Number.isNaN(v) ? min : Math.min(max, Math.max(min, v)));
        }}
      />
    </div>
  );
}

export default function Simulator() {
  const [profile, setProfile] = useState(INITIAL);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const set = (key) => (value) => setProfile((p) => ({ ...p, [key]: value }));

  // La prediction se relance 250 ms apres le dernier changement du formulaire
  const debounced = useDebounced(profile, 250);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    predict(debounced, controller.signal)
      .then((r) => {
        setResult(r);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        if (e.name === "AbortError") return; // requete remplacee par une plus recente
        setError(e);
        setLoading(false);
      });
    return () => controller.abort();
  }, [debounced]);

  const color = result ? ZONE_COLORS[result.decision.key] : "#007A5E";

  return (
    <div className="sim-grid">
      <Card title="Profil du client" note="Le résultat se met à jour automatiquement.">
        <div className="chips">
          {SCENARIOS.map((s) => (
            <button key={s.label} className="chip" onClick={() => setProfile(s.values)}>
              {s.label}
            </button>
          ))}
        </div>

        <h4 className="form-section">Situation</h4>
        <div className="form-row">
          <NumberField label="Âge" value={profile.age} min={18} max={90} onChange={set("age")} />
          <NumberField label="Personnes à charge" value={profile.dependents} min={0} max={15} onChange={set("dependents")} />
        </div>
        <NumberField
          label="Revenu mensuel (FCFA)"
          value={profile.income_fcfa}
          min={0}
          max={30_000_000}
          step={50_000}
          onChange={set("income_fcfa")}
        />
        <div className="field-hint">
          Soit {num(profile.income_fcfa / SMIC, 1)} fois le SMIC ivoirien (75 000 FCFA).
        </div>

        <h4 className="form-section">Endettement</h4>
        <Slider
          label="Ratio d'endettement"
          value={profile.debt_ratio}
          min={0}
          max={3}
          step={0.05}
          onChange={set("debt_ratio")}
          display={(v) => num(v, 2)}
          hint="Mensualités de dettes divisées par le revenu mensuel."
        />
        <Slider
          label="Taux d'utilisation du crédit"
          value={profile.utilization}
          min={0}
          max={1}
          step={0.01}
          onChange={set("utilization")}
          display={(v) => `${num(v * 100)} %`}
          hint="Crédit utilisé divisé par crédit disponible."
        />
        <div className="form-row">
          <NumberField label="Crédits ouverts" value={profile.open_credits} min={0} max={50} onChange={set("open_credits")} />
          <NumberField label="Prêts immobiliers" value={profile.real_estate} min={0} max={15} onChange={set("real_estate")} />
        </div>

        <h4 className="form-section">Historique de paiement</h4>
        <div className="form-row three">
          <NumberField label="30-59 jours" value={profile.late_30} min={0} max={20} onChange={set("late_30")} />
          <NumberField label="60-89 jours" value={profile.late_60} min={0} max={20} onChange={set("late_60")} />
          <NumberField label="90 jours et +" value={profile.late_90} min={0} max={20} onChange={set("late_90")} />
        </div>
      </Card>

      <div className={`stack ${loading ? "is-loading" : ""}`}>
        {error && (
          <div className="error-box">
            <strong>Évaluation impossible.</strong>
            <p>{error.message}</p>
          </div>
        )}

        {result && (
          <>
            <Card title="Probabilité de défaut estimée" note="Le trait noir marque le seuil recommandé de 40 %.">
              <Gauge probability={result.probability} color={color} />
              <div className="verdict" style={{ "--c": color }}>
                <div className="verdict-title">{result.decision.label}</div>
                <div>{result.decision.advice}</div>
              </div>
            </Card>

            <Card title="Décision selon le seuil retenu" note="Un seuil plus bas bloque plus de dossiers mais détecte plus de défauts.">
              <div className="threshold-row">
                {result.thresholds.map((t) => (
                  <div key={t.threshold} className="threshold">
                    <div className="threshold-label">Seuil {num(t.threshold, 2)}</div>
                    <div className="threshold-verdict" style={{ color: t.granted ? "#007A5E" : "#FF6B35" }}>
                      {t.granted ? "Accordé" : "Refusé"}
                    </div>
                    <div className="threshold-tag">{t.recommended ? "seuil retenu" : "\u00a0"}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Points d'attention" note="Règles simples, indépendantes du modèle, pour situer le dossier.">
              {result.points.length ? (
                <ul className="points">
                  {result.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Aucun signal d'alerte sur les critères suivis.</p>
              )}
            </Card>

            <p className="caveat">
              Le modèle a été entraîné avec des poids de classe : sa probabilité surestime la fréquence réelle de défaut
              (6,68 %) et sert surtout à classer les dossiers. Les revenus d'entraînement viennent de dollars convertis
              en FCFA (médiane d'environ 3,2 M FCFA) : un revenu très bas sera jugé plus risqué qu'il ne le serait avec
              des données locales.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
