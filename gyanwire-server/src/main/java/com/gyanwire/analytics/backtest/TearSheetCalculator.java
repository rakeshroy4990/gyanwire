package com.gyanwire.analytics.backtest;

import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Computes institutional post-cost/post-tax tear sheets including:
 * - Net CAGR, Annualized Vol, Max Drawdown, Calmar
 * - Sharpe Ratio + Mertens non-normal SE + Newey-West HAC autocorrelation-adjusted SE
 * - Deflated Sharpe Ratio (DSR) adjusted for user's cumulative `backtest_trials`
 * - Estimated 5%-ADV AUM capacity in ₹ Crores
 */
@Component
public class TearSheetCalculator {

    public record TearSheet(
            double netCagrPct,
            double annualizedVolPct,
            double maxDrawdownPct,
            double calmar,
            double sharpe,
            double sharpeMertensSe,
            double sharpeNeweyWestSe,
            double deflatedSharpeProb,
            double annualizedTurnoverPct,
            double estimatedCapacityCr,
            int trialsAdjusted) {}

    public TearSheet compute(
            List<Double> equityCurve,
            double riskFreeAnnual,
            double annualizedTurnover,
            double medianAdv20Inr,
            int userTrialCount) {
        int n = equityCurve.size();
        if (n < 5) {
            return new TearSheet(0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, Math.max(1, userTrialCount));
        }

        double startEq = equityCurve.get(0);
        double endEq = equityCurve.get(n - 1);
        double years = Math.max(0.1, (n - 1) / 252.0);
        double cagr = (startEq > 0 && endEq > 0) ? Math.pow(endEq / startEq, 1.0 / years) - 1.0 : 0.0;

        double[] rets = new double[n - 1];
        double peak = startEq;
        double maxDd = 0.0;
        for (int i = 1; i < n; i++) {
            double prev = equityCurve.get(i - 1);
            double curr = equityCurve.get(i);
            rets[i - 1] = prev > 0 ? (curr / prev - 1.0) : 0.0;
            if (curr > peak) peak = curr;
            if (peak > 0) {
                double dd = curr / peak - 1.0;
                if (dd < maxDd) maxDd = dd;
            }
        }

        double mean = mean(rets);
        double std = stddev(rets, mean);
        double annVol = std * Math.sqrt(252.0);
        double rfDaily = riskFreeAnnual / 252.0;
        double dailySharpe = std > 1e-12 ? (mean - rfDaily) / std : 0.0;
        double annSharpe = dailySharpe * Math.sqrt(252.0);

        double skew = skewness(rets, mean, std);
        double kurt = kurtosis(rets, mean, std);

        // Mertens (2002) non-normal Sharpe SE (annualized)
        int t = rets.length;
        double mertensDailySe = Math.sqrt(Math.max(1e-12,
                (1.0 + 0.5 * dailySharpe * dailySharpe - skew * dailySharpe + ((kurt - 3.0) / 4.0) * dailySharpe * dailySharpe) / t));
        double mertensAnnSe = mertensDailySe * Math.sqrt(252.0);

        // Newey-West HAC adjustment for daily return autocorrelation (L = 5 lags)
        double nwVar = neweyWestVariance(rets, mean, 5);
        double nwScale = (std > 1e-12 && nwVar > 0) ? Math.sqrt(nwVar) / std : 1.0;
        double nwAnnSe = mertensAnnSe * Math.max(1.0, nwScale);

        // Deflated Sharpe Ratio (Bailey & Lopez de Prado 2014)
        int trials = Math.max(1, userTrialCount);
        double expectedMaxSr = trials <= 1 ? 0.0 : Math.sqrt(2.0 * Math.log(trials)) * 0.55;
        double dsrZ = nwAnnSe > 1e-9 ? (annSharpe - expectedMaxSr) / nwAnnSe : 0.0;
        double dsrProb = normalCdf(dsrZ);

        double calmar = maxDd < -1e-6 ? cagr / Math.abs(maxDd) : 0.0;
        // 5% ADV participation over 3-day rebalance window across ~10 holdings
        double capacityInr = Math.max(0.0, medianAdv20Inr * 0.05 * 3.0 * 10.0);
        double capacityCr = capacityInr / 1e7;

        return new TearSheet(
                r2(cagr * 100.0),
                r2(annVol * 100.0),
                r2(maxDd * 100.0),
                r2(calmar),
                r2(annSharpe),
                r2(mertensAnnSe),
                r2(nwAnnSe),
                r3(dsrProb),
                r2(annualizedTurnover * 100.0),
                r2(capacityCr),
                trials);
    }

    public static double neweyWestVariance(double[] x, double mean, int lags) {
        int n = x.length;
        if (n < 2) return 0.0;
        double gamma0 = 0.0;
        for (double v : x) gamma0 += (v - mean) * (v - mean);
        gamma0 /= n;
        double sum = gamma0;
        int maxL = Math.min(lags, n - 1);
        for (int l = 1; l <= maxL; l++) {
            double w = 1.0 - (l / (maxL + 1.0));
            double g = 0.0;
            for (int i = l; i < n; i++) {
                g += (x[i] - mean) * (x[i - l] - mean);
            }
            g /= n;
            sum += 2.0 * w * g;
        }
        return Math.max(0.0, sum);
    }

    public static double normalCdf(double z) {
        return 0.5 * (1.0 + erf(z / Math.sqrt(2.0)));
    }

    private static double erf(double x) {
        double sign = x < 0 ? -1.0 : 1.0;
        double ax = Math.abs(x);
        double t = 1.0 / (1.0 + 0.3275911 * ax);
        double y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t
                - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
        return sign * y;
    }

    private static double mean(double[] x) {
        double s = 0;
        for (double v : x) s += v;
        return s / x.length;
    }

    private static double stddev(double[] x, double m) {
        double s = 0;
        for (double v : x) s += (v - m) * (v - m);
        return Math.sqrt(s / Math.max(1, x.length - 1));
    }

    private static double skewness(double[] x, double m, double sd) {
        if (sd <= 1e-12) return 0.0;
        double s = 0;
        for (double v : x) s += Math.pow((v - m) / sd, 3);
        return s / x.length;
    }

    private static double kurtosis(double[] x, double m, double sd) {
        if (sd <= 1e-12) return 3.0;
        double s = 0;
        for (double v : x) s += Math.pow((v - m) / sd, 4);
        return s / x.length;
    }

    private static double r2(double v) { return Math.round(v * 100.0) / 100.0; }
    private static double r3(double v) { return Math.round(v * 1000.0) / 1000.0; }
}
