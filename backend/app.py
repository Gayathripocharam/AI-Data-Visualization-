from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import os
import pandas as pd
from data_engine import DataEngine
from ml_predictor import MLPredictor

# ── App Setup ──
frontend_folder = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'frontend')
app = Flask(__name__, static_folder=frontend_folder, static_url_path='')
CORS(app)

@app.route('/')
def index():
    return send_from_directory(frontend_folder, 'index.html')

# ── Global State ──
DATA_FILE = os.path.join(os.path.dirname(__file__), 'data.csv')
engine    = DataEngine()
predictor = MLPredictor()

def load_data(filepath):
    """Load data into engine and predictor. Returns (success, error_message)."""
    try:
        engine.load_data(filepath)
        predictor.load_data(df=engine.df)
        return True, None
    except Exception as e:
        return False, str(e)

# Load default dataset on startup
load_data(DATA_FILE)

# ── Helper: parse filter params from request ──
def get_filters():
    return {
        "region":    request.args.get('region', 'All'),
        "category":  request.args.get('category', 'All'),
        "date_from": request.args.get('date_from', None),
        "date_to":   request.args.get('date_to', None),
    }

def filtered_df():
    """Returns a filtered dataframe based on query params, or None if no data."""
    if engine.df is None:
        return None
    f = get_filters()
    return engine.apply_filters(
        region=f['region'],
        category=f['category'],
        date_from=f['date_from'],
        date_to=f['date_to']
    )

# ════════════════════════════════════════════
#  UPLOAD — Step 1: CSV Upload & Validation
# ════════════════════════════════════════════
@app.route('/api/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({"error": "No file attached"}), 400

    file = request.files['file']
    if not file.filename:
        return jsonify({"error": "No file selected"}), 400
    if not file.filename.lower().endswith('.csv'):
        return jsonify({"error": "Only CSV files are supported"}), 400

    save_path = os.path.join(os.path.dirname(__file__), 'uploaded.csv')
    file.save(save_path)

    ok, err = load_data(save_path)
    if not ok:
        return jsonify({"error": f"Failed to process CSV: {err}"}), 422

    kpis = engine.get_kpis()
    return jsonify({
        "message":     "File uploaded and processed successfully",
        "rows":        kpis.get("total_orders", 0),
        "total_sales": kpis.get("total_sales", 0),
        "columns":     list(engine.df.columns)
    })

# ════════════════════════════════════════════
#  FILTER OPTIONS
# ════════════════════════════════════════════
@app.route('/api/filters', methods=['GET'])
def get_filter_options():
    if engine.df is None:
        return jsonify({"error": "No data loaded"}), 400
    return jsonify(engine.get_filter_options())

# ════════════════════════════════════════════
#  KPIs — filterable
# ════════════════════════════════════════════
@app.route('/api/kpi', methods=['GET'])
def get_kpi():
    if engine.df is None:
        return jsonify({"error": "No data loaded"}), 400
    df = filtered_df()
    if df is None or df.empty:
        return jsonify({"error": "No data for selected filters"}), 404
    return jsonify(engine.get_kpis(df=df))

# ════════════════════════════════════════════
#  CHARTS — all filterable
# ════════════════════════════════════════════
@app.route('/api/sales-trend', methods=['GET'])
def get_sales_trend():
    if engine.df is None:
        return jsonify({"error": "No data"}), 400
    df = filtered_df()
    if df is None:
        return jsonify([])
    charts = engine.get_chart_data(df=df)
    return jsonify(charts.get('sales_trend', []))

@app.route('/api/category-sales', methods=['GET'])
def get_category_sales():
    if engine.df is None:
        return jsonify({"error": "No data"}), 400
    df = filtered_df()
    if df is None:
        return jsonify([])
    charts = engine.get_chart_data(df=df)
    return jsonify(charts.get('category_sales', []))

@app.route('/api/region-sales', methods=['GET'])
def get_region_sales():
    if engine.df is None:
        return jsonify({"error": "No data"}), 400
    df = filtered_df()
    if df is None:
        return jsonify([])
    charts = engine.get_chart_data(df=df)
    return jsonify(charts.get('region_sales', []))

# ════════════════════════════════════════════
#  INSIGHTS — filterable
# ════════════════════════════════════════════
@app.route('/api/insights', methods=['GET'])
def get_insights():
    if engine.df is None:
        return jsonify({"error": "No data"}), 400
    df = filtered_df()
    if df is None:
        return jsonify(["No data matches the selected filters."])
    return jsonify(engine.get_insights(df=df))

# ════════════════════════════════════════════
#  ML PREDICTION — uses full dataset (not filtered)
# ════════════════════════════════════════════
@app.route('/api/prediction', methods=['GET'])
def get_prediction():
    if predictor.df is None:
        return jsonify({"error": "No data"}), 400
    days    = int(request.args.get('days', 30))
    periods = max(1, days // 30)
    return jsonify(predictor.get_predictions(periods=periods))

# ════════════════════════════════════════════
#  TABLE — filterable + limited
# ════════════════════════════════════════════
@app.route('/api/table', methods=['GET'])
def get_table():
    if engine.df is None:
        return jsonify({"error": "No data"}), 400
    df    = filtered_df()
    limit = int(request.args.get('limit', 100))
    return jsonify(engine.get_table_data(df=df, limit=limit))

# ════════════════════════════════════════════
#  HEALTH CHECK
# ════════════════════════════════════════════
@app.route('/api/status', methods=['GET'])
def status():
    return jsonify({
        "status":      "ok",
        "data_loaded": engine.df is not None,
        "rows":        len(engine.df) if engine.df is not None else 0
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
