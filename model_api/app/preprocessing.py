import pandas as pd

TRANSACTION_TYPES = [
    "CASH_IN",
    "CASH_OUT",
    "DEBIT",
    "PAYMENT",
    "TRANSFER"
]

def prepare_features(transaction, feature_columns):

    data = {
        "step": transaction.step,
        "amount": transaction.amount,
        "oldbalanceOrg": transaction.oldbalanceOrg,
        "newbalanceOrig": transaction.newbalanceOrig,
        "oldbalanceDest": transaction.oldbalanceDest,
        "newbalanceDest": transaction.newbalanceDest,
        "isFlaggedFraud": transaction.isFlaggedFraud,

        # Replace these expressions with the EXACT
        # feature formulas from your training notebook.
        "orig_balance_diff": transaction.oldbalanceOrg - transaction.newbalanceOrig,
        "dest_balance_diff": transaction.oldbalanceDest - transaction.newbalanceDest,
        "expected_orig_balance": transaction.oldbalanceOrg - transaction.amount,
        "orig_error":transaction.newbalanceOrig - transaction.oldbalanceOrg + transaction.amount 
    }

    for transaction_type in TRANSACTION_TYPES:
        data[f"type_{transaction_type}"] = int(
            transaction.type == transaction_type
        )

    X = pd.DataFrame([data])

    # Preserve the exact model feature order.
    X = X[feature_columns]

    return X
