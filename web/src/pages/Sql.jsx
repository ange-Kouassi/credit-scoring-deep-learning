import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getSqlPresets, runSql } from "../api";
import { num, pct } from "../format";
import { Card, ErrorBox, Skeleton } from "../components/ui";
import { COLORS, axisProps, barLabel, gridProps, tooltipProps } from "../components/chartKit";

// Diagramme automatique : 1re colonne texte contre une colonne numerique
function autoChart(result) {
  const { columns, rows } = result;
  if (!rows.length || rows.length > 30) return null;
  const isNumeric = (i) => rows.every((r) => typeof r[i] === "number");
  const textIndex = columns.findIndex((_, i) => !isNumeric(i));
  const numericIndexes = columns.map((_, i) => i).filter(isNumeric);
  if (textIndex === -1 || !numericIndexes.length) return null;
  const yIndex = columns.includes("taux_defaut_pct") ? columns.indexOf("taux_defaut_pct") : numericIndexes[numericIndexes.length - 1];
  return {
    yName: columns[yIndex],
    isPct: columns[yIndex].endsWith("_pct"),
    data: rows.map((r) => ({ label: String(r[textIndex]), value: r[yIndex] })),
  };
}

export default function Sql() {
  const [presets, setPresets] = useState(null);
  const [presetError, setPresetError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [running, setRunning] = useState(false);

  const execute = (text) => {
    setRunning(true);
    runSql(text)
      .then((r) => {
        setResult(r);
        setError(null);
      })
      .catch((e) => setError(e))
      .finally(() => setRunning(false));
  };

  // Au montage : charge les requetes pre-remplies et execute la premiere
  useEffect(() => {
    getSqlPresets()
      .then((list) => {
        setPresets(list);
        setActiveId(list[0].id);
        setQuery(list[0].sql);
        execute(list[0].sql);
      })
      .catch(setPresetError);
  }, []);

  if (presetError) return <ErrorBox error={presetError} />;
  if (!presets) return <Skeleton height={420} />;

  const choose = (preset) => {
    setActiveId(preset.id);
    setQuery(preset.sql);
    execute(preset.sql);
  };

  const chart = result ? autoChart(result) : null;
  const formatValue = (v) => (chart?.isPct ? pct(v, 2) : num(v, Number.isInteger(v) ? 0 : 2));

  return (
    <div className="stack">
      <Card title="Requête SQL" note="Choisissez une analyse, modifiez le code, puis exécutez (Ctrl + Entrée).">
        <div className="chips">
          {presets.map((p) => (
            <button key={p.id} className={`chip ${p.id === activeId ? "active" : ""}`} onClick={() => choose(p)}>
              {p.label}
            </button>
          ))}
        </div>
        <textarea
          className="editor"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") execute(query);
          }}
        />
        <div className="editor-actions">
          <button className="btn" onClick={() => execute(query)} disabled={running}>
            {running ? "Exécution..." : "Exécuter la requête"}
          </button>
          <span className="muted small">
            Table <code>clients</code> en lecture seule. Les tirets des noms de colonnes sont remplacés par des underscores.
          </span>
        </div>
        {error && (
          <div className="error-box" style={{ marginTop: 14 }}>
            <strong>{error.message}</strong>
          </div>
        )}
      </Card>

      {result && !error && (
        <>
          <Card
            title="Résultat"
            note={`${num(result.rows.length)} ligne(s) en ${num(result.elapsed_ms)} ms${result.truncated ? " (résultat tronqué à 500 lignes)" : ""}`}
          >
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {result.columns.map((c, i) => (
                      <th key={c} className={result.rows.length && result.rows.every((r) => typeof r[i] === "number") ? "num" : ""}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j} className={typeof cell === "number" ? "num" : ""}>
                          {typeof cell === "number" ? num(cell, Number.isInteger(cell) ? 0 : 2) : String(cell ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {chart && (
            <Card title="Visualisation" note={chart.yName}>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chart.data} margin={{ top: 28, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} width={56} tickFormatter={(v) => num(v)} />
                  <Tooltip {...tooltipProps} formatter={(v) => [formatValue(v), chart.yName]} />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={72}>
                    {chart.data.map((d) => (
                      <Cell key={d.label} fill={d.value === Math.max(...chart.data.map((x) => x.value)) ? COLORS.orange : COLORS.green} />
                    ))}
                    <LabelList dataKey="value" content={barLabel((v) => formatValue(v))} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
