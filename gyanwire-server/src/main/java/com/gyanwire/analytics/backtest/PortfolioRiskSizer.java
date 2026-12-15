package com.gyanwire.analytics.backtest;

import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Weekly-return Ledoit-Wolf shrunk covariance estimator, Dimson beta (lag-0 + lag-1),
 * and constrained Quadratic-Program (projected gradient + volatility scaling) portfolio sizer.
 *
 * Enforces:
 * - Long-only `w_i >= 0`
 * - Single-stock cap `w_i <= maxSingleWeight` (default 10%)
 * - Sector cap `sum_{i in s} w_i <= maxSectorWeight` (default 25%)
 * - Gross exposure `sum w_i <= 1.0`
 * - Annualized portfolio volatility `sqrt(w' Σ w) <= targetAnnualVol` (residual held in cash)
 */
@Component
public class PortfolioRiskSizer {

    public record SizingResult(
            double[] weights,
            double grossExposure,
            double cashWeight,
            double exAnteAnnualVol,
            String status,
            String reasonCode) {}

    /**
     * Estimates annualized covariance matrix from weekly return series `weeklyReturns[asset][week]`
     * using Ledoit-Wolf shrinkage toward constant-variance diagonal target.
     */
    public double[][] ledoitWolfWeeklyCovariance(double[][] weeklyReturns, double shrinkageIntensity) {
        int n = weeklyReturns.length;
        if (n == 0) return new double[0][0];
        int t = weeklyReturns[0].length;
        if (t < 4) {
            double[][] eye = new double[n][n];
            for (int i = 0; i < n; i++) eye[i][i] = 0.09; // 30% default ann vol^2
            return eye;
        }
        double[] mean = new double[n];
        for (int i = 0; i < n; i++) {
            double s = 0;
            for (int k = 0; k < t; k++) s += weeklyReturns[i][k];
            mean[i] = s / t;
        }
        double[][] sample = new double[n][n];
        double avgVar = 0.0;
        for (int i = 0; i < n; i++) {
            for (int j = i; j < n; j++) {
                double cov = 0.0;
                for (int k = 0; k < t; k++) {
                    cov += (weeklyReturns[i][k] - mean[i]) * (weeklyReturns[j][k] - mean[j]);
                }
                double ann = (cov / (t - 1.0)) * 52.0; // annualize weekly covariance
                sample[i][j] = ann;
                sample[j][i] = ann;
            }
            avgVar += sample[i][i];
        }
        avgVar /= n;
        double delta = Math.max(0.0, Math.min(shrinkageIntensity, 1.0));
        double[][] shrunk = new double[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                double target = (i == j) ? avgVar : 0.0;
                shrunk[i][j] = (1.0 - delta) * sample[i][j] + delta * target;
            }
        }
        return shrunk;
    }

    /**
     * Dimson beta = beta(r_t, m_t) + beta(r_t, m_{t-1}) for thinly traded / asynchronous Indian stocks.
     */
    public double dimsonBeta(double[] stockReturns, double[] marketReturns) {
        int n = Math.min(stockReturns.length, marketReturns.length);
        if (n < 10) return 1.0;
        double b0 = olsSlope(stockReturns, marketReturns, 1, n, 0);
        double b1 = olsSlope(stockReturns, marketReturns, 1, n, -1);
        return Math.max(0.1, Math.min(b0 + b1, 3.0));
    }

    /**
     * Solves constrained mean-variance / risk-budgeting QP:
     *   minimize  0.5 * w' Σ w - lambda * score' w
     *   subject to 0 <= w_i <= maxSingleWeight, sum_{i in s} w_i <= maxSectorWeight, sum w_i <= 1
     * then scales `w` radially into cash if `sqrt(w' Σ w) > targetAnnualVol`.
     */
    public SizingResult solveConstrainedWeights(
            double[] alphaScores,
            double[][] annualCov,
            List<String> sectors,
            double targetAnnualVol,
            double maxSingleWeight,
            double maxSectorWeight) {
        int n = alphaScores.length;
        if (n == 0 || targetAnnualVol <= 0.005 || maxSingleWeight <= 0.0) {
            return new SizingResult(new double[n], 0.0, 1.0, 0.0, "INFEASIBLE_CASH_HOLD", "EMPTY_OR_INVALID_CONSTRAINTS");
        }

        // Start from inverse-volatility weighted positive scores
        double[] w = new double[n];
        double sumInit = 0.0;
        for (int i = 0; i < n; i++) {
            double vol = Math.sqrt(Math.max(1e-6, annualCov[i][i]));
            double score = Math.max(0.05, alphaScores[i]);
            w[i] = score / vol;
            sumInit += w[i];
        }
        if (sumInit <= 1e-12) {
            return new SizingResult(new double[n], 0.0, 1.0, 0.0, "INFEASIBLE_CASH_HOLD", "ZERO_POSITIVE_SCORES");
        }
        for (int i = 0; i < n; i++) w[i] /= sumInit;

        // Projected gradient descent on QP objective: 0.5 * w' Σ w - 0.15 * alpha' w
        double lr = 0.15;
        double alphaTilt = 0.15;
        for (int iter = 0; iter < 80; iter++) {
            double[] grad = new double[n];
            for (int i = 0; i < n; i++) {
                double sigmaW = 0.0;
                for (int j = 0; j < n; j++) sigmaW += annualCov[i][j] * w[j];
                grad[i] = sigmaW - alphaTilt * Math.max(0.0, alphaScores[i]);
            }
            for (int i = 0; i < n; i++) {
                w[i] = Math.max(0.0, Math.min(maxSingleWeight, w[i] - lr * grad[i]));
            }
            enforceSectorAndGrossCaps(w, sectors, maxSingleWeight, maxSectorWeight);
        }

        // Radial volatility scaling to respect targetAnnualVol (never levering > 1.0 gross)
        double portVol = portfolioVol(w, annualCov);
        if (portVol > targetAnnualVol && portVol > 1e-9) {
            double scale = targetAnnualVol / portVol;
            for (int i = 0; i < n; i++) w[i] *= scale;
            portVol = portfolioVol(w, annualCov);
        }

        double gross = Arrays.stream(w).sum();
        if (gross < 0.05) {
            return new SizingResult(new double[n], 0.0, 1.0, 0.0, "INFEASIBLE_CASH_HOLD", "VOL_TARGET_BELOW_FLOOR");
        }
        return new SizingResult(w, gross, Math.max(0.0, 1.0 - gross), portVol, "OPTIMAL", "OK");
    }

    public static double portfolioVol(double[] w, double[][] cov) {
        double var = 0.0;
        for (int i = 0; i < w.length; i++) {
            for (int j = 0; j < w.length; j++) {
                var += w[i] * cov[i][j] * w[j];
            }
        }
        return Math.sqrt(Math.max(0.0, var));
    }

    private static void enforceSectorAndGrossCaps(
            double[] w, List<String> sectors, double maxSingle, double maxSector) {
        if (sectors != null && sectors.size() == w.length && maxSector > 0) {
            Map<String, Double> secSum = new HashMap<>();
            for (int i = 0; i < w.length; i++) {
                secSum.merge(sectors.get(i), w[i], Double::sum);
            }
            for (var e : secSum.entrySet()) {
                if (e.getValue() > maxSector) {
                    double ratio = maxSector / e.getValue();
                    for (int i = 0; i < w.length; i++) {
                        if (e.getKey().equals(sectors.get(i))) w[i] *= ratio;
                    }
                }
            }
        }
        double gross = Arrays.stream(w).sum();
        if (gross > 1.0) {
            for (int i = 0; i < w.length; i++) w[i] /= gross;
        }
        for (int i = 0; i < w.length; i++) {
            w[i] = Math.max(0.0, Math.min(maxSingle, w[i]));
        }
    }

    private static double olsSlope(double[] y, double[] x, int start, int end, int xLag) {
        int count = end - start;
        double mx = 0, my = 0;
        for (int i = start; i < end; i++) {
            mx += x[i + xLag];
            my += y[i];
        }
        mx /= count;
        my /= count;
        double num = 0, den = 0;
        for (int i = start; i < end; i++) {
            double dx = x[i + xLag] - mx;
            num += dx * (y[i] - my);
            den += dx * dx;
        }
        return den > 1e-12 ? num / den : 0.0;
    }
}
