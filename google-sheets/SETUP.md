# Connect the RPS Data Google Sheet (one time, about 5 minutes)

Website enquiries, field-sales tracking (a tab for each employee) and the Leads export all go into one Google Sheet.

1. Sign in to Google with the RPS account (info@rockpapersscissors.in) and create a new Google Sheet named **RPS Data**.
2. In the sheet: **Extensions → Apps Script**. Delete what's there and paste everything from `Code.gs` (in this folder).
3. Open the portal as founder → **Field team** → **Google Sheets & alerts**. Copy the **secret code** shown there and paste it
   into the script in place of `PASTE_THE_CODE_FROM_THE_PORTAL_HERE`. Press **Save** (disk icon).
4. **Deploy → New deployment** → gear icon → **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   Press **Deploy**, allow access when Google asks (Advanced → Go to project → Allow), and copy the **Web app URL** (ends in `/exec`).
5. Back in the portal, paste the URL and press **Save & send a test row**. Within a minute a **Connection test** tab appears in the sheet.

Done. From now on:

| Tab | Filled when |
|---|---|
| Website enquiries | someone sends the "Talk to us" form on rockpapersscissors.in |
| Field activity | any field-sales employee logs in/out, punches in/out, or every 15 min on duty |
| `RPS014 · Name` | the same, one tab per employee |
| Leads | the founder presses **Send to Google Sheet** on the Leads screen (rewrites the tab with every lead) |
| Connection test | you press the test button |

The portal (Supabase) stays the main record; the sheet is a copy. If you ever change the script, use
**Deploy → Manage deployments → Edit → New version** so the URL stays the same.

## Field sales staff

1. HR → **Access** → tick **Field sales** for each person in the field.
2. They install the Android app (the APK from the portal's GitHub releases) and allow **Location** and **Notifications**.
   For reliable tracking: Settings → Apps → Rock Papers Scissors → Battery → **Unrestricted**.
3. At their first punch-in they see a consent screen. Tracking runs only from punch in to punch out.
   In a phone browser or on an iPhone it works only while the portal is open on screen.
4. Add a line on location tracking during working hours to their offer letter / employee policy (DPDP Act 2023).
