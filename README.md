# Household Load Forecasting

A machine learning and statistics project looking at how accurately household electricity consumption can be predicted using historical data.

The dataset contains electricity readings from a household in France between 2006 and 2010. The readings are processed using SQL and analyzed in R using a previous-day baseline, linear regression, and random forest.

## Results

Random forest performed the best, with a mean absolute error of 3.98 kWh compared to 4.65 kWh for the baseline and 4.40 kWh for linear regression.

Another part of the project compares model performance on weekdays and weekends. All three models had higher prediction errors on weekends, with random forest's error increasing from 3.64 to 4.97 kWh.

Since the dataset only covers one household, these results aren't necessarily representative of other households.

## Technologies

R - model training and statistical analysis

SQL - data processing

Python - dataset preparation

HTML/CSS/JavaScript - visualization

## Running the project

Install R, Python, and the randomForest package. Run `forecast.R` to generate the results or open `dashboard/index.html` to view the existing results.

## Data

[UCI Household Electricity Consumption Dataset](https://doi.org/10.24432/C58K54) - Hebrail and Berard (2006), licensed under CC BY 4.0.

