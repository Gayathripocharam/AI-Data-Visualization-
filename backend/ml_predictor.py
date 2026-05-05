import pandas as pd
import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import PolynomialFeatures
from sklearn.pipeline import make_pipeline
from sklearn.metrics import r2_score, mean_absolute_error

class MLPredictor:
    """
    Trains a Linear Regression model on monthly sales data.
    Returns historical actuals + future predictions with model metrics.

    Model:   Scikit-learn LinearRegression (time-series ordinal encoding)
    Input:   Date column + Sales column (aggregated monthly)
    Output:  { dates, actual, predicted, r2, mae, model_info }
    """

    def __init__(self):
        self.df     = None
        self.model  = None
        self._monthly = None

    def load_data(self, filepath=None, df=None):
        if filepath:
            self.df = pd.read_csv(filepath)
            self.df['Date'] = pd.to_datetime(self.df['Date'], errors='coerce')
        elif df is not None:
            self.df = df.copy()
            if not pd.api.types.is_datetime64_any_dtype(self.df['Date']):
                self.df['Date'] = pd.to_datetime(self.df['Date'], errors='coerce')

        if self.df is not None:
            self.df = self.df.sort_values('Date').dropna(subset=['Date'])
            self._train()

    def _train(self):
        """Aggregate by month, fit Linear Regression, store metrics."""
        if self.df is None or self.df.empty:
            return

        monthly = self.df.groupby(
            self.df['Date'].dt.to_period('M')
        )['Sales'].sum().reset_index()
        monthly['Date'] = monthly['Date'].dt.to_timestamp()
        monthly['ordinal'] = monthly['Date'].apply(lambda x: x.toordinal())

        if len(monthly) < 3:
            return

        X = monthly[['ordinal']].values
        y = monthly['Sales'].values

        self.model = LinearRegression()
        self.model.fit(X, y)

        # In-sample metrics
        y_pred = self.model.predict(X)
        self._r2  = round(r2_score(y, y_pred), 3)
        self._mae = round(mean_absolute_error(y, y_pred), 2)
        self._monthly = monthly

    def get_predictions(self, periods=6):
        if self.model is None or self._monthly is None:
            return {"dates": [], "actual": [], "predicted": [],
                    "r2": None, "mae": None, "model_info": "Not enough data"}

        monthly = self._monthly
        last_date    = monthly['Date'].iloc[-1]
        future_dates = [last_date + pd.DateOffset(months=i) for i in range(1, periods + 1)]
        future_ord   = np.array([d.toordinal() for d in future_dates]).reshape(-1, 1)
        future_pred  = self.model.predict(future_ord)
        future_pred  = [max(0, round(p, 2)) for p in future_pred]

        # Combine history + future
        all_dates    = list(monthly['Date'].dt.strftime('%Y-%m')) + [d.strftime('%Y-%m') for d in future_dates]
        actual_vals  = monthly['Sales'].round(2).tolist() + [None] * periods
        pred_vals    = [None] * len(monthly) + future_pred

        return {
            "dates":      all_dates,
            "actual":     actual_vals,
            "predicted":  pred_vals,
            "r2":         self._r2,
            "mae":        self._mae,
            "model_info": {
                "type":        "Linear Regression",
                "library":     "scikit-learn",
                "input":       "Monthly aggregated sales (ordinal-encoded dates)",
                "output":      f"Next {periods} months of predicted revenue",
                "trained_on":  f"{len(monthly)} monthly data points",
                "r2_score":    self._r2,
                "mae":         f"${self._mae:,.2f}",
                "coefficient": round(float(self.model.coef_[0]), 4),
                "intercept":   round(float(self.model.intercept_), 2)
            }
        }
