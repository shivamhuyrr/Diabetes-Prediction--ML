import os
from typing import Any, Dict, List, Tuple
from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import numpy as np
import pandas as pd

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
        "service": "DiaCare Diabetes Prediction & AI Health API",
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
        })

    except Exception as e:
        return jsonify({"error": f"Prediction failed: {str(e)}"}), 500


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
