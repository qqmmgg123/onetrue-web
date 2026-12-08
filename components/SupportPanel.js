"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchMyFeedback, submitFeedback } from "../lib/api";
import { formatWhen } from "../lib/format";
import { SUPPORT_EMAIL } from "../lib/legal-content";
import { appDownloadHint } from "../lib/site";
import { useAuth } from "./AuthProvider";

/** 联系与反馈 / 投诉举报（其他） */
export default function SupportPanel({ toast, initialView = "home" }) {
  const { isLoggedIn } = useAuth();
  const [view, setView] = useState(initialView); // home | feedback | report
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState("");
  const [contact, setContact] = useState("");
  const [reportUrl, setReportUrl] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialView) setView(initialView);
  }, [initialView]);
  const load = useCallback(async () => {
    if (!isLoggedIn) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchMyFeedback();
      setItems(list);
    } catch (e) {
      toast?.(e.message || "加载反馈失败");
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, toast]);

  useEffect(() => {
    if (view === "feedback" || view === "report") load();
  }, [view, load]);

  async function submitForm({ asReport }) {
    setBusy(true);
    try {
      const prefix = asReport
        ? `[投诉举报]${reportUrl.trim() ? ` 链接:${reportUrl.trim()}` : ""}\n`
        : "";
      const item = await submitFeedback({
        body: `${prefix}${body.trim()}`,
        contact: contact.trim(),
      });
      setBody("");
      setReportUrl("");
      setItems((prev) => (item ? [item, ...prev] : prev));
      toast?.(asReport ? "举报已提交，我们会尽快处理" : "已提交反馈");
      if (asReport) setView("home");
    } catch (e) {
      toast?.(e.message || "提交失败");
    } finally {
      setBusy(false);
    }
  }

  if (view === "feedback" || view === "report") {
    const isReport = view === "report";
    return (
      <div className="panel support-panel" style={{ maxWidth: 560 }}>
        <div className="support-feedback-head">
          <button
            type="button"
            className="btn ghost"
            onClick={() => setView("home")}
          >
            返回
          </button>
          <h2>{isReport ? "投诉举报" : "我的反馈"}</h2>
        </div>
        <p className="hint">
          {isReport
            ? "请描述涉嫌违法违规、侵权或不适内容，并尽量提供链接。我们收到后会尽快核查处置。"
            : "描述问题或建议，我们会尽快查看。"}
        </p>

        {!isLoggedIn ? (
          <div className="empty">登录后可提交与查看{isReport ? "举报" : "反馈"}</div>
        ) : (
          <>
            {isReport ? (
              <div className="field">
                <label>相关链接（可选）</label>
                <input
                  value={reportUrl}
                  onChange={(e) => setReportUrl(e.target.value)}
                  placeholder="例如 https://tihu.life/a/…"
                />
              </div>
            ) : null}
            <div className="field">
              <label>{isReport ? "举报说明" : "反馈内容"}</label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  isReport
                    ? "请说明问题类型与事实经过…"
                    : "请描述你遇到的问题或想提的建议…"
                }
                rows={5}
              />
            </div>
            <div className="field">
              <label>联系方式（可选）</label>
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="邮箱 / 微信号等，方便我们回复"
              />
            </div>
            <button
              type="button"
              className="btn"
              disabled={busy || !body.trim()}
              onClick={() => submitForm({ asReport: isReport })}
            >
              {busy ? "提交中…" : isReport ? "提交举报" : "提交反馈"}
            </button>

            {!isReport ? (
              <>
                <h3 className="support-list-title">已提交</h3>
                {loading ? (
                  <div className="loading">加载中…</div>
                ) : items.length === 0 ? (
                  <div className="empty">还没有反馈记录</div>
                ) : (
                  <ul className="support-feedback-list">
                    {items.map((it) => (
                      <li key={it.id}>
                        <div className="support-feedback-meta">
                          {formatWhen(it.createdAt)}
                          {it.contact ? ` · ${it.contact}` : ""}
                        </div>
                        <div className="support-feedback-body">{it.body}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="panel support-panel" style={{ maxWidth: 560 }}>
      <h2>联系与反馈</h2>
      <p className="hint">
        使用中有问题或建议，可通过邮箱或站内反馈联系我们。发现违法违规或侵权内容，请使用「投诉举报」。
      </p>
      <div className="settings-list">
        <div className="row support-email-row">
          <span className="support-email-label">邮箱</span>
          <a className="sub support-email-value" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
        </div>
        <button type="button" onClick={() => setView("feedback")}>
          <span>提交反馈</span>
          <span className="sub">意见与问题</span>
        </button>
        <button type="button" onClick={() => setView("report")}>
          <span>投诉举报</span>
          <span className="sub">违法违规 / 侵权内容</span>
        </button>
        <a href="/legal/terms">
          <span>用户协议</span>
          <span className="sub">服务条款</span>
        </a>
        <a href="/legal/privacy">
          <span>隐私政策</span>
          <span className="sub">个人信息保护</span>
        </a>
        <a href="/download">
          <span>{appDownloadHint()}</span>
          <span className="sub">下载页</span>
        </a>
      </div>
    </div>
  );
}
