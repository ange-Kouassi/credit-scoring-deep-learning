// Reglages communs a tous les graphiques Recharts, pour un rendu homogene.

export const COLORS = {
  green: "#007A5E",
  greenSoft: "#BFE0D5",
  orange: "#FF6B35",
  orangeSoft: "#FFD3C0",
  amber: "#D9A400",
  rust: "#C2410C",
  ink: "#14282A",
  muted: "#566B67",
  grid: "#E3EAE6",
};

export const axisProps = {
  tick: { fill: COLORS.muted, fontSize: 12 },
  axisLine: false,
  tickLine: false,
};

export const gridProps = { stroke: COLORS.grid, vertical: false };

export const tooltipProps = {
  cursor: { fill: "rgba(0,122,94,0.06)" },
  contentStyle: {
    borderRadius: 10,
    border: "1px solid #D3DDD8",
    boxShadow: "0 8px 24px rgba(10,54,41,0.14)",
    fontSize: 13,
  },
};

// Etiquette au-dessus d'une barre : <LabelList content={barLabel(texte)} />
export const barLabel = (render) =>
  function Label({ x, y, width, value, index }) {
    return (
      <text
        x={x + width / 2}
        y={y - 8}
        textAnchor="middle"
        fill={COLORS.ink}
        fontSize="12.5"
        fontWeight="500"
      >
        {render(value, index)}
      </text>
    );
  };
