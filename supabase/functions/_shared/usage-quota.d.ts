export function getUsagePeriod(profile: {
  plan?: string | null;
  subscription_status?: string | null;
  current_period_start?: string | null;
  current_period_end?: string | null;
} | null, now?: Date): {
  periodStart: string;
  resetAt: string;
  monthlyMeetingLimit: number;
  monthlySecondsLimit: number | null;
  plan: 'free' | 'freelance';
};
