import pandas as pd
import numpy as np

REQUIRED_COLS = {'Sales'}
DATE_COLS = ['Order Date', 'Date', 'date', 'order_date']

class DataEngine:
    def __init__(self, df=None):
        self.df = df
        self._raw_df = None  # unfiltered copy for filter options

    # ──────────────────────────────────────────────
    #  LOAD & VALIDATE
    # ──────────────────────────────────────────────
    def load_data(self, filepath):
        for enc in ['utf-8', 'latin1', 'windows-1252']:
            try:
                df = pd.read_csv(filepath, encoding=enc)
                break
            except UnicodeDecodeError:
                continue

        # Normalise date column
        date_col = next((c for c in DATE_COLS if c in df.columns), None)
        if date_col:
            df.rename(columns={date_col: 'Date'}, inplace=True)
            df['Date'] = pd.to_datetime(df['Date'], errors='coerce')
            df = df.dropna(subset=['Date'])
        else:
            raise ValueError("No recognizable date column found in CSV.")

        # Normalise numeric columns
        for col in ['Sales', 'Profit', 'Quantity']:
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0)

        if 'Sales' not in df.columns:
            raise ValueError("CSV must contain a 'Sales' column.")

        df = df.sort_values('Date').reset_index(drop=True)
        self.df = df
        self._raw_df = df.copy()

    def apply_filters(self, region=None, category=None, date_from=None, date_to=None):
        """Return a filtered copy; does NOT mutate self.df."""
        df = self._raw_df.copy() if self._raw_df is not None else self.df.copy()
        if df is None:
            return None

        if region and region != 'All' and 'Region' in df.columns:
            df = df[df['Region'] == region]
        if category and category != 'All' and 'Category' in df.columns:
            df = df[df['Category'] == category]
        if date_from:
            df = df[df['Date'] >= pd.to_datetime(date_from)]
        if date_to:
            df = df[df['Date'] <= pd.to_datetime(date_to)]

        return df if not df.empty else None

    def get_filter_options(self):
        df = self._raw_df if self._raw_df is not None else self.df
        if df is None:
            return {}
        return {
            "regions":    sorted(df['Region'].dropna().unique().tolist()) if 'Region' in df.columns else [],
            "categories": sorted(df['Category'].dropna().unique().tolist()) if 'Category' in df.columns else [],
            "date_min":   df['Date'].min().strftime('%Y-%m-%d'),
            "date_max":   df['Date'].max().strftime('%Y-%m-%d'),
        }

    # ──────────────────────────────────────────────
    #  KPIs
    # ──────────────────────────────────────────────
    def get_kpis(self, df=None):
        df = df if df is not None else self.df
        if df is None or df.empty:
            return {}

        total_sales  = float(df['Sales'].sum())
        total_profit = float(df['Profit'].sum()) if 'Profit' in df.columns else 0
        total_orders = len(df)
        avg_order    = float(df['Sales'].mean())

        # Growth: first-half vs second-half
        mid = len(df) // 2
        first_half  = df.iloc[:mid]['Sales'].sum()
        second_half = df.iloc[mid:]['Sales'].sum()
        growth = round(((second_half - first_half) / first_half) * 100, 2) if first_half > 0 else 0

        # Profit margin
        margin = round((total_profit / total_sales) * 100, 1) if total_sales > 0 else 0

        # Top category
        top_cat = ''
        if 'Category' in df.columns:
            cat_sales = df.groupby('Category')['Sales'].sum()
            top_cat = str(cat_sales.idxmax())

        return {
            "total_sales":    round(total_sales, 2),
            "total_profit":   round(total_profit, 2),
            "total_orders":   total_orders,
            "growth_percent": growth,
            "avg_order_value": round(avg_order, 2),
            "profit_margin":  margin,
            "highest_category": top_cat
        }

    # ──────────────────────────────────────────────
    #  CHARTS
    # ──────────────────────────────────────────────
    def get_chart_data(self, df=None):
        df = df if df is not None else self.df
        if df is None or df.empty:
            return {}

        # Line chart: monthly sales
        ts = df.groupby(df['Date'].dt.to_period('M'))['Sales'].sum()
        line_data = [{"month": str(k), "sales": round(v, 2)} for k, v in ts.items()]

        # Bar chart: category sales + profit
        if 'Category' in df.columns:
            has_profit = 'Profit' in df.columns
            agg_dict   = {'Sales': 'sum'}
            if has_profit:
                agg_dict['Profit'] = 'sum'
            cat_g    = df.groupby('Category').agg(agg_dict)
            bar_data = [
                {
                    "category": cat_name,
                    "sales":    round(float(row['Sales']), 2),
                    "profit":   round(float(row['Profit']), 2) if has_profit else 0
                }
                for cat_name, row in cat_g.iterrows()
            ]
        else:
            bar_data = []

        # Doughnut chart: region sales
        if 'Region' in df.columns:
            reg_g = df.groupby('Region')['Sales'].sum()
            pie_data = [{"region": str(k), "sales": round(v, 2)} for k, v in reg_g.items()]
        else:
            pie_data = []

        # Sub-category breakdown (bonus)
        sub_data = []
        if 'Sub-Category' in df.columns:
            sub_g = df.groupby('Sub-Category')['Sales'].sum().sort_values(ascending=False).head(10)
            sub_data = [{"name": str(k), "sales": round(v, 2)} for k, v in sub_g.items()]

        return {
            "sales_trend":    line_data,
            "category_sales": bar_data,
            "region_sales":   pie_data,
            "subcategory_top": sub_data
        }

    # ──────────────────────────────────────────────
    #  SMART INSIGHTS (computed from data)
    # ──────────────────────────────────────────────
    def get_insights(self, df=None):
        df = df if df is not None else self.df
        if df is None or df.empty:
            return []

        insights = []
        total_sales = df['Sales'].sum()

        # 1. Top category contribution %
        if 'Category' in df.columns and total_sales > 0:
            cat_sales = df.groupby('Category')['Sales'].sum()
            top_cat   = cat_sales.idxmax()
            top_pct   = round((cat_sales.max() / total_sales) * 100)
            insights.append(
                f"📊 <strong>{top_cat}</strong> leads with <strong>~{top_pct}%</strong> of total sales "
                f"(${cat_sales.max():,.0f} of ${total_sales:,.0f}) based on the uploaded dataset."
            )

        # 2. Month-over-month trend
        monthly = df.groupby(df['Date'].dt.to_period('M'))['Sales'].sum()
        if len(monthly) >= 2:
            last_val  = monthly.iloc[-1]
            prev_val  = monthly.iloc[-2]
            last_name = monthly.index[-1].strftime('%B %Y')
            prev_name = monthly.index[-2].strftime('%B %Y')
            if prev_val > 0:
                pct = round(((last_val - prev_val) / prev_val) * 100)
                direction = "increased 📈" if pct > 0 else "decreased 📉"
                insights.append(
                    f"📅 Sales <strong>{direction} by {abs(pct)}%</strong> from {prev_name} to {last_name} "
                    f"(${prev_val:,.0f} → ${last_val:,.0f})."
                )

        # 3. Best profit margin region
        if 'Profit' in df.columns and 'Region' in df.columns:
            reg = df.groupby('Region')[['Sales', 'Profit']].sum()
            reg['Margin'] = (reg['Profit'] / reg['Sales'] * 100).round(1)
            best_reg  = reg['Margin'].idxmax()
            worst_reg = reg['Margin'].idxmin()
            insights.append(
                f"🌍 <strong>{best_reg}</strong> leads in profitability "
                f"({reg.loc[best_reg, 'Margin']}% margin) vs "
                f"<strong>{worst_reg}</strong> at {reg.loc[worst_reg, 'Margin']}%."
            )

        # 4. High sales but low margin (profit mismatch)
        if 'Profit' in df.columns and 'Category' in df.columns:
            cat = df.groupby('Category')[['Sales', 'Profit']].sum()
            cat['Margin'] = (cat['Profit'] / cat['Sales'] * 100).round(1)
            high_sales_low_margin = cat.sort_values('Sales', ascending=False).iloc[0]
            cat_name = cat.sort_values('Sales', ascending=False).index[0]
            if high_sales_low_margin['Margin'] < cat['Margin'].mean():
                insights.append(
                    f"⚠️ <strong>{cat_name}</strong> has the highest sales but a below-average "
                    f"margin of {high_sales_low_margin['Margin']}% — "
                    f"consider reviewing its pricing or discount strategy."
                )

        # 5. Peak month
        if len(monthly) >= 3:
            peak_month = monthly.idxmax().strftime('%B %Y')
            insights.append(
                f"🏆 Peak revenue recorded in <strong>{peak_month}</strong> "
                f"with ${monthly.max():,.0f} in sales."
            )

        return insights

    # ──────────────────────────────────────────────
    #  TABLE
    # ──────────────────────────────────────────────
    def get_table_data(self, df=None, limit=100):
        df = df if df is not None else self.df
        if df is None or df.empty:
            return []
        table_df = df.tail(limit).copy()
        table_df['Date'] = table_df['Date'].dt.strftime('%Y-%m-%d')
        # Only keep relevant columns
        keep = [c for c in ['Date', 'Category', 'Sub-Category', 'Region', 'Sales', 'Profit', 'Quantity'] if c in table_df.columns]
        return table_df[keep].to_dict('records')
