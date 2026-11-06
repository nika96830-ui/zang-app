export const FREE_MONTHLY_MEETING_LIMIT = 5;
export const FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT = 10 * 60 * 60;

export function getUsagePeriod(profile, now = new Date()) {
  const hasFreelanceAccess =
    profile?.plan === "freelance" &&
    ["active", "trialing"].includes(profile?.subscription_status ?? "");

  if (hasFreelanceAccess) {
    const periodStart = profile.current_period_start
      ? new Date(profile.current_period_start)
      : null;
    const periodEnd = profile.current_period_end
      ? new Date(profile.current_period_end)
      : null;
    if (
      !periodStart ||
      !periodEnd ||
      !Number.isFinite(periodStart.getTime()) ||
      !Number.isFinite(periodEnd.getTime()) ||
      periodStart > now ||
      periodEnd <= periodStart ||
      periodEnd <= now
    ) {
      throw new Error("BILLING_PERIOD_UNAVAILABLE");
    }
    return {
      periodStart: periodStart.toISOString().slice(0, 10),
      resetAt: periodEnd.toISOString(),
      monthlyMeetingLimit: 2_147_483_647,
      monthlySecondsLimit: FREELANCE_MONTHLY_AUDIO_SECONDS_LIMIT,
      plan: "freelance",
    };
  }

  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    periodStart: periodStart.toISOString().slice(0, 10),
    resetAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
    monthlyMeetingLimit: FREE_MONTHLY_MEETING_LIMIT,
    monthlySecondsLimit: null,
    plan: "free",
  };
}
