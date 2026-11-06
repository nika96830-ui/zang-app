import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../hooks/useTheme";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { useI18n } from "../i18n/I18nProvider";
import type { Theme } from "../types";
import { supabase } from "../lib/supabase";
import { BillingRequestError, checkRevenueOwner, startCheckout, openCustomerPortal, type BillingPlan } from "../services/billing";

interface BillingProfile {
  plan: string | null;
  subscription_status: string | null;
  current_period_end: string | null;
  lemon_subscription_id: string | null;
  monthly_audio_limit_seconds: number;
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const themes: Theme[] = ["light", "dark", "system"];
  const [profile, setProfile] = useState<BillingProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [isRevenueOwner, setIsRevenueOwner] = useState(false);
  const [busyPlan, setBusyPlan] = useState<BillingPlan | null>(null);
  const [checkoutError, setCheckoutError] = useState("");

  useEffect(() => {
    let active = true;
    if (!user) {
      setLoadingProfile(false);
      return () => { active = false; };
    }
    let attempts = 0;
    const load = () => Promise.all([
      supabase.from("profiles").select("plan, subscription_status, current_period_end, lemon_subscription_id, monthly_audio_limit_seconds").eq("id", user.id).maybeSingle(),
      checkRevenueOwner(),
    ]).then(([profileResult, owner]) => {
      if (!active) return;
      setProfile(profileResult.data ?? null);
      setIsRevenueOwner(owner);
      setLoadingProfile(false);
    }).catch(() => {
      if (active) setLoadingProfile(false);
    });
    void load();
    const timer = searchParams.get("checkout") === "success" ? window.setInterval(() => { if (++attempts <= 20) void load(); else window.clearInterval(timer); }, 3000) : undefined;
    return () => { active = false; if (timer) window.clearInterval(timer); };
  }, [user, searchParams]);

  const startPlanCheckout = async (plan: BillingPlan, quantity = 1) => {
    setBusyPlan(plan);
    setCheckoutError("");
    try {
      const url = await startCheckout(plan, quantity);
      window.location.assign(url);
    } catch (error) {
      setCheckoutError(
        error instanceof BillingRequestError && error.status === 409
          ? t.settings.alreadySubscribed
          : t.settings.checkoutError,
      );
    } finally {
      setBusyPlan(null);
    }
  };

  const manageSubscription = async () => {
    setBusyPlan("freelance");
    setCheckoutError("");
    try { window.location.assign(await openCustomerPortal()); }
    catch { setCheckoutError(t.settings.checkoutError); setBusyPlan(null); }
  };

  const checkoutState = searchParams.get("checkout");
  const paid = ["active", "trialing"].includes(profile?.subscription_status || "") && !!profile?.current_period_end && Date.parse(profile.current_period_end) > Date.now();
  const planName = profile?.plan === "team" ? t.settings.planTeam : profile?.plan === "freelance" ? t.settings.planFreelance : t.settings.freePlan;

  return (
    <div style={{ padding: "16px 16px 40px" }}>
      <header className="page-header"><h1 className="page-title">{t.settings.title}</h1></header>
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 8 }}>{t.settings.account}</h2>
        <div className="meeting-card">{user?.email || t.settings.userFallback}</div>
      </section>
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 8 }}>{t.settings.language}</h2>
        <LanguageSwitcher />
      </section>
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 8 }}>{t.settings.theme}</h2>
        <div style={{ display: "flex", gap: 8 }}>
          {themes.map((item) => (
            <button key={item} className={theme === item ? "btn btn-primary" : "btn btn-secondary"} onClick={() => setTheme(item)}>
              {item === "light" ? t.settings.light : item === "dark" ? t.settings.dark : t.settings.system}
            </button>
          ))}
        </div>
      </section>

      <section className="billing-section" style={{ marginBottom: 24 }}>
        <h2>{t.settings.payment}</h2>
        <p className="billing-notice">{t.settings.testPaymentNotice}</p>
        <p className="billing-hint">{t.settings.paymentHint}</p>
        <p className="billing-hint">{t.settings.currencyNotice}</p>
        {checkoutState === "success" && <p className="billing-notice" role="status">{t.settings.checkoutSuccess}</p>}
        {checkoutState === "canceled" && <p className="billing-notice" role="status">{t.settings.checkoutCanceled}</p>}
        {checkoutError && <p className="billing-error" role="alert">{checkoutError}</p>}
        <div className="meeting-card billing-current-plan">
          <span>{t.settings.subscriptionStatus}</span>
          <strong>{loadingProfile ? t.loading : planName}</strong>
          <small>{paid ? `${t.settings.planActive}${profile?.current_period_end ? ` · ${new Date(profile.current_period_end).toLocaleDateString()}` : ""}` : t.settings.inactiveSubscription}</small>
          {profile?.lemon_subscription_id && <button className="btn btn-secondary" disabled={!!busyPlan} onClick={() => void manageSubscription()}>{t.settings.manageSubscription}</button>}
          {paid && <small>{profile?.monthly_audio_limit_seconds ?? 36000} s · 10 h</small>}
          {!loadingProfile && <small>{paid ? t.settings.planDesc : t.settings.freePlanDesc}</small>}
        </div>
        {!paid && (
          <>
            <div className="meeting-card billing-plan-card">
              <div>
                <h3>{t.settings.planFreelance}</h3>
                <strong>{t.settings.planPrice}</strong>
                <p>{t.settings.planDesc}</p>
              </div>
              <button className="btn btn-primary" disabled={!!busyPlan || loadingProfile} onClick={() => void startPlanCheckout("freelance")}>
                {busyPlan === "freelance" ? t.settings.checkoutLoading : t.settings.checkoutFreelance}
              </button>
            </div>
          </>
        )}
      </section>

      {isRevenueOwner && (
        <section className="meeting-card billing-owner-link">
          <Link to="/owner/revenue">{t.settings.revenueDashboard}</Link>
        </section>
      )}
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: 8 }}>{t.settings.privacy}</h2>
        <div className="meeting-card">{t.settings.ndaHint}</div>
      </section>
      <button className="btn btn-secondary btn-block" onClick={() => void logout()}>{t.settings.logout}</button>
      <p style={{ textAlign: "center", color: "var(--muted)", marginTop: 24, fontSize: "0.85rem" }}>{t.settings.version}</p>
    </div>
  );
}
