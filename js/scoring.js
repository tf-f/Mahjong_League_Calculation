const defaultUma = [15, 5, -5, -15];
// Hundredths of a point divided among up to four tied players.
const unitsPerPoint = 1200;
function validUma(values) {
  return (
    Array.isArray(values) &&
    values.length === 4 &&
    values.every(
      (v) =>
        typeof v === "number" &&
        /^-?\d+(?:\.\d{1,2})?$/.test(String(v)) &&
        Number.isSafeInteger(Math.round(v * 100) * 48)
    )
  );
}
function score(values, start, awards = defaultUma) {
  if (values.some((v) => v == null || String(v).trim() === ""))
    return { message: "4人分の入力待ち" };
  if (values.some((v) => !/^-?[0-9]+$/.test(String(v))))
    return { message: "点数は半角整数で入力してください" };
  const points = values.map(Number);
  if (points.some((v) => !Number.isSafeInteger(v) || v % 100))
    return { message: "100点単位の整数で入力してください" };
  const diff = points.reduce((a, b) => a + b, 0) - 4 * start;
  if (diff)
    return {
      message:
        "卓合計の差 " + (diff > 0 ? "+" : "") + diff.toLocaleString() + "点",
    };
  const rows = points.map((v) => {
    const rank = points.filter((p) => p > v).length,
      ties = points.filter((p) => p === v).length;
    const base = ((v - 30000) / 100) * (unitsPerPoint / 10);
    const uma =
      awards
        .slice(rank, rank + ties)
        .reduce((sum, award) => sum + Math.round(award * 100) * 12, 0) / ties;
    const oka =
      rank === 0 ? ((30000 - start) * 4 * unitsPerPoint) / 1000 / ties : 0;
    return { rank: rank + 1, base, uma, oka, total: base + uma + oka };
  });
  return { rows, message: "集計済み" };
}
function fmt(n) {
  return (
    (n > 0 ? "+" : "") +
    (n / unitsPerPoint).toLocaleString("ja-JP", { maximumFractionDigits: 2 })
  );
}
