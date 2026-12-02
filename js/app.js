const schedule = [
  "ABCDEFGHIJKL",
  "ADGKBHIJCEFL",
  "DEJLBCGKAFHI",
  "DEGIHJKCABFL",
  "CGILDFJBAEHK",
  "BGHLCEJADFIK",
];
const ids = [..."ABCDEFGHIJKL"],
  key = "mahjong-selection-v1";
const el = (id) => document.getElementById(id);
const state = {
  rankingMode: "equal",
  roundCount: 3,
  start: 25000,
  names: {},
  scores: {},
  layouts: {},
  round: 0,
};
function isOrder(order) {
  return (
    typeof order === "string" && [...order].sort().join("") === ids.join("")
  );
}
const storageUnavailable =
  "ブラウザ内の自動保存が利用できません。ページを閉じると未保存の変更が失われます。";
function savedTime(value) {
  const date = new Date(value);
  return typeof value === "string" && Number.isFinite(date.getTime())
    ? date.toLocaleString("ja-JP")
    : "";
}
let lastStored;
let unreadable = false;
const conflictMessage =
  "別のタブなどで保存データが変更されました。この画面の変更は未保存です。必要な入力を控え、再読み込みしてください。";
try {
  lastStored = localStorage.getItem(key) ?? null;
  const raw = lastStored;
  const saved = raw === null ? {} : JSON.parse(raw);
  if (
    raw !== null &&
    (!saved ||
      typeof saved !== "object" ||
      Array.isArray(saved) ||
      !Number.isSafeInteger(saved.roundCount ?? saved.days) ||
      (saved.roundCount ?? saved.days) < 1)
  ) {
    throw new Error("大会データの形式が不正です");
  }
  const count = saved.roundCount ?? saved.days;
  if (Number.isSafeInteger(count) && count > 0) state.roundCount = count;
  if (saved.rankingMode === "average") state.rankingMode = "average";
  if ([25000, 30000].includes(saved.start)) state.start = saved.start;
  if (
    Number.isInteger(saved.round) &&
    saved.round >= 0 &&
    saved.round < state.roundCount
  )
    state.round = saved.round;
  for (const id of ids) {
    if (typeof saved.names?.[id] === "string")
      state.names[id] = saved.names[id];
  }
  for (const [r, layout] of Object.entries(saved.layouts || {})) {
    if (
      /^(0|[1-9][0-9]*)$/.test(r) &&
      isOrder(layout?.order) &&
      [2, 3].includes(layout.tables)
    )
      state.layouts[r] = layout;
  }
  for (const [k, value] of Object.entries(saved.scores || {})) {
    if (
      /^[0-9]+-[A-L]$/.test(k) &&
      (typeof value === "string" || Number.isSafeInteger(value))
    )
      state.scores[k] = String(value);
  }
  if (raw !== null) {
    const time = savedTime(saved.savedAt);
    el("save").textContent =
      "前回のデータを復元しました。" + (time ? " 最終保存 " + time : "");
  } else {
    el("save").textContent =
      "ブラウザ内の自動保存が有効です。入力後、ここに保存時刻を表示します。";
  }
  try {
    const probe = key + "-write-check";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
  } catch {
    el("save").textContent =
      (raw !== null ? "前回のデータを復元しました。 " : "") +
      storageUnavailable;
  }
} catch {
  unreadable = typeof lastStored === "string";
  el("save").textContent = unreadable
    ? "以前の保存データを読み込めません。次の保存時に元データを退避します。"
    : storageUnavailable;
}
let round = state.round;
const undoStack = [];
const nameFields = new Map();
function updateUndoButton() {
  const last = undoStack[undoStack.length - 1];
  el("undo").disabled = !last;
  el("undo").textContent = last ? "元に戻す（" + last.label + "）" : "元に戻す";
}
function remember(label) {
  undoStack.push({ label, snapshot: JSON.stringify(state) });
  const oldest = undoStack.length > 100 ? undoStack.shift() : null;
  updateUndoButton();
  return oldest;
}
function bindTextEdit(input, values, id, label, redraw) {
  let editing = false,
    original = "",
    oldest = null;
  input.value = values[id] ?? "";
  input.oninput = () => {
    if (input.value === (values[id] ?? "")) return;
    if (!editing) {
      original = values[id] ?? "";
      oldest = remember(label);
      editing = true;
    }
    values[id] = input.value;
    if (input.value === original) {
      undoStack.pop();
      if (oldest) undoStack.unshift(oldest);
      oldest = null;
      editing = false;
      updateUndoButton();
    }
    save();
    redraw();
  };
  input.onblur = () => {
    editing = false;
  };
}
el("undo").onclick = () => {
  const previous = undoStack.pop();
  if (!previous) return;
  Object.assign(state, JSON.parse(previous.snapshot));
  round = state.round;
  el("start").value = state.start;
  for (const [id, input] of nameFields)
    bindTextEdit(input, state.names, id, "選手名 " + id, render);
  updateUndoButton();
  save();
  render();
};
function save() {
  const savedAt = new Date().toISOString();
  try {
    const current = localStorage.getItem(key) ?? null;
    if (
      current !== lastStored &&
      !(lastStored === undefined && current === null)
    ) {
      el("save").textContent = conflictMessage;
      return;
    }
    if (unreadable) {
      localStorage.setItem(key + "-recovery-" + savedAt, lastStored);
      unreadable = false;
    }
    const serialized = JSON.stringify({ ...state, savedAt });
    localStorage.setItem(key, serialized);
    lastStored = serialized;
    el("save").textContent =
      "このブラウザに自動保存済み　" + savedTime(savedAt);
  } catch {
    el("save").textContent = storageUnavailable;
  }
}
function playerName(id) {
  const label = state.names[id]?.trim();
  return label ? id + "・" + label : id;
}
function layout(r) {
  return (
    state.layouts[r] ?? { order: schedule[r % schedule.length], tables: 3 }
  );
}
function groups(r) {
  const { order, tables } = layout(r);
  return order.slice(0, tables * 4).match(/.{4}/g);
}
function hasActiveScores() {
  return groups(round).some((group) =>
    [...group].some((id) => Boolean(state.scores[round + "-" + id]))
  );
}
function tableSignature(order) {
  return order
    .match(/.{4}/g)
    .map((group) => [...group].sort().join(""))
    .sort()
    .join("|");
}
el("shuffle").onclick = () => {
  if (hasActiveScores()) return;
  const current = layout(round);
  const active = current.order.slice(0, current.tables * 4);
  const previous = tableSignature(active);
  let next;
  do {
    const players = [...active];
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [players[i], players[j]] = [players[j], players[i]];
    }
    next = players.join("");
  } while (tableSignature(next) === previous);
  remember("第" + (round + 1) + "戦のシャッフル");
  state.layouts[round] = {
    ...current,
    order: next + current.order.slice(active.length),
  };
  save();
  render();
};
function exchangePlayers(first, second) {
  if (first === second) return;
  remember("第" + (round + 1) + "戦の席交換");
  const current = layout(round);
  const order = [...current.order];
  const i = order.indexOf(first),
    j = order.indexOf(second);
  [order[i], order[j]] = [order[j], order[i]];
  state.layouts[round] = { ...current, order: order.join("") };
  const a = round + "-" + first,
    b = round + "-" + second;
  [state.scores[a], state.scores[b]] = [
    state.scores[b] ?? "",
    state.scores[a] ?? "",
  ];
  save();
  render();
}
function cell(row, value) {
  row.insertCell().textContent = value;
}
function groupScore(r, g) {
  return score(
    [...g].map((id) => state.scores[r + "-" + id]),
    state.start
  );
}
function refresh() {
  const locked = hasActiveScores();
  el("shuffle").disabled = locked;
  el("shuffleNote").textContent = locked
    ? "点数入力済みのため、この試合はシャッフルできません。"
    : "この試合の出場者だけを組み替えます。";
  const totals = Object.fromEntries(
    ids.map((id) => [id, { id, count: 0, base: 0, uma: 0, oka: 0, total: 0 }])
  );
  const scheduled = Object.fromEntries(ids.map((id) => [id, 0]));
  let complete = 0,
    expected = 0;
  for (let r = 0; r < state.roundCount; r++)
    groups(r).forEach((g, t) => {
      expected++;
      const result = groupScore(r, g);
      if (r === round) el("msg" + t).textContent = result.message;
      if (result.rows) complete++;
      [...g].forEach((id, i) => {
        scheduled[id]++;
        const s = result.rows?.[i];
        if (r === round) {
          el("pt" + id).textContent = s ? fmt(s.total) : "—";
          el("rank" + id).textContent = s ? s.rank : "—";
        }
        if (s) {
          totals[id].count++;
          for (const field of ["base", "uma", "oka", "total"])
            totals[id][field] += s[field];
        }
      });
    });
  const equal = state.rankingMode === "equal";
  const active = ids.filter((id) => scheduled[id] > 0);
  const maxCount = Math.max(...active.map((id) => scheduled[id]));
  const short = active.filter((id) => scheduled[id] < maxCount);
  el("rankingMode").value = state.rankingMode;
  el("participation").textContent =
    equal && short.length
      ? "現在の卓組みでは出場予定数がそろいません。最多の" +
        maxCount +
        "試合まで " +
        short
          .map(
            (id) =>
              playerName(id) + "（あと" + (maxCount - scheduled[id]) + "試合）"
          )
          .join("、")
      : equal
      ? "出場予定は" + active.length + "人、各" + maxCount + "試合です。"
      : "出場者を平均pt順に表示します。未出場の選手は順位対象外です。";
  el("progress").textContent =
    (complete === expected && (!equal || short.length === 0)
      ? "最終結果"
      : "暫定結果") +
    "　集計済み " +
    complete +
    " / " +
    expected +
    " 卓";
  const board = el("board");
  board.replaceChildren();
  const compare = (a, b) =>
    equal ? b.total - a.total : b.total * a.count - a.total * b.count;
  const played = Object.values(totals)
    .filter((p) => p.count)
    .sort(compare);
  for (const p of [
    ...played,
    ...Object.values(totals).filter((p) => !p.count),
  ]) {
    const tr = board.insertRow();
    [
      p.count ? played.findIndex((x) => compare(x, p) === 0) + 1 : "—",
      playerName(p.id),
      p.count,
      ...["base", "uma", "oka", "total"].map((k) =>
        p.count ? fmt(p[k]) : "—"
      ),
      p.count ? fmt(p.total / p.count) : "—",
    ].forEach((v) => cell(tr, v));
  }
}
function render() {
  round = Math.min(round, state.roundCount - 1);
  el("rounds").replaceChildren();
  el("tables").replaceChildren();
  for (let r = 0; r < state.roundCount; r++) {
    const b = document.createElement("button");
    b.textContent = "第" + (r + 1) + "戦";
    b.setAttribute("aria-pressed", r === round);
    b.onclick = () => {
      round = state.round = r;
      save();
      render();
    };
    el("rounds").append(b);
  }
  const current = layout(round);
  el("tableCount").value = current.tables;
  el("removeRound").disabled = state.roundCount === 1;
  const resting = [...current.order.slice(current.tables * 4)].map(playerName);
  el("bench").textContent =
    "第" + (round + 1) + "戦　休み：" + (resting.join("、") || "なし");
  groups(round).forEach((g, t) => {
    const a = document.createElement("article");
    a.innerHTML =
      "<h3>第" +
      (round + 1) +
      "戦　" +
      (t + 1) +
      '卓</h3><table><thead><tr><th>選手</th><th>終了時持ち点</th><th>着順</th><th>合計pt</th></tr></thead><tbody></tbody></table><p><output id="msg' +
      t +
      '"></output></p>';
    el("tables").append(a);
    for (const id of g) {
      const tr = a.querySelector("tbody").insertRow();
      const picker = document.createElement("select");
      picker.setAttribute(
        "aria-label",
        t + 1 + "卓 " + (tr.sectionRowIndex + 1) + "人目の選手"
      );
      for (const optionId of ids)
        picker.add(new Option(playerName(optionId), optionId));
      picker.value = id;
      picker.onchange = () => exchangePlayers(id, picker.value);
      tr.insertCell().append(picker);
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "text";
      input.setAttribute("aria-label", playerName(id) + "の持ち点");
      const k = round + "-" + id;
      bindTextEdit(
        input,
        state.scores,
        k,
        "第" + (round + 1) + "戦 " + id + "の点数",
        refresh
      );
      tr.insertCell().append(input);
      tr.insertCell().id = "rank" + id;
      tr.insertCell().id = "pt" + id;
    }
  });
  refresh();
}
el("rankingMode").onchange = () => {
  const mode = el("rankingMode").value;
  if (mode === state.rankingMode) return;
  remember("選考方式");
  state.rankingMode = mode;
  save();
  refresh();
};
el("addRound").onclick = () => {
  remember("試合の追加");
  round = state.round = state.roundCount++;
  save();
  render();
};
el("removeRound").onclick = () => {
  if (state.roundCount <= 1) return;
  remember("最終戦の除外");
  state.roundCount--;
  round = state.round = Math.min(round, state.roundCount - 1);
  save();
  render();
};
el("tableCount").onchange = () => {
  const tables = Number(el("tableCount").value);
  if (tables === layout(round).tables) return;
  remember("第" + (round + 1) + "戦の卓数");
  state.layouts[round] = { ...layout(round), tables };
  save();
  render();
};
el("start").value = state.start;
el("start").onchange = () => {
  const start = Number(el("start").value);
  if (start === state.start) return;
  remember("配給原点");
  state.start = start;
  save();
  render();
};
for (const id of ids) {
  const label = document.createElement("label");
  label.textContent = id;
  const input = document.createElement("input");
  input.placeholder = "選手名";
  nameFields.set(id, input);
  bindTextEdit(input, state.names, id, "選手名 " + id, render);
  label.append(input);
  el("names").append(label);
}
render();
