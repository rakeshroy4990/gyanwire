package com.gyanwire.analytics.market;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Java port of the Stock Plan buy-strategy health checks. */
final class StockPlanBuyChecks {

    private StockPlanBuyChecks() {}

    record Check(String id, Double score, boolean hasData) {}

    static boolean isFinancialSector(Object sector) {
        String value = sector == null ? "" : String.valueOf(sector).toLowerCase(Locale.ROOT);
        return value.matches(".*(bank|nbfc|insurance|finance|amc|financial).*");
    }

    static boolean isBank(Object sector, Object industry) {
        String value = ((sector == null ? "" : String.valueOf(sector)) + " "
                + (industry == null ? "" : String.valueOf(industry))).toLowerCase(Locale.ROOT);
        return value.contains("bank");
    }

    static boolean skipBalanceSheetLiquidity(Object sector, Object industry) {
        return isFinancialSector(sector) || isFinancialSector(industry) || isBank(sector, industry);
    }

    static double weightFor(String id) {
        return switch (id) {
            case "growth" -> 0.14;
            case "trend" -> 0.14;
            case "safety" -> 0.10;
            case "reward" -> 0.08;
            case "timing" -> 0.08;
            case "recentGrowth" -> 0.10;
            case "profitability" -> 0.10;
            case "orderBook" -> 0.06;
            case "financialHealth" -> 0.10;
            case "peerRank" -> 0.08;
            case "valuation" -> 0.18;
            case "earningsQuality" -> 0.14;
            case "balanceSheet" -> 0.10;
            case "ownership" -> 0.06;
            case "buyability" -> 0.06;
            default -> 0.15;
        };
    }

    static List<Check> build(Map<String, Object> stock, double currentPrice, Double high52w) {
        @SuppressWarnings("unchecked")
        Map<String, Object> fundamentals = stock.get("fundamentals") instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : null;
        Object sector = fundamentals != null && fundamentals.get("sector") != null
                ? fundamentals.get("sector")
                : stock.get("sector");
        boolean financial = isFinancialSector(sector)
                || (fundamentals != null && Boolean.TRUE.equals(fundamentals.get("isFinancial")));
        Object industry = fundamentals == null ? null : fundamentals.get("industry");
        List<Check> checks = new ArrayList<>();
        checks.add(valuation(fundamentals, financial));
        checks.add(earningsQuality(fundamentals, financial));
        checks.add(balanceSheet(fundamentals, sector, industry));
        checks.add(ownership(fundamentals));
        checks.add(buyability(stock, fundamentals, currentPrice, high52w));
        return checks;
    }

    static int applyCaps(int score, List<Check> checks) {
        Check valuation = checks.stream().filter(c -> "valuation".equals(c.id)).findFirst().orElse(null);
        int next = score;
        if (valuation == null || !valuation.hasData || valuation.score == null) {
            next = Math.min(next, 70);
        } else if (valuation.score < 45) {
            next = Math.min(next, 70);
        }
        return next;
    }

    private static Check valuation(Map<String, Object> f, boolean financial) {
        Double pe = num(f, "pe");
        Double pb = num(f, "pb");
        Double peg = num(f, "peg");
        Double ev = num(f, "ev_ebitda");
        Double roe = num(f, "roe_pct");
        Double sectorPe = num(f, "sector_pe_median");
        List<Double> parts = new ArrayList<>();
        if (financial) {
            Double justified = justifiedPbScore(pb, roe);
            if (justified != null) parts.add(justified);
            else add(parts, rawPbScore(pb));
            add(parts, peScore(pe, sectorPe));
        } else {
            add(parts, peScore(pe, sectorPe));
            add(parts, pegScore(peg));
            add(parts, evScore(ev));
            add(parts, rawPbScore(pb));
        }
        return scored("valuation", avg(parts));
    }

    private static Check earningsQuality(Map<String, Object> f, boolean financial) {
        List<Double> parts = new ArrayList<>();
        add(parts, interestScore(num(f, "interest_coverage")));
        add(parts, cfoScore(num(f, "cfo_to_pat"), num(f, "net_income")));
        add(parts, otherIncomeScore(num(f, "other_income"), num(f, "profit_before_tax"), num(f, "net_income")));
        Double salesYoY = num(f, "revenue_yoy_pct");
        Double profitYoY = num(f, "earnings_yoy_pct");
        if (salesYoY != null && profitYoY != null) {
            parts.add(profitYoY < salesYoY - 15 ? 36d : 78d);
        }
        Double lossYears = num(f, "loss_years_5y");
        if (lossYears != null) {
            parts.add(lossYears <= 0 ? 86d : (lossYears == 1 ? 50d : 24d));
        }
        if (financial) {
            Double roa = num(f, "roa_pct");
            if (roa != null) parts.add(roa >= 1 ? 84d : (roa >= 0.7 ? 56d : 28d));
            Double gnpa = num(f, "gnpa");
            if (gnpa != null) parts.add(gnpa <= 3 ? 84d : (gnpa <= 5 ? 52d : 26d));
            Double nim = num(f, "nim");
            if (nim != null) parts.add(nim >= 3 ? 82d : (nim >= 2 ? 54d : 28d));
        }
        return scored("earningsQuality", avg(parts));
    }

    private static Check balanceSheet(Map<String, Object> f, Object sector, Object industry) {
        List<Double> parts = new ArrayList<>();
        if (!skipBalanceSheetLiquidity(sector, industry)) {
            Double current = num(f, "current_ratio");
            if (current != null) parts.add(current >= 1.5 ? 84d : (current >= 1 ? 58d : 28d));
            Double quick = num(f, "quick_ratio");
            if (quick != null) parts.add(quick >= 1 ? 82d : (quick >= 0.7 ? 56d : 30d));
            Double days = num(f, "working_capital_days");
            Double prior = num(f, "working_capital_days_prior");
            if (days != null && prior != null) {
                boolean rose = days - prior > 20 || (prior > 0 && (days - prior) / prior > 0.4);
                parts.add(rose ? 32d : 78d);
            } else if (days != null) {
                parts.add(days <= 90 ? 70d : 48d);
            }
        }
        Double contingent = num(f, "contingent_liabilities");
        Double netWorth = num(f, "net_worth");
        if (contingent != null && netWorth != null && netWorth > 0) {
            double ratio = contingent / netWorth;
            parts.add(ratio <= 0.5 ? 82d : (ratio <= 1.5 ? 52d : 26d));
        }
        if (f != null && f.containsKey("capitalized_interest_flag") && f.get("capitalized_interest_flag") != null
                && !"".equals(f.get("capitalized_interest_flag"))) {
            Object flag = f.get("capitalized_interest_flag");
            boolean present = Boolean.TRUE.equals(flag) || "true".equals(String.valueOf(flag));
            parts.add(present ? 36d : 80d);
        }
        return scored("balanceSheet", avg(parts));
    }

    private static Check ownership(Map<String, Object> f) {
        List<Double> parts = new ArrayList<>();
        Double pledge = num(f, "promoter_pledge_pct");
        if (pledge != null) parts.add(pledge <= 10 ? 84d : (pledge <= 25 ? 48d : 18d));
        Double change = num(f, "promoter_holding_change_1y");
        if (change != null) parts.add(change >= -2 ? 80d : 40d);
        return scored("ownership", avg(parts));
    }

    private static Check buyability(Map<String, Object> stock, Map<String, Object> f, double currentPrice, Double high52w) {
        List<Double> parts = new ArrayList<>();
        Double adv = StockPlanRating.num(stock.get("adv20_inr"));
        if (adv != null && adv > 0) {
            double cr = adv / 1e7;
            parts.add(cr >= 5 ? 84d : (cr >= 1 ? 62d : 36d));
        }
        Double rsi = StockPlanRating.num(stock.get("rsi14"));
        if (high52w != null && high52w > 0 && currentPrice > 0) {
            boolean nearHigh = currentPrice >= high52w * 0.97;
            parts.add(nearHigh && rsi != null && rsi >= 62 ? 44d : 76d);
        }
        Object recovered = stock.get("drawdownRecovered");
        if (Boolean.TRUE.equals(recovered)) parts.add(80d);
        else if (Boolean.FALSE.equals(recovered)) parts.add(42d);
        Double div = num(f, "dividend_yield_pct");
        if (div != null) parts.add(div >= 1.5 ? 78d : (div > 0 ? 64d : 52d));
        return scored("buyability", avg(parts));
    }

    static Double high52w(Map<String, Object> stock) {
        Object seriesObj = stock.get("recentSeries");
        if (!(seriesObj instanceof List<?> series) || series.isEmpty()) return null;
        List<Double> highs = new ArrayList<>();
        int rangedDays = 0;
        Long latest = null;
        for (Object rowObj : series) {
            if (!(rowObj instanceof Map<?, ?> row)) continue;
            Long time = tradeTime(row.get("trade_date"));
            if (time != null && (latest == null || time > latest)) latest = time;
        }
        long cutoff = latest == null ? Long.MIN_VALUE : latest - 364L * 86400000L;
        int limit = latest == null ? Math.min(252, series.size()) : series.size();
        for (int i = 0; i < limit; i++) {
            Object rowObj = series.get(i);
            if (!(rowObj instanceof Map<?, ?> row)) continue;
            if (latest != null) {
                Long time = tradeTime(row.get("trade_date"));
                if (time == null || time < cutoff) continue;
            }
            Double close = first(row, "raw_close", "split_adj_close", "close");
            Double high = first(row, "raw_high", "high");
            Double low = first(row, "raw_low", "low");
            if (high != null && high > 0) highs.add(high);
            if (close != null && close > 0 && high != null && high > 0 && low != null && low > 0
                    && (Math.abs(high - close) >= 0.011 || Math.abs(low - close) >= 0.011)) {
                rangedDays += 1;
            }
        }
        if (rangedDays <= 0 || highs.isEmpty()) return null;
        return highs.stream().mapToDouble(Double::doubleValue).max().orElse(Double.NaN);
    }

    private static Long tradeTime(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value).trim();
        if (text.length() < 10) return null;
        try {
            return java.time.LocalDate.parse(text.substring(0, 10)).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli();
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static Double first(Map<?, ?> row, String... keys) {
        for (String key : keys) {
            Double value = StockPlanRating.num(row.get(key));
            if (value != null) return value;
        }
        return null;
    }

    private static Double rawPbScore(Double pb) {
        if (pb == null || pb <= 0) return null;
        if (pb <= 1.5) return 82d;
        if (pb <= 2.2) return 64d;
        if (pb <= 2.8) return 44d;
        return 26d;
    }

    private static Double peScore(Double pe, Double sectorPeMedian) {
        if (pe == null) return null;
        if (pe <= 0) return 18d;
        if (sectorPeMedian != null && sectorPeMedian > 0) {
            double ratio = pe / sectorPeMedian;
            if (ratio <= 0.9) return 86d;
            if (ratio <= 1.15) return 68d;
            if (ratio <= 1.4) return 46d;
            return 28d;
        }
        if (pe <= 18) return 82d;
        if (pe <= 28) return 64d;
        if (pe <= 40) return 44d;
        return 26d;
    }

    private static Double pegScore(Double peg) {
        if (peg == null || peg <= 0) return null;
        if (peg <= 1) return 84d;
        if (peg <= 1.5) return 66d;
        if (peg <= 2.5) return 46d;
        return 28d;
    }

    private static Double evScore(Double ev) {
        if (ev == null || ev <= 0) return null;
        if (ev <= 12) return 80d;
        if (ev <= 18) return 62d;
        if (ev <= 25) return 44d;
        return 28d;
    }

    private static Double justifiedPbScore(Double pb, Double roePct) {
        if (pb == null || pb <= 0 || roePct == null) return null;
        double justified = Math.max(0.4, (roePct / 100.0 - 0.06) / (0.12 - 0.06));
        double ratio = pb / justified;
        if (ratio <= 1) return 88d;
        if (ratio <= 1.3) return 70d;
        if (ratio <= 1.8) return 48d;
        return 28d;
    }

    private static Double interestScore(Double value) {
        if (value == null) return null;
        if (value >= 3) return 86d;
        if (value >= 2) return 58d;
        return 28d;
    }

    private static Double cfoScore(Double cfoToPat, Double pat) {
        if (pat == null) return null;
        if (pat <= 0) return 22d;
        if (cfoToPat == null) return null;
        if (cfoToPat >= 0.8) return 84d;
        if (cfoToPat >= 0.5) return 56d;
        return 30d;
    }

    private static Double otherIncomeScore(Double otherIncome, Double pbt, Double pat) {
        if (otherIncome == null) return null;
        Double base = pbt != null && pbt != 0 ? Math.abs(pbt) : (pat != null && pat != 0 ? Math.abs(pat) : null);
        if (base == null) return null;
        double ratio = otherIncome / base;
        if (ratio <= 0.15) return 82d;
        if (ratio <= 0.3) return 54d;
        return 28d;
    }

    private static void add(List<Double> parts, Double value) {
        if (value != null) parts.add(value);
    }

    private static Double avg(List<Double> parts) {
        if (parts.isEmpty()) return null;
        double sum = 0;
        for (Double part : parts) sum += part;
        return (double) Math.round(sum / parts.size());
    }

    private static Check scored(String id, Double score) {
        return new Check(id, score, score != null);
    }

    private static Double num(Map<String, Object> map, String key) {
        return map == null ? null : StockPlanRating.num(map.get(key));
    }
}
