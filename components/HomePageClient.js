"use client";

import { AuthProvider } from "./AuthProvider";
import AppShell from "./AppShell";

export default function HomePageClient() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
