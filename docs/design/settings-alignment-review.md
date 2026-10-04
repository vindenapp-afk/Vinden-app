# Profile settings alignment

Updated 4 October 2026. References: `Hatch_04_Profile_Settings_Company/Profile/Settings` in the supplied Hatch design folder.

- Account, Privacy & Visibility, Notifications, and Data & Legal now use explicit white backgrounds, Graphik text, a close header, rounded controls and consistent spacing. Narrow privacy headers fit at 320px. Controls have 44px minimum targets.
- Account uses an Update action, named fields, editable phone/code/language/location, read-only email, phone/code validation, preserved input after failed saves, and success feedback.
- Privacy uses left switches, wrapping visibility chips and contact radios. Edits submit together through Update, preventing rapid individual switches from overwriting one another. Unblock refreshes the blocked list and reports errors.
- Notifications groups supported general and event controls. Update saves the batch. The master toggle preserves individual preferences and disables them while muted.
- Data & Legal uses reference-style section headings and action pills. Export feedback correctly promises a notification rather than an unsupported email. Account deletion requires confirmation, supports cancellation before submission, and provides a cancellation request after success.

Verification: TypeScript and web export passed. Browser interaction checks passed at 320px and 393px with no runtime errors. Checks cover invalid/valid account input, save/reload, failed-save recovery, batched privacy writes, unblock refresh, master-toggle preference preservation, export, deletion confirmation/cancel/reversal, and close navigation. Browser tests use isolated fixtures; nine separate Docker-backed settings API integration tests passed for persistence and lifecycle behavior. No live account was deleted or modified by these checks.

Limits: physical Android Expo Go interaction has not been observed. The current notification API supports six preference fields; extra reference groups cannot honestly be presented as functioning preferences. Published legal documents/agreements have not been supplied and their reading controls are visibly disabled. A separate data-only purge endpoint is unavailable, so account deletion is the only destructive action shown.

Evidence: `.local/reliability/settings-browser/report.json`, browser screenshots, `settings-integration.json`, and settings export logs.
