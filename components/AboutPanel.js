"use client";

import { ICP_LICENSE } from "../lib/legal-content";
import { appDownloadHint } from "../lib/site";
import { ScriptSwitch } from "./HanScriptRoot";

/** 「其他 → 关于我们」 */
export default function AboutPanel() {
  const hint = appDownloadHint();
  return (
    <div className="panel about-panel">
      <div className="about-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/app_icon.png" alt="" className="about-logo" />
        <h2>醍醐</h2>
      </div>
      <p className="hint">
        记录念头与践行，觉照他人分享的文章。Web 与 App 数据互通。
      </p>
      <ScriptSwitch />
      <div className="settings-list" style={{ marginTop: 16 }}>
        <a href="/legal/terms">
          <span>用户协议</span>
          <span className="sub">服务条款</span>
        </a>
        <a href="/legal/privacy">
          <span>隐私政策</span>
          <span className="sub">个人信息保护</span>
        </a>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
          <span>ICP 备案</span>
          <span className="sub">{ICP_LICENSE}</span>
        </a>
      </div>
      <p style={{ marginTop: 16 }}>
        <a className="btn" href="/download">
          {hint || "下载 App"}
        </a>
      </p>
    </div>
  );
}
