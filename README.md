# Crevasse Seam

Wind-driven alpine physics puzzle with a pure **HTML / CSS / vanilla JavaScript** frontend and a zero-dependency **Node.js** backend.

## Project Structure

```text
crevasse-seam/
├── frontend/
│   ├── index.html
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   ├── levels.js
│   │   ├── physics.js
│   │   ├── dailyChallenge.js
│   │   ├── dailyLeaderboard.js
│   │   ├── windChart.js
│   │   ├── audio.js
│   │   ├── renderer.js
│   │   ├── gallery.js
│   │   ├── ui.js
│   │   └── app.js
│   └── assets/
│       └── gallery/
├── backend/
│   ├── server/
│   │   ├── index.js
│   │   └── server.js
│   ├── routes/
│   │   └── apiRoutes.js
│   ├── controllers/
│   │   ├── dailyController.js
│   │   └── healthController.js
│   ├── models/
│   │   └── dailyScoreModel.js
│   └── database/
│       └── dailyStore.js
├── .gitignore
└── README.md
```

## Run Locally

1. Start the backend server (serves `frontend/` and `/api/*` endpoints):
   `node backend/server/index.js`
2. Open `http://localhost:3000` in your browser (or open `frontend/index.html` directly for offline play).
