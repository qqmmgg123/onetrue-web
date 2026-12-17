"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const ShellBootContext = createContext({
  articleId: "",
  initialArticle: null,
  authorId: "",
  initialAuthorProfile: null,
  initialAuthorArticles: null,
  setBoot: () => {},
  clearBoot: () => {},
});

const EMPTY = {
  articleId: "",
  initialArticle: null,
  authorId: "",
  initialAuthorProfile: null,
  initialAuthorArticles: null,
};

/** 布局层：承接各 page 注入的首屏数据，并常驻挂载 AppShell */
export function ShellBootHost({ children, shell }) {
  const [boot, setBootState] = useState(EMPTY);
  const setBoot = useCallback((next) => {
    setBootState((prev) => ({ ...prev, ...next }));
  }, []);
  const clearBoot = useCallback(() => setBootState(EMPTY), []);
  const value = useMemo(
    () => ({ ...boot, setBoot, clearBoot }),
    [boot, setBoot, clearBoot],
  );
  return (
    <ShellBootContext.Provider value={value}>
      <div className="shell-host">
        <div className="seo-layer">{children}</div>
        <div className="shell-layer">{shell}</div>
      </div>
    </ShellBootContext.Provider>
  );
}

export function useShellBoot() {
  return useContext(ShellBootContext);
}

/** 文章 / 作者页：把服务端数据塞进壳层 */
export function ShellBootSeed({
  articleId = "",
  initialArticle = null,
  authorId = "",
  initialAuthorProfile = null,
  initialAuthorArticles = null,
}) {
  const { setBoot, clearBoot } = useShellBoot();
  useEffect(() => {
    setBoot({
      articleId: articleId || initialArticle?.id || "",
      initialArticle,
      authorId: authorId || initialAuthorProfile?.id || "",
      initialAuthorProfile,
      initialAuthorArticles,
    });
    return () => clearBoot();
  }, [
    articleId,
    initialArticle,
    authorId,
    initialAuthorProfile,
    initialAuthorArticles,
    setBoot,
    clearBoot,
  ]);
  return null;
}
