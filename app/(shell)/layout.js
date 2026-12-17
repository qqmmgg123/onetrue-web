import { AuthProvider } from "../../components/AuthProvider";
import AppShell from "../../components/AppShell";
import { ShellBootHost } from "../../components/ShellBoot";

/**
 * 壳层布局：Auth + AppShell 只挂载一次，子 page 只负责 metadata / SEO 首屏 HTML。
 */
export default function ShellLayout({ children }) {
  return (
    <AuthProvider>
      <ShellBootHost shell={<AppShell />}>{children}</ShellBootHost>
    </AuthProvider>
  );
}
