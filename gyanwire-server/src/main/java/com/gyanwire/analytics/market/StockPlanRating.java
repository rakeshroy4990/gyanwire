package com.gyanwire.analytics.market;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Integer Stock Plan Overall rating, matching {@code overallRatingFromStock} in the client.
 */
public final class StockPlanRating {

    private static boolean spansRiskYear(Map<String,Object> stock) {
        try {
            var start = java.time.LocalDate.parse(String.valueOf(stock.get("start_date")).substring(0,10));
            var end = java.time.LocalDate.parse(String.valueOf(stock.get("end_date")).substring(0,10));
            return java.time.temporal.ChronoUnit.DAYS.between(start,end) >= 350;
        } catch (RuntimeException ignored) { return false; }
    }

    private StockPlanRating() {}

    public static Integer score(Map<String, Object> stock, Map<String, Object> scoreRow) {
        return score(stock, scoreRow, "balanced");
    }

    public static Integer score(Map<String, Object> stock, Map<String, Object> scoreRow, String riskStyle) {
        if (stock == null || !Boolean.TRUE.equals(asBoolean(stock.get("found")))) {
            return null;
        }
        if ("DUCKDB_LAKE".equalsIgnoreCase(String.valueOf(stock.getOrDefault("source", "")))) {
            return null;
        }

        double currentPrice = historyClosePrice(stock);
        Double sma50 = num(stock.get("sma50"));
        Double sma200 = resolveOneYearAverage(stock);
        Double cagr = num(stock.get("cagrPct"));
        Double vol = num(stock.get("annualizedVolPct"));
        Double maxDd = num(stock.get("maxDrawdownPct"));
        Double rsi = num(stock.get("rsi14"));
        Double sharpe = num(stock.get("sharpeVsRf65"));

        boolean live = stock.get("marketSession") instanceof Map<?,?>;
        Double days = num(stock.get("trading_days"));
        boolean enoughRiskHistory = !live || (days != null && days >= 200 && spansRiskYear(stock));
        List<Check> checks = new ArrayList<>();
        boolean hasGrowthData = cagr != null;
        checks.add(new Check("growth", hasGrowthData ? clamp(Math.round(40 + cagr * 2.6), 10, 98) : null, hasGrowthData));

        boolean hasTrendData = currentPrice > 0 && ((sma50 != null && sma50 > 0) || (sma200 != null && sma200 > 0));
        boolean above50 = currentPrice > 0 && sma50 != null && sma50 > 0 && currentPrice >= sma50;
        boolean above200 = currentPrice > 0 && sma200 != null && sma200 > 0 && currentPrice >= sma200;
        boolean shortAboveLong = sma50 != null && sma50 > 0 && sma200 != null && sma200 > 0 && sma50 >= sma200;
        int trendScore;
        if (!hasTrendData) {
            trendScore = 50;
        } else if (above50 && above200 && shortAboveLong) {
            trendScore = 88;
        } else if (above50 && above200) {
            trendScore = 74;
        } else if (above200) {
            trendScore = 66;
        } else if (above50) {
            trendScore = 52;
        } else {
            trendScore = 24;
        }
        checks.add(new Check("trend", !live || hasTrendData ? (double) trendScore : null, !live || hasTrendData));

        boolean hasSafetyData = enoughRiskHistory && vol != null && vol >= 0 && maxDd != null && maxDd <= 0 && maxDd >= -100;
        Double safetyScore = null;
        if (hasSafetyData) {
            double absDd = Math.abs(maxDd);
            SafetyTaste taste = safetyTaste(riskStyle);
            double volPenalty = Math.max(0, (vol - taste.volStart) * taste.volMult);
            double ddPenalty = Math.max(0, (absDd - taste.ddStart) * taste.ddMult);
            safetyScore = (double) clamp(Math.round(92 - volPenalty - ddPenalty), 15, 95);
        }
        checks.add(new Check("safety", safetyScore, hasSafetyData));

        boolean hasRewardData = sharpe != null && enoughRiskHistory;
        checks.add(new Check("reward", hasRewardData ? (double) clamp(Math.round(45 + sharpe * 42), 12, 95) : null, hasRewardData));

        boolean hasTimingData = rsi != null;
        Double timingScore = null;
        if (hasTimingData) {
            if (rsi >= 72) timingScore = 36d;
            else if (rsi >= 62) timingScore = 62d;
            else if (rsi >= 40) timingScore = 84d;
            else if (rsi >= 30) timingScore = 54d;
            else timingScore = 34d;
        }
        checks.add(new Check("timing", timingScore, hasTimingData));

        @SuppressWarnings("unchecked")
        Map<String, Object> fundamentals = stock.get("fundamentals") instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : null;
        Double revYoY = fundamentals == null ? null : num(fundamentals.get("revenue_yoy_pct"));
        Double ttmRevCr = fundamentals == null ? null : num(fundamentals.get("ttm_revenue_cr"));
        Double roePct = fundamentals == null ? null : num(fundamentals.get("roe_pct"));
        Double opmPct = fundamentals == null ? null : num(fundamentals.get("opm_pct"));
        Double debtToEq = fundamentals == null ? null : num(fundamentals.get("debt_to_equity"));
        Double founderStakePct = fundamentals == null ? null : num(fundamentals.get("promoter_holding_pct"));
        boolean hasMergerJump = fundamentals != null && jsTruthy(fundamentals.get("inorganic_ma_flag"));

        if (revYoY != null) {
            checks.add(new Check("recentGrowth",
                    (double) clamp(Math.round(35 + revYoY * 2.1 - (hasMergerJump ? 12 : 0)), 10, 96),
                    true));
        } else {
            checks.add(new Check("recentGrowth", null, false));
        }

        if (roePct != null || opmPct != null) {
            double profScore = clamp(Math.round(
                    20
                            + (roePct != null ? roePct * 2.1 : 0)
                            + (opmPct != null ? opmPct * 0.9 : 0)
                            + (roePct == null || opmPct == null ? 12 : 0)
            ), 10, 96);
            checks.add(new Check("profitability", profScore, true));
        } else {
            checks.add(new Check("profitability", null, false));
        }

        if (revYoY != null || opmPct != null) {
            double scaleBonus = ttmRevCr != null && ttmRevCr >= 1000 ? 8 : (ttmRevCr != null && ttmRevCr >= 300 ? 4 : 0);
            double obScore = clamp(Math.round(
                    32
                            + (revYoY != null ? revYoY * 1.6 : 0)
                            + (opmPct != null ? opmPct * 0.7 : 0)
                            + scaleBonus
                            + (revYoY == null || opmPct == null ? 8 : 0)
            ), 12, 95);
            checks.add(new Check("orderBook", obScore, true));
        } else {
            checks.add(new Check("orderBook", null, false));
        }

        if (debtToEq != null || founderStakePct != null) {
            double debtScore = debtToEq == null
                    ? 60
                    : (debtToEq <= 0.2 ? 90 : (debtToEq <= 0.6 ? 78 : (debtToEq <= 1.2 ? 58 : 30)));
            double stakeBonus = founderStakePct == null
                    ? 0
                    : (founderStakePct >= 50 ? 6 : (founderStakePct >= 30 ? 2 : -4));
            checks.add(new Check("financialHealth", (double) clamp(Math.round(debtScore + stakeBonus), 12, 96), true));
        } else {
            checks.add(new Check("financialHealth", null, false));
        }

        if (scoreRow != null && num(scoreRow.get("compositeScore")) != null) {
            checks.add(new Check("peerRank", (double) clamp(Math.round(num(scoreRow.get("compositeScore"))), 1, 99), true));
        }

        Double high52w = StockPlanBuyChecks.high52w(stock);
        for (StockPlanBuyChecks.Check extra : StockPlanBuyChecks.build(stock, currentPrice, high52w)) {
            checks.add(new Check(extra.id(), extra.score(), extra.hasData()));
        }

        double weightedSum = 0;
        double weightTotal = 0;
        for (Check check : checks) {
            if (!check.hasData || check.score == null) continue;
            double weight = StockPlanBuyChecks.weightFor(check.id);
            weightedSum += check.score * weight;
            weightTotal += weight;
        }
        int uncapped = (int) clamp(Math.round(weightedSum / (weightTotal == 0 ? 1 : weightTotal)), 1, 99);
        List<StockPlanBuyChecks.Check> capChecks = new ArrayList<>();
        for (Check check : checks) {
            capChecks.add(new StockPlanBuyChecks.Check(check.id, check.score, check.hasData));
        }
        return StockPlanBuyChecks.applyCaps(uncapped, capChecks);
    }

    private static double historyClosePrice(Map<String, Object> stock) {
        Double last = num(stock.get("last_raw_close"));
        if (last != null && last > 0) return last;
        Object seriesObj = stock.get("recentSeries");
        if (seriesObj instanceof List<?> series && !series.isEmpty() && series.get(0) instanceof Map<?, ?> row) {
            Double close = firstNumber(row, "raw_close", "split_adj_close", "close");
            if (close != null && close > 0) return close;
        }
        return 0;
    }

    private static Double resolveOneYearAverage(Map<String, Object> stock) {
        Double reported = num(stock.get("sma252"));
        if (reported != null && reported > 0) return reported;
        Object seriesObj = stock.get("recentSeries");
        if (!(seriesObj instanceof List<?> series) || series.size() < 252) return null;
        List<Double> closes = new ArrayList<>();
        for (int i = 0; i < 252; i++) {
            Object rowObj = series.get(i);
            if (!(rowObj instanceof Map<?, ?> row)) continue;
            Double close = firstNumber(row, "raw_close", "split_adj_close", "close");
            if (close != null && close > 0) closes.add(close);
        }
        if (closes.size() < 252) return null;
        return closes.stream().mapToDouble(Double::doubleValue).average().orElse(Double.NaN);
    }

    private static Double firstNumber(Map<?, ?> row, String... keys) {
        for (String key : keys) {
            Double value = num(row.get(key));
            if (value != null) return value;
        }
        return null;
    }

    static Double num(Object value) {
        if (value == null || "".equals(value)) return null;
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        try {
            double d = Double.parseDouble(String.valueOf(value).replace(",", ""));
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static Boolean asBoolean(Object value) {
        if (value instanceof Boolean b) return b;
        if (value == null) return false;
        return Boolean.parseBoolean(String.valueOf(value));
    }

    /** Matches JavaScript truthiness used by Stock Plan for the merger-jump flag. */
    private static boolean jsTruthy(Object value) {
        if (value == null) return false;
        if (value instanceof Boolean b) return b;
        if (value instanceof Number n) return n.doubleValue() != 0;
        if (value instanceof CharSequence s) return s.length() > 0;
        return true;
    }

    private static double clamp(double value, double low, double high) {
        return Math.min(high, Math.max(low, value));
    }

    static String normalizeRiskStyle(String riskStyle) {
        if (riskStyle == null) return "balanced";
        String value = riskStyle.trim().toLowerCase();
        if ("careful".equals(value) || "growth".equals(value) || "balanced".equals(value)) return value;
        return "balanced";
    }

    private static SafetyTaste safetyTaste(String riskStyle) {
        return switch (normalizeRiskStyle(riskStyle)) {
            case "careful" -> new SafetyTaste(12, 1.8, 15, 1.1);
            case "growth" -> new SafetyTaste(22, 1.1, 28, 0.6);
            default -> new SafetyTaste(16, 1.45, 20, 0.85);
        };
    }

    private record Check(String id, Double score, boolean hasData) {}

    private record SafetyTaste(double volStart, double volMult, double ddStart, double ddMult) {}
}
