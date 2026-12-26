"use client";

import React from "react";
import { HeroPanel } from "@/components/auth/HeroPanel";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export function ResetPasswordView() {
  return (
    <main className="ambient-bg min-h-screen flex" role="main">
      {/* ── Sol Panel: Logo + Hero ── */}
      <HeroPanel />

      {/* ── Sağ Panel: Form ── */}
      <div className="flex flex-1 items-center justify-center md:justify-end px-8 py-12 md:pl-16 md:pr-24">
        {/* Mobil logo */}
        <header className="md:hidden absolute top-7 left-6 flex items-center gap-2 animate-slide-up">
          <img src="/assets/logo.svg" alt="DailyM - Kişisel Yönetim Asistanı" className="h-8 w-auto object-contain" />
          <span lang="en" className="text-logo font-bold" style={{ color: "var(--on-surface)" }}>
            Daily<span style={{ color: "var(--primary)" }}>M</span>
          </span>
        </header>

        <div style={{ width: "100%", maxWidth: 380 }} className="animate-slide-up anim-delay-100">
          <h2
            className="text-subtitle"
            style={{ color: "var(--on-surface)", marginBottom: 16 }}
          >
            Şifre Sıfırlama
          </h2>

          <div className="animate-slide-up anim-delay-200">
            <ResetPasswordForm />
          </div>
        </div>
      </div>
    </main>
  );
}
