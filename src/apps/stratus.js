'use strict';
/* StratUs: the team's home for how things work at Stratvian (onboarding, benefits, comms, the CRM,
   FAQs, the glossary and the Core Value Award), moved in from the StratUs Google Site.

   Each page is a short Markdown text. The text below is the starting copy, taken from the Google
   Site in December 2026; once an owner or admin edits a page in the app, the edited copy is kept in
   Firestore (stratus/{page}) and shown instead. "Back to the original" deletes the edited copy.

   Everyone with a Stratvian Tax role can read StratUs. Owners and admins can edit it. Nothing here
   holds a password: the office wifi password is added in the app (FAQs) by an owner, so it lives in
   Firestore and never in the code. */
const express = require('express');
const { requireCsrf, atLeast, HttpError } = require('../auth');
const { getDb } = require('../store');

const PAGES = [
  { key: 'home', title: 'Home', icon: '🏠' },
  { key: 'get-started', title: 'Get Started', icon: '👋' },
  { key: 'benefits', title: 'Benefits', icon: '💚' },
  { key: 'comms', title: 'Comms', icon: '✉️' },
  { key: 'crm', title: 'CRM', icon: '🤝' },
  { key: 'faqs', title: 'FAQs', icon: '❓' },
  { key: 'glossary', title: 'Glossary', icon: '📖' },
  { key: 'core-value-award', title: 'Core Value Award', icon: '🏅' },
];
const MAX_MD = 60000;

const DEFAULTS = {
  home: `# StratUs
Working together is about our clients, community, and the team. Bookmark this page for information and how-tos about all things Stratvian.

## Start here
- [Welcome Aboard](#get-started): info about the team and more
- [Benefits](#benefits): health coverage, PTO, holidays and the 401(k)
- [Stratvian 101 One-Sheets](https://docs.google.com/document/d/1WFOL0S4qayC40nKAqeJ0YwirdguOx90OoFFCcOWEGVg/edit): what makes us stand out to our clients and the community

## Stay connected
- [#General](https://chat.google.com/app/chat/AAQAO82AHME)
- [#Tech Support](https://chat.google.com/app/chat/AAQAtaAyTCc)
- [stratvian.com](https://stratvian.com/)

## HR policies
- [PTO and sick time](#benefits)
- [Holidays and Year-End Closure](#benefits)

## Health coverage
- [Medical Enrollment](https://drive.google.com/file/d/16sSKclnDYodIJYFQAOpbCvm46V-qWsvw/view)
- [Medical: Traditional](https://drive.google.com/file/d/1jthEijW8_QJ0JYfNGIvetVdK4aR1fFDX/view)
- [Medical: HDHP](https://drive.google.com/file/d/1koR0fRbJ4hlZgr7fYIC9h2aOQ6qinYIl/view)
- [Champ Plan](https://drive.google.com/file/d/1zItRllZfnCo4Qon4UwEALDV9rXQtmnYF/view)
- [Dental/Vision Enrollment](https://drive.google.com/file/d/1BGDU6zkJFBeGQlYmX1FbRRo7YEEBiiS3/view)
- [Dental Plan](https://drive.google.com/file/d/1D1Lso0dNSgZ6f2TuoKUouvv2Yt_kptaU/view)
- [Vision Plan](https://drive.google.com/file/d/1MCf_9dhM1m2UGzXgE0Dw6wLVLX8OcjWz/view)

## Employee resources
- [Payroll app (Gusto)](https://gusto.com/)
- [401Go](https://401go.com/)
- [Software Request](https://docs.google.com/forms/d/1GBsIvcmwRfYh0UU5R99OB5gThYgv3XIz4YdFnDqaQNw/edit)
- [Reimbursement Request](https://docs.google.com/forms/d/1SlYlAc2nSnfelWcv2VExj2TGE75jV_Wn2JiGLNEGJi4/edit)

## External resources
- [CPE Certification (Becker)](https://www.becker.com/stratvian)
`,
  'get-started': `# Welcome Aboard
## Welcome to the team!
We're all here to help. Check out the [FAQs](#faqs) or reach out to the team in [Google Chat](https://chat.google.com/app/home) or at [admin@stratvian.com](mailto:admin@stratvian.com) if you need anything. And see [Benefits](#benefits) for PTO, insurance and more.

## Google Chat
These spaces are used by several people on the team. To get someone's attention, @mention them.

> Pro tip: reply in a thread to keep the discussion about one topic in one place.

- [Coaching/Consulting](https://chat.google.com/app/chat/AAQAT5dFZMk): the Consulting/Coaching team's clients and projects
- [General](https://chat.google.com/app/chat/AAQAO82AHME): team announcements and shout-outs
- [HubSpot CRM](https://chat.google.com/app/chat/AAQAUf8F3eA): potential clients, clients and ways to improve our CRM
- [Marketing](https://chat.google.com/app/chat/AAQAZI-i9v8): Stratvian's impressions and engagement with potential clients and clients
- [Off-Topic](https://chat.google.com/app/chat/AAQA3PpLXMs): share a meme, a book, a show, anything non-Stratvian
- [Property Management](https://chat.google.com/app/chat/AAQAuHUp9vI): the Property Management team's clients and renters
- [Tax Team](https://chat.google.com/app/chat/AAQAXcj-ZCU): the Tax Team's client items and questions
- [Tech Support](https://chat.google.com/app/chat/AAQAtaAyTCc): help with technical issues, and reports of phishing or hacking attempts
- [Strategic Planning Calls with Clients](https://chat.google.com/app/chat/AAQA-dJH56g): planning and strategies for tax clients

You can join public spaces any time: in Google Chat, click the three dots, then **Browse spaces**.

## Stratvian 101
Learn what makes Stratvian stand out to our clients and the community with the [Stratvian 101 One-Sheets](https://docs.google.com/document/d/1WFOL0S4qayC40nKAqeJ0YwirdguOx90OoFFCcOWEGVg/edit). Don't forget the knowledge check quiz!

## Paid holidays and Year-End Closure
Stratvian observes 6 paid company holidays a year: New Year's Day, Memorial Day, Independence Day, Labor Day, Thanksgiving and Christmas Day. The company also closes for the week between Christmas and New Year's Day. Details are on [Benefits](#benefits).

## Your first-week checklist
- [Log in to Gusto](https://gusto.com/)
- [Set up your email signature](#comms)
- [Set up your Zoom background](#comms)
- [Connect Gmail to HubSpot](#crm)
- [Request technical support](https://chat.google.com/app/chat/AAQAtaAyTCc)

## Apps and tech
Stratvian uses a variety of technology to collaborate and support our clients. Ask your supervisor which apps and tools your team uses and what you'll need access to. To request access to something, use the [Software Request form](https://docs.google.com/forms/d/1GBsIvcmwRfYh0UU5R99OB5gThYgv3XIz4YdFnDqaQNw/edit).

**Can I install apps on my phone?** Yes.

## Coming soon
- How to log hours
- HSA
- Internal comms standards
- Org hierarchy
`,
  benefits: `# Benefits
Make the most of your Stratvian benefits.

## 1. Eligibility and contributions
- **Eligibility:** regular full-time employees working 32 or more hours per week.
- **Effective date:** medical, dental and vision coverage start on the first of the month after 30 days of continuous employment.
- **Covered dependents:** eligible employees, legal spouses, children and domestic partners.
- **Employer contribution:** Stratvian pays 80% of the employee-only premium for medical, dental and vision. The same dollar amount applies if you add dependents; the rest of the premium is your cost.

## 2. Health and medical insurance
Stratvian offers two medical plans through Angle Health on the national Cigna network: an HSA-eligible High Deductible Health Plan or a Traditional copay plan.

Questions about coverage go to Laporte Insurance: **Deby Butzer**, Benefits Account Manager, 971.404.3544, [dbutzer@laporte-insurance.com](mailto:dbutzer@laporte-insurance.com).

### Monthly premiums
| Coverage | Total premium | Stratvian pays | You pay |
|---|---|---|---|
| **Option 1: ANG HDHP 3400/3400 (HSA-eligible)** | | | |
| Employee only | $500.42 | $400.34 | **$100.08** |
| Employee and spouse/partner | $1,050.88 | $400.34 | **$650.54** |
| Employee and child(ren) | $950.80 | $400.34 | **$550.46** |
| Employee and family | $1,551.30 | $400.34 | **$1,150.96** |
| **Option 2: ANG TRAD 2000/4000 (copay plan)** | | | |
| Employee only | $516.97 | $413.58 | **$103.39** |
| Employee and spouse/partner | $1,085.64 | $413.58 | **$672.06** |
| Employee and child(ren) | $982.24 | $413.58 | **$568.66** |
| Employee and family | $1,602.61 | $413.58 | **$1,189.03** |

See the Angle Health plan summaries for deductibles, copays and coverage details: [Traditional](https://drive.google.com/file/d/1jthEijW8_QJ0JYfNGIvetVdK4aR1fFDX/view), [HDHP](https://drive.google.com/file/d/1koR0fRbJ4hlZgr7fYIC9h2aOQ6qinYIl/view), [Medical Enrollment](https://drive.google.com/file/d/16sSKclnDYodIJYFQAOpbCvm46V-qWsvw/view).

## 3. Dental and vision (Beam)
Dental and vision coverage is through Beam Benefits. The Beam plan year runs January through December.

| Coverage | Total premium | Stratvian pays | You pay |
|---|---|---|---|
| **Dental: Smart Premium Plus 100/80/50/50** | | | |
| Employee only | $55.87 | $44.70 | **$11.17** |
| Employee and spouse/partner | $111.73 | $44.70 | **$67.03** |
| Employee and child(ren) | $143.46 | $44.70 | **$98.76** |
| Employee and family | $199.33 | $44.70 | **$154.63** |
| **Vision: VSP Choice Plan #3** | | | |
| Employee only | $7.84 | $6.27 | **$1.57** |
| Employee and spouse/partner | $15.88 | $6.27 | **$9.61** |
| Employee and child(ren) | $16.61 | $6.27 | **$10.34** |
| Employee and family | $26.29 | $6.27 | **$20.02** |

[Dental/Vision Enrollment](https://drive.google.com/file/d/1BGDU6zkJFBeGQlYmX1FbRRo7YEEBiiS3/view) · [Dental Plan](https://drive.google.com/file/d/1D1Lso0dNSgZ6f2TuoKUouvv2Yt_kptaU/view) · [Vision Plan](https://drive.google.com/file/d/1MCf_9dhM1m2UGzXgE0Dw6wLVLX8OcjWz/view) · [Champ Plan](https://drive.google.com/file/d/1zItRllZfnCo4Qon4UwEALDV9rXQtmnYF/view)

## 4. Paid time off
- **PTO:** accrues at 1 hour per 26 hours worked, up to 80 hours a year.
- **Sick time:** accrues at 1 hour per 30 hours worked, up to 40 hours a year.
- **Waiting period:** accrued PTO and sick time can be used after 90 days from your hire date.

## 5. Paid holidays and Year-End Closure
Stratvian observes 6 paid company holidays a year:
- New Year's Day
- Memorial Day
- Independence Day
- Labor Day
- Thanksgiving
- Christmas Day

A holiday on a Saturday is observed on Friday; one on a Sunday is observed on Monday.

**Year-End Closure (December 26 to 31):** salaried employees get full pay for the closure as company-paid time off. Hourly employees can use accrued PTO for the closure or take the time unpaid.

## 6. 401(k) retirement plan
- **Eligibility:** you can join the 401(k) from your first day. Manage it at [401Go](https://401go.com/).
- **Company match:** contribute 3%, get a 3% match. Contribute 4%, get 3.5%. Contribute 5% or more, get 4%.

This is a summary of the benefit plans Stratvian offers. For plan documents or questions, contact Human Resources.
`,
  comms: `# Comms
Email signatures, letterhead and Zoom backgrounds.

## Letterhead
Use the Stratvian Letterhead in [Google Docs](https://docs.google.com/document/u/0/).

## Email signatures
Every employee Google account must have an email signature with Stratvian information. Google supports more than one signature, so you can also add a short one for replies to keep threads tidy.

### How to create your signature
1. Go to the [HubSpot email signature generator](https://www.hubspot.com/email-signature-generator) and click **Create my signature**. If you're asked to create an account, use your @stratvian.com email.
2. **Step 1, Details:** First name, Last name, Job title, Office phone 509.653.0298, Company name Stratvian, Email name@stratvian.com, Website stratvian.com. Some roles need more details; ask your supervisor.
3. Click **Next**.
4. **Step 2, Images:** for Company Logo, use https://stratvian.com/wp-content/uploads/2026/06/stratvian-logo-email-square.jpg
5. Click **Next**.
6. **Step 3, Templates:** choose Template 1.
7. **Step 4, Styles:** click **Next**.
8. Click **Copy signature**.
9. Open [Gmail settings](https://mail.google.com/mail/u/0/#settings/general) and scroll to **Signature**.
10. Click **Create new**, name it (for example HubSpot) and click **Create**.
11. Paste the signature you copied.
12. Optional: create a second signature for replies (for example Replies) with just your first and last name.
13. Under **Signature defaults**, pick your HubSpot signature for **For new emails use**, and HubSpot or Replies for **On reply/forward use**.
14. Tick **Insert signature before quoted text in replies and remove the "--" line that precedes it**.
15. Scroll down and click **Save Changes**. Voila! 🎉

## Zoom backgrounds
On client calls, use a Stratvian background: Luxurious Executive Library Office, Forest Office at Golden Hour, Office with Mountain Views or Office with Mountain Vista.

In Zoom, open **Settings > Video & effects > Backgrounds**, click **+ Add**, then **Add image**, pick the images and click **Open**.

> The background images still live on the old StratUs Google Site. An owner can add them here as links to a Drive folder with **Edit page**.
`,
  crm: `# CRM
## What is a CRM?
A CRM (Customer Relationship Management system) is software that keeps all client engagement in one place. Communication with and from clients is logged there, so the whole team sees the latest activity and questions.

## What does Stratvian use?
We use [HubSpot](https://hubspot.com/), which covers marketing, sales, customer service and the CRM. You need a seat to use HubSpot; ask your manager if you need access.

## Connect Gmail and HubSpot
There are two ways to connect your Google account to HubSpot, and you should set up both after your HubSpot account is created:
- **Connect your inbox** to send and log emails from a contact's record in HubSpot. Sequences and some other sales tools need it.
- **The HubSpot Sales Chrome extension** adds Log and Track checkboxes in Gmail, so your emails sync to HubSpot.

### Connect your inbox in HubSpot
1. In HubSpot, click the settings (gear) icon in the top bar.
2. In the left sidebar, go to **General**, then the **Email** tab.
3. Click **Connect email account**, then **Connect your inbox**.
4. Enter your Stratvian email address and click **Next**.
5. Click **Connect to Google**, read the disclosure and click **Continue**.
6. Sign in to your Stratvian Google account, review the permissions and click **Allow**.
7. You'll come back to HubSpot settings with a message that your inbox is connected.

> View-only HubSpot users can't connect an inbox. If you don't see the option, ask in [#Tech Support](https://chat.google.com/app/chat/AAQAtaAyTCc).

### The HubSpot Sales Chrome extension
Your Gmail emails aren't logged in HubSpot on their own; the extension does that. It adds two checkboxes to every Gmail compose window:
- **Log** saves the email to the contact's HubSpot record (and their company or deal), so the team can see the conversation.
- **Track** tells you when the recipient opens the email or clicks a link.

It also adds a HubSpot sidebar in Gmail with the contact's record, templates, sequences, meeting links and tasks. Emails sent before you install it aren't logged.

### Install it
1. Open Google Chrome, signed in with your Stratvian Google account.
2. Go to the [HubSpot Sales extension](https://chromewebstore.google.com/detail/hubspot-sales/oiiaigjnkhngdbnoookogelabohpglmd) in the Chrome Web Store.
3. Check the top right of the page shows your Stratvian account, not a personal one.
4. Click **Add to Chrome**, then **Add extension**.
5. When asked, log in to HubSpot with your Stratvian HubSpot login.
6. Open (or refresh) Gmail. You should see the orange HubSpot sprocket at the top of your inbox.
7. Turn logging on by default: click the sprocket, choose **Log and track settings**, and toggle **Log email** on (and **Track email** if you want open and click alerts).
8. Optional: pin the extension. Click the puzzle-piece icon in Chrome's toolbar, then the pin next to HubSpot Sales.

### Check it works
Click **Compose** in Gmail. You should see Log and Track near **Send**. Make sure Log is ticked and send the email; within a few minutes it shows on the contact's record in HubSpot.
- **No checkboxes?** Refresh Gmail and check you're in Chrome on your Stratvian account.
- **Wrong account?** Click the sprocket in Gmail and switch to the Stratvian HubSpot account.
- **Personal or internal email?** Untick Log before sending.
- **Still stuck?** Ask in [#Tech Support](https://chat.google.com/app/chat/AAQAtaAyTCc).

Sources: [Install HubSpot Sales](https://knowledge.hubspot.com/connected-email/how-to-install-hubspot-sales) · [Customize the Chrome extension](https://knowledge.hubspot.com/connected-email/customize-your-hubspot-sales-chrome-extension-default-configuration-options) · [Connect your inbox](https://knowledge.hubspot.com/connected-email/connect-your-inbox-to-hubspot)
`,
  faqs: `# FAQs
## Wifi password
Ask [admin@stratvian.com](mailto:admin@stratvian.com). (An owner can add it here with **Edit page**; it isn't kept in the app's code.)

## Parking
- Anywhere in the building parking lot
- The neighboring lot east of the building

## Kitchen
Microwave, refrigerator and coffee maker.

## Mailbox number
A9

## Building common suite
- Refrigerated and shelf-stable food for sale through a third-party cafe
- Credit or debit card only
- Open with your keycard

## Front door hours
7:30 AM to 5:30 PM. Outside those hours you need a keycard.

## Building property management
PacTrust · Ariel Hurst · 503.624.6300

## Janitorial
Five days a week, after business hours.

## How do I request software?
Use the [Software Request form](https://docs.google.com/forms/d/1GBsIvcmwRfYh0UU5R99OB5gThYgv3XIz4YdFnDqaQNw/edit).

## How do I get reimbursed for expenses?
Use the [Reimbursement Request form](https://docs.google.com/forms/d/1SlYlAc2nSnfelWcv2VExj2TGE75jV_Wn2JiGLNEGJi4/edit).

## My question isn't here. Who do I ask?
[admin@stratvian.com](mailto:admin@stratvian.com)
`,
  glossary: `# Glossary
Key terms, acronyms and tools used across Stratvian's business lanes.

## Tax and financial strategy
- **831(b) Captive Structure:** a tax strategy using micro-captive insurance structures and institutional partnerships to convert ordinary tax liabilities into high-ratio charitable offsets.
- **Champ Plan:** a tax-advantaged employee benefit and payroll program that raises employees' take-home pay while lowering the employer's payroll taxes.
- **Cost Segregation:** an accelerated depreciation strategy real estate investors and owner-users use to depreciate building assets faster and offset taxable income.
- **Engagement Letter (EL):** the binding contract that sets the scope of tax preparation and planning services, fees and responsibilities between Stratvian and a client.
- **Section 179D:** a federal incentive explored for clients who own or develop energy-efficient commercial or residential buildings.
- **Section 453:** an installment sale strategy used as a flexible alternative to a 1031 exchange to defer capital gains tax when selling a business or property.
- **WOTC (Work Opportunity Tax Credit):** a federal credit the tax team identifies for clients who hire from targeted groups, such as veterans.

## Real estate and property management
- **PMA (Property Management Agreement):** the contract a property owner signs to bring a property into Stratvian's property management lane.
- **RMLS (Regional Multiple Listing Service):** the database where the Transaction Coordination team enters and manages active listings.
- **TC Team (Transaction Coordination Team):** the group that manages listings from pre-listing through closing: compliance, timelines, paperwork and escrow.

## Tech stack
- **AppFolio:** the Property Management lane's platform for onboarding owners and managing rentals.
- **Fathom:** AI meeting notetaker that records calls, writes transcripts and feeds meeting data into CRM workflows.
- **Gusto:** HR and payroll: payroll, PTO tracking and benefits.
- **HomeBot:** client-engagement platform that sends monthly home value and market updates after a closed sale is uploaded.
- **HubSpot (HS):** Stratvian's CRM across all lanes, for contacts, companies, deals and cross-lane referrals.
- **Passwd:** the self-hosted password manager for storing and sharing credentials.
- **Quo:** the app for calling and texting clients.
- **SkySlope / BoldTrail BackOffice:** transaction management and compliance platform for real estate paperwork and final settlement statements.
- **Stratvian Tax:** our own apps (Tax Plans, Workpapers, Performance, the Tax Compliance Dashboard and StratUs), behind your Google sign-in.
- **TaxDome (TD):** the Tax lane's practice management platform: job tracking, client portals and @mention tasks.
`,
  'core-value-award': `# Core Value Award
A monthly award for someone who helped others thrive and moved the defining edge forward. Recipients are recognized by the team for leading with our values:
- Integrity
- Service
- Deep Relationships, Leadership and Community
- Learning
- Stewardship

Each recipient gets a $100 gift card to use as they like.

## 2026 recipients
| Month | Recipient |
|---|---|
| June | Amber Clark |
| July | Reagan Bethurum |
| August | Isabelle Kelly |
| September | Gary Ploski |
| October | Aman Amani |
| November | Annabelle Herman |
| December | To be announced |
`,
};

function makeStratusRouter() {
  const router = express.Router();
  const col = () => getDb().collection('stratus');
  const known = k => PAGES.some(p => p.key === k);
  const canEdit = u => atLeast(u, 'Admin');

  router.get('/api/stratus', async (req, res, next) => {
    try {
      const saved = {};
      const snap = await col().get();
      snap.forEach(d => { if (known(d.id)) saved[d.id] = { md: d.get('md'), updatedAt: d.get('updatedAt'), updatedBy: d.get('updatedBy') }; });
      res.set('Cache-Control', 'no-store');
      res.json({
        canEdit: canEdit(req.user),
        pages: PAGES.map(p => {
          const s = saved[p.key];
          const at = s && s.updatedAt ? (s.updatedAt.toDate ? s.updatedAt.toDate() : new Date(s.updatedAt)).toISOString() : null;
          return Object.assign({}, p, { md: s && typeof s.md === 'string' ? s.md : DEFAULTS[p.key], edited: !!s, updatedAt: at, updatedBy: s ? s.updatedBy || null : null });
        }),
      });
    } catch (e) { next(e); }
  });

  router.post('/api/stratus', requireCsrf, async (req, res, next) => {
    try {
      if (!canEdit(req.user)) throw new HttpError(403, 'Only owners and admins can edit StratUs.');
      const b = req.body || {};
      const key = String(b.key || '');
      if (!known(key)) throw new HttpError(400, 'Unknown StratUs page.');
      if (b.reset === true) { await col().doc(key).delete(); return res.json({ ok: true, key, md: DEFAULTS[key], edited: false }); }
      const md = String(b.md == null ? '' : b.md).replace(/\r\n/g, '\n');
      if (!md.trim()) throw new HttpError(400, 'A page can\'t be empty.');
      if (md.length > MAX_MD) throw new HttpError(400, 'That page is too long.');
      await col().doc(key).set({ md, updatedAt: new Date(), updatedBy: req.user.email });
      res.json({ ok: true, key, md, edited: true });
    } catch (e) { next(e); }
  });
  return router;
}

module.exports = { makeStratusRouter, PAGES, DEFAULTS };
