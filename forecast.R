# Run from the project folder.
library(randomForest)
set.seed(28)

raw <- read.csv('data/daily.csv')
raw$date <- as.Date(raw$date)
# Fill in missing dates so lag1 and lag7 refer to the right days.
calendar <- data.frame(date = seq(min(raw$date), max(raw$date), by = 'day'))
daily <- merge(calendar, raw, by = 'date', all.x = TRUE, sort = TRUE)
daily$kwh <- ifelse(daily$complete == 1, daily$observed_kwh, NA_real_)
n <- nrow(daily)
daily$lag1 <- c(NA, head(daily$kwh, -1))
daily$lag7 <- c(rep(NA, 7), head(daily$kwh, -7))
daily$weekday <- factor(format(daily$date, '%u'), levels = as.character(1:7))
daily$month_sin <- sin(2 * pi * as.numeric(format(daily$date, '%m')) / 12)
daily$month_cos <- cos(2 * pi * as.numeric(format(daily$date, '%m')) / 12)

# Split in date order. Only train is used to fit the models.
train_end <- daily$date[floor(.6 * n)]
cal_end <- daily$date[floor(.8 * n)]
usable <- daily[complete.cases(daily[, c('kwh', 'lag1', 'lag7')]), ]
train <- usable[usable$date <= train_end, ]
cal <- usable[usable$date > train_end & usable$date <= cal_end, ]
test <- usable[usable$date > cal_end, ]
stopifnot(nrow(train) > 100, nrow(cal) > 30, nrow(test) > 30,
          max(train$date) < min(cal$date), max(cal$date) < min(test$date))

formula <- kwh ~ lag1 + lag7 + weekday + month_sin + month_cos
linear <- lm(formula, data = train)
forest <- randomForest(formula, data = train, ntree = 300, importance = TRUE)

predict_models <- function(d) {
  data.frame(baseline = d$lag1,
             regression = pmax(0, predict(linear, newdata = d)),
             forest = pmax(0, predict(forest, newdata = d)))
}
cal_pred <- predict_models(cal)
test_pred <- predict_models(test)
# Use the calibration errors to pick the size of the prediction interval.
# Electricity use on nearby days is related, so the 90% target is not a guarantee.
# Check how often the test values actually fall inside the interval.
level <- 0.9
radius <- function(errors) {
  k <- min(length(errors), ceiling((length(errors) + 1) * level))
  sort(errors)[k]
}
# An unusual day has a bigger change than 90% of the changes in training.
# We only know this after the day ends, so it is not an input to the model.
shock_cutoff <- unname(quantile(abs(train$kwh - train$lag1), .9))
shock <- abs(test$kwh - test$lag1) > shock_cutoff
names_long <- c(baseline = 'Previous day', regression = 'Linear regression', forest = 'Random forest')
rows <- list()
metrics <- list()
for (model in names(test_pred)) {
  pred <- test_pred[[model]]
  width <- radius(abs(cal$kwh - cal_pred[[model]]))
  low <- pmax(0, pred - width)
  high <- pred + width
  error <- abs(test$kwh - pred)
  covered <- test$kwh >= low & test$kwh <= high
  rows[[model]] <- data.frame(date = test$date, model = model, actual = test$kwh,
                              predicted = pred, lower = low, upper = high,
                              abs_error = error, covered = as.integer(covered),
                              unusual = as.integer(shock))
  metrics[[model]] <- data.frame(model = model, name = names_long[model],
                                 mae = mean(error), rmse = sqrt(mean(error^2)),
                                 coverage = mean(covered), interval_width = mean(high-low),
                                 normal_mae = mean(error[!shock]), unusual_mae = mean(error[shock]),
                                 normal_n = sum(!shock), unusual_n = sum(shock))
}
results <- do.call(rbind, rows)
summary <- do.call(rbind, metrics)

# Compare weekday and weekend errors without retraining.
results$day_type <- ifelse(as.integer(format(results$date, '%u')) >= 6,
                           'Weekend', 'Weekday')
day_metrics <- list()
for (model in names(test_pred)) {
  for (group in c('Weekday', 'Weekend')) {
    d <- results[results$model == model & results$day_type == group, ]
    day_metrics[[length(day_metrics) + 1]] <- data.frame(
      model = model, day_type = group, days = nrow(d),
      mae = mean(d$abs_error), rmse = sqrt(mean(d$abs_error^2)),
      coverage = mean(d$covered), interval_width = mean(d$upper - d$lower)
    )
  }
}
day_summary <- do.call(rbind, day_metrics)
write.csv(day_summary, 'results/day_type_metrics.csv', row.names = FALSE, quote = FALSE)
metadata <- data.frame(train_n=nrow(train), cal_n=nrow(cal), test_n=nrow(test),
                       train_end=train_end, cal_end=cal_end, test_start=min(test$date),
                       test_end=max(test$date), calendar_days=n, complete_days=sum(!is.na(daily$kwh)),
                       shock_cutoff=shock_cutoff, nominal_coverage=level)
write.csv(results, 'results/predictions.csv', row.names = FALSE, quote = FALSE)
write.csv(summary, 'results/metrics.csv', row.names = FALSE, quote = FALSE)
write.csv(metadata, 'results/run.csv', row.names = FALSE, quote = FALSE)
write.csv(data.frame(feature=rownames(importance(forest)), importance(forest)),
          'results/forest_importance.csv', row.names = FALSE)
# Export the result tables so the dashboard works offline.
paths <- c(predictions='results/predictions.csv', metrics='results/metrics.csv', metadata='results/run.csv', day_types='results/day_type_metrics.csv')
parts <- vapply(names(paths), function(key) {
  paste0(key, ': `', paste(readLines(paths[[key]]), collapse='\n'), '`')
}, character(1))
writeLines(paste0('const forecastData = {\n', paste(parts, collapse=',\n'), '\n};'),
           'dashboard/data.js')
print(summary, row.names = FALSE)
print(metadata, row.names = FALSE)
print(day_summary, row.names = FALSE)
