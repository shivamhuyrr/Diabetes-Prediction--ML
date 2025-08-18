# 🩺 Diabetes Prediction Web App

This project is a **machine learning web application** that predicts the likelihood of diabetes based on user input.It uses a trained ML model pipeline and provides an interactive web interface for prediction.

---


## 🚀 Features

- 📊 **Machine Learning Model** (trained with scikit-learn pipeline)
- 🌐 **Flask Backend** for handling predictions
- 🖥️ **User-Friendly Web UI** to input health details
- ⚡ **Real-time Predictions** displayed instantly
- 🔄 **Reusable Model** saved in `joblib` format

---

## 🚀 Future Improvements

- Deploy on Heroku / Render / AWS.
- Improve model accuracy with feature engineering.
- Add authentication for personalized results.

---


## 📂 Project Structure

├── assets/ # Images and UI assets
│ ├── Terminal.png
│ └── Ui.png
├── app.py # Flask backend
├── diabetes_pipeline.joblib # Trained ML model
├── diabetes_prediction.ipynb # Jupyter notebook for training & analysis
├── diabetes.csv # Dataset (Pima Indians Diabetes Dataset)
├── index.html # Frontend (form UI)
├── script.js # Client-side logic
├── requirements.txt # Python dependencies
├── README.md # Project documentation
└── venv/ # Virtual environment


---

## ⚙️ Installation & Setup

1. **Clone the repository**

   ```bash
   git clone <repo-url>
   cd diabetes-prediction


2. **Create a virtual environment**

python -m venv venv
source venv/bin/activate      # On Mac/Linux
venv\Scripts\activate         # On Windows


3.**Install dependencies**

pip install -r requirements.txt


4. **Run the Flask app**

python app.py

5. **Open in your browser**

http://127.0.0.1:5000

---

## 🧪 Model Training

- The dataset used is diabetes.csv (Pima Indians Diabetes Dataset).
- Preprocessing & training steps are in diabetes_prediction.ipynb.
- The trained model pipeline is saved as diabetes_pipeline.joblib.

## User Interface

- index.html → Form for user input
- script.js → Handles form submission and AJAX requests
- Flask (app.py) → Loads ML model & returns prediction

---

## 📸 Screenshots
- Here's how the app looks and works :

 ###  🖥️ User Interface

![UI Demo](https://github.com/user-attachments/assets/e8d2f54e-b788-4b98-93f7-ac70af23adcb" />)

 
 ### ⚙️ Terminal Output

![Terminal Demo](https://github.com/user-attachments/assets/e8341a69-7e86-43a0-8c5e-6c14491b84e8" /)

---

## 📦 Requirements

- Main dependencies used in the project:
- Python 3.9+
- Flask
- scikit-learn
- joblib 

### (see requirements.txt for details)

---

## 🤝 Contributing

- Pull requests are welcome! For major changes, please open an      issue  first to discuss what you’d like to change.

---



