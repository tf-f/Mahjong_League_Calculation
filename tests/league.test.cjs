const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

// Minimal DOM adapter for exercising the page handlers without a browser dependency.
class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
  }
  append(item) {
    this.children.push(item);
  }
  add(option) {
    this.append(option);
  }
  replaceChildren() {
    this.children = [];
  }
  setAttribute() {}
  querySelector(tag) {
    const child = new Element(tag);
    this.append(child);
    return child;
  }
  insertRow() {
    const row = new Element("tr");
    row.sectionRowIndex = this.children.length;
    this.append(row);
    return row;
  }
  insertCell() {
    return this.querySelector("td");
  }
  get cells() {
    return this.children;
  }
  get rows() {
    return this.children;
  }
  descendants(tag) {
    return this.children.flatMap((child) =>
      child.tag === tag ? [child] : child.descendants(tag)
    );
  }
}
test("league sizes, scoring, standings, changes and persistence", async () => {
  let w, elements;
  const storage = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  function load() {
    elements = new Map();
    w = vm.createContext({
      document: {
        getElementById: el,
        createElement: (tag) => new Element(tag),
      },
      Option: Element,
      Blob,
      TextDecoder,
      TextEncoder,
      window: { confirm: () => true },
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
      },
    });
    for (const name of ["scoring.js", "app.js", "results.js"])
      vm.runInContext(readFileSync(join(__dirname, "../js", name), "utf8"), w);
  }
  load();
  function check(ok, label) {
    if (!ok) throw Error(label);
  }
  function change(id, value) {
    el(id).value = String(value);
    el(id).onchange();
  }
  change("targetGames", 3);
  change("tableCount", 2);
  const scheduledText = () => el("participation").textContent;
  check(
    scheduledText().includes("A（予定1試合・あと2試合）") &&
      scheduledText().includes("L（予定0試合・あと3試合）"),
    "target shortfall follows assigned seats"
  );
  const planned = scheduledText();
  el("tables")
    .descendants("input")
    .slice(0, 4)
    .forEach((input, i) => {
      input.value = String([40000, 30000, 20000, 10000][i]);
      input.oninput();
    });
  check(
    scheduledText() === planned,
    "entering scores leaves planned shortfalls unchanged"
  );
  change("rankingMode", "average");
  check(scheduledText() === planned, "same scheduled target in average mode");
  change("targetGames", 1);
  check(
    !scheduledText().includes("A（") &&
      scheduledText().includes("L（予定0試合・あと1試合）"),
    "only players short of configured target"
  );
  change("tableCount", 3);
  check(scheduledText().includes("全員に目標以上"), "all assigned");
  change("targetGames", 2);
  check(
    scheduledText().includes("A（予定1試合・あと1試合）") &&
      scheduledText().includes("L（予定1試合・あと1試合）"),
    "equal counts below target"
  );
  storage.clear();
  load();
  for (let n = 4; n <= 64; n++) {
    change("playerCount", n);
    check(el("names").children.length === n, "names " + n);
    check(el("tables").children.length === Math.floor(n / 4), "tables " + n);
    const counts = new Map();
    for (let r = 0; r < n; r++) {
      const seated = w.groups(r).flat();
      check(
        new Set(seated).size === 4 * Math.floor(n / 4),
        "duplicate seat " + n
      );
      seated.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    }
    check(
      counts.size === n && new Set(counts.values()).size === 1,
      "bench rotation " + n
    );
  }
  // Confirm the displayed minimum is actually achieved by repeated additions.
  for (const [n, expectedRounds] of [
    [5, 4],
    [6, 2],
    [7, 6],
    [9, 4],
    [10, 2],
    [11, 5],
    [13, 4],
    [15, 4],
    [17, 4],
  ]) {
    storage.clear();
    load();
    change("playerCount", n);
    const plan = w.equalPlan(w.appearances(1));
    check(plan.rounds === expectedRounds, "minimum rounds " + n);
    for (let i = 0; i < plan.rounds; i++) el("addRound").onclick();
    check(
      new Set(Object.values(w.appearances(1 + plan.rounds))).size === 1,
      "realize plan " + n
    );
  }
  storage.clear();
  load();
  change("playerCount", 16);
  el("addRound").onclick();
  for (const group of w.groups(1))
    for (const previous of w.groups(0))
      check(
        group.filter((id) => previous.includes(id)).length <= 1,
        "all opponents new"
      );
  storage.clear();
  load();
  change("playerCount", 12);
  change("tableCount", 2);
  check(
    w.equalPlan(w.appearances(1)).rounds === 1,
    "one table catches up four players"
  );
  el("addRound").onclick();
  check(
    w.groups(1).length === 1 && !w.equalPlan(w.appearances(2)).rounds,
    "balanced in two rounds"
  );
  storage.clear();
  load();
  change("playerCount", 12);
  for (let r = 0; r < 3; r++) {
    if (r) el("addRound").onclick();
    el("rounds").children[r].onclick();
    change("tableCount", r === 0 ? 3 : 2);
    el("tables")
      .descendants("input")
      .forEach((input, i) => {
        input.value = String([40000, 30000, 20000, 10000][i % 4]);
        input.oninput();
      });
  }
  change("rankingMode", "average");
  check(el("progress").textContent.includes("7 / 7"), "mixed table counts");
  let lastAverage = Infinity;
  let games = 0;
  for (const row of el("board").rows) {
    const count = Number(row.cells[2].textContent);
    games += count;
    const avg = Number(row.cells[6].textContent) / count;
    check(
      avg <= lastAverage &&
        Math.abs(avg - Number(row.cells[7].textContent)) < 0.005,
      "average ranking"
    );
    lastAverage = avg;
  }
  check(games === 28, "only active seats counted");
  el("removeRound").onclick();
  el("removeRound").onclick();
  check(el("progress").textContent.includes("3 / 3"), "exclude rounds");
  el("addRound").onclick();
  el("addRound").onclick();
  check(
    el("progress").textContent.includes("7 / 7"),
    "restore archived scores"
  );
  storage.clear();
  load();
  change("playerCount", 5);
  check(el("rounds").children.length === 1, "single initial round");
  el("shuffle").onclick();
  check(new Set(w.groups(0).flat()).size === 4, "one table shuffle");
  const inputs = el("tables").descendants("input");
  [40000, 30000, 20000, 10000].forEach((v, i) => {
    inputs[i].value = v;
    inputs[i].oninput();
  });
  check(el("board").rows[0].cells[6].textContent === "+45", "standings");
  check(el("progress").textContent.includes("暫定"), "unplayed registrant");
  const missing = () =>
    el("targetShortfalls").children.map((row) => row.textContent);
  check(
    missing().length === 1 && missing()[0].startsWith("E　あと1試合"),
    "bench shortfall"
  );
  const order = w.groups(0).flat().join(",");
  const standings = el("board")
    .rows.map((row) => row.cells[6].textContent)
    .join(",");
  change("targetGames", 999);
  check(
    missing().length === 5 &&
      missing()[0].includes("あと999試合") &&
      missing()[1].includes("あと998試合"),
    "rank deficits by completed games"
  );
  for (const invalid of [0, 1000, 2.5, ""]) change("targetGames", invalid);
  load();
  check(
    Number(el("targetGames").value) === 999 &&
      w.groups(0).flat().join(",") === order &&
      el("rounds").children.length === 1 &&
      el("board")
        .rows.map((row) => row.cells[6].textContent)
        .join(",") === standings,
    "target persists independently of inputs and rankings"
  );
  el("addRound").onclick();
  check(missing()[0].includes("あと999試合"), "scheduled games do not count");
  el("undo").onclick();
  change("targetGames", 1);
  change("targetGames", 2);
  el("undo").onclick();
  check(
    missing().length === 1 && Number(el("targetGames").value) === 1,
    "undo target"
  );
  change("rankingMode", "average");
  check(el("progress").textContent.includes("最終"), "average standings");
  change("playerCount", 13);
  el("addRound").onclick();
  check(el("rounds").children.length === 2, "append round");
  el("removeRound").onclick();
  check(el("board").rows[0].cells[6].textContent === "+45", "preserve points");
  el("undo").onclick();
  check(el("rounds").children.length === 2, "undo");
  const key = "mahjong-selection-v1";
  storage.set(
    key,
    JSON.stringify({
      days: 2,
      layouts: { 0: { order: "LKJIHGFEDCBA", tables: 2 } },
      scores: {
        "0-L": "40000",
        "0-K": "30000",
        "0-J": "20000",
        "0-I": "10000",
      },
    })
  );
  load();
  check(w.groups(0)[0].join("") === "LKJI", "legacy layout");
  change("playerCount", 8);
  check(el("playerCount").value == 12, "protect scored table");
  change("playerCount", 32);
  change("tableCount", 1);
  load();
  check(el("playerCount").value == 32 && el("tableCount").value == 1, "reload");
  check(el("board").rows[0].cells[6].textContent === "+45", "reload points");
  for (const [start, points, expected] of [
    [25000, [40000, 30000, 20000, 10000], [45, 5, -15, -35]],
    [30000, [40000, 35000, 25000, 20000], [25, 10, -10, -25]],
    [25000, [30000, 30000, 30000, 10000], [700 / 60, 700 / 60, 700 / 60, -35]],
    [25000, [25000, 25000, 25000, 25000], [0, 0, 0, 0]],
  ]) {
    const rows = w.score(points, start).rows;
    check(
      rows.every((p, i) => p.total === Math.round(expected[i] * 1200)),
      "points " + points
    );
    check(rows.reduce((sum, p) => sum + p.total, 0) === 0, "zero sum");
  }
  check(
    !w.score([40000, 30000, 20000, 10100], 25000).rows,
    "invalid table total"
  );
  check(!w.score([40000, 30000, 20000, ""], 25000).rows, "incomplete table");
  const awards = [30.25, 10, -10, -30.25];
  awards.forEach((v, i) => (el("uma" + i).value = v));
  el("applyUma").onclick();
  check(
    el("board").rows[0].cells[6].textContent === "+60.25",
    "custom uma recalculates played table"
  );
  load();
  check(
    el("board").rows[0].cells[6].textContent === "+60.25",
    "custom uma persists"
  );
  const tie = w.score([30000, 30000, 30000, 10000], 25000, awards).rows;
  check(
    tie[0].uma === 12100 &&
      tie[0].uma === tie[2].uma &&
      tie.reduce((s, p) => s + p.total, 0) === 0,
    "split fractional uma exactly"
  );
  el("rounds").children[1].onclick();
  const pending = el("tables").descendants("input")[0];
  pending.value = "31400";
  pending.oninput();
  const report = w.resultSnapshot(),
    json = JSON.stringify(report);
  check(report.standings[0].total === 60.25, "exported standings");
  const tinyPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=",
    "base64"
  );
  const pngBlob = w.packPng(tinyPng, json);
  const restore = (file) =>
    el("importResult").onchange({ target: { files: [file] } });
  for (const blob of [new Blob([json]), pngBlob]) {
    change("targetGames", 985);
    await restore(blob);
    check(
      el("fileNote").textContent === "大会を読み込みました。",
      "import succeeds"
    );
    check(
      JSON.stringify(w.resultSnapshot().tournament) ===
        JSON.stringify(report.tournament),
      "restore pending scores, layouts and settings"
    );
    check(
      el("board").rows[0].cells[6].textContent === "+60.25",
      "import recalculates standings"
    );
    el("undo").onclick();
    check(Number(el("targetGames").value) === 985, "undo import");
  }
  const before = JSON.stringify(w.resultSnapshot().tournament);
  const invalid = JSON.parse(json);
  invalid.tournament.layouts[0].order[0] = "invalid";
  for (const blob of [
    new Blob([JSON.stringify(invalid)]),
    new Blob([tinyPng]),
    new Blob(["invalid json"]),
  ]) {
    await restore(blob);
    check(
      el("fileNote").textContent.includes("失敗") &&
        JSON.stringify(w.resultSnapshot().tournament) === before,
      "refuse invalid import"
    );
  }
});
