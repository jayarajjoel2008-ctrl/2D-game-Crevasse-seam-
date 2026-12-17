# Crevasse Seam

Wind-driven alpine physics puzzle built with React, TypeScript, Tailwind CSS, HTML5 Canvas, Recharts, and Express.

## Project Structure

```text
crevasse-seam/
├── frontend/
│   ├── index.html
│   └── src/
│       ├── App.tsx
│       ├── main.tsx
│       ├── index.css
│       ├── components/
│       └── game/
├── backend/
│   ├── server/
│   ├── routes/
│   ├── controllers/
│   ├── models/
│   └── database/
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies:
   `npm install --legacy-peer-deps`
2. Set `GEMINI_API_KEY` in `.env.local` if using Gemini API features
3. Run the frontend dev server:
   `npm run dev`
4. Run the backend server (serves `/api/health` and `dist/` in production):
   `npm run dev:backend`
5. Build for production:
   `npm run build`
