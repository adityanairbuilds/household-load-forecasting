# Project notes

## Things to keep in mind

- Daily energy is measured in kWh, not kW. Incomplete days are left out.
- Lag 1 and lag 7 mean the previous day and the same day last week.
- Training, calibration and test dates are kept separate.
- MAE is the average absolute error. RMSE gives bigger mistakes more weight.
- Coverage is the fraction of actual readings inside the prediction interval.

## Possible follow-up experiments

- Compare the previous-day baseline with a same-day-last-week baseline.
- Check whether the weekend error gap also appears in data from other households.
- Compare interval widths and coverage at different target levels.

If model choices are changed after looking at test results, report that and use a new test period for the final comparison.
