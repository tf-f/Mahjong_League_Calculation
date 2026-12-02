function score(values, start) {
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
    // Units of 1/60 pt represent 100-point increments and all possible tie splits exactly.
    const base = (v / 100 - 300) * 6;
    const uma =
      ([15, 5, -5, -15].slice(rank, rank + ties).reduce((a, b) => a + b, 0) *
        60) /
      ties;
    const oka = rank === 0 ? ((30000 - start) * 4 * 60) / 1000 / ties : 0;
    return { rank: rank + 1, base, uma, oka, total: base + uma + oka };
  });
  return { rows, message: "集計済み" };
}
function fmt(n) {
  return (
    (n > 0 ? "+" : "") +
    (n / 60).toLocaleString("ja-JP", { maximumFractionDigits: 2 })
  );
}
