from fastapi import FastAPI, HTTPException
from app.schema import TransactionInput
from app.preprocessing import prepare_features
from app.model_loader import model, feature_columns

app = FastAPI(
    title="FraudGuard Detection API",
    version="1.0.0"
)

@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/api/v1/detect")
def detect_fraud(transaction: TransactionInput):

    try:
        # Build the exact model input
        X = prepare_features(
            transaction,
            feature_columns
        )

        # Get fraud probability
        probabilities = model.predict_proba(X)[0]

        # Find the probability associated with class 1
        fraud_class_index = list(model.classes_).index(1)
        fraud_probability = float(
            probabilities[fraud_class_index]
        )

        # Configure this threshold using validation data.
        threshold = 0.34

        is_suspicious = fraud_probability >= threshold

        return {
            "transaction_id": transaction.transaction_id,
            "prediction": (
                "SUSPICIOUS"
                if is_suspicious
                else "NOT_SUSPICIOUS"
            ),
            "fraud_probability": round(
                fraud_probability, 6
            ),
            "threshold": threshold,
            "model_version": "1.0.0",
            "status": "success"
        }

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )
