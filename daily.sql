-- A reading is the average kW during one minute. Divide by 60 to get kWh.
-- Days with missing readings are visible in this output, but excluded from fitting.
SELECT day AS date,
       ROUND(SUM(kw) / 60.0, 6) AS observed_kwh,
       COUNT(kw) AS valid_minutes,
       COUNT(*) AS recorded_minutes,
       CASE WHEN COUNT(kw) = 1440 AND COUNT(*) = 1440
            THEN 1 ELSE 0 END AS complete
FROM readings
GROUP BY day
ORDER BY day;
