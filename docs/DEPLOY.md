# Put Tharai Fleet online (free, for testing)

| Part | Free host | Address |
|---|---|---|
| Screens (React) | **Netlify** | `https://tharaifleet.netlify.app` |
| API (NestJS) | **Render** | `https://tharaifleet-api.onrender.com` (you never open this directly) |
| Database (PostgreSQL) | **Neon** | private connection string |

Netlify forwards every `/api/...` call to Render (see `netlify.toml`). Users only ever see the Netlify address.

You need four free accounts: **GitHub**, **Neon**, **Render** and **Netlify**. The easiest way is to sign up for the other three with your GitHub account.

---

## Step 1: Put the code on GitHub
1. On github.com, create a **private** repository named `tharai-fleet`. Leave it empty: no README and no .gitignore.
2. In PowerShell, go to `G:\TharaiFleet` and run these commands (change `YOUR-USER` to your GitHub username):
   ```powershell
   git remote add origin https://github.com/YOUR-USER/tharai-fleet.git
   git push -u origin main
   ```
   The first time you push, GitHub opens a browser window for you to sign in.

## Step 2: Create the database on Neon
1. Go to neon.tech and click **New Project**. Use the name `tharai-fleet`, pick the region **AWS Asia Pacific (Singapore)**, and choose Postgres 17.
2. On the project dashboard, click **Connect** and **turn off "Connection pooling"**.
3. Copy the connection string. It looks like `postgresql://...neon.tech/neondb?sslmode=require`.
   Keep it private: anyone who has it can read and change your data.

## Step 3: Start the API on Render
1. Go to render.com and choose **New → Blueprint**, then select the `tharai-fleet` repository.
2. Render reads `render.yaml` and shows the `tharaifleet-api` service. When it asks for **DATABASE_URL**, paste the Neon connection string.
3. Click **Apply**. The first build takes about 5–8 minutes. On first start, the API creates every table and loads the sample data (20 buses, 3 sites, logins).
4. When the service shows **Live**, open `https://tharaifleet-api.onrender.com/api/v1/health`. You should see `{"ok":true,"app":"Tharai Fleet",...}`.
   - **If Render gave the service a different address** (for example `tharaifleet-api-x1y2.onrender.com`), you need to change two things:
     - In `netlify.toml`, change the host on the `/api/*` line to that address, then commit and push.
     - Do Step 4 below.

## Step 4: Put the screens on Netlify
1. Go to netlify.com and choose **Add new site → Import an existing project → GitHub**, then select `tharai-fleet`.
2. Netlify reads `netlify.toml`. Leave the build settings as they are and click **Deploy**.
3. Go to **Site configuration → Change site name** and enter `tharaifleet`. The site address becomes `https://tharaifleet.netlify.app`.
   - If that name is taken, pick another one. Then, on Render, go to **Environment** and set **CORS_ORIGIN** to your new Netlify address.

## Step 5: Log in
Open `https://tharaifleet.netlify.app` and log in with `admin@tharai.in` / `Tharai@123`.
**Change this password first** (Settings → Users), because the site is public.

---

## Updating later
Make changes, then run `git commit` and `git push`. Netlify and Render both rebuild automatically. New database migrations apply on their own when the API starts.

## Limits of the free plan
- **The API sleeps after 15 minutes without use.** The next visit takes about 50 seconds to wake it up, and the first login may show an error. Wait a moment and try again.
- **The daily 7 AM alerts only run if the API is awake at that time.** "Run alerts now" on the Alert Settings page always works.
- **Uploaded photos and documents are deleted whenever Render restarts or redeploys.** Free servers have no permanent disk. For real use, file storage needs to move to Cloudflare R2 or S3 (an adapter has to be added).
- The Neon free plan includes 0.5 GB of storage, which is plenty for testing.
- SMS, WhatsApp and Email stay as stubs that only write to the Render log.

## Using your own domain later (e.g. tharaifleet.com or tharaifleet.in)
1. Buy the domain from any registrar. It costs about ₹800–1,200 a year.
2. In Netlify, go to **Domain management → Add a domain** and follow the DNS steps. Netlify adds free HTTPS for you.
3. On Render, update **CORS_ORIGIN** to the new address.
