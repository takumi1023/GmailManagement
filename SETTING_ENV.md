# 📋 Manual Execution Guide

Step-by-step instructions to manually run and test your AI Email Manager project.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Environment Setup](#environment-setup)
3. [Database Setup](#database-setup)
4. [Running the Application](#running-the-application)
5. [Manual Testing Steps](#manual-testing-steps)
6. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software

✅ **Node.js 18+** installed  
✅ **npm** or **yarn** package manager  
✅ **PostgreSQL** database  
✅ **Git** (optional, for version control)  

### Required Accounts

✅ **Google Cloud Platform** account  
✅ **OpenAI** account with API access  
✅ **Gmail** account for testing  

---

## Environment Setup

### Step 1: Navigate to Project Directory

```bash
cd <Your project path>
```

**Verify you're in the right directory:**
- You should see: `package.json`, `app/`, `prisma/`, etc.

### Step 2: Install Dependencies

```bash
npm install
```

**Expected output:**
- Progress bar showing package installation
- May take 1-3 minutes depending on internet speed
- Should complete without errors

**If installation fails:**
```bash
# Clean install
rm -rf node_modules package-lock.json
npm install
```

### Step 3: Get Required Credentials

#### A. PostgreSQL Database URL

**Option 2: Cloud Database (Recommended)**
1. Go to [Supabase](https://supabase.com) or [Neon](https://neon.tech)
2. Create free account and project
3. Copy connection string from dashboard
4. Paste into `.env` as `DATABASE_URL`

#### B. Google OAuth Credentials

1. **Go to** [Google Cloud Console](https://console.cloud.google.com)
2. **Create** new project (or select existing)
3. **Enable Gmail API:**
   - Left menu → "APIs & Services" → "Library"
   - Search "Gmail API" → Click → "Enable"
4. **Create OAuth Credentials:**
   - Left menu → "APIs & Services" → "Credentials"
   - Click "Create Credentials" → "OAuth client ID"
   - Choose "Web application"
   - **Name:** AI Email Manager
   - **Authorized redirect URIs:** `http://localhost:3000/api/auth/callback/google`
   - Click "Create"
5. **Copy credentials:**
   - Copy "Client ID" → `GOOGLE_CLIENT_ID` in `.env`
   - Copy "Client Secret" → `GOOGLE_CLIENT_SECRET` in `.env`

#### C. OpenAI API Key

1. **Go to** [OpenAI Platform](https://platform.openai.com)
2. **Sign up** or log in
3. **Navigate to:** Settings → API Keys
4. **Click:** "Create new secret key"
5. **Copy the key** (starts with `sk-`)
6. **Paste** into `.env` as `OPENAI_API_KEY`

#### D. Generate NextAuth Secret

**On Windows PowerShell:**
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

**On Mac/Linux:**
```bash
openssl rand -base64 32
```

**Copy the output** to `.env` as `NEXTAUTH_SECRET`

---

## Database Setup

### Step 1: Generate Prisma Client

```bash
npm run db:generate
```

**Expected output:**
```
✔ Generated Prisma Client to node_modules/@prisma/client
```

### Step 2: Push Database Schema

```bash
npm run db:push
```

**Expected output:**
```
✔ Prisma schema loaded from prisma/schema.prisma
✔ The following migration has been applied:
  <timestamp>_init

✔ Database schema is now in sync with your Prisma schema.
```

### Step 3: Verify Database (Optional)

Open Prisma Studio to view your database:

```bash
npm run db:studio
```

**Browser opens** at `http://localhost:5555`
- You can view tables: User, Category, Email, etc.
- Close this when done (Ctrl+C in terminal)

---

## Running the Application

### Step 1: Start Development Server

```bash
npm run dev
```

**Expected output:**
```
> email-management@0.1.0 dev
> next dev

▲ Next.js 16.0.1
- Local:        http://localhost:3000
- Ready in 5.3s
```

### Step 2: Open in Browser

Navigate to: **http://localhost:3000**

**Expected behavior:**
- Automatically redirects to `/login` page
- Google sign-in button is visible
- No errors in console

### Step 3: Verify Terminal

Keep the terminal window open - it shows:
- Compiled successfully messages
- Any errors or warnings
- API request logs





#Pub/Sub setting

## 🎯 Step-by-Step Setup

### Step 1: Enable Pub/Sub API

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Make sure you're in the **same project** where you created OAuth credentials
3. Navigate to **APIs & Services** → **Library**
4. Search for: **"Cloud Pub/Sub API"**
5. Click on it, then click **ENABLE**
6. Wait for it to enable (usually instant)

**✅ Done!** Pub/Sub API is now enabled.

---

### Step 2: Create Pub/Sub Topic

1. In Google Cloud Console, go to **Pub/Sub** → **Topics**
   - If you don't see "Pub/Sub", search for it in the search bar
2. Click **CREATE TOPIC**
3. **Topic ID**: `gmail-notifications` (or any name you like)
4. **Delivery type**: Leave default (doesn't matter for our use case)
5. Click **CREATE**

**✅ Done!** Topic created. Note down the topic name.

---

### Step 3: Get Your Project ID and Format Topic Name

1. In Google Cloud Console, go to **IAM & Admin** → **Settings**
2. Find your **Project ID** (not Project Number!)
   - It looks like: `gmailmanagement-477018` or `your-project-name`
3. Format your topic name:
   ```
   projects/YOUR_PROJECT_ID/topics/gmail-notifications
   ```
**✅ Note this down!** You'll need it for `.env` file.

---

### Step 4: Grant Gmail API Permission

Gmail needs permission to publish notifications to your topic:

1. Go to **IAM & Admin** → **IAM**
2. Click **GRANT ACCESS** (or **ADD** button)
3. **New principals**: Enter exactly:
   ```
   gmail-api-push@system.gserviceaccount.com
   ```
4. **Role**: Search for and select: **Pub/Sub Publisher**
5. Click **SAVE**

**✅ Done!** Gmail can now send notifications to your topic.

---

### Step 5: Create Push Subscription

⚠️ **IMPORTANT**: Pub/Sub **cannot** send to `localhost` or `127.0.0.1`. You need a **publicly accessible URL**.

**Choose one option:**

#### Option A: Use ngrok (Recommended for Local Development)

1. **Install ngrok** (if not already installed):
   - Download from: https://ngrok.com/download
   - Or install via: `npm install -g ngrok`
   - Or use: `choco install ngrok` (Windows) / `brew install ngrok` (Mac)

2. **Start your Next.js app** (in one terminal):
   ```bash
   npm run dev
   ```

3. **Start ngrok** (in another terminal):
   ```bash
   ngrok http 3000
   ```

4. **Copy the HTTPS URL** ngrok gives you:
   - It will look like: `https://abc123def456.ngrok-free.app`
   - **Important**: Use the **HTTPS** URL (not HTTP)
   - Your endpoint URL will be: `https:/[endpoint URL]/api/gmail/webhook`

5. **Create the subscription**:
   - Go to **Pub/Sub** → **Subscriptions**
   - Click **CREATE SUBSCRIPTION**
   - **Subscription ID**: `gmail-webhook-subscription`
   - **Topic**: Select `gmail-notifications`
   - **Delivery type**: Select **Push**
   - **Endpoint URL**: Paste your ngrok HTTPS URL + `/api/gmail/webhook`
     - Example: `https://abc123def456.ngrok-free.app/api/gmail/webhook`
   - **Authentication**: Leave default
   - Click **CREATE**

6. **⚠️ Keep ngrok running** while testing! If you stop ngrok, the URL changes.

**✅ Done!** Subscription created with ngrok URL.

#### Option B: Deploy to Production (For Permanent Setup)

If you've deployed your app to a hosting service (Vercel, Railway, etc.):

1. Use your production URL:
   ```
   https://your-app.vercel.app/api/gmail/webhook
   ```
   or
   ```
   https://your-domain.com/api/gmail/webhook
   ```

2. Create subscription with your production URL.

#### Option C: Skip Pub/Sub for Now (Use Polling)

If you want to test without Pub/Sub setup:

1. **Skip Step 5** (don't create subscription)
2. **Skip Step 6** (don't add `GMAIL_PUBSUB_TOPIC` to `.env`)
3. Your app will automatically use polling (every 30 seconds) as fallback
4. You can set up Pub/Sub later when ready

**✅ Done!** You can proceed without Pub/Sub (will use polling instead).

---

### Step 6: Update Your `.env` File

Add these lines to your `.env` file:

```env
# Gmail Watch with Pub/Sub (for instant push notifications)
# Format: projects/[PROJECT_ID]/topics/[TOPIC_NAME]
GMAIL_PUBSUB_TOPIC="topic name"

# Optional: Webhook verification token (for security)
# Generate a random string, e.g., using: openssl rand -base64 32
GMAIL_WEBHOOK_VERIFICATION_TOKEN="your-random-secret-token-here"
```

**✅ Done!** Environment variables configured.

---

### Step 7: Restart Your Application

1. Stop your Next.js server (Ctrl+C)
2. Start it again:
   ```bash
   npm run dev
   ```
3. Open your app in the browser
4. Sign in again (or refresh if already signed in)

**✅ Done!** Watch will be automatically registered when you sign in.