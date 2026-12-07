function resultSnapshot() {
  const tournament = JSON.parse(JSON.stringify(state));
  for (let r = 0; r < state.roundCount; r++) tournament.layouts[r] = layout(r);
  return {
    format: "mahjong-league-results",
    version: 1,
    exportedAt: new Date().toISOString(),
    tournament,
    progress: el("progress").textContent,
    standings: standings.map((p) => ({
      id: p.id,
      name: playerName(p.id),
      rank: p.rank,
      games: p.count,
      base: p.base / unitsPerPoint,
      uma: p.uma / unitsPerPoint,
      oka: p.oka / unitsPerPoint,
      total: p.total / unitsPerPoint,
      average: p.count ? p.total / unitsPerPoint / p.count : null,
    })),
  };
}
function readTournament(snapshot) {
  const fail = () => {
    throw new Error("対応する大会データを読み取れません。");
  };
  const dict = (obj) =>
    obj !== null && typeof obj === "object" && !Array.isArray(obj);
  if (snapshot?.format !== "mahjong-league-results" || snapshot.version !== 1)
    fail();
  const s = snapshot.tournament;
  if (
    !dict(s) ||
    !Number.isInteger(s.playerCount) ||
    s.playerCount < 4 ||
    s.playerCount > 64 ||
    !validTarget(s.targetGames) ||
    !validUma(s.uma) ||
    ![25000, 30000].includes(s.start) ||
    !["equal", "average"].includes(s.rankingMode) ||
    !Number.isSafeInteger(s.roundCount) ||
    s.roundCount < 1 ||
    !Number.isInteger(s.round) ||
    s.round < 0 ||
    s.round >= s.roundCount ||
    !dict(s.layouts) ||
    !dict(s.names) ||
    !dict(s.scores)
  )
    fail();
  const roster = playerIds(s.playerCount),
    allIds = playerIds(64);
  const layouts = {};
  for (const [index, entry] of Object.entries(s.layouts)) {
    if (
      !/^(0|[1-9]\d*)$/.test(index) ||
      !dict(entry) ||
      !Array.isArray(entry.order) ||
      entry.order.length !== roster.length ||
      new Set(entry.order).size !== roster.length ||
      !entry.order.every((id) => roster.includes(id)) ||
      !Number.isInteger(entry.tables) ||
      entry.tables < 1 ||
      entry.tables > Math.floor(roster.length / 4)
    )
      fail();
    layouts[index] = { order: entry.order, tables: entry.tables };
  }
  if (s.roundCount > Object.keys(layouts).length) fail();
  for (let r = 0; r < s.roundCount; r++) if (!layouts[r]) fail();
  for (const [id, name] of Object.entries(s.names))
    if (!allIds.includes(id) || typeof name !== "string") fail();
  for (const [key, value] of Object.entries(s.scores)) {
    const match = /^(0|[1-9]\d*)-([A-Z]|P\d+)$/.exec(key);
    if (!match || !allIds.includes(match[2]) || typeof value !== "string")
      fail();
  }
  return {
    playerCount: s.playerCount,
    targetGames: s.targetGames,
    rankingMode: s.rankingMode,
    start: s.start,
    uma: s.uma,
    roundCount: s.roundCount,
    round: s.round,
    layouts,
    names: s.names,
    scores: s.scores,
  };
}

// A private ancillary PNG chunk preserves the same UTF-8 document as the JSON download.
const resultChunkType = "mjLg";
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
function crc32(bytes) {
  let value = -1;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++)
      value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (value ^ -1) >>> 0;
}
function readPngChunk(bytes, wanted) {
  if (!pngSignature.every((b, i) => bytes[i] === b))
    throw Error("PNG形式を確認してください。");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 8; i + 12 <= bytes.length; ) {
    const size = view.getUint32(i),
      end = i + 8 + size;
    if (end + 4 > bytes.length) break;
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (type === wanted) {
      if (crc32(bytes.subarray(i + 4, end)) !== view.getUint32(end))
        throw Error("PNGデータが破損しています。");
      return { offset: i, data: bytes.subarray(i + 8, end) };
    }
    if (type === "IEND") break;
    i = end + 4;
  }
  throw Error("大会データを含む元のPNGファイルを選択してください。");
}
function packPng(bytes, json) {
  const { offset } = readPngChunk(bytes, "IEND");
  const data = new TextEncoder().encode(json),
    chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(resultChunkType), 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return new Blob([bytes.subarray(0, offset), chunk, bytes.subarray(offset)], {
    type: "image/png",
  });
}
async function standingsImage(report) {
  const canvas = document.createElement("canvas");
  canvas.width = 1060;
  canvas.height = 174 + 36 * report.standings.length;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#163d32";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("麻雀選考会　通算成績", 24, 40);
  ctx.font = "17px sans-serif";
  ctx.fillText(
    report.progress +
      "　" +
      new Date(report.exportedAt).toLocaleString("ja-JP"),
    24,
    72
  );
  ctx.fillText(
    (report.tournament.rankingMode === "equal" ? "合計pt順" : "平均pt順") +
      "　ウマ " +
      report.tournament.uma.join(" / "),
    24,
    98
  );
  const x = [24, 90, 370, 454, 575, 710, 818, 940];
  const drawRow = (cells, y) =>
    cells.forEach((v, i) =>
      ctx.fillText(String(v), x[i], y, (x[i + 1] ?? canvas.width) - x[i] - 10)
    );
  drawRow(
    ["順位", "選手", "半荘数", "素点", "順位点", "オカ", "合計pt", "平均pt"],
    137
  );
  report.standings.forEach((p, i) => {
    const y = 170 + 36 * i;
    if (i % 2 === 0) {
      ctx.fillStyle = "#edf3ef";
      ctx.fillRect(0, y - 24, canvas.width, 36);
    }
    ctx.fillStyle = "#20392f";
    drawRow(
      [
        p.rank ?? "—",
        p.name,
        p.games,
        ...[p.base, p.uma, p.oka, p.total, p.average].map((v) =>
          p.games ? fmt(v * unitsPerPoint) : "—"
        ),
      ],
      y
    );
  });
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png")
  );
  if (!blob) throw Error("PNGを作成できませんでした。");
  return packPng(
    new Uint8Array(await blob.arrayBuffer()),
    JSON.stringify(report)
  );
}
async function exportResult(type) {
  try {
    const report = resultSnapshot();
    const blob =
      type === "png"
        ? await standingsImage(report)
        : new Blob([JSON.stringify(report, null, 2)], {
            type: "application/json",
          });
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download =
      "mahjong-" + report.exportedAt.replace(/[:.]/g, "-") + "." + type;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    el("fileNote").textContent = "保存用ファイルを作成しました。";
  } catch (error) {
    el("fileNote").textContent = error.message;
  }
}
el("exportJson").onclick = () => exportResult("json");
el("exportPng").onclick = () => exportResult("png");
el("importResult").onchange = async (event) => {
  const input = event.target,
    file = input.files[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const data = pngSignature.every((b, i) => bytes[i] === b)
      ? readPngChunk(bytes, resultChunkType).data
      : bytes;
    const restored = readTournament(JSON.parse(new TextDecoder().decode(data)));
    if (
      !window.confirm(
        restored.playerCount +
          "人・" +
          restored.roundCount +
          "戦の大会を読み込み、現在の大会を置き換えますか？"
      )
    )
      return;
    remember("大会の読み込み");
    Object.assign(state, restored);
    ids = playerIds(state.playerCount);
    round = state.round;
    el("start").value = state.start;
    el("rosterNote").textContent = "";
    showUma();
    renderNames();
    render();
    save();
    el("fileNote").textContent = "大会を読み込みました。";
  } catch (error) {
    el("fileNote").textContent = "読み込みに失敗しました。" + error.message;
  } finally {
    input.value = "";
  }
};
