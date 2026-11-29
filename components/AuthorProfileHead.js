"use client";

import { useEffect, useRef, useState } from "react";
import { fetchSocialStatus, toggleFollow, uploadMyAvatar } from "../lib/api";
import { useAuth } from "./AuthProvider";
import AvatarCropModal from "./AvatarCropModal";
import AvatarPreviewModal from "./AvatarPreviewModal";
import UserAvatar from "./UserAvatar";

/**
 * 作者 / 我的感悟 顶栏：头像 + 昵称 + 篇数。
 * 点头像看全图；本人全图里可更换头像；他人页可留意。
 */
export default function AuthorProfileHead({
  profile,
  articleCount = 0,
  canChangeAvatar = false,
  showFollow = false,
  onNeedLogin,
  toast,
}) {
  const { user, isLoggedIn, setProfile, refreshProfile } = useAuth();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [cropFile, setCropFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const fileRef = useRef(null);

  const label =
    (profile?.displayName || profile?.nickname || "作者").trim() || "作者";
  const ownerId = profile?.id ? String(profile.id) : "";
  const isSelf =
    Boolean(user?.id) && ownerId && String(user.id) === String(ownerId);
  const canFollow = showFollow && Boolean(ownerId) && !isSelf;

  useEffect(() => {
    if (!canFollow) {
      setFollowing(false);
      return;
    }
    let alive = true;
    (async () => {
      if (!isLoggedIn) {
        if (alive) setFollowing(false);
        return;
      }
      try {
        const st = await fetchSocialStatus({ ownerId });
        if (alive) setFollowing(Boolean(st?.following));
      } catch (_) {
        if (alive) setFollowing(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [canFollow, isLoggedIn, ownerId]);

  async function uploadCropped(file) {
    setCropFile(null);
    setBusy(true);
    try {
      const data = await uploadMyAvatar(file);
      if (data?.profile) setProfile(data.profile);
      await refreshProfile();
      toast?.("头像已更新");
      setPreviewOpen(false);
    } catch (err) {
      toast?.(err.message || "上传失败");
    } finally {
      setBusy(false);
    }
  }

  async function onToggleFollow() {
    if (!canFollow || followBusy) return;
    if (!isLoggedIn) {
      onNeedLogin?.();
      return;
    }
    setFollowBusy(true);
    try {
      const next = await toggleFollow(ownerId);
      setFollowing(next);
      toast?.(next ? "已留意" : "已取消留意");
    } catch (err) {
      toast?.(err.message || "操作失败");
    } finally {
      setFollowBusy(false);
    }
  }

  return (
    <>
      <div className="author-profile-head">
        <button
          type="button"
          className="author-avatar-hit"
          aria-label="查看头像"
          onClick={() => setPreviewOpen(true)}
        >
          <UserAvatar size="lg" profile={profile} name={label} />
        </button>
        <div className="author-profile-meta">
          <div className="name">{label}</div>
          <div className="sub">{articleCount} 篇</div>
        </div>
        {canFollow ? (
          <button
            type="button"
            className={`btn ghost author-follow-btn ${following ? "on" : ""}`}
            disabled={followBusy}
            onClick={onToggleFollow}
          >
            {following ? "已留意" : "留意"}
          </button>
        ) : null}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setCropFile(file);
        }}
      />

      {previewOpen ? (
        <AvatarPreviewModal
          profile={profile}
          name={label}
          canChange={canChangeAvatar && !busy}
          onChangeAvatar={() => fileRef.current?.click()}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}

      {cropFile ? (
        <AvatarCropModal
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={uploadCropped}
        />
      ) : null}
    </>
  );
}
