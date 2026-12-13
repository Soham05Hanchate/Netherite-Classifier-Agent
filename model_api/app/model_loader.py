import joblib

model = joblib.load(
    "artifacts/best_model.joblib"
)

feature_columns = joblib.load(
    "artifacts/feature_columns.pkl"
)
