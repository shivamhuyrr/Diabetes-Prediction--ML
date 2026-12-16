# 🩺 Sharna Healthcare — Diabetes Risk Prediction & Health Assistant

A full-stack Machine Learning web application that predicts diabetes risk using an **XGBoost** scikit-learn pipeline, provides clinical factor-by-factor explainability, interactive dataset analytics, assessment history, and a context-aware **Sharna Healthcare AI Chatbot**.

- **Frontend:** Static HTML/Tailwind CSS/JavaScript + Chart.js (ready for **Vercel**)
- **Backend:** Flask REST API + Gunicorn (ready for **Render**)

---

## ✨ Features

- **ML Risk Prediction (`/predict`)**: Uses the trained `diabetes_pipeline.joblib` (`SimpleImputer` → `StandardScaler` → `XGBoostClassifier`) with input validation, probability gauge, and risk tier (`Low`, `Moderate`, `High`, `Very High`).
- **Clinical Explainability**: Feature-by-feature status breakdown (`Normal`, `Borderline`, `Elevated`, `High`), XGBoost feature weights chart, and personalized next-step recommendations.
- **Sharna Healthcare AI Chatbot (`/chat`)**: Context-aware floating assistant that links to your latest prediction and inputs. Works out-of-the-box with a built-in clinical knowledge engine, and optionally upgrades to **Google Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`) when configured on Render.
- **Dataset & Model Insights (`/dataset-stats`)**: Interactive charts comparing Diabetic vs. Non-Diabetic averages across the Pima Indians Diabetes Dataset (768 records).
- **Productivity Tools**: 1-click Sample Profiles (`Low Risk`, `Borderline`, `High Risk`), inline BMI Calculator, local browser Assessment History, Print/Save PDF report, and live Backend API status/config modal.

---

## 📂 Project Structure

```text
diabetes-prediction-project/
├── backend/
│   ├── app.py                     # Flask API (/health, /predict, /dataset-stats, /chat)
│   ├── chatbot.py                 # Context-aware AI chatbot (Gemini/OpenAI + built-in fallback)
│   ├── diabetes_pipeline.joblib   # Trained scikit-learn + XGBoost pipeline
│   ├── diabetes.csv               # Pima Indians Diabetes Dataset
│   ├── requirements.txt           # Production Python dependencies
│   ├── runtime.txt                # Python version for Render
│   └── Procfile                   # Gunicorn start command
├── frontend/
│   ├── index.html                 # Main responsive UI + Chatbot widget
│   ├── styles.css                 # Custom & print styles
│   ├── config.js                  # Local vs. Production Render API URL config
│   ├── script.js                  # Prediction, charts, history & chat logic
│   └── vercel.json                # Security headers for Vercel
├── assests/                       # Project screenshots
├── diabetes_prediction.ipynb      # Model training & exploration notebook
├── render.yaml                    # Render Blueprint for backend deployment
├── vercel.json                    # Root Vercel config pointing to frontend/
└── README.md
```

---

## 💻 Running Locally

1. **Start the Flask Backend**
   ```powershell
   .\venv\Scripts\activate
   cd backend
   python app.py
   ```
   The API runs on `http://127.0.0.1:5000`.

2. **Start the Frontend**
   Serve `frontend/` with any static server (e.g., VS Code Live Server or Python):
   ```powershell
   cd frontend
   python -m http.server 5500
   ```
   Open `http://127.0.0.1:5500` in your browser.

---

## 🚀 Deployment Guide (Render + Vercel)

### 1. Deploy Backend on Render
1. Push this repository to **GitHub**.
2. Go to [Render Dashboard](https://dashboard.render.com/) → **New +** → **Blueprint** (or **Web Service**).
3. If using **Blueprint**, select your repo — `render.yaml` automatically configures `rootDir: backend`, `pip install -r requirements.txt`, and `gunicorn app:app`.
4. *(Optional)* In Render **Environment Variables**, add `GEMINI_API_KEY` or `OPENAI_API_KEY` to enable LLM responses in the chatbot (otherwise the built-in clinical assistant is used automatically).
5. Copy your live Render URL, e.g. `https://diabetes-prediction-api.onrender.com`.

### 2. Deploy Frontend on Vercel
1. Update `PRODUCTION_API_URL` in `frontend/config.js` with your Render URL and push to GitHub (or configure it live using the gear ⚙️ icon in the app's navbar).
2. Go to [Vercel Dashboard](https://vercel.com/new) → **Import** your GitHub repository.
3. Set **Root Directory** to `frontend` (or leave at root, as root `vercel.json` points to `frontend`) and click **Deploy**.
4. *(Optional)* In Render, set `ALLOWED_ORIGINS` to your Vercel URL (e.g. `https://your-app.vercel.app`) for strict CORS.
