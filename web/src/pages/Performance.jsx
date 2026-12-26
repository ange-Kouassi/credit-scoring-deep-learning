import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getPerformance } from "../api";
import { useFetch } from "../hooks";
import { num, pct } from "../format";
import { Callout, Card, ErrorBox, Skeleton } from "../components/ui";
import { COLORS, axisProps, gridProps, tooltipProps } from "../components/chartKit";

const ARCHITECTURE = `Entrée (14 variables)
  Dense 128 (ReLU) > BatchNormalization > Dropout 0,3
  Dense 64  (ReLU) > BatchNormalization > Dropout 0,3
  Dense 32  (ReLU) > BatchNormalization > Dropout 0,2
  Dense 1   (sigmoïde)

13 185 paramètres | optimiseur Adam (taux 0,001)
Déséquilibre géré par poids de classe : {0: 0,5358 ; 1: 7,4803}
Arrêt anticipé : 38 époques, meilleure époque : 28`;

export default function Performance() {
  const { data, error, loading } = useFetch(getPerformance);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Skeleton height={420} />;

  const best = data.auc[data.auc.length - 1];
  const gain = best.auc - data.auc[0].auc;
  const thresholds = data.thresholds.map((t) => ({
    ...t,
    label: num(t.threshold, 2),
    recallPct: t.recall * 100,
  }));

  return (
    <div className="stack">
      <div className="grid-2 uneven">
        <Card title="AUC par modèle" note="Aire sous la courbe ROC. 0,5 correspond au hasard.">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={data.auc} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 0 }}>
              <CartesianGrid stroke={COLORS.grid} horizontal={false} />
              <XAxis type="number" domain={[0.5, 0.95]} {...axisProps} tickFormatter={(v) => num(v, 2)} />
              <YAxis type="category" dataKey="name" width={150} {...axisProps} />
              <Tooltip {...tooltipProps} formatter={(v) => [num(v, 4), "AUC"]} />
              <Bar
                dataKey="auc"
                radius={[0, 8, 8, 0]}
                barSize={30}
                label={{ position: "right", fill: COLORS.ink, fontSize: 12.5, formatter: (v) => num(v, 4) }}
              >
                {data.auc.map((m, i) => (
                  <Cell key={m.name} fill={i === data.auc.length - 1 ? COLORS.green : COLORS.greenSoft} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <Callout>
            Le réseau de neurones l'emporte de peu (+{num(gain, 3)} d'AUC sur la régression logistique). L'écart entre
            modèles est faible : le choix du seuil de décision pèse davantage.
          </Callout>
        </Card>

        <Card
          title="Choix du seuil de décision"
          note={`Réseau de neurones, ${num(data.n_test)} clients de test dont environ ${num(data.expected_defaults)} défauts`}
        >
          <ResponsiveContainer width="100%" height={310}>
            <ComposedChart data={thresholds} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis yAxisId="left" {...axisProps} tickFormatter={(v) => num(v)} width={56} />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                {...axisProps}
                tickFormatter={(v) => `${v} %`}
                width={48}
              />
              <Tooltip
                {...tooltipProps}
                formatter={(v, name) => (name === "Défauts détectés" ? [`${num(v)} %`, name] : [num(v), name])}
                labelFormatter={(l) => `Seuil ${l}`}
              />
              <Legend verticalAlign="top" height={32} iconType="circle" />
              <Bar yAxisId="left" dataKey="blocked" name="Dossiers bloqués" fill={COLORS.orange} radius={[8, 8, 0, 0]} maxBarSize={56}>
                {thresholds.map((t) => (
                  <Cell key={t.label} fill={t.recommended ? COLORS.orange : COLORS.orangeSoft} />
                ))}
              </Bar>
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="recallPct"
                name="Défauts détectés"
                stroke={COLORS.green}
                strokeWidth={3}
                dot={{ r: 5, fill: COLORS.green, strokeWidth: 0 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card
        title="Détail par seuil"
        note="Le seuil de 0,40 est retenu : il détecte 84 % des défauts en bloquant environ un quart des dossiers."
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Seuil</th>
                <th className="num">Défauts détectés (rappel)</th>
                <th className="num">Précision estimée</th>
                <th className="num">Dossiers bloqués sur {num(data.n_test)}</th>
                <th>Retenu</th>
              </tr>
            </thead>
            <tbody>
              {thresholds.map((t) => (
                <tr key={t.label} className={t.recommended ? "row-highlight" : ""}>
                  <td>{t.label}</td>
                  <td className="num">{pct(t.recall * 100, 0)}</td>
                  <td className="num">{pct(t.precision * 100, 0)}</td>
                  <td className="num">{num(t.blocked)}</td>
                  <td>{t.recommended ? "Oui" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="caveat">
          Précision estimée à partir du rappel arrondi et de {num(data.expected_defaults)} défauts attendus dans
          l'échantillon de test (6,68 % de {num(data.n_test)}).
        </p>
      </Card>

      <Card title="Architecture du réseau de neurones">
        <pre className="code-block">{ARCHITECTURE}</pre>
      </Card>
    </div>
  );
}
