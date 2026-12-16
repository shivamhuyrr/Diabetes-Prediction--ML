import os
import re
from typing import Any, Dict, List, Optional
import requests


SYSTEM_PROMPT = """You are Sharna Healthcare AI, a helpful, empathetic, and evidence-based diabetes & metabolic health assistant embedded inside the Sharna Healthcare Diabetes Risk Prediction web app.
Your role:
1. Explain the user's diabetes prediction results, risk tier, and individual health metrics (Glucose, BMI, Blood Pressure, Insulin, Age, Pregnancies, Skin Thickness, Diabetes Pedigree Function) in clear, plain language.
2. Provide general, evidence-based educational information on diabetes prevention, nutrition, physical activity, screening tests (Fasting Glucose, OGTT, HbA1c), and risk factors.
3. Keep responses concise, structured (bullet points where helpful), and supportive.
4. Always remind users that this AI tool is for educational and screening purposes only and is not a medical diagnosis; encourage consulting a qualified healthcare professional for medical decisions.
Never invent lab values the user didn't provide."""


def _build_context_summary(
    patient_data: Optional[Dict[str, Any]],
    last_prediction: Optional[Dict[str, Any]],
) -> str:
    """Build a concise text summary of the user's latest inputs and prediction."""
    if not patient_data and not last_prediction:
        return "No patient assessment has been submitted in this session yet."

    parts: List[str] = []
    if patient_data:
        metrics = ", ".join(f"{k}: {v}" for k, v in patient_data.items())
        parts.append(f"Patient inputs -> {metrics}")
    if last_prediction:
        label = last_prediction.get("prediction_label", "Unknown")
        tier = last_prediction.get("risk_tier", "Unknown")
        prob = last_prediction.get("confidence_scores", {}).get("Diabetic")
        prob_str = f"{prob * 100:.1f}%" if isinstance(prob, (int, float)) else "N/A"
        parts.append(f"Latest ML prediction -> Outcome: {label}, Diabetic Probability: {prob_str}, Risk Tier: {tier}")
        flagged = [
            f"{item['feature']} ({item['value']} - {item['status']})"
            for item in last_prediction.get("feature_analysis", [])
            if item.get("status") in ("Elevated", "High", "Borderline")
        ]
        if flagged:
            parts.append("Flagged factors -> " + ", ".join(flagged))
    return "\n".join(parts)


def _call_gemini(
    message: str,
    history: List[Dict[str, str]],
    context_summary: str,
    api_key: str,
) -> Optional[str]:
    """Optionally call Google Gemini API if GEMINI_API_KEY is configured."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    contents = []
    for turn in history[-6:]:
        role = "user" if turn.get("role") == "user" else "model"
        text = str(turn.get("content", "")).strip()
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})

    user_prompt = f"[Session Context]\n{context_summary}\n\n[User Question]\n{message}"
    contents.append({"role": "user", "parts": [{"text": user_prompt}]})

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 500},
    }
    resp = requests.post(url, json=payload, timeout=15)
    resp.raise_for_status()
    data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        return None
    parts = candidates[0].get("content", {}).get("parts") or []
    return "".join(p.get("text", "") for p in parts).strip() or None


def _call_openai(
    message: str,
    history: List[Dict[str, str]],
    context_summary: str,
    api_key: str,
) -> Optional[str]:
    """Optionally call OpenAI Chat Completions API if OPENAI_API_KEY is configured."""
    url = "https://api.openai.com/v1/chat/completions"
    messages = [{"role": "system", "content": f"{SYSTEM_PROMPT}\n\n[Session Context]\n{context_summary}"}]
    for turn in history[-6:]:
        role = "user" if turn.get("role") == "user" else "assistant"
        text = str(turn.get("content", "")).strip()
        if text:
            messages.append({"role": role, "content": text})
    messages.append({"role": "user", "content": message})

    resp = requests.post(
        url,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={"model": "gpt-4o-mini", "messages": messages, "temperature": 0.4, "max_tokens": 500},
        timeout=15,
    )
    resp.raise_for_status()
    data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        return None
    return (choices[0].get("message", {}).get("content") or "").strip() or None


def _rule_based_reply(
    message: str,
    patient_data: Optional[Dict[str, Any]],
    last_prediction: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Intelligent, context-aware fallback knowledge engine for diabetes Q&A."""
    q = message.lower().strip()
    suggestions = [
        "Explain my latest result",
        "How can I lower blood glucose?",
        "What is a healthy BMI & BP?",
        "How does this AI model work?",
    ]

    # 1. Greetings
    if re.fullmatch(r"(hi|hello|hey|good morning|good evening|good afternoon|greetings)[!. ]*", q):
        intro = (
            "Hello! I'm **Sharna Healthcare AI**, your diabetes & metabolic health assistant.\n\n"
            "I can help you:\n"
            "- Interpret your prediction score and individual health metrics\n"
            "- Explain normal vs. elevated ranges for Glucose, BMI, and Blood Pressure\n"
            "- Share evidence-based diet, exercise, and prevention tips\n\n"
            "Run a prediction on the form or ask me anything!"
        )
        return {"reply": intro, "suggestions": suggestions, "provider": "built-in"}

    # 2. Explain latest prediction / result / why is my risk...
    if any(k in q for k in ["explain", "my result", "my risk", "my score", "prediction", "why is my", "what does my"]):
        if not last_prediction:
            return {
                "reply": (
                    "You haven't run a prediction yet in this session. Fill out the **Health Assessment Form** "
                    "(or click one of the **Sample Profiles** like *Borderline* or *High Risk*) and click **Analyze Risk**. "
                    "Once you do, I can break down your exact score and risk factors!"
                ),
                "suggestions": ["What do the 8 input fields mean?", "What is a normal glucose level?"],
                "provider": "built-in",
            }

        label = last_prediction.get("prediction_label", "Unknown")
        tier = last_prediction.get("risk_tier", "Unknown")
        prob = last_prediction.get("confidence_scores", {}).get("Diabetic", 0) * 100
        flagged = [
            f"- **{item['feature']}** (`{item['value']}`): {item['status']} — {item['note']}"
            for item in last_prediction.get("feature_analysis", [])
            if item.get("status") != "Normal"
        ]
        recs = last_prediction.get("recommendations", [])[:3]

        reply_lines = [
            f"### Your Assessment Summary",
            f"- **Predicted Outcome:** {label} (**{prob:.1f}%** estimated probability)",
            f"- **Risk Tier:** {tier}",
            "",
        ]
        if flagged:
            reply_lines.append("**Key Factors Outside Optimal Range:**")
            reply_lines.extend(flagged)
            reply_lines.append("")
        else:
            reply_lines.append("All 8 measured inputs fall within standard reference ranges.")
            reply_lines.append("")

        if recs:
            reply_lines.append("**Top Recommended Next Steps:**")
            for r in recs:
                reply_lines.append(f"- {r}")

        reply_lines.append(
            "\n*Note: This is an ML-based screening estimate, not a clinical diagnosis. Please discuss results with a doctor.*"
        )
        return {
            "reply": "\n".join(reply_lines),
            "suggestions": ["How can I improve my glucose?", "What tests should I ask my doctor for?"],
            "provider": "built-in",
        }

    # 3. Glucose / blood sugar
    if any(k in q for k in ["glucose", "blood sugar", "sugar level", "a1c", "hba1c", "ogtt", "fasting"]):
        user_glucose = patient_data.get("Glucose") if patient_data else None
        personal = (
            f"\n\nYour entered **Glucose** is **{user_glucose} mg/dL**."
            if user_glucose is not None
            else ""
        )
        return {
            "reply": (
                "**Blood Glucose Reference Ranges:**\n"
                "- **Fasting Plasma Glucose:** Normal `< 100 mg/dL` | Prediabetes `100–125 mg/dL` | Diabetes `>= 126 mg/dL`\n"
                "- **2-Hour OGTT (used in this dataset):** Normal `< 140 mg/dL` | Prediabetes `140–199 mg/dL` | Diabetes `>= 200 mg/dL`\n"
                "- **HbA1c (3-month average):** Normal `< 5.7%` | Prediabetes `5.7%–6.4%` | Diabetes `>= 6.5%`"
                f"{personal}\n\n"
                "**Ways to support healthy glucose:** prioritize high-fiber whole foods, pair carbs with protein/healthy fats, "
                "take a 10–15 minute walk after meals, and stay hydrated."
            ),
            "suggestions": ["Give me a diabetes-friendly meal plan", "How much exercise helps?"],
            "provider": "built-in",
        }

    # 4. BMI / weight
    if any(k in q for k in ["bmi", "weight", "overweight", "obese", "obesity"]):
        user_bmi = patient_data.get("BMI") if patient_data else None
        personal = f"\n\nYour entered **BMI** is **{user_bmi} kg/m²**." if user_bmi is not None else ""
        return {
            "reply": (
                "**Body Mass Index (BMI) Categories:**\n"
                "- **Underweight:** `< 18.5`\n"
                "- **Healthy Weight:** `18.5 – 24.9`\n"
                "- **Overweight:** `25.0 – 29.9`\n"
                "- **Obesity:** `>= 30.0`"
                f"{personal}\n\n"
                "Research (including the Diabetes Prevention Program) shows that even a **5%–7% reduction in body weight** "
                "combined with regular activity can reduce Type 2 diabetes risk by over **50%** in high-risk individuals."
            ),
            "suggestions": ["How can I lower blood glucose?", "Explain my latest result"],
            "provider": "built-in",
        }

    # 5. Blood pressure
    if any(k in q for k in ["blood pressure", "bp", "hypertension", "diastolic", "systolic"]):
        user_bp = patient_data.get("BloodPressure") if patient_data else None
        personal = f"\n\nYour entered **Diastolic BP** is **{user_bp} mm Hg**." if user_bp is not None else ""
        return {
            "reply": (
                "**Blood Pressure & Diabetes Connection:**\n"
                "This dataset records **diastolic blood pressure** (the bottom number):\n"
                "- **Normal:** `< 80 mm Hg`\n"
                "- **Elevated / Stage 1:** `80–89 mm Hg`\n"
                "- **High (Stage 2):** `>= 90 mm Hg`"
                f"{personal}\n\n"
                "Elevated blood pressure often co-occurs with insulin resistance. Reducing sodium intake, increasing potassium-rich "
                "vegetables, managing stress, and regular cardio exercise help both BP and insulin sensitivity."
            ),
            "suggestions": ["Give me a diabetes-friendly meal plan", "Explain my latest result"],
            "provider": "built-in",
        }

    # 6. Diet / nutrition / food
    if any(k in q for k in ["diet", "food", "eat", "meal", "nutrition", "carb", "sugar", "lower"]):
        return {
            "reply": (
                "**Evidence-Based Nutrition for Blood Sugar Control:**\n"
                "- **Plate Method:** Fill **1/2** your plate with non-starchy vegetables (broccoli, spinach, peppers), "
                "**1/4** with lean protein (fish, chicken, tofu, legumes), and **1/4** with high-fiber complex carbs (quinoa, oats, brown rice).\n"
                "- **Swap Refined Carbs:** Replace sugary drinks, white bread, and pastries with water/unsweetened tea and whole grains.\n"
                "- **Healthy Fats & Fiber:** Nuts, seeds, avocado, and olive oil slow glucose absorption and prevent spikes.\n"
                "- **Meal Timing:** Consistent meal spacing helps stabilize insulin demand."
            ),
            "suggestions": ["How much exercise helps?", "What is a normal glucose level?"],
            "provider": "built-in",
        }

    # 7. Exercise / lifestyle
    if any(k in q for k in ["exercise", "workout", "walk", "activity", "prevent", "prevention", "lifestyle"]):
        return {
            "reply": (
                "**Physical Activity & Prevention Guidelines:**\n"
                "- **Aerobic Activity:** Aim for **150 minutes/week** of moderate activity (e.g., brisk walking, cycling, swimming).\n"
                "- **Resistance Training:** **2–3 sessions/week** of strength training builds muscle, which absorbs glucose even at rest.\n"
                "- **Post-Meal Walks:** A **10–15 minute walk** right after eating significantly blunts post-meal blood sugar spikes.\n"
                "- **Sleep & Stress:** Aim for 7–9 hours of sleep; poor sleep and chronic stress raise cortisol and blood glucose."
            ),
            "suggestions": ["Give me a diabetes-friendly meal plan", "Explain my latest result"],
            "provider": "built-in",
        }

    # 8. Symptoms / types / tests / doctor
    if any(k in q for k in ["symptom", "sign", "type 1", "type 2", "gestational", "prediabetes", "doctor", "test"]):
        return {
            "reply": (
                "**Common Diabetes Signs & Clinical Screening:**\n"
                "- **Warning Signs:** Frequent urination, excessive thirst, unexplained fatigue, blurred vision, slow-healing cuts, or tingling in hands/feet.\n"
                "- **Standard Lab Tests to Request:**\n"
                "  1. **HbA1c** (average blood sugar over ~3 months)\n"
                "  2. **Fasting Plasma Glucose (FPG)**\n"
                "  3. **Oral Glucose Tolerance Test (OGTT)**\n\n"
                "If your screening risk is Moderate or High, schedule a routine checkup with a primary care physician for confirmatory lab work."
            ),
            "suggestions": ["Explain my latest result", "What is a normal glucose level?"],
            "provider": "built-in",
        }

    # 9. Model / dataset / DPF / features
    if any(k in q for k in ["model", "xgboost", "dataset", "pima", "accuracy", "dpf", "pedigree", "skin", "insulin", "how does"]):
        return {
            "reply": (
                "**How This AI Model Works:**\n"
                "- **Algorithm:** A scikit-learn `Pipeline` combining median imputation (`SimpleImputer`), feature scaling (`StandardScaler`), and an **XGBoost Classifier**.\n"
                "- **Dataset:** Trained on the **Pima Indians Diabetes Dataset** (768 patient records, 8 clinical features).\n"
                "- **Key Features:**\n"
                "  - **Glucose** & **BMI** are typically the strongest predictors.\n"
                "  - **Diabetes Pedigree Function (DPF)** scores genetic/family history risk (usually `0.08–2.42`).\n"
                "  - **Skin Thickness** (triceps skinfold, mm) & **Insulin** (2-hr serum insulin, mu U/ml) reflect body composition and insulin response.\n"
                "- **Limitation:** The original dataset includes adult females of Pima heritage; always use results alongside clinical judgment."
            ),
            "suggestions": ["Explain my latest result", "What is a normal glucose level?"],
            "provider": "built-in",
        }

    # 10. Default helpful response
    return {
        "reply": (
            "I can help with **interpreting your diabetes risk prediction**, **understanding glucose/BMI/blood pressure ranges**, "
            "**nutrition & exercise tips**, or **explaining how the XGBoost model works**.\n\n"
            "Try asking one of the suggested questions below, or ask about any specific metric!"
        ),
        "suggestions": suggestions,
        "provider": "built-in",
    }


def generate_chat_response(
    message: str,
    history: Optional[List[Dict[str, str]]] = None,
    patient_data: Optional[Dict[str, Any]] = None,
    last_prediction: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Generate a chatbot response using an LLM if configured, otherwise the built-in engine."""
    history = history or []
    context_summary = _build_context_summary(patient_data, last_prediction)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        try:
            text = _call_gemini(message, history, context_summary, gemini_key)
            if text:
                return {
                    "reply": text,
                    "suggestions": [
                        "Explain my latest result",
                        "What lifestyle changes help most?",
                        "What lab tests should I ask for?",
                    ],
                    "provider": "gemini",
                }
        except Exception:
            pass

    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if openai_key:
        try:
            text = _call_openai(message, history, context_summary, openai_key)
            if text:
                return {
                    "reply": text,
                    "suggestions": [
                        "Explain my latest result",
                        "What lifestyle changes help most?",
                        "What lab tests should I ask for?",
                    ],
                    "provider": "openai",
                }
        except Exception:
            pass

    return _rule_based_reply(message, patient_data, last_prediction)
