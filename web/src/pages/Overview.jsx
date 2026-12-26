import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getOverview } from "../api";
import { useFetch } from "../hooks";
import { num, pct } from "../format";
import { Callout, Card, ErrorBox, Kpi, Skeleton } from "../components/ui";
import { COLORS, axisProps, barLabel, gridProps, tooltipProps } from "../components/chartKit";

export default function Overview() {
  const { data, error, loading } = useFetch(getOverview);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Skeleton height={420} />;

  const { kpis, outcome, age, age_average: average, income, delays, insight } = data;
  const delayColors = [COLORS.green, COLORS.amber, COLORS.orange, COLORS.rust];

  return (
    <div className="stack">
      {/* Indicateurs cles */}
      <div className="grid-4">
        <Kpi label="Clients analysés" value={kpis.clients} format={(v) => num(v)} sub="après nettoyage des données" />
        <Kpi
          label="Taux de défaut"
          value={kpis.default_rate}
          format={(v) => pct(v, 2)}
          sub="jeu de données déséquilibré"
          accent="var(--orange)"
        />
        <Kpi
          label="Revenu mensuel médian"
          value={kpis.median_income}
          format={(v) => `${num(v / 1_000_000, 2)}\u00a0M`}
          sub={`FCFA, soit ${num(kpis.median_vs_smic, 1)} × le SMIC`}
        />
        <Kpi label="Âge moyen" value={kpis.mean_age} format={(v) => `${num(v)} ans`} sub="à la date du dossier" />
      </div>

      <div className="grid-2">
        <Card title="Remboursement et défaut" note="Nombre de clients selon l'issue du crédit">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={outcome} margin={{ top: 28, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v) => num(v)} width={56} />
              <Tooltip {...tooltipProps} formatter={(v) => [num(v), "Clients"]} />
              <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={110}>
                {outcome.map((o, i) => (
                  <Cell key={o.label} fill={i === 0 ? COLORS.green : COLORS.orange} />
                ))}
                <LabelList
                  dataKey="count"
                  content={barLabel((v, i) => `${num(v)} (${pct(outcome[i].share)})`)}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Taux de défaut par tranche d'âge" note={`En orange : au-dessus de la moyenne générale (${pct(average)})`}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={age} margin={{ top: 28, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v) => `${v} %`} width={48} />
              <Tooltip {...tooltipProps} formatter={(v) => [pct(v, 2), "Taux de défaut"]} />
              <ReferenceLine y={average} stroke={COLORS.muted} strokeDasharray="4 4" />
              <Bar dataKey="rate" radius={[8, 8, 0, 0]} maxBarSize={56}>
                {age.map((a) => (
                  <Cell key={a.label} fill={a.rate > average ? COLORS.orange : COLORS.green} />
                ))}
                <LabelList dataKey="rate" content={barLabel((v) => pct(v))} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Revenus mensuels" note="Revenus déclarés, en millions de FCFA. La ligne orange marque le SMIC (75 000 FCFA).">
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={income.bins} margin={{ top: 28, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS.green} stopOpacity={0.55} />
                  <stop offset="100%" stopColor={COLORS.green} stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid {...gridProps} />
              <XAxis
                dataKey="x"
                type="number"
                domain={[0, "dataMax"]}
                {...axisProps}
                tickFormatter={(v) => num(v, 1)}
              />
              <YAxis {...axisProps} domain={[0, (max) => Math.ceil(max * 1.18)]} tickFormatter={(v) => num(v)} width={56} />
              <Tooltip
                {...tooltipProps}
                labelFormatter={(v) => `${num(v, 2)} M FCFA`}
                formatter={(v) => [num(v), "Clients"]}
              />
              <ReferenceLine
                x={income.smic_millions}
                stroke={COLORS.orange}
                strokeDasharray="5 4"
                strokeWidth={2}
              />
              <Area type="monotone" dataKey="count" stroke={COLORS.green} strokeWidth={2.5} fill="url(#incomeFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Effet des retards de paiement" note="Taux de défaut selon le nombre total de retards (30 jours et plus)">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={delays} margin={{ top: 28, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v) => `${v} %`} width={48} />
              <Tooltip {...tooltipProps} formatter={(v) => [pct(v, 2), "Taux de défaut"]} />
              <Bar dataKey="rate" radius={[8, 8, 0, 0]} maxBarSize={64}>
                {delays.map((d, i) => (
                  <Cell key={d.label} fill={delayColors[i]} />
                ))}
                <LabelList dataKey="rate" content={barLabel((v) => pct(v))} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Callout>
        <strong>À retenir.</strong> Le taux de défaut est le plus élevé chez les {insight.worst_age} ans (
        {pct(insight.worst_age_rate, 2)}). Un client ayant eu au moins un retard de 90 jours ou plus fait défaut
        dans {pct(insight.severe_rate, 2)} des cas, contre {pct(insight.clean_rate, 2)} pour un client sans aucun
        retard : le risque est multiplié par {num(insight.multiplier)}.
      </Callout>
    </div>
  );
}
