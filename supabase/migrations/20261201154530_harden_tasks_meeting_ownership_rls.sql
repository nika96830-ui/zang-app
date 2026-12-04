ALTER POLICY "Users manage own tasks" ON public.tasks TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = tasks.meeting_id AND m.user_id = (select auth.uid())))
WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = tasks.meeting_id AND m.user_id = (select auth.uid())));
REVOKE TRUNCATE ON public.tasks, public.meetings FROM PUBLIC, anon, authenticated;
