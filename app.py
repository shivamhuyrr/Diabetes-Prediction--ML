from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import pandas as pd

# --- Load the trained ML pipeline ---
pipeline_path = "diabetes_pipeline.joblib"
loaded_pipeline = joblib.load(pipeline_path)
print(f"Model pipeline from '{pipeline_path}' loaded successfully.")

# --- Create Flask app and enable CORS ---
app = Flask(__name__)
CORS(app)  # Allow requests from your frontend (index.html)

# --- Root route ---
@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "Welcome to the Diabetes Prediction API!",
        "description": "Send patient data to /predict as JSON to get predictions.",
        "example_payload": {
            "Pregnancies": 6,
            "Glucose": 148,
            "BloodPressure": 72,
            "SkinThickness": 35,
            "Insulin": 0,
            "BMI": 33.6,
            "DiabetesPedigreeFunction": 0.627,
            "Age": 50
        }
    })

# --- Predict route ---
@app.route("/predict", methods=["POST"])
def predict():
    try:
        # Parse JSON
        data = request.get_json()
        if data is None:
            return jsonify({"error": "No JSON data received"}), 400

        # Convert to DataFrame
        input_df = pd.DataFrame([data])

        # Make predictions
        prediction = loaded_pipeline.predict(input_df)
        prediction_proba = loaded_pipeline.predict_proba(input_df)

        # Prepare output
        final_class = int(prediction[0])
        label = "Diabetic" if final_class == 1 else "Non-Diabetic"
        confidence = {
            "Non-Diabetic": float(prediction_proba[0][0]),
            "Diabetic": float(prediction_proba[0][1])
        }

        response = {
            "prediction_class": final_class,
            "prediction_label": label,
            "confidence_scores": confidence
        }

        print(f"Prediction made: {response}")
        return jsonify(response)

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- Run app ---
if __name__ == "__main__":
    app.run(debug=True)
