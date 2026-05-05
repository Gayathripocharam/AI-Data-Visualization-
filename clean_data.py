import pandas as pd
import os

input_file = r"c:\Users\Pocha\OneDrive\Attachments\AI Data Visualization\csv\samplesuperstore.csv"
output_file = r"c:\Users\Pocha\OneDrive\Attachments\AI Data Visualization\data\clean_superstore.csv"

print("Loading dataset...")
df = pd.read_csv(input_file, encoding='latin1')

# 1. Keep only required columns
print("Filtering columns...")
columns_to_keep = ['Order Date', 'Category', 'Sub-Category', 'Region', 'Sales', 'Profit', 'Quantity']
cols = [c for c in columns_to_keep if c in df.columns]
df = df[cols]

# 2. Check for issues: No empty rows
print("Removing empty rows...")
df = df.dropna()

# Check for issues: No duplicate rows
print("Removing duplicate rows...")
df = df.drop_duplicates()

# Check for issues: Sales / Profit are numeric
print("Enforcing numeric types...")
df['Sales'] = pd.to_numeric(df['Sales'], errors='coerce')
df['Profit'] = pd.to_numeric(df['Profit'], errors='coerce')
df['Quantity'] = pd.to_numeric(df['Quantity'], errors='coerce')

# Drop any rows that failed numeric conversion (became NaN)
df = df.dropna()

# 3. Convert Date Column
print("Converting date format...")
df['Order Date'] = pd.to_datetime(df['Order Date'])

# Save
os.makedirs(os.path.dirname(output_file), exist_ok=True)
df.to_csv(output_file, index=False)
print(f"Data successfully cleaned and saved! Final shape: {df.shape}")
