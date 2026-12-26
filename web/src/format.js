// Formats francais : 149 999 ; 6,68 % ; 3,24 M FCFA

const formatter = (decimals) =>
  new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const num = (value, decimals = 0) => formatter(decimals).format(value);

export const pct = (value, decimals = 1) => `${num(value, decimals)}\u00a0%`;

export const fcfa = (value) =>
  Math.abs(value) >= 1_000_000
    ? `${num(value / 1_000_000, 2)}\u00a0M FCFA`
    : `${num(value)}\u00a0FCFA`;
