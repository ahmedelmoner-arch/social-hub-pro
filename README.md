# Social Hub Pro

Designed by **Ahmed Mounir**.

## LocalAI

The Content Studio shows LocalAI to the owner and to subscribers on active paid plans with LocalAI enabled in Administration. The Edge Function checks the subscription and allows 12 generation attempts per subscriber and 30 per owner each UTC day.

Set LOCALAI_URL to the HTTPS origin of a protected LocalAI server and LOCALAI_API_KEY to a dedicated server-side credential in Supabase Edge Function secrets. Set LOCALAI_MODELS to a JSON object mapping tools to installed model names. Supported keys are text, vision, image, edit, speech, transcribe, music, and video. Set LOCALAI_VOICE if the speech model requires a specific voice. The studio lists the tools with configured model names.

The video adapter requests a short vertical MP4. Generation must complete within the gateway request timeout. Longer jobs require a persistent queue and a worker on the inference host. Generated photos and videos can be added to a draft. Audio can be previewed and downloaded in the studio.

Social Hub Pro is a local-first account organizer for Windows and a responsive installable web app for desktop and mobile browsers.

## Hosted subscriptions

The GitHub Pages deployment uses Supabase Auth and a private workspace scoped to each membership. The owner signs in with email and password and opens Administration from the platform sidebar. Create customer usernames and passwords in Administration, then copy the customer's sign-in link. It pre-fills the username and the customer supplies their password. Customer accounts start on Free with one Facebook profile. Manage platform availability, account limits, prices, currency and duration under Plans. Bronze, Silver and Gold start unpublished with no prices.

Add payment instructions and publish the paid plans. Customers submit a transfer reference. Approve it after verifying receipt to activate the selected plan and start its expiry period. The application records payment requests and approvals. Transfer processing takes place outside the app.

Visitors can inspect published plans and send a subscription inquiry before signing in. Inquiries appear in Administration and are followed up manually. Verified transfer references can only be approved once per payment method. After a downgrade, customers keep their saved profiles and can remove excess profiles or edit drafts and settings. Concurrent workspace saves use a revision check to avoid overwriting a newer change.

Administration includes customer password reset, authenticator-based verification and a one-use owner password recovery code. Generate the recovery code while signed in and save it separately. A password reset does not remove an enrolled authenticator.

Run the SQL migrations and deploy the two edge functions for a replacement Supabase project. Set the public project URL and publishable key in `src/cloud.ts` and update the production origin and Content Security Policy. The one-time owner activation digest and administrator email belong in the private database schema. Route setup links through the URL fragment and give each administrator control of their own password.

## Run locally

Use Node.js 24 LTS or newer and npm. On Windows PowerShell use `npm.cmd` if your execution policy blocks `npm.ps1`.

```powershell
npm.cmd ci
npm.cmd run dev
npm.cmd run desktop
```

Run the web and desktop development commands in separate sessions or one at a time. Desktop development starts its own Vite server on port 5173. For a mobile browser, build and serve the contents of `dist/` over HTTPS. Use the browser’s install action or Add to Home Screen on iOS. The installed web workspace can reopen offline after its first online load. Platform websites still require connectivity.

```powershell
npm.cmd run build
npm.cmd run preview
npm.cmd test
npm.cmd run test:e2e
npm.cmd run package:win
```

Build before running the end-to-end suite. It uses Microsoft Edge and Electron on Windows, and reserves ports 5173 and 4191. The Windows x64 installer, portable executable and unpacked build are written to `release/`. Public distribution needs your Windows signing identity.

## Account sessions

Create a profile for each sign-in, even if the site is the same. On Electron, each embeds in a WebContentsView backed by its own stable `persist:social-hub-<uuid>` Chromium session. Multiple profiles can be opened together using the tab strip and layout controls. With suspension enabled, inactive views close and reopen at their configured URL. Persistent site storage remains available under the profile’s partition. Websites control their own login expiry and sign-in behavior.

The app never collects platform passwords. The renderer has a narrow IPC bridge and remote pages run with sandboxing, context isolation and no Node integration. Cache clearing retains cookies. Deleting a profile clears its browser data. Profile edits keep the same partition.

Gmail, YouTube, YouTube Studio and Google sign-in redirects use the system browser. External tabs use whichever browser profile the operating system opens. The Electron session stays separate. For embedded sites that deny access, use the external-open button. Use a platform’s own account, page or channel switcher when available.

The web and mobile PWA manage configuration and content locally and open sites in ordinary browser tabs. Multiple saved profiles for the same platform share whatever browser session the browser supplies. Persistent session isolation, split browsing and native desktop features require Electron. There are no native iOS or Android binaries.

## Local data and content

Desktop configuration is stored in a SQLite workspace row with a separate local preferences table. The standalone web preview uses browser local storage. Hosted member workspaces and owner drafts sync through Supabase. Draft images use private account-scoped storage, while the owner's account profiles and settings stay in the current browser. The general media library and standalone draft images use IndexedDB. JSON backups include draft and attachment metadata. They exclude image files and platform sessions. Download the image files from their drafts or the media library before moving to a different workspace.

Drafts support images, a caption, multiple target accounts and a scheduled date and time. Configure a default manual or automatic preference per account, then adjust it for each draft. An automatic preference remains pending until an official integration is connected. For manual publishing, copy the caption, download the images, open the platform and mark the target as published. Reminders appear while Social Hub runs. Export an ICS reminder to a device calendar to receive its own alert while Social Hub is closed. Direct publishing and platform unread counters require approved platform integrations. Platform API credentials and a desktop update feed are currently unconfigured.

The automated Electron test uses a loopback site to verify browser partition isolation and persistence without accessing any social account. Real platform sign-in, platform notification behavior, native mobile browsers, macOS and Linux are outside the automated test matrix.
