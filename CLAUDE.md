# CLAUDE.md — n8n-nodes-mentionfox

**TIME ZONE: Saul lives in Osaka (JST, UTC+9).** Every time you write for Saul or Claude (cc_reports, cc_tasks notes, task titles, commit-message notes, status lines) is in JST, e.g. '2026-12-18 09:00 JST'. When you delay or re-date something, say how many hours from now and the JST time it will run. Database columns and cron expressions stay in UTC; just convert when you write about them. (Saul 2026-12-18 JST, cc_tasks row 5739; same paragraph in every Fox repo.)

## BRAND FOX (Saul 2026-10-10)
Never use an emoji or a generic, redrawn fox as a logo, icon or avatar for any Fox product or integration. Use only the files in brand/ (copied from Saul's Desktop MF\Assets). Scripts resize those files; they never draw a fox.

## OUR SITES (Saul 2026-12-07, T4024; the same list in every repo)
mentionfox.com (MentionFox), foxplug.com (FoxPlug), getfoxchat.com (GetFoxChat, never "FoxChat"), foxapis.com (FoxAPIs), groupfinds.com (GroupFinds), chatsrat.com (ChatsRat), scriptsold.com (Scriptsold). These seven are our sites. lcncagents.com is NOT one of our sites (it redirects to foxplug.com); "lcncagents" survives only as the FoxPlug repo name and old Supabase project.

## CHATSRAT AND SCRIPTSOLD (T4024)
ChatsRat (chatsrat.com) and Scriptsold (scriptsold.com) are our sites, each with its own section in the private repos' CLAUDE.md. This repository is public: never copy their repo, hosting, database or deploy details into it.

## LOCAL BUILDS AND PROCESSES (T4051)
Never run a full MentionFox page build locally; the daily server run builds it. After each task, stop any node, vite or
tsc process the task started (never one that another session started).

## CC QUEUE: STOP WHEN EMPTY (Saul 2026-12-08, T4063; every repo)
When no claimable row exists, stop with ONE line; never a bare QUEUE EMPTY while rows wait (T9872). Count first: `select count(*) filter (where created_at <= now()) claimable_now, count(*) total_queued, min(created_at) filter (where created_at > now()) next_unlock from cc_tasks where status='queued';` If total_queued > 0: `0 claimable now, <total_queued> staggered for later, next unlocks at <next_unlock, YYYY-MM-DD HH:MM UTC> - STOPPED`. Only when total_queued = 0: `QUEUE EMPTY - STOPPED`.
Do not poll, sleep, or schedule re-checks. Saul or Claude restarts you. Dated future rows are not a reason to wait.
Why: idle windows were spending weekly usage by re-checking an empty queue every few minutes.
