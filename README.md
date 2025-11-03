# AI Email Sorting and Management App

A full-stack AI-powered email sorting web application that integrates with Gmail via Google OAuth 2.0. The app automatically categorizes and summarizes emails using **Ollama (local LLM - completely FREE!)**, and provides an intuitive interface for managing them.

## Features

✅ **Google OAuth Integration** - Secure sign-in with Gmail access  
✅ **Custom Categories** - Create and manage email categories with descriptions  
✅ **AI Categorization** - Automatically categorize emails using Ollama (local LLM - FREE!)  
✅ **AI Summarization** - Generate concise summaries of each email (no API costs!)  
✅ **Auto-Archive** - Processed emails are automatically archived in Gmail  
✅ **Bulk Actions** - Delete or archive multiple emails at once  
✅ **Smart Unsubscribe** - AI-powered unsubscribe link detection and execution  
✅ **Beautiful UI** - Modern, responsive design with Tailwind CSS  
✅ **Full Email View** - View complete email content when needed  

## Tech Stack

- **Frontend**: Next.js 16 (React + TypeScript), Tailwind CSS
- **Backend**: Next.js API Routes (Node.js + TypeScript)
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: NextAuth.js with Google OAuth 2.0
- **AI**: Ollama (Local LLM - Free, no API costs!)
- **Email**: Gmail API
- **Styling**: Tailwind CSS

## Prerequisites

Before you begin, ensure you have:

1. **Node.js 18+** and npm installed
2. **PostgreSQL database** (local or cloud-hosted)
3. **Google Cloud Platform** project with:
   - OAuth 2.0 credentials
   - Gmail API enabled
4. **Ollama** installed and running locally (completely FREE!)

## Setup Instructions

### 1. Clone and Install

```bash
cd email-management
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the root directory:

```env
# Database
DATABASE_URL="postgresql://username:password@localhost:5432/email_management?schema=public"

# Google OAuth (from Google Cloud Console)
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"

# Ollama (Local LLM - FREE!)
# Make sure Ollama is installed and running: https://ollama.ai
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="llama3"

# NextAuth (generate a random secret)
NEXTAUTH_SECRET="your-random-secret-here"
NEXTAUTH_URL="http://localhost:3000"
```

### 3. Set Up Google Cloud Platform

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable **Gmail API**
4. Go to **Credentials** → **Create Credentials** → **OAuth 2.0 Client ID**
5. Configure consent screen:
   - Application type: Web application
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
6. Copy the Client ID and Client Secret to your `.env` file

### 4. Set Up Ollama (Local LLM)

1. **Install Ollama**: Visit [https://ollama.ai](https://ollama.ai) and download for your OS
2. **Start Ollama**: Run `ollama serve` (or it may start automatically)
3. **Pull a model** (first time only):
   ```bash
   ollama pull llama3
   ```
   Or use other models: `mistral`, `phi3`, `llama3.2`, etc.
4. **Verify it's running**: Check `http://localhost:11434` is accessible

**Note:** You can change the model in your `.env` file with `OLLAMA_MODEL="model-name"`

### 5. Set Up Database

```bash
# Generate Prisma client
npx prisma generate

# Run migrations to create database tables
npx prisma migrate dev --name init

# (Optional) Open Prisma Studio to view your database
npx prisma studio
```

### 6. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Testing

The project includes comprehensive testing setup with Jest and React Testing Library.

### Run Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage
```

### Testing Documentation

- **[TESTING.md](TESTING.md)** - Complete testing guide with examples
- **[TESTING_CHECKLIST.md](TESTING_CHECKLIST.md)** - Manual testing checklist

For detailed information on writing and running tests, see the testing documentation.

## Usage Guide

### First-Time Setup

1. **Sign In**: Click "Continue with Google" to authenticate
2. **Grant Permissions**: Allow the app to access your Gmail
3. **Create Categories**: Add custom categories (e.g., "Work", "Personal", "Newsletters")
4. **Process Emails**: Click "Process New Emails" to fetch and categorize emails

### Managing Emails

- **View by Category**: Click on any category to see its emails
- **Read Full Email**: Click "View" to see complete email content
- **Bulk Actions**: Select multiple emails and archive or delete them
- **Unsubscribe**: Click "Unsubscribe" to automatically unsubscribe from newsletters

### Best Practices

1. Create **specific category descriptions** for better AI categorization
2. **Review categorizations** before archiving important emails
3. Use **bulk actions** to process newsletters efficiently
4. **Regular processing** keeps your inbox organized

## Project Structure

```
email-management/
├── app/
│   ├── api/
│   │   ├── auth/[...nextauth]/   # NextAuth.js auth routes
│   │   ├── categories/            # Category management API
│   │   └── emails/                # Email processing APIs
│   ├── category/[id]/             # Category detail page
│   ├── dashboard/                 # Main dashboard
│   ├── login/                     # Login page
│   └── layout.tsx                 # Root layout
├── components/
│   ├── CategoryDetailClient.tsx   # Category email list component
│   ├── DashboardClient.tsx        # Dashboard component
│   └── SessionProvider.tsx        # Auth session provider
├── lib/
│   ├── auth.ts                    # NextAuth configuration
│   ├── db.ts                      # Prisma client
│   ├── gmail.ts                   # Gmail API integration
│   └── openai.ts                  # OpenAI API integration
├── prisma/
│   └── schema.prisma              # Database schema
└── README.md
```

## API Endpoints

### Categories

- `POST /api/categories` - Create a new category
- `GET /api/categories` - Get all user categories

### Emails

- `POST /api/emails/process` - Process new emails from Gmail
- `POST /api/emails/bulk-archive` - Archive multiple emails
- `POST /api/emails/bulk-delete` - Delete multiple emails
- `POST /api/emails/unsubscribe` - Unsubscribe from an email

## Deployment

### Using Render

1. Push your code to GitHub
2. Create a new **Web Service** on Render
3. Connect your GitHub repository
4. Set environment variables in Render dashboard
5. Deploy!

### Using Fly.io

```bash
# Install flyctl
# Then configure:
fly launch
fly secrets set DATABASE_URL="your-database-url"
fly secrets set GOOGLE_CLIENT_ID="your-client-id"
fly secrets set GOOGLE_CLIENT_SECRET="your-client-secret"
fly secrets set OPENAI_API_KEY="your-openai-key"
fly secrets set NEXTAUTH_SECRET="your-random-secret"
fly secrets set NEXTAUTH_URL="https://your-app.fly.dev"
fly deploy
```

### Important Notes

- Update **OAuth redirect URIs** in Google Cloud Console to match production URL
- Use a **production PostgreSQL database** (e.g., Render, Supabase)
- Keep **API keys secure** (never commit to version control)
- Set **NEXTAUTH_URL** to your actual production domain

## Troubleshooting

### "Gmail not connected"

- Re-sign in with Google
- Ensure Gmail API is enabled in Google Cloud Console
- Check that OAuth scopes include Gmail permissions

### "Failed to process emails"

- Verify OpenAI API key is correct
- Check that you have OpenAI credits
- Ensure Gmail access token is valid

### Database errors

- Run `npx prisma migrate deploy` in production
- Check DATABASE_URL is correct
- Ensure PostgreSQL is accessible from your deployment

## Security Considerations

- **OAuth tokens** are stored encrypted in the database
- **API keys** are never exposed to the client
- **Sessions** are managed securely by NextAuth.js
- All API endpoints require **authentication**
- **HTTPS** is required in production

## Future Enhancements

- [ ] Email search functionality
- [ ] Custom AI prompt templates
- [ ] Email forwarding to categories
- [ ] Analytics dashboard
- [ ] Multi-language support
- [ ] Mobile app
- [ ] Webhook support for real-time processing
- [ ] Advanced filtering rules
- [ ] Email thread management

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## License

MIT License - feel free to use this project for learning or commercial purposes.

## Support

For issues or questions:
- Check existing GitHub Issues
- Create a new issue with detailed information
- Include error messages and logs

## Acknowledgments

- Built with [Next.js](https://nextjs.org/)
- Powered by [OpenAI](https://openai.com/)
- Styled with [Tailwind CSS](https://tailwindcss.com/)
- Uses [NextAuth.js](https://next-auth.js.org/) for authentication

---

**Made with ❤️ for efficient email management**
