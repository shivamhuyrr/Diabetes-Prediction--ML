import math
import os
from typing import Any, Dict, List, Tuple
from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import numpy as np
import pandas as pd
import requests

from chatbot import generate_chat_response

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PIPELINE_PATH = os.path.join(BASE_DIR, "diabetes_pipeline.joblib")
DATASET_PATH = os.path.join(BASE_DIR, "diabetes.csv")

FEATURE_ORDER = [
    "Pregnancies",
    "Glucose",
    "BloodPressure",
    "SkinThickness",
    "Insulin",
    "BMI",
    "DiabetesPedigreeFunction",
    "Age",
]

FEATURE_BOUNDS: Dict[str, Tuple[float, float]] = {
    "Pregnancies": (0, 20),
    "Glucose": (0, 400),
    "BloodPressure": (0, 220),
    "SkinThickness": (0, 120),
    "Insulin": (0, 1000),
    "BMI": (0, 80),
    "DiabetesPedigreeFunction": (0, 5),
    "Age": (1, 120),
}

loaded_pipeline = joblib.load(PIPELINE_PATH)


def _compute_dataset_stats() -> Dict[str, Any]:
    """Compute summary statistics from diabetes.csv for the analytics dashboard."""
    if not os.path.exists(DATASET_PATH):
        return {}
    df = pd.read_csv(DATASET_PATH)
    total = int(len(df))
    diabetic_count = int((df["Outcome"] == 1).sum())
    non_diabetic_count = int((df["Outcome"] == 0).sum())

    # Replace 0s with NaN for physiological averages where 0 represents missingness
    clean_df = df.copy()
    for col in ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]:
        clean_df[col] = clean_df[col].replace(0, np.nan)

    grouped = clean_df.groupby("Outcome")[["Glucose", "BMI", "BloodPressure", "Age", "Insulin"]].mean().round(2)

    return {
        "total_records": total,
        "diabetic_count": diabetic_count,
        "non_diabetic_count": non_diabetic_count,
        "diabetic_rate_pct": round((diabetic_count / total) * 100, 1) if total else 0,
        "averages_by_outcome": {
            "non_diabetic": grouped.loc[0].to_dict() if 0 in grouped.index else {},
            "diabetic": grouped.loc[1].to_dict() if 1 in grouped.index else {},
        },
        "model_info": {
            "algorithm": "XGBoost Classifier (StandardScaler + Median Imputer Pipeline)",
            "features_count": len(FEATURE_ORDER),
            "dataset": "Pima Indians Diabetes Dataset",
        },
    }


DATASET_STATS = _compute_dataset_stats()


def _get_feature_importances() -> List[Dict[str, Any]]:
    """Extract normalized feature importances from the trained XGBoost classifier."""
    try:
        clf = loaded_pipeline.named_steps.get("classifier")
        importances = getattr(clf, "feature_importances_", None)
        if importances is None:
            return []
        total = float(np.sum(importances)) or 1.0
        items = [
            {"feature": name, "importance": round(float(val) / total, 4)}
            for name, val in zip(FEATURE_ORDER, importances)
        ]
        items.sort(key=lambda x: x["importance"], reverse=True)
        return items
    except Exception:
        return []


FEATURE_IMPORTANCES = _get_feature_importances()


def _analyze_features(patient: Dict[str, float]) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Evaluate each clinical input against reference thresholds and build recommendations."""
    analysis: List[Dict[str, Any]] = []
    recommendations: List[str] = []

    g = patient["Glucose"]
    if g >= 140:
        analysis.append({"feature": "Glucose", "value": g, "unit": "mg/dL", "status": "High", "note": "Elevated (>=140 mg/dL, 2-hr OGTT / post-meal range)"})
        recommendations.append("Prioritize low-glycemic, high-fiber meals and schedule a confirmatory HbA1c or fasting glucose lab test.")
    elif g >= 100:
        analysis.append({"feature": "Glucose", "value": g, "unit": "mg/dL", "status": "Borderline", "note": "Above optimal fasting threshold (100-139 mg/dL)"})
        recommendations.append("Incorporate a 10-15 minute walk after meals and reduce refined sugars to support healthy glucose levels.")
    else:
        analysis.append({"feature": "Glucose", "value": g, "unit": "mg/dL", "status": "Normal", "note": "Within normal reference range (<100 mg/dL)"})

    bmi = patient["BMI"]
    if bmi >= 30:
        analysis.append({"feature": "BMI", "value": bmi, "unit": "kg/m²", "status": "High", "note": "Obesity range (>=30.0)"})
        recommendations.append("Even a 5%-7% gradual weight reduction through balanced nutrition and regular movement can significantly lower diabetes risk.")
    elif bmi >= 25:
        analysis.append({"feature": "BMI", "value": bmi, "unit": "kg/m²", "status": "Borderline", "note": "Overweight range (25.0-29.9)"})
        recommendations.append("Aim for 150 minutes of moderate weekly activity (e.g., brisk walking) and strength training twice a week.")
    else:
        analysis.append({"feature": "BMI", "value": bmi, "unit": "kg/m²", "status": "Normal", "note": "Healthy weight range (<25.0)"})

    bp = patient["BloodPressure"]
    if bp >= 90:
        analysis.append({"feature": "BloodPressure", "value": bp, "unit": "mm Hg", "status": "High", "note": "High diastolic pressure (>=90 mm Hg)"})
        recommendations.append("Monitor blood pressure regularly, limit excess sodium, and discuss cardiovascular risk with a clinician.")
    elif bp >= 80:
        analysis.append({"feature": "BloodPressure", "value": bp, "unit": "mm Hg", "status": "Borderline", "note": "Elevated diastolic pressure (80-89 mm Hg)"})
        recommendations.append("Support healthy blood pressure with potassium-rich vegetables, stress management, and regular cardio.")
    else:
        analysis.append({"feature": "BloodPressure", "value": bp, "unit": "mm Hg", "status": "Normal", "note": "Normal diastolic pressure (<80 mm Hg)"})

    age = patient["Age"]
    if age >= 45:
        analysis.append({"feature": "Age", "value": age, "unit": "yrs", "status": "Elevated", "note": "Age >=45 increases baseline metabolic screening priority"})
        recommendations.append("Adults 45+ benefit from routine metabolic and HbA1c screening every 1-3 years.")
    else:
        analysis.append({"feature": "Age", "value": age, "unit": "yrs", "status": "Normal", "note": "Lower age-related baseline risk"})

    dpf = patient["DiabetesPedigreeFunction"]
    if dpf >= 0.8:
        analysis.append({"feature": "DiabetesPedigreeFunction", "value": dpf, "unit": "score", "status": "Elevated", "note": "Stronger hereditary/family history signal (>=0.8)"})
        recommendations.append("With a higher hereditary risk score, proactive lifestyle habits and periodic checkups are especially impactful.")
    else:
        analysis.append({"feature": "DiabetesPedigreeFunction", "value": dpf, "unit": "score", "status": "Normal", "note": "Low-to-moderate hereditary risk score"})

    insulin = patient["Insulin"]
    if insulin > 166:
        analysis.append({"feature": "Insulin", "value": insulin, "unit": "mu U/ml", "status": "Elevated", "note": "Elevated 2-hr serum insulin (>166), possible insulin resistance"})
    else:
        analysis.append({"feature": "Insulin", "value": insulin, "unit": "mu U/ml", "status": "Normal", "note": "Within typical reference range"})

    skin = patient["SkinThickness"]
    if skin > 35:
        analysis.append({"feature": "SkinThickness", "value": skin, "unit": "mm", "status": "Elevated", "note": "Above typical triceps skinfold thickness"})
    else:
        analysis.append({"feature": "SkinThickness", "value": skin, "unit": "mm", "status": "Normal", "note": "Within typical range"})

    preg = patient["Pregnancies"]
    if preg >= 4:
        analysis.append({"feature": "Pregnancies", "value": preg, "unit": "count", "status": "Elevated", "note": "Higher pregnancy count is associated with elevated metabolic risk"})
    else:
        analysis.append({"feature": "Pregnancies", "value": preg, "unit": "count", "status": "Normal", "note": "Standard range"})

    if not recommendations:
        recommendations.append("Maintain your current balanced diet, regular physical activity, and annual preventive health checkups.")

    return analysis, recommendations


def _get_risk_tier(diabetic_prob: float) -> str:
    if diabetic_prob < 0.25:
        return "Low"
    if diabetic_prob < 0.50:
        return "Moderate"
    if diabetic_prob < 0.75:
        return "High"
    return "Very High"


app = Flask(__name__)
allowed_origins = os.getenv("ALLOWED_ORIGINS", "*")
origins = [o.strip() for o in allowed_origins.split(",")] if allowed_origins != "*" else "*"
CORS(app, resources={r"/*": {"origins": origins}})


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "service": "Sharna Healthcare — Diabetes Prediction & AI Health API",
        "status": "online",
        "endpoints": {
            "GET /health": "Service health check",
            "POST /predict": "Predict diabetes risk with feature analysis and recommendations",
            "GET /dataset-stats": "Dataset & model summary statistics",
            "POST /chat": "Context-aware diabetes health assistant chatbot",
        },
    })


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "healthy",
        "model_loaded": loaded_pipeline is not None,
        "llm_configured": bool(os.getenv("GEMINI_API_KEY") or os.getenv("OPENAI_API_KEY")),
    })


@app.route("/dataset-stats", methods=["GET"])
def dataset_stats():
    return jsonify({
        "stats": DATASET_STATS,
        "feature_importances": FEATURE_IMPORTANCES,
    })


@app.route("/predict", methods=["POST"])
def predict():
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Invalid or missing JSON payload"}), 400

        cleaned: Dict[str, float] = {}
        missing_fields: List[str] = []
        for field in FEATURE_ORDER:
            if field not in data or data[field] is None or data[field] == "":
                missing_fields.append(field)
                continue
            try:
                val = float(data[field])
            except (TypeError, ValueError):
                return jsonify({"error": f"Field '{field}' must be a valid number."}), 400

            low, high = FEATURE_BOUNDS[field]
            if not (low <= val <= high):
                return jsonify({"error": f"Field '{field}' must be between {low} and {high}."}), 400
            cleaned[field] = val

        if missing_fields:
            return jsonify({"error": f"Missing required fields: {', '.join(missing_fields)}"}), 400

        input_df = pd.DataFrame([[cleaned[col] for col in FEATURE_ORDER]], columns=FEATURE_ORDER)
        prediction = loaded_pipeline.predict(input_df)
        prediction_proba = loaded_pipeline.predict_proba(input_df)

        final_class = int(prediction[0])
        non_diabetic_prob = float(prediction_proba[0][0])
        diabetic_prob = float(prediction_proba[0][1])
        label = "Diabetic" if final_class == 1 else "Non-Diabetic"
        risk_tier = _get_risk_tier(diabetic_prob)
        feature_analysis, recommendations = _analyze_features(cleaned)

        return jsonify({
            "prediction_class": final_class,
            "prediction_label": label,
            "risk_tier": risk_tier,
            "confidence_scores": {
                "Non-Diabetic": non_diabetic_prob,
                "Diabetic": diabetic_prob,
            },
            "feature_analysis": feature_analysis,
            "feature_importances": FEATURE_IMPORTANCES,
            "recommendations": recommendations,
            "input_summary": cleaned,
            "screening_mode": "clinical_lab",
        })

    except Exception as e:
        return jsonify({"error": f"Prediction failed: {str(e)}"}), 500


@app.route("/predict-lifestyle", methods=["POST"])
def predict_lifestyle():
    """No-lab-report diabetes screening combining CDC/ADA/FINDRISC scoring + XGBoost proxy estimation."""
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Invalid or missing JSON payload"}), 400

        age = float(data.get("age", 30))
        if not (1 <= age <= 120):
            return jsonify({"error": "Age must be between 1 and 120."}), 400

        bmi = float(data.get("bmi", 24.0))
        if not (10 <= bmi <= 80):
            return jsonify({"error": "BMI must be between 10 and 80."}), 400

        sex = str(data.get("sex", "female")).lower()
        gestational = bool(data.get("gestational_diabetes", False))
        pregnancies = int(data.get("pregnancies", 0)) if sex == "female" else 0
        family_history = str(data.get("family_history", "none")).lower()  # none | second_degree | first_degree
        high_bp = bool(data.get("high_blood_pressure", False))
        physically_active = bool(data.get("physically_active", True))
        daily_produce = bool(data.get("daily_produce", True))
        sugary_drinks = str(data.get("sugary_drinks", "rarely")).lower()  # rarely | sometimes | daily
        waist_risk = str(data.get("waist_risk", "normal")).lower()  # normal | moderate | high
        symptoms = data.get("symptoms") if isinstance(data.get("symptoms"), list) else []

        # 1. Validated CDC/ADA + FINDRISC-aligned lifestyle points (0-18 scale)
        points = 0
        factor_cards: List[Dict[str, Any]] = []
        recommendations: List[str] = []

        # Age points
        if age >= 60:
            points += 3
            factor_cards.append({"feature": "Age", "value": int(age), "unit": "yrs", "status": "Elevated", "note": "Age 60+ (+3 screening pts)"})
        elif age >= 50:
            points += 2
            factor_cards.append({"feature": "Age", "value": int(age), "unit": "yrs", "status": "Elevated", "note": "Age 50-59 (+2 screening pts)"})
        elif age >= 40:
            points += 1
            factor_cards.append({"feature": "Age", "value": int(age), "unit": "yrs", "status": "Borderline", "note": "Age 40-49 (+1 screening pt)"})
        else:
            factor_cards.append({"feature": "Age", "value": int(age), "unit": "yrs", "status": "Normal", "note": "Under 40 (0 pts)"})

        # BMI points
        if bmi >= 30:
            points += 3
            factor_cards.append({"feature": "BMI", "value": round(bmi, 1), "unit": "kg/m²", "status": "High", "note": "Obesity range >=30 (+3 pts)"})
            recommendations.append("A gradual 5%-7% weight reduction with balanced meals can cut Type 2 diabetes risk by over 50%.")
        elif bmi >= 25:
            points += 1
            factor_cards.append({"feature": "BMI", "value": round(bmi, 1), "unit": "kg/m²", "status": "Borderline", "note": "Overweight range 25-29.9 (+1 pt)"})
            recommendations.append("Focus on portion balance (half plate non-starchy vegetables) and steady weekly activity.")
        else:
            factor_cards.append({"feature": "BMI", "value": round(bmi, 1), "unit": "kg/m²", "status": "Normal", "note": "Healthy weight <25 (0 pts)"})

        # Waist circumference (visceral fat)
        if waist_risk == "high":
            points += 2
            factor_cards.append({"feature": "Waist Profile", "value": "High", "unit": "visceral", "status": "High", "note": "Elevated abdominal fat increases insulin resistance (+2 pts)"})
        elif waist_risk == "moderate":
            points += 1
            factor_cards.append({"feature": "Waist Profile", "value": "Moderate", "unit": "visceral", "status": "Borderline", "note": "Moderately elevated waist circumference (+1 pt)"})
        else:
            factor_cards.append({"feature": "Waist Profile", "value": "Normal", "unit": "visceral", "status": "Normal", "note": "Healthy waist range (0 pts)"})

        # Family history
        if family_history == "first_degree":
            points += 2
            factor_cards.append({"feature": "Family History", "value": "1st-Degree", "unit": "parent/sibling", "status": "High", "note": "Parent or sibling with diabetes (+2 pts)"})
            recommendations.append("With a first-degree family history, schedule annual fasting glucose or HbA1c screening.")
        elif family_history == "second_degree":
            points += 1
            factor_cards.append({"feature": "Family History", "value": "2nd-Degree", "unit": "relative", "status": "Borderline", "note": "Extended family history (+1 pt)"})
        else:
            factor_cards.append({"feature": "Family History", "value": "None", "unit": "reported", "status": "Normal", "note": "No immediate family history reported (0 pts)"})

        # Blood pressure
        if high_bp:
            points += 1
            factor_cards.append({"feature": "Blood Pressure", "value": "High BP", "unit": "history", "status": "High", "note": "Diagnosed hypertension or BP medication (+1 pt)"})
            recommendations.append("Limit excess sodium, prioritize potassium-rich vegetables, and monitor blood pressure regularly.")
        else:
            factor_cards.append({"feature": "Blood Pressure", "value": "Normal", "unit": "history", "status": "Normal", "note": "No hypertension history (0 pts)"})

        # Gestational / Sex
        if gestational:
            points += 1
            factor_cards.append({"feature": "Gestational History", "value": "Yes", "unit": "history", "status": "Elevated", "note": "Prior gestational diabetes increases future risk (+1 pt)"})
            recommendations.append("Prior gestational diabetes warrants glucose/HbA1c screening every 1-3 years.")
        elif sex == "male":
            points += 1
            factor_cards.append({"feature": "Biological Sex", "value": "Male", "unit": "CDC rule", "status": "Normal", "note": "Slightly higher baseline screening weight (+1 pt)"})

        # Physical activity
        if not physically_active:
            points += 2
            factor_cards.append({"feature": "Physical Activity", "value": "<30 min/day", "unit": "sedentary", "status": "High", "note": "Low daily movement reduces insulin sensitivity (+2 pts)"})
            recommendations.append("Start with a 10-15 minute brisk walk after meals and build up to 150 minutes/week.")
        else:
            factor_cards.append({"feature": "Physical Activity", "value": "Active", "unit": "30+ min/day", "status": "Normal", "note": "Regular movement supports insulin sensitivity (0 pts)"})

        # Diet
        diet_pts = 0
        if not daily_produce:
            diet_pts += 1
        if sugary_drinks == "daily":
            diet_pts += 2
        elif sugary_drinks == "sometimes":
            diet_pts += 1
        points += diet_pts
        if diet_pts >= 2:
            factor_cards.append({"feature": "Diet & Sugar", "value": "High Sugar / Low Fiber", "unit": "habits", "status": "High", "note": "Frequent sugary drinks or low daily produce (+2-3 pts)"})
            recommendations.append("Swap sugary beverages for water or unsweetened tea and add fiber-rich vegetables daily.")
        elif diet_pts == 1:
            factor_cards.append({"feature": "Diet & Sugar", "value": "Moderate", "unit": "habits", "status": "Borderline", "note": "Room to increase daily vegetables or cut refined sugars (+1 pt)"})
        else:
            factor_cards.append({"feature": "Diet & Sugar", "value": "Balanced", "unit": "habits", "status": "Normal", "note": "Daily produce & low sugary drink intake (0 pts)"})

        # Symptoms
        symptom_count = len([s for s in symptoms if str(s).strip()])
        if symptom_count >= 2:
            points += 3
            factor_cards.append({"feature": "Reported Symptoms", "value": f"{symptom_count} symptoms", "unit": ", ".join(symptoms[:3]), "status": "High", "note": "Multiple classic metabolic symptoms reported (+3 pts)"})
            recommendations.append("Because you reported multiple symptoms, consult a clinician promptly for a fasting glucose & HbA1c test.")
        elif symptom_count == 1:
            points += 1
            factor_cards.append({"feature": "Reported Symptoms", "value": "1 symptom", "unit": str(symptoms[0]), "status": "Borderline", "note": "Monitor symptom and mention at your next checkup (+1 pt)"})
        else:
            factor_cards.append({"feature": "Reported Symptoms", "value": "None", "unit": "reported", "status": "Normal", "note": "No classic warning symptoms reported (0 pts)"})

        if not recommendations:
            recommendations.append("Maintain your active lifestyle, balanced high-fiber diet, and routine annual checkups.")

        # 2. Map lifestyle answers to transparent estimated physiological proxies for XGBoost
        est_glucose = 90.0
        if bmi >= 30:
            est_glucose += 16
        elif bmi >= 25:
            est_glucose += 8
        if not physically_active:
            est_glucose += 10
        if sugary_drinks == "daily":
            est_glucose += 14
        elif sugary_drinks == "sometimes":
            est_glucose += 6
        if gestational:
            est_glucose += 12
        if high_bp:
            est_glucose += 6
        est_glucose += min(symptom_count * 14, 38)
        est_glucose = min(max(est_glucose, 70.0), 220.0)

        est_bp = 88.0 if high_bp else 72.0
        est_skin = 34.0 if bmi >= 30 else (26.0 if bmi >= 25 else 20.0)
        est_insulin = 165.0 if (bmi >= 30 or symptom_count >= 2) else (110.0 if bmi >= 25 else 80.0)
        est_dpf = 0.78 if family_history == "first_degree" else (0.48 if family_history == "second_degree" else 0.25)

        estimated_metrics = {
            "Pregnancies": float(pregnancies),
            "Glucose": round(est_glucose, 1),
            "BloodPressure": round(est_bp, 1),
            "SkinThickness": round(est_skin, 1),
            "Insulin": round(est_insulin, 1),
            "BMI": round(bmi, 1),
            "DiabetesPedigreeFunction": round(est_dpf, 3),
            "Age": float(age),
        }

        input_df = pd.DataFrame([[estimated_metrics[col] for col in FEATURE_ORDER]], columns=FEATURE_ORDER)
        ml_proba = float(loaded_pipeline.predict_proba(input_df)[0][1])

        # Blend validated lifestyle score (normalized /15) with ML proxy probability
        lifestyle_ratio = min(points / 14.0, 1.0)
        blended_prob = round((0.55 * lifestyle_ratio) + (0.45 * ml_proba), 4)
        final_class = 1 if (blended_prob >= 0.5 or points >= 7) else 0
        label = "Diabetic" if final_class == 1 else "Non-Diabetic"
        risk_tier = _get_risk_tier(blended_prob)

        return jsonify({
            "prediction_class": final_class,
            "prediction_label": label,
            "risk_tier": risk_tier,
            "confidence_scores": {
                "Non-Diabetic": round(1.0 - blended_prob, 4),
                "Diabetic": blended_prob,
            },
            "lifestyle_score": points,
            "max_lifestyle_score": 20,
            "feature_analysis": factor_cards,
            "feature_importances": FEATURE_IMPORTANCES,
            "recommendations": recommendations,
            "estimated_metrics": estimated_metrics,
            "screening_mode": "lifestyle_no_lab",
        })
    except Exception as e:
        return jsonify({"error": f"Lifestyle screening failed: {str(e)}"}), 500


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two GPS coordinates."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@app.route("/geocode", methods=["POST"])
def geocode_location():
    """Convert a city, town, or postal code into latitude/longitude via OpenStreetMap Nominatim."""
    try:
        data = request.get_json(silent=True) or {}
        query = str(data.get("query", "")).strip()
        if not query:
            return jsonify({"error": "Location query cannot be empty"}), 400

        resp = requests.get(
            "https://nominatim.openstreetmap.org/search",
            params={"q": query, "format": "json", "limit": 1},
            headers={"User-Agent": "SharnaHealthcare/1.0"},
            timeout=10,
        )
        resp.raise_for_status()
        results = resp.json()
        if not results:
            return jsonify({"error": f"Could not find coordinates for '{query}'."}), 404

        top = results[0]
        return jsonify({
            "lat": float(top["lat"]),
            "lon": float(top["lon"]),
            "display_name": top.get("display_name", query),
        })
    except Exception as e:
        return jsonify({"error": f"Geocoding failed: {str(e)}"}), 502


@app.route("/reverse-geocode", methods=["POST"])
def reverse_geocode():
    """Convert GPS latitude/longitude into a readable area/city name via Nominatim."""
    try:
        data = request.get_json(silent=True) or {}
        lat = float(data["lat"])
        lon = float(data["lon"])
        resp = requests.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2"},
            headers={"User-Agent": "SharnaHealthcare/1.0"},
            timeout=8,
        )
        resp.raise_for_status()
        item = resp.json()
        addr = item.get("address") or {}
        parts = [
            addr.get("suburb") or addr.get("neighbourhood") or addr.get("road"),
            addr.get("city") or addr.get("town") or addr.get("village") or addr.get("state_district"),
            addr.get("state"),
        ]
        label = ", ".join(p for p in parts if p) or item.get("display_name", f"{lat}, {lon}")
        return jsonify({"label": label})
    except Exception:
        return jsonify({"label": ""}), 200


@app.route("/ip-location", methods=["GET"])
def ip_location():
    """Fallback approximate geolocation based on caller IP across multiple providers."""
    forwarded = request.headers.get("X-Forwarded-For", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else ""
    if client_ip.startswith(("127.", "10.", "192.168.", "::1")):
        client_ip = ""

    providers = [
        (
            f"https://get.geojs.io/v1/ip/geo/{client_ip}.json" if client_ip else "https://get.geojs.io/v1/ip/geo.json",
            lambda d: (float(d["latitude"]), float(d["longitude"]), ", ".join(p for p in [d.get("city"), d.get("region"), d.get("country")] if p))
            if d.get("latitude") and d.get("longitude") else None,
        ),
        (
            f"https://ipwho.is/{client_ip}" if client_ip else "https://ipwho.is/",
            lambda d: (float(d["latitude"]), float(d["longitude"]), ", ".join(p for p in [d.get("city"), d.get("region"), d.get("country")] if p))
            if d.get("success") and d.get("latitude") is not None and d.get("longitude") is not None else None,
        ),
        (
            f"http://ip-api.com/json/{client_ip}" if client_ip else "http://ip-api.com/json/",
            lambda d: (float(d["lat"]), float(d["lon"]), ", ".join(p for p in [d.get("city"), d.get("regionName"), d.get("country")] if p))
            if d.get("status") == "success" and d.get("lat") is not None else None,
        ),
    ]

    for url, parser in providers:
        try:
            resp = requests.get(url, headers={"User-Agent": "SharnaHealthcare/1.0"}, timeout=6)
            if resp.status_code != 200:
                continue
            parsed = parser(resp.json())
            if parsed:
                lat, lon, label = parsed
                return jsonify({"lat": lat, "lon": lon, "label": label or "Approximate IP Location"})
        except Exception:
            continue

    return jsonify({"error": "IP geolocation unavailable"}), 502


def _fetch_nominatim_facilities(lat: float, lon: float, radius_km: float) -> List[Dict[str, Any]]:
    """Query OpenStreetMap Nominatim bounded search for real nearby hospitals and clinics."""
    d_lat = min(radius_km / 111.0, 1.5)
    cos_lat = max(abs(math.cos(math.radians(lat))), 0.1)
    d_lon = min(radius_km / (111.0 * cos_lat), 2.0)
    viewbox = f"{lon - d_lon},{lat + d_lat},{lon + d_lon},{lat - d_lat}"

    facilities: List[Dict[str, Any]] = []
    seen = set()

    for term, default_type in [("hospital", "Hospital"), ("clinic", "Clinic")]:
        try:
            resp = requests.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": term,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "extratags": 1,
                    "bounded": 1,
                    "viewbox": viewbox,
                    "limit": 25,
                },
                headers={"User-Agent": "SharnaHealthcare/1.0"},
                timeout=10,
            )
            if resp.status_code != 200:
                continue
            items = resp.json()
        except Exception:
            continue

        for item in items:
            el_lat = item.get("lat")
            el_lon = item.get("lon")
            if el_lat is None or el_lon is None:
                continue
            dist = round(_haversine_km(lat, lon, float(el_lat), float(el_lon)), 1)
            if dist > radius_km:
                continue

            name = (item.get("name") or item.get("display_name", "").split(",")[0]).strip()
            if not name:
                continue
            key = name.lower()
            if key in seen:
                continue
            seen.add(key)

            ext = item.get("extratags") or {}
            address = item.get("display_name") or "Address not listed — open Directions"
            raw_type = (item.get("type") or default_type).replace("_", " ").title()
            is_emergency = ext.get("emergency") == "yes"
            timings = ext.get("opening_hours") or ("24/7 (Emergency)" if is_emergency else "Timings not listed — call ahead")
            phone = ext.get("contact:phone") or ext.get("phone") or "Not listed"
            speciality = ext.get("healthcare:speciality") or ext.get("speciality") or "General Medicine & Diabetes Care"
            doctor_info = ext.get("doctor") or ext.get("operator") or "Contact reception for on-duty Physician / Diabetologist"

            facilities.append({
                "name": name,
                "type": raw_type,
                "distance_km": dist,
                "address": address,
                "timings": timings,
                "phone": phone,
                "doctor_info": doctor_info,
                "speciality": speciality.replace(";", ", ").title(),
                "emergency": is_emergency,
                "lat": float(el_lat),
                "lon": float(el_lon),
                "maps_url": f"https://www.google.com/maps/search/?api=1&query={el_lat},{el_lon}",
            })
    return facilities


def _fetch_overpass_facilities(lat: float, lon: float, radius_km: float) -> List[Dict[str, Any]]:
    """Secondary fallback via Overpass API with strict JSON response validation."""
    radius_m = int(radius_km * 1000)
    query = f"""
    [out:json][timeout:12];
    (
      node["amenity"~"hospital|clinic|doctors"](around:{radius_m},{lat},{lon});
      way["amenity"="hospital"](around:{radius_m},{lat},{lon});
    );
    out center 40;
    """
    facilities: List[Dict[str, Any]] = []
    seen = set()

    for endpoint in ["https://overpass-api.de/api/interpreter", "https://lz4.overpass-api.de/api/interpreter"]:
        try:
            resp = requests.post(endpoint, data={"data": query}, headers={"User-Agent": "SharnaHealthcare/1.0"}, timeout=12)
            if resp.status_code != 200 or not resp.text.strip().startswith("{"):
                continue
            elements = resp.json().get("elements", [])
            for el in elements:
                tags = el.get("tags") or {}
                name = (tags.get("name") or "").strip()
                if not name or name.lower() in seen:
                    continue
                el_lat = el.get("lat") or (el.get("center") or {}).get("lat")
                el_lon = el.get("lon") or (el.get("center") or {}).get("lon")
                if el_lat is None or el_lon is None:
                    continue
                seen.add(name.lower())
                dist = round(_haversine_km(lat, lon, float(el_lat), float(el_lon)), 1)
                addr_parts = [
                    tags.get("addr:housenumber"), tags.get("addr:street"), tags.get("addr:suburb"),
                    tags.get("addr:city") or tags.get("addr:town"), tags.get("addr:state"), tags.get("addr:postcode"),
                ]
                address = tags.get("addr:full") or ", ".join(p for p in addr_parts if p) or "Address not listed — open Directions"
                is_emergency = tags.get("emergency") == "yes"
                facilities.append({
                    "name": name,
                    "type": tags.get("amenity", "hospital").replace("_", " ").title(),
                    "distance_km": dist,
                    "address": address,
                    "timings": tags.get("opening_hours") or ("24/7 (Emergency)" if is_emergency else "Timings not listed — call ahead"),
                    "phone": tags.get("contact:phone") or tags.get("phone") or "Not listed",
                    "doctor_info": tags.get("doctor") or tags.get("operator") or "Contact reception for on-duty Physician / Diabetologist",
                    "speciality": (tags.get("healthcare:speciality") or "General Medicine & Diabetes Care").replace(";", ", ").title(),
                    "emergency": is_emergency,
                    "lat": float(el_lat),
                    "lon": float(el_lon),
                    "maps_url": f"https://www.google.com/maps/search/?api=1&query={el_lat},{el_lon}",
                })
            if facilities:
                break
        except Exception:
            continue
    return facilities


@app.route("/nearby-hospitals", methods=["POST"])
def nearby_hospitals():
    """Find real nearby hospitals and clinics within up to 100 km using Nominatim + Overpass fallback."""
    try:
        data = request.get_json(silent=True) or {}
        lat = float(data["lat"])
        lon = float(data["lon"])
        radius_km = min(max(float(data.get("radius_km", 25)), 1.0), 100.0)
    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Valid numeric 'lat' and 'lon' are required."}), 400

    facilities = _fetch_nominatim_facilities(lat, lon, radius_km)
    if len(facilities) < 5:
        extra = _fetch_overpass_facilities(lat, lon, radius_km)
        seen = {f["name"].lower() for f in facilities}
        for item in extra:
            if item["name"].lower() not in seen:
                facilities.append(item)
                seen.add(item["name"].lower())

    facilities.sort(key=lambda x: x["distance_km"])
    return jsonify({
        "center": {"lat": lat, "lon": lon},
        "radius_km": radius_km,
        "count": len(facilities[:35]),
        "hospitals": facilities[:35],
    })


@app.route("/chat", methods=["POST"])
def chat():
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Invalid or missing JSON payload"}), 400

        message = str(data.get("message", "")).strip()
        if not message:
            return jsonify({"error": "Message cannot be empty"}), 400

        history = data.get("history") if isinstance(data.get("history"), list) else []
        patient_data = data.get("patient_data") if isinstance(data.get("patient_data"), dict) else None
        last_prediction = data.get("last_prediction") if isinstance(data.get("last_prediction"), dict) else None

        result = generate_chat_response(
            message=message,
            history=history,
            patient_data=patient_data,
            last_prediction=last_prediction,
        )
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": f"Chat failed: {str(e)}"}), 500


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    debug_mode = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(host="0.0.0.0", port=port, debug=debug_mode)
