# Stratvian Planner on Google Cloud

This is the Google version of the planner that runs today at stratviantax.com on SiteGround.
It runs on Cloud Run, keeps data in Firestore and signs people in with their
@stratvian.com Google account through Identity-Aware Proxy (IAP). Roles and return-group
access come from Google Groups, so staff are managed in Google Admin, not in the planner.

**Nothing here changes stratviantax.com.** These steps put the new version on its own
test address (the Cloud Run `…run.app` address). The old site keeps running until the
new one has been checked and someone decides to move the domain (step 11, done last and
separately).

## What changed from the SiteGround version

| Area | Old | New |
|---|---|---|
| Sign-in | Planner passwords, invites | Google account (IAP), @stratvian.com only |
| Staff and roles | Staff page in the planner | Google Groups (direct members only, no nested groups) |
| Client access | Everyone sees every client | Three return groups: General (all planner users), Stratvian, Employee |
| Moving a client between groups | n/a | Owner or Admin, into a group they are in |
| Deleting a client | Any Preparer | Owner or Admin |
| Viewers | Could send saves the server accepted | Server refuses saves |
| Someone else has the client open | Warning only | Server refuses the save |
| Loading | Every client and year at sign-in | Client list first, a client's years when opened |
| Imports queue | One shared list | Each import tagged with its client's return group; hidden from people outside it |
| Bug fixed | Renaming a client, editing client info and deleting a tax year weren't saved | Now saved |
| Backups | Host backups | Firestore point-in-time recovery (7 days), daily (7 days) and weekly (14 weeks) backups |

## Before you start

- A Google Cloud project with billing turned on, created under the stratvian.com organization.
- A Claude API key, ideally on an account with zero data retention, since return PDFs are sent to it.
- A Google Workspace super admin (to create the groups and give the Groups Reader role).
- `gcloud` installed, or use Cloud Shell in the Google Cloud console.

Set these once in your shell:

```
PROJECT=your-project-id
REGION=us-central1
SERVICE=stratvian-planner
SA=planner-run@$PROJECT.iam.gserviceaccount.com
gcloud config set project $PROJECT
```

## 1. Turn on the APIs

```
gcloud services enable run.googleapis.com firestore.googleapis.com iap.googleapis.com \
  secretmanager.googleapis.com cloudidentity.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com cloudresourcemanager.googleapis.com
```

## 2. Create the database and its backups

```
gcloud firestore databases create --location=nam5 --type=firestore-native
PROJECT=$PROJECT bash scripts/setup-backups.sh
```

## 3. Store the secrets

```
openssl rand -base64 48 | gcloud secrets create planner-csrf-secret --data-file=-
printf '%s' 'YOUR_CLAUDE_API_KEY' | gcloud secrets create planner-anthropic-key --data-file=-
```

## 4. Create the service account the planner runs as

```
gcloud iam service-accounts create planner-run --display-name="Stratvian Planner"
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/datastore.user
for s in planner-csrf-secret planner-anthropic-key; do
  gcloud secrets add-iam-policy-binding $s --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
done
```

Then, in Google Admin (admin.google.com) > Account > Admin roles > **Groups Reader** >
Admins > Assign service accounts, add the `planner-run@…` address. This lets the planner
read who is in the groups below, and nothing else.

## 5. Set up the Google Groups

The planner uses the firm's existing groups. People must be added **directly**: a group
inside a group isn't counted, so put each Leadership member in the Employee Returns group
by name.

| Setting | Groups | Gives |
|---|---|---|
| GROUP_OWNERS | Leadership | Owner: everything, including deleting clients |
| GROUP_ADMINS | none for now | Admin |
| GROUP_PREPARERS | Tax Strategy, Tax Compliance | Preparer: work on clients |
| GROUP_VIEWERS | none for now | Viewer: read only |
| GROUP_STRATVIAN_RETURNS | Leadership | Sees Stratvian Returns clients |
| GROUP_EMPLOYEE_RETURNS | Employee Returns (employee-returns@) | Sees Employee Returns clients |

A setting can name several groups, separated by semicolons. Someone in more than one role
group gets the highest role. Someone in no role group gets a "no access" page. Everyone with a
role sees General Returns.

Fill in the real group addresses once, in Cloud Shell, after the variables from step 1:

```
LEADERSHIP=leadership@stratvian.com
TAX_STRATEGY=taxstrategy@stratvian.com
TAX_COMPLIANCE=taxcompliance@stratvian.com
EMPLOYEE_RETURNS=employee-returns@stratvian.com
```

## 6. Deploy to the test address

From this folder. On a new project, first let Google's build account read the uploaded
source (otherwise the first deploy fails with "does not have storage.objects.get access"):

```
NUM=$(gcloud projects describe $PROJECT --format='value(projectNumber)')
gcloud projects add-iam-policy-binding $PROJECT \
  --member=serviceAccount:$NUM-compute@developer.gserviceaccount.com \
  --role=roles/run.builder --condition=None
```

Wait about a minute, then deploy:

```
gcloud run deploy $SERVICE --source . --region $REGION \
  --service-account $SA --no-allow-unauthenticated --iap \
  --cpu 1 --memory 512Mi --min-instances 0 --max-instances 4 \
  --set-secrets CSRF_SECRET=planner-csrf-secret:latest,ANTHROPIC_API_KEY=planner-anthropic-key:latest \
  --set-env-vars "^|^AUTH_MODE=iap|ALLOWED_DOMAIN=stratvian.com|FIRM_NAME=Stratvian|IAP_AUDIENCE=/projects/$NUM/locations/$REGION/services/$SERVICE|GROUP_OWNERS=$LEADERSHIP|GROUP_STRATVIAN_RETURNS=$LEADERSHIP|GROUP_PREPARERS=$TAX_STRATEGY;$TAX_COMPLIANCE|GROUP_EMPLOYEE_RETURNS=$EMPLOYEE_RETURNS"
```

The `^|^` at the start tells gcloud that `|` separates the settings, so the semicolon
between the two preparer groups stays inside one setting.

The server refuses to start if a setting is missing or isn't an email address, and the log
says which. To add Admin or Viewer groups later:

```
gcloud run services update $SERVICE --region $REGION --update-env-vars "GROUP_ADMINS=group@stratvian.com"
```

## 7. Let staff through IAP

```
for g in $LEADERSHIP $TAX_STRATEGY $TAX_COMPLIANCE; do
  gcloud iap web add-iam-policy-binding --resource-type=cloud-run --service=$SERVICE --region=$REGION \
    --member=group:$g --role=roles/iap.httpsResourceAccessor
done
```

IAP only lets the person reach the page; the planner then checks the groups again itself.
If you add an Admin or Viewer group later, run the same line for it.

## 8. Check it on the test address

```
gcloud run services describe $SERVICE --region $REGION --format='value(status.url)'
```

Open that `…run.app` address. Suggested checks before any data goes in:

- Sign in as an Owner, then as a Preparer and a Viewer (put test accounts in the groups).
- Create a test client in each return group and confirm someone outside a group can't see it.
- Open the same client as two people and confirm the second can't save over the first.
- Read a prior-year return PDF with a test file.

## 8b. Load test clients (made-up data)

`test-data/` holds six made-up clients, all named "(Test)": three in General Returns, two in
Stratvian Returns and one in Employee Returns. Each has a 2026 tax year with a filed 2025
return column and a Baseline projection. Nothing in them is real client data.

```
npm ci
GOOGLE_CLOUD_PROJECT=$PROJECT node scripts/migrate-from-export.js test-data/test-clients.json test-data/test-groups.csv --replace-empty-only --write
```

`--replace-empty-only` adds only these six and leaves any client already there, the firm
settings and the imports queue alone. Delete them in the planner when you're done testing.

## 8c. Turn on Workpapers (same service, at /workpapers)

Workpapers now runs inside this same Cloud Run service, behind the same IAP sign-in and the
same groups. It lives at `/workpapers` on the test address. Its data goes in the same
Firestore database (the `workpapers` collection), Claude runs on the server with the same
key, and client files go into the three 09_TAX VAULT folders by return group.

1. Turn on the Drive API:

```
gcloud services enable drive.googleapis.com iamcredentials.googleapis.com
```

2. Let the server work in 09_TAX VAULT as `levi@stratvian.com`. That account is already a
   Manager on the shared drive, so no Drive change and no new seat is needed, and outside
   sharing stays off. Drive will show Workpapers' file changes as made by Levi. To use a
   different account later, make it Content Manager on 09_TAX VAULT and change
   `WP_DRIVE_SUBJECT` below (it must be a user, not a group).

   - Get the planner-run service account's Client ID:

```
gcloud iam service-accounts describe $SA --format='value(oauth2ClientId)'
```

   - In the Google Admin console, open Security > Access and data control > API controls >
     Manage Domain Wide Delegation, choose Add new, paste that Client ID, and add the scope
     `https://www.googleapis.com/auth/drive`.
   - Let the service account sign for itself:

```
gcloud iam service-accounts add-iam-policy-binding $SA \
  --member "serviceAccount:$SA" --role roles/iam.serviceAccountTokenCreator
```

3. Redeploy with the Drive account and the longer timeout the live updates need:

```
gcloud run services update $SERVICE --region $REGION --timeout=3600 \
  --update-env-vars WP_STREAM_SECONDS=3300,WP_DRIVE_SUBJECT=levi@stratvian.com
```

The folder ids for General, Stratvian and Employee Returns are built in. To point at other
folders, set `WP_DRIVE_GENERAL`, `WP_DRIVE_STRATVIAN` and `WP_DRIVE_EMPLOYEE`.

What's different from the claude.ai version:

- "Send to ProConnect" is now **ProConnect Prompt**: it builds a prompt to copy and paste
  into a Claude session that has ProConnect open, then **Mark as Entered** records it.
- Nothing uses Cowork. Document indexing runs through the Claude API on this site. For the
  two jobs that need something this site can't reach, the page builds a prompt to paste into
  Claude and a box to paste Claude's answer back: **Gmail Sweep** (Communications; Claude
  with Gmail connected, read only) and **Claude Prompt** on a requested diagnostic check
  (Review; Claude in Chrome with ProConnect open, read only). Importing the answer saves the
  emails, review points and check results here; Claude never writes to Workpapers itself.
  **Get It From ProConnect** in the Prior-year Return window gives a prompt that downloads the
  PDF, which you then upload in that window.
- TaxDome, HubSpot, Quo and Fathom aren't connected on this site yet, so their panels and
  buttons are hidden.
- Only an Owner can move a client to another return group (Overview > Change Group). That
  moves the Drive folder and changes who can see every year of that client.
- **Send to Planner** (Review > Sign-off, once the reviewer signs off) sends the signed-off
  figures to Tax Plans as a `stratvian.baseline.v1` return. The server checks the sign-off and
  fills in the client, year and return group; the same personal-data and format checks run.
  There is no Baseline Imports screen any more: Tax Plans makes it the client's Baseline by
  itself, on load and every minute while anyone who can edit (Preparer and up) has it open.
  The client is the linked one, then an exact name match, else a new client in the return's
  group. The Baseline it replaces is kept in the year's `baselineHistory`. A client someone
  else has open waits until they close it, and two clients with the same name wait (with a
  message) until one is renamed. Signing off again after a change lets it be sent again.

To try it on your own computer with made-up clients, no Google Cloud needed:
`node scripts/dev-workpapers.js`, then open http://localhost:8090/workpapers.
`scripts/build-workpapers-page.js` rebuilds the page from a new copy of the Workpapers
artifact if the original changes; the code it adds lives in `scripts/wp-inject/`. In the local
try-out, Test-Lee is already signed off, so Send to Planner can be tried there.

## 8d. Stratvian Tax: the Apps menu and App Access

Both apps now sit under one name, **Stratvian Tax**. Under the logo in every side menu
(planner list pages, a planner client, and Workpapers) is the app launcher: a waffle button
showing the app you're in, which opens a panel of app tiles like Google's or Microsoft's app
list: Tax Plans, Workpapers, Admin and Stratvian Leadership. It lives in
`public/apps-menu.js`, so a new app is one more line in its `APPS` list.

- Tax Plans and Workpapers show only to people whose App Access allows them.
- Admin shows to Owners and Admins and opens its own page at **/admin**, the same from every
  app. Sections: Users & app access, Staff scoring (roster, levels, managers, team goals),
  Workpapers settings (year-over-year flag), Return groups & Drive, Data export (monthly staff
  stats and Criticals as CSV) and Setup & services (which services are set up; never a secret).
  Owners change things; Admins can look. People are still added in Google Groups.
- Stratvian Leadership shows only to Owners (the Leadership group) and is marked "Soon"
  until it is built. When it is built, its server routes must check the Owner role too; the
  menu only hides the entry.
- Switching from a planner client saves anything waiting to save and releases the edit lock first.

Owners set who uses which app on **Admin > Users & app access**, in the App Access
column: Both Apps, Planner Only or Workpapers Only. Admins see the column but can't change it.

- Everyone starts on Both Apps, so nothing changes until an owner picks otherwise.
- Owners always have both apps, so whoever sets access can't lock themselves out.
- Planner Only people who open /workpapers land on the planner, and the other way round.
  The server refuses the other app's API calls too, not just the page.
- Workpapers Only people can still Send to Planner after sign-off; it becomes the Baseline the
  next time someone who can edit has Tax Plans open.
- Roles and return groups still come from Google Groups. App Access only narrows which of the
  two apps a person can open. Changes take effect within about a minute.
- Saved in Firestore at `appAccess/{email}`; nothing new to set up.

## 8d-2. One look for every app

`public/stratvian-theme.css` gives Tax Plans, Workpapers and Admin the same forest-green sidebar,
gold accents and cream page, with the gold Stratvian logo from the brand files (Primary Logo -
Gold), drawn by `StratvianApps.brand()` in `apps-menu.js`. Each app keeps its own fonts.
Workpapers' dark gray theme is unchanged. The menu and theme are served with no-cache (and
Workpapers asks for them by build), so a new deploy shows up on the next reload.

## 8e. Staff scoring: grades post at once; pod and firm dashboards

- Claude grades every Round 1 review note Critical, Standard or Cosmetic, and the grade counts
  straight away. Nothing waits in a queue. A note Claude can't grade shows "Needs a grade".
- There are no disputes. The preparer's manager (or an owner or Director) changes a grade on the
  preparer's My Season, with an optional reason the preparer sees, and talks it through with
  them directly. Picking Claude's grade again with no reason takes the change off. Changes after
  delivery work the same way. The preparer can't change their own grades.
- Vague notes are still graded and count; the reviewer can rewrite one and it is graded again.
- **Pod & Firm** (side menu, reviewers and managers): a manager sees everyone who lists them as
  manager on the roster, one row each with season units against goal, this week, clean rate,
  Standard errors per return, Criticals, review rounds, cycle time, changes after delivery, open
  returns and notes needing a grade, plus pod totals. Directors and owners pick any pod, or the
  **Whole firm** tab: one row per pod to compare (with each manager's Director-check review
  grade), firm totals, and everyone in one sortable table. A name opens that person's My Season.
- Pods come from Admin > Staff scoring: set each person's level and manager there.

## 8f. TaxDome (one server-side connection for every app)

The firm owner creates an API key in TaxDome (**Settings > API & MCP > Create API key**), with
Read on clients, contacts, notes, jobs, pipelines, tasks, documents, checklists, organizers,
tax returns and team members, and Manage on jobs. Then, in Cloud Shell (paste the key when it
waits, then Enter and Ctrl-D):

```
gcloud secrets create taxdome-api-key --data-file=-
gcloud secrets add-iam-policy-binding taxdome-api-key --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
gcloud run services update $SERVICE --region $REGION --update-secrets TAXDOME_API_KEY=taxdome-api-key:latest --update-env-vars TAXDOME_SUBDOMAIN=yoursubdomain
```

Admin > TaxDome then shows the connection and who the key acts as, and an owner maps each
TaxDome pipeline's stages to the Workpapers milestones (In prep, In review, Signed off).

- **Workpapers:** the TaxDome panels (checklist as the request list, TaxDome files against the
  workpaper, Link TaxDome) switch on. Per-client reads need a workpaper linked to that client
  that the person can see, so return groups still decide who sees what. The browser never
  sees the key, and the generic bridge only reads.
- **Job moves:** when a workpaper reaches a mapped milestone, its client's job moves to that
  stage (the job checked on the workpaper's TaxDome Job page, else the only open job in a
  mapped pipeline, else the one with the tax year in its name). If the stage has automations
  (client emails, invoices, engagement letters) or the job has unfinished items, TaxDome
  answers "need confirmation" and nothing moves: the workpaper's TaxDome Job page lists exactly
  what would run, and a reviewer or manager approves or skips it. Every move carries an
  idempotency key and a reason for TaxDome's audit log. Sample workpapers never move jobs.
- **TaxDome Jobs:** open jobs by stage and due date, overdue first; managers and owners see
  the firm, everyone else their own (matched by sign-in email).
- **Tax Plans:** New client can search TaxDome and keeps the TaxDome client id on the client.
- **Pod & Firm:** open and overdue TaxDome jobs per person and per pod.
- TaxDome's API doesn't give file contents, email bodies or organizer answers, so those still
  come in by upload.

## 9. Move the data

1. On the old site, sign in as the Owner, open `https://stratviantax.com/api/load.php` and
   save the page as `planner-export.json` on your own computer.
2. Optional: make `groups.csv` with lines `clientId,group` (general, stratvian or employee).
   Clients not listed go to General Returns.
3. Check, then copy:

```
gcloud auth application-default login
npm ci
GOOGLE_CLOUD_PROJECT=$PROJECT node scripts/migrate-from-export.js planner-export.json groups.csv
GOOGLE_CLOUD_PROJECT=$PROJECT node scripts/migrate-from-export.js planner-export.json groups.csv --write
```

The first run only prints what it would do. It won't write over a database that already has clients.

4. **Delete `planner-export.json` and `groups.csv`** once the new site has been checked. They hold every client's data.

Edits made on the old site after the export aren't copied. Freeze edits on the old site
during the move, or rerun with `--replace-empty-only` for clients added since.

## 10. Later updates

Run step 6's `gcloud run deploy` again, or use GitHub (10b) so each push to `main` deploys.
Every deploy is a new revision you can roll back to in Cloud Run > the service > Revisions.

## 10b. Deploy from GitHub on every push

`cloudbuild.yaml` runs the tests, builds the container and deploys it. A failing test stops
the deploy, so the live site stays on the last good version. Env vars, secrets and IAP stay as
they are on the service. Keep the repository **private**; no keys are in the code.

**One time: put the code in GitHub** (Cloud Shell; `gh` signs you in through your browser):

```
gh auth login --web --git-protocol https && gh auth setup-git
cd ~ && rm -rf planner && unzip -o -q "$(ls -t ~/stratvian-tax*.zip | head -1)"
mv planner stratvian-tax && cd stratvian-tax
git init -b main && git add -A && git commit -m "Stratvian Tax"
git remote add origin https://github.com/OWNER/REPO.git && git push -u origin main
```

**One time: let Cloud Build deploy** (the default Cloud Build service account):

```
NUM=$(gcloud projects describe $PROJECT --format='value(projectNumber)')
CB=$NUM-compute@developer.gserviceaccount.com
for r in run.admin artifactregistry.writer logging.logWriter; do
  gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$CB --role=roles/$r --condition=None
done
gcloud iam service-accounts add-iam-policy-binding $SA --member=serviceAccount:$CB --role=roles/iam.serviceAccountUser
```

**One time: the trigger.** Console > Cloud Build > Triggers > **Connect repository** > GitHub,
sign in, install the Cloud Build app on just this repository. Then **Create trigger**: name
`deploy-main`, region `us-central1`, event Push to a branch, branch `^main$`, configuration
**Cloud Build configuration file**, location `/cloudbuild.yaml`, service account the
`…-compute@developer.gserviceaccount.com` one above. Save, then **Run** it once to check.

**Every change after that:** upload Claude's new zip to Cloud Shell and run

```
bash ~/stratvian-tax/scripts/ship.sh "What changed"
```

It copies the zip into the GitHub copy, commits and pushes; Cloud Build does the rest in about
five minutes (Console > Cloud Build > History shows each run). Changes made straight in
GitHub deploy the same way. To roll back: Cloud Run > the service > Revisions > the last good
one > Manage traffic > 100%.

## 11. Move stratviantax.com (last, and only once the test address has been approved)

Not part of the build. When the new version has been checked, map the domain in Cloud Run
(Manage custom domains) or put a load balancer in front, then change the DNS records at the
registrar. Keep SiteGround running, read-only, for a few weeks after.

## Running it on your own computer

```
npm ci
AUTH_MODE=dev DEV_USER_EMAIL=you@stratvian.com DEV_ROLE=Owner CSRF_SECRET=$(openssl rand -base64 48) \
  GOOGLE_CLOUD_PROJECT=$PROJECT npm start
npm test
```

Dev mode skips Google sign-in, so the server refuses to run it on Cloud Run.

## Endpoints

The old addresses (`api/load.php` and the rest) still work, so the page needed few changes.

| Address | Does |
|---|---|
| GET `/api/load` | Client list, staff list, locks, imports queue |
| GET `/api/client?id=` | One client with its tax years |
| POST `/api/save` | Saves changed clients, each on its own |
| POST `/api/lock` | claim, heartbeat, release, releaseAll, status |
| GET/POST `/api/imports` | The imports queue |
| POST `/api/baseline-import` | One Workpapers export, checked for personal data, lands as pending review |
| POST `/api/scan-return` | Reads a prior-year return with Claude |
| GET/POST `/api/app-access` | App Access per person (GET: Owner or Admin; POST: Owner) |
| GET `/logout` | Releases your open clients and signs you out of IAP |
