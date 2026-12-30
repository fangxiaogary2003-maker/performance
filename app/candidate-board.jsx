"use client";
import React, { Fragment, useEffect, useRef, useState } from "react";
import { Bell, Check, ChevronRight, FileUp, Plus, Save, Send, X } from "lucide-react";
import { appPath, workspaceHeaders } from "../lib/app-path.mjs";
import { readSheetRows } from "../lib/xls-read.mjs";
import { LAYOUTS, parseCandidateSheet, matchCandidate, summarizeCandidate } from "../lib/candidate-sheet.mjs";

var displayScore = (e) => (typeof e == "number" ? String(e) : "—"),
  formatTime = (e) =>
    new Date(e).toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  weightLabel = (e, t, a) =>
    e.layout === "weekly"
      ? "等权"
      : t.key === "task" || e.layout === "b_sales"
        ? a.weight + " 分"
        : Math.round(a.weight * (a.weight <= 1 ? 100 : 1) * 100) / 100 + "%",
  progressLabel = (e) =>
    e.status === "empty"
      ? ["待上传表格", "warn"]
      : e.status === "submitted"
        ? ["已提交", "ok"]
        : e.summary.filled
          ? ["评分中 " + e.summary.filled + "/" + e.summary.open, ""]
          : ["待打分", ""],
  okrLabel = (e) =>
    e.okr.recorded
      ? e.okr.current
        ? "已录入 " + e.okr.score + " 分"
        : "已录入 " + e.okr.score + " 分（上次提交）"
      : e.status === "submitted"
        ? "未录入"
        : "—";
function BoardDialog({ title, close, busy, children }) {
  let dialog = useRef(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="dor-dialog cdb-dialog"
      ref={dialog}
      aria-labelledby="cdb-title"
      onCancel={(o) => {
        o.preventDefault();
        busy || close();
      }}
    >
      <div className="dor-line">
        <h3 id="cdb-title">{title}</h3>
        <button type="button" aria-label="关闭" className="icon-button" onClick={close} disabled={busy}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function TemplateSelect({ data, value, change, required }) {
  let templates = data.reviews.filter((o) => o.sheet);
  return (
    <label>
      没有附加表格的人员
      <select value={value} required={required} onChange={(o) => change(o.target.value)}>
        <option value="">{required ? "请选择" : "先加入名单，稍后再上传表格"}</option>
        {templates.map((o) => (
          <option key={o.id} value={o.id}>
            套用{o.name}的考核项（{o.sheet.layoutName}）
          </option>
        ))}
      </select>
      <small>只套用考核项、标准和权重，不带入对方的自评、总结和分数。</small>
    </label>
  );
}
function SelectPeople({ data, send, close, busy }) {
  let [query, setQuery] = useState(""),
    [selected, setSelected] = useState([]),
    [error, setError] = useState(""),
    [uploading, setUploading] = useState(""),
    isSelected = (v) => selected.some((k) => k.id === v),
    blocked = busy || !!uploading,
    update = (v, k) =>
      setSelected((w) =>
        w.map((I) =>
          I.id === v
            ? {
                ...I,
                ...k,
              }
            : I,
        ),
      ),
    people = data.people
      .filter((v) => !v.onBoard && (v.name + " " + v.dept).toLowerCase().includes(query.trim().toLowerCase()))
      .sort((v, k) => Number(isSelected(k.id)) - Number(isSelected(v.id)) || v.name.localeCompare(k.name, "zh-CN")),
    ready = selected.filter((v) => !v.done),
    remaining = ready.filter((v) => !v.sheet);
  async function attach(v, k) {
    setUploading(v);
    try {
      if (k.size > 5 * 1024 * 1024) throw Error("文件超过 5MB");
      let w = await readSheetRows(await k.arrayBuffer());
      update(v, {
        fileName: k.name,
        rows: w,
        sheet: parseCandidateSheet(w, k.name),
        problem: void 0,
      });
    } catch (w) {
      update(v, {
        fileName: k.name,
        rows: void 0,
        sheet: void 0,
        problem: w.message,
      });
    }
    setUploading("");
  }
  async function addPeople() {
    let v = ready.filter((w) => w.sheet?.name && w.sheet.name !== w.name);
    if (
      v.length &&
      !window.confirm(
        v.map((w) => "“" + w.name + "”附加的表格写的是“" + w.sheet.name + "”").join("；") +
          "。确认按所选人员加入吗？",
      )
    )
      return;
    let k = false;
    for (let w of ready) {
      let I = await send(
        w.sheet
          ? {
              action: "import",
              personId: w.id,
              fileName: w.fileName,
              rows: w.rows,
              confirmName: true,
            }
          : {
              action: "add",
              personIds: [w.id],
              ...(error
                ? {
                    templateFrom: error,
                  }
                : {}),
            },
      );
      I && (k = true);
      update(
        w.id,
        I
          ? {
              problem: I,
            }
          : {
              done: true,
              problem: void 0,
            },
      );
    }
    k || close();
  }
  return (
    <BoardDialog title={"选择人员 · " + data.month} close={close} busy={blocked}>
      <label>
        1. 选择人员
        <input type="search" placeholder="输入姓名或部门" value={query} onChange={(v) => setQuery(v.target.value)} />
      </label>
      <div className="dor-people cdb-people" role="group" aria-label="可添加的人员">
        {people.slice(0, 200).map((v) => (
          <label key={v.id} className="dor-check">
            <input
              type="checkbox"
              checked={isSelected(v.id)}
              disabled={blocked}
              onChange={(k) =>
                setSelected(
                  k.target.checked
                    ? [
                        ...selected,
                        {
                          id: v.id,
                          name: v.name,
                          dept: v.dept,
                        },
                      ]
                    : selected.filter((w) => w.id !== v.id),
                )
              }
            />
            <span>
              {v.name}
              <small>{v.dept}</small>
            </span>
          </label>
        ))}
        {!people.length && <p className="dor-empty">没有匹配的人员</p>}
      </div>
      {!!selected.length && (
        <Fragment>
          <b className="cdb-step">2. 附加考核表</b>
          {selected.map((v) => (
            <section key={v.id} className="cdb-upload">
              <div className="dor-line">
                <span>
                  <b>{v.name}</b>
                  <small>{v.dept}</small>
                </span>
                {v.done ? (
                  <span className="cdb-done">
                    <Check size={15} />
                    已加入
                  </span>
                ) : (
                  <label className="cdb-attach">
                    <FileUp size={15} />
                    {uploading === v.id ? "正在识别…" : v.sheet ? "更换表格" : "附加表格"}
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      aria-label={"为" + v.name + "附加考核表"}
                      disabled={blocked}
                      onChange={(k) => {
                        let w = k.target.files?.[0];
                        k.target.value = "";
                        w && attach(v.id, w);
                      }}
                    />
                  </label>
                )}
              </div>
              {v.sheet && !v.done && (
                <Fragment>
                  <p>
                    {v.fileName}
                    <br />
                    已识别：{LAYOUTS[v.sheet.layout].name} ·{" "}
                    {v.sheet.sections.map((k) => k.title + " " + k.items.length + " 项").join("，")}
                  </p>
                  {v.sheet.name && v.sheet.name !== v.name && (
                    <p className="dor-warn">表内姓名是“{v.sheet.name}”，与所选人员不一致</p>
                  )}
                  {v.sheet.month && v.sheet.month !== data.month && (
                    <p className="dor-warn">
                      表格月份是 {v.sheet.month}，会加入到 {data.month}
                    </p>
                  )}
                  {v.sheet.warnings.map((k) => (
                    <p key={k} className="dor-warn">
                      {k}
                    </p>
                  ))}
                </Fragment>
              )}
              {v.problem && (
                <p className="dor-error" role="alert">
                  {v.problem}
                </p>
              )}
            </section>
          ))}
          {!!remaining.length && data.reviews.some((v) => v.sheet) && (
            <TemplateSelect data={data} value={error} change={setError} />
          )}
        </Fragment>
      )}
      <div className="dor-actions">
        <small>
          {ready.length
            ? "已选 " + ready.length + " 人" + (remaining.length ? "，" + remaining.length + " 人未附加表格" : "")
            : ""}
        </small>
        <button type="button" onClick={close} disabled={blocked}>
          {selected.some((v) => v.done) ? "完成" : "取消"}
        </button>
        <button type="button" className="primary" onClick={addPeople} disabled={blocked || !ready.length}>
          {busy ? "保存中…" : "加入候选打分"}
        </button>
      </div>
    </BoardDialog>
  );
}
function UploadSheets({ data, preset, send, close, busy }) {
  let [files, setFiles] = useState([]),
    [loading, setLoading] = useState(false),
    sequence = useRef(0),
    update = (m, h) =>
      setFiles((x) =>
        x.map((y) =>
          y.key === m
            ? {
                ...y,
                ...h,
              }
            : y,
        ),
      );
  async function read(m) {
    setLoading(true);
    let h = [];
    for (let x of m.slice(0, 20)) {
      let y = {
        key: ++sequence.current,
        fileName: x.name,
        personId: preset?.personId || "",
        month: data.month,
      };
      try {
        if (x.size > 5 * 1024 * 1024) throw Error("文件超过 5MB");
        let g = await readSheetRows(await x.arrayBuffer()),
          b = parseCandidateSheet(g, x.name);
        h.push({
          ...y,
          rows: g,
          sheet: b,
          personId: preset?.personId || matchCandidate(b, data.people)?.id || "",
        });
      } catch (g) {
        h.push({
          ...y,
          problem: g.message,
        });
      }
    }
    setFiles((x) => [...x, ...h]);
    setLoading(false);
  }
  async function add() {
    for (let m of files) {
      if (!m.sheet || m.done || !m.personId) continue;
      let h = data.people.find((g) => g.id === m.personId),
        x = data.reviews.find((g) => g.personId === m.personId);
      if (
        (x?.sheet &&
          !window.confirm(
            h.name + " " + data.month + " 已有打分表。替换后，当前草稿分数会清空（历史版本仍保留）。确认替换吗？",
          )) ||
        (m.sheet.name &&
          m.sheet.name !== h?.name &&
          !window.confirm(
            "表内姓名是“" + m.sheet.name + "”，你选择的是“" + h?.name + "”。确认导入给" + h?.name + "吗？",
          ))
      )
        continue;
      let y = await send({
        action: "import",
        personId: m.personId,
        fileName: m.fileName,
        rows: m.rows,
        replace: !!x?.sheet,
        confirmName: true,
      });
      update(
        m.key,
        y
          ? {
              problem: y,
            }
          : {
              done: true,
              problem: void 0,
            },
      );
    }
  }
  let readyCount = files.filter((m) => m.sheet && !m.done && m.personId).length;
  return (
    <BoardDialog title={"上传考核表 · " + data.month} close={close} busy={busy || loading}>
      <p>选择 Excel 文件（.xlsx 或 .xls，可多选），系统识别人员、考核项、权重、自评和表内已有评分。</p>
      <label className="cdb-file">
        <FileUp size={18} />
        {loading ? "正在识别…" : "选择文件"}
        <input
          type="file"
          multiple={true}
          accept=".xlsx,.xls"
          disabled={busy || loading}
          onChange={(m) => {
            let h = [...(m.target.files || [])];
            m.target.value = "";
            h.length && read(h);
          }}
        />
      </label>
      {files.map((m) => (
        <section key={m.key} className="cdb-upload">
          <b>{m.fileName}</b>
          {m.sheet && (
            <Fragment>
              <p>
                {LAYOUTS[m.sheet.layout].name} ·{" "}
                {m.sheet.sections.map((h) => h.title + " " + h.items.length + " 项").join("，")}
              </p>
              {m.sheet.warnings.map((h) => (
                <p key={h} className="dor-warn">
                  {h}
                </p>
              ))}
              {m.sheet.month && m.sheet.month !== data.month && (
                <p className="dor-warn">
                  表格月份是 {m.sheet.month}，当前页面是 {data.month}，会导入到 {data.month}
                </p>
              )}
              <label>
                对应人员
                <select
                  value={m.personId}
                  disabled={busy || m.done || !!preset}
                  onChange={(h) =>
                    update(m.key, {
                      personId: h.target.value,
                    })
                  }
                >
                  <option value="">
                    {m.sheet.name ? "没有唯一匹配“" + m.sheet.name + "”，请选择" : "表内没有姓名，请选择"}
                  </option>
                  {data.people.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} · {h.dept}
                    </option>
                  ))}
                </select>
              </label>
            </Fragment>
          )}
          {m.done && (
            <p className="cdb-done">
              <Check size={15} />
              已导入
            </p>
          )}
          {m.problem && (
            <p className="dor-error" role="alert">
              {m.problem}
            </p>
          )}
        </section>
      ))}
      <div className="dor-actions">
        <button type="button" onClick={close} disabled={busy || loading}>
          {files.some((m) => m.done) ? "完成" : "取消"}
        </button>
        <button type="button" className="primary" onClick={add} disabled={busy || loading || !readyCount}>
          {busy ? "导入中…" : "导入 " + readyCount + " 份"}
        </button>
      </div>
    </BoardDialog>
  );
}
function ScoreField({ value, max, min = 0, disabled, label, change }) {
  let [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => {
    setText((s) => (s !== "" && Number(s) === value ? s : value == null ? "" : String(value)));
  }, [value]);
  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step="0.1"
      placeholder="—"
      aria-label={label}
      disabled={disabled}
      value={text}
      onChange={(s) => {
        setText(s.target.value);
        change(s.target.value === "" ? null : Number(s.target.value), !s.target.validity.valid);
      }}
    />
  );
}
function RatingRow({ sheet, section, item, scores, disabled, edit, note }) {
  let title = [item.group !== item.name && item.group, item.name].filter(Boolean).join(" · ");
  return (
    <article className="cdb-item">
      <div className="cdb-text">
        <div className="cdb-name">
          <b>{title}</b>
          <span className="dor-pill">{weightLabel(sheet, section, item)}</span>
          {item.status && <span className="dor-pill">{item.status}</span>}
        </div>
        {item.deliverable && (
          <p>
            <i>{sheet.layout === "points_work" ? "考核内容" : "交付物标准"}</i>
            {item.deliverable}
          </p>
        )}
        {item.standard && (
          <p>
            <i>{sheet.layout === "okr_work" && section.key === "okr" ? "交付物标准" : "评分标准"}</i>
            {item.standard}
          </p>
        )}
        {item.timing && (
          <p>
            <i>交付时间</i>
            {item.timing}
          </p>
        )}
        {item.summary && (
          <p className="cdb-summary">
            <i>{section.key === "core" ? "当月典型事例" : sheet.layout === "weekly" ? "执行情况" : "员工总结"}</i>
            {item.summary}
          </p>
        )}
      </div>
      <div className="cdb-scores">
        {item.slots.map((s) => (
          <div key={s.key}>
            <span>
              {s.label}
              {s.self !== void 0 && <small>自评 {s.self}</small>}
            </span>
            {s.preset !== void 0 ? (
              <strong title="原表已填写">
                {s.preset}
                <small>原表已评</small>
              </strong>
            ) : (
              <ScoreField
                max={s.max}
                disabled={disabled}
                label={title + " " + s.label}
                value={scores.ratings[item.id]?.[s.key]}
                change={(u, c) => edit(item.id, s.key, u, c)}
              />
            )}
            <small>满分 {s.max}</small>
          </div>
        ))}
        <textarea
          rows={2}
          maxLength={1e3}
          placeholder="评分说明（选填）"
          aria-label={title + " 评分说明"}
          disabled={disabled}
          value={scores.notes[item.id] || ""}
          onChange={(s) => note(item.id, s.target.value)}
        />
      </div>
    </article>
  );
}
var needsRating = (e) => e.open && !!e.sheet && e.status !== "submitted",
  copyRecord = (e) => structuredClone(e.record);
export function CandidateBoard({ actor, month }) {
  let [data, setData] = useState(null),
    [selectedId, setSelectedId] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [scores, setScores] = useState(null),
    [dirty, setDirty] = useState(false),
    [invalidFields, setInvalidFields] = useState(new Set()),
    [dialog, setDialog] = useState(null),
    [templateId, setTemplateId] = useState(""),
    pending = useRef(false),
    detail = useRef(null),
    endpoint = appPath("/api/candidate-reviews"),
    review = data?.reviews.find((z) => z.id === selectedId),
    canRate = !!data?.rater?.me,
    sheet = review?.sheet,
    disabled = !canRate || busy || !!review?.okr.locked,
    summary = sheet && scores && summarizeCandidate(sheet, scores);
  async function request(z, J, oe) {
    let de = await fetch(z, {
        headers: workspaceHeaders(actor),
        cache: "no-store",
        signal: oe,
        ...(J
          ? {
              method: "POST",
              body: JSON.stringify(J),
            }
          : {}),
      }),
      Ce = await de.json();
    if (!de.ok) throw Error(Ce.error || "操作失败，请重试");
    return Ce;
  }
  function select(z) {
    setSelectedId(z?.id || "");
    setScores(z ? copyRecord(z) : null);
    setDirty(false);
    setInvalidFields(new Set());
    setTemplateId("");
  }
  async function reload(z = selectedId, J) {
    let oe = await request(endpoint + "?month=" + encodeURIComponent(month), void 0, J);
    J?.aborted || (setData(oe), select(oe.reviews.find((de) => de.id === z) || oe.reviews[0]));
  }
  useEffect(() => {
    let z = new AbortController();
    reload("", z.signal).catch((J) => {
      z.signal.aborted || setError(J.message);
    });
    return () => z.abort();
  }, [month, actor]);
  useEffect(() => {
    if (!dirty && !busy) return;
    window.__candidateReviewDirty = true;
    let z = (J) => {
      J.preventDefault();
      J.returnValue = "";
    };
    window.addEventListener("beforeunload", z);
    return () => {
      delete window.__candidateReviewDirty;
      window.removeEventListener("beforeunload", z);
    };
  }, [dirty, busy]);
  async function send(z, J) {
    if (pending.current) return "正在保存，请稍候";
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let oe = await request(endpoint, {
        month,
        ...z,
      });
      oe.review
        ? (setData(
            (de) =>
              de && {
                ...de,
                reviews: de.reviews.map((Ce) => (Ce.id === oe.review.id ? oe.review : Ce)),
              },
          ),
          select(oe.review))
        : await reload(z.action === "switch" ? selectedId : oe.ids?.[0] || "");
      setMessage(J?.(oe) || "");
      return "";
    } catch (oe) {
      setError(oe.message);
      return oe.message;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function remind() {
    let z = data.reviews.filter(needsRating).length,
      J = data.rater.name;
    if (
      !(
        pending.current ||
        !window.confirm("通过飞书提醒" + J + "完成 " + month + " 候选打分？还有 " + z + " 人没有提交。")
      )
    ) {
      pending.current = true;
      setBusy(true);
      setError("");
      setMessage("");
      try {
        let { reminder: oe } = await request(endpoint + "/remind", {
          month,
        });
        setData(
          (de) =>
            de && {
              ...de,
              reminder: {
                last: oe.last,
              },
            },
        );
        oe.last.status === "sent"
          ? setMessage("已通过飞书提醒" + oe.name + "，还有 " + oe.count + " 人待提交")
          : ["queued", "retry", "sending"].includes(oe.last.status)
            ? setMessage("提醒已提交，正在发送给" + oe.name)
            : setError("提醒没有发送成功，请在“管理设置”的发送记录中查看原因");
      } catch (oe) {
        setError(oe.message);
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  let withVersion = (z) => ({
      ...z,
      id: review.id,
      version: review.version,
    }),
    edit = (z) => {
      setScores((J) => {
        let oe = structuredClone(J);
        z(oe);
        return oe;
      });
      setDirty(true);
      setMessage("");
    },
    toggle = (z, J) =>
      setInvalidFields((oe) => {
        let de = new Set(oe);
        J ? de.add(z) : de.delete(z);
        return de;
      }),
    switchReview = (z) => {
      z.id === selectedId ||
        busy ||
        (dirty && !window.confirm(review?.name + "的打分尚未保存，确定切换吗？")) ||
        (setError(""),
        setMessage(""),
        select(z),
        setTimeout(
          () =>
            detail.current?.scrollIntoView({
              block: "start",
              behavior: "smooth",
            }),
          30,
        ));
    },
    save = (z) => {
      (z &&
        !window.confirm(
          review.name +
            " " +
            month +
            " 总分 " +
            summary.total +
            " 分" +
            (summary.grade ? "，" + summary.grade : "") +
            "。提交后录入当月OKR，确认提交吗？",
        )) ||
        send(
          withVersion({
            action: "rate",
            submit: z,
            ...scores,
          }),
          (J) =>
            z
              ? J.review.okr.recorded
                ? "已提交，总分 " + J.review.summary.total + " 分已录入 " + month + " OKR"
                : "已提交，总分已保存。OKR暂未录入：" + J.review.okr.problem
              : "草稿已保存",
        );
    };
  return data ? (
    <div className="dor cdb">
      <section className="panel">
        <div className="dor-head dor-line">
          <div>
            <h3>
              候选人名单{" "}
              <small>
                {data.reviews.length} 人
                {data.admin && data.reviews.some((z) => !z.open)
                  ? "，开放打分 " + data.reviews.filter((z) => z.open).length + " 人"
                  : ""}
              </small>
            </h3>
            <p>
              打分人：{data.rater ? data.rater.name + (data.rater.active ? "" : "（账号已停用）") : "未设置"}
              {data.reminder?.last
                ? " · " +
                  formatTime(data.reminder.last.at) +
                  (data.reminder.last.status === "sent"
                    ? " 已提醒"
                    : ["queued", "retry", "sending"].includes(data.reminder.last.status)
                      ? " 提醒发送中"
                      : " 提醒未送达")
                : ""}
            </p>
          </div>
          {data.admin && (
            <div className="dor-actions">
              {data.reminder && data.rater && !canRate && (
                <button disabled={busy || dirty || !data.reviews.some(needsRating)} onClick={remind}>
                  <Bell size={15} />
                  发送评分提醒
                </button>
              )}
              <button
                disabled={busy || dirty}
                onClick={() => {
                  setError("");
                  setDialog({
                    type: "add",
                  });
                }}
              >
                <Plus size={15} />
                选择人员
              </button>
              <button
                className="primary"
                disabled={busy || dirty}
                onClick={() => {
                  setError("");
                  setDialog({
                    type: "upload",
                  });
                }}
              >
                <FileUp size={15} />
                上传考核表
              </button>
            </div>
          )}
        </div>
        {data.reviews.length ? (
          <div role="group" aria-label="候选人">
            <div className={data.admin ? "cdb-row cdb-row-head" : ""} aria-hidden="true">
              <div className="dor-columns">
                <span>姓名</span>
                <span>考核表</span>
                <span>打分进度</span>
                <span>总分</span>
                <span>当月OKR</span>
                <span />
              </div>
              {data.admin && <span>开放打分</span>}
            </div>
            {data.reviews.map((z) => {
              let [J, oe] = progressLabel(z);
              return (
                <div
                  key={z.id}
                  className={"cdb-row" + (z.open ? "" : " cdb-closed") + (data.admin ? "" : " cdb-plain")}
                >
                  {data.admin && (
                    <label
                      className="cdb-switch"
                      title={z.open ? "打分人可以看到，点击关闭" : "打分人看不到，点击开放"}
                    >
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={"开放" + z.name + "的打分"}
                        checked={z.open}
                        disabled={busy || dirty}
                        onChange={(de) => {
                          let Ce = de.target.checked;
                          send(
                            {
                              action: "switch",
                              id: z.id,
                              open: Ce,
                            },
                            () =>
                              Ce
                                ? z.name + "已开放打分"
                                : z.name + "已关闭，" + (data.rater?.name || "打分人") + "不会看到",
                          );
                        }}
                      />
                      <i aria-hidden="true" />
                    </label>
                  )}
                  <span className="cdb-cell">
                    <button
                      className="dor-columns"
                      aria-pressed={z.id === selectedId}
                      onClick={() => switchReview(z)}
                    >
                      <span>
                        <b>{z.name}</b>
                        <small>{z.dept}</small>
                      </span>
                      <span>{z.sheet?.layoutName || "—"}</span>
                      <span>
                        <i className={"dor-pill " + oe}>{J}</i>
                      </span>
                      <strong>
                        {displayScore(z.summary?.total)}
                        {z.summary?.grade ? " · " + z.summary.grade : ""}
                      </strong>
                      <span>{okrLabel(z)}</span>
                      <ChevronRight size={16} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="dor-empty">
            {data.admin ? "本月还没有候选人。可以选择人员，或直接上传考核表。" : "本月还没有需要你打分的人员。"}
          </p>
        )}
      </section>
      {error && !dialog && (
        <p className="dor-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="cdb-notice" role="status">
          <Check size={16} />
          {message}
        </p>
      )}
      {review && (
        <section className="panel dor-review" ref={detail}>
          <div className="dor-head dor-line">
            <div>
              <h3>
                {review.name} <small>{month}</small>
              </h3>
              <p>{[review.dept, review.position].filter(Boolean).join(" · ")}</p>
            </div>
            {data.admin && (
              <div className="dor-actions">
                {review.status !== "submitted" && (
                  <button
                    disabled={busy || dirty}
                    onClick={() => {
                      setError("");
                      setDialog({
                        type: "upload",
                        person: review,
                      });
                    }}
                  >
                    <FileUp size={15} />
                    {sheet ? "替换表格" : "上传表格"}
                  </button>
                )}
                <button
                  disabled={busy || dirty || review.okr.locked}
                  onClick={() => {
                    window.confirm(
                      "将" +
                        review.name +
                        "移出 " +
                        month +
                        " 候选打分？" +
                        (review.okr.recorded ? "已录入的OKR " + review.okr.score + " 分会一并撤回。" : "") +
                        "历史记录会保留。",
                    ) &&
                      send(
                        withVersion({
                          action: "remove",
                        }),
                      );
                  }}
                >
                  移出名单
                </button>
              </div>
            )}
          </div>
          {!review.open && (
            <p className="dor-warning cdb-off">
              这位人员已关闭打分，{data.rater?.name || "打分人"}看不到，也不会出现在评分提醒里。已有分数保留。
            </p>
          )}
          {!sheet && (
            <div className="dor-head">
              <p>还没有考核表，上传后打分人才能评分。</p>
              {data.admin && data.reviews.some((z) => z.sheet) && (
                <form
                  className="cdb-template"
                  onSubmit={(z) => {
                    z.preventDefault();
                    send(
                      withVersion({
                        action: "template",
                        templateFrom: templateId,
                      }),
                    );
                  }}
                >
                  <TemplateSelect data={data} value={templateId} change={setTemplateId} required={true} />
                  <button className="primary" disabled={busy || !templateId}>
                    套用
                  </button>
                </form>
              )}
            </div>
          )}
          {sheet && scores && (
            <Fragment>
              <div className="cdb-rule">
                <b>{sheet.layoutName}</b>
                <p>{sheet.rule}</p>
                {sheet.warnings.map((z) => (
                  <p key={z} className="dor-warn">
                    {z}
                  </p>
                ))}
                <small>
                  来源：{sheet.fileName}
                  {sheet.title && " · " + sheet.title}
                </small>
              </div>
              {sheet.sections.map((z) => {
                let J = summary.sections.find((oe) => oe.key === z.key);
                return (
                  <div key={z.key} className="cdb-section">
                    <div className="cdb-section-title">
                      <h4>{z.title}</h4>
                      <span>
                        {sheet.layout === "weekly" ? "" : "占总分 " + z.weight + "%"}
                        {z.note ? " · 原表评价人：" + z.note : ""}
                      </span>
                      <strong>{J.score === null ? "未评完" : J.score + " / 100"}</strong>
                    </div>
                    {z.items.map((oe) => (
                      <RatingRow
                        key={oe.id}
                        sheet={sheet}
                        section={z}
                        item={oe}
                        scores={scores}
                        disabled={disabled}
                        edit={(de, Ce, ie, xe) => {
                          toggle(de + "." + Ce, xe);
                          edit(($) => {
                            ($.ratings[de] ||= {})[Ce] = ie;
                          });
                        }}
                        note={(de, Ce) =>
                          edit((ie) => {
                            ie.notes[de] = Ce;
                          })
                        }
                      />
                    ))}
                  </div>
                );
              })}
              {!!sheet.plans?.length && (
                <details>
                  <summary>下周工作计划 · {sheet.plans.length} 项（仅供查阅，不计分）</summary>
                  <ol>
                    {sheet.plans.map((z, J) => (
                      <li key={J}>
                        <b>
                          {z.group} · {z.name}
                        </b>
                        <p className="cdb-pre">{z.text}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {!!sheet.adjustments.length && (
                <div className="cdb-section">
                  <div className="cdb-section-title">
                    <h4>{sheet.layout === "b_sales" ? "加减分项" : "加分项"}</h4>
                    <span>合计封顶 ±10 分，没有就留空</span>
                    <strong>
                      {summary.adjust > 0 ? "+" : ""}
                      {summary.adjust}
                    </strong>
                  </div>
                  {sheet.adjustments.map((z) => (
                    <div key={z.id} className="cdb-adjust">
                      <div>
                        <b>{z.name}</b>
                        <p>{z.standard}</p>
                      </div>
                      <label>
                        <span>{z.sign > 0 ? "加" : "减"}</span>
                        <ScoreField
                          label={z.name}
                          min={z.min}
                          max={z.max}
                          disabled={disabled}
                          value={scores.adjustments[z.id]}
                          change={(J, oe) => {
                            toggle(z.id, oe);
                            edit((de) => {
                              de.adjustments[z.id] = J;
                            });
                          }}
                        />
                        <span>分</span>
                      </label>
                    </div>
                  ))}
                </div>
              )}
              {sheet.redline && (
                <div className="cdb-section cdb-redline">
                  <label className="dor-check">
                    <input
                      type="checkbox"
                      checked={scores.redline}
                      disabled={disabled}
                      onChange={(z) =>
                        edit((J) => {
                          J.redline = z.target.checked;
                        })
                      }
                    />
                    <b>触碰红线（总分直接为 0 分、不合格）</b>
                  </label>
                  <p className="cdb-pre">{sheet.redline}</p>
                </div>
              )}
              <div className="cdb-section cdb-comment">
                <label>
                  <b>考核评语{sheet.layout === "b_sales" ? "（必填）" : "（选填）"}</b>
                  <textarea
                    rows={3}
                    maxLength={3e3}
                    disabled={disabled}
                    value={scores.comment}
                    onChange={(z) =>
                      edit((J) => {
                        J.comment = z.target.value;
                      })
                    }
                  />
                </label>
                <small>评语会随总分写入OKR评分说明，考核结果发布后员工可见。</small>
              </div>
              {review.status === "submitted" && !review.okr.recorded && (
                <div className="dor-warning cdb-retry">
                  <span>总分已提交，尚未录入OKR：{review.okr.problem || "原录入已被清除，可以重新录入"}</span>
                  <button
                    disabled={busy || dirty || !!review.okr.problem}
                    onClick={() =>
                      send(
                        withVersion({
                          action: "record",
                        }),
                        () => "总分已录入 " + month + " OKR",
                      )
                    }
                  >
                    录入OKR
                  </button>
                </div>
              )}
              <div className="dor-line dor-save">
                <span role="status">
                  <strong className="cdb-total">
                    {summary.total === null
                      ? "已评 " + summary.filled + " / " + summary.open
                      : "总分 " + summary.total + (summary.grade ? " · " + summary.grade : "")}
                  </strong>
                  {invalidFields.size
                    ? "分数超出范围，最多一位小数"
                    : busy
                      ? "正在保存…"
                      : dirty
                        ? "有未保存的修改"
                        : canRate
                          ? review.okr.locked
                            ? "本月考核已发布"
                            : review.submittedAt && review.status === "submitted"
                              ? formatTime(review.submittedAt) + " 已提交"
                              : review.summary.filled
                                ? formatTime(review.updatedAt) + " 已保存"
                                : ""
                          : "只读，由" + (data.rater?.name || "打分人") + "打分"}
                </span>
                {canRate && !review.okr.locked && (
                  <div className="dor-actions">
                    {review.status !== "submitted" && (
                      <button disabled={busy || !dirty || invalidFields.size > 0} onClick={() => save(false)}>
                        <Save size={15} />
                        保存草稿
                      </button>
                    )}
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        invalidFields.size > 0 ||
                        summary.total === null ||
                        (review.status === "submitted" && !dirty)
                      }
                      onClick={() => save(true)}
                    >
                      <Send size={15} />
                      {review.status === "submitted" ? "重新提交" : "提交并录入OKR"}
                    </button>
                  </div>
                )}
              </div>
            </Fragment>
          )}
        </section>
      )}
      {dialog?.type === "add" && (
        <SelectPeople
          data={data}
          busy={busy}
          send={send}
          close={() => {
            setDialog(null);
            setError("");
          }}
        />
      )}
      {dialog?.type === "upload" && (
        <UploadSheets
          data={data}
          preset={dialog.person}
          busy={busy}
          send={send}
          close={() => {
            setDialog(null);
            setError("");
          }}
        />
      )}
    </div>
  ) : (
    <div className="dor">
      <section className="panel">
        <p className={error ? "dor-error" : "dor-empty"} role={error ? "alert" : "status"}>
          {error || "正在加载候选打分…"}
        </p>
      </section>
    </div>
  );
}
